// macOS only: give the development Electron bundle the Gift Code name and icon,
// so the Dock, Cmd-Tab and the menu bar say "Gift Code" instead of "Electron".
// Runs after every `npm install` (see "postinstall" in package.json). Safe to re-run.
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

if (process.platform !== 'darwin') process.exit(0)
const root = path.resolve(__dirname, '..')
const electronDir = path.join(root, 'node_modules/electron')
const oldBundle = path.join(electronDir, 'dist/Electron.app')
const bundle = path.join(electronDir, 'dist/Gift Code.app')
// The Dock shows the bundle's folder name, so rename Electron.app and point Electron's path.txt at it
if (fs.existsSync(oldBundle)) {
  fs.rmSync(bundle, { recursive: true, force: true })
  fs.renameSync(oldBundle, bundle)
}
const contents = path.join(bundle, 'Contents')
if (!fs.existsSync(contents)) { console.log('brand-electron: Electron not installed yet, skipping'); process.exit(0) }
fs.writeFileSync(path.join(electronDir, 'path.txt'), 'Gift Code.app/Contents/MacOS/Electron')
const run = (cmd, args) => execFileSync(cmd, args, { stdio: 'pipe' })

const plist = path.join(contents, 'Info.plist')
for (const key of ['CFBundleName', 'CFBundleDisplayName']) run('plutil', ['-replace', key, '-string', 'Gift Code', plist])

// Build an .icns from app/icon.png and put it where the bundle looks for its icon
const iconset = fs.mkdtempSync(path.join(os.tmpdir(), 'gift-code-')) + '/icon.iconset'
fs.mkdirSync(iconset)
for (const size of [16, 32, 128, 256, 512]) {
  run('sips', ['-z', String(size), String(size), path.join(root, 'app/icon.png'), '--out', path.join(iconset, `icon_${size}x${size}.png`)])
  run('sips', ['-z', String(size * 2), String(size * 2), path.join(root, 'app/icon.png'), '--out', path.join(iconset, `icon_${size}x${size}@2x.png`)])
}
const iconFile = run('plutil', ['-extract', 'CFBundleIconFile', 'raw', plist]).toString().trim() || 'electron.icns'
run('iconutil', ['-c', 'icns', iconset, '-o', path.join(contents, 'Resources', iconFile.endsWith('.icns') ? iconFile : iconFile + '.icns')])
fs.rmSync(path.dirname(iconset), { recursive: true, force: true })

// Editing Info.plist breaks Electron's ad-hoc signature, so sign it again (ad-hoc, local only)
run('codesign', ['--force', '--deep', '--sign', '-', bundle])
run('touch', [bundle])
// Tell macOS to re-read the bundle so the Dock doesn't keep a cached "Electron" name
run('/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister', ['-f', bundle])
console.log('brand-electron: Electron bundle now shows as Gift Code')
