// Service Worker for Our Little Universe PWA (v59 - Clean Supabase Free Tier OTP)
const CACHE_NAME = 'our-universe-offline-v59'
const FONT_CACHE = 'our-universe-fonts-v1'
const IMAGE_CACHE = 'our-universe-images-v1'

const PRECACHE_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/manifest.json',
  '/pwa-192.png',
  '/pwa-512.png',
  '/pwa-192.svg',
  '/pwa-512.svg',
  '/favicon.svg',
  '/favicon.png',
  '/apple-touch-icon.png',
  '/sample-video.mp4',
  '/assets/index-DJ3KZFwH.js',
  '/assets/vendor-react-BUFlkoPz.js',
  '/assets/vendor-supabase-s3XNS0mn.js',
  '/assets/vendor-icons-CEnqEwpa.js',
  '/assets/partnerSync-D341QhKO.js',
  '/assets/bundler-BLqxwhPx.js',
  '/assets/index-B934QGD6.css'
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

  // 2. Navigation requests (App Shell): Network-first on localhost/dev, Stale-While-Revalidate in production
  if (event.request.mode === 'navigate') {
    if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') {
      event.respondWith(
        fetch(event.request).catch(() => caches.match('/index.html'))
      )
      return
    }
    event.respondWith(
      caches.match('/index.html').then((cached) => {
        const networkFetch = fetch(event.request)
          .then((networkResponse) => {
            if (networkResponse && networkResponse.status === 200) {
              const clone = networkResponse.clone()
              caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', clone))
            }
            return networkResponse
          })
          .catch(() => null)
        return cached || networkFetch
      })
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




