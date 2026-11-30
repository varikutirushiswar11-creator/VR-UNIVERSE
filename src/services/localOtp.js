/**
 * localOtp.js — Unlimited free in-app OTP (no Supabase/email needed)
 *
 * Generates a 6-digit OTP client-side, stores it in localStorage with a
 * 10-minute expiry, and returns it so the app can display it on-screen.
 * Perfect for a private 2-person app — the OTP is shown right on the device.
 *
 * Zero rate limits. Zero external services. Zero cost. Unlimited.
 */

const OTP_STORE_KEY = 'our_universe_local_otp'
const OTP_TTL_MS = 10 * 60 * 1000 // 10 minutes

/**
 * Generates a cryptographically random 6-digit OTP for the given email.
 * Stores {email, otp, expiresAt} in localStorage and returns the code.
 */
export function generateLocalOtp(email) {
  const cleanEmail = String(email || '').trim().toLowerCase()
  if (!cleanEmail) throw new Error('Email is required to generate a code.')

  // Use crypto.getRandomValues for strong randomness
  const array = new Uint32Array(1)
  crypto.getRandomValues(array)
  const code = String(array[0] % 1000000).padStart(6, '0')

  const record = {
    email: cleanEmail,
    otp: code,
    expiresAt: Date.now() + OTP_TTL_MS
  }

  try {
    localStorage.setItem(OTP_STORE_KEY, JSON.stringify(record))
  } catch {
    // localStorage full — still return the code, it just won't persist
  }

  return code
}

/**
 * Verifies a user-entered code against the stored OTP.
 * Returns { verified: true } or throws a descriptive error.
 */
export function verifyLocalOtp(email, userCode) {
  const cleanEmail = String(email || '').trim().toLowerCase()
  const cleanCode = String(userCode || '').trim()

  let record
  try {
    const raw = localStorage.getItem(OTP_STORE_KEY)
    record = raw ? JSON.parse(raw) : null
  } catch {
    record = null
  }

  if (!record) {
    throw new Error('No verification code found. Please request a new code.')
  }

  if (record.email !== cleanEmail) {
    throw new Error('Code was sent to a different email. Please request a new code for this email.')
  }

  if (Date.now() > record.expiresAt) {
    localStorage.removeItem(OTP_STORE_KEY)
    throw new Error('Verification code expired (10 minutes). Please request a new one.')
  }

  if (record.otp !== cleanCode) {
    throw new Error('Incorrect code. Double-check and try again.')
  }

  // Success — clear the used OTP
  localStorage.removeItem(OTP_STORE_KEY)
  return { verified: true }
}

/**
 * Returns remaining seconds until the current OTP expires, or 0 if none.
 */
export function localOtpSecondsLeft(email) {
  try {
    const raw = localStorage.getItem(OTP_STORE_KEY)
    if (!raw) return 0
    const record = JSON.parse(raw)
    const cleanEmail = String(email || '').trim().toLowerCase()
    if (record.email !== cleanEmail) return 0
    const left = Math.max(0, Math.floor((record.expiresAt - Date.now()) / 1000))
    return left
  } catch {
    return 0
  }
}

/**
 * Clears any stored OTP (call on sign-out or cancel).
 */
export function clearLocalOtp() {
  try { localStorage.removeItem(OTP_STORE_KEY) } catch {}
}
