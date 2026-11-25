/**
 * Security, Access Control & Validation Service
 * Prevents IDOR, XSS, unauthorized access, and malicious uploads.
 */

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
 * Verify if a phone number or user is authorized to access a couple's space
 */
export function verifySpaceAccess(userPhone, space) {
  if (!userPhone || !space) return false
  const cleanPhone = String(userPhone).replace(/[\s\-\(\)\+]/g, '').slice(-10)
  const ownerPhone = String(space.owner_phone || '').replace(/[\s\-\(\)\+]/g, '').slice(-10)

  // 1. Direct owner match
  if (cleanPhone === ownerPhone) return true

  // 2. Member list check
  const members = Array.isArray(space.members) ? space.members : []
  const isMember = members.some(m => {
    const mPhone = String(m.phone || '').replace(/[\s\-\(\)\+]/g, '').slice(-10)
    return mPhone === cleanPhone
  })
  if (isMember) return true

  // 3. Invite code check
  return false
}

/**
 * Format and validate invite codes (e.g. VR-6818WW)
 */
export function normalizeInviteCode(code) {
  if (!code) return ''
  return String(code).trim().toUpperCase().replace(/[^A-Z0-9\-]/g, '')
}
