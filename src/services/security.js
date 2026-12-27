/**
 * Security, Access Control & Validation Service
 * Enforces strict auth.uid() ownership, 3-state partner authorization,
 * account-scoped local cache keys, XSS sanitization, and upload validation.
 */

export const PARTNERSHIP_STATUS = {
  NOT_INVITED: 'NOT INVITED',
  PENDING: 'INVITATION PENDING',
  ACCEPTED: 'INVITATION ACCEPTED'
}

// Allowed MIME types
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif',
  'video/mp4', 'video/quicktime', 'video/webm', 'video/3gpp', 'video/x-m4v'
])

const MAX_FILE_SIZE_BYTES = 250 * 1024 * 1024 // 250 MB limit per file

/**
 * Sanitize plain user text inputs to prevent XSS attacks
 */
export function sanitizeInput(text, maxLength = 500) {
  if (typeof text !== 'string') return ''
  return text
    .trim()
    .slice(0, maxLength)
    .replace(/[<>]/g, '') // strip dangerous tag brackets
}

/**
 * Validate uploaded media files before saving or uploading
 */
export function validateMediaFile(file) {
  if (!file) return { valid: false, error: 'No file provided.' }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    const sizeMB = Math.round(file.size / (1024 * 1024))
    return { valid: false, error: `File is too large (${sizeMB} MB). Maximum supported size is 250 MB.` }
  }

  const mime = file.type?.toLowerCase() || ''
  const name = file.name?.toLowerCase() || ''
  const isImage = mime.startsWith('image/') || /\.(jpe?g|png|webp|gif|heic|heif)$/i.test(name)
  const isVideo = mime.startsWith('video/') || /\.(mp4|mov|webm|3gp|m4v)$/i.test(name)

  if (!isImage && !isVideo) {
    return { valid: false, error: 'Unsupported file format. Please upload photos or videos.' }
  }

  return { valid: true, mediaType: isVideo ? 'video' : 'image', mimeType: mime || (isVideo ? 'video/mp4' : 'image/jpeg') }
}

/**
 * Strict auth.uid()-based space access check.
 * Never trusts email/phone/display names alone as authorization.
 */
export function verifyAuthUidSpaceAccess(authUserId, space, partnerships = []) {
  if (!authUserId || !space || space.quarantined) return false
  const uid = String(authUserId).trim()
  if (!uid) return false

  // 1. Verified owner match
  if (space.owner_auth_id && String(space.owner_auth_id) === uid) {
    return true
  }

  // 2. Active, accepted, non-revoked partnership for this space
  if (Array.isArray(partnerships)) {
    const active = partnerships.some(p =>
      p &&
      p.space_id === space.id &&
      p.invitation_status === PARTNERSHIP_STATUS.ACCEPTED &&
      !p.revoked_at &&
      p.user_b_id &&
      (String(p.user_a_id) === uid || String(p.user_b_id) === uid)
    )
    if (active) return true
  }

  return false
}

/**
 * Legacy-compatible helper (prefer verifyAuthUidSpaceAccess for all auth-gated checks)
 */
export function verifySpaceAccess(userPhone, space) {
  if (!userPhone || !space) return false
  const cleanPhone = String(userPhone).replace(/[\s\-\(\)\+]/g, '').slice(-10)
  const ownerPhone = String(space.owner_phone || '').replace(/[\s\-\(\)\+]/g, '').slice(-10)

  if (cleanPhone && ownerPhone && cleanPhone === ownerPhone) return true

  const members = Array.isArray(space.members) ? space.members : []
  const isMember = members.some(m => {
    const mPhone = String(m.phone || '').replace(/[\s\-\(\)\+]/g, '').slice(-10)
    return cleanPhone && mPhone === cleanPhone
  })
  return isMember
}

/**
 * Build strictly account-scoped localStorage key so two users on the same device
 * can NEVER read each other's cached memories, albums, notes, dates, or notifications.
 */
export function getScopedStorageKey(baseKey, userId, spaceId = '') {
  const safeUser = String(userId || 'anon').replace(/[^a-zA-Z0-9_-]/g, '_')
  const safeSpace = spaceId ? '_' + String(spaceId).replace(/[^a-zA-Z0-9_-]/g, '_') : ''
  return `${baseKey}__u_${safeUser}${safeSpace}`
}

/**
 * Clear all global & user-scoped session caches on logout or account switch.
 * Never deletes cloud data or another user's separate namespaced IndexedDB.
 */
export function clearSessionLocalCaches(storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  if (!storage) return
  const globalKeysToRemove = [
    'our_universe_current_user',
    'our_universe_active_space',
    'our_universe_memories',
    'our_universe_albums',
    'our_universe_love_notes',
    'our_universe_special_dates',
    'our_universe_notifications',
    'our_universe_call_logs',
    'our_universe_users',
    'our_universe_spaces',
    'our_universe_user_space',
    'our_universe_relationship_start',
    'our_universe_anniversary_date'
  ]
  for (const key of globalKeysToRemove) {
    try { storage.removeItem(key) } catch {}
  }

  // Also clear any space/user-scoped transient metadata keys for the current session
  try {
    const keysToDelete = []
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i)
      if (k && (
        k.startsWith('our_universe_memories_') ||
        k.startsWith('our_universe_albums_') ||
        k.startsWith('our_universe_love_notes_') ||
        k.startsWith('our_universe_special_dates_') ||
        k.startsWith('our_universe_notifications_') ||
        k.startsWith('our_universe_chat_') ||
        k.startsWith('our_universe_call_logs_')
      )) {
        keysToDelete.push(k)
      }
    }
    for (const k of keysToDelete) {
      storage.removeItem(k)
    }
  } catch {}
}

/**
 * Format and validate invite codes (e.g. VR-6818WW)
 */
export function normalizeInviteCode(code) {
  if (!code) return ''
  return String(code).trim().toUpperCase().replace(/[^A-Z0-9\-]/g, '')
}
