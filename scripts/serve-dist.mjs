// Tiny static server that behaves like GitHub Pages: a directory serves its index.html, and an unknown
// path is answered with 404.html (status 404). Usage: node scripts/serve-dist.mjs [dir] [port]
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(process.argv[2] ?? 'dist')
const port = Number(process.argv[3] ?? 4180)
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.mp3': 'audio/mpeg',
  '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain',
}

function resolve(urlPath) {
  const clean = path.normalize(decodeURIComponent(urlPath)).replace(/^(\.\.[/\\])+/, '')
  let file = path.join(root, clean)
  if (!file.startsWith(root)) return null
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html')
  return fs.existsSync(file) && fs.statSync(file).isFile() ? file : null
}

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x')
  // Pages redirects /dir to /dir/ when the directory exists.
  const dir = path.join(root, path.normalize(decodeURIComponent(url.pathname)))
  if (!url.pathname.endsWith('/') && dir.startsWith(root) && fs.existsSync(dir) && fs.statSync(dir).isDirectory()) {
    res.writeHead(301, { Location: url.pathname + '/' + url.search }).end()
    return
  }
  const file = resolve(url.pathname)
  const send = (f, status) => {
    res.writeHead(status, { 'Content-Type': types[path.extname(f)] ?? 'application/octet-stream' })
    fs.createReadStream(f).pipe(res)
  }
  if (file) send(file, 200)
  else send(path.join(root, '404.html'), 404)
}).listen(port, () => console.log(`serving ${root} on http://localhost:${port}`))
