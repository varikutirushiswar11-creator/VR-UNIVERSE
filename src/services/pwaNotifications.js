/**
 * PWA Native Notification Bar & Web Push Helper
 * Displays notifications in the phone's system notification bar / lock screen
 * via ServiceWorkerRegistration.showNotification, manages app icon badges,
 * and supports Web Push subscription when VAPID key is configured.
 */

export function getNotificationPermissionStatus() {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported'
  }
  return Notification.permission
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = atob(base64)
  const outputArray = new Uint8Array(rawData.length)
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i)
  }
  return outputArray
}

export async function requestPwaNotificationPermission() {
  if (typeof Notification === 'undefined') return 'unsupported'
  const perm = await Notification.requestPermission()
  if (perm === 'granted') {
    await subscribeWebPushIfConfigured()
  }
  return perm
}

export async function subscribeWebPushIfConfigured() {
  try {
    const vapidKey = import.meta?.env?.VITE_VAPID_PUBLIC_KEY
    if (!vapidKey || !('serviceWorker' in navigator) || !('PushManager' in window)) return null
    const reg = await navigator.serviceWorker.ready
    let sub = await reg.pushManager.getSubscription()
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidKey)
      })
    }
    return sub
  } catch {
    return null
  }
}

export async function showNativePwaNotification({
  title,
  body,
  tag = 'our-universe-msg',
  requireInteraction = false,
  vibrate = [80, 40, 80],
  actions = [{ action: 'open_chat', title: 'Reply' }],
  data = { url: '/?tab=chat' }
}) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return false

  const options = {
    body,
    icon: '/pwa-192.png?v=2',
    badge: '/pwa-192.png?v=2',
    tag,
    renotify: true,
    requireInteraction,
    silent: false,
    vibrate,
    actions,
    data,
    timestamp: Date.now()
  }

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready
      if (reg?.showNotification) {
        await reg.showNotification(title, options)
        return true
      }
      if (navigator.serviceWorker.controller) {
        navigator.serviceWorker.controller.postMessage({
          type: 'SHOW_PWA_NOTIFICATION',
          payload: { title, options }
        })
        return true
      }
    }
    new Notification(title, options)
    return true
  } catch {
    try {
      new Notification(title, { body, icon: '/pwa-192.png?v=2', tag })
      return true
    } catch {
      return false
    }
  }
}

export function setPwaAppBadge(count) {
  try {
    if (typeof navigator === 'undefined') return
    if (count > 0 && typeof navigator.setAppBadge === 'function') {
      navigator.setAppBadge(count).catch(() => {})
    } else if (count <= 0 && typeof navigator.clearAppBadge === 'function') {
      navigator.clearAppBadge().catch(() => {})
    }
  } catch {}
}
