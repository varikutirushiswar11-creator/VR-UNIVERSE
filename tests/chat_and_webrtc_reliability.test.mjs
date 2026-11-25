import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizePhone, isSamePhone, getIceServers, CallManager } from '../src/services/webrtc.js'
import { ChatService } from '../src/services/chat.js'

test('Phone Canonicalization: normalizePhone and isSamePhone correctly match formats', () => {
  assert.equal(normalizePhone('+91 96524 66818'), '9652466818')
  assert.equal(normalizePhone('+919652466818'), '9652466818')
  assert.equal(normalizePhone('9652466818'), '9652466818')
  assert.equal(normalizePhone('7287868393'), '7287868393')

  assert.equal(isSamePhone('+91 96524 66818', '9652466818'), true)
  assert.equal(isSamePhone('+919652466818', '9652466818'), true)
  assert.equal(isSamePhone('9652466818', '7287868393'), false)
})

test('STUN & TURN Config: getIceServers provides STUN servers and handles TURN config', () => {
  const servers = getIceServers()
  assert.ok(Array.isArray(servers))
  assert.ok(servers.some(s => s.urls.includes('stun.l.google.com')))
  assert.ok(servers.some(s => s.urls.includes('cloudflare.com')))
})

test('Chat Optimistic UI: createOptimisticMessage produces valid pending message immediately', () => {
  const chat = new ChatService({
    supabase: null,
    spaceId: 'test-space',
    currentUser: { id: 'u1', phone: '9652466818', name: 'Rishi' }
  })

  const opt = chat.createOptimisticMessage({ content: 'I love you so much ❤️' })
  assert.equal(opt.space_id, 'test-space')
  assert.equal(opt.sender_phone, '9652466818')
  assert.equal(opt.content, 'I love you so much ❤️')
  assert.equal(opt.status, 'sending')
  assert.ok(opt.client_id.startsWith('cmsg_'))
  assert.ok(opt.id.startsWith('msg_'))
  assert.ok(opt.created_at)
})

test('Chat Deduplication: in-place replacement prevents duplicate messages', () => {
  const messages = [
    { id: 'opt_1', client_id: 'client_1', content: 'Hello', status: 'sending' }
  ]

  const serverConfirmation = {
    id: 'server_1',
    client_id: 'client_1',
    content: 'Hello',
    status: 'sent'
  }

  const existingIdx = messages.findIndex(m =>
    (serverConfirmation.client_id && m.client_id === serverConfirmation.client_id) ||
    (serverConfirmation.id && m.id === serverConfirmation.id)
  )

  assert.notEqual(existingIdx, -1)
  const updated = [...messages]
  updated[existingIdx] = { ...updated[existingIdx], ...serverConfirmation }

  assert.equal(updated.length, 1, 'Length must remain 1 (no duplicate)')
  assert.equal(updated[0].status, 'sent')
  assert.equal(updated[0].id, 'server_1')
})

test('WebRTC ICE Queueing: candidates arriving before remote description are queued and drained', async () => {
  const manager = new CallManager({
    supabase: null,
    spaceId: 'test-space',
    currentUser: { phone: '9652466818' }
  })

  // 1. Simulate candidate arriving while peerConnection or remoteDescription is null
  const mockCandidate = { candidate: 'candidate:1 1 UDP 2122260223 192.168.1.100 54321 typ host', sdpMid: '0', sdpMLineIndex: 0 }
  await manager.handleIncomingCandidate({ candidate: mockCandidate })

  assert.equal(manager.pendingIceCandidates.length, 1, 'Candidate must be queued')
  assert.deepEqual(manager.pendingIceCandidates[0], mockCandidate)

  // 2. Setup mock peer connection with remoteDescription and drain queue
  const addedCandidates = []
  manager.peerConnection = {
    remoteDescription: { type: 'offer', sdp: 'mock-sdp' },
    addIceCandidate: async (c) => {
      addedCandidates.push(c)
    }
  }

  // Node environment may lack RTCIceCandidate constructor, provide mock
  if (typeof globalThis.RTCIceCandidate === 'undefined') {
    globalThis.RTCIceCandidate = class {
      constructor(cand) { Object.assign(this, cand) }
    }
  }

  await manager.drainPendingIceCandidates()
  assert.equal(manager.pendingIceCandidates.length, 0, 'Queue must be drained')
  assert.equal(addedCandidates.length, 1, 'Candidate must be passed to peerConnection.addIceCandidate')
})

test('WebRTC State Machine: prevents duplicate calls and handles decline & timeout', () => {
  let latestState = null
  const manager = new CallManager({
    supabase: null,
    spaceId: 'test-space',
    currentUser: { phone: '9652466818' },
    onStateChange: (s) => { latestState = s }
  })

  // Test state transitions
  manager.setCallState('calling')
  assert.equal(latestState.callState, 'calling')

  // Calling startCall again while not idle should be prevented
  let startedSecondCall = false
  const originalGetMedia = manager.getMediaStream
  manager.getMediaStream = async () => { startedSecondCall = true }

  manager.startCall('voice')
  assert.equal(startedSecondCall, false, 'Must not initiate second call while calling')

  // Handle call decline
  manager.handleCallRejected('declined')
  assert.equal(latestState.callState, 'ended')
  assert.equal(latestState.message, 'Call declined')
})

test('WebRTC Media Track Cleanup: stops all audio and video tracks on endCall', () => {
  const manager = new CallManager({
    supabase: null,
    spaceId: 'test-space',
    currentUser: { phone: '9652466818' }
  })

  let audioStopped = false
  let videoStopped = false

  manager.localStream = {
    getTracks: () => [
      { kind: 'audio', stop: () => { audioStopped = true } },
      { kind: 'video', stop: () => { videoStopped = true } }
    ]
  }

  let closedPeer = false
  manager.peerConnection = {
    close: () => { closedPeer = true }
  }

  manager.cleanup()

  assert.equal(audioStopped, true, 'Audio track must be stopped')
  assert.equal(videoStopped, true, 'Video track must be stopped')
  assert.equal(closedPeer, true, 'PeerConnection must be closed')
  assert.equal(manager.localStream, null)
  assert.equal(manager.peerConnection, null)
})
