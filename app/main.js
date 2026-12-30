const { app, BrowserWindow, dialog, ipcMain, safeStorage, shell } = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const os = require('node:os')
const { presets, freeSources, select } = require('../engine/presets')
const { openAccount } = require('../engine/account')
const { sources } = require('../finder')
const { feeds } = require('../finder/feeds.json')
const { catalog, local } = require('./catalog')
const { review, read, archive } = require('./workspace')
const { agent } = require('./agent')
const { ask } = require('./ask')
const { skills, clean } = require('./skills')
const { answered } = require('../engine/host')
const paidSources = require('../engine/paid.json')
const preview = require('./preview')
preview.registerScheme()

app.setName('ZipCode')
// The app used to be called DrawBridge, Penny Code, Gift Code and DotBot: copy the newest old settings,
// recents, engine and finder data over once. Old folders are left as they were. Keys saved in the
// keychain under an old name can't be read back, so those are pasted again.
{
  const now = app.getPath('userData')
  const old = [['DotBot', 'dotbot-demo'], ['Gift Code', 'gift-code-demo'], ['Penny Code', 'penny-code-demo'], ['DrawBridge', 'drawbridge-demo']]
    .map(([name, demo]) => ({ dir: path.join(path.dirname(now), name), demo }))
    .find(o => fs.existsSync(path.join(o.dir, 'preferences.json')))
  if (old && !fs.existsSync(path.join(now, 'preferences.json'))) {
    try {
      fs.mkdirSync(now, { recursive: true })
      for (const [from, to] of [['codex-home'], ['finder-history'], ['logs'], ['sources.json'], ['Local Storage'], [old.demo, 'zipcode-demo']]) {
        const source = path.join(old.dir, from), target = path.join(now, to || from)
        if (fs.existsSync(source)) { fs.rmSync(target, { recursive: true, force: true }); fs.cpSync(source, target, { recursive: true }) }
      }
      const swap = (text, a, b) => text.split(a).join(b)
      let text = fs.readFileSync(path.join(old.dir, 'preferences.json'), 'utf8')
      text = swap(text, JSON.stringify(old.dir).slice(1, -1), JSON.stringify(now).slice(1, -1))
      fs.writeFileSync(path.join(now, 'preferences.json'), swap(text, old.demo, 'zipcode-demo'), { mode: 0o600 })
    } catch { /* start fresh if the old data can't be copied */ }
  }
}
fs.mkdirSync(app.getPath('userData'), { recursive: true })
// Match the native canonical path used by the engine, including Windows folder redirection.
const userData = fs.realpathSync.native(app.getPath('userData'))
const config = path.join(userData, 'preferences.json')
const prefs = {
  mode: 'light', introSeen: false, motion: false, large: false, sounds: false, demo: false, recents: [], permissions: {}, vault: {},
  ...(fs.existsSync(config) ? JSON.parse(fs.readFileSync(config)) : {})
}
const save = () => fs.writeFileSync(config, JSON.stringify(prefs), { mode: 0o600 })
let demo = process.argv.includes('--demo') || prefs.demo
let sounds = demo || prefs.sounds
const sample = path.join(userData, 'zipcode-demo')
let win, folder, activeReview, selected = demo ? {} : prefs.selected || {}
let account, login, plan = {}, usage, waiting, attachment, changing = false
const envNames = new Set([...feeds.map(f => f.env), ...Object.values(presets).map(p => p.key), 'CLOUDFLARE_ACCOUNT_ID'].filter(Boolean))
function environment() {
  const env = {}
  for (const key of envNames) {
    if (process.env[key]) env[key] = process.env[key]
    if (prefs.vault[key]) {
      try { env[key] = safeStorage.decryptString(Buffer.from(prefs.vault[key], 'base64')) } catch { /* Keychain unavailable */ }
    }
  }
  return env
}
function store(key, value) {
  if (!value) return
  if (!envNames.has(key) || !safeStorage.isEncryptionAvailable() ||
      safeStorage.getSelectedStorageBackend?.() === 'basic_text') throw Error('No keychain')
  prefs.vault[key] = safeStorage.encryptString(value).toString('base64')
  save()
}
let streaming = ''
function masked(text) {
  if (!text) return text
  for (const secret of Object.values(environment())) if (secret.length >= 4) text = text.replaceAll(secret, '[hidden]')
  if (!demo) return text
  return text.replaceAll(new RegExp(RegExp.escape(os.homedir()), 'ig'), '~')
    .replace(/(?:[a-z]:)?[\\/]+(?:users|home)[\\/]+[^\\/\s"']+/ig, '~')
}
function emit(type, data) {
  if (win?.isDestroyed() !== false) return
  if (type === 'usage') usage = data
  if (type === 'delta') {
    streaming += data
    type = 'stream'
    data = streaming
  }
  if (['answer', 'step'].includes(type)) streaming = ''
  if (typeof data === 'string') data = masked(data)
  if (type === 'activity') data = { ...data, detail: data.detail && masked(data.detail), output: data.output && masked(data.output) }
  if (type === 'changes') data = data.map(file => ({ ...file, name: masked(file.name),
    hunks: file.hunks.map(h => ({ ...h, lines: h.lines.map(masked) })) }))
  win.webContents.send('update', type, data)
}
// One popup at a time. Anything else the model asks for waits its turn. Stop answers all of them with "no".
let prompts = Promise.resolve(), stops = 0
function prompt(kind, data, none) {
  const started = stops
  const job = prompts.then(async () => {
    if (started !== stops) return none
    waiting = { kind, none, ...Promise.withResolvers() }
    emit(kind, data)
    return waiting.promise
  })
  prompts = job.catch(() => {})
  return job
}
function settle(kind, value) {
  if (waiting?.kind !== kind) return
  const { resolve } = waiting
  waiting = null
  resolve(value)
}
function dropPrompts() { stops++; if (waiting) settle(waiting.kind, waiting.none) }
const approve = ({ command, outside }) => prompt('approval', { command: masked(command), outside }, false)
async function askUser(list) {
  const answers = await prompt('question', list.map(q => ({ ...q, question: masked(q.question) })), null)
  return answers && answered(list, answers)
}
const library = () => skills(path.join(userData, demo ? 'demo-skills' : 'skills'))
const skillBox = {
  list: () => library().list(),
  read: name => library().read(name),
  // Skills steer every later chat, so the person always sees one before it is kept.
  async offer(value) {
    const skill = clean({ name: value?.name, description: masked(value?.description), instructions: masked(value?.instructions) })
    if (!await prompt('skill', { ...skill, update: Boolean(library().read(skill.name)) }, false)) return false
    library().save(skill)
    emit('skills', library().list())
    emit('step', 'Saved skill ' + skill.name)
    return true
  }
}
const finder = catalog(userData, environment, emit)
const chat = agent({ userData, catalog: finder, environment, emit, approve, askUser, skills: skillBox, getTools, redact: masked })
let dotChat
let checklist, generation = 0
function resetTools() {
  generation++
  checklist = null
  emit('checklist', null)
}
function getTools() {
  if (checklist) return checklist
  const created = generation
  checklist = require('../tools').createTools({
    ...require('../tools/runtime'), userData, folder, env: environment(), current: selected, catalog: finder, external,
    progress: message => emit('toolProgress', message),
    publish(card) {
      if (generation !== created) return
      emit('checklist', { ...card, say: masked(card.say) })
    },
    async select(target, verified) {
      if (created !== generation || !freeSources.includes(target.source)) throw Error('Expired choice')
      if (verified) await finder.scan('models')
      await chat.switchModel()
      const provider = select({ ...target, accountId: environment().CLOUDFLARE_ACCOUNT_ID })
      if (provider.mode === 'native') {
        await require('../engine/config').writeConfig(provider, provider.base, userData, mode() === 'read' ? 'never' : 'on-request')
      }
      chooseModel(target)
      if (verified) finder.seen(target.source, target.model, true)
      emit('state', view())
    }
  })
  return checklist
}
const label = dir => dir === sample ? 'Sample folder' : masked(dir.replace(os.homedir(), '~'))
const mode = () => prefs.permissions[folder] || 'ask'
function view() {
  const env = environment()
  const keys = {}
  for (const name of envNames) if (env[name]) keys[name] = demo || env[name].length <= 4 ? '••••' : '••••' + env[name].slice(-4)
  const recents = (demo ? [] : prefs.recents.filter(dir => dir !== sample)).concat(sample).map((dir, id) => {
    const row = { name: path.basename(dir), label: label(dir), id, sample: dir === sample }
    try { row.count = fs.readdirSync(dir, { withFileTypes: true }).filter(e => e.isFile()).length } catch { row.missing = true }
    return row
  })
  const allowed = Object.keys(prefs.permissions).map((dir, id) => ({ id, label: label(dir), dir }))
    .filter(r => prefs.permissions[r.dir] === 'allow' && (!demo || r.dir === sample)).map(({ id, label }) => ({ id, label }))
  return { ...selected, folder: folder && path.basename(folder), folderKey: demo ? 'demo' : folder, skills: library().list(), mode: prefs.mode, motion: prefs.motion, large: prefs.large,
    demo, sounds, permission: mode(), allowed, keys, locked: Object.keys(prefs.vault).filter(name => !env[name]), recents, plan, usage, version: app.getVersion() }
}
function useFolder(dir) {
  if (!dir || !path.isAbsolute(dir) || !fs.statSync(dir).isDirectory()) throw Error('Folder unavailable')
  const real = fs.realpathSync.native(dir)
  if ((demo && real !== sample) || real === path.parse(real).root || real === os.homedir() ||
      real.split(path.sep).some(p => /^\.codex$/i.test(p)) ||
      (real !== sample && [real, userData].some((r, i) => !path.relative(r, i ? real : userData).startsWith('..')))) throw Error('Choose a project folder')
  folder = real
  chat.reset()
  activeReview = review(folder)
  attachment = null
  if (!demo) {
    prefs.recents = [folder, ...prefs.recents.filter(d => d !== folder)].slice(0, 7)
    save()
  }
}
function createSample() {
  if (!fs.existsSync(sample)) fs.cpSync(require('../engine/paths').sample, sample, { recursive: true })
}
async function external(link) {
  const url = new URL(link)
  if (url.protocol !== 'https:' || url.username || url.password) throw Error('Invalid link')
  await shell.openExternal(url.href)
}
async function refreshAccount() {
  const state = await account.status()
  plan = { signedIn: state.signedIn, name: state.plan }
  usage = plan.signedIn ? await account.usage() : null
  emit('state', view())
}
async function accountAction(action) {
  account ??= await openAccount({ userData, onEvent(type, data) {
    if (type === 'usage') emit(type, data)
  } })
  if (action === 'logout') {
    await account.signOut()
    if (selected.source === 'codex') selected = {}
    if (prefs.selected?.source === 'codex') { prefs.selected = null; save() }
  }
  if (['login', 'device'].includes(action)) {
    const result = await account.signIn({
      deviceCode: action === 'device', openUrl: external, onStarted: id => { login = id },
      showCode: ({ url, code }) => emit('device', { url, code })
    }).finally(() => { login = undefined })
    if (!result.success) throw Error('Login stopped')
  }
  await refreshAccount()
}
function chooseModel({ source, model, key, accountId, agreed }) {
  if (!Object.hasOwn(presets, source)) throw Error('Unknown source')
  if (source === 'codex' && !plan.signedIn) throw Error('Sign in first')
  const paid = Boolean(presets[source].billed || (source === 'openrouter' && (finder.data.paid.some(r => r.model === model) ||
    (selected.paid && selected.source === source && selected.model === model))))
  // Never start spending someone's credit unless they pressed the button that says so.
  if (paid && agreed !== true) throw Error('Confirm the paid model first')
  if ([...local, 'openrouter', 'nvidia', 'huggingface'].includes(source) &&
      !paid && !finder.data.rows.some(r => r.source === source && r.model === model)) throw Error('Refresh this catalog')
  select({ source, model, accountId: accountId || environment().CLOUDFLARE_ACCOUNT_ID })
  if (source === 'cloudflare') store('CLOUDFLARE_ACCOUNT_ID', accountId)
  if (presets[source].key) {
    store(presets[source].key, key?.trim())
    if (!environment()[presets[source].key]) throw Error('Enter a key')
  }
  selected = { source, model, ...(paid && { paid }) }
  if (!demo) { prefs.selected = selected; save() }
  if (model) finder.seen(source, model)
  if (key && !presets[source].billed) finder.scan(source === 'openrouter' ? 'models' : 'offers')
}
async function update(action, value) {
  if (chat.busy || changing) throw Error('Busy')
  changing = true
  try {
    if (activeReview?.view().length && ['folder', 'drop', 'demo', 'reset'].includes(action)) return { error: 'Keep or undo the pending edits first.' }
    await chat.switchModel()
    resetTools()
    switch (action) {
      case 'account': await accountAction(value); break
      case 'select': chooseModel(value); break
      case 'folder': {
        if (value === 'choose' && !demo) {
          const result = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] })
          if (result.canceled) return { cancelled: true }
          useFolder(result.filePaths[0])
        } else {
          const row = value === 'choose' ? { sample: true } : view().recents[value]
          useFolder(row.sample ? sample : prefs.recents[row.id])
        }
        break
      }
      case 'drop': useFolder(value); break
      case 'newChat':
        if (value != null && typeof value !== 'string') throw Error('Invalid chat')
        chat.reset(value || '')
        attachment = null
        break
      case 'permission':
        if (!folder || !['ask', 'allow', 'read'].includes(value)) throw Error('Choose a folder')
        prefs.permissions[folder] = value
        save()
        break
      case 'remove': {
        if (!view().allowed.some(r => r.id === value)) throw Error('Unknown folder')
        delete prefs.permissions[Object.keys(prefs.permissions)[value]]
        save()
        break
      }
      case 'reset':
        if (!demo) throw Error('Demo only')
        await archive(sample)
        createSample()
        useFolder(sample)
        delete prefs.permissions[sample]
        selected = {}
        save()
        break
      case 'demo':
        chat.reset()
        demo = prefs.demo = Boolean(value)
        sounds = demo || prefs.sounds
        folder = activeReview = attachment = null
        selected = demo ? {} : prefs.selected || {}
        if (demo) useFolder(sample)
        save()
        break
    }
    return view()
  } finally { changing = false }
}
async function invoke(action, value) {
  switch (action) {
    case 'boot':
      return { state: view(), data: finder.data, sources: { ...sources, ...paidSources }, presets, freeSources, local, closed: finder.seed,
        feedCount: feeds.length, notice: 'ZipCode. Built on the open-source Codex CLI by OpenAI (Apache-2.0). Not affiliated with or endorsed by OpenAI.' }
    case 'scan': finder.scan(value); return
    case 'seen': finder.seen(value.source, value.model); return
    case 'link': await external(value); return
    case 'cancel':
      if (login !== undefined) await account.cancel(login)
      return
    case 'window':
      if (value === 'close') win.close()
      if (value === 'min') win.minimize()
      if (value === 'max') win.isMaximized() ? win.unmaximize() : win.maximize()
      if (value === 'size') { win.unmaximize(); win.setContentSize(1440, 900); win.center() }
      return
    case 'license':
      if (!['LICENSE', 'NOTICE', 'third_party/codex/LICENSE', 'third_party/codex/NOTICE'].includes(value)) throw Error('Invalid licence')
      return fs.readFileSync(path.resolve(__dirname, '..', value), 'utf8')
    case 'pref': {
      const { key, val } = value
      if (key === 'mode' && ['light', 'dark', 'system'].includes(val)) prefs.mode = val
      if (['motion', 'large', 'introSeen'].includes(key)) prefs[key] = Boolean(val)
      if (key === 'sounds') { sounds = Boolean(val); if (!demo) prefs.sounds = sounds }
      save()
      return view()
    }
    case 'attach': {
      if (!folder) throw Error('Choose a folder')
      const result = await dialog.showOpenDialog(win, { defaultPath: folder, properties: ['openFile'] })
      if (result.canceled) return
      const name = path.relative(folder, result.filePaths[0])
      await read(folder, name)
      attachment = name
      return name
    }
    case 'preview': return { entry: await preview.entry(folder) }
    case 'openPreview': {
      const page = await preview.entry(folder)
      if (page) await shell.openPath(path.join(folder, page))
      return
    }
    case 'answer': settle('approval', value === true); return
    case 'answerQuestion': settle('question', Array.isArray(value) ? value : null); return
    case 'answerSkill': settle('skill', value === true); return
    case 'skillRead': return library().read(value)
    case 'skillSave': {
      const { was, ...skill } = value
      const saved = library().save(skill)
      if (was && was !== saved.name && library().read(was)) await shell.trashItem(library().file(was))
      return view()
    }
    case 'skillDelete':
      if (library().read(value)) await shell.trashItem(library().file(value))
      return view()
    case 'stop': dropPrompts(); resetTools(); await chat.close(); return
    case 'toolChoice': {
      if (changing || chat.busy || !checklist) throw Error('Expired option')
      const initialSelection = selected
      changing = true
      try {
        const card = await checklist.click(value)
        if (card.done && (card.connect || selected !== initialSelection)) {
          if (card.connect) await chat.switchModel()
          resetTools()
        }
      } finally { changing = false }
      return
    }
    case 'dotAsk': {
      dotChat?.abort()
      const mine = dotChat = new AbortController()
      const reply = await ask({ ...selected, env: environment(), messages: value?.messages, context: value?.context, signal: mine.signal,
        onText: text => { if (mine === dotChat) emit('dotText', text) } })
      return { ...reply, text: masked(reply.text) }
    }
    case 'dotStop': dotChat?.abort(); return
    case 'planLimit':
      if (selected.source === 'codex' && folder && (usage?.limitReached || usage?.allowed === false || usage?.primary?.usedPercent >= 100)) {
        await getTools().limit({ message: 'Usage limit', resetsAt: usage.primary?.resetsAt })
      }
      return
    case 'review':
      if (changing || chat.busy) throw Error('Busy')
      try { await activeReview.decide(value.name, value.undo) } finally { emit('changes', activeReview.view()) }
      return
    case 'turn':
      if (changing || chat.busy || typeof value.text !== 'string' || !value.text.trim()) throw Error('Busy')
      if (value.text !== '/free' && selected.source === 'codex' && !plan.signedIn) throw Error('Sign in')
      streaming = ''
      await chat.turn({ folder, ...selected, mode: mode(), review: activeReview }, value.text, value.attach && attachment)
      if (selected.source === 'openrouter') finder.scan('models')
      if (selected.source === 'codex' && account) await refreshAccount()
      return
    default: return update(action, value)
  }
}
app.whenReady().then(async () => {
  preview.servePreview(() => folder)
  if (process.platform === 'darwin') app.dock.setIcon(path.join(__dirname, 'icon.png'))
  createSample()
  if (demo) useFolder(sample)
  else if (selected.source && prefs.recents[0]) {
    try { useFolder(prefs.recents[0]) } catch { /* moved or deleted: ask for a folder */ }
  }
  win = new BrowserWindow({ title: 'ZipCode', width: 1440, height: 900, minWidth: 1024, minHeight: 660,
    ...(process.platform === 'darwin' ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 18, y: 18 } } : { frame: false }),
    icon: path.join(__dirname, 'icon.png'), show: false, backgroundColor: !prefs.introSeen && !demo ? '#1463F3' : prefs.mode === 'dark' ? '#000000' : '#FFFFFF', useContentSize: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true, nodeIntegration: false } })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', e => e.preventDefault())
  // The Preview pane may only show the open folder's own pages
  win.webContents.on('will-frame-navigate', e => { if (!e.isMainFrame && !e.url.startsWith(preview.scheme + ':')) e.preventDefault() })
  win.webContents.session.setPermissionRequestHandler((_, __, respond) => respond(false))
  ipcMain.handle('retro', async (event, action, value) => {
    if (event.senderFrame !== win.webContents.mainFrame) return
    try { return await invoke(action, value) }
    catch (error) {
      if (action === 'turn' && error.say) return { error: masked(error.say), code: error.code }
      const messages = { select: 'Check the model, account details and system keychain.', review: 'The file changed on disk. Nothing was overwritten.',
        account: 'Sign-in unavailable or cancelled. Try again or use a device code.', turn: 'The turn stopped. Check your model and connection.',
        skillSave: 'Fill in the name, when to use it and the instructions.', attach: 'Choose a small text file inside the project.', drop: 'Choose a project folder.', preview: 'Add an index.html file to preview.' }
      return { error: changing || chat.busy ? 'Finish the current action first.' : messages[action] || 'That action is unavailable. Try again.' }
    }
  })
  win.once('ready-to-show', () => win.show())
  await win.loadFile(path.join(__dirname, 'app.html'), !prefs.introSeen && !demo ? { query: { intro: '1' } } : {})
  if (selected.source === 'codex') update('account', 'status').catch(() => emit('limit'))
})
app.on('window-all-closed', () => { dropPrompts(); dotChat?.abort(); chat.close(); account?.close(); app.quit() })
