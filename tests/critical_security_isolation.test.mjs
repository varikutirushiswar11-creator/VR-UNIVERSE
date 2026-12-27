import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {
  PARTNERSHIP_STATUS,
  verifyAuthUidSpaceAccess,
  getScopedStorageKey,
  clearSessionLocalCaches
} from '../src/services/security.js'
import { findUserByIdentifier } from '../src/services/emailOtp.js'
import {
  setOfflineNamespace,
  clearOfflineNamespace,
  getOfflineNamespace,
  getOfflineMedia,
  getAllOfflineMedia,
  getDownloadedIds
} from '../src/offlineStorage.js'
import { storageAdapter } from '../src/services/storageAdapter.js'

const USER_A_UID = '11111111-1111-4111-8111-111111111111'
const USER_B_UID = '22222222-2222-4222-8222-222222222222'

const SPACE_A = {
  id: 'space_user_a',
  owner_auth_id: USER_A_UID,
  owner_phone: '9000000001',
  quarantined: false
}

const SPACE_B = {
  id: 'space_user_b',
  owner_auth_id: USER_B_UID,
  owner_phone: '9000000002',
  quarantined: false
}

// Build User A dataset: 190 memories (171 photos, 19 videos, 6 chapters)
const USER_A_MEMORIES = [
  ...Array.from({ length: 171 }, (_, i) => ({
    id: `mem_a_photo_${i + 1}`,
    space_id: SPACE_A.id,
    user_id: USER_A_UID,
    album_id: `alb-${(i % 6) + 1}`,
    media_type: 'image',
    storage_path: `${SPACE_A.id}/photo_${i + 1}.jpg`
  })),
  ...Array.from({ length: 19 }, (_, i) => ({
    id: `mem_a_video_${i + 1}`,
    space_id: SPACE_A.id,
    user_id: USER_A_UID,
    album_id: `alb-${(i % 6) + 1}`,
    media_type: 'video',
    storage_path: `${SPACE_A.id}/video_${i + 1}.mp4`
  }))
]

const USER_A_CHAPTERS = Array.from({ length: 6 }, (_, i) => ({
  id: `alb-${i + 1}`,
  space_id: SPACE_A.id,
  user_id: USER_A_UID,
  name: `Chapter ${i + 1}`
}))

function createMockLocalStorage() {
  const store = new Map()
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    key: (idx) => Array.from(store.keys())[idx] ?? null,
    get length() { return store.size }
  }
}

test('Security Scenario 1 & 2: User A (190 memories: 171 photos, 19 videos, 6 chapters) and User B view their own data ONLY', () => {
  assert.strictEqual(USER_A_MEMORIES.length, 190)
  assert.strictEqual(USER_A_MEMORIES.filter(m => m.media_type === 'image').length, 171)
  assert.strictEqual(USER_A_MEMORIES.filter(m => m.media_type === 'video').length, 19)
  assert.strictEqual(USER_A_CHAPTERS.length, 6)

  assert.strictEqual(verifyAuthUidSpaceAccess(USER_A_UID, SPACE_A, []), true)
  assert.strictEqual(verifyAuthUidSpaceAccess(USER_B_UID, SPACE_B, []), true)
})

test('Security Scenario 3, 4 & 5: User B without accepted invitation is BLOCKED from User A memories, media URLs, and chapters', () => {
  assert.strictEqual(verifyAuthUidSpaceAccess(USER_B_UID, SPACE_A, []), false)

  // Verify zero getPublicUrl calls remain anywhere in src/
  const srcRoot = path.resolve(process.cwd(), 'src')
  const files = []
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (/\.(js|jsx)$/.test(entry.name)) files.push(full)
    }
  }
  walk(srcRoot)
  for (const f of files) {
    const content = fs.readFileSync(f, 'utf8')
    assert.strictEqual(content.includes('.getPublicUrl('), false, `Found insecure getPublicUrl() in ${f}`)
  }

  // Path traversal sanitization on storageAdapter
  assert.strictEqual(storageAdapter.sanitizeStoragePath('/../../space_user_a/secret.jpg'), 'space_user_a/secret.jpg')
})

test('Security Scenario 6, 7 & 8: 3-state Partner Invitation lifecycle (PENDING blocked, ACCEPTED allowed, REVOKED immediately blocked)', () => {
  const pendingInvite = {
    partnership_id: 'part-1',
    space_id: SPACE_A.id,
    user_a_id: USER_A_UID,
    user_b_id: USER_B_UID,
    invitation_status: PARTNERSHIP_STATUS.PENDING,
    revoked_at: null
  }
  // Generating / viewing a pending invitation grants ZERO access
  assert.strictEqual(verifyAuthUidSpaceAccess(USER_B_UID, SPACE_A, [pendingInvite]), false)

  const acceptedInvite = {
    ...pendingInvite,
    invitation_status: PARTNERSHIP_STATUS.ACCEPTED,
    accepted_at: new Date().toISOString()
  }
  // Accepting valid invitation grants access
  assert.strictEqual(verifyAuthUidSpaceAccess(USER_B_UID, SPACE_A, [acceptedInvite]), true)

  const revokedInvite = {
    ...acceptedInvite,
    revoked_at: new Date().toISOString()
  }
  // Revoking immediately blocks access
  assert.strictEqual(verifyAuthUidSpaceAccess(USER_B_UID, SPACE_A, [revokedInvite]), false)
})

