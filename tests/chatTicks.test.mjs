import assert from 'node:assert/strict'
import test from 'node:test'
import { ChatService } from '../src/services/chat.js'

test('Chat Ticks: acknowledgeDelivered broadcasts message_delivered for partner device', async () => {
  const sentBroadcasts = []
  const fakeChannel = {
    on() { return this },
    subscribe() { return this },
    send(payload) { sentBroadcasts.push(payload) }
  }
  const fakeSupabase = {
    channel() { return fakeChannel },
    removeChannel() {}
  }

  const svc = new ChatService({
    supabase: fakeSupabase,
    spaceId: 'space_test',
    currentUser: { id: 'u2', phone: '7287868393' }
  })

  await svc.acknowledgeDelivered(['msg_1', 'msg_2'])

  assert.equal(sentBroadcasts.length, 1)
  assert.equal(sentBroadcasts[0].event, 'message_delivered')
  assert.deepEqual(sentBroadcasts[0].payload.message_ids, ['msg_1', 'msg_2'])
  assert.equal(sentBroadcasts[0].payload.receiver_phone, '7287868393')
})

test('Chat Ticks: markAsRead broadcasts message_read only for partner messages not yet read', async () => {
  const sentBroadcasts = []
  const fakeChannel = {
    on() { return this },
    subscribe() { return this },
    send(payload) { sentBroadcasts.push(payload) }
  }
  const fakeSupabase = {
    channel() { return fakeChannel },
    removeChannel() {}
  }

  const svc = new ChatService({
    supabase: fakeSupabase,
    spaceId: 'space_test',
    currentUser: { id: 'u2', phone: '7287868393' }
  })

  await svc.markAsRead([
    { id: 'm1', sender_phone: '9652466818', status: 'delivered' },
    { id: 'm2', sender_phone: '9652466818', status: 'read' },
    { id: 'm3', sender_phone: '7287868393', status: 'sent' }
  ])

  assert.equal(sentBroadcasts.length, 1)
  assert.equal(sentBroadcasts[0].event, 'message_read')
  assert.deepEqual(sentBroadcasts[0].payload.message_ids, ['m1'])
  assert.equal(sentBroadcasts[0].payload.reader_phone, '7287868393')
})
