// IndexedDB Offline Storage for Our Little Universe
// Persists raw photo and video blobs locally so they are 100% accessible offline & across reloads

const DB_NAME = 'our_little_universe_db'
const DB_VERSION = 1
const STORE_BLOBS = 'memories_blobs'

function openDB() {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      return reject(new Error('IndexedDB not supported'))
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION)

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

// Remove an item from IndexedDB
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
