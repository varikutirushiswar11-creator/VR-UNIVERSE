import { initializeApp, getApps, getApp } from 'firebase/app'
import { getAuth, RecaptchaVerifier, signInWithPhoneNumber } from 'firebase/auth'

const env = (typeof import.meta !== 'undefined' && import.meta.env) ? import.meta.env : {}

export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY || '',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || '',
  projectId: env.VITE_FIREBASE_PROJECT_ID || '',
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || '',
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: env.VITE_FIREBASE_APP_ID || '',
  measurementId: env.VITE_FIREBASE_MEASUREMENT_ID || ''
}

/**
 * Checks whether all required Firebase client configuration values are populated.
 */
export function isFirebaseConfigComplete(config = firebaseConfig) {
  if (!config) return false
  const required = ['apiKey', 'authDomain', 'projectId', 'appId']
  return required.every((field) => {
    const val = String(config[field] || '').trim()
    return Boolean(val && !val.startsWith('YOUR_'))
  })
}

export const firebaseConfigured = isFirebaseConfigComplete(firebaseConfig)

let firebaseApp = null
let firebaseAuth = null

if (firebaseConfigured) {
  firebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig)
  firebaseAuth = getAuth(firebaseApp)
  firebaseAuth.useDeviceLanguage()
}

export { firebaseApp, firebaseAuth }

/**
 * Maps Firebase Auth error codes to concise user-facing messages.
 */
export function friendlyFirebaseOtpError(err) {
  const code = err?.code || ''
  switch (code) {
    case 'auth/invalid-phone-number':
      return 'Please enter a valid mobile number with country code (e.g. 9652466818 or +919652466818).'
    case 'auth/missing-phone-number':
      return 'Please enter your mobile number.'
    case 'auth/invalid-verification-code':
      return 'Invalid 6-digit verification code. Please check the SMS and try again.'
    case 'auth/code-expired':
      return 'That verification code expired. Tap Resend Code to get a fresh SMS.'
    case 'auth/too-many-requests':
      return 'Too many OTP attempts. Please wait a few minutes and try again.'
    case 'auth/quota-exceeded':
      return 'Daily SMS quota reached for this project. Please try again tomorrow.'
    case 'auth/billing-not-enabled':
      return 'Firebase Phone Auth requires the Blaze billing plan to send SMS messages.'
    case 'auth/operation-not-allowed':
      return 'Phone sign-in is not enabled yet in Firebase Authentication -> Sign-in method.'
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized in Firebase Auth settings. Add it under Authorized domains.'
    case 'auth/captcha-check-failed':
      return 'Security verification (reCAPTCHA) failed. Please refresh and try again.'
    case 'auth/app-not-authorized':
      return 'Firebase app is not authorized for this domain or API key.'
    default:
      return err?.message || 'Unable to verify phone number. Please try again.'
  }
}

/**
 * Clears any existing reCAPTCHA widget so subsequent OTP attempts render cleanly.
 */
export function resetRecaptchaVerifier(containerId = 'recaptcha-container') {
  if (typeof window === 'undefined') return
  if (window.recaptchaVerifier) {
    try {
      window.recaptchaVerifier.clear()
    } catch {}
    window.recaptchaVerifier = null
  }
  const el = typeof document !== 'undefined' ? document.getElementById(containerId) : null
  if (el) {
    el.innerHTML = ''
  }
}

/**
 * Sends a Firebase SMS verification code to an E.164 phone number using invisible reCAPTCHA.
 */
export async function sendFirebasePhoneOtp(phoneE164, containerId = 'recaptcha-container') {
  if (!firebaseConfigured || !firebaseAuth) {
    throw new Error('Firebase Phone Auth is not configured yet.')
  }
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    throw new Error('Firebase Phone Auth requires a browser environment.')
  }

  const container = document.getElementById(containerId)
  if (!container) {
    throw new Error(`Missing reCAPTCHA container #${containerId}`)
  }

  resetRecaptchaVerifier(containerId)

  const verifier = new RecaptchaVerifier(firebaseAuth, containerId, {
    size: 'invisible',
    callback: () => {},
    'expired-callback': () => {
      resetRecaptchaVerifier(containerId)
    }
  })

  window.recaptchaVerifier = verifier

  try {
    return await signInWithPhoneNumber(firebaseAuth, phoneE164, verifier)
  } catch (err) {
    resetRecaptchaVerifier(containerId)
    throw err
  }
}

/**
 * Verifies the user-entered 6-digit SMS code against a Firebase confirmation result.
 */
export async function verifyFirebasePhoneOtp(confirmationResult, code) {
  if (!confirmationResult || typeof confirmationResult.confirm !== 'function') {
    const err = new Error('Verification session expired. Please request a new OTP code.')
    err.code = 'auth/code-expired'
    throw err
  }
  return confirmationResult.confirm(String(code || '').trim())
}
