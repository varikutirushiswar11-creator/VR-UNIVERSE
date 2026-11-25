/**
 * Couples Memories & Romantic Features Service
 * Days Together Counter, Anniversary Countdown, "On This Day" Time Travel.
 */

/**
 * Calculate the number of days a couple has been together
 */
export function calculateDaysTogether(startDateStr) {
  if (!startDateStr) return null
  try {
    const start = new Date(startDateStr)
    if (isNaN(start.getTime())) return null
    const today = new Date()
    start.setHours(0, 0, 0, 0)
    today.setHours(0, 0, 0, 0)
    const diffTime = today.getTime() - start.getTime()
    const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24))
    return diffDays >= 0 ? diffDays : 0
  } catch {
    return null
  }
}

/**
 * Calculate days remaining until the next anniversary
 */
export function getAnniversaryCountdown(anniversaryDateStr) {
  if (!anniversaryDateStr) return null
  try {
    const anniv = new Date(anniversaryDateStr)
    if (isNaN(anniv.getTime())) return null
    const today = new Date()
    today.setHours(0, 0, 0, 0)

    const thisYearAnniv = new Date(today.getFullYear(), anniv.getMonth(), anniv.getDate())
    if (thisYearAnniv < today) {
      thisYearAnniv.setFullYear(today.getFullYear() + 1)
    }

    const diffTime = thisYearAnniv.getTime() - today.getTime()
    const daysLeft = Math.ceil(diffTime / (1000 * 60 * 60 * 24))
    return daysLeft
  } catch {
    return null
  }
}

/**
 * Filter memories taken on today's calendar date in previous years ("On This Day")
 */
export function getOnThisDayMemories(memories = []) {
  if (!Array.isArray(memories) || memories.length === 0) return []
  const today = new Date()
  const currentMonth = String(today.getMonth() + 1).padStart(2, '0')
  const currentDay = String(today.getDate()).padStart(2, '0')
  const currentYear = today.getFullYear()

  return memories.filter(m => {
    const rawDate = m.captured_at || m.created_at || ''
    const datePart = rawDate.split('T')[0]
    const parts = datePart.split('-')
    if (parts.length === 3) {
      const year = parseInt(parts[0], 10)
      const month = parts[1].padStart(2, '0')
      const day = parts[2].padStart(2, '0')
      // Matches same month and day, but in a past year
      return month === currentMonth && day === currentDay && year < currentYear
    }
    return false
  })
}

/**
 * Format date nicely (e.g. "24 Oct 2025")
 */
export function formatDatePretty(dateStr) {
  if (!dateStr) return ''
  try {
    const clean = dateStr.split('T')[0]
    const parts = clean.split('-')
    if (parts.length === 3) {
      const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
      const day = parseInt(parts[2], 10)
      const month = monthNames[parseInt(parts[1], 10) - 1] || parts[1]
      const year = parts[0]
      return `${day} ${month} ${year}`
    }
    return dateStr
  } catch {
    return dateStr
  }
}
