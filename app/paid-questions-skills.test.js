const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const http = require('node:http')
const { once } = require('node:events')
const { presets, freeSources, select } = require('../engine/presets')
const { questions, answered, hostCall } = require('../engine/host')
const { paidRows } = require('./catalog')
const { skills, listing } = require('./skills')
const { explain } = require('./explain')
const { agent } = require('./agent')
const { review } = require('./workspace')
const { candidates } = require('../tools')
const temp = () => fs.mkdtemp(path.join(os.tmpdir(), 'zip-host-')).then(dir => fs.realpath(dir))

test('Paid sources are never free, and never offered as a free fallback', () => {
  for (const id of ['deepseek', 'openai', 'anthropic']) {
    assert.ok(presets[id].billed && presets[id].key && !freeSources.includes(id))
    assert.ok(require('../engine/paid.json')[id].credit.startsWith('https://'))
    assert.ok(select({ source: id }).model)
  }
  const rows = [{ source: 'deepseek', model: 'deepseek-flash', access: 'Zero price' }, { source: 'openrouter', model: 'a/paid', access: 'Paid' }]
  assert.deepEqual(candidates({ rows }, {}, { DEEPSEEK_API_KEY: 'x', OPENROUTER_API_KEY: 'x' }), [])
  assert.match(explain({ message: 'HTTP 402' }, 'deepseek').say, /out of credit/)
})
test('The paid list keeps priced tool models only, cheapest first', () => {
  const model = (id, prompt, completion, extra) => ({ id, pricing: { prompt, completion }, architecture: { output_modalities: ['text'] }, supported_parameters: ['tools'], ...extra })
  const rows = paidRows([model('big/one', '0.000002', '0.00001'), model('deepseek/flash', '0.00000015', '0.0000006'), model('free/one', '0', '0'),
    model('router/auto', '-1', '-1'), model('x/y:batch', '0.1', '0.1'), model('no/tools', '1', '1', { supported_parameters: [] }), model('no/price')])
  assert.deepEqual(rows.map(r => r.model), ['deepseek/flash', 'big/one'])
  assert.deepEqual(rows[0].price, { input: 0.15, output: 0.6 })
})
test('Questions accept loose shapes from small models and drop unusable ones', () => {
  const good = { question: 'Which style?', options: [{ label: 'Clean', description: 'White' }, 'Bold', 'Other', 'Bold'] }
  assert.deepEqual(questions({ questions: [good] })[0].options.map(o => o.label), ['Clean', 'Bold'])
  assert.equal(questions({ questions: JSON.stringify([good]) }).length, 1)
  assert.equal(questions(good).length, 1)
  assert.equal(questions({ questions: Array(9).fill(good) }).length, 4)
  for (const bad of [null, {}, { questions: 'nope' }, { questions: [null, { question: 'x', options: ['one'] }] }]) assert.deepEqual(questions(bad), [])
})
test('Answers map to labels, and made-up picks are ignored', () => {
  const list = questions({ questions: [{ question: 'One?', options: ['A', 'B'] }, { question: 'Many?', multiSelect: true, options: ['C', 'D'] }] })
  assert.deepEqual(answered(list, [{ picks: [1, 9, 'x'] }, { picks: [0, 1], other: ' mine ' }]).map(a => a.answer), ['B', 'C, D, mine'])
  assert.deepEqual(answered(list, [{ picks: [0], other: 'typed' }]).map(a => a.answer), ['typed', ''])
})
test('Skipping questions tells the model to carry on', async () => {
  const args = { questions: [{ question: 'One?', options: ['A', 'B'] }] }
  const text = async ask => (await hostCall({ tool: 'ask_user', arguments: args }, { ask })).contentItems[0].text
  assert.match(await text(async () => null), /best judgment/)
  assert.match(await text(async list => answered(list, [{ picks: [0] }])), /Answer: A/)
  assert.equal(await hostCall({ tool: 'write_file', arguments: {} }, {}), undefined)
})
test('Skills save, update, list and stay inside their folder', async () => {
  const root = await temp(), box = skills(path.join(root, 'skills'))
  assert.deepEqual(box.list(), [])
  box.save({ name: 'My Web Style!', description: 'Any\npage', instructions: 'Use blue.\n---\nBig text.' })
  assert.deepEqual(box.list(), [{ name: 'my-web-style', description: 'Any page' }])
  assert.equal(box.read('my web style').instructions, 'Use blue.\n---\nBig text.')
  box.save({ name: 'my-web-style', description: 'Pages', instructions: 'Use green.' })
  assert.equal(box.list().length, 1)
  assert.match(listing(box.list()), /my-web-style: Pages/)
  box.save({ name: '../../escape', description: 'x', instructions: 'x' })
  assert.deepEqual((await fs.readdir(root)), ['skills'])
  assert.equal(box.read('../../../etc/passwd'), null)
  for (const bad of [{}, { name: '///', description: 'x', instructions: 'x' }, { name: 'x', description: '', instructions: 'x' }]) assert.throws(() => box.save(bad))
})
for (const mode of ['ask', 'read']) test('Real engine: a skill is read, a question is answered and a skill is saved (' + mode + ')', { timeout: 60000 }, async t => {
  const folder = await temp(), userData = await temp(), box = skills(path.join(userData, 'skills')), requests = [], events = []
  box.save({ name: 'pages', description: 'Web pages', instructions: 'Always use teal.' })
  const calls = [['read_skill', { name: 'pages' }], ['ask_user', { questions: [{ question: 'Which style?', options: [{ label: 'Clean' }, { label: 'Bold' }] }] }],
    ['save_skill', { name: 'bold', description: 'Style', instructions: 'Go bold.' }]]
  const upstream = http.createServer(async (req, res) => {
    let raw = ''
    for await (const part of req) raw += part
    const i = requests.push(JSON.parse(raw)) - 1, call = calls[i]
    const delta = call ? { tool_calls: [{ id: 'c' + i, index: 0, type: 'function', function: { name: call[0], arguments: JSON.stringify(call[1]) } }] } : { content: 'Done' }
    res.writeHead(200, { 'Content-Type': 'text/event-stream' })
    res.end('data: ' + JSON.stringify({ choices: [{ delta, finish_reason: call ? 'tool_calls' : 'stop' }] }) + '\n\ndata: [DONE]\n\n')
  })
  upstream.listen(0, '127.0.0.1')
  await once(upstream, 'listening')
  const old = presets.llamacpp.base
  presets.llamacpp.base = 'http://127.0.0.1:' + upstream.address().port + '/v1'
  const chat = agent({ userData, catalog: { seen() {} }, environment: () => ({}), emit: (type, data) => events.push([type, data]), approve: async () => false,
    getTools: () => ({ call: async () => ({}), limit: async () => {} }), askUser: async list => answered(list, [{ picks: [1] }]),
    skills: { ...box, offer: async value => { box.save(value); return true } } })
  t.after(async () => { await chat.close(); presets.llamacpp.base = old; upstream.close() })
  await chat.turn({ folder, source: 'llamacpp', model: 'test-model', mode, review: review(folder) }, 'Build a page')
  assert.match(JSON.stringify(requests[0].messages), /Saved skills.*pages: Web pages/)
  assert.ok(!JSON.stringify(requests[0].messages).includes('Always use teal'))
  const outputs = requests.at(-1).messages.filter(m => m.role === 'tool').map(m => m.content)
  assert.match(outputs[0], /Always use teal/)
  assert.match(outputs[1], /Which style\?\s+Answer: Bold/)
  assert.match(outputs[2], /Skill saved/)
  assert.ok(box.read('bold') && events.some(([type, data]) => type === 'step' && data === 'Used skill pages'))
})
