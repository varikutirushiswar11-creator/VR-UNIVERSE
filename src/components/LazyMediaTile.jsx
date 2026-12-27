import React, { useEffect, useRef, useState } from 'react'
import { Image as ImageIcon, Play } from 'lucide-react'
import { storageAdapter } from '../services/storageAdapter.js'

/**
 * Viewport-aware media tile:
 * - Mounts <img> or <video> only when near the viewport (rootMargin = 350px)
 * - Resolves URL on-demand (cached signedUrl -> local IndexedDB -> fresh Supabase signed URL)
 * - Unmounts & unloads off-screen media to keep mobile RAM & scroll silky smooth
 * - Never renders broken-image icons or raw filename alt text
 */
export function LazyMediaTile({
  memory,
  className = 'timeline-tile-media',
  getOfflineMedia,
  rootMargin = '350px 0px',
  autoPlayVideo = false
}) {
  const containerRef = useRef(null)
  const videoRef = useRef(null)
  const [inView, setInView] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [resolvedUrl, setResolvedUrl] = useState(() => {
    const u = memory?.signedUrl || ''
    return u && !u.startsWith('blob:') ? u : ''
  })
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const u = memory?.signedUrl || ''
    if (u && !u.startsWith('blob:')) {
      setResolvedUrl(u)
      setFailed(false)
    }
  }, [memory?.id, memory?.signedUrl])

  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    if (typeof IntersectionObserver === 'undefined') {
      setInView(true)
      return
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0]
        if (!entry) return
        if (entry.isIntersecting) {
          setInView(true)
        } else {
          if (videoRef.current) {
            try {
              videoRef.current.pause()
              videoRef.current.removeAttribute('src')
              videoRef.current.load()
            } catch {}
          }
          setLoaded(false)
          setInView(false)
        }
      },
      { rootMargin, threshold: 0.01 }
    )

    observer.observe(el)
    return () => observer.disconnect()
  }, [rootMargin])

  // Lazy on-demand URL resolution when tile enters viewport
  useEffect(() => {
    if (!inView || !memory?.id || resolvedUrl || failed) return
    let cancelled = false

    async function resolveSource() {
      // 1. Try local IndexedDB first (zero network latency, works offline)
      if (getOfflineMedia) {
        try {
          const rec = await getOfflineMedia(memory.id)
          if (!cancelled && rec?.signedUrl) {
            setResolvedUrl(rec.signedUrl)
            return
          }
        } catch {}
      }

      // 2. Fetch fresh private signed URL from Supabase Storage on demand
      if (memory.storage_path) {
        try {
          const freshSigned = await storageAdapter.getSignedMediaUrl(memory.storage_path)
          if (!cancelled && freshSigned) {
            setResolvedUrl(freshSigned)
            return
          }
        } catch {}
      }

      if (!cancelled) setFailed(true)
    }

    resolveSource()
    return () => { cancelled = true }
  }, [inView, memory?.id, memory?.storage_path, resolvedUrl, failed, getOfflineMedia])

  const handleMediaError = async () => {
    // Try local IndexedDB fallback, then fresh signed URL before marking failed
    if (getOfflineMedia && memory?.id) {
      try {
        const rec = await getOfflineMedia(memory.id)
        if (rec?.signedUrl && rec.signedUrl !== resolvedUrl) {
          setResolvedUrl(rec.signedUrl)
          return
        }
      } catch {}
    }
    if (memory?.storage_path) {
      try {
        storageAdapter.signedUrlCache?.delete?.(storageAdapter.sanitizeStoragePath(memory.storage_path))
        const fresh = await storageAdapter.getSignedMediaUrl(memory.storage_path)
        if (fresh && fresh !== resolvedUrl) {
          setResolvedUrl(fresh)
          return
        }
      } catch {}
    }
    setFailed(true)
  }

  return (
    <div ref={containerRef} style={{ width: '100%', height: '100%', position: 'relative' }}>
      {!inView || !resolvedUrl || failed ? (
        <div className="lazy-tile-placeholder" aria-hidden="true">
          {memory?.media_type === 'video' ? (
            <Play size={18} style={{ opacity: 0.35 }} />
          ) : (
            <ImageIcon size={18} style={{ opacity: 0.28 }} />
          )}
        </div>
      ) : memory?.media_type === 'video' ? (
        <video
          ref={videoRef}
          src={resolvedUrl}
          muted
          loop={autoPlayVideo}
          autoPlay={autoPlayVideo}
          playsInline
          preload={autoPlayVideo ? 'metadata' : 'none'}
          className={className}
          onLoadedData={() => setLoaded(true)}
          onError={handleMediaError}
        />
      ) : (
        <img
          src={resolvedUrl}
          alt=""
          loading="lazy"
          decoding="async"
          className={`${className} ${loaded ? 'lazy-media-loaded' : 'lazy-media-loading'}`}
          onLoad={() => setLoaded(true)}
          onError={handleMediaError}
        />
      )}
    </div>
  )
}
