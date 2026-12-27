// Account-namespaced IndexedDB Offline Storage for Our Little Universe
// Each authenticated user gets a strictly isolated IndexedDB database so cached
// photos and videos can NEVER leak across accounts on the same device.

const DB_PREFIX = 'our_little_universe_db'
const DB_VERSION = 1
const STORE_BLOBS = 'memories_blobs'

let activeNamespace = {
  userId: null,
  spaceId: null
}

export function setOfflineNamespace(userId, spaceId = null) {
  const cleanUser = userId ? String(userId).replace(/[^a-zA-Z0-9_-]/g, '_') : null
  const cleanSpace = spaceId ? String(spaceId).replace(/[^a-zA-Z0-9_-]/g, '_') : null
  activeNamespace = { userId: cleanUser, spaceId: cleanSpace }
}

export function clearOfflineNamespace() {
  activeNamespace = { userId: null, spaceId: null }
}

export function getOfflineNamespace() {
  return { ...activeNamespace }
}

/**
 * Safely migrate legacy pre-isolation IndexedDB records belonging to targetSpaceId
 * into the currently active authenticated user's isolated IndexedDB database.
 * Only runs once when the user's isolated store is empty and only copies items
 * matching targetSpaceId.
 */
export async function migrateLegacyOfflineMediaForSpace(targetSpaceId) {
  if (!activeNamespace.userId || !targetSpaceId || typeof window === 'undefined' || !('indexedDB' in window)) {
    return 0
  }
  try {
    const existingIds = await getDownloadedIds()
    if (existingIds.size > 0) return 0

    const legacyRecords = await new Promise((resolve) => {
      const req = indexedDB.open(DB_PREFIX, DB_VERSION)
      req.onupgradeneeded = () => {
        // Do not create legacy store if it didn't exist
      }
      req.onsuccess = (e) => {
        const db = e.target.result
        if (!db.objectStoreNames.contains(STORE_BLOBS)) {
          db.close()
          return resolve([])
        }
        try {
          const tx = db.transaction(STORE_BLOBS, 'readonly')
          const store = tx.objectStore(STORE_BLOBS)
          const allReq = store.getAll()
          allReq.onsuccess = () => {
            const rows = allReq.result || []
            db.close()
            resolve(rows)
          }
          allReq.onerror = () => { db.close(); resolve([]) }
        } catch {
          db.close()
          resolve([])
        }
      }
      req.onerror = () => resolve([])
    })

    const matching = legacyRecords.filter(rec => {
      const recSpace = rec?.space_id || rec?.meta?.space_id
      return rec?.id && (recSpace === targetSpaceId || (!recSpace && targetSpaceId === 'space_usr_1792911976424'))
    })

    let migrated = 0
    for (const rec of matching) {
      await saveOfflineMedia(rec.id, rec.blob || null, {
        ...(rec.meta || {}),
        space_id: targetSpaceId,
        file_name: rec.file_name,
        mime_type: rec.mime_type,
        size_bytes: rec.size_bytes,
        sync_status: rec.sync_status || 'synced',
        captured_at: rec.captured_at
      })
      migrated++
    }
    return migrated
  } catch {
    return 0
  }
}

function getActiveDbName() {
  if (!activeNamespace.userId) return null
  return `${DB_PREFIX}_${activeNamespace.userId}`
}

function openDB() {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      return reject(new Error('IndexedDB not supported'))
    }
    const dbName = getActiveDbName()
    if (!dbName) {
      return reject(new Error('Offline vault locked: authentication required'))
    }
    const request = indexedDB.open(dbName, DB_VERSION)

    request.onupgradeneeded = (e) => {
      const db = e.target.result
      if (!db.objectStoreNames.contains(STORE_BLOBS)) {
        db.createObjectStore(STORE_BLOBS, { keyPath: 'id' })
      }
    }

    request.onsuccess = (e) => resolve(e.target.result)
    request.onerror = (e) => reject(e.target.error)
  })
}

