// Partner Synchronization & Memory Vault System for Our Little Universe
// Allows two partners on different phones to sync all albums, chapters, photos, and videos
// 100% offline-ready, safe, zero data loss.

import JSZip from 'jszip'
import { getAllOfflineMedia, saveOfflineMedia, getOfflineNamespace } from './offlineStorage.js'
import { getScopedStorageKey } from './services/security.js'

/**
 * Export all memories, chapters, and photos/videos into a single portable .universe vault file.
 * Strictly scoped to the currently authenticated user & space.
 * 
 * @param {Function} onProgress Callback({ current, total, percent, stage })
 * @param {{ userId?: string, spaceId?: string, albums?: Array, memories?: Array, space?: Object }} scope
 * @returns {Promise<{ success: boolean, count: number, sizeBytes: number, file: File }>}
 */
export async function exportMemoryVault(onProgress = () => {}, scope = {}) {
  try {
    const ns = getOfflineNamespace()
    const activeUserId = scope.userId || ns.userId
    const activeSpaceId = scope.spaceId || ns.spaceId
    if (!activeUserId) {
      throw new Error('Authentication required before exporting your Memory Vault.')
    }

    onProgress({ current: 0, total: 0, percent: 0, stage: 'Reading memories from device...' })

    // 1. Gather offline media blobs strictly from this user's namespaced IndexedDB
    const allMedia = (await getAllOfflineMedia()).filter(item =>
      !activeSpaceId || !item.space_id || item.space_id === activeSpaceId
    )
    const totalItems = allMedia.length

    // 2. Gather metadata from scoped storage or caller-provided state
    let albums = Array.isArray(scope.albums) ? scope.albums : []
    let memoriesMeta = Array.isArray(scope.memories) ? scope.memories : []
    let activeSpace = scope.space || null
    try {
      if (albums.length === 0) {
        albums = JSON.parse(localStorage.getItem(getScopedStorageKey('our_universe_albums', activeUserId, activeSpaceId)) || '[]')
      }
      if (memoriesMeta.length === 0) {
        memoriesMeta = JSON.parse(localStorage.getItem(getScopedStorageKey('our_universe_memories', activeUserId, activeSpaceId)) || '[]')
      }
    } catch (e) {
      console.warn('Metadata read warning:', e)
    }

    const metaMap = new Map((memoriesMeta || []).map(m => [m.id, m]))
    const combinedMemories = allMedia.map(item => {
      const existing = metaMap.get(item.id) || {}
      return {
        ...existing,
        id: item.id,
        file_name: item.file_name || existing.file_name,
        media_type: item.media_type || existing.media_type,
        mime_type: item.mime_type || existing.mime_type,
        size_bytes: item.size_bytes || existing.size_bytes,
        album_id: item.album_id || existing.album_id || 'alb-1',
        captured_at: (item.captured_at && item.captured_at !== '2026-02-17') ? item.captured_at : (existing.captured_at || item.captured_at || '2026-10-24')
      }
    })

    const zip = new JSZip()

    // 3. Add manifest
    const manifest = {
      version: 1,
      appName: 'Our Little Universe',
      exportedAt: new Date().toISOString(),
      space: activeSpace,
      albums: albums,
      memories: combinedMemories,
      totalCount: totalItems
    }
    zip.file('manifest.json', JSON.stringify(manifest, null, 2))

    // 4. Add each photo/video blob
    for (let i = 0; i < totalItems; i++) {
      const item = allMedia[i]
      if (item && item.id && item.blob) {
        zip.file(`media/${item.id}`, item.blob)
      }
      onProgress({
        current: i + 1,
        total: totalItems,
        percent: Math.round(((i + 1) / (totalItems + 1)) * 70),
        stage: `Packaging memory ${i + 1} of ${totalItems}...`
      })
    }

    // 5. Generate package (STORE mode: fast, no CPU strain on mobile)
    onProgress({ current: totalItems, total: totalItems, percent: 75, stage: 'Creating secure vault package...' })

    const zipBlob = await zip.generateAsync(
      { type: 'blob', compression: 'STORE' },
      (metadata) => {
        onProgress({
          current: totalItems,
          total: totalItems,
          percent: 75 + Math.round(metadata.percent * 0.24),
          stage: `Finalizing vault file (${Math.round(metadata.percent)}%)...`
        })
      }
    )

    const dateStr = new Date().toISOString().split('T')[0]
    const fileName = `our-universe-photos-${dateStr}.zip`
    const vaultFile = new File([zipBlob], fileName, { type: 'application/zip' })

    onProgress({ current: totalItems, total: totalItems, percent: 100, stage: 'Vault created successfully! ✨' })

    // 6. Trigger native download or native share sheet
    triggerVaultDownloadOrShare(vaultFile, zipBlob, fileName)

    return {
      success: true,
      count: totalItems,
      sizeBytes: zipBlob.size,
      file: vaultFile
    }
  } catch (err) {
    console.error('exportMemoryVault failed:', err)
    throw err
  }
}

