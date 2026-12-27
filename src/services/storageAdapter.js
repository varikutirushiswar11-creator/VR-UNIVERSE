/**
 * Secure Storage Abstraction Layer for Our Little Universe
 * Enforces private Supabase Storage bucket access using short-lived signed URLs
 * and authenticated session verification. Never exposes public unauthenticated URLs.
 */

import { supabase } from '../supabase.js'

export const STORAGE_BACKENDS = {
  SUPABASE: 'supabase',
  R2: 'cloudflare_r2',
  LOCAL: 'local_indexeddb'
}

const DEFAULT_SIGNED_URL_TTL_SECONDS = 3600 // 1 hour

class StorageService {
  constructor() {
    this.currentBackend = import.meta?.env?.VITE_STORAGE_BACKEND || STORAGE_BACKENDS.SUPABASE
    this.bucketName = 'memories'
    // In-memory cache: storagePath -> { url, expiresAtMs }
    this.signedUrlCache = new Map()
  }

  /**
   * Clear all cached signed URLs (must be called on logout / account switch)
   */
  clearSignedUrlCache() {
    this.signedUrlCache.clear()
  }

  /**
   * Normalize storage path and block path-traversal attempts
   */
  sanitizeStoragePath(storagePath) {
    if (!storagePath) return ''
    return String(storagePath).replace(/\.\.+/g, '').replace(/\/{2,}/g, '/').replace(/^\/+/, '')
  }

  /**
   * Upload a file or blob to private storage with authenticated session check
   */
  async uploadMedia(fileOrBlob, storagePath, mimeType = 'image/jpeg', options = {}) {
    if (!supabase) {
      throw new Error('Cloud storage provider is not configured.')
    }

    const { data: sessionData } = await supabase.auth.getSession()
    if (!sessionData?.session?.user?.id) {
      throw new Error('Authentication required before uploading media.')
    }

    const cleanPath = this.sanitizeStoragePath(storagePath)
    if (!cleanPath || !cleanPath.includes('/')) {
      throw new Error('Invalid storage path: must be scoped inside an authorized space folder.')
    }
    const contentType = mimeType || fileOrBlob.type || 'image/jpeg'

    const uploadPromise = supabase.storage.from(this.bucketName).upload(cleanPath, fileOrBlob, {
      contentType,
      upsert: options.upsert !== false
    })

    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('Storage upload timed out after 45 seconds')), 45000)
    )

    const { error } = await Promise.race([uploadPromise, timeoutPromise])
    if (error && !error.message?.includes('already exists') && error.statusCode !== 409) {
      throw error
    }

    const signedUrl = await this.getSignedMediaUrl(cleanPath)

    return {
      success: true,
      path: cleanPath,
      backend: this.currentBackend,
      signedUrl
    }
  }

  /**
   * Retrieve a short-lived signed URL for private storage media.
   * Returns '' if unauthenticated or unauthorized.
   */
  async getSignedMediaUrl(storagePath, expiresInSeconds = DEFAULT_SIGNED_URL_TTL_SECONDS) {
    if (!storagePath) return ''
    if (storagePath.startsWith('blob:') || storagePath.startsWith('data:')) {
      return storagePath
    }
    const cleanPath = this.sanitizeStoragePath(storagePath)
    if (!cleanPath || !supabase) return ''

    const cached = this.signedUrlCache.get(cleanPath)
    const now = Date.now()
    if (cached && cached.expiresAtMs - 60000 > now) {
      return cached.url
    }

    try {
      const { data, error } = await supabase.storage
        .from(this.bucketName)
        .createSignedUrl(cleanPath, expiresInSeconds)

      if (error || !data?.signedUrl) {
        return ''
      }

      this.signedUrlCache.set(cleanPath, {
        url: data.signedUrl,
        expiresAtMs: now + expiresInSeconds * 1000
      })
      return data.signedUrl
    } catch {
      return ''
    }
  }

  /**
   * Batch-sign multiple storage paths in one API call for fast gallery loading
   */
  async getSignedMediaUrlsBatch(storagePaths = [], expiresInSeconds = DEFAULT_SIGNED_URL_TTL_SECONDS) {
    const result = new Map()
    if (!supabase || !Array.isArray(storagePaths) || storagePaths.length === 0) {
      return result
    }

    const now = Date.now()
    const missing = []
    for (const rawPath of storagePaths) {
      const cleanPath = this.sanitizeStoragePath(rawPath)
      if (!cleanPath) continue
      const cached = this.signedUrlCache.get(cleanPath)
      if (cached && cached.expiresAtMs - 60000 > now) {
        result.set(rawPath, cached.url)
      } else if (!cleanPath.startsWith('http://') && !cleanPath.startsWith('https://') && !cleanPath.startsWith('blob:')) {
        missing.push(cleanPath)
      }
    }

    if (missing.length === 0) return result

    // Supabase createSignedUrls accepts chunks of paths
    const CHUNK_SIZE = 100
    for (let i = 0; i < missing.length; i += CHUNK_SIZE) {
      const chunk = missing.slice(i, i + CHUNK_SIZE)
      try {
        const { data, error } = await supabase.storage
          .from(this.bucketName)
          .createSignedUrls(chunk, expiresInSeconds)
        if (!error && Array.isArray(data)) {
          for (const entry of data) {
            if (entry?.path && entry?.signedUrl) {
              this.signedUrlCache.set(entry.path, {
                url: entry.signedUrl,
                expiresAtMs: now + expiresInSeconds * 1000
              })
              result.set(entry.path, entry.signedUrl)
            }
          }
        }
      } catch {}
    }

    return result
  }

  /**
   * Delete media object from private storage (enforced by storage.objects owner-only RLS)
   */
  async deleteMedia(storagePath) {
    if (!storagePath || !supabase) return false
    const cleanPath = this.sanitizeStoragePath(storagePath)
    this.signedUrlCache.delete(cleanPath)
    try {
      const { error } = await supabase.storage.from(this.bucketName).remove([cleanPath])
      return !error
    } catch {
      return false
    }
  }

  /**
   * Capacity and quota information
   */
  getStorageQuotaInfo(mediaList = []) {
    const totalBytes = mediaList.reduce((acc, m) => acc + (Number(m.size_bytes) || 0), 0)
    const totalMB = Math.round(totalBytes / (1024 * 1024))
    const totalGB = (totalBytes / (1024 * 1024 * 1024)).toFixed(2)
    const target1TBCapacityGB = 1000
    const percentUsedNum = Math.min(100, (totalBytes / (target1TBCapacityGB * 1024 * 1024 * 1024)) * 100)
    const percentUsed = percentUsedNum < 0.01 && totalBytes > 0 ? '0.01' : percentUsedNum.toFixed(2)
    const remainingGB = Math.max(0, target1TBCapacityGB - parseFloat(totalGB)).toFixed(1)

    return {
      usedBytes: totalBytes,
      usedMB: totalMB,
      usedGB: parseFloat(totalGB),
      targetCapacityGB: target1TBCapacityGB,
      percentUsed: percentUsed,
      remainingGB: remainingGB,
      percentOf1TB: percentUsed,
      backend: this.currentBackend,
      tierRecommendation: totalGB > 1 ? 'Cloudflare R2 (Zero egress fees · $15/TB/mo)' : 'Supabase Private Storage (Active)'
    }
  }
}

export const storageAdapter = new StorageService()
