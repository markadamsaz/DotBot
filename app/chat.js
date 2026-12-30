const displayText = text => state.demo ? text.replace(/(?:[a-z]:)?[\\/]+(?:users|home)[\\/]+[^\\/\s"']+/ig, '~') : text
let messages = [], changes = [], currentFile = 0, attachment, busy = false, approval, skillOffer = null, draft = '', previewPending = false
let checklist, toolBusy = false, progressText = ''
// Live activity, collapsible commands and the Preview pane
let activity = null, activitySince = 0, activityTimer, lastOutput = ''
let rightTab = 'preview', previewEntry = null, previewStamp = Date.now()
const openSteps = new Set()
let approvalOpen = false
let paneOpen = false, turning = null, keyShown = false, builtPage = false
// Past chats stay on this computer. Demo chats are never written to disk.
const MAX_CHATS = 40
let chatId = crypto.randomUUID()
let chats = (() => { try { return JSON.parse(localStorage.getItem('chats')) || [] } catch { return [] } })()
const chatTitle = () => messages.find(m => m.role === 'u')?.text.slice(0, 60) || 'New chat'
function storeChats() {
  try { localStorage.setItem('chats', JSON.stringify(chats.filter(c => c.folder !== 'demo'))) } catch { /* storage full: keep this session only */ }
}
function saveChat() {
  if (!messages.some(m => m.role === 'u')) return
  const entry = { id: chatId, folder: state.folderKey, title: chatTitle(), messages: messages.map(m => ({ ...m, stream: false })) }
  chats = [entry, ...chats.filter(c => c.id !== chatId)].slice(0, MAX_CHATS)
  storeChats()
}
async function stopTurn() {
  if (toolBusy) throw Error('Finish the current action first.')
  if (!busy) return
  await call('stop')
  await turning
}
async function newChat() {
  await stopTurn()
  if (messages.length || checklist) {
    state = await call('newChat')
    const pending = changes // unreviewed edits belong to the folder, not the chat
    clearChat()
    changes = pending
  }
  show('chat')
}
async function openChat(id) {
  if (id === chatId) return show('chat')
  const saved = chats.find(c => c.id === id)
  if (!saved) return
  await stopTurn()
  state = await call('newChat', saved.messages.filter(m => ['u', 'a', 'qa'].includes(m.role))
    .map(m => ({ u: 'User: ', a: 'Assistant: ', qa: 'User answered: ' })[m.role] + m.text).join('\n').slice(-12000))
  const pending = changes
  clearChat()
  changes = pending
  chatId = id
  messages = saved.messages.map(m => ({ ...m }))
  show('chat')
}
async function deleteChat(id) {
  if (id === chatId) await newChat()
  chats = chats.filter(c => c.id !== id)
  storeChats()
  chromeUI()
}
const missingKey = () => { const key = presets[state.source]?.key; return key && !state.keys[key] ? key : '' }
const LONG = 64
const isLong = text => text.length > LONG || text.includes('\n')
const firstLine = text => { const line = text.split('\n')[0]; return line.length > LONG ? line.slice(0, LONG) + '…' : line + (text.includes('\n') ? ' …' : '') }
function checklistView(card) {
  const gate = card.needs_approval
  const heading = gate ? 'Approval needed' : card.tool === 'keep_free' ? 'Keep free' : 'Local setup'
  const disabled = busy || toolBusy ? 'disabled' : ''
  const pick = (id, label, cls = 'btn') => button(esc(label), 'toolChoice', id, cls, disabled)
  return `<section class="paper checklist"><span class="idx">${heading}</span>
    <b>${esc(card.say)}</b>
    ${card.tool === 'keep_free' ? '<small>Online models receive recent chat text with your next message.</small>' : ''}
    ${gate ? `<code>${esc(gate.command)}</code>${gate.url === gate.command ? '' : '<small>' + esc(gate.url) + '</small>'}
      <strong>${esc(gate.size)}</strong><div class="line">${pick('skip', 'Skip')}${pick('install', gate.kind === 'model' ? 'Install' : 'Open official page', 'btn go')}</div>`
      : `<div class="picks">${card.options.map(o => pick(o.id, o.label)).join('')}</div>`}
    <span role="status">${esc(progressText)}</span></section>`
}
function sessionList() {
  const list = chats.filter(c => c.folder === state.folderKey)
  return list.map(c => `<div class="sessrow${c.id === chatId && screen === 'chat' ? ' on' : ''}">${button(esc(c.title), 'openChat', c.id, 'sess', `title="${esc(c.title)}"`)}
    ${button('×', 'deleteChat', c.id, 'sessx', `aria-label="Delete chat ${esc(c.title)}" title="Delete chat"`)}</div>`).join('') || '<p class="none">Your chats show up here.</p>'
}
function clearChat() {
  messages = []
  chatId = crypto.randomUUID()
  paneOpen = false
  changes = []
  currentFile = 0
  draft = ''
  previewPending = false
  attachment = approval = skillOffer = null
  Questions.close()
  checklist = null
  openSteps.clear()
  approvalOpen = false
  previewEntry = null
}
function renderChat() {
  $('.composer .in').value = draft
  $('.composer .model').textContent = modelName().split('/').pop() + (state.source === 'codex' ? ' · paid plan' : state.paid ? ' · paid' : '')
  $('.composer .attach').innerHTML = attachment ? '× ' + esc(attachment) : icon('new')
  $('.composer .perm').textContent = permissionNames[state.permission]
  if (!$('.perch .buddy')) $('.perch').insertAdjacentHTML('afterbegin', dotGuy())
  const key = missingKey(), note = $('.keynote')
  note.hidden = !key
  if (key) note.innerHTML = `<span>${state.locked.includes(key) ? 'Your saved ' + esc(provider(state.source)) + ' key was locked to the app\'s old name. Paste it once more.'
    : 'Add your ' + esc(provider(state.source)) + ' key to start chatting.'}</span>${button('Paste key', 'fixKey', '', 'btn go')}`
  renderMessages(true)
  renderChanges()
  renderActivity()
  if (key && !keyShown) Dot.play('key')
  keyShown = Boolean(key)
  refreshPreview(false)
  if (Questions.isOpen()) return Questions.render(true)
  $('.composer .in').focus()
}
function stepView(text, i) {
  const kind = text.startsWith('Edited') ? 'write-file' : /^(Saved|Used) skill /.test(text) ? 'ok' : 'run-command'
  if (!isLong(text)) return `<div class="step">${icon(kind)}<span class="clip">${esc(text)}</span></div>`
  return `<details class="step fold" data-step="${i}" ${openSteps.has(i) ? 'open' : ''}><summary>${icon(kind)}<span class="clip">${esc(firstLine(text))}</span><span class="more">Show</span></summary><pre>${esc(text)}</pre></details>`
}
function commandView(command) {
  if (!isLong(command)) return `<code>${esc(command)}</code>`
  const lines = command.split('\n').length
  return `<details class="cmd" ${approvalOpen ? 'open' : ''}><summary><code class="clip">${esc(firstLine(command))}</code>
    <span class="more">${lines > 1 ? lines + ' lines · ' : ''}${approvalOpen ? 'Hide' : 'Show full command'}</span></summary><pre>${esc(command)}</pre></details>`
}
const inline = text => text.replace(/`([^`\n]+)`/g, '<code>$1</code>').replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
// A small, safe subset of Markdown. Everything is escaped before any tag is added.
function messageText(text) {
  return text.split(/^```/m).map((part, i) => {
    if (i % 2) return `<pre>${esc(part.replace(/^[^\n]*\n?/, '').replace(/\n$/, ''))}</pre>`
    let html = '', list = '', para = []
    const flush = () => { if (para.length) html += '<p>' + para.join('<br>') + '</p>'; para = [] }
    const end = () => { if (list) html += `</${list}>`; list = '' }
    for (const line of part.split('\n')) {
      const heading = /^#{1,6}\s+(.+)/.exec(line), item = /^\s*(?:[-*]|(\d+)[.)])\s+(.+)/.exec(line)
      if (item) {
        flush()
        const kind = item[1] ? 'ol' : 'ul'
        if (list !== kind) { end(); html += item[1] ? `<ol start="${item[1]}">` : '<ul>'; list = kind }
        html += '<li>' + inline(esc(item[2])) + '</li>'
      } else if (heading) { flush(); end(); html += '<h4>' + inline(esc(heading[1])) + '</h4>' }
      else if (!line.trim()) flush()
      else { end(); para.push(inline(esc(line))) }
    }
    flush(); end()
    return html
  }).join('')
}
function answersView(m) {
  return `<dl class="qa">${m.rows.map(([q, a]) => `<dt>${esc(q)}</dt><dd>${a ? esc(a) : '<i>Skipped</i>'}</dd>`).join('')}</dl>`
}
function skillView(s) {
  return `<div class="paper approve"><div class="q"><span class="idx">${s.update ? 'Better skill' : 'New skill'}</span>
    <b>${s.update ? 'Update' : 'Save'} "${esc(s.name)}" so every new chat knows this?</b><p>${esc(s.description)}</p>
    <pre class="skilltext">${esc(s.instructions)}</pre></div>
    ${button('Not now', 'answerSkill', 'no')}${button(s.update ? 'Update skill' : 'Save skill', 'answerSkill', 'yes', 'btn go')}</div>`
}
function errorView(m, last) {
  const actions = !last ? '' : m.code === 'key' ? button('Paste key', 'fixKey', '', 'btn go') : m.code === 'new' ? button('New chat', 'newChat', '', 'btn go')
    : button('Try again', 'again', '', 'btn go') + button('Switch model', 'picker')
  return `<div class="err" role="alert"><p>${esc(m.text)}</p>${actions && `<div class="line">${actions}</div>`}</div>`
}
function renderMessages(force = false) {
  const list = $('.msgs')
  if (!list) return
  const bottom = list.scrollHeight - list.clientHeight - list.scrollTop < 60
  list.innerHTML = messages.map((m, i) => m.role === 'step' ? stepView(m.text, i) :
    m.role === 'qa' ? answersView(m) :
    m.role === 'err' ? errorView(m, i === messages.length - 1 && !busy) :
    `<div class="${m.role}">${m.role === 'u' ? inline(esc(m.text)) : messageText(m.text)}${m.stream ? '<span class="caret"></span>' : ''}</div>`).join('') ||
    `<div class="welcome">${dotGuy('big')}<h2>What should we build?</h2><p>${state.permission === 'read' ? 'Ask about a file in this folder.' : 'Describe a change or attach a file to get started.'}</p>
    ${state.demo ? button('Make this a website about my dog', 'dog') : ''}</div>`
  if (checklist) list.innerHTML += checklistView(checklist)
  if (approval) list.innerHTML += `<div class="paper approve"><div class="q"><span class="idx">Approval needed</span>
    <b>${approval.outside ? 'This may access files outside the folder' : 'Run this command?'}</b>${commandView(approval.command)}</div>
    ${button('Skip', 'answer', 'no')}${button('Run once', 'answer', 'yes', 'btn go')}</div>`
  if (skillOffer) list.innerHTML += skillView(skillOffer)
  const fresh = !messages.length && !checklist && !approval && !skillOffer
  $('.thread').classList.toggle('fresh', fresh)
  $('.starters').innerHTML = fresh ? button('Teach me to code', 'askDot', 'Teach me to code', 'chip') + button('Find free models', 'agentFree', '', 'chip') + button('Set up a local model', 'toolStart', '/setup', 'chip') +
    button('Check my hardware', 'toolStart', '/hardware', 'chip') + button('Keep it free', 'toolStart', '/keep', 'chip') : ''
  Dot.mount()
  updateSend()
  if (bottom || force || approval || skillOffer) list.scrollTop = list.scrollHeight
}
function updateSend() {
  const send = $('.send')
  const label = busy ? 'Stop' : 'Send'
  if (!send.firstChild || send.ariaLabel !== label) {
    send.innerHTML = icon(busy ? 'error' : 'send')
    send.ariaLabel = send.title = label
  }
  send.disabled = toolBusy || (!busy && !draft.trim())
}
function renderChanges() {
  const pane = $('.changes')
  if (!pane) return
  const count = changes.length
  const totals = file => {
    const types = file.hunks.flatMap(h => h.lines.map(l => l[0]))
    return `<span class="n"><span class="p">+${types.filter(x => x === '+').length}</span> <span class="m">-${types.filter(x => x === '-').length}</span></span>`
  }
  const pair = all => ['Undo', 'Keep'].map(a => button(a + (all ? ' all' : ''), 'review', a + (all ? 'All' : ''), 'btn', busy ? 'disabled' : '')).join('')
  pane.innerHTML = `<div class="head"><b>Changes</b><span class="muted mono">${count} file${count === 1 ? '' : 's'}</span><span class="sp"></span>${count ? pair(true) : ''}</div>`
  if (!count) {
    pane.innerHTML += `<div class="empty">${icon('write-file')}<b>No pending edits</b><p>File changes will appear here for review.</p></div>`
    return
  }
  if (!changes[currentFile]) currentFile = 0
  const file = changes[currentFile]
  pane.innerHTML += `<div class="files">${changes.map((f, i) => button(icon('write-file') + '<span class="clip">' + esc(f.name) + '</span>' + totals(f),
    'file', i, 'file' + (i === currentFile ? ' on' : ''))).join('')}</div>
    <div class="paper diff"><div class="dh"><span>${esc(file.name)}</span><span class="sp stripes"></span><span class="idx">${currentFile + 1} / ${count}</span></div><div class="codebox"><table>
    ${file.hunks.map(h => {
      let a = h.oldStart, b = h.newStart
      return `<tr class="hunk"><td></td><td class="code">@@ -${a},${h.oldLines} +${b},${h.newLines} @@</td></tr>` +
        h.lines.map(l => {
          if (l.startsWith('\\')) return '<tr class="hunk"><td></td><td class="code">' + esc(l.slice(1)) + '</td></tr>'
          const cls = l.startsWith('+') ? 'add' : l.startsWith('-') ? 'del' : 'ctx'
          const line = cls === 'del' ? a : b
          if (cls !== 'add') a++
          if (cls !== 'del') b++
          return `<tr class="${cls}"><td class="ln">${line}</td><td class="code">${esc(l.slice(1))}</td></tr>`
        }).join('')
    }).join('')}</table></div><div class="acts">${pair(false)}</div></div>`
}
function fixKey() { connect(state.source, state.model, true) }
async function send(text, retryAttach = false) {
  if (busy || toolBusy || !text.trim()) return
  text = text.trim()
  if (text === '/') return palette()
  if (text === '/skills') { draft = ''; return run('section', 'Skills') }
  if (missingKey() && !['/free', '/hardware', '/setup', '/keep'].includes(text)) { draft = text; return fixKey() }
  busy = true
  const finished = Promise.withResolvers()
  turning = finished.promise
  const attach = Boolean(attachment) || retryAttach
  messages.push({ role: 'u', text: displayText(text), attach })
  draft = ''
  attachment = null
  if (screen === 'chat') renderChat()
  saveChat()
  chromeUI()
  builtPage = false
  Dot.play('plane')
  startActivity()
  let mood = 'happy'
  try {
    await call('turn', { text, attach })
  } catch (error) {
    mood = error.code === 'stopped' ? 'idle' : 'sad'
    messages.push(error.code === 'stopped' ? { role: 'step', text: 'Stopped' } : { role: 'err', text: error.message, code: error.code })
  } finally {
    busy = false
    approval = skillOffer = null
    Questions.close()
    stopActivity()
    for (const m of messages) m.stream = false
    saveChat()
    renderMessages()
    renderChanges()
    refreshPreview(false)
    chromeUI()
    Dot.mood(mood, mood === 'happy' && builtPage ? 'rocket' : '')
    finished.resolve()
  }
}
function agentEvent(type, value) {
  if (type === 'activity') {
    if (value.output) lastOutput = value.output.trim().split('\n').filter(Boolean).at(-1) || lastOutput
    else {
      if (value.phase !== activity?.phase || value.detail !== activity?.detail) { if (value.phase !== 'running') lastOutput = '' }
      activity = { ...activity, ...value }
    }
    return renderActivity()
  }
  if (type === 'toolProgress') {
    progressText = value
    const status = $('.checklist [role=status]')
    if (status) status.textContent = value
    return
  }
  if (type === 'checklist') {
    progressText = ''
    if (value?.done) {
      messages.push({ role: 'a', text: value.say })
      if (value.tool === 'setup_local_model' || value.tool === 'keep_free') checklist = null
      if (value.connect) connect(value.connect.source, value.connect.model)
    } else checklist = value
    if (value && screen !== 'chat' && state.folder) show('chat')
    renderMessages(true)
    return
  }
  if (type === 'approval') { approval = value; approvalOpen = false; if (screen !== 'chat') show('chat'); renderActivity() }
  if (type === 'question') {
    if (screen !== 'chat') show('chat')
    Questions.open(value)
    renderActivity()
  }
  if (type === 'skill') { skillOffer = value; if (screen !== 'chat') show('chat'); renderActivity() }
  // New edits during a turn jump to the Preview. Keep/Undo afterwards only reloads it.
  if (type === 'changes') { changes = value; if (busy && value.some(f => /\.html?$/i.test(f.name))) builtPage = true; if (busy && value.length) paneOpen = true; renderChanges(); refreshPreview(busy, true); chromeUI() }
  if (type === 'step') { messages.push({ role: 'step', text: value }); ripple('.composer') }
  if (type === 'stream' || type === 'answer') {
    if (!messages.at(-1)?.stream) messages.push({ role: 'a', text: '' })
    const m = messages.at(-1)
    m.text = value
    m.stream = type === 'stream'
    // Only the open reply changes while tokens arrive. Keep earlier tool rows still.
    const list = $('.msgs')
    const tail = list?.lastElementChild
    if (m.stream && !approval && !skillOffer && (tail?.matches('.thinking') || tail?.querySelector('.caret'))) {
      const follow = list.scrollHeight - list.clientHeight - list.scrollTop < 60
      tail.className = 'a'
      tail.innerHTML = messageText(value) + '<span class="caret"></span>'
      if (follow) list.scrollTop = list.scrollHeight
      return
    }
    const previous = messages.at(-2)
    if (!m.stream && previous?.role === 'a' && previous.text.replace(/[.\s]+$/, '') === value.replace(/[.\s]+$/, '')) messages.splice(-2, 1)
  }
  if (type === 'results') {
    messages.push({ role: 'step', text: 'Finder finished. Open Find free to review the results.' })
    filter = ''
    show('free')
  }
  if (type === 'limit') {
    messages.push({ role: 'a', text: 'Usage limit reached. Open Find free for local or zero-price models.' })
    toast('Usage limit reached. Choose a free source.')
    show('free')
  }
  renderMessages()
  if (type === 'step') $$('.msgs .step').at(-1)?.classList.add('arrive')
}
async function preview() {
  paneOpen = true
  chromeUI()
  rightTab = 'preview'
  await refreshPreview(false, true)
}

