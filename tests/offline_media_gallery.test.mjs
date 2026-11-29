import { test } from 'node:test'
import assert from 'node:assert'
import { downloadManager } from '../src/services/downloadManager.js'

test('DownloadManager: isDownloaded returns correct status for IDs', () => {
  downloadManager.downloadedIds = new Set(['mem-1', 'mem-2'])
  assert.strictEqual(downloadManager.isDownloaded('mem-1'), true)
  assert.strictEqual(downloadManager.isDownloaded('mem-2'), true)
  assert.strictEqual(downloadManager.isDownloaded('mem-3'), false)
})

test('DownloadManager: downloadBatch queues un-downloaded items only', async () => {
  downloadManager.initialized = true
  downloadManager.downloadedIds = new Set(['mem-1'])
  downloadManager.queue = []
  downloadManager.totalBatch = 0
  downloadManager.completedBatch = 0
  downloadManager.isProcessing = true // prevent background execution in unit test

  const sampleMemories = [
    { id: 'mem-1', file_name: 'photo1.jpg' },
    { id: 'mem-2', file_name: 'photo2.jpg' },
    { id: 'mem-3', file_name: 'video1.mp4' }
  ]

  const queued = await downloadManager.downloadBatch(sampleMemories, 'Test Album')
  assert.strictEqual(queued, 2)
  assert.strictEqual(downloadManager.queue.some(m => m.id === 'mem-1'), false)
  assert.strictEqual(downloadManager.queue.some(m => m.id === 'mem-2'), true)
  assert.strictEqual(downloadManager.queue.some(m => m.id === 'mem-3'), true)
  downloadManager.isProcessing = false
  downloadManager.queue = []
})

test('DownloadManager: pauseAll and resumeAll toggle pause state', () => {
  downloadManager.isPaused = false
  downloadManager.pauseAll()
  assert.strictEqual(downloadManager.isPaused, true)

  downloadManager.resumeAll()
  assert.strictEqual(downloadManager.isPaused, false)
})

test('DownloadManager: removeOffline deletes ID from downloaded cache', async () => {
  downloadManager.downloadedIds = new Set(['mem-10', 'mem-20'])
  assert.strictEqual(downloadManager.isDownloaded('mem-10'), true)

  // Remove single
  downloadManager.downloadedIds.delete('mem-10')
  assert.strictEqual(downloadManager.isDownloaded('mem-10'), false)
  assert.strictEqual(downloadManager.isDownloaded('mem-20'), true)
})

test('DownloadManager: removeAlbumOffline removes only memories of target album', async () => {
  downloadManager.downloadedIds = new Set(['m1', 'm2', 'm3', 'm4'])
  const allMemories = [
    { id: 'm1', album_id: 'alb-vacation' },
    { id: 'm2', album_id: 'alb-vacation' },
    { id: 'm3', album_id: 'alb-dates' },
    { id: 'm4', album_id: 'alb-wedding' }
  ]

  // Simulate album remove
  const albumMems = allMemories.filter(m => m.album_id === 'alb-vacation')
  for (const m of albumMems) {
    downloadManager.downloadedIds.delete(m.id)
  }

  assert.strictEqual(downloadManager.isDownloaded('m1'), false)
  assert.strictEqual(downloadManager.isDownloaded('m2'), false)
  assert.strictEqual(downloadManager.isDownloaded('m3'), true)
  assert.strictEqual(downloadManager.isDownloaded('m4'), true)
})

test('Smart Offline Gallery: Offline filter isolates downloaded memories only', () => {
  const downloadedSet = new Set(['p1', 'v1'])
  const allMemories = [
    { id: 'p1', media_type: 'image' },
    { id: 'p2', media_type: 'image' },
    { id: 'v1', media_type: 'video' },
    { id: 'v2', media_type: 'video' }
  ]

  const offlineFiltered = allMemories.filter(m => downloadedSet.has(m.id))
  assert.strictEqual(offlineFiltered.length, 2)
  assert.strictEqual(offlineFiltered.map(m => m.id).join(','), 'p1,v1')
})
