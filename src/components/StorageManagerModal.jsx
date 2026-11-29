import React, { useEffect, useState } from 'react'
import {
  HardDrive, Trash2, ShieldCheck, Cloud, X, Check, RefreshCw,
  Download, Image as ImageIcon, Video, AlertCircle, Database, CheckCircle2
} from 'lucide-react'
import { storageAdapter } from '../services/storageAdapter.js'
import { getStorageUsage, requestPersistentStorage, getAllOfflineMedia } from '../offlineStorage.js'
import { downloadManager } from '../services/downloadManager.js'

export function StorageManagerModal({
  isOpen,
  memories = [],
  onClose,
  spaceId
}) {
  const [clearing, setClearing] = useState(false)
  const [clearedNotice, setClearedNotice] = useState(false)
  const [storageInfo, setStorageInfo] = useState({
    isPersistent: false,
    usedMB: '0.0',
    quotaMB: 'Unlimited',
    localMediaCount: 0,
    localMediaBytes: 0,
    percentUsed: 0
  })
  const [offlineRecords, setOfflineRecords] = useState([])
  const [activeTab, setActiveTab] = useState('overview') // 'overview' | 'downloads'
  const [requestingPersist, setRequestingPersist] = useState(false)
  const [downloadBatchNotice, setDownloadBatchNotice] = useState('')

  useEffect(() => {
    if (isOpen) {
      loadStorageData()
    }
  }, [isOpen])

  async function loadStorageData() {
    try {
      const usage = await getStorageUsage()
      setStorageInfo(usage)
      const records = await getAllOfflineMedia()
      setOfflineRecords(records)
    } catch (e) {
      console.warn('[StorageManagerModal] Error loading storage:', e)
    }
  }

  if (!isOpen) return null

  const quotaInfo = storageAdapter.getStorageQuotaInfo(memories)
  const downloadedSet = downloadManager.downloadedIds
  const downloadedCount = downloadedSet.size

  const handleRequestPersist = async () => {
    setRequestingPersist(true)
    try {
      const granted = await requestPersistentStorage()
      await loadStorageData()
      if (granted) {
        setDownloadBatchNotice('Persistent offline storage granted! Protected against phone cleanup.')
      } else {
        setDownloadBatchNotice('Browser granted standard storage quota for your universe.')
      }
      setTimeout(() => setDownloadBatchNotice(''), 4000)
    } finally {
      setRequestingPersist(false)
    }
  }

  const handleDownloadAll = async () => {
    const queuedCount = await downloadManager.downloadBatch(memories, 'All Memories')
    if (queuedCount > 0) {
      setDownloadBatchNotice(`Started downloading ${queuedCount} memories for 100% offline access.`)
    } else {
      setDownloadBatchNotice('All memories are already downloaded and available offline!')
    }
    setTimeout(() => setDownloadBatchNotice(''), 4000)
  }

  const handleRemoveSingle = async (id) => {
    await downloadManager.removeOffline(id)
    await loadStorageData()
  }

  const handleClear = async () => {
    if (!window.confirm('Clear all local offline media cache from this phone?\n\n(Your memories remain 100% safe in your private cloud, only local copies are removed to free up phone storage.)')) {
      return
    }
    setClearing(true)
    try {
      await downloadManager.clearAll()
      await loadStorageData()
      setClearedNotice(true)
      setTimeout(() => setClearedNotice(false), 3000)
    } finally {
      setClearing(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose} style={{ zIndex: 1100 }}>
      <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '560px', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <HardDrive size={18} style={{ color: '#ff4d6d' }}/>
            <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 700 }}>Smart Offline & Cloud Storage</h3>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><X size={16}/></button>
        </div>

        {/* Tab switch: Overview vs Offline Downloads */}
        <div style={{ display: 'flex', gap: '6px', margin: '14px 0 8px', borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: '10px' }}>
          <button
            type="button"
            className={`filter-pill ${activeTab === 'overview' ? 'active' : ''}`}
            onClick={() => setActiveTab('overview')}
            style={{ fontSize: '12px' }}
          >
            Overview & 1 TB Cloud
          </button>
          <button
            type="button"
            className={`filter-pill ${activeTab === 'downloads' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('downloads')
              loadStorageData()
            }}
            style={{ fontSize: '12px' }}
          >
            Offline Downloads ({downloadedCount})
          </button>
        </div>

        {downloadBatchNotice && (
          <div className="notice" style={{ background: 'rgba(80, 200, 120, 0.15)', borderColor: 'rgba(80, 200, 120, 0.4)', color: '#a8f0be', fontSize: '12px', margin: '6px 0' }}>
            <Check size={14}/> {downloadBatchNotice}
          </div>
        )}

        <div style={{ overflowY: 'auto', flex: 1, paddingRight: '4px' }}>
          {activeTab === 'overview' && (
            <>
              {/* Device Offline Storage Status Card */}
              <div style={{
                background: 'linear-gradient(135deg, rgba(34, 197, 94, 0.08), rgba(28, 18, 32, 0.9))',
                borderRadius: '14px',
                padding: '14px 16px',
                border: '1px solid rgba(34, 197, 94, 0.25)',
                marginBottom: '14px'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Database size={16} style={{ color: '#4ade80' }}/>
                    <strong style={{ fontSize: '14px', color: '#fff' }}>Local Phone Gallery Cache</strong>
                  </div>
                  <span style={{ fontSize: '12px', fontWeight: 700, color: '#4ade80' }}>
                    {storageInfo.usedMB} MB Stored
                  </span>
                </div>

                <div style={{ fontSize: '12px', color: '#b7aabd', lineHeight: 1.5, marginBottom: '10px' }}>
                  <strong>{downloadedCount} of {memories.length} memories</strong> downloaded for instant viewing without Wi-Fi or cellular data.
                </div>

                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                  <button
                    type="button"
                    className="primary-btn compact"
                    onClick={handleDownloadAll}
                    style={{ fontSize: '12px', padding: '6px 14px', background: 'linear-gradient(135deg, #ff4d6d, #22c55e)' }}
                  >
                    <Download size={13}/> Download All for Offline
                  </button>

                  {!storageInfo.isPersistent ? (
                    <button
                      type="button"
                      className="outline-btn compact"
                      onClick={handleRequestPersist}
                      disabled={requestingPersist}
                      style={{ fontSize: '11px', borderColor: 'rgba(255,255,255,0.2)' }}
                      title="Prevent browser from purging cached photos when storage is low"
                    >
                      {requestingPersist ? 'Checking...' : 'Protect from Phone Cleanup'}
                    </button>
                  ) : (
                    <span style={{ fontSize: '11px', color: '#a8f0be', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                      <CheckCircle2 size={12}/> Storage Protected
                    </span>
                  )}
                </div>
              </div>

              {/* 1 TB Cloud Vault Gauge */}
              <div className="storage-gauge-card" style={{ marginTop: '0' }}>
                <div className="storage-gauge-header">
                  <div>
                    <strong style={{ fontSize: '15px', color: '#fff' }}>{quotaInfo.usedMB} MB Cloud Used</strong>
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
                margin: '14px 0',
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
                  <ShieldCheck size={15}/> Free Device Storage
                </div>
                <p style={{ margin: '0 0 12px', fontSize: '12px', color: '#b7aabd', lineHeight: 1.4 }}>
                  If your phone's internal storage is running low, you can safely remove local downloads at any time. Your cloud memories will remain 100% intact.
                </p>

                {clearedNotice ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#a8f0be', fontSize: '12px' }}>
                    <Check size={14}/> Local offline downloads cleared successfully!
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
                    {clearing ? <RefreshCw size={12} className="spinner"/> : <Trash2 size={12}/>} Remove All Local Downloads
                  </button>
                )}
              </div>
            </>
          )}

          {activeTab === 'downloads' && (
            <div className="offline-downloads-list">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <span style={{ fontSize: '12px', color: 'var(--muted)' }}>
                  {offlineRecords.length} offline item{offlineRecords.length === 1 ? '' : 's'} on this device
                </span>
                {offlineRecords.length > 0 && (
                  <button
                    type="button"
                    className="outline-btn compact"
                    onClick={handleClear}
                    style={{ fontSize: '11px', padding: '4px 8px', color: '#ff758f', borderColor: 'rgba(255,77,109,0.3)' }}
                  >
                    <Trash2 size={11}/> Clear All
                  </button>
                )}
              </div>

              {offlineRecords.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--muted)' }}>
                  <Download size={32} style={{ opacity: 0.4, marginBottom: '8px' }}/>
                  <div style={{ fontSize: '14px', fontWeight: 600, color: '#fff' }}>No Offline Downloads Yet</div>
                  <p style={{ fontSize: '12px', margin: '6px 0 16px' }}>
                    Download memories from your gallery or tap below to download all {memories.length} memories for offline browsing.
                  </p>
                  <button
                    type="button"
                    className="primary-btn"
                    onClick={handleDownloadAll}
                    style={{ fontSize: '13px' }}
                  >
                    <Download size={14}/> Download All Memories
                  </button>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {offlineRecords.map(item => {
                    const sizeMB = item.size_bytes ? (item.size_bytes / (1024 * 1024)).toFixed(2) : '0.1'
                    const isVideo = item.media_type === 'video' || item.mime_type?.startsWith('video/')
                    return (
                      <div
                        key={item.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '8px 12px',
                          background: 'rgba(255, 255, 255, 0.04)',
                          borderRadius: '10px',
                          border: '1px solid rgba(255, 255, 255, 0.08)'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                          <div style={{ width: '36px', height: '36px', borderRadius: '6px', overflow: 'hidden', background: '#000', flexShrink: 0, position: 'relative' }}>
                            {item.signedUrl ? (
                              isVideo ? (
                                <video src={item.signedUrl} style={{ width: '100%', height: '100%', objectFit: 'cover' }} muted/>
                              ) : (
                                <img src={item.signedUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }}/>
                              )
                            ) : (
                              <div style={{ display: 'grid', placeItems: 'center', height: '100%' }}>
                                {isVideo ? <Video size={16}/> : <ImageIcon size={16}/>}
                              </div>
                            )}
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: '13px', fontWeight: 600, color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {item.file_name || 'Memory'}
                            </div>
                            <div style={{ fontSize: '11px', color: 'var(--muted)', display: 'flex', gap: '8px' }}>
                              <span>{isVideo ? 'Video' : 'Photo'}</span>
                              <span>•</span>
                              <span>{sizeMB} MB</span>
                              {item.captured_at && (
                                <>
                                  <span>•</span>
                                  <span>{item.captured_at}</span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          className="icon-btn compact"
                          onClick={() => handleRemoveSingle(item.id)}
                          title="Remove from device storage (keeps safe in cloud)"
                          style={{ width: '28px', height: '28px', borderColor: 'rgba(255,100,125,0.25)', color: '#ff758f', flexShrink: 0 }}
                        >
                          <Trash2 size={13}/>
                        </button>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default StorageManagerModal