// ---------- Live activity bar ----------
function startActivity() {
  activity = { phase: 'thinking' }
  activitySince = Date.now()
  lastOutput = ''
  clearInterval(activityTimer)
  activityTimer = setInterval(() => { const t = $('.activity .t'); if (t) t.textContent = elapsed() }, 1000)
  renderActivity()
}
function stopActivity() {
  clearInterval(activityTimer)
  activity = null
  renderActivity()
}
function elapsed() {
  const s = Math.max(0, Math.round((Date.now() - activitySince) / 1000))
  return s < 60 ? s + 's' : Math.floor(s / 60) + 'm ' + String(s % 60).padStart(2, '0') + 's'
}
function activityLabel() {
  if (approval || skillOffer) return ['Waiting for your OK', '']
  if (Questions.isOpen()) return ['Waiting for your answer', '']
  const { phase, detail = '' } = activity || {}
  const said = messages.filter(m => m.role === 'a').at(-1)?.text || ''
  if (phase === 'thinking') return ['Thinking', detail.replace(/\s+/g, ' ').trim().slice(-160)]
  if (phase === 'retrying') return ['Trying again', detail]
  if (phase === 'reply') return ['Writing a reply', '']
  if (phase === 'writing') return ['Writing ' + (detail || 'files'), '']
  if (phase === 'running') return ['Running a command', detail]
  if (/\b(creat|build|writ|add|updat|edit|chang|mak|fix|implement|generat)/i.test(said)) return ['Writing code', 'Big files can take a minute']
  return ['Working on the next step', '']
}
function renderActivity() {
  const el = $('.activity')
  if (!el) return
  if (busy) {
    const phase = activity?.phase
    if (approval || skillOffer || Questions.isOpen()) Dot.mood('waiting')
    else if (['thinking', 'retrying'].includes(phase)) Dot.mood('thinking')
    else Dot.mood('working', ['writing', 'running'].includes(phase) ? phase : '')
  }
  if (!busy || !activity) { el.hidden = true; el.innerHTML = ''; return }
  const [label, detail] = activityLabel()
  el.hidden = false
  el.innerHTML = `<b class="lbl">${esc(label)}…</b><span class="t">${elapsed()}</span>
    ${detail ? `<span class="d clip ${activity?.phase === 'running' ? 'mono' : ''}">${esc(detail)}</span>` : ''}
    ${lastOutput ? `<span class="d clip mono out">${esc(lastOutput)}</span>` : ''}`
}

