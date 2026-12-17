/*
 * Service worker di Memora: rende l'app usabile offline (metro, treno, aula senza rete).
 * - pagine: prima la rete, se manca la copia salvata
 * - file della build (/_nuxt/...): hanno l'hash nel nome, quindi prima la cache
 * - il resto (icone, font, manifest): copia salvata subito, aggiornata in background
 */
const CACHE = 'memora-v1'
const SHELL = ['/', '/manifest.webmanifest', '/favicon.svg', '/icon-192.png', '/icon-512.png']

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

async function networkFirst(request) {
  const cache = await caches.open(CACHE)
  try {
    const response = await fetch(request)
    if (response.ok) cache.put('/', response.clone())
    return response
  }
  catch {
    return (await cache.match('/')) || Response.error()
  }
}

const MAX_ASSETS = 120

// tiene in cache solo gli ultimi file della build: ogni pubblicazione ne aggiunge di nuovi
async function trimAssets(cache) {
  const keys = (await cache.keys()).filter(r => new URL(r.url).pathname.startsWith('/_nuxt/'))
  for (const old of keys.slice(0, Math.max(0, keys.length - MAX_ASSETS))) await cache.delete(old)
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE)
  const cached = await cache.match(request)
  if (cached) return cached
  const response = await fetch(request)
  if (response.ok) {
    await cache.put(request, response.clone())
    trimAssets(cache)
  }
  return response
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE)
  const cached = await cache.match(request)
  const fresh = fetch(request)
    .then((response) => {
      if (response.ok) cache.put(request, response.clone())
      return response
    })
    .catch(() => cached)
  return cached || fresh
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request))
  }
  else if (url.pathname.startsWith('/_nuxt/') && !url.pathname.startsWith('/_nuxt/builds/')) {
    event.respondWith(cacheFirst(request))
  }
  else {
    event.respondWith(staleWhileRevalidate(request))
  }
})

// la pagina manda l'elenco dei file già caricati prima che il service worker fosse attivo
self.addEventListener('message', (event) => {
  const data = event.data
  if (!data || data.type !== 'precache' || !Array.isArray(data.urls)) return
  event.waitUntil(caches.open(CACHE).then(cache => Promise.all(
    data.urls
      .filter(u => typeof u === 'string' && new URL(u).origin === self.location.origin)
      .map(u => cache.match(u).then(hit => hit || cache.add(u).catch(() => {}))),
  )))
})
