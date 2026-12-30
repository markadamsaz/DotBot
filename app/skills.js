// Saved skills: small Markdown files the person can read, edit and delete. Kept with the app's data, never in a project.
const fs = require('node:fs')
const path = require('node:path')
const MAX = 60
const line = (value, max) => String(value ?? '').replace(/[\x00-\x1f\x7f]+/g, ' ').trim().slice(0, max)
const slug = value => line(value, 80).toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 48)

function clean({ name, description, instructions } = {}) {
  const skill = { name: slug(name), description: line(description, 200),
    instructions: String(instructions ?? '').replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '').trim().slice(0, 12000) }
  if (!skill.name || !skill.description || !skill.instructions) throw Error('A skill needs a name, a description and instructions')
  return skill
}
function skills(dir) {
  const file = name => {
    const id = slug(name)
    if (!id) throw Error('Unknown skill')
    return path.join(dir, id + '.md')
  }
  function read(name) {
    try {
      const target = file(name), info = fs.lstatSync(target)
      if (!info.isFile() || info.size > 65536) return null
      const [, head = '', body] = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(fs.readFileSync(target, 'utf8').replaceAll('\r\n', '\n')) || []
      if (!body?.trim()) return null
      return { name: path.basename(target, '.md'), description: line(/^description:(.*)$/m.exec(head)?.[1], 200), instructions: body.trim() }
    } catch { return null }
  }
  function list() {
    let names = []
    try { names = fs.readdirSync(dir).filter(n => n.endsWith('.md')).sort().slice(0, MAX) } catch { /* none saved yet */ }
    return names.map(n => read(n.slice(0, -3))).filter(Boolean).map(({ name, description }) => ({ name, description }))
  }
  function save(value) {
    const skill = clean(value)
    if (!read(skill.name) && list().length >= MAX) throw Error('Too many skills')
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
    const target = file(skill.name), part = target + '.part'
    fs.writeFileSync(part, `---\nname: ${skill.name}\ndescription: ${skill.description}\n---\n${skill.instructions}\n`, { mode: 0o600 })
    fs.renameSync(part, target)
    return skill
  }
  return { list, read, save, file }
}
// Names and descriptions travel with every message. The full text is only read when a skill fits.
const listing = list => list.length ? '\n\nSaved skills (call read_skill before using one):\n' + list.map(s => '- ' + s.name + ': ' + s.description).join('\n') : ''
module.exports = { skills, clean, listing }