/**
 * Trigger download or native mobile share sheet for the exported vault
 */
function triggerVaultDownloadOrShare(vaultFile, blob, fileName) {
  try {
    // If Web Share API supports file sharing (available on Android & iOS Chrome/Safari)
    if (navigator.canShare && navigator.canShare({ files: [vaultFile] })) {
      navigator.share({
        title: 'Our Universe Memories Vault',
        text: 'Here is our shared private memories vault with all photos, videos, and chapters ♡',
        files: [vaultFile]
      }).catch((shareErr) => {
        // Fallback to direct download if user cancelled share sheet
        console.log('Share dismissed or failed, downloading instead:', shareErr)
        downloadBlob(blob, fileName)
      })
      return
    }
  } catch {}

  // Fallback to browser direct download
  downloadBlob(blob, fileName)
}

function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  setTimeout(() => {
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }, 1000)
}

/**
 * Import a .universe or .zip vault file on the partner's phone.
 * Restores all albums, chapters, metadata, and all photos and videos into IndexedDB.
 * 
 * @param {File|Blob} file The .universe or .zip file selected by partner
 * @param {Function} onProgress Callback({ current, total, percent, stage })
 * @returns {Promise<{ success: boolean, count: number }>}
 */
export async function importMemoryVault(file, onProgress = () => {}, scope = {}) {
  try {
    if (!file) throw new Error('No vault file selected.')
    const ns = getOfflineNamespace()
    const activeUserId = scope.userId || ns.userId
    const activeSpaceId = scope.spaceId || ns.spaceId
    if (!activeUserId) {
      throw new Error('Authentication required before importing a Memory Vault.')
    }

    onProgress({ current: 0, total: 0, percent: 5, stage: 'Opening vault file...' })

    const zip = await JSZip.loadAsync(file)

    // 1. Read and parse manifest.json
    const manifestFile = zip.file('manifest.json')
    if (!manifestFile) {
      throw new Error('Invalid vault file: manifest.json is missing.')
    }

    const manifestText = await manifestFile.async('string')
    const manifest = JSON.parse(manifestText)

    onProgress({ current: 0, total: 0, percent: 15, stage: 'Restoring chapters & space...' })

    const targetSpaceId = activeSpaceId || manifest.space?.id || ''

    // 2. Restore albums & memories metadata strictly into user-scoped storage
    if (manifest.albums && Array.isArray(manifest.albums) && manifest.albums.length > 0) {
      try {
        localStorage.setItem(getScopedStorageKey('our_universe_albums', activeUserId, targetSpaceId), JSON.stringify(manifest.albums))
      } catch {}
    }

    if (manifest.memories && Array.isArray(manifest.memories)) {
      try {
        const scopedMemories = manifest.memories.map(m => ({ ...m, space_id: targetSpaceId || m.space_id }))
        localStorage.setItem(getScopedStorageKey('our_universe_memories', activeUserId, targetSpaceId), JSON.stringify(scopedMemories))
      } catch {}
    }

    // 3. Extract and save all media files into IndexedDB
    const mediaFileKeys = Object.keys(zip.files).filter(k => k.startsWith('media/') && !zip.files[k].dir)
    const totalFiles = mediaFileKeys.length

    onProgress({ current: 0, total: totalFiles, percent: 20, stage: `Importing 0 of ${totalFiles} memories...` })

    const memoriesMap = new Map((manifest.memories || []).map(m => [m.id, m]))

    for (let i = 0; i < totalFiles; i++) {
      const key = mediaFileKeys[i]
      const id = key.replace('media/', '')
      const zipEntry = zip.file(key)
      if (!zipEntry) continue

      const blob = await zipEntry.async('blob')
      const meta = memoriesMap.get(id) || { id }

      // Save safely into IndexedDB
      await saveOfflineMedia(id, blob, {
        ...meta,
        file_name: meta.file_name || 'memory',
        mime_type: meta.mime_type || blob.type || 'image/jpeg',
        album_id: meta.album_id || 'alb-1',
        captured_at: meta.captured_at || meta.created_at || new Date().toISOString().split('T')[0]
      })

      const progressPercent = 20 + Math.round(((i + 1) / totalFiles) * 78)
      onProgress({
        current: i + 1,
        total: totalFiles,
        percent: progressPercent,
        stage: `Saved ${i + 1} of ${totalFiles} photos & videos (${progressPercent}%)...`
      })
    }

    onProgress({ current: totalFiles, total: totalFiles, percent: 100, stage: 'Import complete! Restoring albums... ✨' })

    return {
      success: true,
      count: totalFiles,
      albums: manifest.albums || [],
      space: manifest.space || null
    }
  } catch (err) {
    console.error('importMemoryVault failed:', err)
    throw err
  }
}

