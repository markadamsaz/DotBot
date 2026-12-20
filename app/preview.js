// Live preview: serves the open folder's files on the private gcpreview:// scheme so
// the Preview pane can show the page the model is building, Replit-style.
// Files go through workspace.check, so hidden files, .env, keys and links are never served.
const { protocol } = require('electron')
const fs = require('node:fs/promises')
const path = require('node:path')
const { check } = require('./workspace')

const scheme = 'gcpreview'
const types = {
  '.html': 'text/html', '.htm': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.webp': 'image/webp', '.ico': 'image/x-icon', '.avif': 'image/avif', '.txt': 'text/plain',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf', '.mp4': 'video/mp4', '.webm': 'video/webm',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav'
}
// The page may use web fonts, images and libraries from the internet, but can't reach the app or other local files.
const csp = "default-src gcpreview: https: data: blob: 'unsafe-inline' 'unsafe-eval'; connect-src gcpreview: https:"
const entries = ['index.html', 'public/index.html', 'dist/index.html', 'build/index.html', 'site/index.html', 'src/index.html']

// Must run before app 'ready'
function registerScheme() {
  protocol.registerSchemesAsPrivileged([{ scheme, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }])
}

// getFolder: () => the folder currently open, or undefined
function servePreview(getFolder) {
  protocol.handle(scheme, async request => {
    const folder = getFolder()
    if (!folder) return new Response('No folder open', { status: 404 })
    let name = decodeURIComponent(new URL(request.url).pathname).replace(/^\/+/, '')
    if (!name || name.endsWith('/')) name += 'index.html'
    try {
      let file = await check(folder, name)
      if ((await fs.stat(file)).isDirectory()) file = await check(folder, path.join(name, 'index.html'))
      const body = await fs.readFile(file)
      return new Response(body, { headers: {
        'content-type': types[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'content-security-policy': csp, 'cache-control': 'no-store'
      } })
    } catch { return new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain' } }) }
  })
}

// The page to show first: the first entry file that exists, else any top-level .html file
async function entry(folder) {
  if (!folder) return null
  for (const name of entries) { try { await check(folder, name); return name } catch {} }
  try {
    const html = (await fs.readdir(folder)).filter(f => /\.html?$/i.test(f)).sort()[0]
    if (html) { await check(folder, html); return html }
  } catch {}
  return null
}

module.exports = { registerScheme, servePreview, entry, scheme }
