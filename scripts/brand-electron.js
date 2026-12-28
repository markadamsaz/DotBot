// macOS only: give the development Electron bundle the ZipCode name and icon,
// so the Dock, Cmd-Tab and the menu bar say "ZipCode" instead of "Electron".
// Runs after every `npm install` (see "postinstall" in package.json). Safe to re-run.
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

if (process.platform !== 'darwin') process.exit(0)
const root = path.resolve(__dirname, '..')
const electronDir = path.join(root, 'node_modules/electron')
const bundle = path.join(electronDir, 'dist/ZipCode.app')
// The Dock shows the bundle's folder name, so rename Electron.app (or the bundle from an earlier
// name of the app, DrawBridge, Penny Code, Gift Code or DotBot) and point Electron's path.txt at it
for (const name of ['Electron.app', 'DrawBridge.app', 'Penny Code.app', 'Gift Code.app', 'DotBot.app']) {
  const oldBundle = path.join(electronDir, 'dist', name)
  if (fs.existsSync(oldBundle)) {
    fs.rmSync(bundle, { recursive: true, force: true })
    fs.renameSync(oldBundle, bundle)
  }
}
// Remove project-folder shortcuts left by the old names
for (const name of ['DrawBridge.app', 'Penny Code.app', 'Gift Code.app', 'DotBot.app']) {
  try { if (fs.lstatSync(path.join(root, name)).isSymbolicLink()) fs.unlinkSync(path.join(root, name)) } catch {}
}
const contents = path.join(bundle, 'Contents')
if (!fs.existsSync(contents)) { console.log('brand-electron: Electron not installed yet, skipping'); process.exit(0) }
fs.writeFileSync(path.join(electronDir, 'path.txt'), 'ZipCode.app/Contents/MacOS/Electron')
const run = (cmd, args) => execFileSync(cmd, args, { stdio: 'pipe' })

const plist = path.join(contents, 'Info.plist')
for (const key of ['CFBundleName', 'CFBundleDisplayName']) run('plutil', ['-replace', key, '-string', 'ZipCode', plist])

// Build an .icns from app/icon.png and put it where the bundle looks for its icon
const iconset = fs.mkdtempSync(path.join(os.tmpdir(), 'zipcode-')) + '/icon.iconset'
fs.mkdirSync(iconset)
for (const size of [16, 32, 128, 256, 512]) {
  run('sips', ['-z', String(size), String(size), path.join(root, 'app/icon.png'), '--out', path.join(iconset, `icon_${size}x${size}.png`)])
  run('sips', ['-z', String(size * 2), String(size * 2), path.join(root, 'app/icon.png'), '--out', path.join(iconset, `icon_${size}x${size}@2x.png`)])
}
const iconFile = run('plutil', ['-extract', 'CFBundleIconFile', 'raw', plist]).toString().trim() || 'electron.icns'
run('iconutil', ['-c', 'icns', iconset, '-o', path.join(contents, 'Resources', iconFile.endsWith('.icns') ? iconFile : iconFile + '.icns')])
fs.rmSync(path.dirname(iconset), { recursive: true, force: true })

// Give the bundle a built-in app folder that starts ZipCode. Without it, double-clicking the
// bundle (Dock, Finder, Spotlight) opens Electron's own welcome screen instead of this project.
// Electron always prefers Resources/app, so `npm start` goes through the same launcher.
const shim = path.join(contents, 'Resources/app')
fs.rmSync(shim, { recursive: true, force: true })
fs.mkdirSync(shim)
const pkg = require(path.join(root, 'package.json'))
fs.writeFileSync(path.join(shim, 'package.json'), JSON.stringify({ name: pkg.name, productName: pkg.productName, version: pkg.version, main: 'launch.js' }, null, 2) + '\n')
fs.writeFileSync(path.join(shim, 'launch.js'), `// Written by scripts/brand-electron.js. Starts ZipCode from the project this bundle lives in.
const { execFileSync } = require('node:child_process')
const os = require('node:os')
const path = require('node:path')
// <project>/node_modules/electron/dist/ZipCode.app/Contents/Resources/app
const root = path.resolve(__dirname, '../../../../../../..')
// Opened from the Dock or Finder: no terminal, so start in the home folder and pick up
// the PATH the user's shell would have (Homebrew, Ollama, Node and so on)
if (!process.env.TERM_PROGRAM && !process.env.npm_lifecycle_event) {
  if (process.cwd() === '/') process.chdir(os.homedir())
  try {
    const out = execFileSync(process.env.SHELL || '/bin/zsh', ['-ilc', 'printf "__PATH__%s__PATH__" "$PATH"'], { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] })
    const found = /__PATH__(.*)__PATH__/.exec(out)
    if (found && found[1]) process.env.PATH = found[1]
  } catch {}
}
require(path.join(root, 'app/main.js'))
`)

// A double-clickable shortcut in the project folder (also fine to drag to the Dock)
const shortcut = path.join(root, 'ZipCode.app')
try { if (fs.lstatSync(shortcut).isSymbolicLink()) fs.unlinkSync(shortcut) } catch {}
if (!fs.existsSync(shortcut)) fs.symlinkSync(path.relative(root, bundle), shortcut)

// Editing the bundle breaks Electron's ad-hoc signature, so sign it again (ad-hoc, local only)
run('codesign', ['--force', '--deep', '--sign', '-', bundle])
run('touch', [bundle])
// Tell macOS to re-read the bundle so the Dock doesn't keep a cached "Electron" name
run('/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister', ['-f', bundle])
console.log('brand-electron: Electron bundle now shows as ZipCode')
