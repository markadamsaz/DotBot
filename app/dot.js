// Dot, the DotBot character. Drawn as SVG so it can blink, look around and react.
// Moods: idle, thinking, working, waiting, happy, sad. The movement lives in dotbot.css.
const dotSvg = `<svg class="dotguy" viewBox="0 0 100 100" aria-hidden="true">
  <ellipse class="dot-shadow" cx="53" cy="93" rx="30" ry="4"/>
  <g class="dot-body">
    <path class="dot-skin" d="M29 27 C40 24 51 24 60 23 C68 22 71 17 69 9 C68 5 72 4 75 7 C84 15 86 25 83 34 C82 38 83 42 84 47 L88 70 C89 80 84 86 75 87 L38 91 C28 92 22 87 20 78 L14 46 C12 36 18 29 29 27 Z"/>
    <g class="dot-eyes"><g class="dot-lids">
      <ellipse cx="43" cy="50" rx="4.6" ry="5.6"/><ellipse cx="61" cy="48" rx="4.6" ry="5.6"/>
      <circle class="dot-spark" cx="44.6" cy="48" r="1.5"/><circle class="dot-spark" cx="62.6" cy="46" r="1.5"/>
    </g></g>
  </g></svg>`
const dotGuy = (size = '') => `<button class="buddy ${size}" data-do="pokeDot" data-mood="idle" aria-label="Dot" title="Dot">${dotSvg}</button>`
let dotRest
function setMood(mood, restAfter = 0) {
  clearTimeout(dotRest)
  for (const el of document.querySelectorAll('.buddy')) el.dataset.mood = mood
  if (restAfter) dotRest = setTimeout(() => setMood('idle'), restAfter)
}