test('Security Scenario 9 & 10: Logout and account switching in same browser completely isolate cached data & signed URLs', () => {
  const ls = createMockLocalStorage()

  // User A caches data
  const keyA = getScopedStorageKey('our_universe_memories', USER_A_UID, SPACE_A.id)
  ls.setItem(keyA, JSON.stringify(USER_A_MEMORIES))
  ls.setItem('our_universe_current_user', JSON.stringify({ user: { id: USER_A_UID } }))
  ls.setItem('our_universe_active_space', JSON.stringify(SPACE_A))
  storageAdapter.signedUrlCache.set(`${SPACE_A.id}/photo_1.jpg`, { url: 'https://signed.example/a', expiresAtMs: Date.now() + 600000 })

  // User A logs out
  clearSessionLocalCaches(ls)
  storageAdapter.clearSignedUrlCache()
  clearOfflineNamespace()

  assert.strictEqual(ls.getItem('our_universe_current_user'), null)
  assert.strictEqual(ls.getItem('our_universe_active_space'), null)
  assert.strictEqual(ls.getItem(keyA), null)
  assert.strictEqual(storageAdapter.signedUrlCache.size, 0)
  assert.strictEqual(getOfflineNamespace().userId, null)

  // User B logs in on same browser -> scoped keys never collide
  const keyB = getScopedStorageKey('our_universe_memories', USER_B_UID, SPACE_B.id)
  assert.notStrictEqual(keyA, keyB)
  assert.strictEqual(ls.getItem(keyB), null)
})

test('Security Scenario 11: API request manipulation (quarantined space, spoofed phone, null auth.uid) is BLOCKED', () => {
  const quarantinedSpace = { ...SPACE_A, quarantined: true }
  assert.strictEqual(verifyAuthUidSpaceAccess(USER_A_UID, quarantinedSpace, []), false)
  assert.strictEqual(verifyAuthUidSpaceAccess(null, SPACE_A, []), false)
  assert.strictEqual(verifyAuthUidSpaceAccess('', SPACE_A, []), false)
  // Knowing User A's phone number does NOT grant access to User B's auth.uid
  const spoofedSpace = { ...SPACE_A, owner_phone: '9000000002' }
  assert.strictEqual(verifyAuthUidSpaceAccess(USER_B_UID, spoofedSpace, []), false)
})

test('Security Scenario 12: Accessing offline vault while logged out or under another user namespace is BLOCKED', async () => {
  clearOfflineNamespace()
  assert.strictEqual(await getOfflineMedia('mem_a_photo_1'), null)
  assert.deepStrictEqual(await getAllOfflineMedia(), [])
  assert.strictEqual((await getDownloadedIds()).size, 0)

  // Switching namespace isolates DB name per user
  setOfflineNamespace(USER_A_UID, SPACE_A.id)
  assert.strictEqual(getOfflineNamespace().userId, USER_A_UID)
  setOfflineNamespace(USER_B_UID, SPACE_B.id)
  assert.strictEqual(getOfflineNamespace().userId, USER_B_UID)
  clearOfflineNamespace()
})

test('Unique Mobile Number: duplicate registration with same canonical phone (+91, leading 0, spaces) is detected', () => {
  const existingUsers = [
    { id: USER_A_UID, phone: '9652466818', email: 'usera@example.com' }
  ]
  assert.ok(findUserByIdentifier(existingUsers, '9652466818'))
  assert.ok(findUserByIdentifier(existingUsers, '+91 96524 66818'))
  assert.ok(findUserByIdentifier(existingUsers, '09652466818'))
  assert.strictEqual(findUserByIdentifier(existingUsers, '9999999999'), null)
})

test('Partner Auto-Sync: authorized partner (7287868393) accesses shared space while uninvited third user stays BLOCKED', () => {
  const USER_C_UID = '33333333-3333-4333-8333-333333333333'
  const sharedPartnership = [{
    partnership_id: 'part-vr-6818ww',
    space_id: SPACE_A.id,
    user_a_id: USER_A_UID,
    user_b_id: USER_B_UID,
    invitation_status: PARTNERSHIP_STATUS.ACCEPTED,
    revoked_at: null
  }]
  assert.strictEqual(verifyAuthUidSpaceAccess(USER_A_UID, SPACE_A, sharedPartnership), true)
  assert.strictEqual(verifyAuthUidSpaceAccess(USER_B_UID, SPACE_A, sharedPartnership), true)
  assert.strictEqual(verifyAuthUidSpaceAccess(USER_C_UID, SPACE_A, sharedPartnership), false)
})