/**
 * Clean deterministic Peer ID from partner invite code
 */
export function getPeerIdForCode(code) {
  if (!code) return 'vr-hub-2026'
  const clean = String(code).toLowerCase().replace(/[^a-z0-9]/g, '')
  return `vr-hub-${clean}`
}

/**
 * Start Live P2P Sync as Host (User phone holding memories)
 */
export async function startLiveSyncHost(inviteCode, onStatus = () => {}, onProgress = () => {}) {
  const { default: Peer } = await import('peerjs')
  const hostId = getPeerIdForCode(inviteCode)

  onStatus({ state: 'connecting', message: 'Connecting to secure private sync channel...' })

  let peer = null
  try {
    peer = new Peer(hostId, {
      debug: 1,
      config: {
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:global.stun.twilio.com:3478' }
        ]
      }
    })
  } catch (err) {
    onStatus({ state: 'error', message: 'Could not initialize sync. Try Export Memory Vault instead.' })
    throw err
  }

  peer.on('open', () => {
    onStatus({ state: 'waiting', message: 'Waiting for partner to tap Sync on their phone...' })
  })

  peer.on('error', (err) => {
    console.warn('PeerJS Host error:', err)
    if (err.type === 'unavailable-id') {
      onStatus({ state: 'error', message: 'Sync channel busy. Close other tabs or use Export Memory Vault.' })
    } else {
      onStatus({ state: 'error', message: `Sync error: ${err.type || 'Connection issue'}. Use Export Vault for 100% reliability.` })
    }
  })

  peer.on('connection', (conn) => {
    onStatus({ state: 'transferring', message: 'Partner connected! Preparing to send memories...' })

    conn.on('open', async () => {
      try {
        const ns = getOfflineNamespace()
        if (!ns.userId) {
          throw new Error('Authentication required before streaming memories.')
        }
        const allMedia = (await getAllOfflineMedia()).filter(m => !ns.spaceId || !m.space_id || m.space_id === ns.spaceId)
        const albums = JSON.parse(localStorage.getItem(getScopedStorageKey('our_universe_albums', ns.userId, ns.spaceId || '')) || '[]')
        const memories = JSON.parse(localStorage.getItem(getScopedStorageKey('our_universe_memories', ns.userId, ns.spaceId || '')) || '[]')
        const space = JSON.parse(localStorage.getItem(getScopedStorageKey('our_universe_active_space', ns.userId, ns.spaceId || '')) || 'null')

        // Send manifest
        conn.send({
          type: 'MANIFEST',
          space,
          albums,
          memories,
          total: allMedia.length
        })

        // Stream each memory
        for (let i = 0; i < allMedia.length; i++) {
          const item = allMedia[i]
          if (item && item.blob) {
            conn.send({
              type: 'MEMORY_ITEM',
              index: i + 1,
              total: allMedia.length,
              meta: item,
              blob: item.blob
            })
            onProgress({
              current: i + 1,
              total: allMedia.length,
              percent: Math.round(((i + 1) / allMedia.length) * 100),
              stage: `Sent memory ${i + 1} of ${allMedia.length} to partner...`
            })
            // Small pause between items to prevent WebRTC buffer overflow
            await new Promise(r => setTimeout(r, 60))
          }
        }

        conn.send({ type: 'COMPLETE' })
        onStatus({ state: 'complete', message: `✨ Successfully transferred all memories to your partner!` })
      } catch (sendErr) {
        console.error('Failed to stream memories:', sendErr)
        onStatus({ state: 'error', message: 'Stream interrupted. Use Export Memory Vault for a 100% complete sync.' })
      }
    })
  })

  return {
    destroy: () => {
      try { peer?.destroy() } catch {}
    }
  }
}

