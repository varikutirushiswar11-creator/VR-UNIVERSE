// Download Manager for Our Little Universe
// Handles concurrent downloads, progress tracking, pause/resume, album/batch downloads, and local IndexedDB management

import {
  fetchAndSaveMedia,
  deleteOfflineMedia,
  getDownloadedIds,
  clearAllOfflineMedia,
  requestPersistentStorage,
  getStorageUsage,
  setOfflineNamespace,
  clearOfflineNamespace
} from '../offlineStorage.js'

class DownloadManager {
  constructor() {
    this.downloadedIds = new Set()
    this.queue = []
    this.activeDownloads = new Map() // id -> { item, percent, loaded, total, status, controller }
    this.completedBatch = 0
    this.totalBatch = 0
    this.isPaused = false
    this.isProcessing = false
    this.concurrencyLimit = 3
    this.listeners = new Set()
    this.initialized = false
  }

  // Initialize and load already downloaded IDs from IndexedDB
  async init() {
    if (this.initialized) return this.downloadedIds
    try {
      this.downloadedIds = await getDownloadedIds()
      requestPersistentStorage().catch(() => {})
      this.initialized = true
      this.notify()
    } catch (e) {
      console.warn('[DownloadManager] Init error:', e)
    }
    return this.downloadedIds
  }

  // Reset and re-scope DownloadManager when user logs out or switches accounts
  async resetForAccountSwitch(userId = null, spaceId = null) {
    for (const entry of this.activeDownloads.values()) {
      try { entry.controller?.abort?.() } catch {}
    }
    this.activeDownloads.clear()
    this.queue = []
    this.downloadedIds = new Set()
    this.completedBatch = 0
    this.totalBatch = 0
    this.isPaused = false
    this.isProcessing = false
    this.initialized = false

    if (userId) {
      setOfflineNamespace(userId, spaceId)
      await this.init()
    } else {
      clearOfflineNamespace()
      this.notify()
    }
  }

  // Subscribe to download events and progress
  subscribe(listener) {
    this.listeners.add(listener)
    listener(this.getState())
    return () => this.listeners.delete(listener)
  }

  notify() {
    const state = this.getState()
    for (const listener of this.listeners) {
      try {
        listener(state)
      } catch (err) {
        console.error('[DownloadManager] Listener error:', err)
      }
    }
  }

  getState() {
    const activeList = Array.from(this.activeDownloads.values())
    const isDownloading = activeList.some(d => d.status === 'downloading')
    
    // Calculate aggregate progress percent
    let overallProgress = 0
    if (this.totalBatch > 0) {
      const activeProgressSum = activeList.reduce((sum, d) => sum + (d.percent || 0), 0)
      overallProgress = Math.min(100, Math.round(((this.completedBatch * 100) + activeProgressSum) / (this.totalBatch * 100) * 100))
    }

    return {
      downloadedIds: this.downloadedIds,
      downloadedCount: this.downloadedIds.size,
      activeDownloads: this.activeDownloads,
      activeCount: activeList.filter(d => d.status === 'downloading').length,
      queueLength: this.queue.length,
      isDownloading,
      isPaused: this.isPaused,
      completedBatch: this.completedBatch,
      totalBatch: this.totalBatch,
      overallProgress
    }
  }

  isDownloaded(id) {
    return this.downloadedIds.has(id)
  }

  // Download a single memory item
  async downloadItem(item) {
    if (!item || !item.id) return false
    await this.init()

    if (this.downloadedIds.has(item.id)) {
      return true // already downloaded
    }

    // If already downloading, don't duplicate
    if (this.activeDownloads.has(item.id)) {
      return true
    }

    if (this.totalBatch === 0) {
      this.totalBatch = 1
      this.completedBatch = 0
    }

    this.queue.push(item)
    this.processQueue()
    return true
  }

  // Download an album or arbitrary batch of memories
  async downloadBatch(items = [], label = '') {
    if (!Array.isArray(items) || items.length === 0) return 0
    await this.init()

    const toDownload = items.filter(m => m && m.id && !this.downloadedIds.has(m.id) && !this.activeDownloads.has(m.id))
    if (toDownload.length === 0) {
      return 0
    }

    this.totalBatch += toDownload.length
    this.queue.push(...toDownload)
    this.processQueue()
    return toDownload.length
  }

