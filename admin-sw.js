const SCOPE = '/portailbase23/'
const CACHE = 'legumekoro-admin-shell-v3'
const ICON = '/icons/admin-icon-192.png'
const PORTAL = SCOPE

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE)
    await cache.add(PORTAL)
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys.filter(key => key.startsWith('legumekoro-admin-shell-') && key !== CACHE).map(key => caches.delete(key)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  if (request.mode === 'navigate' && url.pathname.startsWith(SCOPE)) {
    event.respondWith((async () => {
      try {
        const response = await fetch(request)
        if (response.ok) {
          const cache = await caches.open(CACHE)
          await cache.put(PORTAL, response.clone())
          return response
        }
        return (await caches.match(PORTAL)) || response
      } catch {
        return (await caches.match(PORTAL)) || Response.error()
      }
    })())
    return
  }

  if (url.pathname.startsWith('/assets/')) {
    event.respondWith((async () => {
      try {
        const response = await fetch(request)
        if (response.ok) {
          const cache = await caches.open(CACHE)
          await cache.put(request, response.clone())
        }
        return response
      } catch {
        return (await caches.match(request)) || Response.error()
      }
    })())
  }
})

self.addEventListener('push', event => {
  event.waitUntil((async () => {
    let data = {}
    try { data = event.data ? event.data.json() : {} } catch { data = { body: event.data?.text() || 'Nouvelle inscription' } }
    await self.registration.showNotification(data.title || 'LégumeKoro Super Admin', {
      body: data.body || 'Une nouvelle activité nécessite votre attention.',
      icon: ICON,
      badge: ICON,
      tag: data.tag || 'admin-alert',
      renotify: true,
      data: { url: PORTAL, ...(data.data || {}) }
    })
  })())
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  event.waitUntil((async () => {
    const target = PORTAL
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const client of windows) {
      if (client.url.startsWith(self.location.origin + SCOPE)) {
        await client.focus()
        if ('navigate' in client) await client.navigate(target)
        return
      }
    }
    await self.clients.openWindow(target)
  })())
})
