import test from 'node:test'
import assert from 'node:assert/strict'
import {
  isValidEmail,
  resolveAccountKey,
  friendlyEmailOtpError,
  dispatchSupabaseEmailOtp,
  verifySupabaseEmailOtp
} from '../src/services/emailOtp.js'

test('Email OTP: isValidEmail validates standard email addresses cleanly', () => {
  assert.equal(isValidEmail('varikutirushiswar11@gmail.com'), true)
  assert.equal(isValidEmail('partner.name+vr@example.co.in'), true)
  assert.equal(isValidEmail('9652466818'), false)
  assert.equal(isValidEmail('invalid@'), false)
  assert.equal(isValidEmail(''), false)
})

test('Email OTP: resolveAccountKey prevents collisions across @gmail emails and preserves couple key', () => {
  assert.equal(resolveAccountKey('varikutirushiswar11@gmail.com'), '9652466818')
  assert.equal(resolveAccountKey('VARIKUTIRUSHISWAR11@GMAIL.COM'), '9652466818')
  assert.equal(resolveAccountKey('9652466818'), '9652466818')
  assert.equal(resolveAccountKey('+91 72878 68393'), '7287868393')

  const k1 = resolveAccountKey('alice@gmail.com')
  const k2 = resolveAccountKey('bob@gmail.com')
  assert.equal(k1, 'alice_gmail_com')
  assert.equal(k2, 'bob_gmail_com')
  assert.notEqual(k1, k2)
})

test('Email OTP: friendlyEmailOtpError translates rate-limit, expired, and invalid token errors', () => {
  assert.match(friendlyEmailOtpError({ status: 429 }), /60 seconds/i)
  assert.match(friendlyEmailOtpError({ code: 'over_email_send_rate_limit' }), /60 seconds/i)
  assert.match(friendlyEmailOtpError({ code: 'otp_expired' }), /expired/i)
  assert.match(friendlyEmailOtpError({ message: 'Token has expired or is invalid' }), /expired/i)
  assert.match(friendlyEmailOtpError({ message: 'Invalid token' }), /Invalid verification code/i)
})

test('Email OTP: dispatchSupabaseEmailOtp & verifySupabaseEmailOtp invoke Supabase Auth email API cleanly', async () => {
  let sentPayload = null
  let verifiedPayload = null
  const mockSupabase = {
    auth: {
      async signInWithOtp(payload) {
        sentPayload = payload
        return { data: {}, error: null }
      },
      async verifyOtp(payload) {
        verifiedPayload = payload
        return { data: { user: { email: payload.email }, session: { access_token: 'tok' } }, error: null }
      }
    }
  }

  const dispatchRes = await dispatchSupabaseEmailOtp(mockSupabase, ' Varsha@Example.com ')
  assert.equal(dispatchRes.sent, true)
  assert.equal(dispatchRes.email, 'varsha@example.com')
  assert.equal(sentPayload.email, 'varsha@example.com')
  assert.equal(sentPayload.options.shouldCreateUser, true)

  const verifyRes = await verifySupabaseEmailOtp(mockSupabase, 'Varsha@Example.com', ' 482910 ')
  assert.equal(verifyRes.verified, true)
  assert.deepEqual(verifiedPayload, { email: 'varsha@example.com', token: '482910', type: 'email' })
})

test('Email OTP: verifySupabaseEmailOtp supports Magic Link session confirmation fallback', async () => {
  const mockSupabase = {
    auth: {
      async verifyOtp() {
        return { data: {}, error: { message: 'Token invalid' } }
      },
      async getSession() {
        return { data: { session: { user: { email: 'varikutirushiswar11@gmail.com' } } } }
      }
    }
  }

  const res = await verifySupabaseEmailOtp(mockSupabase, 'varikutirushiswar11@gmail.com', '000000')
  assert.equal(res.verified, true)
  assert.equal(res.user.email, 'varikutirushiswar11@gmail.com')
})