  // Process items in queue up to concurrency limit
  async processQueue() {
    if (this.isPaused || this.isProcessing) return
    this.isProcessing = true

    try {
      while (!this.isPaused && this.queue.length > 0) {
        const runningCount = Array.from(this.activeDownloads.values()).filter(d => d.status === 'downloading').length
        if (runningCount >= this.concurrencyLimit) {
          break
        }

        const nextItem = this.queue.shift()
        if (!nextItem) break

        if (this.downloadedIds.has(nextItem.id)) {
          this.completedBatch++
          continue
        }

        this.startItemDownload(nextItem)
      }
    } finally {
      this.isProcessing = false
      this.notify()
    }
  }

  // Execute download for a single item
  async startItemDownload(item) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
    const downloadEntry = {
      id: item.id,
      item,
      status: 'downloading',
      percent: 0,
      loaded: 0,
      total: item.size_bytes || 0,
      controller,
      error: null
    }

    this.activeDownloads.set(item.id, downloadEntry)
    this.notify()

    try {
      await fetchAndSaveMedia(
        item,
        (progress) => {
          downloadEntry.percent = progress.percent
          downloadEntry.loaded = progress.loaded
          downloadEntry.total = progress.total
          this.notify()
        },
        controller ? controller.signal : null
      )

      // Completed successfully
      this.downloadedIds.add(item.id)
      downloadEntry.status = 'completed'
      downloadEntry.percent = 100
      this.completedBatch++
    } catch (err) {
      if (err.name === 'AbortError') {
        downloadEntry.status = 'paused'
      } else {
        console.warn(`[DownloadManager] Download failed for ${item.id}:`, err)
        downloadEntry.status = 'failed'
        downloadEntry.error = err.message || 'Download failed'
      }
    } finally {
      // Clean up from active tracking after brief delay
      setTimeout(() => {
        this.activeDownloads.delete(item.id)
        if (this.activeDownloads.size === 0 && this.queue.length === 0) {
          this.totalBatch = 0
          this.completedBatch = 0
        }
        this.notify()
      }, 1000)

      this.processQueue()
    }
  }

  // Cancel a specific download
  cancelDownload(id) {
    const entry = this.activeDownloads.get(id)
    if (entry && entry.controller) {
      entry.controller.abort()
      this.activeDownloads.delete(id)
    }
    this.queue = this.queue.filter(m => m.id !== id)
    this.notify()
  }

  // Pause all active and queued downloads
  pauseAll() {
    this.isPaused = true
    for (const [id, entry] of this.activeDownloads) {
      if (entry.status === 'downloading' && entry.controller) {
        entry.controller.abort()
        entry.status = 'paused'
        // Put back at head of queue
        this.queue.unshift(entry.item)
      }
    }
    this.activeDownloads.clear()
    this.notify()
  }

  // Resume paused downloads
  resumeAll() {
    this.isPaused = false
    this.processQueue()
  }

  // Remove a locally downloaded item from IndexedDB (Does NOT delete cloud media)
  async removeOffline(id) {
    if (!id) return false
    await deleteOfflineMedia(id)
    this.downloadedIds.delete(id)
    this.notify()
    return true
  }

  // Remove all memories in an album from IndexedDB
  async removeAlbumOffline(albumId, allMemories = []) {
    if (!albumId) return 0
    const albumMemories = allMemories.filter(m => m.album_id === albumId)
    let removed = 0
    for (const m of albumMemories) {
      if (this.downloadedIds.has(m.id)) {
        await deleteOfflineMedia(m.id)
        this.downloadedIds.delete(m.id)
        removed++
      }
    }
    this.notify()
    return removed
  }

  // Clear all local downloaded media from IndexedDB
  async clearAll() {
    this.pauseAll()
    this.queue = []
    this.activeDownloads.clear()
    await clearAllOfflineMedia()
    this.downloadedIds.clear()
    this.totalBatch = 0
    this.completedBatch = 0
    this.notify()
    return true
  }
}

export const downloadManager = new DownloadManager()
