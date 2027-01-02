const BASE = '/'
const CACHE = 'legumekoro-shell-v108'
const IMAGE_CACHE = 'legumekoro-images-v13'
const BRAND_ICON = BASE + 'icons/icon-192.png'
const APP_SHELL = BASE + 'index.html'
const CORE = [
  BASE,
  APP_SHELL,
  BASE + 'logo.svg',
  BASE + 'manifest.webmanifest',
  BASE + 'icons/icon-192.png',
  BASE + 'icons/icon-512.png',
  BASE + 'icons/icon-maskable-512.png'
]

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE)
    // Cache each asset separately: a missing optional icon must not prevent
    // the service worker and offline app shell from installing.
    const results = await Promise.allSettled(CORE.map(url => cache.add(url)))
    const shellReady = await cache.match(APP_SHELL)
    if (!shellReady) throw new Error('LégumeKoro: impossible de mettre en cache la page principale.')
    await self.skipWaiting()
  })())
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

async function cachedAppShell() {
  return (await caches.match(APP_SHELL)) || (await caches.match(BASE))
}

self.addEventListener('fetch', event => {
  const request = event.request
  const url = new URL(request.url)

  if (request.method !== 'GET') return

  // Only cache same-origin app images. External images keep their own behavior.
  if (request.destination === 'image' && (url.origin === self.location.origin || url.origin === 'https://xjeuljnkwxlyizzzqglz.supabase.co')) {
    event.respondWith((async () => {
      const cache = await caches.open(IMAGE_CACHE)
      const cached = await cache.match(request)
      if (cached) return cached
      try {
        const response = await fetch(request)
        if (response.ok) {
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

  // SPA navigation fallback: GitHub Pages may return its own 404/5xx page
  // for a deep link. Never show that page when the app shell is available.
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request)
        if (response.ok) {
          const cache = await caches.open(CACHE)
          cache.put(request, response.clone()).catch(() => {})
          return response
        }
        return (await cachedAppShell()) || response
      } catch {
        return (await cachedAppShell()) || Response.error()
      }
    })())
    return
  }

  event.respondWith((async () => {
    try {
      const response = await fetch(request)
      if (response.ok) {
        const cache = await caches.open(CACHE)
        cache.put(request, response.clone()).catch(() => {})
      }
      return response
    } catch {
      return (await caches.match(request)) || Response.error()
    }
  })())
})

self.addEventListener('push', event => {
  event.waitUntil((async () => {
    let data = {}
    try { data = event.data ? event.data.json() : {} } catch { data = { body: event.data?.text() || 'Nouveau message' } }
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const appIsFocused = windows.some(client => client.visibilityState === 'visible' && client.focused)
    const isAdminSignupAlert = String(data.tag || '').startsWith('admin-signup-')
    // Signup alerts must remain visible even while another LégumeKoro page is open.
    if (appIsFocused && !isAdminSignupAlert) return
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