// Convert File/Blob into a pure Blob that safely clones in all browsers/PWAs
function toCleanBlob(fileOrBlob, mimeType = 'image/jpeg') {
  if (!fileOrBlob) return null
  if (fileOrBlob instanceof Blob) {
    try {
      return fileOrBlob.slice(0, fileOrBlob.size, fileOrBlob.type || mimeType)
    } catch {
      return fileOrBlob
    }
  }
  try {
    return new Blob([fileOrBlob], { type: mimeType })
  } catch {
    return null
  }
}

// Save a memory file/blob to IndexedDB
export async function saveOfflineMedia(id, fileOrBlob, meta = {}) {
  try {
    const db = await openDB()
    const cleanBlob = toCleanBlob(fileOrBlob, fileOrBlob?.type || meta?.mime_type || 'image/jpeg')

    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_BLOBS, 'readwrite')
      const store = tx.objectStore(STORE_BLOBS)
      const record = {
        id,
        owner_user_id: activeNamespace.userId,
        space_id: meta?.space_id || activeNamespace.spaceId || '',
        blob: cleanBlob,
        file_name: fileOrBlob?.name || meta?.file_name || 'memory',
        mime_type: fileOrBlob?.type || meta?.mime_type || 'image/jpeg',
        size_bytes: fileOrBlob?.size || meta?.size_bytes || (cleanBlob ? cleanBlob.size : 0),
        sync_status: meta?.sync_status || 'synced',
        captured_at: meta?.captured_at || new Date().toISOString().split('T')[0],
        meta: meta,
        saved_at: Date.now()
      }
      const req = store.put(record)
      req.onsuccess = () => resolve(record)
      req.onerror = () => reject(req.error)
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
  } catch (err) {
    console.warn('IndexedDB saveOfflineMedia failed:', err)
    return null
  }
}

// Get single memory blob by ID with a fresh active ObjectURL
export async function getOfflineMedia(id) {
  try {
    const db = await openDB()
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_BLOBS, 'readonly')
        const store = tx.objectStore(STORE_BLOBS)
        const req = store.get(id)
        req.onsuccess = () => {
          const rec = req.result
          if (!rec) return resolve(null)
          if (rec.owner_user_id && rec.owner_user_id !== activeNamespace.userId) {
            return resolve(null)
          }
          let signedUrl = ''
          if (rec.blob instanceof Blob) {
            try { signedUrl = URL.createObjectURL(rec.blob) } catch {}
          }
          resolve({
            ...(rec.meta || {}),
            id: rec.id,
            file_name: rec.file_name,
            media_type: rec.mime_type?.startsWith('video/') ? 'video' : 'image',
            mime_type: rec.mime_type,
            size_bytes: rec.size_bytes,
            sync_status: rec.sync_status,
            album_id: rec.album_id || rec.meta?.album_id || 'alb-1',
            captured_at: rec.captured_at || rec.meta?.captured_at,
            signedUrl: signedUrl || rec.meta?.signedUrl || '',
            blob: rec.blob
          })
        }
        req.onerror = () => resolve(null)
      } catch {
        resolve(null)
      }
    })
  } catch (err) {
    console.warn('IndexedDB getOfflineMedia failed:', err)
    return null
  }
}

// Fast metadata-only scan of IndexedDB (does NOT load Blobs or create ObjectURLs in RAM)
export async function getAllOfflineMeta() {
  try {
    const db = await openDB()
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_BLOBS, 'readonly')
        const store = tx.objectStore(STORE_BLOBS)
        const results = []
        const req = store.openCursor()
        req.onsuccess = (e) => {
          const cursor = e.target.result
          if (!cursor) return resolve(results)
          const r = cursor.value
          if (r && (!r.owner_user_id || r.owner_user_id === activeNamespace.userId)) {
            results.push({
              ...(r.meta || {}),
              id: r.id,
              space_id: r.space_id || r.meta?.space_id || '',
              file_name: r.file_name,
              media_type: r.mime_type?.startsWith('video/') ? 'video' : 'image',
              mime_type: r.mime_type,
              size_bytes: r.size_bytes,
              sync_status: r.sync_status,
              album_id: r.album_id || r.meta?.album_id || 'alb-1',
              captured_at: r.captured_at || r.meta?.captured_at,
              signedUrl: ''
            })
          }
          cursor.continue()
        }
        req.onerror = () => resolve(results)
      } catch {
        resolve([])
      }
    })
  } catch {
    return []
  }
}

