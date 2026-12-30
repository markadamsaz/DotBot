// The question popup. It sits where the message box is, shows one question at a time and keeps typed text across redraws.
const Questions = (() => {
  let list = null, index = 0, picks = [], other = []
  const has = i => picks[i].length > 0 || other[i].trim()
  const single = () => !list[index].multiSelect
  function render(focus = false) {
    const box = $('.asking')
    if (!box) return
    box.hidden = !list
    $('.thread').classList.toggle('questioning', Boolean(list))
    if (!list) { box.innerHTML = ''; return }
    const q = list[index], last = index === list.length - 1
    box.innerHTML = `<section class="qcard" role="group" aria-label="Question from ZipCode">
      <header><div>${q.header ? `<span class="qtag">${esc(q.header)}</span>` : ''}<b>${esc(q.question)}</b>${q.multiSelect ? '<small>Pick as many as you like</small>' : ''}</div>
        ${list.length > 1 ? `<span class="qcount">${index + 1} of ${list.length}</span>` : ''}${button('', 'qSkipAll', '', 'askx', 'aria-label="Skip these questions" title="Skip"')}</header>
      <div class="qopts">${q.options.map((o, i) => {
        const on = picks[index].includes(i)
        return button(`<span class="qnum">${on ? icon('ok') : i + 1}</span><span class="qtext"><b>${esc(o.label)}</b>${o.description ? `<span>${esc(o.description)}</span>` : ''}</span>`,
          'qPick', i, 'qopt' + (on ? ' on' : ''), `aria-pressed="${on}"`)
      }).join('')}
        <label class="qopt qother"><span class="qnum">${icon('write-file')}</span><input id="qother" placeholder="Something else" aria-label="Something else" autocomplete="off" maxlength="1000" value="${esc(other[index])}"></label></div>
      <footer>${index ? button('Back', 'qBack', '', 'btn ghost') : ''}<span class="sp"></span>${button('', 'qNext', '', 'btn go')}</footer></section>`
    label(last)
    if (focus && !modal.open) ($('.qopt.on', box) || $('.qopt', box)).focus({ preventScroll: true })
  }
  function label(last = index === list.length - 1) {
    const next = $('[data-do=qNext]')
    if (!next) return
    next.textContent = !has(index) ? 'Skip' : last ? 'Submit' : 'Next'
    next.classList.toggle('go', Boolean(has(index)))
  }
  function open(value) {
    list = value
    index = 0
    picks = list.map(() => [])
    other = list.map(() => '')
    render(true)
  }
  function close() { list = null; render() }
  function finish(skipped) {
    const asked = list, answers = skipped ? null : picks.map((p, i) => ({ picks: p, other: other[i].trim() }))
    const rows = asked.map((q, i) => [q.question, skipped ? '' : [...picks[i].map(n => q.options[n].label), other[i].trim()].filter(Boolean).join(', ')])
    close()
    messages.push({ role: 'qa', rows, text: rows.map(([q, a]) => q + ' ' + (a || 'Skipped')).join('\n') })
    renderMessages(true)
    renderActivity()
    $('.composer .in')?.focus()
    return call('answerQuestion', answers)
  }
  function next() {
    if (!list) return
    if (index === list.length - 1) return finish(!list.some((_, i) => has(i)))
    index++
    render(true)
  }
  function pick(i) {
    if (!list || !list[index].options[i]) return
    if (single()) { picks[index] = [i]; other[index] = ''; return next() }
    picks[index] = picks[index].includes(i) ? picks[index].filter(n => n !== i) : [...picks[index], i].sort()
    render()
    $$('.qopt')[i].focus({ preventScroll: true })
  }
  document.addEventListener('input', e => {
    if (e.target.id !== 'qother' || !list) return
    other[index] = e.target.value
    if (single() && picks[index].length && other[index]) {
      picks[index] = []
      $$('button.qopt').forEach((el, i) => { el.classList.remove('on'); el.ariaPressed = 'false'; $('.qnum', el).textContent = i + 1 })
    }
    label()
  })
  document.addEventListener('keydown', e => {
    if (!list || modal.open || screen !== 'chat' || e.isComposing || e.metaKey || e.ctrlKey || e.altKey || e.target.closest('#ask, #intro')) return
    const typing = e.target.matches('input, textarea')
    if (e.key === 'Escape') { e.preventDefault(); return finish(true) }
    if (e.key === 'Enter' && e.target.id === 'qother') { e.preventDefault(); return next() }
    if (!typing && /^[1-9]$/.test(e.key)) { e.preventDefault(); return pick(Number(e.key) - 1) }
    if (['ArrowDown', 'ArrowUp'].includes(e.key) && e.target.closest('.qcard')) {
      e.preventDefault()
      const stops = $$('button.qopt, #qother'), at = stops.indexOf(e.target)
      stops[(at + (e.key === 'ArrowDown' ? 1 : -1) + stops.length) % stops.length].focus()
    }
  })
  return { open, close, render, next, pick, skip: () => list && finish(true), back() { if (list && index) { index--; render(true) } }, isOpen: () => Boolean(list) }
})()
