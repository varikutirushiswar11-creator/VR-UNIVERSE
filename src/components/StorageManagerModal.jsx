import React, { useState } from 'react'
import { HardDrive, Trash2, ShieldCheck, Cloud, X, Check, RefreshCw } from 'lucide-react'
import { storageAdapter } from '../services/storageAdapter.js'

export function StorageManagerModal({
  isOpen,
  memories = [],
  onClose,
  onClearLocalCache,
  spaceId
}) {
  const [clearing, setClearing] = useState(false)
  const [clearedNotice, setClearedNotice] = useState(false)

  if (!isOpen) return null

  const quotaInfo = storageAdapter.getStorageQuotaInfo(memories)

  const handleClear = async () => {
    if (!window.confirm('Clear local offline media cache on this device? (Your memories remain 100% safe in your private cloud)')) {
      return
    }
    setClearing(true)
    try {
      if (onClearLocalCache) {
        await onClearLocalCache()
      } else {
        // Safe clear: preserve auth and keys, only remove temp blob pointers
        try {
          const keys = Object.keys(localStorage)
          for (const k of keys) {
            if (k.startsWith('temp_blob_')) {
              localStorage.removeItem(k)
            }
          }
        } catch {}
      }
      setClearedNotice(true)
      setTimeout(() => setClearedNotice(false), 3000)
    } finally {
      setClearing(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose} style={{ zIndex: 1100 }}>
      <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '500px' }}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <HardDrive size={18} style={{ color: '#ff4d6d' }}/>
            <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 700 }}>Storage & 1 TB Cloud Vault</h3>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><X size={16}/></button>
        </div>

        {/* 1 TB Quota Gauge */}
        <div className="storage-gauge-card" style={{ marginTop: '14px' }}>
          <div className="storage-gauge-header">
            <div>
              <strong style={{ fontSize: '15px', color: '#fff' }}>{quotaInfo.usedMB} MB Used</strong>
              <span style={{ fontSize: '12px', color: '#b7aabd', display: 'block' }}>
                of 1,000,000 MB (1 TB Target Capacity)
              </span>
            </div>
            <span style={{ fontSize: '14px', fontWeight: 700, color: '#ff4d6d' }}>
              {quotaInfo.percentUsed}%
            </span>
          </div>

          <div className="storage-progress-track">
            <div
              className="storage-progress-fill"
              style={{ width: `${Math.max(quotaInfo.percentUsed, 0.5)}%` }}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#9d8ea4', marginTop: '8px' }}>
            <span>{memories.length} Memories Tracked</span>
            <span>{quotaInfo.remainingGB} GB Free Available</span>
          </div>
        </div>

        {/* Cloud Scale Information */}
        <div style={{
          background: 'rgba(255, 255, 255, 0.03)',
          borderRadius: '12px',
          padding: '14px',
          margin: '16px 0',
          border: '1px solid rgba(255, 255, 255, 0.08)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#c4a4ff', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
            <Cloud size={15}/> 1 TB Storage Scaling Reality
          </div>
          <p style={{ margin: 0, fontSize: '12px', color: '#b7aabd', lineHeight: 1.5 }}>
            • <strong>Current Backend:</strong> Supabase Storage (1 GB included).<br/>
            • <strong>1 TB Scaling Backend:</strong> Cloudflare R2 object storage ($0.015/GB/mo = $15/month for 1,000 GB with zero egress fees).<br/>
            • <strong>Privacy:</strong> Zero public buckets. All photos & videos require authenticated tokens.
          </p>
        </div>

        {/* Local Offline Cache Control */}
        <div style={{
          background: 'rgba(255, 77, 109, 0.06)',
          borderRadius: '12px',
          padding: '14px',
          border: '1px solid rgba(255, 77, 109, 0.25)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#ff99ad', fontSize: '13px', fontWeight: 600, marginBottom: '4px' }}>
            <ShieldCheck size={15}/> Local Device Cache
          </div>
          <p style={{ margin: '0 0 12px', fontSize: '12px', color: '#b7aabd', lineHeight: 1.4 }}>
            IndexedDB caches loaded photos for offline browsing. If phone memory is full, you can safely clear local cache without losing any cloud memories.
          </p>

          {clearedNotice ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#a8f0be', fontSize: '12px' }}>
              <Check size={14}/> Local cache cleared successfully!
            </div>
          ) : (
            <button
              type="button"
              className="outline-btn"
              onClick={handleClear}
              disabled={clearing}
              style={{
                fontSize: '12px',
                padding: '6px 12px',
                borderColor: 'rgba(255, 100, 125, 0.4)',
                color: '#ffb3c0',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              {clearing ? <RefreshCw size={12} className="spinner"/> : <Trash2 size={12}/>} Clear Local Cache
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

export default StorageManagerModal
