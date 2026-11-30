import React, { useEffect, useRef, useState } from 'react'
import { Image as ImageIcon, Play } from 'lucide-react'

/**
 * Viewport-aware media tile:
 * - Mounts <img> or <video> only when near the viewport (rootMargin = 300px)
 * - Unmounts & unloads media from DOM/RAM when scrolled far off-screen
 * - Preserves exact 1:1 aspect-ratio box to guarantee zero layout shift
 */
export function LazyMediaTile({
  memory,
  className = 'timeline-tile-media',
  getOfflineMedia,
  rootMargin = '300px 0px'
}) {
  const containerRef = useRef(null)
  const videoRef = useRef(null)
  const [inView, setInView] = useState(false)
  const [loaded, setLoaded] = useState(false)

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
          // Unload off-screen media to free decoded bitmaps & video decoder memory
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

  const handleMediaError = async (e) => {
    if (!getOfflineMedia || !memory?.id) return
    try {
      const rec = await getOfflineMedia(memory.id)
      if (rec?.signedUrl && e.currentTarget && e.currentTarget.src !== rec.signedUrl) {
        e.currentTarget.src = rec.signedUrl
      }
    } catch {}
  }

  return (
    <div ref={containerRef} style={{ width: '100%', height: '100%', position: 'relative' }}>
      {!inView ? (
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
          src={memory.signedUrl}
          muted
          playsInline
          preload="none"
          className={className}
          onLoadedData={() => setLoaded(true)}
          onError={handleMediaError}
        />
      ) : (
        <img
          src={memory?.signedUrl}
          alt={memory?.file_name || memory?.title || 'Memory'}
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
