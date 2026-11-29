import test from 'node:test'
import assert from 'node:assert/strict'

function formatE164Phone(input, defaultCountryCode = '+91') {
  if (!input) return ''
  const trimmed = String(input).trim()
  if (trimmed.startsWith('+')) {
    return '+' + trimmed.replace(/\D/g, '')
  }
  let digits = trimmed.replace(/\D/g, '')
  if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1)
  }
  if (digits.length === 10) {
    return defaultCountryCode + digits
  }
  if (digits.length === 12 && digits.startsWith('91')) {
    return '+' + digits
  }
  return '+' + digits
}

function getCanonicalPhone(phone) {
  const digits = String(phone).replace(/\D/g, '')
  if (digits.length >= 10) {
    return digits.slice(-10)
  }
  return digits
}

function resolveUserSpaceId(phone) {
  const canon = getCanonicalPhone(phone)
  if (canon === '9652466818' || canon === '7287868393') {
    return 'space_usr_1792911976424'
  }
  return 'space_' + canon
}

test('Supabase OTP: formatE164Phone formats Indian and global numbers', () => {
  assert.equal(formatE164Phone('9652466818'), '+919652466818')
  assert.equal(formatE164Phone('+91 96524 66818'), '+919652466818')
  assert.equal(formatE164Phone('09652466818'), '+919652466818')
  assert.equal(formatE164Phone('7287868393'), '+917287868393')
  assert.equal(formatE164Phone('+1 415 555 2671'), '+14155552671')
})

test('Supabase OTP: Space mapping preserves couple universe for Rishi & Varsha', () => {
  assert.equal(resolveUserSpaceId('+919652466818'), 'space_usr_1792911976424')
  assert.equal(resolveUserSpaceId('9652466818'), 'space_usr_1792911976424')
  assert.equal(resolveUserSpaceId('+917287868393'), 'space_usr_1792911976424')
  assert.equal(resolveUserSpaceId('7287868393'), 'space_usr_1792911976424')
})

test('Supabase OTP: Other users receive separate isolated spaces', () => {
  assert.equal(resolveUserSpaceId('9876543210'), 'space_9876543210')
  assert.equal(resolveUserSpaceId('+919876543210'), 'space_9876543210')
  assert.notEqual(resolveUserSpaceId('9876543210'), 'space_usr_1792911976424')
})
