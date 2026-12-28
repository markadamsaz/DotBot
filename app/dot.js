// Dot, the ZipCode character: 3D renders (app/dot/*.webm, transparent) drawn on one canvas that moves to whichever
// .buddy slot is on screen. Every clip starts and ends on the same rest pose, so any clip can follow any other
// without a visible cut. Moods: idle, thinking, working, waiting, happy, sad.
const dotGuy = (size = '') => `<button class="buddy ${size}" data-do="pokeDot" aria-label="Dot" title="Dot"></button>`
const Dot = (() => {
  const MOVES = ['idle', 'look_around', 'wave', 'wiggle', 'hop', 'big_jump', 'trip', 'run_circle', 'sleepy', 'run', 'run_back']
  const SHAPES = ['plane', 'car', 'key', 'rocket', 'brush']
  const TRICKS = ['wave', 'big_jump', 'wiggle', 'run_circle', 'hop', 'look_around', 'trip', ...SHAPES]
  const SLEEP_AFTER = 60000, ASLEEP = 1.7, FADE = 120 // ms, seconds into "sleepy" where he has nodded off, ms
  const SIZE = 720
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d')
  canvas.width = canvas.height = SIZE
  canvas.className = 'dot3d'
  canvas.ariaHidden = 'true'
  const before = document.createElement('canvas') // last picture, for the short blend when idle is interrupted
  before.width = before.height = SIZE
  const videos = {}
  let mood = 'idle', work = '', current = '', queued = '', deck = [], turn = 0, asleep = false, fadeFrom = 0
  let offset = 0, lastInput = performance.now(), run = 0
  const reduced = () => document.documentElement.dataset.motion === 'reduced'
  const video = name => videos[name] ??= Object.assign(document.createElement('video'), { src: `dot/${name}.webm`, muted: true, preload: 'auto', playsInline: true })
  const rest = new Image()
  const still = () => { if (rest.complete && rest.naturalWidth) paint(rest) }
  rest.onload = () => { if (!current) still() }
  rest.src = 'dot/rest.webp'
  function paint(source) {
    ctx.clearRect(0, 0, SIZE, SIZE)
    const t = fadeFrom ? (performance.now() - fadeFrom) / FADE : 1
    if (t < 1) {
      ctx.globalAlpha = 1 - t
      ctx.drawImage(before, 0, 0)
      ctx.globalCompositeOperation = 'lighter'
      ctx.globalAlpha = t
    } else fadeFrom = 0
    ctx.drawImage(source, 0, 0, SIZE, SIZE)
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
  }
  const pick = (...names) => names[turn++ % names.length]
  function next() {
    if (queued) { const name = queued; queued = ''; return name }
    if (offset && mood !== 'idle') return 'run_back' // the activity text sits next to his spot
    if (mood === 'thinking') return pick('look_around', 'idle', 'look_around', 'wiggle')
    if (mood === 'working') return work === 'running' ? pick('car', 'run', 'hop') : work === 'writing' ? pick('brush', 'wiggle', 'hop') : pick('wiggle', 'hop', 'look_around')
    if (mood === 'show') return pick('idle', work)
    if (mood === 'waiting') return pick('wave', 'idle', 'hop', 'idle')
    if (performance.now() - lastInput > SLEEP_AFTER) return 'sleepy'
    if (turn++ % 3) return 'idle'
    if (offset) return 'run_back'
    return ['look_around', 'wiggle', 'hop', 'wave', canvas.closest('.perch') ? 'run' : 'run_circle'][Math.floor(Math.random() * 5)]
  }
  function travel(name, seconds) {
    const from = offset
    if (name === 'run' && mood === 'idle' && canvas.closest('.perch')) {
      const room = canvas.closest('.perch').clientWidth - canvas.parentElement.offsetWidth - 40
      offset = Math.max(0, Math.min(room, canvas.parentElement.offsetWidth * 4.3))
    }
    if (name === 'run_back') offset = 0
    if (from === offset) return place()
    canvas.closest('.perch')?.style.setProperty('--dot-x', offset + 'px')
    canvas.style.translate = offset + 'px'
    canvas.animate([{ translate: from + 'px' }, { translate: offset + 'px' }], { duration: seconds * 1000 * 0.86, delay: seconds * 70, fill: 'backwards', easing: 'cubic-bezier(.25,.1,.75,.9)' })
  }
  function place() {
    canvas.style.translate = offset + 'px'
    canvas.closest('.perch')?.style.setProperty('--dot-x', offset + 'px')
  }
  async function start(name) {
    const id = ++run, clip = video(name)
    if (current && current !== name) video(current).pause()
    if (current === 'idle' && name !== 'idle' && !video('idle').ended) {
      const b = before.getContext('2d')
      b.clearRect(0, 0, SIZE, SIZE)
      b.drawImage(canvas, 0, 0)
      fadeFrom = performance.now()
    }
    current = name
    asleep = false
    canvas.dataset.clip = name
    clip.currentTime = 0
    clip.onended = () => { if (id === run) { paint(clip); start(next()) } }
    clip.onerror = () => { if (id === run) { current = ''; still() } } // keep the still picture
    try { await clip.play() } catch { return }
    if (id !== run) return
    travel(name, clip.duration)
    const draw = () => {
      if (id !== run) return
      paint(clip)
      if (name === 'sleepy' && !asleep && !queued && mood === 'idle' && clip.currentTime >= ASLEEP && clip.currentTime < ASLEEP + 0.2 && performance.now() - lastInput > SLEEP_AFTER) {
        asleep = true
        clip.pause()
        canvas.classList.add('asleep')
        return
      }
      clip.requestVideoFrameCallback(draw)
    }
    clip.requestVideoFrameCallback(draw)
  }
  // Wakes him with a startle, or moves on right away when he is only standing there. Any other move finishes first.
  function react() {
    if (reduced()) return
    if (asleep) {
      asleep = false
      canvas.classList.remove('asleep')
      const clip = video('sleepy'), id = run
      const draw = () => { if (id === run) { paint(clip); clip.requestVideoFrameCallback(draw) } }
      clip.requestVideoFrameCallback(draw)
      clip.play().catch(() => {})
    } else if (current === 'idle' || !current) start(next())
  }
  function stop() {
    run++
    if (current) video(current).pause()
    current = queued = ''
    asleep = false
    fadeFrom = offset = 0
    canvas.classList.remove('asleep')
    place()
    still()
  }
  // Put him in the slot that is showing. Called after every redraw; the canvas keeps its picture when it moves.
  function mount() {
    const slots = [...document.querySelectorAll('#intro:not([inert]) .buddy'), ...document.querySelectorAll('#ask .buddy'), ...document.querySelectorAll('.app .buddy')]
    const slot = slots.find(el => el.offsetParent)
    if (!slot) { canvas.remove(); return stop() }
    if (canvas.parentElement !== slot) {
      canvas.closest('.perch')?.style.removeProperty('--dot-x')
      if (!slot.closest('.perch')) offset = 0
      slot.append(canvas)
      place()
    }
    if (!current && !reduced()) start(next())
  }
  function play(name) { if (!reduced()) { queued = name; react() } }
  function setMood(value, detail = '') {
    if (value === 'happy' || value === 'sad') { mood = 'idle'; lastInput = performance.now(); return play(detail || (value === 'happy' ? 'big_jump' : 'trip')) }
    if (value === mood && detail === work) return
    mood = value
    work = detail
    turn = 0
    react()
  }
  // The intro hides him between steps, so this starts a move right away instead of waiting for the last one.
  function show(name) {
    mood = 'show'
    work = name
    turn = 0
    queued = ''
    lastInput = performance.now()
    if (reduced()) return
    asleep = false
    canvas.classList.remove('asleep')
    ctx.clearRect(0, 0, SIZE, SIZE)
    if (current) video(current).pause()
    current = ''
    start(name)
  }
  function leave() { if (mood === 'show') { mood = 'idle'; work = '' } }
  function poke() {
    if (!deck.length) deck = TRICKS.toSorted(() => Math.random() - 0.5)
    play(deck.pop())
  }
  const active = () => { lastInput = performance.now(); if (asleep) react() }
  for (const type of ['pointermove', 'pointerdown', 'keydown']) window.addEventListener(type, active, { passive: true })
  document.addEventListener('visibilitychange', () => {
    if (!current || asleep) return
    if (document.hidden) video(current).pause()
    else video(current).play().catch(() => {})
  })
  new MutationObserver(() => reduced() ? stop() : mount()).observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion'] })
  return { mount, play, show, leave, mood: setMood, poke, clips: [...MOVES, ...SHAPES] }
})()
