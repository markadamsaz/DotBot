// The chat that opens when someone taps Dot. The answers come from app/ask.js in the main process.
const Ask = (() => {
  const panel = document.createElement('section')
  panel.id = 'ask'
  panel.hidden = true
  panel.setAttribute('role', 'dialog')
  panel.setAttribute('aria-label', 'Ask Dot')
  let chat = [], waiting = false, live = '', text = ''
  const learn = 'I\'m brand new. Teach me to code, starting with the very first thing.'
  function ideas() {
    if (changes.length) return ['What does this code do?', 'What do Keep and Undo do?', 'What should I try next?']
    if (messages.at(-1)?.role === 'err') return ['What went wrong?', 'How do I switch models?']
    if (missingKey() || !state.source) return ['How do I get a free key?', 'What can you build?', 'Is it safe?']
    return ['What should I build first?', 'How does this work?', 'Teach me to code']
  }
  const note = { none: 'From my built-in guide. Connect a free model and I can answer anything.', plan: 'From my built-in guide. My chat works with free and local models, not the ChatGPT plan.',
    busy: 'The model is busy, so this is from my built-in guide.' }
  function render() {
    if (panel.hidden) return
    const log = $('.asklog', panel)
    log.innerHTML = `<div class="a"><p>Hi, I'm Dot. Ask me how anything works in here, or tell me what you want to learn.</p></div>` +
      chat.map(m => m.role === 'user' ? `<div class="u">${esc(m.content)}</div>` : `<div class="a">${messageText(m.content)}${note[m.from] ? `<small>${note[m.from]}</small>` : ''}${m.from === 'none' ? button('Connect a free model', 'dotConnect', '', 'btn go') : ''}</div>`).join('') +
      (waiting ? `<div class="a">${live ? messageText(live) : '<span class="dots" aria-label="Dot is thinking"><i></i><i></i><i></i></span>'}</div>` : '') +
      (waiting ? '' : `<div class="ideas">${ideas().map(q => button(esc(q), 'askDot', q, 'chip')).join('')}</div>`)
    // Long answers start at their first line; everything else stays at the bottom
    const last = $$('.a', log).at(-1)
    log.scrollTop = !waiting && chat.length ? last.offsetTop - log.offsetTop - 12 : log.scrollHeight
    $('.asksend', panel).disabled = waiting || !text.trim()
  }
  function context() {
    const file = changes[currentFile]
    return { screen: { chat: 'Chat', free: 'Find free', settings: 'Settings', setup: 'Pick a free model', folder: 'Open a folder', perms: 'Permissions', look: 'Appearance' }[screen],
      folder: state.folder, model: state.source ? modelName() : 'None connected yet', permission: permissionNames[state.permission], pending: changes.map(f => f.name),
      error: messages.at(-1)?.role === 'err' ? messages.at(-1).text : '',
      code: file ? file.name + '\n' + file.hunks.flatMap(h => h.lines).join('\n').slice(0, 5000) : '' }
  }
  function open() {
    if (!panel.hidden) return
    panel.hidden = false
    root.dataset.ask = 'on'
    panel.innerHTML = `${dotGuy('mid')}<header><b>Ask Dot</b><span class="sp"></span>${button('', 'closeDot', '', 'askx', 'aria-label="Close"')}</header>
      <div class="asklog" role="log" aria-live="polite"></div>
      <form class="askbox"><input class="askin" placeholder="Ask me anything" aria-label="Ask Dot" autocomplete="off" maxlength="2000"><button class="asksend" aria-label="Ask">${icon('send')}</button></form>`
    $('.askin', panel).value = text
    Dot.mount()
    Dot.play('wave')
    render()
    $('.askin', panel).focus()
  }
  function close() {
    if (panel.hidden) return
    if (waiting) call('dotStop')
    panel.hidden = true
    panel.replaceChildren()
    delete root.dataset.ask
    Dot.mount()
    $('.composer .in')?.focus()
  }
  async function send(question) {
    question = question.trim()
    if (!question || waiting) return
    open()
    if (question === 'Teach me to code') question = learn
    chat.push({ role: 'user', content: question })
    text = ''
    if ($('.askin', panel)) $('.askin', panel).value = ''
    waiting = true
    live = ''
    render()
    Dot.play('look_around')
    try {
      const reply = await call('dotAsk', { messages: chat.map(({ role, content }) => ({ role, content })), context: context() })
      if (reply.from === 'stopped') chat.pop()
      else { chat.push({ role: 'assistant', content: reply.text, from: reply.from }); Dot.play('hop') }
    } catch { chat.push({ role: 'assistant', content: 'Something went wrong on my side. Ask me again.' }) }
    finally { waiting = false; live = ''; render() }
  }
  panel.addEventListener('submit', e => { e.preventDefault(); send(text) })
  panel.addEventListener('input', e => { if (e.target.matches('.askin')) { text = e.target.value; $('.asksend', panel).disabled = waiting || !text.trim() } })
  panel.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close() } })
  document.body.append(panel)
  return { open, close, send, isOpen: () => !panel.hidden, stream(value) { live = value; if (waiting) render() } }
})()