// Get all offline stored media with active object URLs
export async function getAllOfflineMedia() {
  try {
    const db = await openDB()
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_BLOBS, 'readonly')
        const store = tx.objectStore(STORE_BLOBS)
        const req = store.getAll()
        req.onsuccess = () => {
          try {
            const records = req.result || []
            const mapped = records.map(r => {
              // Priority 1: Use existing cloud URL if available to avoid pinning hundreds of MB of Blobs in RAM
              let signedUrl = r.meta?.signedUrl || ''
              // Priority 2: Only create Blob ObjectURL for unsynced offline memories that lack a cloud URL
              if (!signedUrl) {
                if (r.blob instanceof Blob) {
                  try {
                    signedUrl = URL.createObjectURL(r.blob)
                  } catch (e) {
                    console.warn('createObjectURL failed for record', r.id, e)
                  }
                } else if (r.blob) {
                  try {
                    const b = new Blob([r.blob], { type: r.mime_type || 'image/jpeg' })
                    signedUrl = URL.createObjectURL(b)
                  } catch (e) {
                    console.warn('createObjectURL fallback failed', r.id, e)
                  }
                }
              }
              return {
                ...(r.meta || {}),
                id: r.id,
                file_name: r.file_name,
                media_type: r.mime_type?.startsWith('video/') ? 'video' : 'image',
                mime_type: r.mime_type,
                size_bytes: r.size_bytes,
                sync_status: r.sync_status,
                album_id: r.album_id || r.meta?.album_id || 'alb-1',
                captured_at: r.captured_at || r.meta?.captured_at,
                signedUrl: signedUrl,
                blob: r.blob
              }
            })
            resolve(mapped)
          } catch (mapErr) {
            console.warn('Error mapping offline records:', mapErr)
            resolve([])
          }
        }
        req.onerror = () => {
          console.warn('Error getting offline media:', req.error)
          resolve([])
        }
      } catch (txErr) {
        console.warn('Transaction error in getAllOfflineMedia:', txErr)
        resolve([])
      }
    })
  } catch (err) {
    console.warn('IndexedDB getAllOfflineMedia failed:', err)
    return []
  }
}

// Update metadata (e.g. captured_at, album_id, title) of a stored memory
export async function updateOfflineMeta(id, partialMeta = {}) {
  try {
    const db = await openDB()
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_BLOBS, 'readwrite')
        const store = tx.objectStore(STORE_BLOBS)
        const getReq = store.get(id)
        getReq.onsuccess = () => {
          if (!getReq.result) return resolve(false)
          const current = getReq.result
          const updated = {
            ...current,
            meta: { ...(current.meta || {}), ...partialMeta }
          }
          if (partialMeta.captured_at) {
            updated.captured_at = partialMeta.captured_at
          }
          if (partialMeta.album_id) {
            updated.album_id = partialMeta.album_id
          }
          const putReq = store.put(updated)
          putReq.onsuccess = () => resolve(true)
          putReq.onerror = () => resolve(false)
        }
        getReq.onerror = () => resolve(false)
      } catch {
        resolve(false)
      }
    })
  } catch (err) {
    return false
  }
}

// Get list of memories that were uploaded offline and need cloud sync
export async function getPendingSyncMedia() {
  try {
    const db = await openDB()
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_BLOBS, 'readonly')
        const store = tx.objectStore(STORE_BLOBS)
        const req = store.getAll()
        req.onsuccess = () => {
          const records = (req.result || []).filter(r => r.sync_status === 'pending')
          resolve(records)
        }
        req.onerror = () => resolve([])
      } catch {
        resolve([])
      }
    })
  } catch (err) {
    return []
  }
}

