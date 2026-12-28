// First launch: a blue screen, one white dot, and then Dot, who shows how the app works in five quick steps.
const Intro = (() => {
  const tick = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>'
  const pointer = '<svg class="i-cursor" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3l14 8-6.2 1.6L9.6 19z"/></svg>'
  const typed = (text, delay) => `<span class="i-type" style="--n:${text.length};--d:${delay}s">${text}</span>`
  const steps = [
    { move: 'big_jump', title: 'Meet Dot', text: 'Your free coding buddy. He lives in here, and he\'ll help you build anything.', next: 'Show me how' },
    { move: 'key', title: 'Plug in a free brain', text: 'Dot thinks with free AI models. Get a free key, paste it in once, and you\'re connected.',
      demo: `<div class="i-card"><small>Paste your key</small><div class="i-field">${typed('••••••••••••••••', 0.9)}</div><div class="i-button i-done">${tick}Connected</div></div>` },
    { move: 'hop', title: 'Say what you want', text: 'Pick a folder, then type it like a text message. You don\'t need to know any code.',
      demo: `<div class="i-card"><div class="i-field tall">${typed('Make a website about my dog', 0.9)}</div><div class="i-row"><span></span><b class="i-send">${icon('send')}</b></div></div>` },
    { move: 'wiggle', title: 'You\'re in charge', text: 'See every change Dot makes. Keep the ones you like and undo the ones you don\'t.',
      demo: `<div class="i-card"><small>index.html</small><p class="i-line add" style="--d:.7s">+ &lt;h1&gt;Biscuit&lt;/h1&gt;</p><p class="i-line add" style="--d:.95s">+ &lt;p&gt;A very good boy&lt;/p&gt;</p><p class="i-line del" style="--d:1.2s">- &lt;p&gt;Hello&lt;/p&gt;</p>
        <div class="i-row"><span class="i-button plain">Undo</span><span class="i-button i-press">Keep</span></div>${pointer}</div>` },
    { move: 'rocket', title: 'Watch it come alive', text: 'Your page shows up right next to the chat. Ask for another change and see it update.',
      demo: `<div class="i-card page"><div class="i-bar"><i></i><i></i><i></i></div><div class="i-page"><b>Biscuit</b><span>A very good boy</span><em>Say hi</em></div></div>` },
    { move: 'wave', title: 'Tap Dot anytime', text: 'Stuck, curious, or want to learn to code? Tap him and ask. He knows how everything in here works.',
      demo: `<div class="i-card chat"><p class="u" style="--d:.8s">What is HTML?</p><p class="a" style="--d:1.7s">It's the words and structure of a web page. Want to write your first line?</p></div>`, next: 'Let\'s build something' }
  ]
  let box, at = 0, moving = false
  const still = () => root.dataset.motion === 'reduced'
  const wait = ms => new Promise(done => setTimeout(done, still() ? 0 : ms))
  const animate = (el, frames, options) => el.animate(frames, { fill: 'both', ...options, duration: still() ? 0 : options.duration, delay: still() ? 0 : options.delay || 0 }).finished.catch(() => {})
  function fill() {
    const step = steps[at]
    box.dataset.step = at
    $('.i-copy', box).innerHTML = `<h1>${step.title.split(' ').map((word, i) => `<span style="--i:${i}">${word}</span>`).join(' ')}</h1><p>${step.text}</p>`
    $('.i-demo', box).innerHTML = step.demo || ''
    $('.i-next', box).textContent = step.next || 'Next'
    $('.i-back', box).hidden = !at
    $('.i-steps', box).innerHTML = steps.map((_, i) => `<i class="${i === at ? 'on' : ''}"></i>`).join('')
    $('.i-steps', box).setAttribute('aria-label', `Step ${at + 1} of ${steps.length}`)
  }
  // He pops out of sight and back in between steps, so every step opens on its own move.
  async function go(to) {
    if (moving || !box) return
    if (to >= steps.length) return finish()
    if (to < 0) return
    moving = true
    const slot = $('.i-dot', box)
    await animate(slot, [{ scale: 1 }, { scale: 1.08, offset: .35 }, { scale: 0 }], { duration: 240, easing: 'ease-in' })
    if (!box) return
    at = to
    fill()
    Dot.show(steps[at].move)
    await animate(slot, [{ scale: 0 }, { scale: 1.1, offset: .6 }, { scale: 1 }], { duration: 420, easing: 'ease-out' })
    moving = false
  }
  async function open() {
    if (box) return
    at = 0
    moving = true
    if (modal.open) dismiss()
    Ask.close()
    box = document.createElement('section')
    box.id = 'intro'
    box.setAttribute('role', 'dialog')
    box.setAttribute('aria-modal', 'true')
    box.setAttribute('aria-label', 'Meet Dot')
    box.innerHTML = `<div class="i-drag"></div>${button('Skip', 'introSkip', '', 'i-skip')}
      <div class="i-scene"><div class="i-stage"><span class="i-disc"></span><div class="i-dot">${dotGuy('hero')}</div></div><div class="i-side"><div class="i-copy" aria-live="polite"></div><div class="i-demo" aria-hidden="true"></div></div></div>
      <footer>${button('Back', 'introBack', '', 'i-back')}<div class="i-steps" role="img"></div>${button('', 'introNext', '', 'i-next')}</footer>`
    const mine = box
    $('.app').inert = true
    document.body.append(box)
    delete root.dataset.intro
    fill()
    const disc = $('.i-disc', box), slot = $('.i-dot', box)
    box.classList.add('opening')
    slot.style.scale = 0
    Dot.mount()
    // One white dot drops in, bounces, and opens up into Dot's stage.
    await animate(disc, [
      { transform: 'translateY(-70vh) scale(.07)', easing: 'cubic-bezier(.5,0,.9,.6)' }, { transform: 'translateY(0) scale(.07)', offset: .4 },
      { transform: 'translateY(0) scale(.095,.045)', offset: .46, easing: 'ease-out' }, { transform: 'translateY(-90px) scale(.07)', offset: .66, easing: 'ease-in' },
      { transform: 'translateY(0) scale(.07)', offset: .86 }, { transform: 'translateY(0) scale(.09,.05)', offset: .92 }, { transform: 'translateY(0) scale(.07)' }], { duration: 1500, delay: 350 })
    await animate(disc, [{ transform: 'scale(.07)' }, { transform: 'scale(1.1)', offset: .6 }, { transform: 'scale(1)' }], { duration: 620, easing: 'cubic-bezier(.3,.7,.3,1)' })
    if (box !== mine) return
    slot.style.scale = ''
    Dot.show(steps[0].move)
    await animate(slot, [{ scale: 0 }, { scale: 1.12, offset: .6 }, { scale: 1 }], { duration: 460, easing: 'ease-out' })
    if (box !== mine) return
    await wait(700)
    if (box !== mine) return
    box.classList.remove('opening')
    moving = false
    $('.i-next', box).focus({ preventScroll: true })
  }
  // The white stage grows until it fills the window, then the app is underneath.
  async function finish() {
    if (!box) return
    const mine = box
    moving = true
    mine.classList.add('leaving')
    call('pref', { key: 'introSeen', val: true }).then(value => { state = value }).catch(() => {})
    await animate($('.i-dot', mine), [{ scale: 1 }, { scale: 0 }], { duration: 220, easing: 'ease-in' })
    // Big enough to reach the farthest corner of any window.
    const disc = $('.i-disc', mine).getBoundingClientRect(), x = disc.left + disc.width / 2, y = disc.top + disc.height / 2
    const reach = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) / (disc.width / 2) * 1.03
    await animate($('.i-disc', mine), [{ transform: 'scale(1)' }, { transform: `scale(${Math.max(9, reach)})` }], { duration: 520, easing: 'cubic-bezier(.6,0,.8,.6)' })
    box = null
    $('.app').inert = false
    Dot.leave()
    const fade = animate(mine, [{ opacity: 1 }, { opacity: 0 }], { duration: 260 })
    mine.inert = true
    await fade
    mine.remove()
    moving = false
    Dot.mount()
    $('.composer .in')?.focus()
  }
  document.addEventListener('keydown', e => {
    if (!box) return
    e.stopImmediatePropagation()
    if (e.key === 'Escape') { e.preventDefault(); finish() }
    if (e.key === 'ArrowRight') go(at + 1)
    if (e.key === 'ArrowLeft') go(at - 1)
  }, true)
  return { open, next: () => go(at + 1), back: () => go(at - 1), skip: finish, isOpen: () => Boolean(box) }
})()