/**
 * Connect as Client (Partner phone receiving memories)
 */
export async function connectLiveSyncClient(inviteCode, onStatus = () => {}, onProgress = () => {}) {
  const { default: Peer } = await import('peerjs')
  const hostId = getPeerIdForCode(inviteCode)

  onStatus({ state: 'connecting', message: `Connecting to partner (${inviteCode})...` })

  let peer = null
  try {
    peer = new Peer(null, {
      debug: 1,
      config: {
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:global.stun.twilio.com:3478' }
        ]
      }
    })
  } catch (err) {
    onStatus({ state: 'error', message: 'Could not connect. Use Import Memory Vault instead.' })
    throw err
  }

  peer.on('open', () => {
    const conn = peer.connect(hostId, { reliable: true })

    conn.on('open', () => {
      onStatus({ state: 'transferring', message: 'Connected to partner! Receiving memories...' })
    })

    conn.on('data', async (data) => {
      if (!data) return

      if (data.type === 'MANIFEST') {
        const ns = getOfflineNamespace()
        if (!ns.userId) return
        const targetSpaceId = ns.spaceId || data.space?.id || ''
        if (data.albums) localStorage.setItem(getScopedStorageKey('our_universe_albums', ns.userId, targetSpaceId), JSON.stringify(data.albums))
        if (data.memories) localStorage.setItem(getScopedStorageKey('our_universe_memories', ns.userId, targetSpaceId), JSON.stringify(data.memories))
      }

      if (data.type === 'MEMORY_ITEM') {
        const meta = data.meta || {}
        if (data.blob && meta.id) {
          await saveOfflineMedia(meta.id, data.blob, meta)
        }
        onProgress({
          current: data.index,
          total: data.total,
          percent: Math.round((data.index / data.total) * 100),
          stage: `Received ${data.index} of ${data.total} memories...`
        })
      }

      if (data.type === 'COMPLETE') {
        onStatus({ state: 'complete', message: '✨ All memories received! Reloading your universe...' })
        setTimeout(() => {
          window.location.reload()
        }, 1200)
      }
    })

    conn.on('error', (err) => {
      console.warn('Client connection error:', err)
      onStatus({ state: 'error', message: 'Partner disconnected or not ready. Tap Import Vault instead.' })
    })

    conn.on('close', () => {
      console.log('Sync connection closed')
    })
  })

  peer.on('error', (err) => {
    console.warn('Peer error on client:', err)
    onStatus({ state: 'error', message: 'Partner not found online. Make sure partner has app open or use Import Vault.' })
  })

  return {
    destroy: () => {
      try { peer?.destroy() } catch {}
    }
  }
}

