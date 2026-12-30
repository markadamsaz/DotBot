function ripple(selector) {
  const rect = $(selector)?.getBoundingClientRect()
  if (rect) window.DotField?.ripple?.(rect.x + rect.width / 2, rect.y + rect.height / 2)
}
let audio
function clickSound() {
  if (!state.sounds) return
  audio ??= new AudioContext()
  const wave = audio.createOscillator(), gain = audio.createGain()
  wave.connect(gain).connect(audio.destination)
  wave.frequency.value = 530
  gain.gain.value = 0.025
  gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.03)
  wave.start()
  wave.stop(audio.currentTime + 0.032)
}
function redraw() {
  const focused = document.activeElement
  appearance()
  chromeUI()
  if (screen === 'settings') renderSettings()
  if (screens.includes(screen)) {
    if (screen === 'look') show(screen)
    else onboard()
  }
  if (!focused.isConnected && focused.dataset.do) {
    $$('button', main).find(el => el.dataset.do === focused.dataset.do && el.dataset.v === focused.dataset.v)?.focus({ preventScroll: true })
  }
}
async function selectModel(args) {
  state = await call('select', args)
  dismiss()
  if (screen === 'setup' || !state.folder) show('folder')
  else if (screen === 'settings') redraw()
  else show('chat')
  ripple('.modelchip')
  if (args.key) Dot.play('key')
}
async function folderChosen(result) {
  if (result.error) throw Error(result.error)
  if (result.cancelled) return
  state = result
  clearChat()
  show(state.source ? 'perms' : 'setup')
}
async function act(action, v = '') {
  if (popup === 'palette') dismiss()
  switch (action) {
    case 'planLimit': return call('planLimit')
    case 'newChat': return newChat()
    case 'openChat': return openChat(v)
    case 'deleteChat': return deleteChat(v)
    case 'fixKey': return fixKey()
    case 'pokeDot': return Ask.isOpen() || Intro.isOpen() ? Dot.poke() : Ask.open()
    case 'askDot': return Ask.send(v)
    case 'closeDot': return Ask.close()
    case 'dotConnect': Ask.close(); return connect(missingKey() ? state.source : 'openrouter')
    case 'intro': return Intro.open()
    case 'introNext': return Intro.next()
    case 'introBack': return Intro.back()
    case 'introSkip': return Intro.skip()
    case 'togglePreview':
      if (!paneOpen) return preview()
      paneOpen = false
      chromeUI()
      return refreshPreview(false)
    case 'again': {
      const i = messages.findLastIndex(m => m.role === 'u')
      if (busy || i < 0) return
      const [last] = messages.splice(i)
      return send(last.text, last.attach)
    }
    case 'window': case 'link': return call(action, v)
    case 'dismiss': return dismiss()
    case 'go': return show(v)
    case 'section':
      section = v
      return show('settings')
    case 'next':
      if (screen === 'setup') {
        const id = suggested()
        if (!id) return sourceList()
        if (local.includes(id) && rows(id).length) return selectModel({ source: id, model: rows(id)[0].model })
        return connect(id)
      }
      return show(screen === 'perms' ? 'look' : 'chat')
    case 'paidList': return paidList()
    case 'paidModel': return connectPaid('openrouter', v)
    case 'replacePaid': return connectPaid(selection.id, selection.model, true)
    case 'qPick': return Questions.pick(Number(v))
    case 'qNext': return Questions.next()
    case 'qBack': return Questions.back()
    case 'qSkipAll': return Questions.skip()
    case 'answerSkill':
      skillOffer = null
      renderMessages()
      renderActivity()
      return call('answerSkill', v === 'yes')
    case 'skillNew': return skillEditor()
    case 'skillEdit': return skillEditor(await call('skillRead', v))
    case 'skillSave':
      state = await call('skillSave', { was: v, name: $('#skillName').value, description: $('#skillWhen').value, instructions: $('#skillText').value })
      dismiss()
      return redraw()
    case 'skillDelete':
      state = await call('skillDelete', v)
      redraw()
      return toast('Skill moved to the Trash.')
    case 'connect': case 'replace': return connect(v, undefined, action === 'replace')
    case 'details': case 'row': {
      const r = data.rows[v]
      if (r.new) call('seen', { source: r.source, model: r.model })
      connect(r.source, r.model)
      if (action === 'details' && $('#evidence details')) $('#evidence details').open = true
      return
    }
    case 'select':
      for (const field of $$('.form input', modal)) {
        if (!field.value.trim()) {
          toast(field.id === 'secret' ? 'Paste your key to use this model.' : 'Enter the ' + field.placeholder + '.')
          return field.focus()
        }
      }
      return selectModel({ source: selection.id, model: $('#custom')?.value.trim() || selection.model,
        agreed: Boolean(selection.paid), key: $('#secret')?.value, accountId: $('#accountId')?.value })
    case 'usePlan': return selectModel({ source: 'codex', model: $('#planModel').value.trim() || undefined })
    case 'folder': return folderChosen(await call(action, v))
    case 'account': return accountRequest(v)
    case 'permission': case 'remove':
      state = await call(action, action === 'remove' ? Number(v) : v)
      return redraw()
    case 'toggle': case 'theme': return act('mode', root.dataset.mode === 'dark' ? 'light' : 'dark')
    case 'mode': case 'large': case 'motion': case 'sounds':
      state = await call('pref', { key: action, val: action === 'mode' ? v : v === 'on' })
      // Leave the window, keyboard focus and current scroll position intact.
      appearance()
      for (const key of $$('.seg button[data-do="' + action + '"]', main)) {
        const active = key.dataset.v === v
        key.classList.toggle('on', active)
        key.setAttribute('aria-pressed', active)
      }
      return
    case 'reset': case 'demo':
      state = await call(action, v === 'on')
      clearChat()
      return show('setup')
    case 'license': return openPopup('license', esc(v), '<pre>' + esc(await call(action, v)) + '</pre>')
    case 'palette': return palette()
    case 'sources': return sourceList()
    case 'picker': return picker()
    case 'checks': case 'ended': case 'credits': case 'offers': return report(action)
    case 'extra': {
      const r = data.extra[v]
      await call('seen', { source: r.source, model: r.id })
      return call('link', r.link)
    }
    case 'sweep': filter = ''; show('free'); return call('scan', 'all')
    case 'retry': dismiss(); toast('Checking ' + provider(v) + ' again…'); return call('scan', 'models')
    case 'scan': return call('scan', v || 'all')
    case 'filter':
      if (v && !rows(v).length) return connect(v)
      filter = v === filter ? '' : v
      visibleRows = 16
      return renderFinder()
    case 'more': visibleRows += 24; return renderFinder()
    case 'agentFree': if (screen !== 'chat') { show('free'); toast('Checking catalogs and offer feeds…') } return send('/free')
    case 'dog': return send('Make this a website about my dog Biscuit. Use write_file to edit index.html and styles.css.')
    case 'send': return busy ? call('stop') : send(draft)
    case 'toolStart': return send(v)
    case 'toolChoice': {
      if (busy || toolBusy || !checklist) return
      const { session, revision, options } = checklist
      toolBusy = true
      progressText = 'Working...'
      messages.push({ role: 'a', text: checklist.say },
        { role: 'u', text: options.find(o => o.id === v)?.label || (v === 'skip' ? 'Skip' : 'Approved') })
      renderMessages(true)
      try { await call('toolChoice', { session, revision, id: v }) }
      finally { toolBusy = false; progressText = ''; renderMessages(true) }
      return
    }
    case 'answer':
      approval = null
      renderMessages()
      return call('answer', v === 'yes')
    case 'file':
      currentFile = Number(v)
      renderChanges()
      return $('.file.on')?.focus()
    case 'review': return call('review', { name: v.endsWith('All') ? null : changes[currentFile]?.name, undo: v.startsWith('Undo') })
    case 'attach':
      attachment = attachment ? null : await call('attach')
      return renderChat()
    case 'preview': return preview()
    case 'tab': return v === 'preview' ? preview() : setTab(v)
    case 'reloadPreview': return refreshPreview(false, true)
    case 'openPreview': return call('openPreview')
  }
}
function run(action, value) { act(action, value).catch(e => toast(e.message)) }
document.addEventListener('click', e => {
  const el = e.target.closest('button[data-do]')
  if (el) { clickSound(); run(el.dataset.do, el.dataset.v) }
})
modal.addEventListener('cancel', e => { e.preventDefault(); dismiss() })
document.addEventListener('input', e => {
  if (e.target.id === 'query') matches()
  if (e.target.id === 'paidQuery') paidMatches()
  if (e.target.id === 'model') modelEvidence()
  if (e.target.matches('.composer .in')) {
    draft = e.target.value
    updateSend()
  }
})
document.addEventListener('keydown', e => {
  if (e.isComposing) return
  const key = e.key.toLowerCase()
  if (popup === 'palette' && (['arrowup', 'arrowdown'].includes(key) || (key === 'enter' && e.target.id === 'query'))) {
    e.preventDefault()
    const items = $$('.it', modal)
    if (!items.length) return
    const i = items.findIndex(el => el.classList.contains('on'))
    if (key === 'enter') return items[i].click()
    $('#query').focus()
    highlightCommand(items[(i + (key === 'arrowdown' ? 1 : -1) + items.length) % items.length])
    return
  }
  if (e.ctrlKey || e.metaKey) {
    const command = { k: ['palette'], m: ['picker'], o: ['go', 'folder'], n: ['newChat'], ',': ['go', 'settings'], l: e.shiftKey && ['theme'] }[key]
    if (command) { e.preventDefault(); if (modal.open) dismiss(); else run(...command) }
  } else if (key === 'enter' && !e.shiftKey && e.target.matches('.composer .in')) {
    e.preventDefault()
    if (!busy) run('send')
  } else if (key === 'enter' && popup === 'connect' && e.target.matches('input') && $('[data-do=select]', modal)) run('select')
})
document.addEventListener('dragover', e => e.preventDefault())
document.addEventListener('drop', e => {
  e.preventDefault()
  if (screen === 'folder' && e.dataTransfer.files[0]) retro.drop(e.dataTransfer.files[0]).then(folderChosen).catch(e => toast(e.message))
})
function update(type, value) {
  if (type === 'state') {
    state = value
    redraw()
    if (screen === 'chat') renderChat()
    if (state.source === 'codex' && (state.usage?.limitReached || state.usage?.allowed === false)) run('planLimit')
    return
  }
  if (type === 'skills') { state.skills = value; if (screen === 'settings') renderSettings(); return }
  if (type === 'dotText') return Ask.stream(value)
  if (type === 'device') return accountUI(value)
  if (type === 'usage') {
    state.usage = value
    chromeUI()
    if (state.source === 'codex' && (value.limitReached || value.allowed === false || value.primary?.usedPercent >= 100)) run('planLimit')
    return
  }
  if (type === 'batch') { data.rows = data.rows.filter(r => r.source !== value.source).concat(value.live); chromeUI() }
  else if (type === 'catalog') data = value
  else if (type === 'hardware') data.hardware = value
  else if (type === 'progress') data.checks[value.source] = value
  else if (type === 'feedProgress') feedProgress.add(value.id)
  else if (type === 'scan') {
    scans[value.kind] = value
    if (value.kind === 'offers' && value.busy) feedProgress.clear()
    if (value.error) toast('Check failed. Open All checks to retry.')
  } else return agentEvent(type, value)
  if (screen === 'setup' && type !== 'feedProgress') renderSetup()
  if (screen === 'setup' && type === 'feedProgress') $('.checks button:nth-child(2)').innerHTML = icon('finder') + feedProgress.size + ' feeds returned'
  if (screen === 'free' && type !== 'feedProgress') renderFinder()
  if (type === 'catalog') chromeUI()
  if (['checks', 'offers'].includes(popup) && ['catalog', 'scan', 'hardware'].includes(type)) report(popup)
  if (popup === 'sources' && type === 'catalog') sourceList()
  if (popup === 'paid' && type === 'catalog') paidMatches()
}
async function boot() {
  ;({ state, data, sources, presets, freeSources, local, closed, feedCount, notice } = await call('boot'))
  retro.listen(update)
  appearance()
  show(state.source ? 'chat' : 'setup')
  if (root.dataset.intro) Intro.open()
  await call('scan', 'all')
}
boot().catch(() => { delete root.dataset.intro; toast('Could not load ZipCode. Restart to try again.') })
