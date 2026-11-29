const COUPLE_EMAIL_TO_KEY = {
  'varikutirushiswar11@gmail.com': '9652466818'
}

/**
 * Checks whether a string is a syntactically valid email address.
 */
export function isValidEmail(input) {
  const clean = String(input || '').trim()
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)
}

/**
 * Resolves a phone number or email address into a deterministic canonical account key.
 * Maps primary couple identifiers consistently without collisions across @gmail addresses.
 */
export function resolveAccountKey(identifier) {
  const clean = String(identifier || '').trim()
  if (!clean) return ''

  if (clean.includes('@')) {
    const lower = clean.toLowerCase()
    if (COUPLE_EMAIL_TO_KEY[lower]) {
      return COUPLE_EMAIL_TO_KEY[lower]
    }
    return lower.replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
  }

  const digits = clean.replace(/\D/g, '')
  if (digits.length >= 10) {
    return digits.slice(-10)
  }
  return digits
}

/**
 * Maps Supabase Email OTP errors into clear, human-readable messages.
 */
export function friendlyEmailOtpError(err) {
  const code = String(err?.code || '').toLowerCase()
  const status = Number(err?.status || 0)
  const msg = String(err?.message || '')

  if (status === 429 || code === 'over_email_send_rate_limit' || /rate limit|too many requests|once every/i.test(msg)) {
    return 'Supabase free email limit reached (2 emails/hour on default SMTP). Add Custom SMTP (e.g. Gmail App Password) in Supabase Auth settings for unlimited OTP emails, or wait ~1 hour.'
  }
  if (code === 'otp_expired' || /expired/i.test(msg)) {
    return 'This verification code has expired. Tap Resend Code to receive a fresh email.'
  }
  if (/invalid|token/i.test(msg)) {
    return 'Invalid verification code. Please check the 6-digit code in your email and try again.'
  }
  if (code === 'email_address_invalid' || /valid email/i.test(msg)) {
    return 'Please enter a valid email address.'
  }
  return msg || 'Unable to verify email code. Please try again.'
}

/**
 * Sends an OTP / confirmation email via Supabase Auth Free Tier Email provider.
 */
export async function dispatchSupabaseEmailOtp(supabaseClient, rawEmail) {
  const cleanEmail = String(rawEmail || '').trim().toLowerCase()
  if (!isValidEmail(cleanEmail)) {
    const err = new Error('Please enter a valid email address.')
    err.code = 'email_address_invalid'
    throw err
  }
  if (!supabaseClient?.auth?.signInWithOtp) {
    throw new Error('Supabase Email authentication is not configured.')
  }

  const { error } = await supabaseClient.auth.signInWithOtp({
    email: cleanEmail,
    options: { shouldCreateUser: true }
  })

  if (error) {
    throw error
  }

  return { sent: true, email: cleanEmail }
}

/**
 * Verifies a 6-digit email OTP token or detects an already-confirmed Magic Link session.
 */
export async function verifySupabaseEmailOtp(supabaseClient, rawEmail, token) {
  const cleanEmail = String(rawEmail || '').trim().toLowerCase()
  const cleanOtp = String(token || '').trim()

  if (!supabaseClient?.auth?.verifyOtp) {
    throw new Error('Supabase Email verification is not configured.')
  }

  const { data, error } = await supabaseClient.auth.verifyOtp({
    email: cleanEmail,
    token: cleanOtp,
    type: 'email'
  })

  if (!error && (data?.session || data?.user)) {
    return { verified: true, user: data.user || data.session?.user }
  }

  // Also allow completion if user clicked the Magic Link URL inside their email
  if (supabaseClient.auth.getSession) {
    const { data: sessData } = await supabaseClient.auth.getSession()
    const sessEmail = sessData?.session?.user?.email?.toLowerCase()
    if (sessEmail && sessEmail === cleanEmail) {
      return { verified: true, user: sessData.session.user }
    }
  }

  throw error || new Error('Invalid verification code.')
}

/**
 * Matches a user record by either registered email or canonical phone number.
 */
export function findUserByIdentifier(users, identifier) {
  if (!Array.isArray(users) || !identifier) return null
  const clean = String(identifier).trim()
  const lower = clean.toLowerCase()
  const key = resolveAccountKey(clean)

  return users.find((u) => {
    if (!u) return false
    const uPhone = String(u.phone || '').trim()
    const uId = String(u.id || '').trim()
    if (uPhone.startsWith('totp:') || uId.startsWith('totp_')) return false
    const uEmail = String(u.email || '').trim().toLowerCase()
    if (clean.includes('@')) {
      return (uEmail && uEmail === lower) || uPhone.toLowerCase() === lower || resolveAccountKey(uPhone) === key
    }
    return resolveAccountKey(uPhone) === key || (uEmail && uEmail === lower)
  }) || null
}

/**
 * Persists registered phone/invite metadata inside Supabase Auth user_metadata.
 */
export async function syncSupabasePhoneMetadata(supabaseClient, email, phone, extra = {}) {
  if (!supabaseClient?.auth?.updateUser) return
  try {
    await supabaseClient.auth.updateUser({
      data: {
        email: String(email || '').trim().toLowerCase(),
        phone: String(phone || '').trim(),
        ...extra
      }
    })
  } catch {}
}

