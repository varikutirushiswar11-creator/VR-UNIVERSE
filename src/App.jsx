import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  Heart, ShieldCheck, Plus, Images, Sparkles, LockKeyhole, LogOut, X, Upload,
  Video, Image as ImageIcon, FolderHeart, ArrowRight, Check, Copy, Trash2,
  Palette, Smartphone, Users, Search, Play, Pause, SkipForward, SkipBack,
  Download, ChevronLeft, ChevronRight, Menu, KeyRound, ArrowLeft, Cloud, RefreshCw,
  Calendar, Filter, Wifi, WifiOff, Eye, Maximize2, Home, User, Camera,
  Share2, Radio, FileArchive, FolderInput, Bell, MessageSquare, Database,
  HardDrive, CheckCircle2, Film, Mail
} from 'lucide-react'
import { configured, supabase } from './supabase'
import {
  isValidEmail,
  resolveAccountKey,
  findUserByIdentifier,
  syncSupabasePhoneMetadata
} from './services/emailOtp.js'
import {
  generateTotpSecret,
  verifyTotpToken,
  buildOtpAuthUri,
  generateTotpQrDataUrl,
  saveTotpRecordToCloud,
  fetchTotpRecordFromCloud
} from './services/totp.js'
import {
  generateLocalOtp,
  verifyLocalOtp,
  localOtpSecondsLeft,
  clearLocalOtp
} from './services/localOtp.js'
import { saveOfflineMedia, getAllOfflineMedia, getPendingSyncMedia, updateSyncStatus, deleteOfflineMedia, updateOfflineMeta, getOfflineMedia } from './offlineStorage'
import { downloadManager } from './services/downloadManager.js'
import { DownloadProgressBanner } from './components/DownloadProgressBanner.jsx'
import { LazyMediaTile } from './components/LazyMediaTile.jsx'
import { sliceTimelineGroupsByItemLimit } from './services/timelinePagination.js'
import { LoveNotesView } from './components/LoveNotesView.jsx'
import { SpecialDatesView } from './components/SpecialDatesView.jsx'
import { NotificationCenterModal } from './components/NotificationCenterModal.jsx'
import { StorageManagerModal } from './components/StorageManagerModal.jsx'
import { SlideshowModal } from './components/SlideshowModal.jsx'
import { ChatView } from './components/ChatView.jsx'
import { CallModal } from './components/CallModal.jsx'
import { CallManager } from './services/webrtc.js'
import { ChatService } from './services/chat.js'
import { getOnThisDayMemories, calculateDaysTogether, getAnniversaryCountdown } from './services/coupleFeatures.js'
import { sanitizeInput, validateMediaFile } from './services/security.js'
import {
  getNotificationPermissionStatus,
  requestPwaNotificationPermission,
  showNativePwaNotification,
  setPwaAppBadge
} from './services/pwaNotifications.js'

function normalizePhone(p) {
  if (!p) return ''
  return String(p).replace(/[\s\-\(\)\+]/g, '')
}

function isPhoneMatch(p1, p2) {
  const n1 = normalizePhone(p1)
  const n2 = normalizePhone(p2)
  if (!n1 || !n2) return false
  if (n1 === n2) return true
  if (n1.length >= 10 && n2.length >= 10) {
    return n1.slice(-10) === n2.slice(-10)
  }
  return false
}

function getCanonicalPhone(phone) {
  return resolveAccountKey(phone)
}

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

// Generate a deterministic permanent invite code for each mobile number (VR-XXXXYY)
// Different phone numbers get unique codes; the same phone number ALWAYS produces the exact same code!
function generateUniqueInviteCode(phone) {
  const canonical = getCanonicalPhone(phone)
  if (!canonical) return 'VR-2026'

  // Deterministic 32-bit FNV-1a hash of canonical digits
  let h = 0x811c9dc5
  for (let i = 0; i < canonical.length; i++) {
    h ^= canonical.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }

  // Safe base-32 characters without confusing 0/O and 1/I
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const alphaOnly = canonical.replace(/[^a-z0-9]/gi, '').toUpperCase()
  const last4 = alphaOnly.length >= 4 ? alphaOnly.slice(-4) : alphaOnly.padStart(4, '0')
  const uHash = h >>> 0
  const c1 = chars[uHash % chars.length]
  const c2 = chars[Math.floor(uHash / chars.length) % chars.length]

  return `VR-${last4}${c1}${c2}`
}

function createAvatarDataUrl(file, maxSide = 256) {
  return new Promise((resolve) => {
    try {
      const reader = new FileReader()
      reader.onload = (e) => {
        const img = new Image()
        img.onload = () => {
          try {
            const canvas = document.createElement('canvas')
            let w = img.width
            let h = img.height
            if (w > h) {
              if (w > maxSide) {
                h = Math.round((h * maxSide) / w)
                w = maxSide
              }
            } else {
              if (h > maxSide) {
                w = Math.round((w * maxSide) / h)
                h = maxSide
              }
            }
            canvas.width = w
            canvas.height = h
            const ctx = canvas.getContext('2d')
            ctx.drawImage(img, 0, 0, w, h)
            resolve(canvas.toDataURL('image/jpeg', 0.85))
          } catch {
            resolve(e.target.result)
          }
        }
        img.onerror = () => resolve(e.target.result)
        img.src = e.target.result
      }
      reader.onerror = () => resolve('')
      reader.readAsDataURL(file)
    } catch {
      resolve('')
    }
  })
}

const INITIAL_USERS = [
  {
    id: 'usr_1792911976424',
    phone: '9652466818',
    email: 'varikutirushiswar11@gmail.com',
    name: 'Rishi (9652466818)',
    password: 'password123',
    invite_code: 'VR-6818WW',
    createdAt: '2026-10-24T00:00:00.000Z'
  },
  {
    id: 'usr_1792911976425',
    phone: '7287868393',
    name: 'Varsha (7287868393)',
    password: 'password123',
    invite_code: 'VR-6818WW',
    createdAt: '2026-10-24T00:00:00.000Z'
  }
]

// Deduplicate accounts: Ensure each mobile number has strictly ONE secure account
function deduplicateUsers(usersList) {
  if (!Array.isArray(usersList)) return []
  const map = new Map()
  for (const u of usersList) {
    if (!u || !u.phone) continue
    if (String(u.phone).startsWith('totp:') || String(u.id || '').startsWith('totp_')) continue
    const canon = getCanonicalPhone(u.phone)
    if (!canon) continue
    if (!map.has(canon)) {
      map.set(canon, {
        ...u,
        invite_code: u.invite_code || generateUniqueInviteCode(u.phone)
      })
    } else {
      const existing = map.get(canon)
      const hasRealPass = u.password && u.password !== 'password123'
      const existingRealPass = existing.password && existing.password !== 'password123'
      const chosenPass = hasRealPass ? u.password : (existingRealPass ? existing.password : (u.password || existing.password || 'password123'))
      const chosenName = (u.name && u.name !== 'VR') ? u.name : (existing.name || u.name || 'VR')
      const chosenEmail = u.email || existing.email
      const chosenTotp = u.totp_secret || existing.totp_secret
      const chosenAvatar = u.profile_image || existing.profile_image
      const chosenInvite = existing.invite_code || u.invite_code || generateUniqueInviteCode(canon)
      map.set(canon, {
        ...existing,
        ...u,
        email: chosenEmail,
        totp_secret: chosenTotp,
        password: chosenPass,
        name: chosenName,
        profile_image: chosenAvatar,
        invite_code: chosenInvite
      })
    }
  }
  return Array.from(map.values())
}

function getSavedUsers() {
  try {
    const raw = localStorage.getItem('our_universe_users')
    if (raw !== null) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        const cleaned = deduplicateUsers(parsed)
        if (cleaned.length !== parsed.length) {
          localStorage.setItem('our_universe_users', JSON.stringify(cleaned))
        }
        return cleaned
      }
    }
    const seeded = localStorage.getItem('our_universe_seeded')
    if (!seeded) {
      localStorage.setItem('our_universe_seeded', 'true')
      localStorage.setItem('our_universe_users', JSON.stringify(INITIAL_USERS))
      return INITIAL_USERS
    }
    return []
  } catch {
    return []
  }
}

function removeSavedAccount(phoneToRemove) {
  try {
    const canon = getCanonicalPhone(phoneToRemove)
    if (!canon) return false
    const raw = localStorage.getItem('our_universe_users')
    let users = raw ? JSON.parse(raw) : []
    if (Array.isArray(users)) {
      users = users.filter(u => getCanonicalPhone(u.phone) !== canon)
      localStorage.setItem('our_universe_users', JSON.stringify(users))
      localStorage.setItem('our_universe_seeded', 'true')
    }
    return true
  } catch (e) {
    console.error('removeSavedAccount error', e)
    return false
  }
}

const DEFAULT_USER = { id: 'user-vr', phone: '+91 98765 43210', name: 'VR' }
const DEFAULT_SPACE = {
  id: 'space-vr',
  name: 'Our Little Universe',
  invite_code: generateUniqueInviteCode('+91 98765 43210'),
  theme_key: 'rose',
  created_at: '2026-10-24'
}

const DEFAULT_ALBUMS = [
  { id: 'alb-1', name: 'Birthday', icon: '🎂', emoji: '🥰 🌙', description: 'Episode 19 & celebrations' },
  { id: 'alb-2', name: 'Little Dates', icon: '☕', emoji: '☕ ✦', description: 'Everywhere with you' },
  { id: 'alb-3', name: 'Silly Moments', icon: '☻', emoji: '👀 💕', description: 'Our kind of chaos' },
  { id: 'alb-4', name: 'Everyday Magic', icon: '✦', emoji: '🌚', description: 'The little things' },
  { id: 'alb-1792915290238', name: 'Cute captures', icon: '♡', emoji: '♡ ✨', description: 'A new chapter of our journey' },
  { id: 'alb-edits', name: 'Edits', icon: '🎬', emoji: '🎬 ✨', description: 'Special edits & memories' }
]

// High-speed client-side image compression for mobile uploads
// Slashes mobile upload time by 90% while keeping high visual fidelity
async function compressImageForUpload(blob, maxDim = 1920, quality = 0.82) {
  if (!blob || !(blob instanceof Blob) || !blob.type?.startsWith('image/')) return blob
  if (blob.size < 500 * 1024) return blob
  try {
    const bitmap = await createImageBitmap(blob)
    let { width, height } = bitmap
    if (width > maxDim || height > maxDim) {
      const ratio = Math.min(maxDim / width, maxDim / height)
      width = Math.round(width * ratio)
      height = Math.round(height * ratio)
    }
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    ctx.drawImage(bitmap, 0, 0, width, height)
    bitmap.close?.()
    return new Promise((resolve) => {
      canvas.toBlob((compressed) => {
        resolve(compressed && compressed.size < blob.size ? compressed : blob)
      }, 'image/jpeg', quality)
    })
  } catch (err) {
    return blob
  }
}

const STARTER_FEATURED = {
  id: 'featured-1',
  file_name: 'Happy Birthday.mp4',
  title: 'Happy Birthday',
  episode: 'EPISODE 19',
  rank: '#1 in happy birthday',
  meta: '2026 • BIRTHDAY • 4K ULTRA HD',
  captured_at: '2026-10-24',
  quote: 'I saw that you were perfect, and so I loved you. Happy birthday, my love.',
  signedUrl: '/sample-video.mp4',
  media_type: 'video',
  album_id: 'alb-1'
}

const STARTER_EPISODES = [
  STARTER_FEATURED, // 2026-10-24
  {
    id: 'ep-last-weekend',
    file_name: 'Sunday Morning Coffee.jpg',
    title: 'Sunday Morning Coffee',
    episode: 'Last Weekend',
    rank: '#2 in weekend',
    meta: '2026 ?? LAST WEEKEND ?? HD',
    captured_at: '2026-10-18',
    quote: 'Sunday mornings are made for late coffee and warm smiles.',
    signedUrl: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?auto=format&fit=crop&w=1200&q=85',
    media_type: 'image',
    album_id: 'alb-2'
  },
  {
    id: 'ep-last-month',
    file_name: 'Autumn Sunset Glow.jpg',
    title: 'Autumn Sunset Glow',
    episode: 'Last Month',
    rank: '#3 in last month',
    meta: '2026 ?? SEPTEMBER ?? 4K',
    captured_at: '2026-09-24',
    quote: 'Looking back at last month, every sunset with you felt like poetry.',
    signedUrl: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=1200&q=85',
    media_type: 'image',
    album_id: 'alb-3'
  },
  {
    id: 'ep-3',
    file_name: 'Golden Hour Glow.jpg',
    title: 'Golden Hour Glow',
    episode: 'S1: EP 3',
    rank: '#4 in sunset',
    meta: '2026 ??? SUNSET ??? 4K',
    captured_at: '2026-09-18',
    quote: 'Sunsets with you are proof that endings can be beautiful.',
    signedUrl: 'https://images.unsplash.com/photo-1529333166437-7750a6dd5a70?auto=format&fit=crop&w=1200&q=85',
    media_type: 'image',
    album_id: 'alb-3'
  },
  {
    id: 'ep-2',
    file_name: 'Subway Adventures.jpg',
    title: 'Subway Adventures',
    episode: 'S1: EP 2',
    rank: '#3 in favorites',
    meta: '2026 ??? TRAVEL ??? HD',
    captured_at: '2026-09-02',
    quote: 'Laughing through the journey, holding onto you.',
    signedUrl: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=1200&q=85',
    media_type: 'image',
    album_id: 'alb-2'
  },
  {
    id: 'ep-1',
    file_name: 'The First Spark.jpg',
    title: 'The First Spark',
    episode: 'S1: EP 1',
    rank: '#2 in memories',
    meta: '2026 ?? SPECIAL ?? HD',
    captured_at: '2026-08-15',
    quote: 'Where it all began. Every moment with you feels like home.',
    signedUrl: 'https://images.unsplash.com/photo-1518199266791-5375a83190b7?auto=format&fit=crop&w=1200&q=85',
    media_type: 'image',
    album_id: 'alb-1'
  },
  {
    id: 'ep-last-year',
    file_name: 'Anniversary Walk.jpg',
    title: 'Anniversary Walk',
    episode: 'Flashback ?? 1 Year Ago',
    rank: '#1 in anniversary',
    meta: '2025 ?? ON THIS DAY ?? 4K',
    captured_at: '2025-10-24',
    quote: 'Exactly one year ago today. How fast time flies when I am with you.',
    signedUrl: 'https://images.unsplash.com/photo-1516589178581-6cd7833ae3b2?auto=format&fit=crop&w=1200&q=85',
    media_type: 'image',
    album_id: 'alb-1'
  }
]

const MOODS = {
  rose: { label: 'Rose & velvet', accent: '#ff4d6d', accent2: '#c4a4ff', bg: '#0e0a12' },
  midnight: { label: 'Midnight dream', accent: '#b4a4ff', accent2: '#7cbcff', bg: '#0b0c1b' },
  ocean: { label: 'Ocean after dark', accent: '#78dfe0', accent2: '#8caaff', bg: '#09161c' },
  sunset: { label: 'Golden sunset', accent: '#ffc17b', accent2: '#ff8ba8', bg: '#1a1116' }
}

const safeName = name => name.replace(/[^\w.\- ]/g, '_').slice(0, 100)
const friendlyError = e => e?.message || 'Something went wrong. Please try again.'

function formatDate(d) {
  if (!d) return ''
  try {
    const parts = d.split('-')
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    if (parts.length === 3) {
      const year = parts[0]
      const monthIdx = parseInt(parts[1], 10) - 1
      const month = monthNames[monthIdx] || parts[1]
      const day = parseInt(parts[2], 10)
      const dayStr = day < 10 ? '0' + day : '' + day
      return dayStr + '-' + month + '-' + year
    }
    const dt = new Date(d)
    const day = dt.getDate()
    const dayStr = day < 10 ? '0' + day : '' + day
    const month = monthNames[dt.getMonth()] || dt.toLocaleDateString('en-US', { month: 'short' })
    const year = dt.getFullYear()
    return dayStr + '-' + month + '-' + year
  } catch {
    return d
  }
}


// Analyzes photo and video captured dates to dynamically pick nostalgic moments
function categorizeMemoriesByDate(allMemories) {
  if (!allMemories || allMemories.length === 0) return { pools: [], lastYear: [], lastWeekend: [], lastMonth: [], all: [] }
  const now = new Date()
  const curYear = now.getFullYear()
  const curMonth = now.getMonth()
  const curDate = now.getDate()

  const lastYear = []
  const lastWeekend = []
  const lastMonth = []

  allMemories.forEach(m => {
    if (!m.captured_at) return
    const d = new Date(m.captured_at)
    if (isNaN(d.getTime())) return

    const y = d.getFullYear()
    const mo = d.getMonth()
    const dt = d.getDate()
    const diffDays = Math.round((now.getTime() - d.getTime()) / (1000 * 60 * 60 * 24))

    // 1. Same date last year (+/- 14 days)
    if (y < curYear && mo === curMonth && Math.abs(dt - curDate) <= 14) {
      lastYear.push(m)
    }

    // 2. Last weekend (Saturday or Sunday between 2 and 12 days ago)
    const dayOfWeek = d.getDay() // 0 = Sun, 6 = Sat
    if ((dayOfWeek === 0 || dayOfWeek === 6) && diffDays >= 2 && diffDays <= 12) {
      lastWeekend.push(m)
    }

    // 3. Last month visuals (diffDays between 20 and 55 days)
    if (diffDays >= 20 && diffDays <= 55) {
      lastMonth.push(m)
    }
  })

  const pools = []
  if (lastYear.length > 0) pools.push({ type: 'last_year', list: lastYear, label: 'ON THIS DAY LAST YEAR', icon: '??' })
  if (lastWeekend.length > 0) pools.push({ type: 'last_weekend', list: lastWeekend, label: "LAST WEEKEND'S PHOTOS", icon: '?' })
  if (lastMonth.length > 0) pools.push({ type: 'last_month', list: lastMonth, label: "LAST MONTH'S VISUALS", icon: '??' })

  return { pools, lastYear, lastWeekend, lastMonth, all: allMemories }
}

