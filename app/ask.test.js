const { test } = require('node:test')
const assert = require('node:assert/strict')
const { ask, prompt, offline } = require('./ask')
const messages = [{ role: 'user', content: 'How do I undo a change?' }]
const stream = text => new Response(text.split(' ').map(w => 'data: ' + JSON.stringify({ choices: [{ delta: { content: w + ' ' } }] }) + '\n\n').join('') + 'data: [DONE]\n\n')
const base = { source: 'openrouter', model: 'some/model:free', env: { OPENROUTER_API_KEY: 'secret-key' }, messages, wait: 0 }

test('Dot answers from the guide before a model is connected, without any request', async () => {
  const fetchImpl = () => { throw Error('No request expected') }
  assert.deepEqual(await ask({ env: {}, messages, fetchImpl }), { text: offline('undo'), from: 'none' })
  assert.equal((await ask({ ...base, env: {}, fetchImpl })).from, 'none')
  assert.match(offline('How do I undo a change?'), /Undo/)
  assert.match(offline('where do I get a free key'), /OpenRouter/)
  assert.match(offline('teach me to code'), /HTML/)
})
test('Dot streams from the connected model with the guide and screen, and never sends the key in the text', async () => {
  let sent, seen = []
  const result = await ask({ ...base, context: { folder: 'my-site', error: 'Busy' }, onText: t => seen.push(t),
    fetchImpl: async (url, options) => { sent = { url, ...options }; return stream('Click Undo') } })
  assert.deepEqual(result, { text: 'Click Undo', from: 'model' })
  assert.equal(seen.length, 2)
  assert.equal(sent.url, 'https://openrouter.ai/api/v1/chat/completions')
  assert.ok(sent.body.includes('my-site') && sent.body.includes('Keep and Undo'))
  assert.ok(!sent.body.includes('secret-key') && !JSON.parse(sent.body).tools)
})
test('A busy model is retried once, then the guide answers', async () => {
  let calls = 0
  const busy = await ask({ ...base, fetchImpl: async () => { calls++; return new Response('', { status: 429 }) } })
  assert.equal(calls, 2)
  assert.equal(busy.from, 'busy')
  assert.match(busy.text, /Undo/)
  calls = 0
  assert.equal((await ask({ ...base, fetchImpl: async () => ++calls === 1 ? new Response('', { status: 503 }) : stream('Hi there') })).text, 'Hi there')
})
test('Screen details are capped and bad chats are refused', async () => {
  assert.ok(prompt({ code: 'x'.repeat(90000) }).length < 14000)
  await assert.rejects(ask({ ...base, messages: 'hello' }))
  await assert.rejects(ask({ ...base, messages: [{ role: 'assistant', content: 'hi' }] }))
})
