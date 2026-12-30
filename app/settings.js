const sections = ['Model and keys', 'Skills', 'Safety', 'Appearance', 'Find free', 'About']
const row = (heading, note, control = '') => `<div class="setrow"><div class="l"><b>${heading}</b><span>${note}</span></div>${control}</div>`
const theme = (system = true) => seg('mode', [['dark', 'Dark'], ['light', 'Light'], ...(system ? [['system', 'System']] : [])], state.mode)
function appearanceSettings(full) {
  return row('Appearance', 'Follow the system or choose a theme.', theme()) +
    row('Reduce motion', 'Also respects your system preference.', toggle('motion', state.motion)) +
    row('Text size', 'Chat and file changes', seg('large', [['off', 'Default'], ['on', 'Large']], state.large ? 'on' : 'off')) +
    row('Click sounds', 'A quiet click when you press a key.', toggle('sounds', state.sounds)) +
    (full ? row('Meet Dot', 'See how ZipCode works in under a minute.', button('Watch the intro again', 'intro')) +
      row('Demo mode', 'Use the sample project and mask personal paths and keys.', toggle('demo', state.demo)) +
      row('Recording window', 'Fit a 1440 × 900 capture.', button('Resize', 'window', 'size')) +
      (state.demo ? row('Reset sample', 'Archive this take and restore the original files.', button('Reset', 'reset')) : '') : '')
}
function safety() {
  return row('Permissions', state.folder ? 'Commands and access outside this project' : 'Choose a folder to set permissions.',
    state.folder ? seg('permission', Object.entries(permissionNames), state.permission) : button('Open folder', 'go', 'folder')) +
    (state.allowed.map(r => row('Allowed folder', esc(r.label), button('Remove', 'remove', r.id))).join('') || row('Allowed folders', 'No folders have standing permission.'))
}
function modelSettings() {
  const id = state.source
  const key = presets[id]?.key
  return `<p>Keys are encrypted on this device. You can also set an environment variable.</p>` +
    row('Source', 'Where the model runs', button(esc(provider(id)) + (id === 'codex' ? paid() : state.paid ? paid('paid') : ''), 'sources')) +
    row('Model', 'See capabilities and evidence', button(esc(modelName()) + (id === 'codex' ? paid() : ''), 'picker', '', 'btn mono')) +
    row('Paid models', 'Use your own key for DeepSeek, Claude, GPT and more. Not free, but many cost pennies.', button('See paid models', 'paidList')) +
    (key ? row(esc(provider(id)) + ' key', esc(sources[id].account), `<span class="keyfield">${esc(key)} ${esc(state.keys[key])}</span>` + button('Replace', 'replace', id)) :
      id === 'codex' ? row('Your plan ' + paid(), esc(state.plan.name), button('Sign out', 'account', 'logout')) :
      row('Key storage', 'Local models need no key.', button('Manage keys', 'sources'))) +
    safety() + row('Appearance', 'Light is the default.', theme()) +
    row('Reduce motion', 'Turns off animations. Also respects your system setting.', toggle('motion', state.motion)) +
    `<p class="note">${esc(notice)}</p>`
}
function renderSettings() {
  $('.snav').innerHTML = sections.map(s => button(s, 'section', s, 'nav' + (s === section ? ' on' : ''))).join('') + dotGuy('mid')
  const pages = {
    'Model and keys': modelSettings,
    Skills: skillSettings,
    Safety: () => safety() + '<p>Read only disables commands and file edits. Commands with uncertain scope always require your approval. The workspace sandbox stays on.</p>',
    Appearance: () => appearanceSettings(true),
    'Find free': () => row('Live catalogs', 'Local servers and provider models', button('Check now', 'sweep')) +
      row('Offer feeds', feedCount + ' configured feeds. Unconfirmed leads stay separate.', button('View offers', 'offers')) +
      row('Status', 'See failed checks and retry.', button('All checks', 'checks')),
    About: () => `<p>${esc(notice)}</p>${row('Version', esc(state.version))}${['LICENSE', 'NOTICE', 'third_party/codex/LICENSE', 'third_party/codex/NOTICE'].map(f =>
      row(esc(f), '', button('Read', 'license', f))).join('')}`
  }
  $('.settings .body').innerHTML = `<h2>${section}</h2>` + pages[section]()
  Dot.mount()
}
function skillSettings() {
  return `<p>Skills are notes ZipCode follows in every new chat, so it gets better at working your way. It offers to save one when you correct it or it learns something worth repeating. You can also just say "save this as a skill".</p>
    <div class="line">${button('New skill', 'skillNew', '', 'btn go')}</div>` +
    (state.skills.map(s => row(esc(s.name), esc(s.description), `<span class="line">${button('Edit', 'skillEdit', s.name)}${button('Delete', 'skillDelete', s.name)}</span>`)).join('') ||
      row('No skills yet', 'Your saved skills show up here.'))
}
function skillEditor(skill) {
  openPopup('skill', skill ? 'Edit skill' : 'New skill', `<div class="form">
    <label>Name<input id="skillName" maxlength="48" placeholder="my-website-style" value="${esc(skill?.name)}"></label>
    <label>When should ZipCode use it?<input id="skillWhen" maxlength="200" placeholder="Any time I ask for a web page" value="${esc(skill?.description)}"></label>
    <label>What should it do?<textarea id="skillText" rows="9" maxlength="12000" placeholder="Use big rounded buttons, soft colors and short sentences.">${esc(skill?.instructions)}</textarea></label>
    <p>Never put keys or passwords in a skill. Your AI model reads it.</p>
    <div class="line"><span class="sp"></span>${button('Save skill', 'skillSave', skill?.name || '', 'btn go')}</div></div>`)
}
let loggingIn = false
function accountUI(code) {
  openPopup('account', 'Your ChatGPT plan (Codex)', `<div class="form">${paid()}
    <p>Already pay for ChatGPT? Use that plan here.</p>
    <p>Signing in with your ChatGPT plan is handled by Codex itself and is subject to OpenAI's terms.</p>
    ${state.plan.signedIn ? `<b>Signed in · ${esc(state.plan.name)}</b>
      <label>Model · paid plan<input id="planModel" placeholder="Plan default" value="${esc(state.source === 'codex' ? state.model : '')}"></label>
      <div class="line">${button('Sign out', 'account', 'logout')}${button('Use my plan', 'usePlan', '', 'btn go')}</div>` :
      loggingIn ? `<p>Waiting for sign-in…</p>${code ? link(esc(code.url), code.url) + '<code>' + esc(code.code) + '</code>' : ''}${button('Cancel', 'dismiss')}` :
        `<div class="line">${button('Sign in with ChatGPT', 'account', 'login', 'btn go')}${button('Use device code', 'account', 'device')}</div>`}
    </div>`)
}
async function accountRequest(value) {
  loggingIn = ['login', 'device'].includes(value)
  accountUI()
  try { state = await call('account', value) }
  finally {
    loggingIn = false
    if (popup === 'account') accountUI()
    if (screen === 'settings') renderSettings()
    chromeUI()
  }
}
function palette() {
  openPopup('palette', 'Commands', `<div class="q"><input id="query" placeholder="Type a command" aria-label="Find command"></div>
    <div id="matches"></div><div class="foot"><span><kbd>↑</kbd> <kbd>↓</kbd> Move</span><span><kbd>Enter</kbd> Run</span><span><kbd>Esc</kbd> Close</span></div>`, 'palette')
  matches()
}
function highlightCommand(item) {
  $('.it.on', modal)?.classList.remove('on')
  item.classList.add('on')
  item.scrollIntoView({ block: 'nearest' })
}
modal.addEventListener('focusin', e => {
  if (e.target.matches('.it')) highlightCommand(e.target)
})
function matches() {
  const q = $('#query').value.trim().toLowerCase()
  const list = [['free', 'Find free models now', 'sweep', '', 'Live catalogs and feeds'], ['keep-free', 'Switch to a free model', 'picker', '', shortcut('M')],
    ['folder', 'Open folder', 'go', 'folder', shortcut('O')], ['look', root.dataset.mode === 'dark' ? 'Light mode' : 'Dark mode', 'theme', '', shortcut('Shift L')],
    ['paid', 'Paid models', 'paidList', '', 'Not free, but cheap'], ['ok', 'Skills', 'section', 'Skills', '/skills'],
    ['settings', 'Settings', 'go', 'settings', shortcut(',')], ['new', 'New chat', 'newChat', '', shortcut('N')],
    ['setup', 'Set up a local model', 'toolStart', '/setup', '/setup'], ['hardware', 'Check my hardware', 'toolStart', '/hardware', '/hardware'], ['keep-free', 'Keep it free', 'toolStart', '/keep', '/keep'], ['chat', '/free', 'agentFree', '', 'Check free models and offers']]
    .filter(item => item[1].toLowerCase().includes(q))
  $('#matches').innerHTML = '<div class="grp">Actions</div>' + (list.map(([id, name, action, v, hint], i) =>
    button(icon(id) + name + '<span class="sp"></span><span class="d">' + hint + '</span>', action, v, 'it' + (!i ? ' on' : ''))).join('') || '<p>No matching commands.</p>')
}