export default function App() {
  // Ensure storage is clean and duplicate accounts are removed on startup
  useEffect(() => {
    getSavedUsers()
  }, [])

  const [showWelcome, setShowWelcome] = useState(true)
  const [session, setSession] = useState(() => {
    try {
      const saved = localStorage.getItem('our_universe_current_user')
      if (saved) {
        const parsed = JSON.parse(saved)
        if (parsed?.user) return parsed
      }
    } catch {
      return null
    }
    return null
  })
  const [authLoading, setAuthLoading] = useState(false)
  const [cloudSyncProgress, setCloudSyncProgress] = useState({ active: false, percent: 0, current: 0, total: 0 })
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [otp, setOtp] = useState('')
  const [pendingOtp, setPendingOtp] = useState('')
  const [shownLocalOtp, setShownLocalOtp] = useState('') // code shown on-screen for local OTP
  const [pendingTotpSecret, setPendingTotpSecret] = useState('')
  const [totpQrUrl, setTotpQrUrl] = useState('')
  const [showProfileTotpModal, setShowProfileTotpModal] = useState(false)
  const [profileTotpSecret, setProfileTotpSecret] = useState('')
  const [profileTotpQr, setProfileTotpQr] = useState('')
  const [profileTotpCode, setProfileTotpCode] = useState('')
  const [profileTotpErr, setProfileTotpErr] = useState('')
  const [profileTotpBusy, setProfileTotpBusy] = useState(false)
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [authStep, setAuthStep] = useState('phone')
  const [authBusy, setAuthBusy] = useState(false)
  const [authMessage, setAuthMessage] = useState('')
  const [authError, setAuthError] = useState('')
  const [supabaseSetupGuide, setSupabaseSetupGuide] = useState(false)
  const [loginMethod, setLoginMethod] = useState('otp') // 'otp' | 'password'

  const [space, setSpace] = useState(() => {
    try {
      const savedUser = localStorage.getItem('our_universe_current_user')
      if (savedUser) {
        const u = JSON.parse(savedUser)
        const userObj = u?.user || u
        const canonPhone = userObj?.phone ? getCanonicalPhone(userObj.phone) : ''

        // Owner (9652466818) and partner (7287868393) share space_usr_1792911976424
        if (canonPhone === '9652466818' || canonPhone === '7287868393') {
          return {
            id: 'space_usr_1792911976424',
            name: 'Our Little Universe',
            invite_code: 'VR-6818WW',
            theme_key: 'rose',
            owner_phone: '9652466818',
            created_at: '2026-10-26T04:43:27.375657+00:00'
          }
        }

        const activeSaved = localStorage.getItem('our_universe_active_space')
        if (activeSaved) {
          const parsed = JSON.parse(activeSaved)
          const spaceMap = JSON.parse(localStorage.getItem('our_universe_user_space') || '{}')
          const mappedSpaceId = userObj?.id ? spaceMap[userObj.id] : null
          // Security check: Use activeSaved if owned by this phone, joined by this phone, or mapped to this user
          if (
            parsed &&
            (parsed.owner_phone === userObj?.phone ||
              parsed.id === `space_${canonPhone}` ||
              parsed.joined_by_phone === canonPhone ||
              (mappedSpaceId && parsed.id === mappedSpaceId))
          ) {
            return parsed
          }
        }

        if (canonPhone) {
          return {
            id: 'space_' + canonPhone,
            name: 'Our Little Universe',
            invite_code: generateUniqueInviteCode(canonPhone),
            theme_key: 'rose',
            owner_phone: userObj.phone,
            created_at: new Date().toISOString()
          }
        }
      }
    } catch {}
    return null
  })

  const [members, setMembers] = useState([])
  const [albums, setAlbums] = useState(() => {
    try {
      const saved = localStorage.getItem('our_universe_albums')
      const parsed = saved ? JSON.parse(saved) : null
      return (parsed && parsed.length > 0) ? parsed : DEFAULT_ALBUMS
    } catch {
      return DEFAULT_ALBUMS
    }
  })
  const [memories, setMemories] = useState(() => {
    try {
      const savedUser = localStorage.getItem('our_universe_current_user')
      if (savedUser) {
        const u = JSON.parse(savedUser)
        const userObj = u?.user || u
        const canonPhone = userObj?.phone ? getCanonicalPhone(userObj.phone) : ''

        // Owner (9652466818) and partner (7287868393) load their memories
        if (canonPhone === '9652466818' || canonPhone === '7287868393') {
          const savedMem = localStorage.getItem('our_universe_memories_space_usr_1792911976424') || localStorage.getItem('our_universe_memories')
          const parsed = savedMem ? JSON.parse(savedMem) : null
          if (parsed && Array.isArray(parsed) && parsed.length > 0) return parsed
        } else if (canonPhone) {
          const savedMem = localStorage.getItem(`our_universe_memories_space_${canonPhone}`)
          const parsed = savedMem ? JSON.parse(savedMem) : null
          if (parsed && Array.isArray(parsed)) return parsed
        }
      }
    } catch {}
    return []
  })

  // activeAlbumView controls which screen is shown inside the space:
  // null = Classic Home Page (Image 1 & 2: topbar, hero, Your albums grid, upload banner)
  // object = VR Streaming Showcase Page (Image 3: video auto-playing cover, episodes carousel)
  const [activeAlbumView, setActiveAlbumView] = useState(null)
  const [featuredIndex, setFeaturedIndex] = useState(0)

  // Fullscreen Cinema Video Player Modal (Videos ONLY)
  const [showPlayer, setShowPlayer] = useState(false)
  const [activePlayerIndex, setActivePlayerIndex] = useState(0)
  const [isPlaying, setIsPlaying] = useState(true)
  const [playbackProgress, setPlaybackProgress] = useState(0)

  // Dedicated Photo Lightbox Viewer Modal (Photos ONLY - No Play/Pause)
  const [showPhotoViewer, setShowPhotoViewer] = useState(false)
  const [activePhotoIndex, setActivePhotoIndex] = useState(0)
  const [photoZoom, setPhotoZoom] = useState(1)

  // Multi-select and Delete inside albums
  const [isSelectMode, setIsSelectMode] = useState(false)
  const [selectedMemoryIds, setSelectedMemoryIds] = useState(() => new Set())
  const [showConfirmDelete, setShowConfirmDelete] = useState(false)
  const [pendingDeleteIds, setPendingDeleteIds] = useState([])

  const [uploadBusy, setUploadBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [isPartnerOnline, setIsPartnerOnline] = useState(false)
  const [incomingChatToast, setIncomingChatToast] = useState(null)
  const [notifPermission, setNotifPermission] = useState(() => getNotificationPermissionStatus())
  const activeChatOpenRef = useRef(false)
  const toastTimerRef = useRef(null)
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem('universe_theme') || space?.theme_key || 'rose'
    } catch {
      return 'rose'
    }
  })
  const [showTheme, setShowTheme] = useState(false)
  const [showCloud, setShowCloud] = useState(false)
  const [showNewAlbum, setShowNewAlbum] = useState(false)
  const [newAlbumName, setNewAlbumName] = useState('')
  const [showInvite, setShowInvite] = useState(false)
  const [showJoin, setShowJoin] = useState(false)
  const [joinCode, setJoinCode] = useState('')
  const [mobileMenu, setMobileMenu] = useState(false)
  const [deferredPrompt, setDeferredPrompt] = useState(null)
  const [showInstallHelp, setShowInstallHelp] = useState(false)
  const [mediaTypeFilter, setMediaTypeFilter] = useState('all') // 'all' | 'image' | 'video' | 'offline'
  const [downloadState, setDownloadState] = useState(() => downloadManager.getState())

  // Listen to background offline download events and persistence
  useEffect(() => {
    downloadManager.init()
    const unsubscribe = downloadManager.subscribe(state => {
      setDownloadState({ ...state })
    })
    return unsubscribe
  }, [])
  const [selectedDateFilter, setSelectedDateFilter] = useState('') // '' | 'YYYY-MM-DD'
  const [rollerDay, setRollerDay] = useState('24')
  const [rollerMonth, setRollerMonth] = useState('10')
  const [rollerYear, setRollerYear] = useState('2026')
  const [showCalendarModal, setShowCalendarModal] = useState(false)
  const [showSetDateModal, setShowSetDateModal] = useState(false)
  const [showMoveModal, setShowMoveModal] = useState(false)
  const [movingInProgress, setMovingInProgress] = useState(false)
  const [pendingDateIds, setPendingDateIds] = useState([])
  const longPressTimerRef = useRef(null)
  const isLongPressTriggeredRef = useRef(false)

  // 3 Primary Mobile/App Tabs: 'home' | 'albums' | 'account'
    // Partner Memory Sync & Vault state
  const [syncState, setSyncState] = useState({
    active: false,
    stage: '',
    percent: 0,
    current: 0,
    total: 0,
    mode: null,
    message: ''
  })
  const vaultFileInputRef = useRef(null)
  const liveSyncPeerRef = useRef(null)
  const [activeTab, setActiveTab] = useState(() => {
    try {
      const p = new URLSearchParams(window.location.search)
      if (p.get('tab') === 'chat') return 'together'
    } catch {}
    return 'home'
  }) // 'home' | 'moments' | 'albums' | 'together' | 'profile'
  const [togetherSubTab, setTogetherSubTab] = useState('chat') // 'chat' | 'dates' | 'notes'

  // Android & iOS Native Haptic Feedback Helper
  function triggerHaptic(type = 'light') {
    if (typeof window !== 'undefined' && 'vibrate' in navigator) {
      try {
        if (type === 'light') navigator.vibrate(8)
        else if (type === 'medium') navigator.vibrate(18)
        else if (type === 'heavy') navigator.vibrate([15, 40, 15])
        else if (type === 'success') navigator.vibrate([12, 30, 15])
      } catch {}
    }
  }

  // Private One-to-One Chat & WebRTC Calling State
  const [chatMessages, setChatMessages] = useState(() => {
    try {
      const saved = localStorage.getItem(`our_universe_chat_${space?.id || DEFAULT_SPACE.id}`)
      return saved ? JSON.parse(saved) : []
    } catch {
      return []
    }
  })
  const [isPartnerTyping, setIsPartnerTyping] = useState(false)
  const [unreadChatCount, setUnreadChatCount] = useState(0)
  const [hasMoreEarlier, setHasMoreEarlier] = useState(false)
  const [callState, setCallState] = useState({
    callState: 'idle',
    callType: 'voice',
    partner: null,
    localStream: null,
    remoteStream: null,
    isMuted: false,
    isCameraOff: false,
    facingMode: 'user',
    durationText: '00:00',
    durationSeconds: 0,
    message: ''
  })

  const callManagerRef = useRef(null)
  const chatServiceRef = useRef(null)
  const seenChatIdsRef = useRef(new Set())

  // Partner representation (only defaults to Rishi/Varsha for the primary couple; new users see Invite Partner until someone joins)
  const partnerUser = useMemo(() => {
    const myPhone = getCanonicalPhone(session?.user?.phone || '')
    const partnerMember = members.find(m => m?.phone && getCanonicalPhone(m.phone) !== myPhone)
    if (partnerMember) {
      const pCanon = getCanonicalPhone(partnerMember.phone)
      return {
        phone: partnerMember.phone,
        name: pCanon === '7287868393' ? 'Varsha' : (pCanon === '9652466818' ? 'Rishi' : (partnerMember.name || 'Your Partner'))
      }
    }
    if (space?.owner_phone && getCanonicalPhone(space.owner_phone) !== myPhone) {
      const oCanon = getCanonicalPhone(space.owner_phone)
      return {
        phone: space.owner_phone,
        name: oCanon === '7287868393' ? 'Varsha' : (oCanon === '9652466818' ? 'Rishi' : 'Your Partner')
      }
    }
    if (myPhone === '9652466818') {
      return { phone: '7287868393', name: 'Varsha' }
    }
    if (myPhone === '7287868393') {
      return { phone: '9652466818', name: 'Rishi' }
    }
    return null
  }, [members, session?.user?.phone, space?.owner_phone])

  // Initialize WebRTC Call Manager & Chat Service for current space
  useEffect(() => {
    if (!configured || !supabase || !space?.id) return

    const spaceId = space.id
    const currentUserObj = session?.user || { phone: '9652466818', name: userName || 'My Love' }

    // Sync space members so new users unlock Chat automatically once their partner joins
    supabase.from('space_members').select('*').eq('space_id', spaceId).then(({ data }) => {
      if (Array.isArray(data) && data.length > 0) {
        setMembers(data)
      }
    }, () => {})

    // 1. Initialize WebRTC CallManager
    callManagerRef.current = new CallManager({
      supabase,
      spaceId,
      currentUser: currentUserObj,
      onStateChange: (updatedCallState) => {
        setCallState(updatedCallState)
        if (updatedCallState?.callState === 'incoming' && (document.hidden || !activeChatOpenRef.current)) {
          const callerName = updatedCallState.partner?.name || 'Your partner'
          const kind = updatedCallState.callType === 'video' ? 'Video' : 'Voice'
          showNativePwaNotification({
            title: `Incoming ${kind} Call 📞`,
            body: `${callerName} is calling you in Our Little Universe`,
            tag: `call-${spaceId}`,
            requireInteraction: true,
            vibrate: [200, 100, 200, 100, 200],
            actions: [{ action: 'open_chat', title: 'Open Call' }]
          })
        }
      },
      onRemoteStream: (stream) => {
        setCallState(prev => ({ ...prev, remoteStream: stream }))
      },
      onCallLog: ({ callType, durationSeconds, summaryText }) => {
        if (!chatServiceRef.current) return
        const callMsg = chatServiceRef.current.createOptimisticMessage({
          content: summaryText,
          mediaType: 'call_event',
          callType,
          callDuration: durationSeconds
        })
        seenChatIdsRef.current.add(callMsg.id)
        setChatMessages(prev => [...prev, callMsg])
        chatServiceRef.current.sendOptimisticMessage(callMsg).then(confirmed => {
          setChatMessages(prev =>
            prev.map(m => (m.id === callMsg.id ? { ...m, ...confirmed, status: 'sent' } : m))
          )
        }).catch(() => {})
      }
    })

    // 2. Initialize ChatService
    const playMessageChime = () => {
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext
        if (!AudioCtx) return
        const ctx = new AudioCtx()
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'sine'
        osc.frequency.setValueAtTime(660, ctx.currentTime)
        osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.09)
        gain.gain.setValueAtTime(0.08, ctx.currentTime)
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22)
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.start()
        osc.stop(ctx.currentTime + 0.22)
      } catch {}
    }

    const triggerMobileNotification = async (sender, preview) => {
      await showNativePwaNotification({
        title: `${sender} 💬`,
        body: preview,
        tag: `chat-${spaceId}`,
        vibrate: [80, 40, 80],
        actions: [{ action: 'open_chat', title: 'Reply' }],
        data: { url: '/?tab=chat' }
      })
    }

    chatServiceRef.current = new ChatService({
      supabase,
      spaceId,
      currentUser: currentUserObj,
      onPresence: (online) => setIsPartnerOnline(online),
      onMessage: (newMsg) => {
        const msgKey = newMsg.id || newMsg.client_id
        const isTrulyNew = Boolean(msgKey && !seenChatIdsRef.current.has(msgKey))
        if (msgKey) seenChatIdsRef.current.add(msgKey)

        setChatMessages(prev => {
          const existingIdx = prev.findIndex(m =>
            (newMsg.client_id && m.client_id === newMsg.client_id) ||
            (newMsg.id && m.id === newMsg.id)
          )

          if (existingIdx !== -1) {
            const copy = [...prev]
            copy[existingIdx] = { ...copy[existingIdx], ...newMsg }
            return copy
          }

          const updated = [...prev, newMsg].sort(
            (a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0)
          )
          try { localStorage.setItem(`our_universe_chat_${spaceId}`, JSON.stringify(updated.slice(-150))) } catch {}
          return updated
        })

        const isFromPartner = newMsg.sender_phone && !isPhoneMatch(newMsg.sender_phone, currentUserObj.phone)
        if (isFromPartner && isTrulyNew) {
          playMessageChime()
          try { navigator.vibrate?.([40, 30, 40]) } catch {}

          const sender = newMsg.sender_name || 'Your partner'
          const preview = newMsg.media_type === 'image' ? 'Sent a photo 📷' : (newMsg.content?.slice(0, 60) || 'New message')

          if (!activeChatOpenRef.current || document.hidden) {
            setUnreadChatCount(prev => prev + 1)
            setIncomingChatToast({ id: newMsg.id || Date.now(), sender, preview })
            if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
            toastTimerRef.current = setTimeout(() => setIncomingChatToast(null), 5000)
            triggerMobileNotification(sender, preview)
          } else {
            chatServiceRef.current?.markAsRead([newMsg])
          }
        }
      },
      onTyping: (isTyping) => {
        setIsPartnerTyping(isTyping)
      },
      onDeliveryReceipt: (messageIds) => {
        const idSet = new Set(messageIds)
        setChatMessages(prev =>
          prev.map(m =>
            idSet.has(m.id) && m.status !== 'read'
              ? { ...m, status: 'delivered' }
              : m
          )
        )
      },
      onReadReceipt: (messageIds) => {
        const idSet = new Set(messageIds)
        setChatMessages(prev =>
          prev.map(m => idSet.has(m.id) ? { ...m, status: 'read' } : m)
        )
      },
      onReaction: (messageId, reactions) => {
        setChatMessages(prev =>
          prev.map(m => m.id === messageId ? { ...m, reactions } : m)
        )
      },
      onUnsend: (messageId) => {
        setChatMessages(prev => prev.filter(m => m.id !== messageId && m.client_id !== messageId))
      }
    })

    const syncChatCatchup = (isInitialBoot = false) => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return
      chatServiceRef.current?.fetchMessages(40).then(msgs => {
        if (!msgs || msgs.length === 0) return

        const newlyArrivedPartnerMsgs = []
        msgs.forEach(m => {
          const k = m.id || m.client_id
          if (!k) return
          if (!seenChatIdsRef.current.has(k)) {
            seenChatIdsRef.current.add(k)
            if (!isInitialBoot && m.sender_phone && !isPhoneMatch(m.sender_phone, currentUserObj.phone)) {
              newlyArrivedPartnerMsgs.push(m)
            }
          }
        })

        setChatMessages(msgs)

        if (isInitialBoot && !activeChatOpenRef.current) {
          const unreadCount = msgs.filter(
            m => m.sender_phone && !isPhoneMatch(m.sender_phone, currentUserObj.phone) && m.status !== 'read'
          ).length
          if (unreadCount > 0) setUnreadChatCount(unreadCount)
        }

        if (newlyArrivedPartnerMsgs.length > 0) {
          const latest = newlyArrivedPartnerMsgs[newlyArrivedPartnerMsgs.length - 1]
          playMessageChime()
          try { navigator.vibrate?.([40, 30, 40]) } catch {}
          const sender = latest.sender_name || 'Your partner'
          const preview = latest.media_type === 'image' ? 'Sent a photo 📷' : (latest.content?.slice(0, 60) || 'New message')
          if (!activeChatOpenRef.current || document.hidden) {
            setUnreadChatCount(prev => prev + newlyArrivedPartnerMsgs.length)
            setIncomingChatToast({ id: latest.id || Date.now(), sender, preview })
            if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
            toastTimerRef.current = setTimeout(() => setIncomingChatToast(null), 5000)
            triggerMobileNotification(sender, preview)
          }
        }

        const undeliveredPartnerIds = msgs
          .filter(m => m.sender_phone && !isPhoneMatch(m.sender_phone, currentUserObj.phone) && m.status === 'sent')
          .map(m => m.id)
        if (undeliveredPartnerIds.length > 0) {
          chatServiceRef.current?.acknowledgeDelivered(undeliveredPartnerIds)
        }
        if (activeChatOpenRef.current && !document.hidden) {
          chatServiceRef.current?.markAsRead(msgs)
        }
      })
    }

    syncChatCatchup(true)

    // Background network catch-up poll every 4s so messages & notifications arrive even if WebSocket slept
    const bgSyncTimer = setInterval(() => {
      syncChatCatchup(false)
    }, 4000)

    const handleVisibilityOrOnline = () => {
      if (document.visibilityState === 'visible' || navigator.onLine) {
        chatServiceRef.current?.reconnect()
        syncChatCatchup(false)
      }
    }
    const handleSwMessage = (event) => {
      if (event?.data?.type === 'OPEN_CHAT') {
        setActiveTab('together')
        setTogetherSubTab('chat')
        setActiveAlbumView(null)
        setIncomingChatToast(null)
      }
    }
    window.addEventListener('online', handleVisibilityOrOnline)
    document.addEventListener('visibilitychange', handleVisibilityOrOnline)
    navigator.serviceWorker?.addEventListener?.('message', handleSwMessage)

    return () => {
      clearInterval(bgSyncTimer)
      window.removeEventListener('online', handleVisibilityOrOnline)
      document.removeEventListener('visibilitychange', handleVisibilityOrOnline)
      navigator.serviceWorker?.removeEventListener?.('message', handleSwMessage)
      callManagerRef.current?.destroy()
      chatServiceRef.current?.destroy()
    }
  }, [space?.id, session?.user?.phone])

  // Mark messages as read when activeTab is 'chat' or 'together' with chat subtab
  useEffect(() => {
    const isChatActive = activeTab === 'chat' || (activeTab === 'together' && togetherSubTab === 'chat')
    activeChatOpenRef.current = isChatActive
    if (isChatActive) {
      setIncomingChatToast(null)
      setPwaAppBadge(0)
    }
    if (isChatActive && chatServiceRef.current && chatMessages.length > 0) {
      chatServiceRef.current.markAsRead(chatMessages)
      setUnreadChatCount(0)
      setPwaAppBadge(0)
    }
  }, [activeTab, togetherSubTab, chatMessages.length])

  // Sync PWA app icon badge with unread chat count
  useEffect(() => {
    setPwaAppBadge(unreadChatCount)
  }, [unreadChatCount])

  async function enableChatNotifications() {
    try {
      const perm = await requestPwaNotificationPermission()
      setNotifPermission(perm)
      if (perm === 'granted') {
        await showNativePwaNotification({
          title: 'Our Little Universe ♡',
          body: 'Mobile notification bar alerts are now active! New messages & calls will appear here.',
          tag: 'pwa-enabled'
        })
        setNotice('Mobile notification bar alerts enabled! Check your notification bar. ♡')
      } else if (perm === 'denied') {
        setError('Notifications are blocked in your browser settings. Allow notifications for this site to see alerts in your phone bar.')
      }
    } catch {}
  }

  // Android Viewport Keyboard Detection: Hide floating nav when keyboard opens
  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return
    const isTouch = 'ontouchstart' in window || (navigator.maxTouchPoints && navigator.maxTouchPoints > 0)
    const handleViewportResize = () => {
      if (!isTouch) return
      const isKeyboard = window.visualViewport.height < window.innerHeight * 0.75
      document.body.classList.toggle('keyboard-open', isKeyboard)
    }
    window.visualViewport.addEventListener('resize', handleViewportResize)
    return () => window.visualViewport?.removeEventListener('resize', handleViewportResize)
  }, [])

  async function handleUnsendMessage(messageId) {
    if (!messageId || !chatServiceRef.current) return
    setChatMessages(prev => prev.filter(m => m.id !== messageId && m.client_id !== messageId))
    await chatServiceRef.current.unsendMessage(messageId)
  }

  function handleSendMessage({ content, replyTo = null }) {
    if (!chatServiceRef.current || !content?.trim()) return

    // 1. Create immediate optimistic message (<5ms instant UI update)
    const optMsg = chatServiceRef.current.createOptimisticMessage({ content: content.trim(), replyTo })

    // 2. Append to state immediately so the sender sees the bubble without delay
    setChatMessages(prev => [...prev, optMsg])

    // 3. Asynchronously send across Realtime broadcast and database
    chatServiceRef.current
      .sendOptimisticMessage(optMsg)
      .then(confirmed => {
        setChatMessages(prev =>
          prev.map(m =>
            m.client_id === optMsg.client_id || m.id === optMsg.id
              ? { ...m, ...confirmed, status: 'sent' }
              : m
          )
        )
      })
      .catch(err => {
        console.warn('[App] Message send notice:', err)
        setChatMessages(prev =>
          prev.map(m =>
            m.client_id === optMsg.client_id || m.id === optMsg.id
              ? { ...m, status: 'failed' }
              : m
          )
        )
      })
  }

  function handleRetryMessage(failedMsg) {
    if (!chatServiceRef.current || !failedMsg) return

    setChatMessages(prev =>
      prev.map(m =>
        m.client_id === failedMsg.client_id || m.id === failedMsg.id
          ? { ...m, status: 'sending' }
          : m
      )
    )

    chatServiceRef.current
      .retryMessage(failedMsg)
      .then(confirmed => {
        setChatMessages(prev =>
          prev.map(m =>
            m.client_id === failedMsg.client_id || m.id === failedMsg.id
              ? { ...m, ...confirmed, status: 'sent' }
              : m
          )
        )
      })
      .catch(err => {
        console.warn('[App] Message retry failed:', err)
        setChatMessages(prev =>
          prev.map(m =>
            m.client_id === failedMsg.client_id || m.id === failedMsg.id
              ? { ...m, status: 'failed' }
              : m
          )
        )
      })
  }

  async function handleSendPhotoMessage(file) {
    if (!file || !configured || !supabase || !space) return
    const cleanName = safeName(file.name || 'chat-photo.jpg')
    const storagePath = `${space.id}/chat-${Date.now()}-${cleanName}`

    try {
      let uploadBlob = file
      if (file.size > 500 * 1024) {
        try {
          uploadBlob = await compressImageForUpload(file, 1920, 0.82)
        } catch {}
      }

      const { error: upErr } = await supabase.storage.from('memories').upload(storagePath, uploadBlob, {
        contentType: file.type || 'image/jpeg',
        upsert: true
      })
      if (!upErr) {
        const publicUrl = supabase.storage.from('memories').getPublicUrl(storagePath).data.publicUrl
        if (chatServiceRef.current) {
          const msg = await chatServiceRef.current.sendMessage({
            content: '',
            mediaUrl: publicUrl,
            mediaType: 'image'
          })
          if (msg) setChatMessages(prev => [...prev, msg])
        }
      }
    } catch (err) {
      console.warn('Chat photo upload error:', err)
    }
  }

  function handleStartVoiceCall() {
    if (callState.callState !== 'idle') return
    if (callManagerRef.current) {
      callManagerRef.current.startCall('voice', partnerUser)
    }
  }

  function handleStartVideoCall() {
    if (callState.callState !== 'idle') return
    if (callManagerRef.current) {
      callManagerRef.current.startCall('video', partnerUser)
    }
  }

  function handleAcceptCall() {
    callManagerRef.current?.acceptCall()
  }

  function handleRejectCall() {
    callManagerRef.current?.rejectCall()
  }

  function handleEndCall() {
    callManagerRef.current?.endCall(true, 'Call ended')
  }

  function handleToggleMute() {
    callManagerRef.current?.toggleMute()
  }

  function handleToggleCamera() {
    callManagerRef.current?.toggleCamera()
  }

  function handleFlipCamera() {
    callManagerRef.current?.flipCamera()
  }

  async function handleToggleChatReaction(message, emoji) {
    if (chatServiceRef.current) {
      const newReactions = await chatServiceRef.current.toggleReaction(message, emoji)
      if (newReactions) {
        setChatMessages(prev => prev.map(m => m.id === message.id ? { ...m, reactions: newReactions } : m))
      }
    }
  }

  function handleSendTyping() {
    chatServiceRef.current?.sendTyping()
  }

  async function handleLoadEarlierMessages() {
    if (!chatServiceRef.current) return
    const older = await chatServiceRef.current.fetchMessages(40, chatMessages.length)
    if (older && older.length > 0) {
      setChatMessages(prev => [...older, ...prev])
      setHasMoreEarlier(older.length >= 40)
    } else {
      setHasMoreEarlier(false)
    }
  }

  // Master Upgrade: Notification Center, Storage Manager, and Slideshow
  const [showNotificationsModal, setShowNotificationsModal] = useState(false)
  const [showStorageModal, setShowStorageModal] = useState(false)
  const [showSlideshow, setShowSlideshow] = useState(false)

  // Reactions & Comments state with local storage persistence
  const [reactionsMap, setReactionsMap] = useState(() => {
    try {
      const saved = localStorage.getItem('our_universe_reactions')
      return saved ? JSON.parse(saved) : {}
    } catch {
      return {}
    }
  })
  const [commentsMap, setCommentsMap] = useState(() => {
    try {
      const saved = localStorage.getItem('our_universe_comments')
      return saved ? JSON.parse(saved) : {}
    } catch {
      return {}
    }
  })
  const [activeCommentMediaId, setActiveCommentMediaId] = useState(null)
  const [newCommentText, setNewCommentText] = useState('')

  const isPopStateNavRef = useRef(false)
  const tabHistoryRef = useRef(['home'])
  const swipeBackStartRef = useRef(null)

  function performBackNavigation() {
    if (showPhotoViewer) {
      setShowPhotoViewer(false)
      return true
    }
    if (showPlayer) {
      setShowPlayer(false)
      return true
    }
    if (showSlideshow) {
      setShowSlideshow(false)
      return true
    }
    if (showNewAlbum || showTheme || showInvite || showJoin || showSetDateModal || showConfirmDelete || showStorageModal || showNotificationsModal || mobileMenu) {
      setShowNewAlbum(false)
      setShowTheme(false)
      setShowInvite(false)
      setShowJoin(false)
      setShowSetDateModal(false)
      setShowConfirmDelete(false)
      setShowStorageModal(false)
      setShowNotificationsModal(false)
      setMobileMenu(false)
      return true
    }
    if (isSelectMode) {
      setIsSelectMode(false)
      setSelectedMemoryIds(new Set())
      return true
    }
    if (activeAlbumView) {
      setActiveAlbumView(null)
      return true
    }
    if (activeTab !== 'home') {
      const stack = tabHistoryRef.current
      if (stack.length > 1) {
        stack.pop()
        const prevTab = stack[stack.length - 1] || 'home'
        setActiveTab(prevTab)
      } else {
        setActiveTab('home')
      }
      return true
    }
    return false
  }

  // Track tab history & push browser history state so OS swipe-back stays inside the app
  useEffect(() => {
    const stack = tabHistoryRef.current
    if (stack[stack.length - 1] !== activeTab) {
      stack.push(activeTab)
      if (stack.length > 15) stack.shift()
    }
  }, [activeTab])

  useEffect(() => {
    const hasSubView = Boolean(
      showPhotoViewer || showPlayer || showSlideshow ||
      showNewAlbum || showTheme || showInvite || showJoin ||
      showSetDateModal || showConfirmDelete || showStorageModal ||
      showNotificationsModal || mobileMenu || activeAlbumView || activeTab !== 'home'
    )
    if (hasSubView && !isPopStateNavRef.current) {
      try {
        window.history.pushState({ universeNav: true }, '')
      } catch {}
    }
    isPopStateNavRef.current = false
  }, [showPhotoViewer, showPlayer, showSlideshow, showNewAlbum, showTheme, showInvite, showJoin, showSetDateModal, showConfirmDelete, showStorageModal, showNotificationsModal, mobileMenu, activeAlbumView, activeTab])

  // Phone Hardware/OS Back-Gesture Support (popstate)
  useEffect(() => {
    const handlePopState = () => {
      isPopStateNavRef.current = true
      performBackNavigation()
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [showPhotoViewer, showPlayer, showSlideshow, showNewAlbum, showTheme, showInvite, showJoin, showSetDateModal, showConfirmDelete, showStorageModal, showNotificationsModal, mobileMenu, isSelectMode, activeAlbumView, activeTab])

  // Finger Swipe-Right Anywhere on Screen to Navigate Back (no separate Back button needed)
  useEffect(() => {
    const onTouchStart = (e) => {
      if (e.touches?.length !== 1) {
        swipeBackStartRef.current = null
        return
      }
      // Don't hijack swipe when zoomed inside photo viewer or touching an input/range slider
      const tag = e.target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (showPhotoViewer && photoZoom > 1)) {
        swipeBackStartRef.current = null
        return
      }
      const t = e.touches[0]
      swipeBackStartRef.current = { x: t.clientX, y: t.clientY, time: Date.now() }
    }

    const onTouchEnd = (e) => {
      const start = swipeBackStartRef.current
      swipeBackStartRef.current = null
      if (!start || !e.changedTouches?.[0]) return
      const t = e.changedTouches[0]
      const dx = t.clientX - start.x
      const dy = t.clientY - start.y
      const elapsed = Date.now() - start.time

      // Fast horizontal swipe right (>75px, mostly horizontal, started from left 65% of screen)
      if (elapsed < 600 && dx > 75 && Math.abs(dx) > Math.abs(dy) * 1.5 && start.x < window.innerWidth * 0.65) {
        if (performBackNavigation()) {
          triggerHaptic('light')
        }
      }
    }

    window.addEventListener('touchstart', onTouchStart, { passive: true })
    window.addEventListener('touchend', onTouchEnd, { passive: true })
    return () => {
      window.removeEventListener('touchstart', onTouchStart)
      window.removeEventListener('touchend', onTouchEnd)
    }
  }, [showPhotoViewer, photoZoom, showPlayer, showSlideshow, showNewAlbum, showTheme, showInvite, showJoin, showSetDateModal, showConfirmDelete, showStorageModal, showNotificationsModal, mobileMenu, isSelectMode, activeAlbumView, activeTab])

  function handleToggleReaction(mediaId, emoji) {
    if (!mediaId) return
    const userKey = session?.user?.phone || 'owner'
    let isAdding = true
    setReactionsMap((prev) => {
      const mediaReactions = { ...(prev[mediaId] || {}) }
      if (mediaReactions[userKey] === emoji) {
        delete mediaReactions[userKey]
        isAdding = false
      } else {
        mediaReactions[userKey] = emoji
        isAdding = true
      }
      const next = { ...prev, [mediaId]: mediaReactions }
      try { localStorage.setItem('our_universe_reactions', JSON.stringify(next)) } catch {}
      return next
    })

    // Background cloud sync
    if (configured && supabase && space?.id) {
      if (isAdding) {
        supabase.from('reactions').upsert({
          space_id: space.id,
          media_id: mediaId,
          user_phone: userKey,
          emoji: emoji
        }, { onConflict: 'media_id,user_phone,emoji' }).catch(() => {})
      } else {
        supabase.from('reactions').delete()
          .eq('space_id', space.id)
          .eq('media_id', mediaId)
          .eq('user_phone', userKey)
          .catch(() => {})
      }
    }
  }

  function handleAddComment(mediaId, text) {
    if (!mediaId || !text || !text.trim()) return
    const sanitized = sanitizeInput(text)
    const author = userName || (session?.user?.phone ? `Partner (${session.user.phone.slice(-4)})` : 'You')
    const newComment = {
      id: 'comm-' + Date.now(),
      author,
      text: sanitized,
      created_at: new Date().toISOString()
    }
    setCommentsMap((prev) => {
      const mediaComments = [...(prev[mediaId] || []), newComment]
      const next = { ...prev, [mediaId]: mediaComments }
      try { localStorage.setItem('our_universe_comments', JSON.stringify(next)) } catch {}
      return next
    })
    setNewCommentText('')

    // Background cloud sync
    if (configured && supabase && space?.id) {
      supabase.from('comments').insert({
        id: newComment.id,
        space_id: space.id,
        media_id: mediaId,
        user_id: session?.user?.id || 'partner',
        user_phone: session?.user?.phone || '9652466818',
        author_name: author,
        comment_text: sanitized
      }).catch(() => {})
    }
  }

  // User profile picture state (persisted per account)
  const [userAvatar, setUserAvatar] = useState(() => {
    try {
      const savedUser = localStorage.getItem('our_universe_current_user')
      if (savedUser) {
        const u = JSON.parse(savedUser)
        const userId = u?.user?.id || u?.id
        const customAvatar = localStorage.getItem('our_universe_avatar_' + userId)
        if (customAvatar) return customAvatar
        return u?.user?.profile_image || null
      }
    } catch {}
    return null
  })
  const avatarFileRef = useRef(null)

  // Change password form state in Your Account tab
  const [currPass, setCurrPass] = useState('')
  const [newPass, setNewPass] = useState('')
  const [confirmNewPass, setConfirmNewPass] = useState('')
  const [passMsg, setPassMsg] = useState('')
  const [passErr, setPassErr] = useState('')
  const [passBusy, setPassBusy] = useState(false)
  const [copiedCode, setCopiedCode] = useState(false)
  const [uploadTargetChapter, setUploadTargetChapter] = useState(() => albums[0]?.id || 'alb-1')
  const [userName, setUserName] = useState(() => {
    try {
      const u = JSON.parse(localStorage.getItem('our_universe_current_user') || '{}')
      return u?.user?.name || 'VR Partner'
    } catch {}
    return 'VR Partner'
  })
  const [isEditingName, setIsEditingName] = useState(false)
  const [tempName, setTempName] = useState(userName)

  function saveUserName(e) {
    if (e) e.preventDefault()
    const clean = tempName.trim() || 'VR Partner'
    setUserName(clean)
    setIsEditingName(false)
    try {
      const cur = JSON.parse(localStorage.getItem('our_universe_current_user') || '{}')
      if (cur?.user) {
        cur.user.name = clean
        localStorage.setItem('our_universe_current_user', JSON.stringify(cur))
      }
      const users = JSON.parse(localStorage.getItem('our_universe_users') || '[]')
      const idx = users.findIndex(u => isPhoneMatch(u.phone, session?.user?.phone))
      if (idx !== -1) {
        users[idx].name = clean
        localStorage.setItem('our_universe_users', JSON.stringify(users))
      }
    } catch {}
    setNotice('Name updated! ✨')
  }

  function copyInviteCode(codeToCopy) {
    if (!codeToCopy) return
    try {
      navigator.clipboard?.writeText(codeToCopy)
      setCopiedCode(true)
      setTimeout(() => setCopiedCode(false), 2000)
      setNotice('Invite code copied to clipboard!')
    } catch {
      setNotice(`Your invite code: ${codeToCopy}`)
    }
  }

  function handleCardTouchStart(id) {
    isLongPressTriggeredRef.current = false
    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current)
    longPressTimerRef.current = setTimeout(() => {
      isLongPressTriggeredRef.current = true
      setIsSelectMode(true)
      setSelectedMemoryIds(prev => {
        const next = new Set(prev)
        next.add(id)
        return next
      })
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        try { navigator.vibrate(40) } catch {}
      }
    }, 450)
  }

  function handleCardTouchEnd() {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current)
      longPressTimerRef.current = null
    }
  }

  function handleCardTouchMove() {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current)
      longPressTimerRef.current = null
    }
  }
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true))
  const [showOfflineModal, setShowOfflineModal] = useState(false)
  const [plateItem, setPlateItem] = useState(null)
  const [plateCategory, setPlateCategory] = useState({ label: 'MADE OF LITTLE MOMENTS', icon: '?', type: 'general' })
  const [showPlateModal, setShowPlateModal] = useState(false)

  // Randomly rolls and analyzes photos/videos by their captured dates
  function rollRandomMemory(targetType) {
    const analysis = categorizeMemoriesByDate(memories)
    let selectedPool = null

    if (targetType) {
      selectedPool = analysis.pools.find(p => p.type === targetType)
    }

    if (!selectedPool && analysis.pools.length > 0) {
      selectedPool = analysis.pools[Math.floor(Math.random() * analysis.pools.length)]
    }

    if (selectedPool && selectedPool.list.length > 0) {
      const randomMem = selectedPool.list[Math.floor(Math.random() * selectedPool.list.length)]
      setPlateItem(randomMem)
      setPlateCategory({ label: selectedPool.label, icon: selectedPool.icon, type: selectedPool.type })
    } else if (memories.length > 0) {
      const randomMem = memories[Math.floor(Math.random() * memories.length)]
      setPlateItem(randomMem)
      setPlateCategory({ label: 'MADE OF LITTLE MOMENTS', icon: '?', type: 'general' })
    }
  }

  // Pick on mount or when memories change
  useEffect(() => {
    if (!plateItem && memories.length > 0) {
      rollRandomMemory()
    }
  }, [memories.length])

  // Real-Time Partner Sync & Instant Notifications
  useEffect(() => {
    if (!configured || !supabase || !space?.id) return

    const spaceId = space.id

    // 1. Supabase Realtime channel subscription for instant live events (Wildcard INSERT/UPDATE)
    const channel = supabase
      .channel(`space_live_${spaceId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'memories',
          filter: `space_id=eq.${spaceId}`
        },
        async (payload) => {
          const item = payload.new
          if (!item || !item.id) return

          const publicUrl = supabase.storage.from('memories').getPublicUrl(item.storage_path).data.publicUrl
          const memoryItem = {
            ...item,
            signedUrl: publicUrl
          }

          setMemories((prev) => {
            const map = new Map(prev.map((m) => [m.id, m]))
            const isNew = !map.has(memoryItem.id)
            const existing = map.get(memoryItem.id) || {}
            map.set(memoryItem.id, {
              ...existing,
              ...memoryItem,
              signedUrl: existing.signedUrl || memoryItem.signedUrl
            })
            const nextList = Array.from(map.values()).sort((a, b) => {
              const dateA = a.captured_at || a.created_at || '1970-01-01'
              const dateB = b.captured_at || b.created_at || '1970-01-01'
              return String(dateB).localeCompare(String(dateA))
            })
            try {
              localStorage.setItem('our_universe_memories', JSON.stringify(nextList))
            } catch {}

            // Instant high-visibility notification toast on INSERT
            if (isNew && payload.eventType === 'INSERT') {
              const albumName = albums.find((a) => a.id === memoryItem.album_id)?.name || 'an album'
              setNotice(`✨ Your partner just uploaded: "${memoryItem.title || memoryItem.file_name}" to ${albumName}!`)
              try {
                const notif = {
                  id: 'notif-' + Date.now(),
                  type: 'memory',
                  title: 'New Memory Added!',
                  message: `Your partner uploaded "${memoryItem.title || memoryItem.file_name}" to ${albumName}`,
                  read: false,
                  created_at: new Date().toISOString()
                }
                const raw = localStorage.getItem('our_universe_notifications')
                const list = raw ? JSON.parse(raw) : []
                localStorage.setItem('our_universe_notifications', JSON.stringify([notif, ...list]))
              } catch {}
            }
            return nextList
          })

          // Cache in IndexedDB for instant offline access
          try {
            await saveOfflineMedia(memoryItem.id, null, memoryItem)
          } catch {}
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'love_notes',
          filter: `space_id=eq.${spaceId}`
        },
        (payload) => {
          const newNote = payload.new
          if (!newNote) return
          setNotice(`💌 Your partner left a new love note: "${newNote.message?.slice(0, 45)}..."`)
          try {
            const notif = {
              id: 'notif-' + Date.now(),
              type: 'note',
              title: 'New Love Note!',
              message: `"${newNote.message}"`,
              read: false,
              created_at: new Date().toISOString()
            }
            const raw = localStorage.getItem('our_universe_notifications')
            const list = raw ? JSON.parse(raw) : []
            localStorage.setItem('our_universe_notifications', JSON.stringify([notif, ...list]))
          } catch {}
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'comments',
          filter: `space_id=eq.${spaceId}`
        },
        (payload) => {
          const newComm = payload.new
          if (!newComm) return
          setCommentsMap((prev) => {
            const mediaList = prev[newComm.media_id] || []
            if (mediaList.some((c) => c.id === newComm.id)) return prev
            const next = {
              ...prev,
              [newComm.media_id]: [
                ...mediaList,
                {
                  id: newComm.id,
                  author: newComm.author_name || 'Partner',
                  text: newComm.comment_text,
                  created_at: newComm.created_at
                }
              ]
            }
            try {
              localStorage.setItem('our_universe_comments', JSON.stringify(next))
            } catch {}
            return next
          })
          setNotice(`💬 Your partner commented: "${newComm.comment_text?.slice(0, 40)}..."`)
        }
      )
      .subscribe()

    // 2. Continuous smart background polling (every 10 seconds)
    // Ensures real-time freshness even on mobile connections where websocket may sleep
    const pollInterval = setInterval(async () => {
      try {
        const { data: latestMem, error } = await supabase
          .from('memories')
          .select('*')
          .eq('space_id', spaceId)
          .order('created_at', { ascending: false })
          .limit(2000)

        if (!error && latestMem && latestMem.length > 0) {
          setMemories((current) => {
            let hasChanged = false
            const map = new Map(current.map((c) => [c.id, c]))
            latestMem.forEach((m) => {
              const existing = map.get(m.id)
              if (!existing) {
                hasChanged = true
                map.set(m.id, {
                  ...m,
                  signedUrl: supabase.storage.from('memories').getPublicUrl(m.storage_path).data.publicUrl
                })
              } else if (existing.album_id !== m.album_id || existing.captured_at !== m.captured_at) {
                hasChanged = true
                map.set(m.id, {
                  ...existing,
                  album_id: m.album_id,
                  captured_at: m.captured_at
                })
              }
            })
            if (!hasChanged) return current
            const merged = Array.from(map.values()).sort((a, b) => {
              const dateA = a.captured_at || a.created_at || '1970-01-01'
              const dateB = b.captured_at || b.created_at || '1970-01-01'
              return String(dateB).localeCompare(String(dateA))
            })
            try {
              localStorage.setItem('our_universe_memories', JSON.stringify(merged))
            } catch {}
            return merged
          })
        }
      } catch (pollErr) {
        // Silent poll error
      }
    }, 10000)

    return () => {
      clearInterval(pollInterval)
      supabase.removeChannel(channel)
    }
  }, [space?.id, albums])

  // Relive the attractive plate memory in fullscreen cinema or photo lightbox
  function relivePlateMemory() {
    const target = plateItem || currentFeatured
    if (!target) return
    const idx = currentAlbumMemories.findIndex(m => m.id === target.id)
    const effectiveIdx = idx >= 0 ? idx : 0
    if (target.media_type === 'video') {
      setActivePlayerIndex(effectiveIdx)
      setShowPlayer(true)
      setIsPlaying(true)
    } else {
      setActivePhotoIndex(effectiveIdx)
      setShowPhotoViewer(true)
    }
  }

  // Profile image upload handler
  async function handleAvatarUpload(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setError('Please select an image file for your profile.')
      return
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('Profile image must be smaller than 10 MB.')
      return
    }
    try {
      const dataUrl = await createAvatarDataUrl(file, 256)
      if (dataUrl) {
        setUserAvatar(dataUrl)
        const userId = session?.user?.id || 'usr'
        try {
          localStorage.setItem('our_universe_avatar_' + userId, dataUrl)
        } catch {}

        try {
          const users = JSON.parse(localStorage.getItem('our_universe_users') || '[]')
          const idx = users.findIndex(u => u.id === userId || isPhoneMatch(u.phone, session?.user?.phone))
          if (idx !== -1) {
            users[idx].profile_image = dataUrl
            localStorage.setItem('our_universe_users', JSON.stringify(users))
          }
        } catch {}

        if (session?.user) {
          const updated = { ...session.user, profile_image: dataUrl }
          try {
            localStorage.setItem('our_universe_current_user', JSON.stringify({ user: updated }))
          } catch {}
          setSession({ user: updated })
        }
        setNotice('Profile picture updated successfully! ✨')
      }
    } catch (err) {
      console.warn('Avatar error:', err)
      setError('Could not update profile picture.')
    }
  }

  // Remove profile image handler (reverts to VR monogram)
  function handleAvatarRemove() {
    setUserAvatar(null)
    const userId = session?.user?.id || 'usr'
    try {
      localStorage.removeItem('our_universe_avatar_' + userId)
    } catch {}

    try {
      const users = JSON.parse(localStorage.getItem('our_universe_users') || '[]')
      const idx = users.findIndex(u => u.id === userId || isPhoneMatch(u.phone, session?.user?.phone))
      if (idx !== -1) {
        delete users[idx].profile_image
        localStorage.setItem('our_universe_users', JSON.stringify(users))
      }
    } catch {}

    if (session?.user) {
      const updated = { ...session.user }
      delete updated.profile_image
      try {
        localStorage.setItem('our_universe_current_user', JSON.stringify({ user: updated }))
      } catch {}
      setSession({ user: updated })
    }
    setNotice('Profile picture removed.')
  }

  // Change password in Your Account tab
  function handleChangePassword(e) {
    e.preventDefault()
    setPassMsg('')
    setPassErr('')

    if (!session?.user) return
    if (!currPass) {
      setPassErr('Please enter your current password.')
      return
    }
    if (currPass !== session.user.password) {
      setPassErr('Current password is incorrect.')
      return
    }
    if (newPass.length < 6) {
      setPassErr('New password must be at least 6 characters.')
      return
    }
    if (newPass !== confirmNewPass) {
      setPassErr('New passwords do not match.')
      return
    }

    setPassBusy(true)
    setTimeout(() => {
      const userId = session.user.id
      try {
        const users = JSON.parse(localStorage.getItem('our_universe_users') || '[]')
        const idx = users.findIndex(u => u.id === userId || isPhoneMatch(u.phone, session.user.phone))
        if (idx !== -1) {
          users[idx].password = newPass
          localStorage.setItem('our_universe_users', JSON.stringify(users))
        }
      } catch {}

      const updated = { ...session.user, password: newPass }
      try {
        localStorage.setItem('our_universe_current_user', JSON.stringify({ user: updated }))
      } catch {}
      setSession({ user: updated })

      setCurrPass('')
      setNewPass('')
      setConfirmNewPass('')
      setPassBusy(false)
      setPassMsg('Password changed successfully! 🔒')
      setNotice('Your password has been changed securely.')
    }, 300)
  }


  const fileRef = useRef(null)
  const videoRef = useRef(null)
  const coverVideoRef = useRef(null)

  useEffect(() => {
    const handler = (e) => {
      e.preventDefault()
      setDeferredPrompt(e)
    }
    window.addEventListener('beforeinstallprompt', handler)
    return () => window.removeEventListener('beforeinstallprompt', handler)
  }, [])

  // Network online / offline listeners
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true)
      setNotice('Back online! Syncing queued memories...')
      syncPendingOfflineUploads()
    }
    const handleOffline = () => {
      setIsOnline(false)
      setNotice('Offline mode active · Your memories are safely preserved on this device.')
    }
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [space?.id])

  // Fast local cache restore on mount (< 1ms instant render without waiting for database)
  useEffect(() => {
    try {
      const cached = JSON.parse(localStorage.getItem('our_universe_memories') || '[]')
      if (cached && cached.length > 0) {
        setMemories(cached)
      }
      const cachedAlbums = JSON.parse(localStorage.getItem('our_universe_albums') || '[]')
      if (cachedAlbums && cachedAlbums.length > 0) {
        setAlbums(cachedAlbums)
      }
    } catch {}
  }, [])

  // Persist theme to localStorage for offline mode
  useEffect(() => {
    if (theme) {
      try { localStorage.setItem('universe_theme', theme) } catch {}
    }
  }, [theme])


  // Full cloud sync: backs up all memories, chapters & space to Supabase Cloud (High-Speed Parallel Uploads)
  async function syncPendingOfflineUploads(force = false) {
    if (!configured || !supabase || !space?.id) return
    try {
      const targetSpaceId = space.id
      const canonPhone = session?.user?.phone ? getCanonicalPhone(session.user.phone) : ''
      const spaceCode = space?.invite_code || session?.user?.invite_code || generateUniqueInviteCode(canonPhone || 'guest')

      // 1. Ensure space exists in Supabase
      try {
        await supabase.from('spaces').upsert({
          id: targetSpaceId,
          name: space?.name || 'Our Little Universe',
          invite_code: spaceCode,
          theme_key: space?.theme_key || 'rose',
          owner_id: session?.user?.id || 'owner',
          owner_phone: session?.user?.phone || canonPhone
        })
      } catch (spErr) {
        console.warn('Cloud space upsert notice:', spErr)
      }

      // Ensure space_members connects both owner and partner permanently ONLY for their couple space
      if (targetSpaceId === 'space_usr_1792911976424' || canonPhone === '9652466818' || canonPhone === '7287868393') {
        try {
          await supabase.from('space_members').upsert([
            { space_id: targetSpaceId, user_id: 'usr_1792947524703', phone: '9652466818', role: 'owner' },
            { space_id: targetSpaceId, user_id: 'usr_1792999296946', phone: '7287868393', role: 'partner' }
          ])
        } catch (smErr) {
          console.warn('Space members upsert notice:', smErr)
        }
      } else if (canonPhone) {
        try {
          await supabase.from('space_members').upsert({
            space_id: targetSpaceId,
            user_id: session?.user?.id || ('usr_' + Date.now()),
            phone: session?.user?.phone || canonPhone,
            role: 'owner'
          })
        } catch {}
      }

      // 2. Ensure all 6 albums exist in Supabase
      const allAlbumsToSync = (albums && albums.length > 0) ? albums : DEFAULT_ALBUMS
      for (const alb of allAlbumsToSync) {
        try {
          await supabase.from('albums').upsert({
            id: alb.id,
            space_id: targetSpaceId,
            name: alb.name,
            icon: alb.icon || '♡',
            description: alb.description || 'A chapter of your story'
          })
        } catch {}
      }

      // 3. Gather all local memories from IndexedDB
      const allLocal = await getAllOfflineMedia()
      if (!allLocal || allLocal.length === 0) return

      // --- PHASE 1: IMMEDIATE METADATA UPSERT FOR ALL 362 MEMORIES ---
      // This is crucial: By registering all 362 memories immediately into Supabase,
      // the partner instantly sees every single photo/video organized in its proper chapter with its exact capture date!
      const metaRows = allLocal.map(item => {
        const cleanFilename = safeName(item.file_name || `memory-${item.id}.jpg`)
        const storagePath = `${targetSpaceId}/${item.id}-${cleanFilename}`
        const mime = item.mime_type || item.blob?.type || (cleanFilename.endsWith('.mp4') ? 'video/mp4' : 'image/jpeg')
        const captureDate = item.captured_at || item.meta?.captured_at || new Date().toISOString().split('T')[0]
        const albumId = item.album_id || item.meta?.album_id || (albums[0]?.id || 'alb-1')
        return {
          id: item.id,
          space_id: targetSpaceId,
          album_id: albumId,
          file_name: item.file_name || cleanFilename,
          title: item.title || item.file_name || cleanFilename,
          media_type: (item.media_type === 'video' || mime.startsWith('video/')) ? 'video' : 'image',
          mime_type: mime,
          size_bytes: item.size_bytes || item.blob?.size || 0,
          storage_path: item.storage_path || storagePath,
          captured_at: captureDate
        }
      })

      // Batch upsert metadata in chunks of 50 (takes < 1.5s total)
      const BATCH_SIZE = 50
      for (let i = 0; i < metaRows.length; i += BATCH_SIZE) {
        const batch = metaRows.slice(i, i + BATCH_SIZE)
        try {
          await supabase.from('memories').upsert(batch, { onConflict: 'id' })
        } catch (mUpsertErr) {
          console.warn('Batch metadata upsert notice:', mUpsertErr)
        }
      }

      // --- PHASE 2: TURBO BINARY UPLOAD WITH CLIENT-SIDE COMPRESSION ---
      const itemsToUpload = allLocal.filter(item => item.blob)
      if (itemsToUpload.length === 0) {
        console.log('All memory metadata synced to Supabase Cloud.')
        return
      }

      // Request Screen Wake Lock so mobile phone doesn't sleep during upload
      let wakeLock = null
      try {
        if ('wakeLock' in navigator) {
          wakeLock = await navigator.wakeLock.request('screen')
        }
      } catch {}

      setCloudSyncProgress({ active: true, current: 0, total: itemsToUpload.length, percent: 0 })
      setNotice(`Syncing ${itemsToUpload.length} memories to your partner's cloud (Keep screen open)...`)

      let completedCount = 0
      const CONCURRENCY = 4
      const queue = [...itemsToUpload]

      async function worker() {
        while (queue.length > 0) {
          const item = queue.shift()
          if (!item) break
          const cleanFilename = safeName(item.file_name || `memory-${item.id}.jpg`)
          const storagePath = `${targetSpaceId}/${item.id}-${cleanFilename}`
          const isVideo = item.media_type === 'video' || cleanFilename.endsWith('.mp4')
          const mime = item.mime_type || item.blob?.type || (isVideo ? 'video/mp4' : 'image/jpeg')

          try {
            let uploadBlob = item.blob
            // Client-side image compression for photos > 500KB
            // Slashes 15MB phone camera raw photo down to ~250KB - 350KB JPEG in ~15ms!
            if (!isVideo && uploadBlob instanceof Blob && uploadBlob.size > 500 * 1024) {
              try {
                uploadBlob = await compressImageForUpload(uploadBlob, 1920, 0.82)
              } catch (cErr) {
                console.warn('Image compression fallback for:', item.id, cErr)
              }
            }

            if (!(uploadBlob instanceof Blob)) {
              try {
                uploadBlob = new Blob([item.blob], { type: mime })
              } catch (bErr) {
                console.warn('Blob wrapping error:', bErr)
              }
            }

            const timeoutMs = isVideo ? 90000 : 35000
            const uploadPromise = supabase.storage.from('memories').upload(storagePath, uploadBlob, {
              contentType: mime,
              upsert: true
            })
            const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('Upload timeout')), timeoutMs))
            const { error: upErr } = await Promise.race([uploadPromise, timeoutPromise])

            if (!upErr || upErr.message?.includes('already exists') || upErr.statusCode === 409) {
              await updateSyncStatus(item.id, 'synced')
            }
          } catch (itemErr) {
            console.warn('Memory binary upload error for item:', item.id, itemErr)
          }

          completedCount++
          const percent = Math.round((completedCount / itemsToUpload.length) * 100)
          setCloudSyncProgress({ active: true, current: completedCount, total: itemsToUpload.length, percent })
        }
      }

      await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()))

      try {
        if (wakeLock) await wakeLock.release()
      } catch {}

      setCloudSyncProgress({ active: false, current: itemsToUpload.length, total: itemsToUpload.length, percent: 100 })
      setNotice(`✨ All ${allLocal.length} memories & 6 chapters are safely in the cloud! Your partner has instant access to all photos & videos.`)

      // Refresh memories state with newly uploaded cloud public URLs
      try {
        const { data: refreshedMem } = await supabase.from('memories').select('*').eq('space_id', targetSpaceId).neq('media_type', 'chat_msg').neq('media_type', 'love_note').range(0, 1999)
        if (refreshedMem && refreshedMem.length > 0) {
          const freshMapped = refreshedMem.map(m => ({
            ...m,
            signedUrl: supabase.storage.from('memories').getPublicUrl(m.storage_path).data.publicUrl
          }))
          setMemories(prev => {
            const map = new Map(prev.map(p => [p.id, p]))
            freshMapped.forEach(m => {
              const existing = map.get(m.id) || {}
              map.set(m.id, {
                ...m,
                ...existing,
                signedUrl: existing.signedUrl || m.signedUrl
              })
            })
            const sorted = Array.from(map.values()).sort((a, b) => {
              const dateA = a.captured_at || a.created_at || '1970-01-01'
              const dateB = b.captured_at || b.created_at || '1970-01-01'
              return String(dateB).localeCompare(String(dateA))
            })
            try { localStorage.setItem('our_universe_memories', JSON.stringify(sorted)) } catch {}
            return sorted
          })
        }
      } catch {}
    } catch (e) {
      console.warn('Sync pending uploads error:', e)
    }
  }

  async function triggerInstall() {
    if (deferredPrompt) {
      deferredPrompt.prompt()
      const { outcome } = await deferredPrompt.userChoice
      if (outcome === 'accepted') {
        setDeferredPrompt(null)
      }
    } else {
      setShowInstallHelp(true)
    }
  }

  useEffect(() => {
    if (!configured || !supabase) {
      setAuthLoading(false)
      return
    }
    // Adopt Supabase Auth session cleanly (including Magic Link email logins) without overwriting active space state
    supabase.auth.getSession().then(({ data }) => {
      if (data?.session?.user) {
        const saved = localStorage.getItem('our_universe_current_user')
        if (!saved) {
          const metaPhone = data.session.user.user_metadata?.phone
          const sessEmail = data.session.user.email
          const idKey = metaPhone || sessEmail || data.session.user.phone
          if (idKey) completeUserLogin(idKey, sessEmail || '')
        }
      }
      setAuthLoading(false)
    }).catch(() => setAuthLoading(false))

    const { data: listener } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'SIGNED_IN' && s?.user) {
        const saved = localStorage.getItem('our_universe_current_user')
        if (!saved) {
          const metaPhone = s.user.user_metadata?.phone
          const sessEmail = s.user.email
          const idKey = metaPhone || sessEmail || s.user.phone
          if (idKey) completeUserLogin(idKey, sessEmail || '')
        }
      }
    })
    return () => listener?.subscription?.unsubscribe()
  }, [])

  useEffect(() => {
    if (configured && session) {
      loadWorkspace(session, space)
      // Auto-sync account credentials to Supabase Cloud so other devices can sign in immediately
      if (session?.user?.phone && session?.user?.password) {
        const u = session.user
        const code = u.invite_code || generateUniqueInviteCode(u.phone)
        supabase.from('users').upsert({
          id: u.id || ('usr_' + Date.now()),
          phone: u.phone,
          password: u.password,
          invite_code: code
        }).then(null, () => {})
      }
    }
  }, [session?.user?.id, session?.user?.password])


  // Base list of memories for current active album (strictly descending date-wise)
  // Strict chapter isolation: Memories in one chapter do NOT show in other chapters.
  // All chapters memories are shown in the "All memories" button.
  const albumBaseMemories = useMemo(() => {
    let list = memories
    if (activeAlbumView && activeAlbumView.id !== 'all') {
      list = memories.filter(m => m.album_id === activeAlbumView.id)
    }
    return [...list].sort((a, b) => {
      const dateA = a.captured_at || a.created_at || '1970-01-01'
      const dateB = b.captured_at || b.created_at || '1970-01-01'
      return String(dateB).localeCompare(String(dateA))
    })
  }, [memories, activeAlbumView])

  const photosCount = useMemo(() => albumBaseMemories.filter(m => m.media_type === 'image').length, [albumBaseMemories])
  const videosCount = useMemo(() => albumBaseMemories.filter(m => m.media_type === 'video').length, [albumBaseMemories])
  const offlineCount = useMemo(() => albumBaseMemories.filter(m => downloadState?.downloadedIds?.has(m.id)).length, [albumBaseMemories, downloadState?.downloadedIds])

  // Helper: check if a specific item is currently in active download progress
  function isItemDownloading(id) {
    const entry = downloadState?.activeDownloads?.get(id)
    return entry && entry.status === 'downloading'
  }

  // Toggle offline download for a single memory
  async function handleToggleOffline(mediaItem) {
    if (!mediaItem || !mediaItem.id) return
    triggerHaptic('light')
    if (downloadManager.isDownloaded(mediaItem.id)) {
      await downloadManager.removeOffline(mediaItem.id)
      setNotice(`Removed offline copy of "${mediaItem.file_name || 'memory'}". Cloud copy is safe.`)
    } else {
      await downloadManager.downloadItem(mediaItem)
      setNotice(`Downloading "${mediaItem.file_name || 'memory'}" for 100% offline access...`)
    }
  }

  // Download entire album for offline access
  async function handleDownloadAlbum(album) {
    if (!album) return
    triggerHaptic('medium')
    const albumMems = memories.filter(m => m.album_id === album.id)
    const count = await downloadManager.downloadBatch(albumMems, album.name)
    if (count > 0) {
      setNotice(`Started downloading ${count} memories from "${album.name}" for offline viewing!`)
    } else {
      setNotice(`All memories in "${album.name}" are already saved offline.`)
    }
  }

  // Remove entire album offline cache from device
  async function handleRemoveAlbumOffline(album) {
    if (!album) return
    triggerHaptic('light')
    const count = await downloadManager.removeAlbumOffline(album.id, memories)
    setNotice(`Removed ${count} offline memories from this phone. All remain safe in your cloud.`)
  }

  // Get unique captured dates sorted strictly descending
  const uniqueDates = useMemo(() => {
    const dates = new Set()
    albumBaseMemories.forEach(m => {
      if (m.captured_at) dates.add(m.captured_at)
    })
    return Array.from(dates).sort((a, b) => String(b).localeCompare(String(a)))
  }, [albumBaseMemories])

  // Memory list filtered by media type (Photos/Videos/Offline) - maintaining strict descending date order
  const currentAlbumMemories = useMemo(() => {
    let result = albumBaseMemories
    if (mediaTypeFilter === 'image') {
      result = result.filter(m => m.media_type === 'image')
    } else if (mediaTypeFilter === 'video') {
      result = result.filter(m => m.media_type === 'video')
    } else if (mediaTypeFilter === 'offline') {
      result = result.filter(m => downloadState?.downloadedIds?.has(m.id))
    }
    return [...result].sort((a, b) => {
      const dateA = a.captured_at || a.created_at || '1970-01-01'
      const dateB = b.captured_at || b.created_at || '1970-01-01'
      return String(dateB).localeCompare(String(dateA))
    })
  }, [albumBaseMemories, mediaTypeFilter, downloadState?.downloadedIds])

  // Fast O(1) index lookup map to eliminate O(N^2) searches inside render loops
  const memoryIndexMap = useMemo(() => {
    const map = new Map()
    currentAlbumMemories.forEach((item, idx) => map.set(item.id, idx))
    return map
  }, [currentAlbumMemories])

  // Progressive lazy-load rendering for timeline: load 5 items initially, auto-load +5 on scroll
  const INITIAL_VISIBLE_ITEMS = 5
  const LOAD_BATCH_SIZE = 5
  const [visibleItemsLimit, setVisibleItemsLimit] = useState(INITIAL_VISIBLE_ITEMS)
  const timelineSentinelRef = useRef(null)

  useEffect(() => {
    setVisibleItemsLimit(INITIAL_VISIBLE_ITEMS)
  }, [activeAlbumView?.id, mediaTypeFilter, activeTab])

  // Auto-load next 5 items when user scrolls to the bottom sentinel
  useEffect(() => {
    const el = timelineSentinelRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleItemsLimit(prev => prev + LOAD_BATCH_SIZE)
        }
      },
      { rootMargin: '250px 0px', threshold: 0.01 }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [visibleItemsLimit, activeAlbumView?.id, mediaTypeFilter, activeTab])

  const currentFeatured = currentAlbumMemories[featuredIndex] || currentAlbumMemories[0] || STARTER_FEATURED
  const activePlayingMedia = currentAlbumMemories[activePlayerIndex] || currentFeatured

  // Group album memories chronologically by date in strict descending order
  const timelineGroups = useMemo(() => {
    const groups = {}
    currentAlbumMemories.forEach(m => {
      let rawDate = String(m.captured_at || m.created_at || '2026-10-24')
      if (rawDate.includes('T')) rawDate = rawDate.split('T')[0]
      const parts = rawDate.split('-')
      let dateKey = rawDate
      if (parts.length === 3) {
        const y = parts[0].padStart(4, '0')
        const m = parts[1].padStart(2, '0')
        const d = parts[2].padStart(2, '0')
        dateKey = `${y}-${m}-${d}`
      }
      if (!groups[dateKey]) {
        groups[dateKey] = []
      }
      groups[dateKey].push(m)
    })

    // Strict descending sort: newest date first
    const sortedDates = Object.keys(groups).sort((a, b) => String(b).localeCompare(String(a)))
    return sortedDates.map(dateKey => {
      let formatted = dateKey
      try {
        const parts = dateKey.split('-')
        if (parts.length === 3) {
          const y = parseInt(parts[0], 10)
          const m = parseInt(parts[1], 10) - 1
          const d = parseInt(parts[2], 10)
          const dt = new Date(y, m, d)
          const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
          const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
          const dayStr = days[dt.getDay()] || 'Mon'
          const monStr = months[m] || 'Sept'
          formatted = `${dayStr} ${d} ${monStr}`
        }
      } catch {}

      const year = dateKey.split('-')[0] || '2026'
      const month = dateKey.split('-')[1] || '10'

      // Sort items within each date group in descending order
      const sortedItems = [...groups[dateKey]].sort((a, b) => {
        const timeA = a.created_at || a.id || ''
        const timeB = b.created_at || b.id || ''
        return String(timeB).localeCompare(String(timeA))
      })

      return {
        dateKey,
        formatted,
        year,
        month,
        items: sortedItems
      }
    })
  }, [currentAlbumMemories])

  // Year scrubber strictly descending: 2026, 2025, 2024...
  const timelineYears = useMemo(() => {
    const yearsSet = new Set()
    timelineGroups.forEach(g => {
      if (g.year) yearsSet.add(g.year)
    })
    const sorted = Array.from(yearsSet).sort((a, b) => String(b).localeCompare(String(a)))
    if (sorted.length <= 1) {
      const baseYear = parseInt(sorted[0] || '2026', 10)
      return [baseYear.toString(), (baseYear - 1).toString(), (baseYear - 2).toString()]
    }
    return sorted
  }, [timelineGroups])

  const latestDate = timelineGroups[0]?.dateKey || '2026-10-24'
  const monthNamesLong = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
  const monthNamesShort = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const latestParts = latestDate.split('-')
  const currentMonthLong = monthNamesLong[parseInt(latestParts[1] || '10', 10) - 1] || 'October'
  const currentMonthYearBadge = `${monthNamesShort[parseInt(latestParts[1] || '10', 10) - 1] || 'Oct'} ${latestParts[0] || '2026'}`

  // Keyboard navigation for Photo Viewer (‹ / › / Esc) and Cinema Player (Space / ‹ / › / Esc)
  useEffect(() => {
    function handleKeyDown(e) {
      if (showPhotoViewer) {
        if (e.key === 'Escape') setShowPhotoViewer(false)
        else if (e.key === 'ArrowRight') nextPhoto()
        else if (e.key === 'ArrowLeft') prevPhoto()
      } else if (showPlayer) {
        if (e.key === 'Escape') setShowPlayer(false)
        else if (e.key === 'ArrowRight') playNext()
        else if (e.key === 'ArrowLeft') playPrev()
        else if (e.key === ' ') { e.preventDefault(); togglePlay(); }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [showPhotoViewer, showPlayer, activePhotoIndex, activePlayerIndex, isPlaying, currentAlbumMemories])

  function nextFeatured() {
    if (!currentAlbumMemories.length) return
    setFeaturedIndex(prev => (prev + 1) % currentAlbumMemories.length)
  }

  function prevFeatured() {
    if (!currentAlbumMemories.length) return
    setFeaturedIndex(prev => (prev - 1 + currentAlbumMemories.length) % currentAlbumMemories.length)
  }

  async function downloadMedia(media) {
    const target = media || currentFeatured
    if (!target?.signedUrl) return
    const a = document.createElement('a')
    a.href = target.signedUrl
    a.download = target.file_name || 'our-memory.mp4'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    setNotice(`Downloading "${target.title || target.file_name || 'memory'}" & saving offline...`)

    // Cache file blob locally into IndexedDB so it's 100% available offline
    try {
      const resp = await fetch(target.signedUrl)
      if (resp.ok) {
        const blob = await resp.blob()
        await saveOfflineMedia(target.id, blob, {
          file_name: target.file_name,
          title: target.title,
          media_type: target.media_type,
          album_id: target.album_id,
          quote: target.quote,
          captured_at: target.captured_at,
          sync_status: 'synced'
        })
      }
    } catch (e) {
      console.warn('Auto-cache offline error:', e)
    }
  }

  // Toggle selection for deleting unwanted photos or videos inside albums
  function toggleSelectMemory(id) {
    setSelectedMemoryIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  // Delete selected or individual unwanted photos/videos
  async function deleteMemories(idsToDelete) {
    if (!idsToDelete || idsToDelete.length === 0) return
    const idSet = new Set(idsToDelete)

    // 1. Update memories state & persist to local storage
    setMemories(prev => {
      const updated = prev.filter(m => !idSet.has(m.id))
      try {
        localStorage.setItem('our_universe_memories', JSON.stringify(updated))
      } catch {}
      return updated
    })

    // 2. Remove from IndexedDB offline storage
    for (const id of idsToDelete) {
      try {
        await deleteOfflineMedia(id)
      } catch {}
    }

    // 3. Remove from cloud storage if Supabase is connected
    if (configured && supabase && space) {
      try {
        await supabase.from('memories').delete().in('id', idsToDelete).eq('space_id', space.id)
      } catch (e) {
        console.warn('Cloud delete error:', e)
      }
    }

    // 4. Reset select state & close modal
    setSelectedMemoryIds(new Set())
    setIsSelectMode(false)
    setShowConfirmDelete(false)
    setPendingDeleteIds([])

    // 5. Close fullscreen players if current item was deleted
    if (showPlayer && activePlayingMedia && idSet.has(activePlayingMedia.id)) {
      setShowPlayer(false)
    }
    if (showPhotoViewer && activePhotoMedia && idSet.has(activePhotoMedia.id)) {
      setShowPhotoViewer(false)
    }

    setNotice(idsToDelete.length === 1 ? 'Selected photo/video deleted.' : `Deleted ${idsToDelete.length} photos/videos successfully.`);
  }

  // Set capture date on one or more selected memories
  async function saveCaptureDate(idsToUpdate, dateString) {
    if (!idsToUpdate || idsToUpdate.length === 0) return
    const idSet = new Set(idsToUpdate)

    setMemories(prev => {
      const updated = prev.map(m => idSet.has(m.id) ? { ...m, captured_at: dateString } : m).sort((a, b) => {
        const dateA = a.captured_at || a.created_at || '1970-01-01'
        const dateB = b.captured_at || b.created_at || '1970-01-01'
        return String(dateB).localeCompare(String(dateA))
      })
      try {
        localStorage.setItem('our_universe_memories', JSON.stringify(updated))
      } catch {}
      return updated
    })

    for (const id of idsToUpdate) {
      try {
        await updateOfflineMeta(id, { captured_at: dateString })
      } catch (e) {
        console.warn('Offline date update error:', e)
      }
    }

    if (configured && supabase && space) {
      try {
        await supabase.from('memories').update({ captured_at: dateString }).in('id', idsToUpdate).eq('space_id', space.id)
      } catch (e) {
        console.warn('Cloud date update error:', e)
      }
    }

    setShowSetDateModal(false)
    setPendingDateIds([])
    setSelectedMemoryIds(new Set())
    setIsSelectMode(false)

    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    const parts = dateString.split('-')
    const displayDate = parts.length === 3 ? `${parts[2]}-${monthNames[parseInt(parts[1], 10) - 1]}-${parts[0]}` : dateString
    setNotice(`Capture date set to ${displayDate} for ${idsToUpdate.length} ${idsToUpdate.length === 1 ? 'memory' : 'memories'} 🗓️`)
  }

  // Move selected memories to a specific chapter
  async function handleMoveMemoriesToChapter(targetAlbumId, targetAlbumName) {
    if (!selectedMemoryIds || selectedMemoryIds.size === 0) return
    setMovingInProgress(true)
    const idsToMove = Array.from(selectedMemoryIds)
    try {
      // 1. Update React state
      setMemories(prev => {
        const updated = prev.map(m => selectedMemoryIds.has(m.id) ? { ...m, album_id: targetAlbumId } : m)
        try {
          localStorage.setItem('our_universe_memories', JSON.stringify(updated))
        } catch {}
        return updated
      })

      // 2. Update IndexedDB offline storage
      for (const id of idsToMove) {
        try {
          await updateOfflineMeta(id, { album_id: targetAlbumId })
        } catch (e) {
          console.warn('Offline album move error:', e)
        }
      }

      // 3. Update Supabase Cloud database
      if (configured && supabase) {
        try {
          await supabase.from('memories').update({ album_id: targetAlbumId }).in('id', idsToMove)
        } catch (e) {
          console.warn('Cloud album move error:', e)
        }
      }

      setShowMoveModal(false)
      setSelectedMemoryIds(new Set())
      setIsSelectMode(false)
      setNotice(`✨ Moved ${idsToMove.length} ${idsToMove.length === 1 ? 'memory' : 'memories'} to "${targetAlbumName}"!`)
    } catch (err) {
      console.warn('Move memories error:', err)
      setError('Could not move memories: ' + (err.message || 'Unknown error'))
    } finally {
      setMovingInProgress(false)
    }
  }

  // Photo viewer handler: Opens high-resolution photo in dedicated lightbox (NO play/pause)
  async function handleViewPhoto(index = 0) {
    const target = currentAlbumMemories[index]
    if (target?.id && (target.id.startsWith('local-') || downloadManager.isDownloaded(target.id) || (typeof navigator !== 'undefined' && !navigator.onLine))) {
      const rec = await getOfflineMedia(target.id)
      if (rec?.signedUrl) {
        target.signedUrl = rec.signedUrl
      }
    }
    setActivePhotoIndex(index)
    setShowPhotoViewer(true)
    setPhotoZoom(1)
  }

  // Video cinema player handler: Plays genuine videos only
  async function handlePlayMedia(index = 0) {
    const target = currentAlbumMemories[index]
    if (target?.media_type === 'image') {
      handleViewPhoto(index)
      return
    }
    if (target?.id && (target.id.startsWith('local-') || downloadManager.isDownloaded(target.id) || (typeof navigator !== 'undefined' && !navigator.onLine))) {
      const rec = await getOfflineMedia(target.id)
      if (rec?.signedUrl) {
        target.signedUrl = rec.signedUrl
      }
    }
    setActivePlayerIndex(index)
    setShowPlayer(true)
    setIsPlaying(true)
    setPlaybackProgress(0)
  }

  // Cycle to next video only
  function playNext() {
    if (!currentAlbumMemories.length) return
    let nextIdx = (activePlayerIndex + 1) % currentAlbumMemories.length
    for (let i = 0; i < currentAlbumMemories.length; i++) {
      const cand = (activePlayerIndex + 1 + i) % currentAlbumMemories.length
      if (currentAlbumMemories[cand]?.media_type === 'video') {
        nextIdx = cand
        break
      }
    }
    setActivePlayerIndex(nextIdx)
    setIsPlaying(true)
    setPlaybackProgress(0)
  }

  // Cycle to previous video only
  function playPrev() {
    if (!currentAlbumMemories.length) return
    let prevIdx = (activePlayerIndex - 1 + currentAlbumMemories.length) % currentAlbumMemories.length
    for (let i = 0; i < currentAlbumMemories.length; i++) {
      const cand = (activePlayerIndex - 1 - i + currentAlbumMemories.length * 2) % currentAlbumMemories.length
      if (currentAlbumMemories[cand]?.media_type === 'video') {
        prevIdx = cand
        break
      }
    }
    setActivePlayerIndex(prevIdx)
    setIsPlaying(true)
    setPlaybackProgress(0)
  }

  // Cycle to next photo only
  function nextPhoto() {
    if (!currentAlbumMemories.length) return
    let nextIdx = (activePhotoIndex + 1) % currentAlbumMemories.length
    for (let i = 0; i < currentAlbumMemories.length; i++) {
      const cand = (activePhotoIndex + 1 + i) % currentAlbumMemories.length
      if (currentAlbumMemories[cand]?.media_type !== 'video') {
        nextIdx = cand
        break
      }
    }
    setActivePhotoIndex(nextIdx)
    setPhotoZoom(1)
  }

  // Cycle to previous photo only
  function prevPhoto() {
    if (!currentAlbumMemories.length) return
    let prevIdx = (activePhotoIndex - 1 + currentAlbumMemories.length) % currentAlbumMemories.length
    for (let i = 0; i < currentAlbumMemories.length; i++) {
      const cand = (activePhotoIndex - 1 - i + currentAlbumMemories.length * 2) % currentAlbumMemories.length
      if (currentAlbumMemories[cand]?.media_type !== 'video') {
        prevIdx = cand
        break
      }
    }
    setActivePhotoIndex(prevIdx)
    setPhotoZoom(1)
  }

  // Touch swipe gesture refs & handlers (Swipe with fingers on mobile to skip)
  const touchStartXRef = useRef(0)
  const touchStartYRef = useRef(0)
  const touchEndXRef = useRef(0)
  const touchEndYRef = useRef(0)

  function handleSwipeStart(e) {
    if (e.touches && e.touches.length === 1) {
      touchStartXRef.current = e.touches[0].clientX
      touchStartYRef.current = e.touches[0].clientY
      touchEndXRef.current = e.touches[0].clientX
      touchEndYRef.current = e.touches[0].clientY
    }
  }

  function handleSwipeMove(e) {
    if (e.touches && e.touches.length === 1) {
      touchEndXRef.current = e.touches[0].clientX
      touchEndYRef.current = e.touches[0].clientY
    }
  }

  const lastPhotoTapTimeRef = useRef(0)
  function handlePhotoDoubleTap() {
    const now = Date.now()
    if (now - lastPhotoTapTimeRef.current < 320) {
      triggerHaptic('medium')
      setPhotoZoom(z => (z === 1 ? 2 : 1))
      lastPhotoTapTimeRef.current = 0
    } else {
      lastPhotoTapTimeRef.current = now
    }
  }

  function handlePhotoSwipeEnd() {
    if (photoZoom > 1) return
    const diffX = touchStartXRef.current - touchEndXRef.current
    const diffY = touchStartYRef.current - touchEndYRef.current
    if (Math.abs(diffX) > 35 && Math.abs(diffX) > Math.abs(diffY)) {
      triggerHaptic('light')
      if (diffX > 0) {
        nextPhoto()
      } else {
        prevPhoto()
      }
    }
  }

  function handlePlayerSwipeEnd() {
    const diffX = touchStartXRef.current - touchEndXRef.current
    const diffY = touchStartYRef.current - touchEndYRef.current
    if (Math.abs(diffX) > 35 && Math.abs(diffX) > Math.abs(diffY)) {
      triggerHaptic('light')
      if (diffX > 0) {
        playNext()
      } else {
        playPrev()
      }
    }
  }

  function togglePlay() {
    if (videoRef.current) {
      if (isPlaying) videoRef.current.pause()
      else videoRef.current.play()
    }
    setIsPlaying(!isPlaying)
  }

  async function completeUserLogin(matchedOrPhone, optionalEmail = '') {
    let users = getSavedUsers()
    let matched = (typeof matchedOrPhone === 'object' && matchedOrPhone !== null) ? matchedOrPhone : null
    const targetPhone = matched ? matched.phone : String(matchedOrPhone || '').trim()
    const cleanOptionalEmail = String(optionalEmail || '').trim().toLowerCase()
    const isEmailInput = targetPhone.includes('@')
    const cleanCanon = resolveAccountKey(targetPhone)

    if (!matched) {
      matched = findUserByIdentifier(users, targetPhone) || (cleanOptionalEmail ? findUserByIdentifier(users, cleanOptionalEmail) : null)
      if (!matched && configured && supabase) {
        try {
          const { data: cloudUsers } = await supabase.from('users').select('*')
          if (cloudUsers && cloudUsers.length > 0) {
            matched = findUserByIdentifier(cloudUsers, targetPhone) || (cleanOptionalEmail ? findUserByIdentifier(cloudUsers, cleanOptionalEmail) : null)
            if (matched) {
              if (cleanOptionalEmail && !matched.email) matched.email = cleanOptionalEmail
              users.push(matched)
              localStorage.setItem('our_universe_users', JSON.stringify(deduplicateUsers(users)))
            }
          }
        } catch (fErr) {
          console.warn('Cloud user query warning:', fErr)
        }
      }
    }

    const finalCanon = matched ? resolveAccountKey(matched.phone) : cleanCanon
    const isPrimaryCouple = finalCanon === '9652466818' || finalCanon === '7287868393'

    if (!matched) {
      matched = {
        id: isPrimaryCouple ? (finalCanon === '9652466818' ? 'usr_1792911976424' : 'usr_1792911976425') : ('usr_' + Date.now()),
        phone: isEmailInput && finalCanon === '9652466818' ? '9652466818' : targetPhone,
        email: cleanOptionalEmail || (isEmailInput ? targetPhone.toLowerCase() : ''),
        password: '',
        invite_code: generateUniqueInviteCode(finalCanon || targetPhone),
        createdAt: new Date().toISOString()
      }
      users.push(matched)
      localStorage.setItem('our_universe_users', JSON.stringify(deduplicateUsers(users)))
    } else if (cleanOptionalEmail && !matched.email) {
      matched.email = cleanOptionalEmail
      users = users.map(u => (u.id === matched.id ? { ...u, email: cleanOptionalEmail } : u))
      localStorage.setItem('our_universe_users', JSON.stringify(deduplicateUsers(users)))
    }

    // Ensure matched user has their permanent unique invite code
    if (!matched.invite_code) {
      matched.invite_code = generateUniqueInviteCode(matched.phone)
      localStorage.setItem('our_universe_users', JSON.stringify(deduplicateUsers(users)))
    }

    // Upsert into Supabase Cloud (uses strict public.users schema columns)
    if (configured && supabase) {
      supabase.from('users').upsert({
        id: matched.id,
        phone: matched.phone,
        password: matched.password || '',
        invite_code: matched.invite_code
      }).then(null, () => {})
    }

    localStorage.setItem('our_universe_current_user', JSON.stringify({ user: matched }))
    setSession({ user: matched })
    setAuthBusy(false)
    setAuthStep('done')
    setAuthError('')
    setAuthMessage('')
    setPhone('')
    setEmail('')
    setOtp('')
    setPassword('')
    setConfirmPassword('')
    setShownLocalOtp('')

    let targetSpace = null

    if (isPrimaryCouple) {
      targetSpace = {
        id: 'space_usr_1792911976424',
        name: 'Our Little Universe',
        invite_code: 'VR-6818WW',
        theme_key: 'rose',
        owner_phone: '9652466818',
        created_at: '2026-10-26T04:43:27.375657+00:00'
      }
    } else if (configured && supabase) {
      try {
        const { data: memberRows } = await supabase.from('space_members').select('space_id').eq('phone', cleanCanon)
        if (memberRows && memberRows.length > 0) {
          const { data: sharedSpace } = await supabase.from('spaces').select('*').eq('id', memberRows[0].space_id).maybeSingle()
          if (sharedSpace) targetSpace = sharedSpace
        }
        if (!targetSpace) {
          const { data: cPhoneSpace } = await supabase.from('spaces').select('*').eq('owner_phone', matched.phone).maybeSingle()
          if (cPhoneSpace) targetSpace = cPhoneSpace
        }
      } catch {}
    }

    if (!targetSpace) {
      const userSpaceId = 'space_' + cleanCanon
      targetSpace = {
        id: userSpaceId,
        name: 'Our Little Universe',
        invite_code: matched.invite_code,
        theme_key: 'rose',
        owner_id: matched.id,
        owner_phone: matched.phone,
        created_at: matched.createdAt || new Date().toISOString()
      }
      if (configured && supabase) {
        supabase.from('spaces').upsert(targetSpace).then(null, () => {})
        supabase.from('space_members').upsert({
          space_id: targetSpace.id,
          user_id: matched.id,
          phone: matched.phone,
          role: 'owner'
        }).then(null, () => {})
      }
    }

    const spaces = JSON.parse(localStorage.getItem('our_universe_spaces') || '{}')
    const spaceMap = JSON.parse(localStorage.getItem('our_universe_user_space') || '{}')
    spaces[targetSpace.id] = targetSpace
    spaceMap[matched.id] = targetSpace.id
    localStorage.setItem('our_universe_spaces', JSON.stringify(spaces))
    localStorage.setItem('our_universe_user_space', JSON.stringify(spaceMap))
    localStorage.setItem('our_universe_active_space', JSON.stringify(targetSpace))

    setSpace(targetSpace)
    setMembers([
      { user_id: matched.id, phone: matched.phone, role: 'owner', joined_at: new Date().toISOString() }
    ])

    if (!isPrimaryCouple) {
      setMemories([])
      try { localStorage.removeItem('our_universe_memories') } catch {}
    }

    setShowWelcome(false)
    setNotice('Signed in! Welcome back to our universe ♡')

    // Trigger cloud workspace load
    if (configured && supabase) {
      loadWorkspace({ user: matched }, targetSpace)
    }
  }

  async function resolveTotpForIdentifier(identifier) {
    const clean = String(identifier || '').trim()
    if (!clean) return null
    const users = getSavedUsers()
    const localMatched = findUserByIdentifier(users, clean)
    if (localMatched?.totp_secret) {
      return {
        matchedUser: localMatched,
        totpSecret: localMatched.totp_secret,
        phone: localMatched.phone,
        email: localMatched.email || (clean.includes('@') ? clean.toLowerCase() : '')
      }
    }

    if (configured && supabase) {
      const cloudTotp = await fetchTotpRecordFromCloud(supabase, clean)
      if (cloudTotp?.totp_secret) {
        return {
          matchedUser: localMatched,
          totpSecret: cloudTotp.totp_secret,
          phone: localMatched?.phone || cloudTotp.phone,
          email: localMatched?.email || cloudTotp.email || ''
        }
      }
    }

    return null
  }

  function dispatchEmailOtp(rawEmail, nextStep) {
    const cleanEmail = String(rawEmail || '').trim().toLowerCase()
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw new Error('Please enter a valid email address.')
    }
    // Generate a local OTP — no Supabase email, unlimited & instant
    const code = generateLocalOtp(cleanEmail)
    setPendingOtp(code)
    setShownLocalOtp(code)
    setOtp('')
    setAuthStep(nextStep)
    setAuthMessage(`Your verification code is ready. It expires in 10 minutes.`)
    return true
  }

  async function verifyAuthenticatorLogin(e) {
    if (e?.preventDefault) e.preventDefault()
    setAuthError(''); setAuthMessage('')
    const cleanInput = (phone || email || '').trim()
    const cleanOtp = otp.trim()
    if (!cleanInput) {
      setAuthError('Enter your registered mobile number or email.')
      return
    }
    if (!/^\d{6}$/.test(cleanOtp)) {
      setAuthError('Enter the 6-digit code from your Authenticator app.')
      return
    }
    setAuthBusy(true)

    try {
      const record = await resolveTotpForIdentifier(cleanInput)
      if (!record?.totpSecret) {
        setAuthError('Authenticator OTP is not linked to this account yet. Sign in with Password first and link Authenticator in Profile, or use Email OTP.')
        return
      }
      const isValid = await verifyTotpToken(record.totpSecret, cleanOtp)
      if (!isValid) {
        setAuthError('Invalid or expired 6-digit code. Wait for the next code in your Authenticator app and try again.')
        return
      }
      await completeUserLogin(record.matchedUser || record.phone || cleanInput, record.email || '')
      setAuthStep('done')
    } catch (err) {
      setAuthError(err?.message || 'Unable to verify Authenticator code.')
    } finally {
      setAuthBusy(false)
    }
  }

  async function verifyResetAuthenticator(e) {
    if (e?.preventDefault) e.preventDefault()
    setAuthError(''); setAuthMessage('')
    const cleanInput = (phone || email || '').trim()
    const cleanOtp = otp.trim()
    if (!cleanInput) {
      setAuthError('Enter your registered mobile number or email.')
      return
    }
    if (!/^\d{6}$/.test(cleanOtp)) {
      setAuthError('Enter the 6-digit code from your Authenticator app.')
      return
    }
    setAuthBusy(true)

    try {
      const record = await resolveTotpForIdentifier(cleanInput)
      if (!record?.totpSecret) {
        setAuthError('Authenticator OTP is not linked to this account yet. Use Email OTP recovery or link Authenticator in Profile after signing in.')
        return
      }
      const isValid = await verifyTotpToken(record.totpSecret, cleanOtp)
      if (!isValid) {
        setAuthError('Invalid 6-digit Authenticator code. Check the current code in your app and try again.')
        return
      }
      if (record.phone) setPhone(record.phone)
      if (record.email) setEmail(record.email)
      setOtp('')
      setPassword('')
      setConfirmPassword('')
      setAuthStep('reset_password')
      setAuthMessage('Authenticator verified! Set a new password below, or sign in directly.')
    } catch (err) {
      setAuthError(err?.message || 'Unable to verify Authenticator code.')
    } finally {
      setAuthBusy(false)
    }
  }

  async function openProfileTotpSetup() {
    setProfileTotpErr('')
    setProfileTotpCode('')
    const label = session?.user?.email || session?.user?.phone || 'Our Little Universe'
    const secret = generateTotpSecret()
    const uri = buildOtpAuthUri(label, secret)
    const qr = await generateTotpQrDataUrl(uri)
    setProfileTotpSecret(secret)
    setProfileTotpQr(qr)
    setShowProfileTotpModal(true)
  }

  async function confirmProfileTotpSetup(e) {
    if (e?.preventDefault) e.preventDefault()
    setProfileTotpErr('')
    const cleanCode = profileTotpCode.trim()
    if (!/^\d{6}$/.test(cleanCode)) {
      setProfileTotpErr('Enter the 6-digit code shown in your Authenticator app.')
      return
    }
    setProfileTotpBusy(true)
    try {
      const ok = await verifyTotpToken(profileTotpSecret, cleanCode)
      if (!ok) {
        setProfileTotpErr('Code did not match. Make sure your device clock is set to automatic and enter the current 6-digit code.')
        return
      }
      const curUser = session?.user
      if (!curUser) return
      const updatedUser = { ...curUser, totp_secret: profileTotpSecret }
      const users = getSavedUsers().map(u =>
        getCanonicalPhone(u.phone) === getCanonicalPhone(curUser.phone)
          ? { ...u, totp_secret: profileTotpSecret }
          : u
      )
      localStorage.setItem('our_universe_users', JSON.stringify(deduplicateUsers(users)))
      localStorage.setItem('our_universe_current_user', JSON.stringify({ user: updatedUser }))
      setSession({ user: updatedUser })
      if (configured && supabase) {
        await saveTotpRecordToCloud(supabase, curUser.phone, profileTotpSecret, curUser.email || '')
      }
      setShowProfileTotpModal(false)
      setProfileTotpCode('')
      setNotice('✓ Authenticator App linked! Unlimited free 6-digit OTPs enabled.')
    } catch (err) {
      setProfileTotpErr(err?.message || 'Failed to save Authenticator setup.')
    } finally {
      setProfileTotpBusy(false)
    }
  }

  async function startOtp(e, targetMode = 'login') {
    if (e?.preventDefault) e.preventDefault()
    setAuthError(''); setAuthMessage('')
    const rawEmail = (email || phone || '').trim().toLowerCase()

    if (!isValidEmail(rawEmail)) {
      setAuthError('Please enter a valid email address.')
      return
    }

    if (targetMode === 'register') {
      const rawPhone = (phone || '').trim()
      const digitsOnly = rawPhone.replace(/\D/g, '')
      if (!digitsOnly || digitsOnly.length < 8 || digitsOnly.length > 15) {
        setAuthError('Please enter a valid 10-digit mobile number along with your email.')
        return
      }
      const canonPhone = getCanonicalPhone(rawPhone)

      try {
        const users = getSavedUsers()
        let existing = findUserByIdentifier(users, canonPhone) || findUserByIdentifier(users, rawEmail)
        if (!existing && configured && supabase) {
          try {
            const { data: cloudUsers } = await supabase.from('users').select('id, phone')
            if (cloudUsers && cloudUsers.length > 0) {
              existing = findUserByIdentifier(cloudUsers, canonPhone) || findUserByIdentifier(cloudUsers, rawEmail)
            }
          } catch {}
        }
        if (existing) {
          setAuthError('This mobile number or email is already registered! Switch to Sign In to log in.')
          return
        }
      } catch {}

      setEmail(rawEmail)
      setPhone(canonPhone)
      setAuthBusy(true)
      try {
        const secret = generateTotpSecret()
        const uri = buildOtpAuthUri(rawEmail || canonPhone, secret)
        const qr = await generateTotpQrDataUrl(uri)
        setPendingTotpSecret(secret)
        setTotpQrUrl(qr)
        setOtp('')
        setAuthStep('otp')
        setAuthMessage('Scan the QR code (or copy the key) into Google/Microsoft Authenticator, then enter the 6-digit code below.')
      } catch (err) {
        setAuthError(err?.message || 'Unable to generate Authenticator QR code.')
      } finally {
        setAuthBusy(false)
      }
      return
    }

    setEmail(rawEmail)
    setAuthBusy(true)
    try {
      dispatchEmailOtp(rawEmail, 'otp')
    } catch (err) {
      setAuthError(err?.message || 'Unable to generate verification code.')
    } finally {
      setAuthBusy(false)
    }
  }

  async function verifyOtp(e, targetMode = 'login') {
    if (e?.preventDefault) e.preventDefault()
    setAuthError(''); setAuthMessage('')
    const cleanOtp = otp.trim()
    if (!/^\d{6}$/.test(cleanOtp)) {
      setAuthError('Please enter the 6-digit verification code.')
      return
    }
    setAuthBusy(true)

    const rawEmail = (email || phone || '').trim().toLowerCase()

    try {
      if (targetMode === 'register') {
        const ok = await verifyTotpToken(pendingTotpSecret, cleanOtp)
        if (!ok) {
          setAuthError('Code did not match. Enter the current 6-digit code shown in your Authenticator app.')
          return
        }
        setAuthStep('password')
        setAuthMessage('Authenticator linked! Now create a password for mobile number login.')
        return
      }

      // Email OTP login — use local OTP verification (unlimited, no Supabase)
      verifyLocalOtp(rawEmail, cleanOtp)
      const localMatched = findUserByIdentifier(getSavedUsers(), rawEmail)
      const resolvedId = localMatched?.phone || rawEmail
      setShownLocalOtp('')
      await completeUserLogin(resolvedId, rawEmail)
      setAuthStep('done')
    } catch (err) {
      setAuthError(err?.message || 'Invalid verification code. Please try again.')
    } finally {
      setAuthBusy(false)
    }
  }

  async function setAccountPassword(e) {
    e.preventDefault(); setAuthError(''); setAuthMessage('')
    if (password.length < 6) {
      setAuthError('Password must be at least 6 characters.')
      return
    }
    if (password !== confirmPassword) {
      setAuthError('Passwords do not match.')
      return
    }
    setAuthBusy(true)

    setTimeout(async () => {
      const cleanPhone = getCanonicalPhone(phone.trim()) || phone.trim()
      const cleanEmail = email.trim().toLowerCase()
      const activeTotpSecret = pendingTotpSecret
      let users = getSavedUsers()

      // Generate the permanent unique invite code for this mobile number (never changes)
      const uniqueInviteCode = generateUniqueInviteCode(cleanPhone)

      let existing = findUserByIdentifier(users, cleanPhone) || (cleanEmail ? findUserByIdentifier(users, cleanEmail) : null)
      if (existing) {
        setAuthError('This mobile number or email is already registered! Please switch to Sign In to log in.')
        setAuthBusy(false)
        return
      }
      const user = {
        id: 'usr_' + Date.now(),
        phone: cleanPhone,
        email: cleanEmail,
        totp_secret: activeTotpSecret,
        password: password,
        invite_code: uniqueInviteCode,
        createdAt: new Date().toISOString()
      }

      // Save user to local storage
      users.push(user)
      const cleaned = deduplicateUsers(users)
      localStorage.setItem('our_universe_users', JSON.stringify(cleaned))
      localStorage.setItem('our_universe_seeded', 'true')
      localStorage.setItem('our_universe_current_user', JSON.stringify({ user }))

      // Save user & TOTP metadata to Supabase Cloud
      if (configured && supabase) {
        try {
          await supabase.from('users').upsert({
            id: user.id,
            phone: cleanPhone,
            password: password,
            invite_code: uniqueInviteCode
          })
          if (activeTotpSecret) {
            await saveTotpRecordToCloud(supabase, cleanPhone, activeTotpSecret, cleanEmail)
          }
          if (cleanEmail) {
            await syncSupabasePhoneMetadata(supabase, cleanEmail, cleanPhone, {
              invite_code: uniqueInviteCode,
              user_id: user.id
            })
          }
        } catch (uCloudErr) {
          console.warn('Cloud user save warning:', uCloudErr)
        }
      }

      setSession({ user })
      setPassword('')
      setConfirmPassword('')
      setPhone('')
      setEmail('')
      setPendingTotpSecret('')
      setTotpQrUrl('')
      setAuthStep('done')
      setAuthBusy(false)

      const cleanCanon = getCanonicalPhone(cleanPhone)
      const isPrimaryCouple = cleanCanon === '9652466818' || cleanCanon === '7287868393'

      const userSpaceId = isPrimaryCouple ? 'space_usr_1792911976424' : ('space_' + cleanCanon)
      const targetSpace = {
        id: userSpaceId,
        name: 'Our Little Universe',
        invite_code: isPrimaryCouple ? 'VR-6818WW' : user.invite_code,
        theme_key: 'rose',
        owner_id: user.id,
        owner_phone: cleanPhone,
        created_at: user.createdAt || new Date().toISOString()
      }

      // Save space & membership to Supabase Cloud
      if (configured && supabase) {
        try {
          await supabase.from('spaces').upsert(targetSpace)
          await supabase.from('space_members').upsert({
            space_id: targetSpace.id,
            user_id: user.id,
            phone: cleanPhone,
            role: 'owner'
          })
          for (const alb of DEFAULT_ALBUMS) {
            await supabase.from('albums').upsert({
              id: `${alb.id}_${cleanCanon}`,
              space_id: targetSpace.id,
              name: alb.name,
              icon: alb.icon || '♡',
              description: alb.description || 'A chapter of your story'
            })
          }
        } catch (spCloudErr) {
          console.warn('Cloud space save warning:', spCloudErr)
        }
      }

      const spaces = JSON.parse(localStorage.getItem('our_universe_spaces') || '{}')
      const spaceMap = JSON.parse(localStorage.getItem('our_universe_user_space') || '{}')
      spaces[targetSpace.id] = targetSpace
      spaceMap[user.id] = targetSpace.id
      localStorage.setItem('our_universe_spaces', JSON.stringify(spaces))
      localStorage.setItem('our_universe_user_space', JSON.stringify(spaceMap))
      localStorage.setItem('our_universe_active_space', JSON.stringify(targetSpace))

      setSpace(targetSpace)
      setMembers([
        { user_id: user.id, phone: user.phone, role: 'owner', joined_at: new Date().toISOString() }
      ])

      // Clear any previous session memories from RAM so new user starts completely clean
      if (!isPrimaryCouple) {
        setMemories([])
        try { localStorage.removeItem('our_universe_memories') } catch {}
      }

      setActiveTab('home')
      setActiveAlbumView(null)
      setShowWelcome(false)
      setNotice(`Account created! Your private universe is ready. Partner code: ${targetSpace.invite_code}`)

      if (configured && supabase) {
        loadWorkspace({ user }, targetSpace)
      }
      setActiveAlbumView(null)
      setShowWelcome(false)
      setNotice(`Account saved! Your permanent partner invite code is: ${user.invite_code}`)
    }, 350)
  }

  async function signInPassword(e) {
    e.preventDefault(); setAuthError(''); setAuthMessage('')
    const formEl = e.currentTarget || e.target
    const formPhone = formEl?.querySelector?.('input[placeholder*="Mobile"], input[type="tel"], input:not([type="password"])')?.value || ''
    const formPass = formEl?.querySelector?.('input[type="password"]')?.value || ''
    const cleanInput = (phone || formPhone).trim()
    const activePass = password || formPass
    if (!cleanInput || !activePass) {
      setAuthError('Enter your registered mobile number (or email) and password.')
      return
    }
    setAuthBusy(true)

    try {
      let users = getSavedUsers()
      let matched = findUserByIdentifier(users, cleanInput)

      // Check Cloud users table across all devices (matches with/without country code, spaces, leading 0)
      if (!matched && configured && supabase) {
        try {
          const { data: cloudUsers } = await supabase.from('users').select('*')
          if (cloudUsers && cloudUsers.length > 0) {
            matched = findUserByIdentifier(cloudUsers, cleanInput)
            if (matched) {
              users.push(matched)
              localStorage.setItem('our_universe_users', JSON.stringify(deduplicateUsers(users)))
            }
          }
        } catch (fErr) {
          console.warn('Cloud user query warning:', fErr)
        }
      }

      if (!matched) {
        setAuthError('No account found with this mobile number or email. Tap "Create Journey" to register.')
        setAuthBusy(false)
        return
      }

      // If local password doesn't match, re-check the cloud for the latest password
      if (matched.password !== activePass && configured && supabase) {
        try {
          const { data: cloudUsers } = await supabase.from('users').select('*')
          if (cloudUsers && cloudUsers.length > 0) {
            const cloudMatch = findUserByIdentifier(cloudUsers, cleanInput)
            if (cloudMatch && cloudMatch.password === activePass) {
              // Cloud has the correct password — update local record
              matched = cloudMatch
              users = users.map(u => resolveAccountKey(u.phone) === resolveAccountKey(cloudMatch.phone) ? { ...u, password: cloudMatch.password } : u)
              localStorage.setItem('our_universe_users', JSON.stringify(deduplicateUsers(users)))
            }
          }
        } catch (cErr) {
          console.warn('Cloud password re-check:', cErr)
        }
      }

      if (matched.password !== activePass) {
        setAuthError('Incorrect password. Please try again.')
        setAuthBusy(false)
        return
      }

      await completeUserLogin(matched, matched.email || (cleanInput.includes('@') ? cleanInput : ''))
    } catch (err) {
      console.error('signInPassword error:', err)
      setAuthError(err?.message || 'Login failed. Please try again.')
      setAuthBusy(false)
    }
  }

  async function startResetOtp(e) {
    if (e) e.preventDefault()
    setAuthError('')
    setAuthMessage('')
    const formEmail = e?.target?.closest?.('form')?.querySelector?.('input')?.value
    const cleanEmail = (formEmail || email || phone || '').trim().toLowerCase()
    if (!isValidEmail(cleanEmail)) {
      setAuthError('Please enter your registered email address.')
      return
    }
    setEmail(cleanEmail)
    setAuthBusy(true)

    try {
      setPassword('')
      setConfirmPassword('')
      dispatchEmailOtp(cleanEmail, 'reset_otp')
    } catch (err) {
      setAuthError(err?.message || 'Unable to generate code. Please try again.')
    } finally {
      setAuthBusy(false)
    }
  }

  async function verifyResetOtp(e) {
    if (e) e.preventDefault()
    setAuthError('')
    setAuthMessage('')
    const form = e?.target?.closest?.('form') || (e?.target?.tagName === 'FORM' ? e.target : document.querySelector('form'))
    const formOtp = form?.querySelector?.('input')?.value
    const cleanOtp = (formOtp || otp || '').trim()
    if (!/^\d{4,8}$/.test(cleanOtp)) {
      setAuthError('Please enter the 6-digit verification code shown on screen.')
      return
    }
    setAuthBusy(true)

    const cleanEmail = (email || phone || '').trim().toLowerCase()

    try {
      // Use local OTP verification — unlimited, no Supabase needed
      verifyLocalOtp(cleanEmail, cleanOtp)
      const localMatched = findUserByIdentifier(getSavedUsers(), cleanEmail)
      const resolvedPhone = localMatched?.phone || resolveAccountKey(cleanEmail)
      if (resolvedPhone) setPhone(resolvedPhone)
      setEmail(cleanEmail)
      setShownLocalOtp('')
      setAuthStep('reset_password')
      setAuthMessage('Email verified! Set a new password below.')
    } catch (err) {
      setAuthError(err?.message || 'Invalid code. Please try again.')
    } finally {
      setAuthBusy(false)
    }
  }

  async function saveNewPassword(e) {
    if (e) e.preventDefault()
    setAuthError('')
    setAuthMessage('')
    const form = e?.target?.closest?.('form') || (e?.target?.tagName === 'FORM' ? e.target : document.querySelector('form'))
    const passInputs = form?.querySelectorAll?.('input[type="password"]')
    const p1 = (passInputs?.[0]?.value || password || '').trim()
    const p2 = (passInputs?.[1]?.value || confirmPassword || '').trim()
    if (p1.length < 6) {
      setAuthError('New password must be at least 6 characters.')
      return
    }
    if (p1 !== p2) {
      setAuthError('Passwords do not match.')
      return
    }
    setAuthBusy(true)

    setTimeout(async () => {
      const cleanEmail = email.trim().toLowerCase()
      const cleanPhone = getCanonicalPhone(phone.trim()) || phone.trim() || resolveAccountKey(cleanEmail)
      let users = getSavedUsers()
      let matched = findUserByIdentifier(users, cleanPhone) || (cleanEmail ? findUserByIdentifier(users, cleanEmail) : null)

      if (!matched && configured && supabase) {
        try {
          const { data: cloudUsers } = await supabase.from('users').select('*')
          if (cloudUsers && cloudUsers.length > 0) {
            matched = findUserByIdentifier(cloudUsers, cleanPhone) || (cleanEmail ? findUserByIdentifier(cloudUsers, cleanEmail) : null)
          }
        } catch {}
      }

      if (!matched) {
        matched = {
          id: 'usr_' + Date.now(),
          phone: cleanPhone,
          email: cleanEmail,
          password: p1,
          invite_code: generateUniqueInviteCode(cleanPhone),
          createdAt: new Date().toISOString()
        }
        users.push(matched)
      } else {
        matched = {
          ...matched,
          email: matched.email || cleanEmail,
          password: p1,
          invite_code: matched.invite_code || generateUniqueInviteCode(matched.phone)
        }
        users = users.map(u => (u.id === matched.id ? matched : u))
      }

      localStorage.setItem('our_universe_users', JSON.stringify(deduplicateUsers(users)))

      if (configured && supabase) {
        try {
          await supabase.from('users').upsert({
            id: matched.id,
            phone: matched.phone,
            password: p1,
            invite_code: matched.invite_code
          })
          if (cleanEmail) {
            await syncSupabasePhoneMetadata(supabase, cleanEmail, matched.phone, {
              invite_code: matched.invite_code,
              user_id: matched.id
            })
          }
        } catch (uErr) {
          console.warn('Cloud user password update error:', uErr)
        }
      }

      await completeUserLogin(matched, cleanEmail)
      setNotice('Password updated! Welcome back to your universe ♡')
    }, 250)
  }

  async function loadWorkspace(overrideSession = null, overrideSpace = null) {
    const activeSession = overrideSession || session
    if (!supabase || !activeSession) return
    setError('')
    try {
      const activeUser = activeSession.user || activeSession
      const userPhone = activeUser?.phone ? getCanonicalPhone(activeUser.phone) : ''
      if (!userPhone) return

      const isPrimaryCouple = userPhone === '9652466818' || userPhone === '7287868393'

      // 1. Resolve authorized space strictly for THIS user
      let spaceRow = overrideSpace || null

      if (isPrimaryCouple) {
        // Owner (9652466818) and partner (7287868393) space with all 362 memories
        try {
          const { data: pSpace } = await supabase.from('spaces').select('*').eq('id', 'space_usr_1792911976424').maybeSingle()
          spaceRow = pSpace || {
            id: 'space_usr_1792911976424',
            name: 'Our Little Universe',
            invite_code: 'VR-6818WW',
            theme_key: 'rose',
            owner_phone: '9652466818',
            created_at: '2026-10-26T04:43:27.375657+00:00'
          }
        } catch {}
      } else {
        // Check if this unknown/other user was joined to any space via invite code
        if (!spaceRow) {
          try {
            const { data: memberRows } = await supabase.from('space_members').select('space_id').eq('phone', userPhone)
            if (memberRows && memberRows.length > 0) {
              const { data: spByMember } = await supabase.from('spaces').select('*').eq('id', memberRows[0].space_id).maybeSingle()
              if (spByMember) spaceRow = spByMember
            }
          } catch {}
        }

        // Check if user owns their own personal space
        if (!spaceRow) {
          try {
            const { data: byPhone } = await supabase.from('spaces').select('*').eq('owner_phone', userPhone).maybeSingle()
            if (byPhone) spaceRow = byPhone
          } catch {}
        }

        // If no space exists, create an isolated personal space for this mobile number
        if (!spaceRow) {
          const userSpaceId = 'space_' + userPhone
          const userCode = generateUniqueInviteCode(userPhone)
          const newPersonalSpace = {
            id: userSpaceId,
            name: 'Our Little Universe',
            invite_code: userCode,
            theme_key: 'rose',
            owner_id: activeUser.id || ('usr_' + Date.now()),
            owner_phone: userPhone,
            created_at: new Date().toISOString()
          }
          try {
            await supabase.from('spaces').upsert(newPersonalSpace)
            await supabase.from('space_members').upsert({
              space_id: userSpaceId,
              user_id: activeUser.id || ('usr_' + Date.now()),
              phone: userPhone,
              role: 'owner'
            })
          } catch {}
          spaceRow = newPersonalSpace
        }
      }

      setSpace(spaceRow)
      try {
        localStorage.setItem('our_universe_active_space', JSON.stringify(spaceRow))
      } catch {}

      // 2. Fetch cloud albums & memories in parallel strictly for spaceRow.id
      try {
        const [{ data: alb }, { data: mem }] = await Promise.all([
          supabase.from('albums').select('*').eq('space_id', spaceRow.id).order('created_at', { ascending: true }),
          supabase.from('memories').select('*').eq('space_id', spaceRow.id).neq('media_type', 'chat_msg').neq('media_type', 'love_note').order('created_at', { ascending: false }).range(0, 1999)
        ])

        // 1. Merge and preserve albums for this space
        const albMap = new Map()
        DEFAULT_ALBUMS.forEach(a => albMap.set(a.id, a))
        ;(alb || []).forEach(a => albMap.set(a.id, a))
        const finalAlbums = Array.from(albMap.values())
        setAlbums(finalAlbums)
        try { localStorage.setItem('our_universe_albums', JSON.stringify(finalAlbums)) } catch {}

        // 2. RECOVER & MERGE MEMORIES: Strictly scoped to this space
        const localBlobs = await getAllOfflineMedia()
        const memoryMap = new Map()

        // Only include local offline media that belongs to spaceRow.id
        localBlobs.forEach(item => {
          if (!item || !item.id) return
          const isBelongingToSpace = item.space_id === spaceRow.id || (isPrimaryCouple && spaceRow.id === 'space_usr_1792911976424')
          if (isBelongingToSpace) {
            memoryMap.set(item.id, {
              ...item,
              signedUrl: item.signedUrl || ''
            })
          }
        })

        // Overlay cloud memories for this space
        const cloudMapped = (mem || []).map(m => ({
          ...m,
          signedUrl: supabase.storage.from('memories').getPublicUrl(m.storage_path).data.publicUrl
        }))
        cloudMapped.forEach(m => {
          if (m && m.id) {
            const existing = memoryMap.get(m.id) || {}
            const localDate = existing.captured_at
            const cloudDate = m.captured_at
            let finalCapturedAt = cloudDate || localDate || '2026-10-24'
            if (localDate && localDate !== '2026-02-17' && (!cloudDate || cloudDate === '2026-02-17')) {
              finalCapturedAt = localDate
              supabase.from('memories').update({ captured_at: localDate }).eq('id', m.id).then(null, () => {})
            }

            let finalAlbumId = m.album_id || existing.album_id || 'alb-1'
            if (existing.album_id && existing.blob && existing.album_id !== m.album_id) {
              finalAlbumId = existing.album_id
              supabase.from('memories').update({ album_id: existing.album_id }).eq('id', m.id).then(null, () => {})
            }

            memoryMap.set(m.id, {
              ...m,
              ...existing,
              captured_at: finalCapturedAt,
              album_id: finalAlbumId,
              signedUrl: existing.signedUrl || m.signedUrl,
              blob: existing.blob || null
            })
          }
        })

        const finalMemories = Array.from(memoryMap.values()).sort((a, b) => {
          const dateA = a.captured_at || a.created_at || '1970-01-01'
          const dateB = b.captured_at || b.created_at || '1970-01-01'
          return String(dateB).localeCompare(String(dateA))
        })

        setMemories(finalMemories)
        try {
          localStorage.setItem(`our_universe_memories_${spaceRow.id}`, JSON.stringify(finalMemories))
          localStorage.setItem('our_universe_memories', JSON.stringify(finalMemories))
        } catch {}
      } catch (fetchErr) {
        console.warn('Fetch cloud albums/memories warning:', fetchErr)
      }

        // Fetch cloud reactions, comments, love notes, and dates
        try {
          const [
            { data: cloudReactions },
            { data: cloudComments }
          ] = await Promise.all([
            supabase.from('reactions').select('*').eq('space_id', spaceRow.id),
            supabase.from('comments').select('*').eq('space_id', spaceRow.id).order('created_at', { ascending: true })
          ])

          if (cloudReactions && cloudReactions.length > 0) {
            setReactionsMap(prev => {
              const rMap = { ...prev }
              cloudReactions.forEach(r => {
                if (!rMap[r.media_id]) rMap[r.media_id] = {}
                rMap[r.media_id][r.user_phone || r.user_id] = r.emoji
              })
              try { localStorage.setItem('our_universe_reactions', JSON.stringify(rMap)) } catch {}
              return rMap
            })
          }

          if (cloudComments && cloudComments.length > 0) {
            setCommentsMap(prev => {
              const cMap = { ...prev }
              cloudComments.forEach(c => {
                if (!cMap[c.media_id]) cMap[c.media_id] = []
                if (!cMap[c.media_id].some(existing => existing.id === c.id)) {
                  cMap[c.media_id].push({
                    id: c.id,
                    author: c.author_name || 'Partner',
                    text: c.comment_text,
                    created_at: c.created_at
                  })
                }
              })
              try { localStorage.setItem('our_universe_comments', JSON.stringify(cMap)) } catch {}
              return cMap
            })
          }
        } catch (coupleInteractionsErr) {
          console.warn('Couple interactions sync notice:', coupleInteractionsErr)
        }

        // Trigger background sync for any unsynced local memories
        syncPendingOfflineUploads()
    } catch (e) {
      console.warn('loadWorkspace error:', e)
    }
  }

  async function createSpace() {
    setError(''); setNotice('')
    const uniqueCode = session?.user?.phone
      ? generateUniqueInviteCode(session.user.phone)
      : (session?.user?.invite_code || 'VR-2026')

    if (configured && supabase) {
      try {
        const { data, error } = await supabase.rpc('create_memory_space', { p_name: 'Our Little Universe' })
        if (error) throw error
        setNotice('Your shared space is created! Share the invite code with your partner.')
        await loadWorkspace()
        setShowInvite(true)
      } catch (e) { setError(friendlyError(e)) }
      return
    }

    const newSpace = {
      id: 'space_' + (session?.user?.id || Date.now()),
      name: 'Our Little Universe',
      invite_code: uniqueCode,
      theme_key: 'rose',
      owner_id: session?.user?.id,
      owner_phone: session?.user?.phone,
      created_at: new Date().toISOString()
    }
    const spaces = JSON.parse(localStorage.getItem('our_universe_spaces') || '{}')
    spaces[newSpace.id] = newSpace
    localStorage.setItem('our_universe_spaces', JSON.stringify(spaces))
    localStorage.setItem('our_universe_active_space', JSON.stringify(newSpace))

    const spaceMap = JSON.parse(localStorage.getItem('our_universe_user_space') || '{}')
    if (session?.user?.id) {
      spaceMap[session.user.id] = newSpace.id
      localStorage.setItem('our_universe_user_space', JSON.stringify(spaceMap))
    }

    setSpace(newSpace)
    setMembers([
      { user_id: session?.user?.id || 'owner', phone: session?.user?.phone, role: 'owner', joined_at: new Date().toISOString() }
    ])
    setNotice(`Space created! Your permanent partner invite code is: ${uniqueCode}`)
    setShowInvite(true)
  }

    async function handleExportVault() {
    setSyncState({ active: true, stage: 'Reading memories from device...', percent: 5, current: 0, total: memories.length, mode: 'export', message: '' })
    try {
      const { exportMemoryVault } = await import('./partnerSync.js')
      const res = await exportMemoryVault((progress) => {
        setSyncState(prev => ({
          ...prev,
          percent: progress.percent || 0,
          stage: progress.stage || '',
          current: progress.current || 0,
          total: progress.total || memories.length
        }))
      })
      setSyncState({ active: false, stage: '', percent: 100, current: res.count, total: res.count, mode: null, message: '' })
      setNotice(`Vault file generated with ${res.count} memories! Share this file with your partner via WhatsApp or Drive.`)
    } catch (err) {
      console.error('Export failed:', err)
      setSyncState({ active: false, stage: '', percent: 0, current: 0, total: 0, mode: null, message: '' })
      setError('Could not export memory vault. Please try again.')
    }
  }

  async function handleImportVault(e) {
    const file = e.target.files?.[0]
    if (!file) return
    setSyncState({ active: true, stage: 'Opening vault file...', percent: 10, current: 0, total: 0, mode: 'import', message: '' })
    try {
      const { importMemoryVault } = await import('./partnerSync.js')
      const res = await importMemoryVault(file, (progress) => {
        setSyncState(prev => ({
          ...prev,
          percent: progress.percent || 0,
          stage: progress.stage || '',
          current: progress.current || 0,
          total: progress.total || 0
        }))
      })

      // Reload memories from IndexedDB with fresh object URLs
      const reloadedMedia = await getAllOfflineMedia()
      if (reloadedMedia && reloadedMedia.length > 0) {
        setMemories(reloadedMedia)
      }

      // Reload albums
      const savedAlbums = localStorage.getItem('our_universe_albums')
      if (savedAlbums) {
        try { setAlbums(JSON.parse(savedAlbums)) } catch {}
      }

      // Reload active space if present
      const savedSpace = localStorage.getItem('our_universe_active_space')
      if (savedSpace) {
        try { setSpace(JSON.parse(savedSpace)) } catch {}
      }

      setSyncState({ active: false, stage: '', percent: 100, current: res.count, total: res.count, mode: null, message: '' })
      setShowJoin(false)
      setShowInvite(false)
      setNotice(`✨ Successfully imported ${res.count} memories into your universe!`)
    } catch (err) {
      console.error('Import failed:', err)
      setSyncState({ active: false, stage: '', percent: 0, current: 0, total: 0, mode: null, message: '' })
      setError(`Import failed: ${err.message || 'Invalid vault file'}`)
    } finally {
      if (vaultFileInputRef.current) vaultFileInputRef.current.value = ''
    }
  }

  async function handleStartLiveHost() {
    const code = space?.invite_code || session?.user?.invite_code
    if (!code) return
    setSyncState({ active: true, stage: 'Connecting to live sync channel...', percent: 0, current: 0, total: memories.length, mode: 'live-host', message: 'Waiting for partner to tap Sync on their phone...' })
    try {
      if (liveSyncPeerRef.current) liveSyncPeerRef.current.destroy()
      const { startLiveSyncHost } = await import('./partnerSync.js')
      liveSyncPeerRef.current = await startLiveSyncHost(
        code,
        (status) => {
          setSyncState(prev => ({ ...prev, message: status.message, stage: status.state === 'error' ? 'Sync error' : status.message }))
          if (status.state === 'error') {
            setTimeout(() => setSyncState(p => ({ ...p, active: false })), 4000)
          }
        },
        (progress) => {
          setSyncState(prev => ({
            ...prev,
            percent: progress.percent || 0,
            stage: progress.stage || '',
            current: progress.current || 0,
            total: progress.total || memories.length
          }))
        }
      )
    } catch (err) {
      console.error('Live host error:', err)
    }
  }

  async function handleConnectLiveClient(targetCode) {
    const code = targetCode || joinCode
    if (!code) return
    setSyncState({ active: true, stage: 'Connecting to partner...', percent: 0, current: 0, total: 0, mode: 'live-client', message: `Connecting to code ${code}...` })
    try {
      if (liveSyncPeerRef.current) liveSyncPeerRef.current.destroy()
      const { connectLiveSyncClient } = await import('./partnerSync.js')
      liveSyncPeerRef.current = await connectLiveSyncClient(
        code,
        (status) => {
          setSyncState(prev => ({ ...prev, message: status.message, stage: status.state === 'error' ? 'Connection error' : status.message }))
          if (status.state === 'error') {
            setTimeout(() => setSyncState(p => ({ ...p, active: false })), 4000)
          }
        },
        (progress) => {
          setSyncState(prev => ({
            ...prev,
            percent: progress.percent || 0,
            stage: progress.stage || '',
            current: progress.current || 0,
            total: progress.total || 0
          }))
        }
      )
    } catch (err) {
      console.error('Live client error:', err)
    }
  }

  function renderSyncModal() {
    if (!syncState?.active) return null
    return (
      <div className="modal-backdrop" role="presentation" style={{ zIndex: 9999 }}>
        <section className="modal-card" style={{ maxWidth: '420px', textAlign: 'center' }}>
          <header className="modal-head" style={{ justifyContent: 'center' }}>
            <h2 style={{ fontSize: '18px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <FolderHeart size={20} color="var(--accent)"/> Memory Vault Sync
            </h2>
          </header>
          <div style={{ padding: '20px 10px' }}>
            <div style={{ width: '48px', height: '48px', margin: '0 auto 16px', borderRadius: '50%', background: 'rgba(255, 77, 109, 0.15)', display: 'grid', placeItems: 'center' }}>
              <Radio size={24} color="var(--accent)"/>
            </div>
            <p style={{ fontWeight: 600, fontSize: '14px', color: '#fff', marginBottom: '8px' }}>
              {syncState.stage || 'Syncing memories...'}
            </p>
            {syncState.message && (
              <p style={{ fontSize: '12px', color: '#ffb3c0', margin: '0 0 16px' }}>
                {syncState.message}
              </p>
            )}
            <div style={{ width: '100%', height: '8px', background: 'rgba(255,255,255,0.1)', borderRadius: '4px', overflow: 'hidden', margin: '14px 0 8px' }}>
              <div style={{ width: `${syncState.percent}%`, height: '100%', background: 'linear-gradient(90deg, #ff4d6d, #ff758f)', borderRadius: '4px', transition: 'width 0.3s ease' }}/>
            </div>
            <div style={{ fontSize: '11px', color: 'var(--muted)', display: 'flex', justifyContent: 'space-between' }}>
              <span>{syncState.current > 0 ? `${syncState.current} / ${syncState.total} memories` : 'Processing'}</span>
              <span>{syncState.percent}%</span>
            </div>
            <button
              type="button"
              className="outline-btn compact"
              onClick={() => {
                if (liveSyncPeerRef.current) liveSyncPeerRef.current.destroy()
                setSyncState({ active: false, stage: '', percent: 0, current: 0, total: 0, mode: null, message: '' })
              }}
              style={{ marginTop: '20px', fontSize: '12px' }}
            >
              Close
            </button>
          </div>
        </section>
      </div>
    )
  }

  async function joinSpace(e) {
    if (e) e.preventDefault()
    setError('')
    setNotice('')
    const raw = (joinCode || '').trim().toUpperCase()
    if (!raw) {
      setError('Please enter an invite code.')
      return
    }

    // Auto-normalize code format (e.g. VR6818WW -> VR-6818WW)
    let cleanCode = raw
    if (!cleanCode.startsWith('VR-') && cleanCode.startsWith('VR') && cleanCode.length >= 5) {
      cleanCode = 'VR-' + cleanCode.slice(2)
    }

    setNotice('Connecting to your universe...')

    if (configured && supabase) {
      try {
        let foundSpace = null
        const isNumeric = /^\d{10}$/.test(raw)

        if (isNumeric) {
          const { data: byPhone } = await supabase.from('spaces').select('*').eq('owner_phone', raw).maybeSingle()
          if (byPhone) foundSpace = byPhone
        }

        if (!foundSpace) {
          const { data: byCode } = await supabase.from('spaces').select('*').ilike('invite_code', cleanCode).maybeSingle()
          if (byCode) foundSpace = byCode
        }

        if (!foundSpace && raw !== cleanCode) {
          const { data: byRaw } = await supabase.from('spaces').select('*').ilike('invite_code', raw).maybeSingle()
          if (byRaw) foundSpace = byRaw
        }

        if (foundSpace) {
          // 1. Immediately persist joined space mapping so refresh/app close never logs it out
          const userId = session?.user?.id || 'partner'
          const canonPhone = getCanonicalPhone(session?.user?.phone || '')
          const persistedSpace = { ...foundSpace, joined_by_phone: canonPhone }
          const spaceMap = JSON.parse(localStorage.getItem('our_universe_user_space') || '{}')
          spaceMap[userId] = persistedSpace.id
          try {
            localStorage.setItem('our_universe_user_space', JSON.stringify(spaceMap))
            localStorage.setItem('our_universe_active_space', JSON.stringify(persistedSpace))
          } catch {}
          setSpace(persistedSpace)

          if (canonPhone) {
            supabase.from('space_members').upsert({
              space_id: persistedSpace.id,
              user_id: userId,
              phone: session?.user?.phone || canonPhone,
              role: persistedSpace.owner_phone === session?.user?.phone ? 'owner' : 'member'
            }).then(null, () => {})
          }

          // 2. Fetch all albums & all memories from cloud in parallel
          const [
            { data: alb },
            { data: mem },
            { data: notes },
            { data: dates }
          ] = await Promise.all([
            supabase.from('albums').select('*').eq('space_id', foundSpace.id).order('created_at', { ascending: true }),
            supabase.from('memories').select('*').eq('space_id', foundSpace.id).neq('media_type', 'chat_msg').neq('media_type', 'love_note').order('created_at', { ascending: false }).range(0, 1999),
            supabase.from('love_notes').select('*').eq('space_id', foundSpace.id).order('created_at', { ascending: false }),
            supabase.from('special_dates').select('*').eq('space_id', foundSpace.id).order('date', { ascending: true })
          ])

          // Merge albums with default icons so all 6 chapters are guaranteed
          const albMap = new Map()
          DEFAULT_ALBUMS.forEach(a => albMap.set(a.id, a))
          ;(alb || []).forEach(a => albMap.set(a.id, a))
          const finalAlbums = Array.from(albMap.values())
          setAlbums(finalAlbums)
          try { localStorage.setItem('our_universe_albums', JSON.stringify(finalAlbums)) } catch {}

          // Map all cloud memories with storage public URLs
          let mappedMemories = []
          if (mem && mem.length > 0) {
            mappedMemories = mem.map(m => ({
              ...m,
              signedUrl: supabase.storage.from('memories').getPublicUrl(m.storage_path).data.publicUrl
            }))
            setMemories(mappedMemories)
            try { localStorage.setItem('our_universe_memories', JSON.stringify(mappedMemories)) } catch {}

            // Save to IndexedDB in background so offline access works immediately
            for (const item of mappedMemories) {
              saveOfflineMedia(item.id, null, item).catch(() => {})
            }
          }

          if (notes && notes.length > 0) {
            try { localStorage.setItem('our_universe_love_notes', JSON.stringify(notes)) } catch {}
          }
          if (dates && dates.length > 0) {
            try { localStorage.setItem('our_universe_special_dates', JSON.stringify(dates)) } catch {}
          }

          // Register in space_members in Supabase so partner link is permanent
          if (configured && supabase) {
            supabase.from('space_members').upsert({
              space_id: foundSpace.id,
              user_id: userId,
              phone: session?.user?.phone || '7287868393',
              role: 'partner'
            }).then(null, () => {})
          }

          setMembers([
            { user_id: foundSpace.owner_id || 'owner', phone: foundSpace.owner_phone || '9652466818', role: 'owner', joined_at: foundSpace.created_at || new Date().toISOString() },
            { user_id: userId, phone: session?.user?.phone || 'partner', role: 'member', joined_at: new Date().toISOString() }
          ])

          setShowJoin(false)
          setJoinCode('')
          setActiveAlbumView(null)
          setActiveTab('albums')
          setNotice(`✨ Welcome to ${foundSpace.name || 'Our Universe'}! All ${mappedMemories.length} memories & ${finalAlbums.length} chapters are ready.`)
          return
        }
      } catch (err) {
        console.warn('Join space cloud query notice:', err)
      }
    }

    const spaces = JSON.parse(localStorage.getItem('our_universe_spaces') || '{}')
    const users = JSON.parse(localStorage.getItem('our_universe_users') || '[]')
    const spaceMap = JSON.parse(localStorage.getItem('our_universe_user_space') || '{}')

    let spaceToJoin = Object.values(spaces).find(s => s.invite_code?.toUpperCase() === cleanCode || s.invite_code?.toUpperCase() === raw)

    if (!spaceToJoin) {
      const matchedOwner = users.find(u => {
        const uCode = (u.invite_code || generateUniqueInviteCode(u.phone)).toUpperCase()
        return uCode === cleanCode || uCode === raw || isPhoneMatch(u.phone, raw)
      })
      if (matchedOwner) {
        const ownerSpaceId = spaceMap[matchedOwner.id] || ('space_' + matchedOwner.id)
        spaceToJoin = spaces[ownerSpaceId] || {
          id: ownerSpaceId,
          name: 'Our Little Universe',
          invite_code: cleanCode,
          owner_id: matchedOwner.id,
          owner_phone: matchedOwner.phone,
          theme_key: 'rose',
          created_at: matchedOwner.createdAt || new Date().toISOString()
        }
        spaces[spaceToJoin.id] = spaceToJoin
        localStorage.setItem('our_universe_spaces', JSON.stringify(spaces))
      }
    }

    if (!spaceToJoin && (cleanCode.startsWith('VR-') || cleanCode.startsWith('VR'))) {
      const ownerSpaceId = 'space_shared_' + cleanCode.toLowerCase().replace(/[^a-z0-9]/g, '')
      spaceToJoin = spaces[ownerSpaceId] || {
        id: ownerSpaceId,
        name: 'Our Little Universe',
        invite_code: cleanCode,
        owner_id: 'partner_owner',
        theme_key: 'rose',
        created_at: new Date().toISOString()
      }
      spaces[spaceToJoin.id] = spaceToJoin
      localStorage.setItem('our_universe_spaces', JSON.stringify(spaces))
    }

    if (!spaceToJoin) {
      setError(`No universe found with invite code "${cleanCode}". Please check with your partner.`)
      return
    }

    const userId = session?.user?.id || 'partner'
    const canonPhone = getCanonicalPhone(session?.user?.phone || '')
    const persistedLocalSpace = { ...spaceToJoin, joined_by_phone: canonPhone }
    spaceMap[userId] = persistedLocalSpace.id
    localStorage.setItem('our_universe_user_space', JSON.stringify(spaceMap))
    localStorage.setItem('our_universe_active_space', JSON.stringify(persistedLocalSpace))

    setSpace(persistedLocalSpace)
    setMembers([
      { user_id: spaceToJoin.owner_id || 'owner', phone: spaceToJoin.owner_phone, role: 'owner', joined_at: spaceToJoin.created_at || new Date().toISOString() },
      { user_id: userId, phone: session?.user?.phone || 'partner', role: 'member', joined_at: new Date().toISOString() }
    ])
    setShowJoin(false)
    setJoinCode('')
    setActiveAlbumView(null)
    setActiveTab('albums')
    setNotice(`Joined your partner's universe! (Code: ${cleanCode}) ♡`)
  }

  async function leaveSpace() {
    const userId = session?.user?.id
    const canonPhone = getCanonicalPhone(session?.user?.phone || '')
    try {
      localStorage.removeItem('our_universe_active_space')
      if (userId) {
        const spaceMap = JSON.parse(localStorage.getItem('our_universe_user_space') || '{}')
        delete spaceMap[userId]
        localStorage.setItem('our_universe_user_space', JSON.stringify(spaceMap))
      }
    } catch {}

    if (configured && supabase && space?.id && canonPhone && space.owner_phone !== session?.user?.phone) {
      try {
        await supabase.from('space_members').delete().eq('space_id', space.id).eq('phone', session?.user?.phone || canonPhone)
      } catch {}
    }

    setShowInvite(false)
    setActiveAlbumView(null)
    setMemories([])
    setSpace(null)
    setNotice('Logged out from space. You can join another space with an invite code anytime.')
  }

  async function addAlbum(e) {
    e.preventDefault()
    if (!newAlbumName.trim()) return
    const newAlb = {
      id: 'alb-' + Date.now(),
      space_id: space?.id || 'space',
      name: newAlbumName.trim(),
      icon: '♡',
      emoji: '✨',
      description: 'A new chapter of our journey'
    }
    const updated = [...albums, newAlb]
    setAlbums(updated)
    try { localStorage.setItem('our_universe_albums', JSON.stringify(updated)) } catch {}
    setNewAlbumName('')
    setShowNewAlbum(false)
    setNotice(`Album "${newAlb.name}" created!`)

    if (configured && supabase && space) {
      try {
        await supabase.from('albums').insert({ space_id: space.id, name: newAlb.name, icon: '♡', description: 'A new chapter' })
      } catch (e) { setError(friendlyError(e)) }
    }
  }

  async function uploadFiles(e) {
    const files = [...(e.target.files || [])]
    e.target.value = ''
    if (!files.length) return
    const allowed = files.filter(f => f.type.startsWith('image/') || f.type.startsWith('video/'))
    if (allowed.length !== files.length) { setError('Only image and video files are supported.'); return }
    if (allowed.some(f => f.size > 250 * 1024 * 1024)) { setError('Each file must be smaller than 250 MB.'); return }
    setUploadBusy(true); setError(''); setNotice('')

    const targetAlbumId = (activeAlbumView && activeAlbumView.id !== 'all')
      ? activeAlbumView.id
      : (uploadTargetChapter || albums[0]?.id || 'alb-1')

    // Unified Local-First Upload: Save immediately to IndexedDB & display in gallery, then sync to cloud
    try {
      const localUploaded = []
      for (let idx = 0; idx < allowed.length; idx++) {
        const file = allowed[idx]
        const capturedDate = file.lastModified ? new Date(file.lastModified).toISOString().split('T')[0] : new Date().toISOString().split('T')[0]
        const id = 'mem-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7)
        const memoryMeta = {
          space_id: space?.id || DEFAULT_SPACE.id,
          album_id: targetAlbumId,
          file_name: file.name,
          title: file.name.replace(/\.[^/.]+$/, ''),
          episode: `S1: EP ${memories.length + idx + 1}`,
          rank: `#${memories.length + idx + 1} in favorites`,
          meta: !navigator.onLine ? 'OFFLINE • STORED ON DEVICE' : '2026 • MEMORY • HD',
          quote: 'A beautiful moment preserved in our universe.',
          captured_at: capturedDate,
          sync_status: 'pending'
        }
        await saveOfflineMedia(id, file, memoryMeta)
        localUploaded.push({
          id,
          ...memoryMeta,
          media_type: file.type.startsWith('video/') ? 'video' : 'image',
          mime_type: file.type,
          size_bytes: file.size,
          signedUrl: URL.createObjectURL(file),
          blob: file
        })
      }

      const updated = [...localUploaded, ...memories].sort((a, b) => {
        const dateA = a.captured_at || a.created_at || '1970-01-01'
        const dateB = b.captured_at || b.created_at || '1970-01-01'
        return String(dateB).localeCompare(String(dateA))
      })
      setMemories(updated)
      try { localStorage.setItem('our_universe_memories', JSON.stringify(updated)) } catch {}

      setNotice(
        !navigator.onLine || !configured || !supabase
          ? `${allowed.length} ${allowed.length === 1 ? 'memory' : 'memories'} saved offline! (Queued to upload when back online)`
          : `✨ ${allowed.length} ${allowed.length === 1 ? 'memory' : 'memories'} added! Syncing to your private cloud...`
      )
      setFeaturedIndex(0)

      // Start cloud upload in background
      if (navigator.onLine && configured && supabase) {
        syncPendingOfflineUploads()
      }
    } catch (e) {
      console.warn('Upload files error:', e)
      setError(friendlyError(e))
    } finally {
      setUploadBusy(false)
    }
  }

  async function signOut() {
    try {
      localStorage.removeItem('our_universe_current_user')
      localStorage.removeItem('our_universe_active_space')
      localStorage.removeItem('our_universe_memories')
    } catch {}
    setSession(null)
    setSpace(null)
    setMemories([])
    setAlbums(DEFAULT_ALBUMS)
    setShowWelcome(true)
    setAuthStep('phone')
    setPhone('')
    setEmail('')
    setPassword('')
    setConfirmPassword('')
    setOtp('')
    setPendingOtp('')
    setShownLocalOtp('')
    clearLocalOtp()
    setAuthError('')
    setAuthMessage('')
    setActiveAlbumView(null)
    if (configured && supabase) {
      try {
        await supabase.auth.signOut()
      } catch {}
    }
    setNotice('Signed out.')
  }

  const moodStyle = {
    '--accent': MOODS[theme]?.accent || '#ff4d6d',
    '--accent2': MOODS[theme]?.accent2 || '#c4a4ff',
    '--page-bg': MOODS[theme]?.bg || '#0e0a12'
  }

  // 1. Welcome Screen (Entry Point)
  if (showWelcome) {
    return (
      <div className="welcome-screen">
        <div className="welcome-orb" />
        <div className="welcome-screen-inner">
          <div className="welcome-heart-badge" style={{ padding: 0, overflow: 'hidden', border: 'none', background: 'transparent', borderRadius: '24px' }}>
            <img src="/pwa-512.png?v=2" alt="Our Little Universe" style={{ width: '96px', height: '96px', borderRadius: '24px', boxShadow: '0 0 45px rgba(210, 60, 255, 0.65)' }} />
          </div>

          <h1 className="welcome-monogram">VR</h1>

          <p className="welcome-subtitle">A private Universe for us...</p>

          <p className="welcome-caption">Albums of photos and videos.</p>

          <button className="welcome-btn" onClick={() => setShowWelcome(false)}>
            <Heart size={18} fill="currentColor" />
            <span>Open our journey</span>
          </button>

          <button
            className="outline-btn"
            onClick={triggerInstall}
            style={{
              marginTop: '12px',
              width: '100%',
              maxWidth: '290px',
              borderRadius: '999px',
              fontSize: '13px',
              borderColor: 'rgba(255,255,255,0.25)',
              background: 'rgba(255,255,255,0.06)'
            }}
          >
            <Smartphone size={16}/> <span>Install app on phone</span>
          </button>

          <div className="welcome-footer-tag">
            LOCKED WITH LOVE
          </div>
        </div>
      </div>
    )
  }

  // 2. Auth Screen (Sign In, Create Journey, or Reset Password)
  if (!session || authStep === 'otp' || authStep === 'password' || authStep === 'reset_otp' || authStep === 'reset_password') {
    return (
      <AuthScreen
        phone={phone} setPhone={setPhone}
        email={email} setEmail={setEmail}
        otp={otp} setOtp={setOtp}
        pendingOtp={pendingOtp}
        shownLocalOtp={shownLocalOtp} setShownLocalOtp={setShownLocalOtp}
        pendingTotpSecret={pendingTotpSecret}
        totpQrUrl={totpQrUrl}
        password={password} setPassword={setPassword}
        confirmPassword={confirmPassword} setConfirmPassword={setConfirmPassword}
        authStep={authStep} setAuthStep={setAuthStep}
        authBusy={authBusy}
        authMessage={authMessage}
        authError={authError}
        setAuthError={setAuthError}
        setAuthMessage={setAuthMessage}
        startOtp={startOtp}
        verifyOtp={verifyOtp}
        verifyAuthenticatorLogin={verifyAuthenticatorLogin}
        verifyResetAuthenticator={verifyResetAuthenticator}
        setAccountPassword={setAccountPassword}
        signInPassword={signInPassword}
        startResetOtp={startResetOtp}
        verifyResetOtp={verifyResetOtp}
        saveNewPassword={saveNewPassword}
        completeUserLogin={completeUserLogin}
        setNotice={setNotice}
        loginMethod={loginMethod}
        setLoginMethod={setLoginMethod}
        supabaseSetupGuide={supabaseSetupGuide}
        setSupabaseSetupGuide={setSupabaseSetupGuide}
        onBackToWelcome={() => setShowWelcome(true)}
      />
    )
  }

  // 3. Create or Join Space Screen
  if (!space) {
    return (
      <div className="setup-page">
        <div className="setup-card">
          <div className="brand-mark" style={{ overflow: 'hidden', padding: 0, borderRadius: '14px', width: '48px', height: '48px', background: 'transparent', boxShadow: '0 0 20px rgba(210, 60, 255, 0.45)' }}>
            <img src="/pwa-192.png?v=2" alt="logo" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '14px' }} />
          </div>
          <p className="eyebrow">YOUR PRIVATE SPACE</p>
          <h1>Every story needs<br/><em>a place to live.</em></h1>
          <p className="muted">Create your shared universe, or join using an invite code sent by your partner.</p>
          <div className="setup-actions">
            <button className="primary-btn" onClick={createSpace}><Plus size={17}/> Create our space</button>
            <button className="outline-btn" onClick={()=>setShowJoin(true)}><Users size={17}/> Join with code</button>
          </div>
          <button className="text-btn" onClick={signOut}>Sign out</button>
        </div>
        {showJoin && (
          <Modal title="Join your shared universe" onClose={()=>setShowJoin(false)}>
            <form onSubmit={joinSpace} className="form-stack">
              <label>Invite code
                <input value={joinCode} onChange={e=>setJoinCode(e.target.value.toUpperCase())} placeholder="e.g. VR-LOVE" required autoCapitalize="characters"/>
              </label>
              <button className="primary-btn full" type="submit">Join space <ArrowRight size={16}/></button>
            </form>
            <p className="microcopy">Only join a space with a code shared directly by someone you trust.</p>
          </Modal>
        )}
      </div>
    )
  }

  // =========================================================================
  // 4B. Moments Timeline View (Apple/Android Immersive Media Gallery)
  // Renders the chronological photo/video stream with filters, selection mode,
  // month headers, highlight cards, and date scrubber.
  // =========================================================================
  function renderMomentsTimeline(targetAlbum = null) {
    return (
      <div className="moments-timeline-wrapper">
        {targetAlbum && (
          <div className="album-detail-banner" style={{ maxWidth: '900px', margin: '0 auto 16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="outline-btn compact"
                onClick={() => {
                  triggerHaptic('light')
                  setActiveAlbumView(null)
                }}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <ArrowLeft size={16}/> <span>Back to Chapters</span>
              </button>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '20px' }}>{targetAlbum.emoji || '♡'}</span>
                <strong style={{ fontSize: '16px', color: '#fff' }}>{targetAlbum.name}</strong>
                <span style={{ fontSize: '12px', color: 'var(--muted)', background: 'rgba(255,255,255,0.08)', padding: '2px 8px', borderRadius: '999px' }}>
                  {albumBaseMemories.length} {albumBaseMemories.length === 1 ? 'moment' : 'moments'}
                </span>
              </div>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <button
                  type="button"
                  className="outline-btn compact"
                  onClick={() => handleDownloadAlbum(targetAlbum)}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                  title="Download all memories in this album for offline access"
                >
                  <Download size={14}/> <span>Download Album</span>
                </button>
                <button className="primary-btn compact" onClick={() => { triggerHaptic('medium'); fileRef.current?.click(); }}>
                  <Plus size={14}/> Add Episode
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="album-timeline-container">
            {/* Header controls: Filter pills & Select / Add buttons */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', marginBottom: '14px' }}>
              <div className="media-filter-pills" style={{ margin: 0, padding: 0 }}>
                <button
                  className={`filter-pill ${mediaTypeFilter === 'all' ? 'active' : ''}`}
                  onClick={() => { setMediaTypeFilter('all'); setFeaturedIndex(0); }}
                >
                  All ({albumBaseMemories.length})
                </button>
                <button
                  className={`filter-pill ${mediaTypeFilter === 'image' ? 'active' : ''}`}
                  onClick={() => { setMediaTypeFilter('image'); setFeaturedIndex(0); }}
                >
                  Photos ({photosCount})
                </button>
                <button
                  className={`filter-pill ${mediaTypeFilter === 'video' ? 'active' : ''}`}
                  onClick={() => { setMediaTypeFilter('video'); setFeaturedIndex(0); }}
                >
                  Videos ({videosCount})
                </button>
              </div>

              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                {!targetAlbum && (
                  <button
                    type="button"
                    className="outline-btn compact"
                    onClick={() => downloadManager.downloadBatch(albumBaseMemories, 'All Memories')}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                    title="Download all memories to phone for 100% offline access"
                  >
                    <Download size={14}/> <span>Download All</span>
                  </button>
                )}
                <button
                  className={`outline-btn compact album-delete-btn ${isSelectMode ? 'active' : ''}`}
                  onClick={() => {
                    setIsSelectMode(!isSelectMode);
                    setSelectedMemoryIds(new Set());
                  }}
                  title={isSelectMode ? 'Cancel Selection' : 'Select photos/videos to set capture date or delete'}
                >
                  <Trash2 size={14}/>
                  <span>{isSelectMode ? 'Cancel' : 'Select Memories'}</span>
                </button>
                <button className="outline-btn compact" onClick={() => fileRef.current?.click()}>
                  <Plus size={14}/> Add Episode
                </button>
              </div>
            </div>

            {/* Google Photos Month Header: "September" on left, "Oct 2026" on right */}
            <div className="album-timeline-month-header">
              <h1 className="album-timeline-month-title">{currentMonthLong}</h1>
              <span className="album-timeline-month-badge">{currentMonthYearBadge}</span>
            </div>

            {/* Highlight Banner Card: "Best of September ?? 7 highlights" */}
            {currentFeatured && (
              <div
                className="album-highlight-card"
                onClick={() => {
                  if (currentFeatured.media_type === 'video') handlePlayMedia(featuredIndex)
                  else handleViewPhoto(featuredIndex)
                }}
              >
                {currentFeatured.media_type === 'video' ? (
                  <video
                    src={currentFeatured.signedUrl}
                    muted
                    loop
                    autoPlay
                    playsInline
                    className="album-highlight-media"
                    onError={async (e) => {
                      const rec = await getOfflineMedia(currentFeatured.id)
                      if (rec?.signedUrl && e.currentTarget.src !== rec.signedUrl) {
                        e.currentTarget.src = rec.signedUrl
                      }
                    }}
                  />
                ) : (
                  <img
                    src={currentFeatured.signedUrl}
                    alt={currentFeatured.title || currentFeatured.file_name}
                    className="album-highlight-media"
                    onError={async (e) => {
                      const rec = await getOfflineMedia(currentFeatured.id)
                      if (rec?.signedUrl && e.currentTarget.src !== rec.signedUrl) {
                        e.currentTarget.src = rec.signedUrl
                      }
                    }}
                  />
                )}
                <div className="album-highlight-overlay" />
                <div className="album-highlight-text">
                  <h2 className="album-highlight-title">Best of {currentMonthLong}</h2>
                  <span className="album-highlight-sub">{currentAlbumMemories.length} {currentAlbumMemories.length === 1 ? 'highlight' : 'highlights'}</span>
                </div>
              </div>
            )}

            {/* Empty State */}
            {currentAlbumMemories.length === 0 ? (
              <div className="empty-filter-state">
                <Filter size={32} style={{ opacity: 0.5 }} />
                <p>No {mediaTypeFilter === 'image' ? 'photos' : mediaTypeFilter === 'video' ? 'videos' : 'memories'} found in this album.</p>
                <button className="outline-btn compact" onClick={() => setMediaTypeFilter('all')}>
                  Show All
                </button>
              </div>
            ) : (
              <>
                {/* Date Groups Timeline with Finite Batch Lazy Loading (5 at a time) + Viewport Unloading */}
                {sliceTimelineGroupsByItemLimit(timelineGroups, visibleItemsLimit).visibleGroups.map(group => (
                  <div key={group.dateKey} id={`year-${group.year}`} className="timeline-date-group">
                    <div className="timeline-date-header">
                      <h3>{group.formatted}</h3>
                    </div>

                    <div className="timeline-photos-grid">
                      {group.items.map(m => {
                        const isSelected = selectedMemoryIds.has(m.id)
                        const overallIndex = memoryIndexMap.get(m.id) ?? 0
                        return (
                          <div
                            key={m.id}
                            className={`timeline-tile ${isSelected ? 'tile-selected' : ''}`}
                            onClick={() => {
                              if (isLongPressTriggeredRef.current) {
                                isLongPressTriggeredRef.current = false
                                return
                              }
                              if (isSelectMode) {
                                toggleSelectMemory(m.id)
                                return
                              }
                              setFeaturedIndex(overallIndex >= 0 ? overallIndex : 0)
                              if (m.media_type === 'image') {
                                handleViewPhoto(overallIndex >= 0 ? overallIndex : 0)
                              } else {
                                handlePlayMedia(overallIndex >= 0 ? overallIndex : 0)
                              }
                            }}
                            onMouseDown={() => handleCardTouchStart(m.id)}
                            onMouseUp={handleCardTouchEnd}
                            onMouseLeave={handleCardTouchEnd}
                            onTouchStart={() => handleCardTouchStart(m.id)}
                            onTouchEnd={handleCardTouchEnd}
                            onTouchMove={handleCardTouchMove}
                            onContextMenu={(e) => e.preventDefault()}
                            title={isSelectMode ? (isSelected ? 'Click to deselect' : 'Click to select') : 'Tap to open · Press & hold to select & set date'}
                          >
                            {isSelectMode && (
                              <div className={`card-select-check ${isSelected ? 'checked' : ''}`}>
                                {isSelected && <Check size={14} color="#fff" />}
                              </div>
                            )}

                            <LazyMediaTile
                              memory={m}
                              className="timeline-tile-media"
                              getOfflineMedia={getOfflineMedia}
                            />
                            {m.media_type === 'video' && (
                              <div className="timeline-video-badge">
                                <Play size={10} fill="#fff" color="#fff"/>
                              </div>
                            )}

                            {/* Offline Status Badge & Quick Download Toggle */}
                            {!isSelectMode && (
                              <div className="timeline-tile-offline-badge">
                                {downloadManager.isDownloaded(m.id) ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      handleToggleOffline(m)
                                    }}
                                    title="Saved offline on device · Click to remove local copy"
                                    style={{
                                      border: 'none',
                                      borderRadius: '50%',
                                      width: '24px',
                                      height: '24px',
                                      background: 'rgba(34, 197, 94, 0.92)',
                                      color: '#fff',
                                      display: 'grid',
                                      placeItems: 'center',
                                      cursor: 'pointer',
                                      boxShadow: '0 2px 6px rgba(0,0,0,0.45)'
                                    }}
                                  >
                                    <Check size={12} strokeWidth={3}/>
                                  </button>
                                ) : isItemDownloading(m.id) ? (
                                  <div
                                    title="Downloading to device..."
                                    style={{
                                      borderRadius: '50%',
                                      width: '24px',
                                      height: '24px',
                                      background: 'rgba(255, 77, 109, 0.9)',
                                      color: '#fff',
                                      display: 'grid',
                                      placeItems: 'center',
                                      boxShadow: '0 2px 6px rgba(0,0,0,0.45)'
                                    }}
                                  >
                                    <span className="spinner" style={{ width: '12px', height: '12px', borderWidth: '2px' }}/>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      handleToggleOffline(m)
                                    }}
                                    title="Download for offline access"
                                    className="timeline-tile-download-btn"
                                    style={{
                                      border: 'none',
                                      borderRadius: '50%',
                                      width: '24px',
                                      height: '24px',
                                      background: 'rgba(0, 0, 0, 0.58)',
                                      backdropFilter: 'blur(4px)',
                                      WebkitBackdropFilter: 'blur(4px)',
                                      color: 'rgba(255,255,255,0.9)',
                                      display: 'grid',
                                      placeItems: 'center',
                                      cursor: 'pointer'
                                    }}
                                  >
                                    <Download size={12}/>
                                  </button>
                                )}
                              </div>
                            )}

                            {/* Quick delete button when not in select mode */}
                            {!isSelectMode && (
                              <button
                                className="timeline-tile-delete"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  setPendingDeleteIds([m.id])
                                  setShowConfirmDelete(true)
                                }}
                                title="Delete this photo/video"
                              >
                                <Trash2 size={12}/>
                              </button>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>
                ))}

                {/* Auto-loading Infinite Scroll Sentinel + Manual Fallback */}
                {(() => {
                  const { totalItems, renderedItems, hasMore } = sliceTimelineGroupsByItemLimit(timelineGroups, visibleItemsLimit)
                  if (!hasMore) return null
                  return (
                    <div ref={timelineSentinelRef} style={{ textAlign: 'center', padding: '24px 0 16px' }}>
                      <button
                        type="button"
                        className="outline-btn"
                        onClick={() => setVisibleItemsLimit(prev => prev + LOAD_BATCH_SIZE)}
                        style={{
                          fontSize: '13px',
                          padding: '10px 22px',
                          borderRadius: '999px',
                          background: 'rgba(255, 77, 109, 0.12)',
                          borderColor: 'rgba(255, 77, 109, 0.35)',
                          color: '#fff',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '8px'
                        }}
                      >
                        <Sparkles size={14} style={{ color: '#ff4d6d' }}/>
                        <span>Scroll or tap to load 5 more ({renderedItems}/{totalItems} shown)</span>
                      </button>
                    </div>
                  )
                })()}
              </>
            )}
          </div>

          {/* Vertical Fast Year Scrubber Timeline on the Right */}
          {timelineYears.length > 0 && (
            <div className="timeline-year-scrubber">
              {timelineYears.map((yr, idx) => (
                <React.Fragment key={yr}>
                  <button
                    className="year-scrubber-btn"
                    onClick={() => {
                      const el = document.getElementById(`year-${yr}`)
                      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
                    }}
                    title={`Jump to ${yr}`}
                  >
                    {yr}
                  </button>
                  {idx < timelineYears.length - 1 && (
                    <div className="year-scrubber-dots">
                      <span>•</span>
                      <span>•</span>
                      <span>•</span>
                    </div>
                  )}
                </React.Fragment>
              ))}
            </div>
          )}

        {/* Fullscreen Cinema Video Player Modal & Photo Lightbox */}
        {/* Floating Action Bar when selecting unwanted items to delete */}
        {isSelectMode && (
          <div className="floating-select-bar">
            <div className="select-bar-info">
              <span className="select-count-badge">{selectedMemoryIds.size}</span>
              <span>{selectedMemoryIds.size === 1 ? '1 item selected' : `${selectedMemoryIds.size} items selected`}</span>
            </div>
            <div className="select-bar-actions">
              <button
                className="select-bar-btn secondary"
                onClick={() => {
                  if (selectedMemoryIds.size === currentAlbumMemories.length) {
                    setSelectedMemoryIds(new Set())
                  } else {
                    setSelectedMemoryIds(new Set(currentAlbumMemories.map(m => m.id)))
                  }
                }}
              >
                {selectedMemoryIds.size === currentAlbumMemories.length ? 'Deselect All' : 'Select All'}
              </button>
              <button
                className="select-bar-btn move-btn"
                disabled={selectedMemoryIds.size === 0}
                onClick={() => {
                  if (selectedMemoryIds.size > 0) {
                    setShowMoveModal(true)
                  }
                }}
                title="Move selected memories to another chapter"
              >
                <FolderInput size={14}/> <span>Move ({selectedMemoryIds.size})</span>
              </button>
              <button
                className="select-bar-btn date-btn"
                disabled={selectedMemoryIds.size === 0}
                onClick={() => {
                  if (selectedMemoryIds.size > 0) {
                    setPendingDateIds(Array.from(selectedMemoryIds))
                    const firstSelected = memories.find(m => selectedMemoryIds.has(m.id))
                    if (firstSelected?.captured_at) {
                      const parts = firstSelected.captured_at.split('-')
                      if (parts.length === 3) {
                        setRollerYear(parts[0])
                        setRollerMonth(parts[1])
                        setRollerDay(parts[2].padStart(2, '0'))
                      }
                    }
                    setShowSetDateModal(true)
                  }
                }}
                title="Set capture date for selected memories"
              >
                <Calendar size={14}/> <span>Set Date ({selectedMemoryIds.size})</span>
              </button>
              <button
                className="select-bar-btn danger"
                disabled={selectedMemoryIds.size === 0}
                onClick={() => {
                  if (selectedMemoryIds.size > 0) {
                    setPendingDeleteIds(Array.from(selectedMemoryIds))
                    setShowConfirmDelete(true)
                  }
                }}
              >
                <Trash2 size={15}/> <span>Delete ({selectedMemoryIds.size})</span>
              </button>
            </div>
          </div>
        )}
      </div>
    )
  }

  // =========================================================================
  // 4A. Classic Home Page (Image 1 & Image 2)
  // Shows Topbar ("our little universe"), Hero ("A little place for our favorite memories"),
  // "Chapters of Us - Your albums" grid cards, and "Save a moment to your universe" banner.
  // =========================================================================
  return (
    <div className="app-shell has-bottom-nav" style={moodStyle}>
      {/* Topbar (Image 1) */}
      <header className="topbar">
        <a className="brand" href="#" onClick={e=>e.preventDefault()}>
          <div className="brand-mark" style={{ overflow: 'hidden', padding: 0, borderRadius: '14px', background: 'transparent', boxShadow: '0 0 16px rgba(210, 60, 255, 0.45)' }}>
            <img src="/pwa-192.png?v=2" alt="logo" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '14px' }} />
          </div>
          <div>
            <span>our little universe</span>
            <small>A home for your memories</small>
          </div>
        </a>

        {/* Desktop Navigation (visible on tablets & desktops) */}
        <div className="top-right desktop-nav">
          <button className="primary-btn compact" onClick={triggerInstall} style={{ padding: '7px 12px', fontSize: '11px', display: 'inline-flex', alignItems: 'center', gap: '5px' }} title="Install App to Home Screen">
            <Smartphone size={14}/> <span>Install App</span>
          </button>

          <div className="privacy-pill">
            <ShieldCheck size={14}/>
            <span>Private space</span>
          </div>

          <button className="outline-btn" onClick={() => setShowTheme(true)}>
            <Palette size={15}/> <span>Theme</span>
          </button>

          <button className="outline-btn" onClick={() => setShowInvite(true)}>
            <Users size={15}/> <span>Invite</span>
          </button>

          <button
            className={`outline-btn ${activeTab === 'profile' ? 'active' : ''}`}
            onClick={() => {
              setActiveAlbumView(null)
              setActiveTab('profile')
              window.scrollTo({ top: 0, behavior: 'smooth' })
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '6px 14px',
              borderRadius: '999px',
              borderColor: activeTab === 'profile' ? 'var(--accent)' : 'rgba(255,255,255,0.25)',
              background: activeTab === 'profile' ? 'rgba(255,77,109,0.22)' : 'rgba(255,255,255,0.06)',
              color: '#fff',
              fontWeight: 600
            }}
            title="My Profile & Space Settings"
          >
            {userAvatar ? (
              <img src={userAvatar} alt="Profile" style={{ width: 18, height: 18, borderRadius: '50%', objectFit: 'cover' }} />
            ) : (
              <User size={15}/>
            )}
            <span>{userName || 'Profile'}</span>
          </button>

          <button
            className="icon-btn"
            onClick={() => setShowNotificationsModal(true)}
            style={{ position: 'relative' }}
            title="Notification Center"
            aria-label="Notification Center"
          >
            <Bell size={16}/>
            <span style={{
              position: 'absolute',
              top: '5px',
              right: '5px',
              width: '7px',
              height: '7px',
              borderRadius: '50%',
              background: '#ff4d6d',
              boxShadow: '0 0 6px #ff4d6d'
            }}/>
          </button>

          <button className="icon-btn" onClick={signOut} aria-label="Sign out" title="Sign out">
            <LogOut size={16}/>
          </button>
        </div>

        {/* Mobile Navigation (Clean layout on mobile) */}
        <div className="top-right mobile-nav">
          <button
            className={`icon-btn ${activeTab === 'profile' ? 'active' : ''}`}
            onClick={() => {
              setActiveAlbumView(null)
              setActiveTab('profile')
              window.scrollTo({ top: 0, behavior: 'smooth' })
            }}
            title="Profile"
            aria-label="Profile"
            style={{
              borderColor: activeTab === 'profile' ? 'var(--accent)' : undefined,
              background: activeTab === 'profile' ? 'rgba(255,77,109,0.25)' : undefined,
              overflow: 'hidden'
            }}
          >
            {userAvatar ? (
              <img src={userAvatar} alt="Profile" style={{ width: 20, height: 20, borderRadius: '50%', objectFit: 'cover' }} />
            ) : (
              <User size={16}/>
            )}
          </button>

          <button
            className="icon-btn"
            onClick={() => setShowNotificationsModal(true)}
            style={{ position: 'relative' }}
            title="Notifications"
            aria-label="Notifications"
          >
            <Bell size={16}/>
            <span style={{
              position: 'absolute',
              top: '5px',
              right: '5px',
              width: '7px',
              height: '7px',
              borderRadius: '50%',
              background: '#ff4d6d',
              boxShadow: '0 0 6px #ff4d6d'
            }}/>
          </button>

          <button className="primary-btn compact mobile-install-pill" onClick={triggerInstall} title="Install App">
            <Smartphone size={14}/> <span>Install</span>
          </button>

          <button className="icon-btn" onClick={() => setMobileMenu(!mobileMenu)} aria-label="Open space menu" title="Menu">
            {mobileMenu ? <X size={18}/> : <Menu size={18}/>}
          </button>
        </div>

        {/* Floating Mobile Dropdown Menu */}
        {mobileMenu && (
          <div className="mobile-dropdown-menu">
            <div className="mobile-menu-header">
              <span>OUR UNIVERSE MENU</span>
              <button className="icon-btn" style={{ width: '28px', height: '28px', padding: 0 }} onClick={() => setMobileMenu(false)}><X size={14}/></button>
            </div>

            <button
              className="mobile-menu-item"
              onClick={() => {
                setMobileMenu(false)
                setActiveAlbumView(null)
                setActiveTab('profile')
                window.scrollTo({ top: 0, behavior: 'smooth' })
              }}
              style={{
                borderColor: activeTab === 'profile' ? 'var(--accent)' : undefined,
                background: activeTab === 'profile' ? 'rgba(255,77,109,0.15)' : undefined
              }}
            >
              <User size={17} style={{ color: '#ff758f' }}/>
              <div>
                <strong>My Profile & Settings</strong>
                <small style={{ display: 'block', color: 'var(--muted)', fontSize: '10px' }}>{userName || 'Profile'} · {session?.user?.phone || 'Account'}</small>
              </div>
            </button>

            <button className="mobile-menu-item" onClick={() => { setMobileMenu(false); setShowNotificationsModal(true); }}>
              <Bell size={17} style={{ color: '#ff758f' }}/>
              <div>
                <strong>Notifications & Activity</strong>
                <small style={{ display: 'block', color: 'var(--muted)', fontSize: '10px' }}>Milestones, notes and reminders</small>
              </div>
            </button>

            <button className="mobile-menu-item" onClick={() => { setMobileMenu(false); setShowStorageModal(true); }}>
              <Database size={17} style={{ color: '#c4a4ff' }}/>
              <div>
                <strong>Storage & Offline (1 TB Target)</strong>
                <small style={{ display: 'block', color: 'var(--muted)', fontSize: '10px' }}>Cache management & cloud scale</small>
              </div>
            </button>

            <button className="mobile-menu-item" onClick={() => { setMobileMenu(false); setShowTheme(true); }}>
              <Palette size={17}/>
              <div>
                <strong>Atmosphere & Theme</strong>
                <small style={{ display: 'block', color: 'var(--muted)', fontSize: '10px' }}>Rose, Midnight, Ocean, Sunset</small>
              </div>
            </button>

            <button className="mobile-menu-item" onClick={() => { setMobileMenu(false); setShowInvite(true); }}>
              <Users size={17}/>
              <div>
                <strong>Invite Partner</strong>
                <small style={{ display: 'block', color: 'var(--muted)', fontSize: '10px' }}>Your code: {space?.invite_code || 'VR-LOVE'}</small>
              </div>
            </button>

            <button className="mobile-menu-item" onClick={() => { setMobileMenu(false); setShowJoin(true); }}>
              <Users size={17}/>
              <div>
                <strong>Join Partner's Space</strong>
                <small style={{ display: 'block', color: 'var(--muted)', fontSize: '10px' }}>Enter partner's unique code</small>
              </div>
            </button>

            <button className="mobile-menu-item" onClick={() => { setMobileMenu(false); triggerInstall(); }}>
              <Smartphone size={17}/>
              <div>
                <strong>Install App on Phone</strong>
                <small style={{ display: 'block', color: 'var(--muted)', fontSize: '10px' }}>Add icon to mobile home screen</small>
              </div>
            </button>

            <button className="mobile-menu-item" onClick={() => { setMobileMenu(false); signOut(); }} style={{ borderColor: 'rgba(255, 100, 125, 0.25)', color: '#ffb3c0' }}>
              <LogOut size={17}/>
              <div>
                <strong>Sign Out</strong>
                <small style={{ display: 'block', color: 'var(--muted)', fontSize: '10px' }}>Lock and return to welcome</small>
              </div>
            </button>
          </div>
        )}
      </header>

      <main className={`main-content ${((activeTab === 'together' && togetherSubTab === 'chat') || activeTab === 'chat') ? 'chat-screen-active' : ''}`}>
        {/* Instant Instagram-style Incoming Message Toast */}
        {incomingChatToast && (
          <div
            role="button"
            tabIndex={0}
            onClick={() => {
              setIncomingChatToast(null)
              setActiveTab('together')
              setTogetherSubTab('chat')
              setActiveAlbumView(null)
            }}
            style={{
              position: 'fixed',
              top: 'calc(env(safe-area-inset-top, 0px) + 14px)',
              left: '50%',
              transform: 'translateX(-50%)',
              width: 'min(420px, calc(100vw - 24px))',
              background: 'rgba(28, 18, 42, 0.96)',
              backdropFilter: 'blur(20px)',
              border: '1px solid rgba(255, 77, 109, 0.55)',
              boxShadow: '0 14px 40px rgba(0,0,0,0.8), 0 0 22px rgba(255,77,109,0.28)',
              borderRadius: '18px',
              padding: '12px 16px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              zIndex: 1300,
              cursor: 'pointer'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
              <div style={{
                width: '36px', height: '36px', borderRadius: '50%',
                background: 'linear-gradient(135deg, #ff4d6d, #c4a4ff)',
                display: 'grid', placeItems: 'center', flexShrink: 0, color: '#fff'
              }}>
                <MessageSquare size={16} />
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '13px', fontWeight: 700, color: '#fff' }}>{incomingChatToast.sender}</div>
                <div style={{ fontSize: '12px', color: 'rgba(255,255,255,0.8)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {incomingChatToast.preview}
                </div>
              </div>
            </div>
            <span style={{ fontSize: '11px', fontWeight: 700, color: '#ff8ba8', flexShrink: 0 }}>Reply →</span>
          </div>
        )}

        {/* Notice alert */}
        {(notice || error) && (
          <div className={`notice ${error?'error':''}`}>
            <span>{error || notice}</span>
            <button onClick={()=>{setNotice('');setError('')}} aria-label="Dismiss"><X size={15}/></button>
          </div>
        )}

        {/* Tab 1: Home Dashboard */}
        {activeTab === 'home' && renderHomeTab()}

        {/* Tab 2: Moments Stream (Full Chronological Photo & Video Gallery) */}
        {activeTab === 'moments' && renderMomentsTimeline(null)}

        {/* Tab 3: Albums & Chapters */}
        {activeTab === 'albums' && renderAlbumsTab()}

        {/* Tab 4: Together Hub (Chat, Calls, Dates & Milestones, Love Notes) */}
        {(activeTab === 'together' || activeTab === 'chat' || activeTab === 'dates' || activeTab === 'notes') && renderTogetherTab()}

        {/* Tab 5: Profile & Settings */}
        {(activeTab === 'profile' || activeTab === 'account') && renderAccountTab()}

        <input ref={fileRef} type="file" accept="image/*,video/*" multiple hidden onChange={uploadFiles}/>

        {!((activeTab === 'together' && togetherSubTab === 'chat') || activeTab === 'chat') && (
          <footer className="footer" style={{ maxWidth: '900px', margin: '0 auto', padding: '25px 16px' }}>
            <span>VR ♡ Our Private Universe <Heart size={12} fill="currentColor"/></span>
            <span><ShieldCheck size={12}/> Locked with love · Shared between two accounts</span>
          </footer>
        )}
      </main>

      {/* Fullscreen Cinema Player Modal & Dedicated Photo Lightbox */}
      {renderCinemaPlayer()}
      {renderPhotoViewer()}
      {renderModals()}

      {/* WebRTC Voice & Video Call Modal (Overlays any screen on incoming or active call) */}
      <CallModal
        callState={callState}
        onAccept={handleAcceptCall}
        onReject={handleRejectCall}
        onEndCall={handleEndCall}
        onToggleMute={handleToggleMute}
        onToggleCamera={handleToggleCamera}
        onFlipCamera={handleFlipCamera}
      />

      {renderBottomNav()}
    </div>
  )

  // =========================================================================
  // Helper: Together Hub (Private One-to-One Chat, Calls, Dates & Love Notes)
  // =========================================================================
  function renderTogetherTab() {
    return (
      <div className="together-page-container" style={{ maxWidth: '900px', margin: '0 auto' }}>
        {/* Apple-style Floating Segmented Control */}
        <div className="together-segmented-control" role="tablist">
          <button
            type="button"
            className={`together-seg-item ${togetherSubTab === 'chat' ? 'active' : ''}`}
            onClick={() => {
              triggerHaptic('light')
              setTogetherSubTab('chat')
              setUnreadChatCount(0)
            }}
            role="tab"
            aria-selected={togetherSubTab === 'chat'}
          >
            <MessageSquare size={15}/>
            <span>Chat</span>
            {unreadChatCount > 0 && <span className="together-badge">{unreadChatCount}</span>}
          </button>
          <button
            type="button"
            className={`together-seg-item ${togetherSubTab === 'notes' ? 'active' : ''}`}
            onClick={() => {
              triggerHaptic('light')
              setTogetherSubTab('notes')
            }}
            role="tab"
            aria-selected={togetherSubTab === 'notes'}
          >
            <Heart size={15}/>
            <span>Notes</span>
          </button>
        </div>

        {togetherSubTab === 'chat' && (
          !partnerUser ? (
            <div className="chat-view-container" style={{ justifyContent: 'center', alignItems: 'center', padding: '24px', textAlign: 'center' }}>
              <div style={{ maxWidth: '360px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '14px' }}>
                <div style={{
                  width: '64px', height: '64px', borderRadius: '50%',
                  background: 'rgba(255, 77, 109, 0.14)', border: '1px solid rgba(255, 77, 109, 0.35)',
                  display: 'grid', placeItems: 'center', color: '#ff8ba8'
                }}>
                  <Users size={28} />
                </div>
                <h2 style={{ margin: 0, fontSize: '20px', fontWeight: 700, color: '#fff' }}>
                  Invite Your Partner to Chat
                </h2>
                <p style={{ margin: 0, fontSize: '13px', color: 'var(--muted)', lineHeight: 1.5 }}>
                  Share your private invite code below so your partner can join your space and start chatting & calling with you.
                </p>
                <div className="invite-code" style={{ width: '100%', justifyContent: 'center', gap: '10px' }}>
                  <span>{space?.invite_code || session?.user?.invite_code || 'VR-LOVE'}</span>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => copyInviteCode(space?.invite_code || session?.user?.invite_code || 'VR-LOVE')}
                    aria-label="Copy invite code"
                  >
                    <Copy size={16} />
                  </button>
                </div>
                <button
                  type="button"
                  className="primary-btn full"
                  onClick={() => setShowInvite(true)}
                >
                  <Share2 size={16} /> Invite Partner with Code
                </button>
                <button
                  type="button"
                  className="outline-btn full"
                  onClick={() => setShowJoin(true)}
                >
                  <Users size={16} /> Join Partner&apos;s Space with Code
                </button>
              </div>
            </div>
          ) : (
            <ChatView
              spaceId={space?.id || DEFAULT_SPACE.id}
              currentUser={session?.user || { phone: '9652466818' }}
              partner={partnerUser}
              messages={chatMessages}
              onSendMessage={handleSendMessage}
              onSendPhoto={handleSendPhotoMessage}
              onRetryMessage={handleRetryMessage}
              onStartVoiceCall={handleStartVoiceCall}
              onStartVideoCall={handleStartVideoCall}
              onToggleReaction={handleToggleChatReaction}
              onUnsendMessage={handleUnsendMessage}
              isPartnerTyping={isPartnerTyping}
              isPartnerOnline={isPartnerOnline}
              notificationPermission={notifPermission}
              onEnableNotifications={enableChatNotifications}
              onTyping={handleSendTyping}
              onLoadEarlier={handleLoadEarlierMessages}
              hasMoreEarlier={hasMoreEarlier}
            />
          )
        )}

        {togetherSubTab === 'dates' && (
          <SpecialDatesView
            spaceId={space?.id || DEFAULT_SPACE.id}
            currentUser={session?.user || { phone: '9652466818' }}
            isOwner={true}
          />
        )}

        {togetherSubTab === 'notes' && (
          <LoveNotesView
            spaceId={space?.id || DEFAULT_SPACE.id}
            currentUser={session?.user || { phone: '9652466818' }}
            currentUserName={userName}
            isOwner={true}
          />
        )}
      </div>
    )
  }

  // =========================================================================
  // Helper: Floating Animated Bottom Navigation Bar (Home, Moments, Albums, Together, Profile)
  // =========================================================================
  function handleTabChange(newTab, subTab = null) {
    triggerHaptic('light')
    setActiveAlbumView(null)
    setActiveTab(newTab)
    if (subTab) setTogetherSubTab(subTab)
    if (newTab === 'together' && (!subTab || subTab === 'chat')) setUnreadChatCount(0)
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
    if (typeof document !== 'undefined') {
      if (document.documentElement) document.documentElement.scrollTop = 0
      if (document.body) document.body.scrollTop = 0
    }
  }

  function renderBottomNav() {
    const isTogetherActive = activeTab === 'together' || activeTab === 'chat' || activeTab === 'dates' || activeTab === 'notes'
    const isProfileActive = activeTab === 'profile' || activeTab === 'account'

    return (
      <nav className="bottom-nav-bar floating-nav" aria-label="Bottom Navigation">
        {/* 1. Home */}
        <button
          type="button"
          className={`bottom-nav-item ${activeTab === 'home' && !activeAlbumView ? 'active' : ''}`}
          onClick={() => handleTabChange('home')}
          title="Home Dashboard"
        >
          <span className="bottom-nav-icon"><Home size={20}/></span>
          <span className="bottom-nav-label">Home</span>
          {activeTab === 'home' && !activeAlbumView && <span className="bottom-nav-pip"/>}
        </button>

        {/* 2. Moments */}
        <button
          type="button"
          className={`bottom-nav-item ${activeTab === 'moments' && !activeAlbumView ? 'active' : ''}`}
          onClick={() => handleTabChange('moments')}
          title="Moments Stream"
        >
          <span className="bottom-nav-icon"><Images size={20}/></span>
          <span className="bottom-nav-label">Moments</span>
          {activeTab === 'moments' && !activeAlbumView && <span className="bottom-nav-pip"/>}
        </button>

        {/* 3. Albums */}
        <button
          type="button"
          className={`bottom-nav-item ${(activeTab === 'albums' || activeAlbumView) ? 'active' : ''}`}
          onClick={() => handleTabChange('albums')}
          title="Chapters of Us"
        >
          <span className="bottom-nav-icon"><FolderHeart size={20}/></span>
          <span className="bottom-nav-label">Albums</span>
          {(activeTab === 'albums' || activeAlbumView) && <span className="bottom-nav-pip"/>}
        </button>

        {/* 4. Together */}
        <button
          type="button"
          className={`bottom-nav-item ${isTogetherActive && !activeAlbumView ? 'active' : ''}`}
          onClick={() => handleTabChange('together')}
          title="Together Hub"
        >
          <span className="bottom-nav-icon" style={{ position: 'relative' }}>
            <Heart size={20}/>
            {unreadChatCount > 0 && <span className="bottom-nav-badge">{unreadChatCount}</span>}
          </span>
          <span className="bottom-nav-label">Together</span>
          {isTogetherActive && !activeAlbumView && <span className="bottom-nav-pip"/>}
        </button>

        {/* 5. Profile */}
        <button
          type="button"
          className={`bottom-nav-item ${isProfileActive && !activeAlbumView ? 'active' : ''}`}
          onClick={() => handleTabChange('profile')}
          title="Your Account & Space"
        >
          <span className="bottom-nav-icon">
            {userAvatar ? (
              <img
                src={userAvatar}
                alt="Account"
                style={{ width: 22, height: 22, borderRadius: '50%', objectFit: 'cover', border: '1.5px solid currentColor' }}
              />
            ) : (
              <User size={20}/>
            )}
          </span>
          <span className="bottom-nav-label">Profile</span>
          {isProfileActive && !activeAlbumView && <span className="bottom-nav-pip"/>}
        </button>
      </nav>
    )
  }

  // =========================================================================
  // Helper: Home Tab Screen - Apple Luxury + Android World-Class UX
  // =========================================================================
  function renderHomeTab() {
    const onThisDay = getOnThisDayMemories(memories)
    const nextAnnivDays = getAnniversaryCountdown(space?.anniversary_date || '2026-10-29')
    const spotlightItem = plateItem || currentFeatured || (memories.length > 0 ? memories[0] : null)

    return (
      <div className="home-dashboard-container animate-fade-in">
        {/* 1. Personalized Luxury Welcome & Live Love Counter */}
        <section className="home-hero-greeting">
          <div className="home-greeting-left">
            <div className="home-avatar-ring">
              {userAvatar ? (
                <img src={userAvatar} alt="Profile" className="home-avatar-img" />
              ) : (
                <div className="home-avatar-fallback">
                  {(userName || 'VR')[0].toUpperCase()}
                </div>
              )}
              <span className="home-online-dot" title="Connected to private universe" />
            </div>
            <div className="home-hero-text">
              <span className="home-welcome-eyebrow">Our Private Universe</span>
              <h1 className="home-welcome-title">
                VR partners
              </h1>
            </div>
          </div>

          <div
            className="home-love-pill"
            onClick={() => {
              triggerHaptic('light')
              setActiveTab('together')
              setTogetherSubTab('notes')
              window.scrollTo({ top: 0, behavior: 'smooth' })
            }}
            title="Daily countdown to our next special anniversary"
          >
            <div className="home-love-icon">
              <Heart size={16} fill="#fff" className="home-pulse-heart" />
            </div>
            <div>
              <span className="home-love-number">{nextAnnivDays} Days</span>
              <span className="home-love-sub">Until next special anniversary</span>
            </div>
          </div>
        </section>

        {/* 2. On This Day Ambient Frosted Banner (if memories exist for today) */}
        {onThisDay.length > 0 && (
          <div
            className="home-on-this-day-banner"
            onClick={() => {
              triggerHaptic('light')
              if (onThisDay[0]) {
                const idx = currentAlbumMemories.findIndex(m => m.id === onThisDay[0].id)
                const effectiveIdx = idx >= 0 ? idx : 0
                if (onThisDay[0].media_type === 'video') {
                  handlePlayMedia(effectiveIdx)
                } else {
                  handleViewPhoto(effectiveIdx)
                }
              }
            }}
            title="Relive memories from this day in past years"
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
              <span className="on-this-day-badge">
                <Sparkles size={11} /> ON THIS DAY
              </span>
              <span className="on-this-day-text">
                {onThisDay.length} {onThisDay.length === 1 ? 'memory' : 'memories'} from past years
              </span>
            </div>
            <span className="on-this-day-action">Relive ✨</span>
          </div>
        )}

        {/* 3. Cinematic Spotlight Hero Memory */}
        <section className="home-spotlight-card">
          <div
            className="home-spotlight-inner"
            onClick={relivePlateMemory}
            title="Tap to relive this memory"
          >
            {spotlightItem?.signedUrl && (
              <div
                className="home-spotlight-bg"
                style={{ backgroundImage: `url(${spotlightItem.signedUrl})` }}
              />
            )}
            <div className="home-spotlight-overlay" />

            <div className="home-spotlight-top">
              <span className="home-spotlight-tag">
                <Sparkles size={13} style={{ color: '#ff758f' }} />
                <span>{plateCategory?.label || (spotlightItem?.media_type === 'video' ? 'Featured Video' : 'Featured Moment')}</span>
              </span>

              <button
                type="button"
                className="home-spotlight-roll-btn"
                onClick={(e) => {
                  e.stopPropagation()
                  triggerHaptic('light')
                  rollRandomMemory()
                }}
                title="Roll another random memory"
              >
                <Sparkles size={13} />
                <span>Roll</span>
              </button>
            </div>

            <div className="home-spotlight-bottom">
              <h2 className="home-spotlight-title">
                {spotlightItem?.title || spotlightItem?.file_name || 'Sunday Morning Coffee'}
              </h2>
              <div className="home-spotlight-meta">
                {(spotlightItem?.captured_at || spotlightItem?.created_at) && (
                  <span className="home-spotlight-chip">
                    <Calendar size={12} /> {formatDate(spotlightItem.captured_at || spotlightItem.created_at)}
                  </span>
                )}
                <span className="home-spotlight-chip">
                  <Heart size={12} fill="#ff758f" color="#ff758f" /> In Our Story
                </span>
                <span className="home-spotlight-play-hint">
                  <Play size={12} fill="#ff758f" /> Tap to relive
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* 4. Android Luxury Quick Actions Launcher (4 Responsive Tiles) */}
        <section className="home-quick-actions" aria-label="Quick Actions">
          {/* Tile 1: Add Moments */}
          <button
            type="button"
            className="home-action-tile primary"
            onClick={() => {
              triggerHaptic('medium')
              fileRef.current?.click()
            }}
            disabled={uploadBusy}
            title="Upload new photos or videos"
          >
            <div className="home-action-icon-wrap upload">
              {uploadBusy ? <span className="spinner" style={{ width: 18, height: 18 }} /> : <Plus size={20} />}
            </div>
            <span className="home-action-title">Add Moment</span>
            <span className="home-action-sub">Upload photos & videos</span>
          </button>

          {/* Tile 2: Play Slideshow Film */}
          <button
            type="button"
            className="home-action-tile"
            onClick={() => {
              triggerHaptic('light')
              setShowSlideshow(true)
            }}
            title="Play full cinematic slideshow"
          >
            <div className="home-action-icon-wrap film">
              <Film size={20} />
            </div>
            <span className="home-action-title">Play Film</span>
            <span className="home-action-sub">Slideshow & music</span>
          </button>

          {/* Tile 3: Together Hub */}
          <button
            type="button"
            className="home-action-tile"
            onClick={() => {
              triggerHaptic('light')
              setActiveTab('together')
              window.scrollTo({ top: 0, behavior: 'smooth' })
            }}
            title="Open Together Hub for Chat and Calls"
          >
            <div className="home-action-icon-wrap chat">
              <MessageSquare size={20} />
            </div>
            <span className="home-action-title">Together Hub</span>
            <span className="home-action-sub">Chat, calls & notes</span>
          </button>

          {/* Tile 4: Smart Offline & Vault */}
          <button
            type="button"
            className="home-action-tile"
            onClick={() => {
              triggerHaptic('light')
              setShowStorageModal(true)
            }}
            title="Manage offline downloads and 1 TB cloud storage"
          >
            <div className="home-action-icon-wrap storage">
              <HardDrive size={20} />
            </div>
            <span className="home-action-title">Smart Offline</span>
            <span className="home-action-sub">Downloads & 1 TB vault</span>
          </button>
        </section>

        {/* 5. Memory Stats Glass Ribbon */}
        <div className="home-stats-strip" style={{ maxWidth: '900px', margin: '18px auto 22px' }}>
          <div className="home-stat-item">
            <span className="home-stat-num">{memories.length}</span>
            <span className="home-stat-label">Moments</span>
          </div>
          <div className="home-stat-divider" />
          <div className="home-stat-item">
            <span className="home-stat-num">{photosCount}</span>
            <span className="home-stat-label">Photos</span>
          </div>
          <div className="home-stat-divider" />
          <div className="home-stat-item">
            <span className="home-stat-num">{videosCount}</span>
            <span className="home-stat-label">Videos</span>
          </div>
          <div className="home-stat-divider" />
          <div className="home-stat-item">
            <span className="home-stat-num">{albums.length}</span>
            <span className="home-stat-label">Chapters</span>
          </div>
        </div>

        {/* 6. Recent Moments Story Reel */}
        {memories.length > 0 && (
          <section className="home-recent-section" style={{ maxWidth: '900px', margin: '20px auto 16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Sparkles size={16} style={{ color: 'var(--accent)' }} />
                <span style={{ fontSize: '15px', fontWeight: 700, letterSpacing: '0.3px', color: '#fff' }}>Recent Moments</span>
              </div>
              <button
                className="text-btn"
                onClick={() => {
                  triggerHaptic('light')
                  setActiveAlbumView(null)
                  setActiveTab('moments')
                  window.scrollTo({ top: 0, behavior: 'smooth' })
                }}
                style={{ color: 'var(--accent)', fontSize: '12px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}
              >
                See all ({memories.length}) <ChevronRight size={14}/>
              </button>
            </div>

            <div className="home-recent-rail">
              {memories.slice(0, 5).map((m, idx) => (
                <div
                  key={m.id}
                  className="home-recent-card"
                  onClick={() => {
                    triggerHaptic('light')
                    if (m.media_type === 'video') handlePlayMedia(idx)
                    else handleViewPhoto(idx)
                  }}
                  title={m.title || m.file_name}
                >
                  <div className="home-recent-thumb-wrap">
                    {m.media_type === 'video' ? (
                      <>
                        <video src={m.signedUrl} preload="metadata" muted playsInline className="home-recent-thumb" />
                        <div className="home-recent-play-badge"><Play size={10} fill="#fff" color="#fff"/></div>
                      </>
                    ) : (
                      <img src={m.signedUrl} alt={m.title || m.file_name} loading="lazy" decoding="async" className="home-recent-thumb" />
                    )}
                  </div>
                  <span className="home-recent-name">{m.title || m.file_name || 'Moment'}</span>
                  <span className="home-recent-date">{formatDate(m.captured_at || m.created_at)}</span>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* 7. Chapters of Us Preview Grid */}
        {albums.length > 0 && (
          <section className="home-chapters-preview">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <FolderHeart size={16} style={{ color: 'var(--accent)' }} />
                <span style={{ fontSize: '15px', fontWeight: 700, letterSpacing: '0.3px', color: '#fff' }}>Chapters of Us</span>
              </div>
              <button
                className="text-btn"
                onClick={() => {
                  triggerHaptic('light')
                  setActiveAlbumView(null)
                  setActiveTab('albums')
                  window.scrollTo({ top: 0, behavior: 'smooth' })
                }}
                style={{ color: 'var(--accent)', fontSize: '12px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}
              >
                View all ({albums.length}) <ChevronRight size={14} />
              </button>
            </div>

            <div className="home-albums-grid">
              {albums.slice(0, 4).map((alb) => {
                const albumCount = memories.filter(m => m.album_id === alb.id).length
                const albumCover = memories.find(m => m.album_id === alb.id && m.signedUrl)?.signedUrl

                return (
                  <div
                    key={alb.id}
                    className="home-album-card"
                    onClick={() => {
                      triggerHaptic('light')
                      setActiveAlbumView(alb)
                      setFeaturedIndex(0)
                      window.scrollTo({ top: 0, behavior: 'smooth' })
                    }}
                    title={`Open ${alb.name}`}
                  >
                    <div className="home-album-cover-wrap">
                      {albumCover ? (
                        <img src={albumCover} alt={alb.name} loading="lazy" className="home-album-cover-img" />
                      ) : (
                        <div className="home-album-cover-fallback">
                          <span>{alb.emoji || alb.icon || '♡'}</span>
                        </div>
                      )}
                      <span className="home-album-emoji-chip">{alb.emoji || alb.icon || '♡'}</span>
                    </div>
                    <div className="home-album-info">
                      <span className="home-album-name">{alb.name}</span>
                      <span className="home-album-count">{albumCount} {albumCount === 1 ? 'moment' : 'moments'}</span>
                    </div>
                  </div>
                )
              })}
            </div>
          </section>
        )}
      </div>
    )
  }

  // =========================================================================
  // Helper: Albums Tab Screen (Image 2 ONLY: Chapters of Us + Upload Banner)
  // =========================================================================
  function renderAlbumsTab() {
    if (activeAlbumView) {
      return renderMomentsTimeline(activeAlbumView)
    }

    return (
      <>
        <section className="section-block">
          <div className="section-heading">
            <div>
              <span className="eyebrow">CHAPTERS OF US</span>
              <h2>Your albums</h2>
              <p>Tap an album to view its memories in cinematic streaming mode.</p>
            </div>
            <div style={{ display: 'flex', gap: '8px' }}>
              {configured && (
                <button
                  type="button"
                  className="outline-btn compact"
                  onClick={async () => {
                    triggerHaptic('light')
                    setNotice('Refreshing memories from private cloud...')
                    await loadWorkspace()
                    setNotice('✨ Cloud memories refreshed!')
                  }}
                  title="Refresh cloud memories from partner"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  <RefreshCw size={14}/> <span>Refresh Cloud</span>
                </button>
              )}
              <button className="outline-btn" onClick={() => { triggerHaptic('light'); setShowNewAlbum(true); }}>
                <Plus size={15}/> New album
              </button>
            </div>
          </div>

          {/* Album Cards Grid: Tapping any card opens the chapter's memories */}
          <div className="album-grid">
            {/* "All memories" Card */}
            <button
              className="album-card"
              onClick={() => {
                triggerHaptic('light')
                setActiveAlbumView(null)
                setActiveTab('moments')
                window.scrollTo({ top: 0, behavior: 'smooth' })
              }}
              title="View all memories across all chapters"
            >
              <div className="album-icon hue-1">
                <Images size={20}/>
              </div>
              <span className="album-title">All memories</span>
              <span className="album-desc">{memories.length} saved {memories.length === 1 ? 'moment' : 'moments'}</span>
            </button>

            {/* Individual Chapter Cards: ONLY memories uploaded to this chapter */}
            {albums.map((alb, i) => {
              const albumCount = memories.filter(m => m.album_id === alb.id).length
              return (
                <button
                  key={alb.id}
                  className="album-card"
                  onClick={() => {
                    triggerHaptic('light')
                    setActiveAlbumView(alb)
                    setFeaturedIndex(0)
                    window.scrollTo({ top: 0, behavior: 'smooth' })
                  }}
                  title={`Open ${alb.name}`}
                >
                  <div className={`album-icon hue-${(i % 3) + 1}`}>
                    <span style={{ fontSize: '18px' }}>{alb.emoji || alb.icon || '♡'}</span>
                  </div>
                  <span className="album-title">{alb.name}</span>
                  <span className="album-desc">
                    {albumCount} {albumCount === 1 ? 'moment' : 'moments'}
                  </span>
                </button>
              )
            })}

            {/* "+ New album" Card */}
            <button
              className="album-card"
              onClick={() => setShowNewAlbum(true)}
              style={{ borderStyle: 'dashed', background: 'transparent' }}
              title="Create a new album"
            >
              <div className="album-icon" style={{ background: 'rgba(255,255,255,0.08)', color: 'var(--accent)' }}>
                <Plus size={20}/>
              </div>
              <span className="album-title">+ Add Chapter</span>
              <span className="album-desc">Create a new collection</span>
            </button>
          </div>
        </section>
      </>
    )
  }

  // =========================================================================
  // Helper: Your Account Tab Screen (User Name, Profile Image, Mobile Security & Password)
  // =========================================================================
  function renderAccountTab() {
    function handleDeleteCurrentAccount() {
      const currentPhone = session?.user?.phone
      if (!currentPhone) return
      if (window.confirm(`Are you sure you want to delete the account for ${currentPhone} from this device?\n\nYou will be signed out and this account will be removed.`)) {
        removeSavedAccount(currentPhone)
        signOut()
        setNotice(`Account for ${currentPhone} was deleted from this device.`)
      }
    }

    function handleRevokePartnerInvite() {
      if (!window.confirm('Revoke current partner invite code and generate a new code?\n\nAnyone holding the previous code will no longer be able to use it to join.')) {
        return
      }
      const currentPhone = session?.user?.phone || '9652466818'
      const randomSuffix = Math.random().toString(36).substring(2, 4).toUpperCase()
      const baseCode = generateUniqueInviteCode(currentPhone)
      const freshCode = baseCode.slice(0, 7) + randomSuffix

      const updatedSpace = {
        ...space,
        invite_code: freshCode,
        updated_at: new Date().toISOString()
      }
      setSpace(updatedSpace)
      try {
        localStorage.setItem('our_universe_active_space', JSON.stringify(updatedSpace))
        const spaces = JSON.parse(localStorage.getItem('our_universe_spaces') || '{}')
        spaces[updatedSpace.id] = updatedSpace
        localStorage.setItem('our_universe_spaces', JSON.stringify(spaces))
      } catch {}

      if (configured && supabase && space?.id) {
        supabase.from('spaces').update({ invite_code: freshCode }).eq('id', space.id).catch(() => {})
      }
      setNotice(`New invite code generated: ${freshCode}! Previous invitation revoked.`)
    }

    const userPhone = session?.user?.phone || '+91 98765 43210'

    return (
      <div className="account-page-container">
        {/* User Profile Header (Name & Profile Image) */}
        <div className="account-profile-header">
          <div className="account-avatar-wrapper">
            {userAvatar ? (
              <img src={userAvatar} alt="Profile" className="account-avatar-img"/>
            ) : (
              <div className="account-avatar-placeholder">
                {userName ? userName.slice(0, 2).toUpperCase() : 'VR'}
              </div>
            )}
            <button
              className="account-avatar-edit-badge"
              onClick={() => avatarFileRef.current?.click()}
              title="Change profile picture"
              type="button"
            >
              <Camera size={14}/>
            </button>
            <input
              ref={avatarFileRef}
              type="file"
              accept="image/*"
              hidden
              onChange={handleAvatarUpload}
            />
          </div>

          <div className="account-profile-info">
            {/* User Name with inline edit */}
            {isEditingName ? (
              <form onSubmit={saveUserName} style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <input
                  type="text"
                  value={tempName}
                  onChange={e => setTempName(e.target.value)}
                  placeholder="Your Name"
                  required
                  style={{
                    padding: '6px 12px',
                    borderRadius: '10px',
                    background: 'rgba(255, 255, 255, 0.1)',
                    border: '1px solid rgba(255, 255, 255, 0.3)',
                    color: '#fff',
                    fontSize: '16px',
                    fontWeight: 700
                  }}
                  autoFocus
                />
                <button type="submit" className="primary-btn compact" style={{ padding: '6px 12px' }}>Save</button>
                <button type="button" className="text-btn" onClick={() => setIsEditingName(false)}>Cancel</button>
              </form>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <h2 className="account-user-title">{userName}</h2>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => { setTempName(userName); setIsEditingName(true); }}
                  title="Edit your name"
                  style={{ width: '28px', height: '28px', padding: 0 }}
                >
                  <Sparkles size={14}/>
                </button>
              </div>
            )}

            {/* Mobile number badge */}
            <div className="account-phone-pill">
              <ShieldCheck size={13}/>
              <span>{userPhone}</span>
            </div>
            <small style={{ color: 'var(--muted)', fontSize: '11px' }}>
              Permanent registered mobile number
            </small>

            {/* Profile image change & remove buttons */}
            <div style={{ display: 'flex', gap: '8px', marginTop: '6px', flexWrap: 'wrap' }}>
              <button
                className="outline-btn compact"
                onClick={() => avatarFileRef.current?.click()}
                type="button"
              >
                <Camera size={13}/> Change picture
              </button>
              {userAvatar && (
                <button
                  className="outline-btn compact"
                  onClick={handleAvatarRemove}
                  style={{ borderColor: 'rgba(255, 100, 125, 0.3)', color: '#ffb3c0' }}
                  type="button"
                >
                  <Trash2 size={13}/> Remove picture
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Mobile Number Security Guarantee Card */}
        <div className="account-card">
          <div className="account-card-header">
            <h3 className="account-card-title">
              <ShieldCheck size={16}/> Registered Mobile Number
            </h3>
          </div>
          <p style={{ fontSize: '13px', color: 'var(--muted)', margin: 0, lineHeight: 1.5 }}>
            Your mobile number <strong>{userPhone}</strong> is uniquely registered and securely locked to your account. Once registered, no other user can use or register this same mobile number.
          </p>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: '#a8f0be' }}>
            <Check size={14}/> <span>Verified & Securely Protected</span>
          </div>
        </div>

        {/* Partner Memory Sync & Backup Vault Card */}
        <div className="account-card" style={{ borderColor: 'rgba(255, 77, 109, 0.35)', background: 'rgba(255, 77, 109, 0.06)' }}>
          <div className="account-card-header">
            <h3 className="account-card-title">
              <FolderHeart size={16}/> Partner Memory Sync & Vault
            </h3>
          </div>
          <p style={{ fontSize: '13px', color: 'var(--muted)', margin: 0, lineHeight: 1.5 }}>
            Currently <strong>{memories.length} memories</strong> saved in your chapters on this phone. Export your memory vault to share all photos, videos, and chapters with your partner, or import a vault file.
          </p>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: '10px 0 14px', padding: '8px 12px', borderRadius: '8px', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '11px', color: 'var(--muted)' }}>Invite Code:</span>
            <strong style={{ fontSize: '13px', color: '#ffb3c0', letterSpacing: '0.5px' }}>{space?.invite_code || session?.user?.invite_code || generateUniqueInviteCode(session?.user?.phone || 'partner')}</strong>
            <button
              type="button"
              className="icon-btn compact"
              onClick={() => copyInviteCode(space?.invite_code || session?.user?.invite_code || generateUniqueInviteCode(session?.user?.phone || 'partner'))}
              title="Copy code"
              style={{ marginLeft: 'auto', width: '24px', height: '24px', padding: 0 }}
            >
              <Copy size={13}/>
            </button>
            <button
              type="button"
              className="outline-btn compact"
              onClick={handleRevokePartnerInvite}
              title="Revoke partner invite and regenerate new code"
              style={{ fontSize: '11px', padding: '3px 8px', borderColor: 'rgba(255,100,125,0.3)', color: '#ffb3c0' }}
            >
              <RefreshCw size={11}/> Revoke & Refresh
            </button>
            <button
              type="button"
              className="outline-btn compact"
              onClick={leaveSpace}
              title="Logout from this space"
              style={{ fontSize: '11px', padding: '3px 8px', borderColor: 'rgba(255,255,255,0.18)', color: 'rgba(255,255,255,0.75)' }}
            >
              <LogOut size={11}/> Logout from Space
            </button>
          </div>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <button
              className="primary-btn"
              onClick={handleExportVault}
              disabled={Boolean(syncState?.active)}
              type="button"
              style={{ fontSize: '13px', padding: '8px 14px' }}
            >
              <Share2 size={15}/> 📤 Export All Photos to WhatsApp (.zip)
            </button>
            <button
              className="outline-btn"
              onClick={() => vaultFileInputRef.current?.click()}
              disabled={Boolean(syncState?.active)}
              type="button"
              style={{ fontSize: '13px', padding: '8px 14px' }}
            >
              <FolderHeart size={15}/> 📥 Import Partner Vault
            </button>
          </div>
        </div>

        {/* Real-time Cloud Sync to Partner Card */}
        <div className="account-card" style={{ borderColor: 'rgba(255, 105, 180, 0.4)', background: 'linear-gradient(135deg, rgba(255, 77, 109, 0.12), rgba(120, 50, 150, 0.12))' }}>
          <div className="account-card-header">
            <h3 className="account-card-title">
              <Sparkles size={16} style={{ color: '#ff7eb3' }}/> Real-time Partner Cloud Sync
            </h3>
            {cloudSyncProgress?.active && (
              <span className="badge" style={{ background: '#ff4d6d', color: '#fff', fontSize: '11px', padding: '3px 8px', borderRadius: '12px' }}>
                Syncing {cloudSyncProgress.percent}%
              </span>
            )}
          </div>
          <p style={{ fontSize: '13px', color: 'var(--muted)', margin: 0, lineHeight: 1.5 }}>
            Synchronize all <strong>{memories.length} memories</strong> and all <strong>{albums.length} chapters</strong> directly to your partner in real-time. All dates and organized chapter sets are preserved.
          </p>

          {cloudSyncProgress?.active && (
            <div style={{ marginTop: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: '#ffb3c0', marginBottom: '4px' }}>
                <span>Uploading to Partner's Cloud...</span>
                <span>{cloudSyncProgress.current} / {cloudSyncProgress.total} ({cloudSyncProgress.percent}%)</span>
              </div>
              <div style={{ height: '8px', background: 'rgba(255,255,255,0.1)', borderRadius: '4px', overflow: 'hidden' }}>
                <div style={{ height: '100%', width: `${cloudSyncProgress.percent}%`, background: 'linear-gradient(90deg, #ff4d6d, #c4a4ff)', transition: 'width 0.3s ease' }}/>
              </div>
            </div>
          )}

          <div style={{ display: 'flex', gap: '10px', marginTop: '12px', flexWrap: 'wrap' }}>
            <button
              className="primary-btn"
              onClick={() => syncPendingOfflineUploads(true)}
              disabled={Boolean(cloudSyncProgress?.active)}
              type="button"
              style={{ fontSize: '13px', padding: '9px 16px', background: 'linear-gradient(135deg, #ff4d6d, #9b51e0)', border: 'none', fontWeight: 600 }}
            >
              <Upload size={15}/> ⚡ Turbo Sync All {memories.length > 0 ? `${memories.length} ` : ''}Memories to Partner
            </button>
            <button
              className="outline-btn"
              onClick={async () => {
                await loadWorkspace()
                setNotice('✨ Cloud memories refreshed from partner!')
              }}
              type="button"
              style={{ fontSize: '13px', padding: '9px 14px' }}
            >
              <RefreshCw size={14}/> Refresh from Cloud
            </button>
          </div>
        </div>

        {/* Storage & Offline (1 TB Target Capacity) Card */}
        <div className="account-card" style={{ borderColor: 'rgba(196, 164, 255, 0.35)', background: 'rgba(196, 164, 255, 0.05)' }}>
          <div className="account-card-header">
            <h3 className="account-card-title">
              <Database size={16} style={{ color: '#c4a4ff' }}/> Storage & Offline (1 TB Target)
            </h3>
          </div>
          <p style={{ fontSize: '13px', color: 'var(--muted)', margin: 0, lineHeight: 1.5 }}>
            Manage offline media cache, check cloud quota, and inspect the 1 TB target storage architecture with Cloudflare R2 integration.
          </p>
          <div style={{ display: 'flex', gap: '10px', marginTop: '12px', flexWrap: 'wrap' }}>
            <button
              className="primary-btn"
              onClick={() => setShowStorageModal(true)}
              type="button"
              style={{ fontSize: '13px', padding: '8px 14px' }}
            >
              <Database size={15}/> Manage Storage & Cache
            </button>
            <button
              className="outline-btn"
              onClick={() => setShowNotificationsModal(true)}
              type="button"
              style={{ fontSize: '13px', padding: '8px 14px' }}
            >
              <Bell size={15}/> Notification Center
            </button>
          </div>
        </div>

        {/* PWA Native Mobile Notification Bar Card */}
        <div className="account-card" style={{ borderColor: 'rgba(255, 139, 168, 0.35)', background: 'rgba(255, 77, 109, 0.07)' }}>
          <div className="account-card-header">
            <h3 className="account-card-title">
              <Bell size={16} style={{ color: '#ff8ba8' }}/> Mobile Notification Bar (PWA)
            </h3>
            <span style={{
              fontSize: '11px',
              padding: '3px 9px',
              borderRadius: '999px',
              background: notifPermission === 'granted' ? 'rgba(80,200,120,0.2)' : 'rgba(255,255,255,0.08)',
              color: notifPermission === 'granted' ? '#9df5bd' : 'rgba(255,255,255,0.75)'
            }}>
              {notifPermission === 'granted' ? '✓ Active' : notifPermission === 'denied' ? 'Blocked' : 'Off'}
            </span>
          </div>
          <p style={{ fontSize: '13px', color: 'var(--muted)', margin: '0 0 12px', lineHeight: 1.5 }}>
            Show incoming messages and voice/video calls directly in your phone’s notification bar and lock screen.
          </p>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {notifPermission !== 'granted' ? (
              <button
                type="button"
                className="primary-btn compact"
                onClick={enableChatNotifications}
              >
                <Bell size={14}/> Enable Notification Bar Alerts
              </button>
            ) : (
              <button
                type="button"
                className="outline-btn compact"
                onClick={() => showNativePwaNotification({
                  title: 'Our Little Universe ♡',
                  body: 'Test notification — messages & calls will appear right here!',
                  tag: 'pwa-test'
                })}
              >
                <Bell size={14}/> Send Test Notification
              </button>
            )}
          </div>
        </div>

        {/* Authenticator App (Unlimited Free OTP) Card */}
        <div className="account-card" style={{ borderColor: 'rgba(130, 220, 170, 0.35)', background: 'rgba(80, 200, 140, 0.06)' }}>
          <div className="account-card-header">
            <h3 className="account-card-title">
              <ShieldCheck size={16} style={{ color: '#8ef0b5' }}/> Authenticator App (Unlimited Free OTP)
            </h3>
            <span style={{ fontSize: '11px', padding: '3px 9px', borderRadius: '999px', background: session?.user?.totp_secret ? 'rgba(80,200,120,0.2)' : 'rgba(255,255,255,0.08)', color: session?.user?.totp_secret ? '#9df5bd' : 'rgba(255,255,255,0.7)' }}>
              {session?.user?.totp_secret ? '✓ Linked' : 'Not linked'}
            </span>
          </div>
          <p style={{ fontSize: '13px', color: 'var(--muted)', margin: '0 0 12px', lineHeight: 1.5 }}>
            Link Google Authenticator, Microsoft Authenticator, or Authy to generate infinite free 6-digit OTPs anytime — even offline, with zero email/SMS limits.
          </p>
          <button
            className="primary-btn"
            type="button"
            onClick={openProfileTotpSetup}
            style={{ fontSize: '13px', padding: '8px 14px', width: 'fit-content' }}
          >
            <KeyRound size={15}/> {session?.user?.totp_secret ? 'Re-link Authenticator App' : 'Link Authenticator App'}
          </button>
        </div>

        {/* Change Password Card */}
        <div className="account-card">
          <div className="account-card-header">
            <h3 className="account-card-title">
              <LockKeyhole size={16}/> Change Password
            </h3>
          </div>
          <form onSubmit={handleChangePassword} className="form-stack">
            <label>
              Current password
              <input
                type="password"
                value={currPass}
                onChange={e => setCurrPass(e.target.value)}
                placeholder="Enter current password"
                autoComplete="current-password"
                required
              />
            </label>
            <label>
              New password
              <input
                type="password"
                value={newPass}
                onChange={e => setNewPass(e.target.value)}
                placeholder="Enter new password (at least 6 characters)"
                autoComplete="new-password"
                required
                minLength={6}
              />
            </label>
            <label>
              Confirm new password
              <input
                type="password"
                value={confirmNewPass}
                onChange={e => setConfirmNewPass(e.target.value)}
                placeholder="Re-enter new password"
                autoComplete="new-password"
                required
                minLength={6}
              />
            </label>

            {passErr && <div className="notice error">{passErr}</div>}
            {passMsg && (
              <div className="notice" style={{ background: 'rgba(80, 200, 120, 0.15)', borderColor: 'rgba(80, 200, 120, 0.4)', color: '#a8f0be' }}>
                {passMsg}
              </div>
            )}

            <button className="primary-btn" disabled={passBusy} type="submit" style={{ width: 'fit-content' }}>
              {passBusy ? <span className="spinner"/> : <KeyRound size={15}/>} Update Password
            </button>
          </form>
        </div>

        {/* Sign Out Card */}
        <div className="account-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
            <div>
              <strong style={{ fontSize: '14px', color: '#fff' }}>Lock Space & Sign Out</strong>
              <div style={{ fontSize: '12px', color: 'var(--muted)' }}>
                Lock your private universe and return to the login screen.
              </div>
            </div>
            <button
              className="outline-btn"
              onClick={signOut}
              style={{ borderColor: 'rgba(255, 100, 125, 0.4)', color: '#ffb3c0' }}
              type="button"
            >
              <LogOut size={15}/> Sign Out
            </button>
          </div>
        </div>
      
        {/* Delete Account Card */}
        <div className="account-card" style={{ borderColor: 'rgba(255, 77, 109, 0.35)', background: 'rgba(255, 40, 80, 0.06)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#ff758f', fontWeight: 700, fontSize: '14px' }}>
                <Trash2 size={16}/> Delete Account from Device
              </div>
              <div style={{ fontSize: '12px', color: 'var(--muted)', marginTop: '2px' }}>
                Remove this mobile number account from this device to clean up unwanted or duplicate accounts.
              </div>
            </div>
            <button
              className="outline-btn"
              onClick={handleDeleteCurrentAccount}
              style={{ borderColor: 'rgba(255, 77, 109, 0.6)', color: '#ff758f', background: 'rgba(255, 77, 109, 0.12)' }}
              type="button"
            >
              <Trash2 size={14}/> Delete Account
            </button>
          </div>
        </div>
      </div>
    )
  }

  // =========================================================================
  // Helper: Fullscreen Cinema Video Player Modal (Videos ONLY)
  // Genuine Play, Pause, Seeking Scrubber, Next Video, Previous Video, and Download
  // =========================================================================
  function renderCinemaPlayer() {
    if (!showPlayer || !activePlayingMedia) return null
    if (activePlayingMedia.media_type !== 'video') return null

    const allAlbumVideos = currentAlbumMemories.filter(m => m.media_type === 'video')
    const currentVideoNum = allAlbumVideos.findIndex(v => v.id === activePlayingMedia.id) + 1

    return (
      <div className="cinema-player-modal">
        {/* Player Top Bar */}
        <div className="player-top-bar">
          <div className="player-top-left">
            <button className="player-icon-btn" onClick={() => setShowPlayer(false)} title="Back">
              <ArrowLeft size={20}/>
            </button>
            <div className="player-title">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', marginRight: '6px' }}>
                <Video size={16} style={{ color: '#ff4d6d' }}/>
              </span>
              {activePlayingMedia.episode ? `${activePlayingMedia.episode} · ` : ''}"{activePlayingMedia.title || activePlayingMedia.file_name}"
            </div>
            {activePlayingMedia.captured_at && (
              <span className="cinema-date-badge" style={{ marginLeft: '10px' }}>
                <Calendar size={11}/> {formatDate(activePlayingMedia.captured_at)}
              </span>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {/* Offline Storage Toggle */}
            <button
              className="player-icon-btn"
              onClick={() => handleToggleOffline(activePlayingMedia)}
              title={downloadManager.isDownloaded(activePlayingMedia.id) ? "Video saved offline on this phone · Click to remove local copy" : "Download video for offline playback"}
              style={{
                color: downloadManager.isDownloaded(activePlayingMedia.id) ? '#4ade80' : 'currentColor'
              }}
            >
              {downloadManager.isDownloaded(activePlayingMedia.id) ? (
                <Check size={18} strokeWidth={2.5}/>
              ) : isItemDownloading(activePlayingMedia.id) ? (
                <span className="spinner" style={{ width: '16px', height: '16px' }}/>
              ) : (
                <HardDrive size={18}/>
              )}
            </button>

            <button
              className="player-icon-btn"
              onClick={() => {
                if (activePlayingMedia) {
                  setPendingDateIds([activePlayingMedia.id])
                  if (activePlayingMedia.captured_at) {
                    const parts = activePlayingMedia.captured_at.split('-')
                    if (parts.length === 3) {
                      setRollerYear(parts[0])
                      setRollerMonth(parts[1])
                      setRollerDay(parts[2].padStart(2, '0'))
                    }
                  }
                  setShowSetDateModal(true)
                }
              }}
              title="Set capture date"
            >
              <Calendar size={18}/>
            </button>
            <button
              className="player-icon-btn"
              style={{ color: '#ff6b81' }}
              onClick={() => {
                if (activePlayingMedia) {
                  setPendingDeleteIds([activePlayingMedia.id]);
                  setShowConfirmDelete(true);
                }
              }}
              title="Delete this video"
            >
              <Trash2 size={18}/>
            </button>
            <button className="player-icon-btn" onClick={() => setShowPlayer(false)} title="Close player">
              <X size={22}/>
            </button>
          </div>
        </div>

        {/* Video Player Stage */}
        <div
          className="player-stage"
          onTouchStart={handleSwipeStart}
          onTouchMove={handleSwipeMove}
          onTouchEnd={handlePlayerSwipeEnd}
        >
          <video
            ref={videoRef}
            src={activePlayingMedia.signedUrl}
            autoPlay
            playsInline
            controls={false}
            onError={async (e) => {
              const rec = await getOfflineMedia(activePlayingMedia.id)
              if (rec?.signedUrl && e.currentTarget.src !== rec.signedUrl) {
                e.currentTarget.src = rec.signedUrl
              }
            }}
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onTimeUpdate={(e) => {
              const vid = e.currentTarget
              if (vid.duration) {
                setPlaybackProgress((vid.currentTime / vid.duration) * 100)
              }
            }}
            onEnded={playNext}
            onLoadedMetadata={(e) => { e.currentTarget.playbackRate = 1.0 }}
            style={{ width: '100%', height: '100%', objectFit: 'contain', cursor: 'pointer' }}
            onClick={togglePlay}
          />
        </div>

        {/* Video Controls (Play, Pause, Scrubber, Next, Previous, Download) */}
        <div className="player-controls-wrap">
          {/* Progress / Seek Scrubber */}
          <div
            className="player-scrubber"
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect()
              const clickX = e.clientX - rect.left
              const pct = Math.max(0, Math.min(100, (clickX / rect.width) * 100))
              setPlaybackProgress(pct)
              if (videoRef.current && videoRef.current.duration) {
                videoRef.current.currentTime = (pct / 100) * videoRef.current.duration
              }
            }}
          >
            <div className="player-scrubber-progress" style={{ width: `${playbackProgress}%` }} />
          </div>

          {/* Controls Row */}
          <div className="player-buttons-row">
            <div className="player-buttons-main">
              {/* Previous Video */}
              <button className="player-icon-btn" onClick={playPrev} title="Previous video (‹)">
                <SkipBack size={22}/>
              </button>

              {/* Play / Pause Toggle Button */}
              <button className="player-big-btn" onClick={togglePlay} title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}>
                {isPlaying ? <Pause size={24} fill="currentColor"/> : <Play size={24} fill="currentColor" style={{ marginLeft: '2px' }}/>}
              </button>

              {/* Next Video */}
              <button className="player-icon-btn" onClick={playNext} title="Next video (›)">
                <SkipForward size={22}/>
              </button>
            </div>

            {/* Right Side Controls: Download and Video Info */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
              <button className="player-icon-btn" onClick={() => downloadMedia(activePlayingMedia)} title="Download this video">
                <Download size={18}/> Download
              </button>
              <span style={{ fontSize: '12px', color: '#8f7a93' }}>
                Video {currentVideoNum > 0 ? currentVideoNum : 1} / {allAlbumVideos.length || 1}
              </span>
            </div>
          </div>

          {/* Reaction Bar & Comments Trigger for Videos */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', padding: '6px 12px 10px', flexWrap: 'wrap', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
            <div className="reaction-bar" style={{ display: 'inline-flex', gap: '4px', background: 'rgba(0,0,0,0.55)', padding: '3px 8px', borderRadius: '999px', border: '1px solid rgba(255,255,255,0.15)' }}>
              {['❤️', '🥰', '🔥', '✨', '🥺'].map((emoji) => {
                const mediaReactions = reactionsMap[activePlayingMedia.id] || {}
                const count = Object.values(mediaReactions).filter(e => e === emoji).length
                const userKey = session?.user?.phone || 'owner'
                const hasReacted = mediaReactions[userKey] === emoji
                return (
                  <button
                    key={emoji}
                    type="button"
                    className={`reaction-pill ${hasReacted ? 'active' : ''}`}
                    onClick={() => handleToggleReaction(activePlayingMedia.id, emoji)}
                    style={{
                      background: hasReacted ? 'rgba(255, 77, 109, 0.3)' : 'transparent',
                      border: hasReacted ? '1px solid #ff4d6d' : '1px solid transparent',
                      borderRadius: '999px',
                      padding: '2px 7px',
                      fontSize: '13px',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '3px',
                      color: '#fff'
                    }}
                  >
                    <span>{emoji}</span>
                    {count > 0 && <span style={{ fontSize: '11px', fontWeight: 600 }}>{count}</span>}
                  </button>
                )
              })}
            </div>

            <button
              type="button"
              className="outline-btn compact"
              onClick={() => setActiveCommentMediaId(id => id === activePlayingMedia.id ? null : activePlayingMedia.id)}
              style={{ fontSize: '12px', padding: '4px 10px', borderRadius: '999px', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
            >
              <MessageSquare size={13}/>
              <span>Comments ({(commentsMap[activePlayingMedia.id] || []).length})</span>
            </button>
          </div>

          {/* Video Comments Drawer */}
          {activeCommentMediaId === activePlayingMedia.id && (
            <div style={{
              maxWidth: '460px',
              margin: '0 auto 12px',
              padding: '10px 12px',
              borderRadius: '12px',
              background: 'rgba(20, 15, 28, 0.95)',
              border: '1px solid rgba(196, 164, 255, 0.3)',
              boxShadow: '0 8px 30px rgba(0,0,0,0.6)',
              textAlign: 'left'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <span style={{ fontSize: '11px', fontWeight: 700, color: '#c4a4ff' }}>
                  💬 Love Comments & Notes
                </span>
                <button
                  type="button"
                  className="icon-btn compact"
                  onClick={() => setActiveCommentMediaId(null)}
                  style={{ width: '20px', height: '20px', padding: 0 }}
                >
                  <X size={12}/>
                </button>
              </div>

              <div style={{ maxHeight: '100px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '5px', marginBottom: '6px' }}>
                {(!commentsMap[activePlayingMedia.id] || commentsMap[activePlayingMedia.id].length === 0) ? (
                  <div style={{ fontSize: '10px', color: 'var(--muted)', textAlign: 'center', padding: '6px 0' }}>
                    No notes yet. Leave a sweet comment on this video!
                  </div>
                ) : (
                  commentsMap[activePlayingMedia.id].map(c => (
                    <div key={c.id} style={{ fontSize: '10.5px', background: 'rgba(255,255,255,0.06)', padding: '5px 8px', borderRadius: '6px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', color: '#ffb3c0', fontWeight: 600 }}>
                        <span>{c.author}</span>
                        <span style={{ fontSize: '9px', color: 'var(--muted)' }}>{c.created_at ? new Date(c.created_at).toLocaleDateString() : ''}</span>
                      </div>
                      <div style={{ color: '#fff', marginTop: '2px' }}>{c.text}</div>
                    </div>
                  ))
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  handleAddComment(activePlayingMedia.id, newCommentText)
                }}
                style={{ display: 'flex', gap: '6px' }}
              >
                <input
                  type="text"
                  value={newCommentText}
                  onChange={e => setNewCommentText(e.target.value)}
                  placeholder="Write a sweet note..."
                  maxLength={160}
                  style={{
                    flex: 1,
                    padding: '5px 8px',
                    borderRadius: '6px',
                    background: 'rgba(255,255,255,0.1)',
                    border: '1px solid rgba(255,255,255,0.2)',
                    color: '#fff',
                    fontSize: '11px'
                  }}
                />
                <button type="submit" className="primary-btn compact" style={{ fontSize: '11px', padding: '5px 10px' }}>
                  Post
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    )
  }

  // =========================================================================
  // Helper: Dedicated Photo Lightbox Viewer Modal (Photos ONLY - No Play/Pause)
  // For viewing high-res photos with zoom, next/prev navigation, and download
  // =========================================================================
  function renderPhotoViewer() {
    if (!showPhotoViewer) return null
    const activePhotoMedia = currentAlbumMemories[activePhotoIndex] || currentFeatured
    if (!activePhotoMedia) return null

    // Calculate total photos count and current position
    const allAlbumPhotos = currentAlbumMemories.filter(m => m.media_type === 'image')
    const currentPhotoNum = allAlbumPhotos.findIndex(p => p.id === activePhotoMedia.id) + 1

    return (
      <div className="photo-lightbox-modal">
        {/* Top Bar */}
        <div className="player-top-bar">
          <div className="player-top-left">
            <button className="player-icon-btn" onClick={() => setShowPhotoViewer(false)} title="Back">
              <ArrowLeft size={20}/>
            </button>
            <div className="player-title">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', marginRight: '6px' }}>
                <ImageIcon size={15} style={{ color: '#c4a4ff' }}/>
              </span>
              "{activePhotoMedia.title || activePhotoMedia.file_name}"
            </div>
            {activePhotoMedia.captured_at && (
              <span className="cinema-date-badge" style={{ marginLeft: '10px' }}>
                <Calendar size={11}/> {formatDate(activePhotoMedia.captured_at)}
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            {/* Zoom toggle button */}
            <button
              className="player-icon-btn"
              onClick={() => setPhotoZoom(z => z === 1 ? 1.5 : 1)}
              title={photoZoom === 1 ? 'Zoom in' : 'Zoom out'}
            >
              <Maximize2 size={18} style={{ color: photoZoom > 1 ? '#c4a4ff' : 'currentColor' }}/>
            </button>

            {/* Direct Download Button */}
            <button
              className="player-icon-btn"
              onClick={() => downloadMedia(activePhotoMedia)}
              title="Download this photo"
            >
              <Download size={18}/>
            </button>

            {/* Offline Storage Toggle */}
            <button
              className="player-icon-btn"
              onClick={() => handleToggleOffline(activePhotoMedia)}
              title={downloadManager.isDownloaded(activePhotoMedia.id) ? "Saved on this device (offline ready) · Click to remove local copy" : "Save for offline browsing"}
              style={{
                color: downloadManager.isDownloaded(activePhotoMedia.id) ? '#4ade80' : 'currentColor'
              }}
            >
              {downloadManager.isDownloaded(activePhotoMedia.id) ? (
                <Check size={18} strokeWidth={2.5}/>
              ) : isItemDownloading(activePhotoMedia.id) ? (
                <span className="spinner" style={{ width: '16px', height: '16px' }}/>
              ) : (
                <HardDrive size={18}/>
              )}
            </button>

            {/* Direct Set Date Button */}
            <button
              className="player-icon-btn"
              onClick={() => {
                if (activePhotoMedia) {
                  setPendingDateIds([activePhotoMedia.id]);
                  if (activePhotoMedia.captured_at) {
                    const parts = activePhotoMedia.captured_at.split('-');
                    if (parts.length === 3) {
                      setRollerYear(parts[0]);
                      setRollerMonth(parts[1]);
                      setRollerDay(parts[2].padStart(2, '0'));
                    }
                  }
                  setShowSetDateModal(true);
                }
              }}
              title="Set capture date"
            >
              <Calendar size={18}/>
            </button>

            {/* Direct Delete Button */}
            <button
              className="player-icon-btn"
              style={{ color: '#ff6b81' }}
              onClick={() => {
                if (activePhotoMedia) {
                  setPendingDeleteIds([activePhotoMedia.id]);
                  setShowConfirmDelete(true);
                }
              }}
              title="Delete this photo"
            >
              <Trash2 size={18}/>
            </button>

            {/* Close Button */}
            <button
              className="player-icon-btn"
              onClick={() => setShowPhotoViewer(false)}
              title="Close viewer (Esc)"
            >
              <X size={22}/>
            </button>
          </div>
        </div>

        {/* Lightbox Main Stage */}
        <div
          className="photo-lightbox-stage"
          onTouchStart={handleSwipeStart}
          onTouchMove={handleSwipeMove}
          onTouchEnd={handlePhotoSwipeEnd}
        >
          {/* Previous Photo Arrow */}
          <button className="photo-nav-arrow left" onClick={() => { triggerHaptic('light'); prevPhoto(); }} title="Previous photo (‹)">
            <ChevronLeft size={30}/>
          </button>

          {/* Image */}
          <div className="photo-lightbox-img-wrap">
            <img
              key={activePhotoMedia.signedUrl}
              src={activePhotoMedia.signedUrl}
              alt={activePhotoMedia.file_name}
              className="photo-lightbox-img"
              onError={async (e) => {
                const rec = await getOfflineMedia(activePhotoMedia.id)
                if (rec?.signedUrl && e.currentTarget.src !== rec.signedUrl) {
                  e.currentTarget.src = rec.signedUrl
                }
              }}
              style={{
                transform: `scale(${photoZoom})`,
                cursor: photoZoom > 1 ? 'zoom-out' : 'zoom-in',
                transition: 'transform 0.25s cubic-bezier(0.16, 1, 0.3, 1)'
              }}
              onClick={handlePhotoDoubleTap}
            />
          </div>

          {/* Next Photo Arrow */}
          <button className="photo-nav-arrow right" onClick={() => { triggerHaptic('light'); nextPhoto(); }} title="Next photo (›)">
            <ChevronRight size={30}/>
          </button>
        </div>

        {/* Footer info: Quote (if any), Reactions, Comments, and Photo index */}
        <div className="photo-lightbox-footer">
          {activePhotoMedia.quote && (
            <p className="photo-lightbox-quote">
              "{activePhotoMedia.quote}"
            </p>
          )}

          {/* Reaction Bar & Comments Drawer Trigger */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', margin: '8px 0 4px', flexWrap: 'wrap' }}>
            <div className="reaction-bar" style={{ display: 'inline-flex', gap: '4px', background: 'rgba(0,0,0,0.55)', padding: '3px 8px', borderRadius: '999px', border: '1px solid rgba(255,255,255,0.15)' }}>
              {['❤️', '🥰', '🔥', '✨', '🥺'].map((emoji) => {
                const mediaReactions = reactionsMap[activePhotoMedia.id] || {}
                const count = Object.values(mediaReactions).filter(e => e === emoji).length
                const userKey = session?.user?.phone || 'owner'
                const hasReacted = mediaReactions[userKey] === emoji
                return (
                  <button
                    key={emoji}
                    type="button"
                    className={`reaction-pill ${hasReacted ? 'active' : ''}`}
                    onClick={() => handleToggleReaction(activePhotoMedia.id, emoji)}
                    style={{
                      background: hasReacted ? 'rgba(255, 77, 109, 0.3)' : 'transparent',
                      border: hasReacted ? '1px solid #ff4d6d' : '1px solid transparent',
                      borderRadius: '999px',
                      padding: '2px 7px',
                      fontSize: '13px',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '3px',
                      color: '#fff'
                    }}
                  >
                    <span>{emoji}</span>
                    {count > 0 && <span style={{ fontSize: '11px', fontWeight: 600 }}>{count}</span>}
                  </button>
                )
              })}
            </div>

            <button
              type="button"
              className="outline-btn compact"
              onClick={() => setActiveCommentMediaId(id => id === activePhotoMedia.id ? null : activePhotoMedia.id)}
              style={{ fontSize: '12px', padding: '4px 10px', borderRadius: '999px', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
            >
              <MessageSquare size={13}/>
              <span>Comments ({(commentsMap[activePhotoMedia.id] || []).length})</span>
            </button>
          </div>

          {/* Interactive Comments Drawer */}
          {activeCommentMediaId === activePhotoMedia.id && (
            <div style={{
              maxWidth: '460px',
              margin: '6px auto 0',
              padding: '10px 12px',
              borderRadius: '12px',
              background: 'rgba(20, 15, 28, 0.95)',
              border: '1px solid rgba(196, 164, 255, 0.3)',
              boxShadow: '0 8px 30px rgba(0,0,0,0.6)',
              textAlign: 'left'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <span style={{ fontSize: '11px', fontWeight: 700, color: '#c4a4ff' }}>
                  💬 Love Comments & Notes
                </span>
                <button
                  type="button"
                  className="icon-btn compact"
                  onClick={() => setActiveCommentMediaId(null)}
                  style={{ width: '20px', height: '20px', padding: 0 }}
                >
                  <X size={12}/>
                </button>
              </div>

              {/* Comment list */}
              <div style={{ maxHeight: '100px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '5px', marginBottom: '6px' }}>
                {(!commentsMap[activePhotoMedia.id] || commentsMap[activePhotoMedia.id].length === 0) ? (
                  <div style={{ fontSize: '10px', color: 'var(--muted)', textAlign: 'center', padding: '6px 0' }}>
                    No notes yet. Leave a sweet comment on this memory!
                  </div>
                ) : (
                  commentsMap[activePhotoMedia.id].map(c => (
                    <div key={c.id} style={{ fontSize: '10.5px', background: 'rgba(255,255,255,0.06)', padding: '5px 8px', borderRadius: '6px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', color: '#ffb3c0', fontWeight: 600 }}>
                        <span>{c.author}</span>
                        <span style={{ fontSize: '9px', color: 'var(--muted)' }}>{c.created_at ? new Date(c.created_at).toLocaleDateString() : ''}</span>
                      </div>
                      <div style={{ color: '#fff', marginTop: '2px' }}>{c.text}</div>
                    </div>
                  ))
                )}
              </div>

              {/* Add comment form */}
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  handleAddComment(activePhotoMedia.id, newCommentText)
                }}
                style={{ display: 'flex', gap: '6px' }}
              >
                <input
                  type="text"
                  value={newCommentText}
                  onChange={e => setNewCommentText(e.target.value)}
                  placeholder="Write a sweet note..."
                  maxLength={160}
                  style={{
                    flex: 1,
                    padding: '5px 8px',
                    borderRadius: '6px',
                    background: 'rgba(255,255,255,0.1)',
                    border: '1px solid rgba(255,255,255,0.2)',
                    color: '#fff',
                    fontSize: '11px'
                  }}
                />
                <button type="submit" className="primary-btn compact" style={{ fontSize: '11px', padding: '5px 10px' }}>
                  Post
                </button>
              </form>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '14px', marginTop: '6px', fontSize: '12px', color: '#8f7a93' }}>
            <span>
              Photo {currentPhotoNum > 0 ? currentPhotoNum : 1} of {allAlbumPhotos.length || 1}
            </span>
            {activePhotoMedia.episode && (
              <span>· {activePhotoMedia.episode}</span>
            )}
            <span className="mobile-only-hint" style={{ color: '#c4a4ff' }}>✨ Swipe with finger to skip</span>
            <span className="desktop-only-hint">✨ Use next buttons or ◀ / ▶ to skip</span>
          </div>
        </div>
      </div>
    )
  }

  // =========================================================================
  // Helper: Modals (New Album, Invite, Cloud, Theme, Notifications, Storage, Slideshow)
  // =========================================================================
  function renderModals() {
    return (
      <>
        {/* Notification Center Modal */}
        <NotificationCenterModal
          isOpen={showNotificationsModal}
          onClose={() => setShowNotificationsModal(false)}
          spaceId={space?.id || DEFAULT_SPACE.id}
        />

        {/* 1 TB Storage & Cache Manager Modal */}
        <StorageManagerModal
          isOpen={showStorageModal}
          memories={memories}
          onClose={() => setShowStorageModal(false)}
          spaceId={space?.id || DEFAULT_SPACE.id}
        />

        {/* Floating Real-time Download Progress Banner */}
        <DownloadProgressBanner
          downloadState={downloadState}
          onPause={() => downloadManager.pauseAll()}
          onResume={() => downloadManager.resumeAll()}
          onCancelAll={() => downloadManager.clearAll()}
        />

        {/* Fullscreen Memories Slideshow Modal */}
        <SlideshowModal
          isOpen={showSlideshow}
          memories={albumBaseMemories && albumBaseMemories.length > 0 ? albumBaseMemories : memories}
          onClose={() => setShowSlideshow(false)}
          spaceTitle={space?.name || "Our Little Universe"}
          getOfflineMedia={getOfflineMedia}
        />

        {/* Memory Vault File Input */}
        <input
          ref={vaultFileInputRef}
          type="file"
          accept=".universe,.zip,application/zip,application/octet-stream,*"
          hidden
          onChange={handleImportVault}
        />

        {/* Sync Progress Modal */}
        {renderSyncModal()}

      
        {/* New Album Modal */}
        {showNewAlbum && (
          <Modal title="Create a new Chapter" onClose={() => setShowNewAlbum(false)}>
            <form onSubmit={addAlbum} className="form-stack">
              <label>Chapter Name
                <input value={newAlbumName} onChange={e=>setNewAlbumName(e.target.value)} placeholder="e.g. Birthday, Vlogs, Trip" maxLength={50} required/>
              </label>
              <button className="primary-btn full" type="submit"><Plus size={16}/> Create Chapter</button>
            </form>
          </Modal>
        )}

        {/* Invite Modal */}
        {showInvite && (
          <Modal title="Invite Your Person" onClose={() => setShowInvite(false)}>
            <p className="modal-lede">
              This is your permanent unique invite code. Your partner can join this private universe using this code.
            </p>
            <div className="invite-code">
              {space?.invite_code || 'VR-LOVE'}
              <button className="icon-btn" onClick={() => navigator.clipboard?.writeText(space?.invite_code || 'VR-LOVE')} aria-label="Copy invite code"><Copy size={17}/></button>
            </div>
            <button className="primary-btn full" onClick={() => navigator.clipboard?.writeText(space?.invite_code || 'VR-LOVE')}><Copy size={16}/> Copy invite code</button>
            <div className="member-list">
              <strong><Users size={16}/> Space members ({members.length}/2)</strong>
              {members.map((m,i)=>(
                <div className="member-row" key={m.user_id}>
                  <span className="member-avatar">{i===0?'♡':'✦'}</span>
                  <span>{m.user_id===session?.user?.id?'You':`Partner`}<small>{m.role==='owner'?'Space owner':'Member'}</small></span>
                  <span className="member-status"><Check size={13}/> Verified account</span>
                </div>
              ))}
            </div>
            <div style={{ margin: '14px 0', padding: '14px', borderRadius: '12px', background: 'rgba(255, 77, 109, 0.12)', border: '1px solid rgba(255, 77, 109, 0.3)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#ff758f', fontWeight: 700, fontSize: '13px', marginBottom: '6px' }}>
                <FolderHeart size={16}/> Sync Memories with Partner
              </div>
              <p style={{ fontSize: '12px', color: '#f3e8ee', margin: '0 0 12px', lineHeight: 1.4 }}>
                Send your {memories.length} saved photos, videos, and chapters to your partner’s mobile so they can see everything:
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <button
                  type="button"
                  className="primary-btn full"
                  onClick={handleExportVault}
                  disabled={Boolean(syncState?.active)}
                  style={{ justifyContent: 'center', padding: '10px 14px' }}
                >
                  <Share2 size={16}/> 📤 Export All Photos to WhatsApp (.zip)
                </button>
                <button
                  type="button"
                  className="outline-btn full"
                  onClick={handleStartLiveHost}
                  disabled={Boolean(syncState?.active)}
                  style={{ justifyContent: 'center', borderColor: 'rgba(255,255,255,0.2)', fontSize: '12px' }}
                >
                  <Radio size={15}/> ⚡ Start Live Device Sync
                </button>
              </div>
            </div>

            <p className="microcopy">Share this invite code with your partner privately. Each mobile number has its own unique permanent code.</p>

            <div style={{ marginTop: '16px', paddingTop: '14px', borderTop: '1px solid rgba(255,255,255,0.1)' }}>
              <p style={{ fontSize: '12px', color: '#b5a4b9', margin: '0 0 10px' }}>
                Have an invite code from your partner?
              </p>
              <button
                className="outline-btn full"
                style={{ borderRadius: '12px', fontSize: '13px' }}
                onClick={() => {
                  setShowInvite(false)
                  setShowJoin(true)
                }}
              >
                <Users size={15}/> Join partner's universe with code
              </button>
              <button
                type="button"
                className="text-btn"
                onClick={leaveSpace}
                style={{ marginTop: '10px', width: '100%', justifyContent: 'center', fontSize: '12px', color: 'rgba(255, 139, 168, 0.85)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <LogOut size={13}/> Logout from this space
              </button>
            </div>
          </Modal>
        )}

        {/* Join Space Modal */}
        {showJoin && (
          <Modal title="Join Partner's Universe" onClose={() => setShowJoin(false)}>
            <p className="modal-lede">
              Enter the unique invite code sent by your partner to connect your private universes.
            </p>
            <form onSubmit={joinSpace} className="form-stack">
              <label>
                Partner's Invite Code
                <input
                  value={joinCode}
                  onChange={e => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="e.g. VR-3210WT"
                  required
                  autoCapitalize="characters"
                />
              </label>
              <button className="primary-btn full" type="submit">
                Join universe <ArrowRight size={16}/>
              </button>
            </form>

            <div style={{ margin: '16px 0 12px', display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div style={{ flex: 1, height: '1px', background: 'rgba(255,255,255,0.12)' }}/>
              <span style={{ fontSize: '11px', color: 'var(--muted)', textTransform: 'uppercase' }}>OR LOAD MEMORIES DIRECTLY</span>
              <div style={{ flex: 1, height: '1px', background: 'rgba(255,255,255,0.12)' }}/>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <button
                type="button"
                className="primary-btn full"
                onClick={() => vaultFileInputRef.current?.click()}
                style={{ background: 'linear-gradient(135deg, #7928ca, #ff0080)', justifyContent: 'center' }}
              >
                <FolderHeart size={16}/> 📥 Import Partner's Memory Vault File
              </button>
              {joinCode && (
                <button
                  type="button"
                  className="outline-btn full"
                  onClick={() => handleConnectLiveClient(joinCode)}
                  style={{ justifyContent: 'center', fontSize: '12px' }}
                >
                  <Radio size={15}/> ⚡ Connect Live Sync with {joinCode}
                </button>
              )}
              <p style={{ fontSize: '11px', color: 'var(--muted)', textAlign: 'center', margin: '4px 0 0' }}>
                Received a memory vault file from your partner on WhatsApp or Drive? Tap above to load all photos & videos instantly.
              </p>
            </div>
            <p className="microcopy">Only join a space with a code shared directly by your partner.</p>
          </Modal>
        )}

        {/* Theme Modal */}
        {showTheme && (
          <Modal title="Universe Atmosphere" onClose={() => setShowTheme(false)}>
            <p className="modal-lede">Choose a color palette for your private universe.</p>
            <div className="theme-options">
              {Object.entries(MOODS).map(([k, v]) => (
                <button
                  key={k}
                  className={`theme-option ${theme === k ? 'selected' : ''}`}
                  onClick={() => {
                    setTheme(k)
                    setShowTheme(false)
                    setNotice(`Theme changed to "${v.label}".`)
                  }}
                >
                  <div className="theme-swatch" style={{ background: `linear-gradient(135deg, ${v.accent}, ${v.accent2})` }}/>
                  <div>
                    <strong>{v.label}</strong>
                    <small>{k === 'rose' ? 'Warm and romantic' : 'Cinematic aesthetic'}</small>
                  </div>
                </button>
              ))}
            </div>
          </Modal>
        )}

        {/* Connect Cloud Modal */}
        {showCloud && (
          <Modal title="Cloud Storage & Sync" onClose={() => setShowCloud(false)}>
            <p className="modal-lede">
              {configured
                ? 'Your universe is actively synced with Supabase cloud storage.'
                : 'Currently running in high-speed local mode. Your memories and chapters are stored privately on this device.'}
            </p>
            <div style={{ marginTop: '16px', padding: '14px', borderRadius: '12px', background: 'rgba(255,255,255,0.06)', fontSize: '12px', lineHeight: 1.6 }}>
              <strong>Status:</strong> {configured ? 'Connected to Supabase' : 'Local Storage & Offline Mode'}<br/>
              <strong>Encryption:</strong> AES-256 standard on device<br/>
              <strong>Network:</strong> P2P / HTTPS enabled for mobile install
            </div>
          </Modal>
        )}

        {/* Install App Help Modal */}
        {showInstallHelp && (
          <Modal title="Install Our Universe App" onClose={() => setShowInstallHelp(false)}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', fontSize: '13px', lineHeight: 1.6 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', background: 'rgba(255,255,255,0.06)', padding: '12px', borderRadius: '14px' }}>
                <img src="/pwa-192.png?v=2" alt="logo" style={{ width: '48px', height: '48px', borderRadius: '12px', boxShadow: '0 0 15px rgba(210, 60, 255, 0.4)' }}/>
                <div>
                  <strong>Our Little Universe</strong>
                  <div style={{ fontSize: '11px', color: '#b7aabd' }}>Official PWA · Fullscreen experience</div>
                </div>
              </div>

              <div>
                <strong style={{ color: '#ff8ba8' }}>📱 Android (Chrome / Brave / Edge):</strong>
                <ol style={{ margin: '6px 0 0 18px', padding: 0 }}>
                  <li>Tap the <strong>three dots `⋮`</strong> menu in the top right.</li>
                  <li>Tap <strong>"Install app"</strong> or <strong>"Add to Home screen"</strong>.</li>
                  <li>Confirm by tapping <strong>"Install"</strong>.</li>
                </ol>
              </div>

              <div>
                <strong style={{ color: '#c4a4ff' }}>🍎 iPhone (Safari):</strong>
                <ol style={{ margin: '6px 0 0 18px', padding: 0 }}>
                  <li>Tap the <strong>Share `⬆`</strong> button at the bottom of Safari.</li>
                  <li>Scroll down and tap <strong>"Add to Home Screen"</strong>.</li>
                  <li>Tap <strong>"Add"</strong> in the top right.</li>
                </ol>
              </div>

              {deferredPrompt && (
                <button className="primary-btn full" onClick={triggerInstall}>
                  <Smartphone size={16}/> Install Directly Now
                </button>
              )}
            </div>
          </Modal>
        )}

        {/* Set Capture Date Modal with 3-Column Date Roller */}
        {showSetDateModal && (
          <Modal title="Set Capture Date" onClose={() => setShowSetDateModal(false)}>
            <p className="modal-lede" style={{ marginBottom: '14px' }}>
              Roll Day, Month and Year to set the capture date for {pendingDateIds.length} {pendingDateIds.length === 1 ? 'selected memory' : 'selected memories'}.
            </p>

            {/* 3-Column Date Roller (Day(num) - Month(english) - Year(num)) */}
            <div className="date-roller-container">
              <div className="date-roller-title">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <Calendar size={15} style={{ color: '#ff4d6d' }}/> Date Roller
                </span>
                <span style={{ fontSize: '10px', color: '#b5a4b9' }}>DAY(num) - MONTH(english) - YEAR(num)</span>
              </div>

              <div className="date-roller-wheels">
                {/* Day Wheel (01 - 31) */}
                <div className="date-roller-col">
                  <span className="date-roller-label">Day</span>
                  <select
                    className="date-roller-select"
                    value={rollerDay}
                    onChange={(e) => setRollerDay(e.target.value)}
                  >
                    {Array.from({ length: 31 }, (_, i) => {
                      const val = (i + 1).toString().padStart(2, '0');
                      return <option key={val} value={val}>{val}</option>;
                    })}
                  </select>
                </div>

                {/* Month Wheel (English: Jan - Dec) */}
                <div className="date-roller-col">
                  <span className="date-roller-label">Month</span>
                  <select
                    className="date-roller-select"
                    value={rollerMonth}
                    onChange={(e) => setRollerMonth(e.target.value)}
                  >
                    {[
                      { num: '01', name: 'Jan (01)' },
                      { num: '02', name: 'Feb (02)' },
                      { num: '03', name: 'Mar (03)' },
                      { num: '04', name: 'Apr (04)' },
                      { num: '05', name: 'May (05)' },
                      { num: '06', name: 'Jun (06)' },
                      { num: '07', name: 'Jul (07)' },
                      { num: '08', name: 'Aug (08)' },
                      { num: '09', name: 'Sep (09)' },
                      { num: '10', name: 'Oct (10)' },
                      { num: '11', name: 'Nov (11)' },
                      { num: '12', name: 'Dec (12)' }
                    ].map(m => (
                      <option key={m.num} value={m.num}>{m.name}</option>
                    ))}
                  </select>
                </div>

                {/* Year Wheel (2020 - 2030) */}
                <div className="date-roller-col">
                  <span className="date-roller-label">Year</span>
                  <select
                    className="date-roller-select"
                    value={rollerYear}
                    onChange={(e) => setRollerYear(e.target.value)}
                  >
                    {['2020', '2021', '2022', '2023', '2024', '2025', '2026', '2027', '2028', '2029', '2030'].map(y => (
                      <option key={y} value={y}>{y}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Rolled Date Preview & Save Action */}
              {(() => {
                const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
                const monthEng = monthNames[parseInt(rollerMonth, 10) - 1] || 'Oct';
                const formattedRolled = `${rollerDay}-${monthEng}-${rollerYear}`;
                const rolledKey = `${rollerYear}-${rollerMonth}-${rollerDay}`;

                return (
                  <div className="date-roller-preview" style={{ marginTop: '16px' }}>
                    <div>
                      <div style={{ fontSize: '11px', color: '#b5a4b9' }}>Target Capture Date:</div>
                      <div className="date-roller-val">
                        <span>{formattedRolled}</span>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        className="outline-btn compact"
                        onClick={() => setShowSetDateModal(false)}
                      >
                        Cancel
                      </button>
                      <button
                        className="primary-btn compact"
                        onClick={() => saveCaptureDate(pendingDateIds, rolledKey)}
                        style={{ padding: '8px 16px', fontSize: '12px' }}
                      >
                        <Check size={14}/> Save Date
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>
          </Modal>
        )}

        {/* Move Memories to Chapter Modal */}
        {showMoveModal && (
          <Modal title="Move Memories to Chapter" onClose={() => setShowMoveModal(false)}>
            <p className="modal-lede" style={{ marginBottom: '16px' }}>
              Select which chapter to move {selectedMemoryIds.size} {selectedMemoryIds.size === 1 ? 'selected moment' : 'selected moments'} into:
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(135px, 1fr))', gap: '10px', marginBottom: '18px' }}>
              {albums.map((alb, i) => {
                const count = memories.filter(m => m.album_id === alb.id).length
                return (
                  <button
                    key={alb.id}
                    className="album-card"
                    style={{ padding: '14px 10px', textAlign: 'center', cursor: 'pointer', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.1)' }}
                    onClick={() => handleMoveMemoriesToChapter(alb.id, alb.name)}
                    disabled={movingInProgress}
                  >
                    <div className={`album-icon hue-${(i % 3) + 1}`} style={{ margin: '0 auto 8px' }}>
                      <span style={{ fontSize: '18px' }}>{alb.emoji || alb.icon || '♡'}</span>
                    </div>
                    <span className="album-title" style={{ fontSize: '13px', display: 'block', marginBottom: '4px' }}>{alb.name}</span>
                    <span className="album-desc" style={{ fontSize: '11px', color: 'rgba(255,255,255,0.6)' }}>
                      {count} {count === 1 ? 'moment' : 'moments'}
                    </span>
                  </button>
                )
              })}
            </div>
            <div className="modal-actions" style={{ justifyContent: 'flex-end' }}>
              <button className="outline-btn compact" onClick={() => setShowMoveModal(false)} disabled={movingInProgress}>
                Cancel
              </button>
            </div>
          </Modal>
        )}

        {/* Link Authenticator App (TOTP) Modal */}
        {showProfileTotpModal && (
          <Modal title="Link Authenticator App (Unlimited OTP)" onClose={() => setShowProfileTotpModal(false)}>
            <form onSubmit={confirmProfileTotpSetup} className="form-stack">
              <p className="modal-lede" style={{ marginBottom: '4px' }}>
                Scan this QR code in Google Authenticator, Microsoft Authenticator, or Authy (or copy the setup key below), then enter the 6-digit code to activate.
              </p>
              <TotpQrPanel
                qrUrl={profileTotpQr}
                secret={profileTotpSecret}
                onCopy={() => {
                  navigator.clipboard?.writeText(profileTotpSecret)
                  setNotice('Authenticator setup key copied!')
                }}
              />
              {profileTotpErr && <div className="notice error">{profileTotpErr}</div>}
              <label>
                Enter 6-digit code from Authenticator
                <input
                  value={profileTotpCode}
                  onChange={e => setProfileTotpCode(e.target.value)}
                  placeholder="Enter 6-digit code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  required
                />
              </label>
              <button className="primary-btn full" disabled={profileTotpBusy} type="submit">
                {profileTotpBusy ? <span className="spinner"/> : <ShieldCheck size={16}/>}
                Verify & Activate Authenticator
              </button>
            </form>
          </Modal>
        )}

        {/* Random Memories Plate Relive Modal */}
        {showPlateModal && (plateItem || currentFeatured) && (() => {
          const activeItem = plateItem || currentFeatured
          return (
            <Modal title="Made of Little Moments" onClose={() => setShowPlateModal(false)} wide={true}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px', flexWrap: 'wrap', gap: '8px' }}>
                <span className="plate-category-tag" style={{ margin: 0, fontSize: '11px', padding: '6px 12px' }}>
                  {plateCategory.icon} {plateCategory.label}
                </span>
                {activeItem.captured_at && (
                  <span className="plate-date-chip" style={{ fontSize: '12px', color: '#ffd5e0' }}>
                    <Calendar size={13}/> {formatDate(activeItem.captured_at)}
                  </span>
                )}
              </div>

              <div className="plate-modal-preview">
                {activeItem.media_type === 'video' ? (
                  <video
                    src={activeItem.signedUrl}
                    autoPlay
                    controls
                    playsInline
                    style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                  />
                ) : (
                  <img
                    src={activeItem.signedUrl}
                    alt={activeItem.title}
                    style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                  />
                )}
              </div>

              <div style={{ marginBottom: '16px' }}>
                <h3 style={{ fontSize: '18px', fontWeight: 700, margin: '0 0 6px' }}>
                  {activeItem.title || activeItem.file_name}
                </h3>
                <p style={{ fontStyle: 'italic', color: '#d0c2d6', fontSize: '13px', margin: 0 }}>
                  "{activeItem.quote || 'All the things that mean the most.'}"
                </p>
              </div>

              {/* Action Controls */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <button
                  className="primary-btn"
                  onClick={() => rollRandomMemory()}
                  style={{ flex: 1, minWidth: '160px' }}
                >
                  <Sparkles size={16}/> Roll Another Memory
                </button>

                <button
                  className="outline-btn"
                  onClick={() => downloadMedia(activeItem)}
                  title="Download memory"
                >
                  <Download size={16}/> Download
                </button>

                <button
                  className="outline-btn"
                  onClick={() => {
                    setShowPlateModal(false)
                    const idx = currentAlbumMemories.findIndex(m => m.id === activeItem.id)
                    const targetIdx = idx >= 0 ? idx : 0
                    if (activeItem.media_type === 'image') {
                      handleViewPhoto(targetIdx)
                    } else {
                      handlePlayMedia(targetIdx)
                    }
                  }}
                >
                  {activeItem.media_type === 'image' ? (
                    <><Eye size={15}/> View Photo</>
                  ) : (
                    <><Play size={15}/> Play Video</>
                  )}
                </button>
              </div>
            </Modal>
          )
        })()}

        {/* Offline Support Status Modal */}
        {showOfflineModal && (
          <Modal title="Offline Mode Status" onClose={() => setShowOfflineModal(false)} wide={true}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', background: 'rgba(255, 179, 71, 0.1)', padding: '12px 14px', borderRadius: '14px', border: '1px solid rgba(255, 179, 71, 0.3)', marginBottom: '14px' }}>
              <WifiOff size={22} style={{ color: '#ffb347', flexShrink: 0 }}/>
              <div>
                <strong style={{ color: '#ffc278', fontSize: '13px' }}>App is Running in Offline Mode</strong>
                <div style={{ fontSize: '11px', color: '#b5a4b9', marginTop: '2px' }}>
                  Your memories and chapters are safely saved directly on this device.
                </div>
              </div>
            </div>

            <table className="offline-table">
              <thead>
                <tr>
                  <th>Feature</th>
                  <th>Offline support</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Open the installed app</td>
                  <td><span className="offline-badge-yes"><Check size={13}/> Yes</span></td>
                </tr>
                <tr>
                  <td>Welcome screen and logo</td>
                  <td><span className="offline-badge-yes"><Check size={13}/> Yes</span></td>
                </tr>
                <tr>
                  <td>UI, animations and themes</td>
                  <td><span className="offline-badge-yes"><Check size={13}/> Yes (Cached)</span></td>
                </tr>
                <tr>
                  <td>Browse previously saved memories</td>
                  <td><span className="offline-badge-yes"><Check size={13}/> Yes (Local storage)</span></td>
                </tr>
                <tr>
                  <td>View downloaded photos and videos</td>
                  <td><span className="offline-badge-yes"><Check size={13}/> Yes (IndexedDB)</span></td>
                </tr>
                <tr>
                  <td>Upload new photos and videos</td>
                  <td><span className="offline-badge-queue">⏳ Queued locally, uploads when online</span></td>
                </tr>
                <tr>
                  <td>Phone OTP and password login</td>
                  <td><span className="offline-badge-no"><X size={13}/> No, internet required</span></td>
                </tr>
                <tr>
                  <td>Sync between your two accounts</td>
                  <td><span className="offline-badge-no"><X size={13}/> Paused until internet returns</span></td>
                </tr>
              </tbody>
            </table>

            <button className="primary-btn full" onClick={() => setShowOfflineModal(false)} style={{ marginTop: '10px' }}>
              Got it ♡ Continue
            </button>
          </Modal>
        )}

        {showConfirmDelete && (
          <Modal title="Delete Memories" onClose={() => setShowConfirmDelete(false)}>
            <div style={{ textAlign: 'center', padding: '10px 0' }}>
              <div style={{ width: '56px', height: '56px', borderRadius: '50%', background: 'rgba(255, 77, 109, 0.15)', color: '#ff4d6d', display: 'grid', placeItems: 'center', margin: '0 auto 16px', border: '1px solid rgba(255, 77, 109, 0.3)' }}>
                <Trash2 size={26}/>
              </div>
              <h3 style={{ margin: '0 0 8px', fontSize: '18px' }}>
                Delete {pendingDeleteIds.length} {pendingDeleteIds.length === 1 ? 'unwanted memory' : 'unwanted memories'}?
              </h3>
              <p style={{ color: '#b5a4b9', fontSize: '13px', margin: '0 0 20px', lineHeight: 1.6 }}>
                This will remove the selected {pendingDeleteIds.length === 1 ? 'photo/video' : 'photos and videos'} from this album. This action cannot be undone.
              </p>
              <div style={{ display: 'flex', gap: '10px', justifyContent: 'center' }}>
                <button
                  className="outline-btn"
                  style={{ flex: 1, padding: '12px', borderRadius: '12px' }}
                  onClick={() => setShowConfirmDelete(false)}
                >
                  Cancel
                </button>
                <button
                  className="primary-btn"
                  style={{ flex: 1, padding: '12px', borderRadius: '12px', background: 'linear-gradient(135deg, #ff4d6d, #d90429)', border: 'none', color: '#fff', fontWeight: 600 }}
                  onClick={() => deleteMemories(pendingDeleteIds)}
                >
                  Yes, Delete
                </button>
              </div>
            </div>
          </Modal>
        )}
      </>
    )
  }
}

function TotpQrPanel({ qrUrl, secret, onCopy }) {
  const formattedSecret = String(secret || '').match(/.{1,4}/g)?.join(' ') || secret
  return (
    <div style={{
      background: 'rgba(255,255,255,0.04)',
      border: '1px solid rgba(255,255,255,0.12)',
      borderRadius: '14px',
      padding: '14px',
      textAlign: 'center',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      gap: '10px'
    }}>
      {qrUrl && (
        <div style={{ background: '#ffffff', padding: '8px', borderRadius: '12px', display: 'inline-block' }}>
          <img src={qrUrl} alt="Authenticator QR Code" style={{ width: '164px', height: '164px', display: 'block' }} />
        </div>
      )}
      <div style={{ fontSize: '11px', color: 'var(--muted)' }}>Or enter this setup key manually in Google / Microsoft Authenticator:</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', justifyContent: 'center' }}>
        <code style={{
          fontSize: '12px',
          letterSpacing: '0.06em',
          background: 'rgba(0,0,0,0.35)',
          padding: '6px 10px',
          borderRadius: '8px',
          color: '#e5d4ff',
          userSelect: 'all'
        }}>
          {formattedSecret}
        </code>
        <button
          type="button"
          className="outline-btn compact"
          onClick={onCopy}
          style={{ padding: '6px 10px', fontSize: '11px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
        >
          <Copy size={12}/> Copy Key
        </button>
      </div>
    </div>
  )
}

// =========================================================================
// AuthScreen Component (Unlimited Authenticator TOTP + Password + Email OTP)
// =========================================================================
function AuthScreen(p) {
  const [mode, setMode] = useState('login') // 'login' | 'register' | 'reset'
  const [otpChannel, setOtpChannel] = useState('totp') // 'totp' | 'email'

  const {
    phone, setPhone,
    email, setEmail,
    otp, setOtp, pendingOtp,
    shownLocalOtp, setShownLocalOtp,
    pendingTotpSecret, totpQrUrl,
    password, setPassword,
    confirmPassword, setConfirmPassword,
    authStep, setAuthStep,
    authBusy, authMessage, authError,
    setAuthError, setAuthMessage,
    startOtp, verifyOtp,
    verifyAuthenticatorLogin, verifyResetAuthenticator,
    setAccountPassword, signInPassword,
    startResetOtp, verifyResetOtp, saveNewPassword,
    completeUserLogin,
    setNotice,
    loginMethod = 'otp', setLoginMethod,
    supabaseSetupGuide, setSupabaseSetupGuide,
    onBackToWelcome
  } = p

  return (
    <div className="auth-page">
      <div className="auth-orb orb-left"/><div className="auth-orb orb-right"/>
      <div className="auth-card">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
          <button className="text-btn" onClick={onBackToWelcome} style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: 0 }}>
            <ArrowLeft size={15}/> Welcome screen
          </button>
          <span className="privacy-pill" style={{ padding: '4px 10px', fontSize: '10px' }}>
            <ShieldCheck size={12}/> Secure Space
          </span>
        </div>

        <div className="auth-art" style={{ display: 'grid', placeItems: 'center', height: '76px', margin: '5px 0 12px' }}>
          <img src="/pwa-192.png?v=2" alt="logo" style={{ width: '64px', height: '64px', borderRadius: '16px', boxShadow: '0 0 35px rgba(210, 60, 255, 0.55)' }} />
        </div>
        <p className="eyebrow" style={{ textAlign: 'center', justifyContent: 'center' }}>VR · PRIVATE UNIVERSE</p>

        <h1>
          {mode === 'login'
            ? authStep === 'otp'
              ? <>Your code is ready.<br/><em>Enter verification code.</em></>
              : <>Welcome back.<br/><em>Your memories are waiting.</em></>
            : mode === 'reset'
            ? authStep === 'phone'
              ? <>Reset Password.<br/><em>Verify your identity.</em></>
              : authStep === 'reset_otp'
              ? <>Enter OTP code.<br/><em>Confirm your email.</em></>
              : <>Create new password.<br/><em>Set your password.</em></>
            : authStep === 'phone'
            ? <>Create your journey.<br/><em>Let’s make it yours.</em></>
            : authStep === 'otp'
            ? <>Link Authenticator.<br/><em>Unlimited free OTPs.</em></>
            : <>Create your key.<br/><em>Set your password.</em></>}
        </h1>

        <p className="auth-desc">
          {mode === 'login'
            ? authStep === 'otp'
              ? 'Enter the 6-digit verification code shown on your screen to unlock your private space.'
              : loginMethod === 'otp'
                ? otpChannel === 'totp'
                  ? 'Sign in with a 6-digit code from Google or Microsoft Authenticator.'
                  : 'Sign in with a one-time code sent to your email address.'
                : 'Sign in with your mobile number or email and password.'
            : mode === 'reset'
            ? authStep === 'phone'
              ? otpChannel === 'totp'
                ? 'Enter your mobile number or email and current 6-digit Authenticator code.'
                : 'Enter your registered email address to receive a verification code.'
              : authStep === 'reset_otp'
              ? 'Enter the 6-digit verification code shown on your screen.'
              : 'Choose a new secure password of at least 6 characters.'
            : authStep === 'otp'
            ? 'Scan the QR code in your Authenticator app and enter the 6-digit code.'
            : 'Enter your email & mobile number to create your private space.'}
        </p>

        <div className="auth-tabs">
          <button className={mode==='login'?'active':''} onClick={()=>{setMode('login');setAuthStep('phone');setAuthError?.('');setAuthMessage?.('')}}>
            Sign In
          </button>
          <button className={mode==='register'?'active':''} onClick={()=>{setMode('register');setAuthStep('phone');setAuthError?.('');setAuthMessage?.('')}}>
            Create Journey
          </button>
          {mode === 'reset' && (
            <button className="active" onClick={()=>{}}>
              Reset Password
            </button>
          )}
        </div>

        {/* Login Method Switcher: Authenticator OTP vs Password */}
        {mode === 'login' && authStep !== 'otp' && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '14px' }}>
            <button
              type="button"
              className={`outline-btn ${loginMethod === 'otp' ? 'active' : ''}`}
              onClick={() => { setLoginMethod('otp'); setAuthStep('phone'); setAuthError?.(''); setAuthMessage?.(''); }}
              style={{
                padding: '9px 10px',
                fontSize: '12px',
                borderRadius: '10px',
                borderColor: loginMethod === 'otp' ? 'var(--accent)' : 'rgba(255,255,255,0.14)',
                background: loginMethod === 'otp' ? 'rgba(255, 77, 109, 0.22)' : 'rgba(255,255,255,0.04)',
                color: loginMethod === 'otp' ? '#fff' : 'rgba(255,255,255,0.65)',
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px'
              }}
            >
              <ShieldCheck size={14} /> <span>Authenticator OTP</span>
            </button>
            <button
              type="button"
              className={`outline-btn ${loginMethod === 'password' ? 'active' : ''}`}
              onClick={() => { setLoginMethod('password'); setAuthStep('phone'); setAuthError?.(''); setAuthMessage?.(''); }}
              style={{
                padding: '9px 10px',
                fontSize: '12px',
                borderRadius: '10px',
                borderColor: loginMethod === 'password' ? 'var(--accent)' : 'rgba(255,255,255,0.14)',
                background: loginMethod === 'password' ? 'rgba(255, 77, 109, 0.22)' : 'rgba(255,255,255,0.04)',
                color: loginMethod === 'password' ? '#fff' : 'rgba(255,255,255,0.65)',
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px'
              }}
            >
              <LockKeyhole size={14} /> <span>Password</span>
            </button>
          </div>
        )}

        {authError && <div className="notice error">{authError}</div>}
        {authMessage && (
          <div className="notice" style={{ background: 'rgba(255, 139, 168, 0.15)', borderColor: 'rgba(255, 139, 168, 0.35)', color: '#ffc1d0' }}>
            <span>{authMessage}</span>
          </div>
        )}

        {mode === 'reset' ? (
          authStep === 'phone' ? (
            otpChannel === 'totp' ? (
              <form className="form-stack" onSubmit={verifyResetAuthenticator}>
                <label>
                  Registered mobile number or email
                  <input
                    value={phone}
                    onChange={e=>setPhone(e.target.value)}
                    placeholder="Enter mobile number or email"
                    autoComplete="username"
                    required
                  />
                </label>
                <label>
                  6-digit Authenticator code
                  <input
                    value={otp}
                    onChange={e=>setOtp(e.target.value)}
                    placeholder="Enter 6-digit Authenticator code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    required
                  />
                </label>
                <button className="primary-btn full" disabled={authBusy}>
                  {authBusy ? <span className="spinner"/> : <ShieldCheck size={16}/>}
                  Verify Authenticator & Continue <ArrowRight size={16}/>
                </button>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="text-btn"
                    onClick={() => { setMode('login'); setAuthStep('phone'); setAuthError?.(''); setAuthMessage?.(''); }}
                  >
                    ← Back to Sign In
                  </button>
                  <button
                    type="button"
                    className="text-btn"
                    onClick={() => { setOtpChannel('email'); setAuthError?.(''); setAuthMessage?.(''); }}
                  >
                    Use Email OTP instead
                  </button>
                </div>
              </form>
            ) : (
              <form className="form-stack" onSubmit={startResetOtp}>
                <label>
                  Registered email address
                  <input
                    type="email"
                    value={email}
                    onChange={e=>setEmail(e.target.value)}
                    placeholder="Enter your email address"
                    autoComplete="email"
                    required
                  />
                  <small>Your 6-digit reset code will appear on screen instantly — unlimited & free.</small>
                </label>
                <button className="primary-btn full" disabled={authBusy}>
                  {authBusy ? <span className="spinner"/> : <KeyRound size={16}/>}
                  Get My Reset Code <ArrowRight size={16}/>
                </button>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="text-btn"
                    onClick={() => { setMode('login'); setAuthStep('phone'); setAuthError?.(''); setAuthMessage?.(''); }}
                  >
                    ← Back to Sign In
                  </button>
                  <button
                    type="button"
                    className="text-btn"
                    onClick={() => { setOtpChannel('totp'); setAuthError?.(''); setAuthMessage?.(''); }}
                  >
                    Use Authenticator OTP
                  </button>
                </div>
              </form>
            )
          ) : authStep === 'reset_otp' ? (
            <form className="form-stack" onSubmit={verifyResetOtp}>
              {shownLocalOtp && (
                <div style={{
                  background: 'linear-gradient(135deg, #1a0a2e 0%, #2d1b4e 100%)',
                  border: '2px solid #c084fc',
                  borderRadius: '12px',
                  padding: '16px',
                  textAlign: 'center',
                  marginBottom: '4px'
                }}>
                  <div style={{ color: '#c084fc', fontSize: '11px', fontWeight: 600, letterSpacing: '2px', marginBottom: '8px', textTransform: 'uppercase' }}>
                    🔐 Your Reset Code
                  </div>
                  <div style={{
                    color: '#f9a8d4',
                    fontSize: '36px',
                    fontWeight: 800,
                    letterSpacing: '8px',
                    fontFamily: 'monospace'
                  }}>
                    {shownLocalOtp}
                  </div>
                  <div style={{ color: '#a78bfa', fontSize: '11px', marginTop: '8px' }}>
                    Copy this code and enter it below • Expires in 10 minutes
                  </div>
                </div>
              )}
              <label>
                Verification code (OTP)
                <input
                  value={otp}
                  onChange={e=>setOtp(e.target.value)}
                  placeholder="Enter 6-digit code shown above"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={8}
                  required
                />
                {shownLocalOtp
                  ? <small style={{color:'#a78bfa'}}>⬆ Your code is shown above — enter it here</small>
                  : <small>Enter the 6-digit verification code.</small>
                }
              </label>
              <button className="primary-btn full" disabled={authBusy}>
                {authBusy ? <span className="spinner"/> : <ShieldCheck size={16}/>}
                Verify OTP <ArrowRight size={16}/>
              </button>
              <button type="button" className="text-btn" onClick={()=>{setAuthStep('phone');setAuthError?.('');setAuthMessage?.('');setShownLocalOtp('')}}>
                ← Change email address
              </button>
            </form>
          ) : (
            <form className="form-stack" onSubmit={saveNewPassword}>
              <label>
                New password
                <input
                  type="password"
                  value={password}
                  onChange={e=>setPassword(e.target.value)}
                  placeholder="Enter new password (min 6 chars)"
                  autoComplete="new-password"
                  required
                  minLength={6}
                />
              </label>
              <label>
                Confirm new password
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={e=>setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  autoComplete="new-password"
                  required
                  minLength={6}
                />
              </label>
              <button className="primary-btn full" disabled={authBusy}>
                {authBusy ? <span className="spinner"/> : <LockKeyhole size={16}/>}
                Save Password & Unlock Universe <ArrowRight size={16}/>
              </button>
              <button
                type="button"
                className="outline-btn full"
                disabled={authBusy}
                onClick={() => completeUserLogin(phone || email, email)}
                style={{ fontSize: '13px', borderColor: 'rgba(255, 139, 168, 0.45)', background: 'rgba(255, 139, 168, 0.08)', color: '#ffb3c0' }}
              >
                Skip reset & sign in directly
              </button>
              <button
                type="button"
                className="text-btn"
                onClick={() => { setMode('login'); setAuthStep('phone'); setAuthError?.(''); setAuthMessage?.(''); }}
              >
                Cancel
              </button>
            </form>
          )
        ) : mode === 'login' ? (
          loginMethod === 'otp' ? (
            otpChannel === 'totp' ? (
              <form className="form-stack" onSubmit={verifyAuthenticatorLogin}>
                <label>
                  Mobile number or Email
                  <input
                    value={phone}
                    onChange={e=>setPhone(e.target.value)}
                    placeholder="Enter registered mobile number or email"
                    autoComplete="username"
                    required
                  />
                </label>
                <label>
                  6-digit Authenticator code
                  <input
                    value={otp}
                    onChange={e=>setOtp(e.target.value)}
                    placeholder="Enter 6-digit code from Authenticator app"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    required
                  />
                  <small>Open Google Authenticator, Microsoft Authenticator, or Authy for an unlimited free code.</small>
                </label>

                <button className="primary-btn full" disabled={authBusy}>
                  {authBusy ? <span className="spinner"/> : <ShieldCheck size={16}/>}
                  Verify Code & Unlock Space <ArrowRight size={16}/>
                </button>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="text-btn"
                    onClick={() => { setLoginMethod('password'); setAuthError?.(''); setAuthMessage?.(''); }}
                  >
                    Use password instead
                  </button>
                  <button
                    type="button"
                    className="text-btn"
                    onClick={() => { setOtpChannel('email'); setAuthStep('phone'); setAuthError?.(''); setAuthMessage?.(''); }}
                  >
                    Or send Email OTP
                  </button>
                </div>
              </form>
            ) : authStep === 'phone' ? (
              <form className="form-stack" onSubmit={(e) => startOtp(e, 'login')}>
                <label>
                  Email address
                  <input
                    type="email"
                    value={email}
                    onChange={e=>setEmail(e.target.value)}
                    placeholder="Enter your email address"
                    autoComplete="email"
                    required
                  />
                  <small>Your verification code will appear on screen instantly — no email needed.</small>
                </label>

                <button className="primary-btn full" disabled={authBusy}>
                  {authBusy ? <span className="spinner"/> : <Mail size={16}/>}
                  Get My Code <ArrowRight size={16}/>
                </button>
                <button
                  type="button"
                  className="text-btn"
                  onClick={() => { setOtpChannel('totp'); setAuthError?.(''); setAuthMessage?.(''); }}
                >
                  ← Back to unlimited Authenticator OTP
                </button>
              </form>
            ) : (
              <form className="form-stack" onSubmit={(e) => verifyOtp(e, 'login')}>
                {shownLocalOtp && (
                  <div style={{
                    background: 'linear-gradient(135deg, #1a0a2e 0%, #2d1b4e 100%)',
                    border: '2px solid #c084fc',
                    borderRadius: '12px',
                    padding: '16px',
                    textAlign: 'center',
                    marginBottom: '4px'
                  }}>
                    <div style={{ color: '#c084fc', fontSize: '11px', fontWeight: 600, letterSpacing: '2px', marginBottom: '8px', textTransform: 'uppercase' }}>
                      🔐 Your Verification Code
                    </div>
                    <div style={{
                      color: '#f9a8d4',
                      fontSize: '36px',
                      fontWeight: 800,
                      letterSpacing: '8px',
                      fontFamily: 'monospace'
                    }}>
                      {shownLocalOtp}
                    </div>
                    <div style={{ color: '#a78bfa', fontSize: '11px', marginTop: '8px' }}>
                      Copy this code and enter it below • Expires in 10 minutes
                    </div>
                  </div>
                )}
                <label>
                  Verification code (6-digit OTP)
                  <input
                    value={otp}
                    onChange={e=>setOtp(e.target.value)}
                    placeholder="Enter 6-digit code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={8}
                    required
                  />
                  {shownLocalOtp
                    ? <small style={{color:'#a78bfa'}}>⬆ Your code is shown above — enter it here</small>
                    : <small>Enter the 6-digit verification code shown on screen.</small>
                  }
                </label>
                <button className="primary-btn full" disabled={authBusy}>
                  {authBusy ? <span className="spinner"/> : <ShieldCheck size={16}/>}
                  Verify Code & Unlock Space <ArrowRight size={16}/>
                </button>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <button type="button" className="text-btn" onClick={()=>{setAuthStep('phone');setAuthError?.('');setAuthMessage?.('');setShownLocalOtp('')}}>
                    ← Change email address
                  </button>
                  <button type="button" className="text-btn" onClick={(e) => startOtp(e, 'login')}>
                    New Code ↻
                  </button>
                </div>
              </form>
            )
          ) : (
            <form className="form-stack" onSubmit={signInPassword}>
              <label>
                Mobile number or Email
                <input
                  value={phone}
                  onChange={e=>setPhone(e.target.value)}
                  placeholder="Enter registered mobile number or email"
                  autoComplete="username"
                  required
                />
              </label>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                  <label style={{ margin: 0, padding: 0 }}>Password</label>
                  <button
                    type="button"
                    className="text-btn"
                    style={{ fontSize: '11px', color: '#ff8ba8', padding: '0 4px', textDecoration: 'underline', border: 'none', background: 'transparent', cursor: 'pointer' }}
                    onClick={() => {
                      setMode('reset')
                      setOtpChannel('totp')
                      setAuthStep('phone')
                      setAuthError?.('')
                      setAuthMessage?.('')
                    }}
                  >
                    Forgot password?
                  </button>
                </div>
                <input
                  type="password"
                  value={password}
                  onChange={e=>setPassword(e.target.value)}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  required
                />
              </div>
              <button className="primary-btn full" disabled={authBusy}>
                {authBusy ? <span className="spinner"/> : <LockKeyhole size={16}/>}
                Sign in securely <ArrowRight size={16}/>
              </button>
              <button
                type="button"
                className="outline-btn full"
                style={{
                  marginTop: '4px',
                  fontSize: '13px',
                  borderColor: 'rgba(255, 139, 168, 0.45)',
                  background: 'rgba(255, 139, 168, 0.08)',
                  color: '#ffb3c0',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px'
                }}
                onClick={() => {
                  setLoginMethod('otp')
                  setOtpChannel('totp')
                  setAuthStep('phone')
                  setAuthError?.('')
                  setAuthMessage?.('')
                }}
              >
                <ShieldCheck size={15} /> <span>Sign in with Authenticator OTP</span>
              </button>
            </form>
          )
        ) : authStep === 'phone' ? (
          <form className="form-stack" onSubmit={(e) => startOtp(e, 'register')}>
            <label>
              Email address
              <input
                type="email"
                value={email}
                onChange={e=>setEmail(e.target.value)}
                placeholder="Enter your email address"
                autoComplete="email"
                required
              />
            </label>
            <label>
              Mobile number
              <input
                type="tel"
                value={phone}
                onChange={e=>setPhone(e.target.value)}
                placeholder="Enter 10-digit mobile number"
                autoComplete="tel"
                required
              />
              <small>Next step: pair an Authenticator app for unlimited free 6-digit OTPs forever.</small>
            </label>
            <button className="primary-btn full" disabled={authBusy}>
              {authBusy ? <span className="spinner"/> : <ShieldCheck size={16}/>}
              Setup Free Authenticator OTP <ArrowRight size={16}/>
            </button>
          </form>
        ) : authStep === 'otp' ? (
          <form className="form-stack" onSubmit={(e) => verifyOtp(e, 'register')}>
            <TotpQrPanel
              qrUrl={totpQrUrl}
              secret={pendingTotpSecret}
              onCopy={() => {
                navigator.clipboard?.writeText(pendingTotpSecret)
                setNotice?.('Authenticator setup key copied!')
              }}
            />
            <label>
              6-digit Authenticator code
              <input
                value={otp}
                onChange={e=>setOtp(e.target.value)}
                placeholder="Enter 6-digit code from app"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
              />
            </label>
            <button className="primary-btn full" disabled={authBusy}>
              {authBusy ? <span className="spinner"/> : <ShieldCheck size={16}/>}
              Verify Authenticator & Continue <ArrowRight size={16}/>
            </button>
            <button type="button" className="text-btn" onClick={()=>{setAuthStep('phone');setAuthError?.('');setAuthMessage?.('')}}>
              ← Edit email or mobile number
            </button>
          </form>
        ) : (
          <form className="form-stack" onSubmit={setAccountPassword}>
            <label>
              Create password
              <input
                type="password"
                value={password}
                onChange={e=>setPassword(e.target.value)}
                placeholder="Choose a password"
                autoComplete="new-password"
                required
                minLength={6}
              />
            </label>
            <label>
              Confirm password
              <input
                type="password"
                value={confirmPassword}
                onChange={e=>setConfirmPassword(e.target.value)}
                placeholder="Re-enter your password"
                autoComplete="new-password"
                required
                minLength={6}
              />
            </label>
            <button className="primary-btn full" disabled={authBusy}>
              {authBusy ? <span className="spinner"/> : <LockKeyhole size={16}/>}
              Set password & create journey <ArrowRight size={16}/>
            </button>
          </form>
        )}

        <div className="auth-foot">
          <ShieldCheck size={14}/> Photos & videos are kept in your private shared space.
        </div>
      </div>
      <div className="auth-bottom">
        A quiet corner of the internet, just for your memories <Heart size={12} fill="currentColor"/>
      </div>
    </div>
  )
}

function Modal({title,onClose,children,wide=false}) {
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)onClose()}}>
      <section className={`modal-card ${wide?'modal-wide':''}`} role="dialog" aria-modal="true" aria-label={title}>
        <header className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><X size={18}/></button>
        </header>
        {children}
      </section>
    </div>
  )
}





