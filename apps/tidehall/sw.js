// Tidehall's service worker. It does three jobs:
// 1. Seals the table page off from other sites. The rules engine shares memory
//    with its worker, and browsers only allow that on a sealed page. GitHub
//    Pages cannot send the two headers itself.
// 2. Keeps the rules engine and the card pictures, so they load once.
// 3. Keeps the page itself, so a game against the computer works offline.
const SHELL = 'tidehall-shell-2'
const ENGINE = 'tidehall-engine-1'
const CARDS = 'tidehall-cards-1'
const MAX_CARDS = 700
const base = new URL('./', self.location).pathname
const kept = [SHELL, ENGINE, CARDS]

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k.startsWith('tidehall-') && !kept.includes(k)) await caches.delete(k)
      await self.clients.claim()
    })(),
  ),
)

const sealed = (r) => {
  if (r.type === 'opaqueredirect' || r.status !== 200) return r
  const headers = new Headers(r.headers)
  headers.set('Cross-Origin-Opener-Policy', 'same-origin')
  headers.set('Cross-Origin-Embedder-Policy', 'require-corp')
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers })
}
const put = async (name, request, response) => {
  try {
    const cache = await caches.open(name)
    await cache.put(request, response)
    return cache
  } catch {
    return null // No room left: the network still works.
  }
}

/** Newest first, the kept copy when there is no connection. */
async function shell(event, key) {
  try {
    const metadata = ['play/version.js', 'play/archives.js', 'play/build.js'].includes(new URL(key.url).pathname.slice(base.length))
    const r = await fetch(event.request, metadata ? { cache: 'no-store' } : {})
    if (r.ok && r.type === 'basic') event.waitUntil(put(SHELL, key, r.clone()))
    if (metadata && r.ok) {
      const headers = new Headers(r.headers)
      headers.set('Cache-Control', 'no-store')
      return new Response(r.body, { headers })
    }
    if (r.status < 500) return r
    return (await caches.match(key, { cacheName: SHELL })) || r
  } catch (e) {
    const kept = await caches.match(key, { cacheName: SHELL })
    if (kept) return kept
    throw e
  }
}
/** These carry their version in the address, so a kept copy is always right. */
async function engine(event) {
  const kept = await caches.match(event.request, { cacheName: ENGINE })
  if (kept) return kept
  const r = await fetch(event.request)
  if (r.ok) {
    const copy = r.clone()
    event.waitUntil(
      (async () => {
        const cache = await put(ENGINE, event.request, copy)
        const { pathname, search } = new URL(event.request.url)
        for (const old of (await cache?.keys()) || []) {
          const u = new URL(old.url)
          if (u.pathname === pathname && u.search !== search) await cache.delete(old)
        }
      })(),
    )
  }
  return r
}
let since = 0
async function picture(event) {
  const kept = await caches.match(event.request, { cacheName: CARDS })
  if (kept) return kept
  const r = await fetch(event.request)
  if (r.ok && r.type === 'cors') {
    const copy = r.clone()
    event.waitUntil(
      (async () => {
        const cache = await put(CARDS, event.request, copy)
        if (!cache || ++since % 40) return
        const all = await cache.keys()
        await Promise.all(all.slice(0, Math.max(0, all.length - MAX_CARDS)).map((k) => cache.delete(k)))
      })(),
    )
  }
  return r
}

self.addEventListener('fetch', (e) => {
  const { request } = e
  if (request.method !== 'GET' || request.headers.has('range')) return
  const url = new URL(request.url)
  if (url.hostname === 'cards.scryfall.io' && request.mode === 'cors') return e.respondWith(picture(e))
  if (url.origin !== location.origin || !url.pathname.startsWith(base)) return
  const file = url.pathname.slice(base.length)
  if (file === 'play/version.js' && url.searchParams.has('check')) return
  if (file.startsWith('engine/') && url.searchParams.has('v')) return e.respondWith(engine(e))
  // Every address of the front page is the same page.
  const front = file === '' || file === 'index.html'
  const answer = shell(e, front ? new Request(base) : new Request(url.origin + url.pathname))
  e.respondWith(front || file === 'play/worker.js' ? answer.then(sealed) : answer)
})
