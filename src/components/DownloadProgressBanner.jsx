// Download Progress Banner for Our Little Universe
// Shows real-time batch and single-file download progress, pause/resume, and cancellation controls

import React, { useState } from 'react'
import { Download, Pause, Play, X, Check, ArrowDownCircle, ChevronDown, ChevronUp } from 'lucide-react'

export function DownloadProgressBanner({ downloadState, onPause, onResume, onCancelAll }) {
  const [collapsed, setCollapsed] = useState(false)

  if (!downloadState) return null
  const { isDownloading, isPaused, activeCount, queueLength, totalBatch, completedBatch, overallProgress } = downloadState

  if (!isDownloading && !isPaused && activeCount === 0 && queueLength === 0) {
    return null
  }

  const remaining = queueLength + activeCount

  return (
    <aside
      className="download-banner-container"
      role="region"
      aria-label="Offline Media Downloads"
      style={{
        position: 'fixed',
        bottom: '76px',
        left: '50%',
        transform: 'translateX(-50%)',
        width: 'calc(100% - 32px)',
        maxWidth: '520px',
        background: 'linear-gradient(135deg, rgba(28, 18, 32, 0.96), rgba(18, 12, 22, 0.98))',
        backdropFilter: 'blur(20px)',
        WebkitBackdropFilter: 'blur(20px)',
        border: '1px solid rgba(255, 77, 109, 0.45)',
        borderRadius: '16px',
        boxShadow: '0 12px 40px rgba(0, 0, 0, 0.65), 0 0 20px rgba(255, 77, 109, 0.2)',
        padding: collapsed ? '10px 16px' : '14px 18px',
        zIndex: 999,
        transition: 'all 0.25s ease',
        color: '#fff'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
          <div
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '50%',
              background: isPaused ? 'rgba(255, 193, 7, 0.18)' : 'rgba(255, 77, 109, 0.2)',
              border: `1px solid ${isPaused ? 'rgba(255, 193, 7, 0.4)' : 'rgba(255, 77, 109, 0.5)'}`,
              display: 'grid',
              placeItems: 'center',
              flexShrink: 0
            }}
          >
            {isPaused ? (
              <Pause size={16} style={{ color: '#ffc107' }}/>
            ) : (
              <Download size={16} style={{ color: '#ff758f', animation: 'bounce 1.5s infinite' }}/>
            )}
          </div>

          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '13px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span>{isPaused ? 'Downloads Paused' : 'Downloading Offline Media'}</span>
              <span style={{ fontSize: '11px', color: 'var(--muted)' }}>
                ({completedBatch}/{totalBatch || remaining})
              </span>
            </div>
            {!collapsed && (
              <div style={{ fontSize: '11px', color: '#b7aabd', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {isPaused
                  ? `${remaining} item${remaining > 1 ? 's' : ''} on hold`
                  : `${activeCount} active · ${queueLength} queued · ${overallProgress}% complete`}
              </div>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
          {isPaused ? (
            <button
              className="icon-btn compact"
              onClick={onResume}
              title="Resume Downloads"
              style={{ width: '28px', height: '28px', background: 'rgba(80, 200, 120, 0.2)', borderColor: 'rgba(80, 200, 120, 0.4)', color: '#a8f0be' }}
            >
              <Play size={13}/>
            </button>
          ) : (
            <button
              className="icon-btn compact"
              onClick={onPause}
              title="Pause Downloads"
              style={{ width: '28px', height: '28px' }}
            >
              <Pause size={13}/>
            </button>
          )}

          <button
            className="icon-btn compact"
            onClick={() => setCollapsed(!collapsed)}
            title={collapsed ? 'Expand' : 'Collapse'}
            style={{ width: '28px', height: '28px' }}
          >
            {collapsed ? <ChevronUp size={14}/> : <ChevronDown size={14}/>}
          </button>

          <button
            className="icon-btn compact"
            onClick={onCancelAll}
            title="Cancel All"
            style={{ width: '28px', height: '28px', borderColor: 'rgba(255,100,125,0.3)', color: '#ffb3c0' }}
          >
            <X size={14}/>
          </button>
        </div>
      </div>

      {!collapsed && (
        <div style={{ marginTop: '10px' }}>
          <div
            style={{
              height: '6px',
              background: 'rgba(255, 255, 255, 0.08)',
              borderRadius: '999px',
              overflow: 'hidden',
              position: 'relative'
            }}
          >
            <div
              style={{
                height: '100%',
                width: `${Math.max(overallProgress, 2)}%`,
                background: isPaused
                  ? '#ffc107'
                  : 'linear-gradient(90deg, #ff4d6d, #c4a4ff)',
                borderRadius: '999px',
                transition: 'width 0.3s ease'
              }}
            />
          </div>
        </div>
      )}
    </aside>
  )
}