// Update sync status of a memory
export async function updateSyncStatus(id, newStatus = 'synced') {
  try {
    const db = await openDB()
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_BLOBS, 'readwrite')
        const store = tx.objectStore(STORE_BLOBS)
        const getReq = store.get(id)
        getReq.onsuccess = () => {
          if (!getReq.result) return resolve(false)
          const updated = { ...getReq.result, sync_status: newStatus }
          const putReq = store.put(updated)
          putReq.onsuccess = () => resolve(true)
          putReq.onerror = () => resolve(false)
        }
        getReq.onerror = () => resolve(false)
      } catch {
        resolve(false)
      }
    })
  } catch (err) {
    return false
  }
}

// Remove an item from IndexedDB (Local cache ONLY - never deletes from cloud Supabase)
export async function deleteOfflineMedia(id) {
  try {
    const db = await openDB()
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_BLOBS, 'readwrite')
        const store = tx.objectStore(STORE_BLOBS)
        const req = store.delete(id)
        req.onsuccess = () => resolve(true)
        req.onerror = () => resolve(false)
      } catch {
        resolve(false)
      }
    })
  } catch (err) {
    return false
  }
}

// Clear all local downloaded media from IndexedDB (Cloud memories remain completely safe)
export async function clearAllOfflineMedia() {
  try {
    const db = await openDB()
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_BLOBS, 'readwrite')
        const store = tx.objectStore(STORE_BLOBS)
        const req = store.clear()
        req.onsuccess = () => resolve(true)
        req.onerror = () => resolve(false)
      } catch {
        resolve(false)
      }
    })
  } catch (err) {
    return false
  }
}

// Check if a specific media item is already downloaded and saved locally in IndexedDB
export async function isMediaDownloaded(id) {
  if (!id) return false
  try {
    const db = await openDB()
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_BLOBS, 'readonly')
        const store = tx.objectStore(STORE_BLOBS)
        const req = store.get(id)
        req.onsuccess = () => {
          const rec = req.result
          resolve(Boolean(rec && (rec.blob || (rec.size_bytes && rec.size_bytes > 0))))
        }
        req.onerror = () => resolve(false)
      } catch {
        resolve(false)
      }
    })
  } catch {
    return false
  }
}

// Get the full Set of downloaded memory IDs in IndexedDB for fast O(1) status lookup
export async function getDownloadedIds() {
  try {
    const db = await openDB()
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_BLOBS, 'readonly')
        const store = tx.objectStore(STORE_BLOBS)
        const req = store.getAllKeys ? store.getAllKeys() : store.getAll()
        req.onsuccess = () => {
          const res = req.result || []
          const ids = res.map(item => (typeof item === 'object' ? item.id : item))
          resolve(new Set(ids))
        }
        req.onerror = () => resolve(new Set())
      } catch {
        resolve(new Set())
      }
    })
  } catch {
    return new Set()
  }
}

// Generate a lightweight, compressed thumbnail for instant local grid loading
export async function generateThumbnail(imageBlob, maxDim = 320) {
  if (typeof window === 'undefined' || !imageBlob || !imageBlob.type?.startsWith('image/')) {
    return null
  }
  try {
    if ('createImageBitmap' in window) {
      const bitmap = await createImageBitmap(imageBlob)
      const { width, height } = bitmap
      let targetW = width
      let targetH = height
      if (width > maxDim || height > maxDim) {
        if (width > height) {
          targetW = maxDim
          targetH = Math.round((height * maxDim) / width)
        } else {
          targetH = maxDim
          targetW = Math.round((width * maxDim) / height)
        }
      }
      const canvas = document.createElement('canvas')
      canvas.width = targetW
      canvas.height = targetH
      const ctx = canvas.getContext('2d')
      ctx.drawImage(bitmap, 0, 0, targetW, targetH)
      return new Promise((resolve) => {
        canvas.toBlob(blob => resolve(blob), 'image/jpeg', 0.82)
      })
    }
  } catch (e) {
    console.warn('[OfflineStorage] generateThumbnail fallback:', e)
  }
  return null
}

