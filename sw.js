const BASE = '/'
const CACHE = 'legumekoro-shell-v60'
const IMAGE_CACHE = 'legumekoro-images-v11'
const BRAND_ICON = BASE + 'icons/icon-192.png'
const CORE = [BASE, BASE + 'index.html', BASE + 'logo-officiel.jpg', BASE + 'manifest.webmanifest', BASE + 'favicon.ico', BASE + 'favicon-48.png', BASE + 'icons/icon-192.png', BASE + 'icons/icon-512.png', BASE + 'icons/icon-maskable-512.png', BASE + 'icons/apple-touch-icon.png']

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(CORE))
      .then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(key => (key.startsWith('legumekoro-shell-') && key !== CACHE) || (key.startsWith('legumekoro-images-') && key !== IMAGE_CACHE))
          .map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', event => {
  const request = event.request
  const url = new URL(request.url)

  if (request.method !== 'GET') return

  if (request.destination === 'image') {
    event.respondWith((async () => {
      const cache = await caches.open(IMAGE_CACHE)
      const cached = await cache.match(request)
      if (cached) return cached
      try {
        const response = await fetch(request)
        if (response.ok || response.type === 'opaque') {
          await cache.put(request, response.clone())
          const keys = await cache.keys()
          while (keys.length > 80) await cache.delete(keys.shift())
        }
        return response
      } catch {
        return (await cache.match(request)) || Response.error()
      }
    })())
    return
  }

  if (url.origin !== self.location.origin || !url.pathname.startsWith(BASE)) return

  event.respondWith(
    fetch(request)
      .then(response => {
        if (response.ok) {
          const copy = response.clone()
          caches.open(CACHE).then(cache => cache.put(request, copy))
        }
        return response
      })
      .catch(async () => {
        const cached = await caches.match(request)
        if (cached) return cached
        if (request.mode === 'navigate') {
          return (await caches.match(BASE + 'index.html')) || Response.error()
        }
        return Response.error()
      })
  )
})

self.addEventListener('push', event => {
  event.waitUntil((async () => {
    let data = {}
    try { data = event.data ? event.data.json() : {} } catch { data = { body: event.data?.text() || 'Nouveau message' } }
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const appIsFocused = windows.some(client => client.visibilityState === 'visible' && client.focused)
    if (appIsFocused) return
    await self.registration.showNotification(data.title || 'LégumeKoro', {
      body: data.body || 'Vous avez reçu une nouvelle notification.',
      icon: BRAND_ICON,
      badge: BRAND_ICON,
      tag: data.tag || 'legumekoro-message',
      renotify: true,
      silent: false,
      vibrate: [180, 90, 180],
      data: data.data || { url: BASE }
    })
  })())
})

function safeNotificationTarget(value) {
  try {
    const url = new URL(typeof value === 'string' ? value : BASE, self.location.origin)
    // Une notification ne doit jamais pouvoir envoyer l'utilisateur hors de LégumeKoro.
    if (url.origin !== self.location.origin || url.protocol !== self.location.protocol) return BASE
    if (url.username || url.password) return BASE
    return url.pathname + url.search + url.hash
  } catch {
    return BASE
  }
}

self.addEventListener('notificationclick', event => {
  event.notification.close()
  const target = safeNotificationTarget(event.notification.data?.url)
  event.waitUntil((async () => {
    const clientsList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const client of clientsList) {
      if ('focus' in client) {
        await client.focus()
        if ('navigate' in client) await client.navigate(target)
        return
      }
    }
    if (self.clients.openWindow) await self.clients.openWindow(target)
  })())
})
