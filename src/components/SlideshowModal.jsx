import React, { useState, useEffect, useRef } from 'react';

/**
 * Fullscreen Slideshow Modal
 * Smoothly transitions through memories with auto-play, pause, next/prev,
 * and elegant romantic captions.
 */
export function SlideshowModal({
  isOpen,
  memories = [],
  startIndex = 0,
  onClose,
  spaceTitle = 'Our Little Universe'
}) {
  const [currentIndex, setCurrentIndex] = useState(startIndex);
  const [isPlaying, setIsPlaying] = useState(true);
  const [intervalMs, setIntervalMs] = useState(4000); // 4 seconds per slide
  const timerRef = useRef(null);

  // Sync starting index when opened
  useEffect(() => {
    if (isOpen) {
      setCurrentIndex(startIndex >= 0 && startIndex < memories.length ? startIndex : 0);
      setIsPlaying(true);
    }
  }, [isOpen, startIndex, memories.length]);

  // Handle auto-advance timer
  useEffect(() => {
    if (!isOpen || !isPlaying || memories.length <= 1) return;

    timerRef.current = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % memories.length);
    }, intervalMs);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isOpen, isPlaying, intervalMs, memories.length]);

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
  const isVideo = currentMemory.mediaType === 'video' || (currentMemory.fileType && currentMemory.fileType.startsWith('video/'));
  const mediaSrc = currentMemory.blobUrl || currentMemory.cloudUrl || currentMemory.dataUrl;

  const formattedDate = currentMemory.capturedAt || currentMemory.date
    ? new Date(currentMemory.capturedAt || currentMemory.date).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric'
      })
    : '';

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
        {/* Previous Arrow */}
        <button
          type="button"
          className="slideshow-nav-arrow prev"
          onClick={() => setCurrentIndex((prev) => (prev - 1 + memories.length) % memories.length)}
          aria-label="Previous memory"
        >
          ‹
        </button>

        {/* Media */}
        <div className="slideshow-media-container">
          {isVideo ? (
            <video
              key={mediaSrc}
              src={mediaSrc}
              controls
              autoPlay
              playsInline
              className="slideshow-media"
            />
          ) : (
            <img
              key={mediaSrc}
              src={mediaSrc}
              alt={currentMemory.title || 'Memory'}
              className="slideshow-media"
            />
          )}
        </div>

        {/* Next Arrow */}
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
        {currentMemory.title && <div className="slideshow-title">{currentMemory.title}</div>}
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