// ---------- Preview pane ----------
function setTab(tab) {
  rightTab = tab
  const pane = $('.rightpane')
  if (!pane) return
  pane.dataset.tab = tab
  for (const b of $$('.rtab', pane)) b.classList.toggle('on', b.dataset.v === tab)
  const count = $('.rcount', pane)
  if (count) count.textContent = changes.length ? String(changes.length) : ''
}
async function refreshPreview(changed, reload = changed) { // changed: switch to the Preview tab
  const pane = $('.rightpane .preview')
  $('.chat')?.classList.toggle('split', paneOpen)
  if (!pane || !paneOpen) return
  let found = null
  try { found = (await call('preview')).entry } catch {}
  if (changed && found) rightTab = 'preview'
  else if (!found && changes.length && rightTab === 'preview' && !previewEntry) rightTab = 'changes'
  if (reload || found !== previewEntry || !$('iframe', pane)) previewStamp = Date.now()
  const same = found === previewEntry && $('iframe', pane)
  previewEntry = found
  $('.rightpane .rpath').textContent = found || ''
  $$('.rightpane .ricon').forEach(b => { b.disabled = !found })
  if (!$('.rightpane .ricon').innerHTML) {
    const [r, o] = $$('.rightpane .ricon'); r.innerHTML = icon('reload'); o.innerHTML = icon('external')
  }
  if (!found) {
    pane.innerHTML = `<div class="empty">${icon('preview')}<b>No preview yet</b><p>When it builds a web page, it shows up here automatically.</p></div>`
  } else {
    const src = 'gcpreview://app/' + found.split('/').map(encodeURIComponent).join('/') + '?v=' + previewStamp
    if (same) { if (reload) $('iframe', pane).src = src }
    else pane.innerHTML = `<iframe title="Preview of ${esc(found)}" sandbox="allow-scripts allow-forms allow-modals" src="${src}"></iframe>`
  }
  setTab(rightTab)
}
// Remember which long commands the person opened, across re-renders
document.addEventListener('toggle', e => {
  const d = e.target
  if (!(d instanceof HTMLDetailsElement)) return
  if (d.matches('.step.fold')) { const i = Number(d.dataset.step); d.open ? openSteps.add(i) : openSteps.delete(i); $('.more', d).textContent = d.open ? 'Hide' : 'Show' }
  if (d.matches('.approve .cmd')) { approvalOpen = d.open; $('.more', d).textContent = d.open ? 'Hide' : 'Show full command' }
}, true)
