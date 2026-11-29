import test from 'node:test'
import assert from 'node:assert/strict'
import {
  generateTotpSecret,
  generateTotpToken,
  verifyTotpToken,
  buildOtpAuthUri,
  generateTotpQrDataUrl,
  saveTotpRecordToCloud,
  fetchTotpRecordFromCloud
} from '../src/services/totp.js'
import { findUserByIdentifier } from '../src/services/emailOtp.js'

test('TOTP: matches official RFC 6238 SHA-1 reference test vector at t=59s', async () => {
  // Secret "12345678901234567890" in Base32 is GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ
  const rfcSecret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'
  const code = await generateTotpToken(rfcSecret, 59 * 1000)
  assert.equal(code, '287082')
})

test('TOTP: generateTotpSecret produces 32-char valid Base32 secret & verifies drift window cleanly', async () => {
  const secret = generateTotpSecret()
  assert.match(secret, /^[A-Z2-7]{32}$/)

  const now = 1796000000000
  const currentCode = await generateTotpToken(secret, now)
  const prevStepCode = await generateTotpToken(secret, now - 30000)
  const staleCode = await generateTotpToken(secret, now - 120000)

  assert.equal(await verifyTotpToken(secret, currentCode, now), true)
  assert.equal(await verifyTotpToken(secret, prevStepCode, now), true)
  assert.equal(await verifyTotpToken(secret, staleCode, now), false)
  assert.equal(await verifyTotpToken(secret, '12345', now), false)
})

test('TOTP: buildOtpAuthUri & generateTotpQrDataUrl produce valid Authenticator QR PNG', async () => {
  const uri = buildOtpAuthUri('varikutirushiswar11@gmail.com', 'JBSWY3DPEHPK3PXP')
  assert.match(uri, /^otpauth:\/\/totp\/Our%20Little%20Universe:varikutirushiswar11%40gmail\.com\?secret=JBSWY3DPEHPK3PXP/)

  const qr = await generateTotpQrDataUrl(uri)
  assert.match(qr, /^data:image\/png;base64,/)
})

test('TOTP: cloud metadata sync skips totp: rows during findUserByIdentifier and retrieves secret cleanly', async () => {
  const mockRows = []
  const mockSupabase = {
    from() {
      return {
        async upsert(row) {
          const idx = mockRows.findIndex(r => r.id === row.id)
          if (idx >= 0) mockRows[idx] = row
          else mockRows.push(row)
          return { error: null }
        },
        async select() {
          return { data: mockRows, error: null }
        }
      }
    }
  }

  mockRows.push({ id: 'usr_real', phone: '9876501234', password: 'mypassword', invite_code: 'VR-1234AB' })
  await saveTotpRecordToCloud(mockSupabase, '9876501234', 'JBSWY3DPEHPK3PXP', 'partner@example.com')

  const matchedUser = findUserByIdentifier(mockRows, '9876501234')
  assert.equal(matchedUser?.id, 'usr_real')

  const byPhone = await fetchTotpRecordFromCloud(mockSupabase, '+91 98765 01234')
  assert.equal(byPhone?.totp_secret, 'JBSWY3DPEHPK3PXP')

  const byEmail = await fetchTotpRecordFromCloud(mockSupabase, 'partner@example.com')
  assert.equal(byEmail?.phone, '9876501234')
  assert.equal(byEmail?.totp_secret, 'JBSWY3DPEHPK3PXP')
})