// Get device storage quota, used space, and persistence status
export async function getStorageUsage() {
  let isPersistent = false
  let quotaBytes = 0
  let usedBytes = 0

  if (typeof navigator !== 'undefined' && navigator.storage) {
    if (navigator.storage.persisted) {
      try { isPersistent = await navigator.storage.persisted() } catch {}
    }
    if (navigator.storage.estimate) {
      try {
        const est = await navigator.storage.estimate()
        quotaBytes = est.quota || 0
        usedBytes = est.usage || 0
      } catch {}
    }
  }

  let localMediaCount = 0
  let localMediaBytes = 0
  try {
    const db = await openDB()
    const tx = db.transaction(STORE_BLOBS, 'readonly')
    const store = tx.objectStore(STORE_BLOBS)
    const records = await new Promise((resolve) => {
      const req = store.getAll()
      req.onsuccess = () => resolve(req.result || [])
      req.onerror = () => resolve([])
    })
    localMediaCount = records.length
    localMediaBytes = records.reduce((sum, r) => sum + (r.size_bytes || r.blob?.size || 0), 0)
  } catch {}

  const usedMB = (localMediaBytes / (1024 * 1024)).toFixed(1)
  const quotaMB = quotaBytes ? (quotaBytes / (1024 * 1024)).toFixed(0) : 'Unlimited'
  const percentUsed = quotaBytes ? Math.min(100, Math.round((usedBytes / quotaBytes) * 100)) : 0

  return {
    isPersistent,
    quotaBytes,
    usedBytes,
    localMediaCount,
    localMediaBytes,
    usedMB,
    quotaMB,
    percentUsed
  }
}

// Request persistent browser storage so browser will never purge offline media cache
export async function requestPersistentStorage() {
  if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.persist) {
    try {
      return await navigator.storage.persist()
    } catch {
      return false
    }
  }
  return false
}

// Download media item with progress tracking, thumbnail generation, and storage in IndexedDB
export async function fetchAndSaveMedia(mediaItem, onProgress = null, abortSignal = null) {
  if (!mediaItem || !mediaItem.id) {
    throw new Error('Invalid media item')
  }

  const url = mediaItem.signedUrl || mediaItem.url || mediaItem.file_url
  if (!url) {
    throw new Error('No download URL available for this memory')
  }

  // If already a local blob URL or memory has blob attached, directly store
  if (url.startsWith('blob:') && mediaItem.blob) {
    await saveOfflineMedia(mediaItem.id, mediaItem.blob, {
      ...mediaItem,
      download_status: 'downloaded',
      downloaded_at: Date.now()
    })
    return true
  }

  const response = await fetch(url, {
    signal: abortSignal,
    mode: 'cors',
    cache: 'force-cache'
  })

  if (!response.ok) {
    throw new Error(`Failed to download media: HTTP ${response.status}`)
  }

  const contentLength = response.headers.get('content-length')
  const total = contentLength ? parseInt(contentLength, 10) : (mediaItem.size_bytes || 0)
  let loaded = 0
  let blob = null

  if (response.body && onProgress && total > 0) {
    const reader = response.body.getReader()
    const chunks = []
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(value)
      loaded += value.length
      if (onProgress && total > 0) {
        const percent = Math.min(100, Math.round((loaded / total) * 100))
        onProgress({ percent, loaded, total })
      }
    }
    const contentType = response.headers.get('content-type') || mediaItem.mime_type || (mediaItem.media_type === 'video' ? 'video/mp4' : 'image/jpeg')
    blob = new Blob(chunks, { type: contentType })
  } else {
    blob = await response.blob()
    if (onProgress) onProgress({ percent: 100, loaded: blob.size, total: blob.size })
  }

  // Generate thumbnail for images
  let thumbnailBlob = null
  if (mediaItem.media_type !== 'video' && blob.type?.startsWith('image/')) {
    try {
      thumbnailBlob = await generateThumbnail(blob, 320)
    } catch {}
  }

  // Save to IndexedDB
  await saveOfflineMedia(mediaItem.id, blob, {
    ...mediaItem,
    thumbnail_blob: thumbnailBlob,
    size_bytes: blob.size,
    download_status: 'downloaded',
    downloaded_at: Date.now()
  })

  return true
}
