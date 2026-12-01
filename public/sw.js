// Service Worker for Our Little Universe PWA (v81 - 12h Time, Non-Scrolling Chat, Blue Tick & Notif Banner)
const CACHE_NAME = 'our-universe-offline-v81'
const FONT_CACHE = 'our-universe-fonts-v1'
const IMAGE_CACHE = 'our-universe-images-v2'

const PRECACHE_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/manifest.json',
  '/app-logo.png',
  '/pwa-192.png',
  '/pwa-192.png?v=2',
  '/pwa-512.png',
  '/pwa-512.png?v=2',
  '/pwa-maskable-192.png',
  '/pwa-maskable-512.png',
  '/pwa-192.svg',
  '/pwa-512.svg',
  '/favicon.svg',
  '/favicon.png',
  '/favicon.ico',
  '/apple-touch-icon.png',
  '/sample-video.mp4',
  '/assets/index-Do6XTnZd.js',
  '/assets/vendor-react-ltAUTCM8.js',
  '/assets/vendor-supabase-s3XNS0mn.js',
  '/assets/vendor-icons-BIWLZGPg.js',
  '/assets/partnerSync-QnBIArf-.js',
  '/assets/bundler-CCF-oXtw.js',
  '/assets/index-Cq4VOchH.css'
]

// Install: pre-cache application shell and skip waiting immediately
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(PRECACHE_ASSETS).catch((err) => {
        console.warn('Pre-caching assets partially completed:', err)
      })
    })
  )
  self.skipWaiting()
})

// Activate: clean up ALL outdated cache buckets immediately
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== CACHE_NAME && k !== FONT_CACHE && k !== IMAGE_CACHE)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  )
})

// Fetch strategy: High-Speed Instant PWA Loading
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return

  const url = new URL(event.request.url)

  // 1. Static Hashed Application Chunks (/assets/*): Cache-First (Instant 0ms boot)
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        if (cached) return cached
        return fetch(event.request).then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const clone = networkResponse.clone()
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone))
          }
          return networkResponse
        })
      })
    )
    return
  }

  // 2. Navigation requests (App Shell): Always Network-first with offline cache fallback so updates appear immediately
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const clone = networkResponse.clone()
            caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', clone))
          }
          return networkResponse
        })
        .catch(() => caches.match('/index.html'))
    )
    return
  }

  // 3. Google Fonts: Cache-first for offline typography
  if (url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com') {
    event.respondWith(
      caches.open(FONT_CACHE).then(async (cache) => {
        const cached = await cache.match(event.request)
        if (cached) return cached
        try {
          const networkResponse = await fetch(event.request)
          if (networkResponse && networkResponse.status === 200) {
            cache.put(event.request, networkResponse.clone())
          }
          return networkResponse
        } catch {
          return new Response('', { status: 408, statusText: 'Font offline' })
        }
      })
    )
    return
  }

  // 3b. Local app icons & manifests: Network-First so icon updates apply immediately, offline fallback to CACHE_NAME
  if (url.origin === self.location.origin && url.pathname.match(/^\/(pwa-|favicon|app-logo|apple-touch-icon|manifest)/i)) {
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const clone = networkResponse.clone()
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone))
          }
          return networkResponse
        })
        .catch(() => caches.match(event.request))
    )
    return
  }

  // 4. Remote memory images (Supabase, CDN, Unsplash): Cache-First with background revalidation
  if (url.origin.includes('supabase.co') || url.origin.includes('unsplash.com') || url.pathname.match(/\.(jpg|jpeg|png|webp|gif|svg)$/i)) {
    event.respondWith(
      caches.open(IMAGE_CACHE).then(async (cache) => {
        const cached = await cache.match(event.request)
        if (cached) return cached
        return fetch(event.request)
          .then((networkResponse) => {
            if (networkResponse && (networkResponse.status === 200 || networkResponse.type === 'opaque')) {
              cache.put(event.request, networkResponse.clone())
            }
            return networkResponse
          })
          .catch(() => null)
      })
    )
    return
  }

  // 5. Video media streaming (bypass range requests when online; fallback to cache if available)
  if (event.request.headers.has('range') || event.request.destination === 'video' || url.pathname.endsWith('.mp4')) {
    event.respondWith(
      fetch(event.request).catch(async () => {
        const cached = await caches.match(event.request)
        if (cached) return cached
        return new Response('', { status: 416, statusText: 'Range Not Satisfiable Offline' })
      })
    )
    return
  }

  // 6. Generic static fallback: Cache-First
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached
      return fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const clone = networkResponse.clone()
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone))
          }
          return networkResponse
        })
        .catch(() => caches.match('/index.html'))
    })
  )
})

// Focus or open straight to Chat when a mobile chat notification is tapped
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.postMessage({ type: 'OPEN_CHAT' })
          return client.focus()
        }
      }
      if (clients.openWindow) return clients.openWindow('/?tab=chat')
    })
  )
})




