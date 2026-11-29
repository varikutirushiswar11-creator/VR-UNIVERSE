import test from 'node:test'
import assert from 'node:assert/strict'
import {
  isFirebaseConfigComplete,
  friendlyFirebaseOtpError,
  verifyFirebasePhoneOtp
} from '../src/firebase.js'

test('Firebase OTP: isFirebaseConfigComplete validates required fields and rejects placeholders', () => {
  assert.equal(isFirebaseConfigComplete({}), false)
  assert.equal(
    isFirebaseConfigComplete({
      apiKey: 'YOUR_FIREBASE_API_KEY',
      authDomain: 'my-app.firebaseapp.com',
      projectId: 'my-app',
      appId: '1:123:web:abc'
    }),
    false
  )
  assert.equal(
    isFirebaseConfigComplete({
      apiKey: 'AIzaSyTestRealKeyValue12345',
      authDomain: 'vr-universe.firebaseapp.com',
      projectId: 'vr-universe',
      appId: '1:987654321:web:abcdef123456'
    }),
    true
  )
})

test('Firebase OTP: friendlyFirebaseOtpError maps known Firebase Auth error codes cleanly', () => {
  assert.match(friendlyFirebaseOtpError({ code: 'auth/invalid-phone-number' }), /valid mobile number/i)
  assert.match(friendlyFirebaseOtpError({ code: 'auth/invalid-verification-code' }), /Invalid 6-digit verification code/i)
  assert.match(friendlyFirebaseOtpError({ code: 'auth/code-expired' }), /expired/i)
  assert.match(friendlyFirebaseOtpError({ code: 'auth/billing-not-enabled' }), /Blaze/i)
  assert.match(friendlyFirebaseOtpError({ code: 'auth/unauthorized-domain' }), /Authorized domains/i)
  assert.equal(friendlyFirebaseOtpError({ message: 'Custom network failure' }), 'Custom network failure')
})

test('Firebase OTP: verifyFirebasePhoneOtp invokes confirmationResult.confirm with trimmed OTP and rejects missing session', async () => {
  await assert.rejects(
    () => verifyFirebasePhoneOtp(null, '123456'),
    (err) => err.code === 'auth/code-expired'
  )

  let capturedCode = ''
  const fakeConfirmation = {
    async confirm(code) {
      capturedCode = code
      return { user: { uid: 'fb_uid_1', phoneNumber: '+919652466818' } }
    }
  }
  const result = await verifyFirebasePhoneOtp(fakeConfirmation, ' 654321 ')
  assert.equal(capturedCode, '654321')
  assert.equal(result.user.phoneNumber, '+919652466818')
})
