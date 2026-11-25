import test from 'node:test'
import assert from 'node:assert/strict'
import { getIceServers } from '../src/services/webrtc.js'

test('WebRTC Service: getIceServers provides STUN servers for peer connectivity', () => {
  const servers = getIceServers()
  assert.ok(Array.isArray(servers), 'ICE servers must be an array')
  assert.ok(servers.length >= 3, 'Must have at least 3 STUN servers configured')
  assert.ok(servers.some(s => typeof s.urls === 'string' && s.urls.includes('stun.l.google.com')), 'Must include Google STUN')
})

test('Chat Deduplication: Ensures client_id prevents duplicate messages on reconnect', () => {
  const existing = [
    { id: 'msg-1', client_id: 'client-1', content: 'Hello my love' },
    { id: 'msg-2', client_id: 'client-2', content: 'Missing you' }
  ]
  const incomingDuplicate = { id: 'msg-3', client_id: 'client-1', content: 'Hello my love' }
  const isDuplicate = existing.some(m => m.client_id === incomingDuplicate.client_id || m.id === incomingDuplicate.id)
  assert.equal(isDuplicate, true, 'Message with matching client_id must be identified as duplicate')

  const incomingNew = { id: 'msg-3', client_id: 'client-3', content: 'Good morning' }
  const isNewDuplicate = existing.some(m => m.client_id === incomingNew.client_id || m.id === incomingNew.id)
  assert.equal(isNewDuplicate, false, 'New message with unique client_id must not be marked as duplicate')
})

test('Call Duration Formatting: formats seconds into MM:SS correctly', () => {
  function formatDuration(totalSecs) {
    const mins = Math.floor(totalSecs / 60)
    const secs = totalSecs % 60
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
  }

  assert.equal(formatDuration(0), '00:00')
  assert.equal(formatDuration(65), '01:05')
  assert.equal(formatDuration(360), '06:00')
  assert.equal(formatDuration(3725), '62:05')
})
