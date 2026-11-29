import QRCode from 'qrcode'
import { resolveAccountKey } from './emailOtp.js'

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

/**
 * Generates a cryptographically random Base32 TOTP secret (20 bytes / 32 chars).
 */
export function generateTotpSecret(byteLength = 20) {
  const bytes = new Uint8Array(byteLength)
  globalThis.crypto.getRandomValues(bytes)
  let bits = 0
  let value = 0
  let output = ''
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i]
    bits += 8
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31]
  }
  return output
}

/**
 * Decodes a Base32 secret string into raw bytes (ignores spaces, dashes, and padding).
 */
export function base32Decode(base32Str) {
  const clean = String(base32Str || '')
    .toUpperCase()
    .replace(/[^A-Z2-7]/g, '')
  let bits = 0
  let value = 0
  const bytes = []
  for (let i = 0; i < clean.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(clean[i])
    if (idx === -1) continue
    value = (value << 5) | idx
    bits += 5
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff)
      bits -= 8
    }
  }
  return new Uint8Array(bytes)
}

/**
 * Generates an RFC 6238 6-digit TOTP code for the given Base32 secret and timestamp.
 */
export async function generateTotpToken(secretBase32, timestampMs = Date.now(), stepSeconds = 30, digits = 6) {
  const keyBytes = base32Decode(secretBase32)
  if (keyBytes.length === 0) {
    throw new Error('Invalid Authenticator secret key.')
  }

  const counter = Math.floor(timestampMs / 1000 / stepSeconds)
  const counterBytes = new Uint8Array(8)
  let tmp = counter
  for (let i = 7; i >= 0; i--) {
    counterBytes[i] = tmp & 0xff
    tmp = Math.floor(tmp / 256)
  }

  const cryptoKey = await globalThis.crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign']
  )

  const signature = new Uint8Array(await globalThis.crypto.subtle.sign('HMAC', cryptoKey, counterBytes))
  const offset = signature[signature.length - 1] & 0x0f
  const binary =
    ((signature[offset] & 0x7f) << 24) |
    ((signature[offset + 1] & 0xff) << 16) |
    ((signature[offset + 2] & 0xff) << 8) |
    (signature[offset + 3] & 0xff)

  const otp = binary % Math.pow(10, digits)
  return String(otp).padStart(digits, '0')
}

/**
 * Verifies a 6-digit Authenticator OTP against a Base32 secret with +/-1 step drift tolerance.
 */
export async function verifyTotpToken(secretBase32, token, timestampMs = Date.now(), windowSteps = 1) {
  const cleanToken = String(token || '').trim()
  if (!/^\d{6}$/.test(cleanToken) || !secretBase32) {
    return false
  }

  const stepMs = 30 * 1000
  for (let offset = -windowSteps; offset <= windowSteps; offset++) {
    const candidate = await generateTotpToken(secretBase32, timestampMs + offset * stepMs)
    if (candidate === cleanToken) {
      return true
    }
  }
  return false
}

/**
 * Formats an otpauth:// URI recognized by Google Authenticator, Microsoft Authenticator, and Authy.
 */
export function buildOtpAuthUri(accountLabel, secretBase32, issuer = 'Our Little Universe') {
  const safeIssuer = String(issuer || 'Our Little Universe').trim()
  const safeLabel = String(accountLabel || 'user').trim()
  const cleanSecret = String(secretBase32 || '').replace(/\s+/g, '').toUpperCase()
  return `otpauth://totp/${encodeURIComponent(safeIssuer)}:${encodeURIComponent(safeLabel)}?secret=${cleanSecret}&issuer=${encodeURIComponent(safeIssuer)}&algorithm=SHA1&digits=6&period=30`
}

/**
 * Generates a crisp data-URL QR image for scanning into an Authenticator app.
 */
export async function generateTotpQrDataUrl(otpAuthUri) {
  return QRCode.toDataURL(otpAuthUri, {
    width: 220,
    margin: 2,
    color: {
      dark: '#160828',
      light: '#ffffff'
    }
  })
}

/**
 * Saves a user's Authenticator TOTP secret cleanly to Supabase public.users without altering DB schema.
 */
export async function saveTotpRecordToCloud(supabaseClient, phoneOrKey, totpSecret, email = '') {
  if (!supabaseClient || !phoneOrKey || !totpSecret) return
  const canon = resolveAccountKey(phoneOrKey)
  if (!canon) return
  try {
    await supabaseClient.from('users').upsert({
      id: `totp_${canon}`,
      phone: `totp:${canon}`,
      password: totpSecret,
      invite_code: String(email || '').trim().toLowerCase()
    })
  } catch {}
}

/**
 * Retrieves a user's synced Authenticator TOTP secret from Supabase Cloud by phone or email.
 */
export async function fetchTotpRecordFromCloud(supabaseClient, identifier) {
  if (!supabaseClient || !identifier) return null
  const clean = String(identifier).trim()
  const lower = clean.toLowerCase()
  const canon = resolveAccountKey(clean)

  try {
    const { data: rows } = await supabaseClient.from('users').select('id, phone, password, invite_code')
    if (!Array.isArray(rows)) return null

    const found = rows.find((r) => {
      if (!r || typeof r.phone !== 'string' || !r.phone.startsWith('totp:')) return false
      const rowKey = r.phone.slice(5)
      const rowEmail = String(r.invite_code || '').trim().toLowerCase()
      return rowKey === canon || (lower.includes('@') && rowEmail === lower)
    })

    if (!found) return null
    return {
      phone: found.phone.slice(5),
      totp_secret: found.password,
      email: found.invite_code || ''
    }
  } catch {
    return null
  }
}
