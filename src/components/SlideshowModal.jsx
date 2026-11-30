import React, { useState, useEffect, useRef } from 'react';

function getMemorySrc(mem) {
  if (!mem) return '';
  return mem.signedUrl || mem.blobUrl || mem.cloudUrl || mem.dataUrl || '';
}

function isMemoryVideo(mem) {
  if (!mem) return false;
  return (
    mem.media_type === 'video' ||
    mem.mediaType === 'video' ||
    Boolean(mem.fileType && mem.fileType.startsWith('video/')) ||
    Boolean(mem.mime_type && mem.mime_type.startsWith('video/'))
  );
}

/**
 * Fullscreen Slideshow Modal ("Play Film")
 * Preloads upcoming slides for instant transitions, supports offline fallback,
 * and pauses auto-advance while a slide is loading.
 */
export function SlideshowModal({
  isOpen,
  memories = [],
  startIndex = 0,
  onClose,
  spaceTitle = 'Our Little Universe',
  getOfflineMedia
}) {
  const [currentIndex, setCurrentIndex] = useState(startIndex);
  const [isPlaying, setIsPlaying] = useState(true);
  const [intervalMs, setIntervalMs] = useState(4000);
  const [mediaReady, setMediaReady] = useState(false);
  const [fallbackSrc, setFallbackSrc] = useState('');
  const timerRef = useRef(null);
  const preloadedRef = useRef(new Set());

  // Sync starting index when opened
  useEffect(() => {
    if (isOpen) {
      setCurrentIndex(startIndex >= 0 && startIndex < memories.length ? startIndex : 0);
      setIsPlaying(true);
      setMediaReady(false);
      setFallbackSrc('');
    }
  }, [isOpen, startIndex, memories.length]);

  // Reset per-slide load state when slide changes
  useEffect(() => {
    setMediaReady(false);
    setFallbackSrc('');
  }, [currentIndex]);

  // Preload next 3 images in background for instant transitions
  useEffect(() => {
    if (!isOpen || !memories || memories.length <= 1) return;
    for (let offset = 1; offset <= 3; offset++) {
      const nextMem = memories[(currentIndex + offset) % memories.length];
      if (!nextMem || isMemoryVideo(nextMem)) continue;
      const src = getMemorySrc(nextMem);
      if (src && !preloadedRef.current.has(src)) {
        preloadedRef.current.add(src);
        const img = new Image();
        img.decoding = 'async';
        img.src = src;
      }
    }
  }, [isOpen, currentIndex, memories]);

  // Handle auto-advance timer (waits until current slide is ready so slow connections don't skip)
  useEffect(() => {
    if (!isOpen || !isPlaying || memories.length <= 1 || !mediaReady) return;

    timerRef.current = setTimeout(() => {
      setCurrentIndex((prev) => (prev + 1) % memories.length);
    }, intervalMs);

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [isOpen, isPlaying, intervalMs, memories.length, mediaReady, currentIndex]);

  // Keyboard navigation
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
        setCurrentIndex((prev) => (prev + 1) % memories.length);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setCurrentIndex((prev) => (prev - 1 + memories.length) % memories.length);
      } else if (e.key.toLowerCase() === 'p') {
        setIsPlaying((p) => !p);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, memories.length]);

  if (!isOpen || !memories || memories.length === 0) return null;

  const currentMemory = memories[currentIndex] || {};
  const isVideo = isMemoryVideo(currentMemory);
  const mediaSrc = fallbackSrc || getMemorySrc(currentMemory);

  const rawDate = currentMemory.captured_at || currentMemory.capturedAt || currentMemory.created_at || currentMemory.date;
  const formattedDate = rawDate
    ? new Date(rawDate).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric'
      })
    : '';

  const handleMediaError = async () => {
    if (getOfflineMedia && currentMemory?.id && !fallbackSrc) {
      try {
        const rec = await getOfflineMedia(currentMemory.id);
        if (rec?.signedUrl && rec.signedUrl !== mediaSrc) {
          setFallbackSrc(rec.signedUrl);
          return;
        }
      } catch {}
    }
    setMediaReady(true);
  };

  return (
    <div className="slideshow-overlay" role="dialog" aria-modal="true" aria-label="Memories Slideshow">
      {/* Top Header Bar */}
      <div className="slideshow-header">
        <div className="slideshow-brand">
          <span className="slideshow-heart">✨</span>
          <span>{spaceTitle}</span>
          <span className="slideshow-counter">
            {currentIndex + 1} / {memories.length}
          </span>
        </div>

        <div className="slideshow-controls">
          <button
            type="button"
            className="slideshow-btn"
            onClick={() => setIsPlaying((p) => !p)}
            title={isPlaying ? 'Pause (P)' : 'Play (P)'}
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? '⏸' : '▶'}
          </button>
          <button
            type="button"
            className="slideshow-btn"
            onClick={() => setIntervalMs((ms) => (ms === 4000 ? 2500 : ms === 2500 ? 6000 : 4000))}
            title="Speed"
          >
            {intervalMs === 2500 ? '⚡ Fast' : intervalMs === 6000 ? '🐢 Slow' : '⏱ 4s'}
          </button>
          <button
            type="button"
            className="slideshow-btn close-btn"
            onClick={onClose}
            title="Close (Esc)"
            aria-label="Close"
          >
            ✕
          </button>
        </div>
      </div>

      {/* Main Slide Display */}
      <div className="slideshow-stage">
        <button
          type="button"
          className="slideshow-nav-arrow prev"
          onClick={() => setCurrentIndex((prev) => (prev - 1 + memories.length) % memories.length)}
          aria-label="Previous memory"
        >
          ‹
        </button>

        <div className="slideshow-media-container">
          {!mediaReady && (
            <div className="slideshow-loading-spinner" aria-label="Loading memory">
              <span className="spinner" />
            </div>
          )}
          {isVideo ? (
            <video
              key={mediaSrc}
              src={mediaSrc}
              controls
              autoPlay
              playsInline
              className="slideshow-media"
              onLoadedData={() => setMediaReady(true)}
              onError={handleMediaError}
            />
          ) : (
            <img
              key={mediaSrc}
              src={mediaSrc}
              alt={currentMemory.title || currentMemory.file_name || 'Memory'}
              decoding="async"
              fetchPriority="high"
              className="slideshow-media"
              style={{ opacity: mediaReady ? 1 : 0.2 }}
              onLoad={() => setMediaReady(true)}
              onError={handleMediaError}
            />
          )}
        </div>

        <button
          type="button"
          className="slideshow-nav-arrow next"
          onClick={() => setCurrentIndex((prev) => (prev + 1) % memories.length)}
          aria-label="Next memory"
        >
          ›
        </button>
      </div>

      {/* Bottom Romantic Caption */}
      <div className="slideshow-footer">
        {(currentMemory.title || currentMemory.file_name) && (
          <div className="slideshow-title">{currentMemory.title || currentMemory.file_name}</div>
        )}
        <div className="slideshow-meta">
          {formattedDate && <span>📅 {formattedDate}</span>}
          {currentMemory.albumTitle && <span> • 📁 {currentMemory.albumTitle}</span>}
          {currentMemory.note && <span className="slideshow-note">"{currentMemory.note}"</span>}
        </div>
      </div>
    </div>
  );
}

export default SlideshowModal;
