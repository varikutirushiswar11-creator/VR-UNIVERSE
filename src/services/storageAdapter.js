/**
 * Storage Abstraction Layer for Our Little Universe
 * Designed to scale from Supabase Storage toward 1 TB with Cloudflare R2 / S3 adapters.
 *
 * 1 TB Storage Cost Architecture Note:
 * - Supabase Free: 1 GB included.
 * - Cloudflare R2: 10 GB free forever, zero egress bandwidth fees, $0.015/GB/month ($15/month for 1 TB).
 * - S3/Backblaze B2: $0.006/GB/month ($6/month for 1 TB).
 */

import { supabase } from '../supabase'

export const STORAGE_BACKENDS = {
  SUPABASE: 'supabase',
  R2: 'cloudflare_r2',
  LOCAL: 'local_indexeddb'
}

class StorageService {
  constructor() {
    this.currentBackend = import.meta.env.VITE_STORAGE_BACKEND || STORAGE_BACKENDS.SUPABASE
    this.bucketName = 'memories'
  }

  /**
   * Upload a file or blob to storage with timeout safety & duplicate protection
   */
  async uploadMedia(fileOrBlob, storagePath, mimeType = 'image/jpeg', options = {}) {
    if (!supabase) {
      throw new Error('Cloud storage provider is not configured.')
    }

    const cleanPath = String(storagePath).replace(/^\/+/, '')
    const contentType = mimeType || fileOrBlob.type || 'image/jpeg'

    // Wrap with 45s timeout promise
    const uploadPromise = supabase.storage.from(this.bucketName).upload(cleanPath, fileOrBlob, {
      contentType,
      upsert: options.upsert !== false
    })

    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('Storage upload timed out after 45 seconds')), 45000)
    )

    const { data, error } = await Promise.race([uploadPromise, timeoutPromise])
    if (error && !error.message?.includes('already exists') && error.statusCode !== 409) {
      throw error
    }

    return {
      success: true,
      path: cleanPath,
      backend: this.currentBackend,
      publicUrl: this.getMediaUrl(cleanPath)
    }
  }

  /**
   * Retrieve authorized public/signed URL for media
   */
  getMediaUrl(storagePath) {
    if (!storagePath) return ''
    if (storagePath.startsWith('http://') || storagePath.startsWith('https://') || storagePath.startsWith('blob:')) {
      return storagePath
    }
    const cleanPath = String(storagePath).replace(/^\/+/, '')
    if (supabase) {
      const { data } = supabase.storage.from(this.bucketName).getPublicUrl(cleanPath)
      return data?.publicUrl || ''
    }
    return ''
  }

  /**
   * Delete media object from storage
   */
  async deleteMedia(storagePath) {
    if (!storagePath || !supabase) return false
    const cleanPath = String(storagePath).replace(/^\/+/, '')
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
      tierRecommendation: totalGB > 1 ? 'Cloudflare R2 (Zero egress fees · $15/TB/mo)' : 'Supabase Free Tier (Active)'
    }
  }
}

export const storageAdapter = new StorageService()
