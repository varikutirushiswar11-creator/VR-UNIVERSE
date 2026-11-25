import { test } from 'node:test'
import assert from 'node:assert'
import { sanitizeInput, validateMediaFile, normalizeInviteCode, verifySpaceAccess } from '../src/services/security.js'
import { calculateDaysTogether, getAnniversaryCountdown, getOnThisDayMemories, formatDatePretty } from '../src/services/coupleFeatures.js'

test('Security Service: sanitizeInput prevents XSS and strips tags', () => {
  const dirty = '<script>alert("hacked")</script>Hello Love!<b>'
  const clean = sanitizeInput(dirty)
  assert.strictEqual(clean.includes('<'), false)
  assert.strictEqual(clean.includes('>'), false)
  assert.strictEqual(clean, 'scriptalert("hacked")/scriptHello Love!b')
})

test('Security Service: validateMediaFile checks size and mime types', () => {
  const validImage = { name: 'photo.jpg', size: 1024 * 1024, type: 'image/jpeg' }
  assert.strictEqual(validateMediaFile(validImage).valid, true)

  const hugeFile = { name: 'huge.mp4', size: 300 * 1024 * 1024, type: 'video/mp4' }
  const resHuge = validateMediaFile(hugeFile)
  assert.strictEqual(resHuge.valid, false)
  assert.match(resHuge.error, /too large/i)

  const textFile = { name: 'doc.pdf', size: 500, type: 'application/pdf' }
  assert.strictEqual(validateMediaFile(textFile).valid, false)
})

test('Security Service: verifySpaceAccess enforces couple ownership & members', () => {
  const space = { owner_phone: '9652466818', members: [{ phone: '7287868393' }] }
  assert.strictEqual(verifySpaceAccess('9652466818', space), true)
  assert.strictEqual(verifySpaceAccess('+91 96524 66818', space), true)
  assert.strictEqual(verifySpaceAccess('7287868393', space), true)
  assert.strictEqual(verifySpaceAccess('9999999999', space), false)
})

test('Couple Features: calculateDaysTogether calculates correct days', () => {
  const past = new Date()
  past.setDate(past.getDate() - 100)
  const pastStr = past.toISOString().split('T')[0]
  const days = calculateDaysTogether(pastStr)
  assert.strictEqual(days, 100)
})

test('Couple Features: getOnThisDayMemories finds past memories on same day', () => {
  const today = new Date()
  const pastYear = today.getFullYear() - 2
  const month = String(today.getMonth() + 1).padStart(2, '0')
  const day = String(today.getDate()).padStart(2, '0')
  const onThisDayStr = `${pastYear}-${month}-${day}`

  const memories = [
    { id: '1', captured_at: onThisDayStr },
    { id: '2', captured_at: '2020-01-01' }
  ]

  const matches = getOnThisDayMemories(memories)
  assert.strictEqual(matches.length, 1)
  assert.strictEqual(matches[0].id, '1')
})

test('Couple Features: formatDatePretty formats correctly', () => {
  assert.strictEqual(formatDatePretty('2025-10-24'), '24 Oct 2025')
})
