// chessmatey service worker: lets the site install as an app and keeps working offline for what needs no server
// (play the computer, the chess clock, analysis). Nothing from Supabase or any other site is ever cached.
const VERSION = 'v2'
const STATIC = `chessmatey-static-${VERSION}`
const PAGES = `chessmatey-pages-${VERSION}`

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(PAGES).then((c) => c.addAll(['/', '/favicon.svg', '/manifest.webmanifest'])).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => ![STATIC, PAGES].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

async function networkFirst(request, cacheName, fallbackUrl) {
  const cache = await caches.open(cacheName)
  try {
    const res = await fetch(request)
    if (res.ok) cache.put(request, res.clone())
    return res
  } catch {
    return (await cache.match(request)) || (fallbackUrl && (await cache.match(fallbackUrl))) || Response.error()
  }
}

async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName)
  const cached = await cache.match(request)
  const refresh = fetch(request).then((res) => { if (res.ok) cache.put(request, res.clone()); return res }).catch(() => undefined)
  return cached || (await refresh) || Response.error()
}

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return // Supabase and other sites: always straight to the network
  if (url.pathname.startsWith('/stockfish-max/')) return // the 99 MB maximum-strength engine is left to the browser's normal cache
  if (req.mode === 'navigate') {
    // pages: always try the network first so a new deploy shows up immediately; fall back to the app shell offline
    event.respondWith(networkFirst(req, PAGES, '/'))
  } else if (url.pathname.startsWith('/assets/')) {
    // hashed build files never change, so the cached copy is always right
    event.respondWith(caches.open(STATIC).then(async (c) => (await c.match(req)) || fetch(req).then((res) => { if (res.ok) c.put(req, res.clone()); return res })))
  } else if (url.pathname.startsWith('/stockfish/') || url.pathname.startsWith('/review/')) {
    event.respondWith(staleWhileRevalidate(req, STATIC))
  } else {
    event.respondWith(networkFirst(req, PAGES))
  }
})
