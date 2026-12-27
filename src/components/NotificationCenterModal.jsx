import React, { useState } from 'react'
import { Bell, CheckCheck, X, Sparkles, Heart, Images, Calendar } from 'lucide-react'
import { formatDatePretty } from '../services/coupleFeatures.js'

export function NotificationCenterModal({
  isOpen,
  notifications: propNotifications,
  onClose,
  onMarkAllAsRead,
  spaceId
}) {
  const scopedNotifKey = `our_universe_notifications_${spaceId || 'default'}`
  const [internalNotifs, setInternalNotifs] = useState(() => {
    try {
      if (!spaceId) return []
      const saved = localStorage.getItem(scopedNotifKey)
      return saved ? JSON.parse(saved) : [
        {
          id: 'notif-1',
          type: 'milestone',
          title: 'Welcome to Our Little Universe ✨',
          message: 'Your couple space is ready. All chapters and memories are safe.',
          read: false,
          created_at: new Date().toISOString()
        }
      ]
    } catch {
      return []
    }
  })

  if (!isOpen) return null

  const notifications = propNotifications || internalNotifs

  const getIconForType = (type) => {
    switch (type) {
      case 'note': return <Heart size={16} style={{ color: '#ff4d6d' }}/>
      case 'memory': return <Images size={16} style={{ color: '#c4a4ff' }}/>
      case 'date': return <Calendar size={16} style={{ color: '#ffc658' }}/>
      default: return <Sparkles size={16} style={{ color: '#ff99ad' }}/>
    }
  }

  const unreadCount = notifications.filter(n => !n.read).length

  const handleMarkRead = () => {
    if (onMarkAllAsRead) {
      onMarkAllAsRead()
    } else {
      setInternalNotifs(prev => {
        const next = prev.map(n => ({ ...n, read: true }))
        try { localStorage.setItem(scopedNotifKey, JSON.stringify(next)) } catch {}
        return next
      })
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose} style={{ zIndex: 1100 }}>
      <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '480px' }}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Bell size={18} style={{ color: '#ff4d6d' }}/>
            <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 700 }}>
              Notifications {unreadCount > 0 && <span style={{ fontSize: '12px', color: '#ff4d6d', background: 'rgba(255,77,109,0.15)', padding: '2px 8px', borderRadius: '12px' }}>{unreadCount} new</span>}
            </h3>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><X size={16}/></button>
        </div>

        {unreadCount > 0 && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '6px 0' }}>
            <button
              className="text-btn"
              onClick={handleMarkRead}
              style={{ fontSize: '12px', display: 'inline-flex', alignItems: 'center', gap: '4px', color: '#c4a4ff' }}
            >
              <CheckCheck size={14}/> Mark all as read
            </button>
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '360px', overflowY: 'auto', marginTop: '10px' }}>
          {notifications.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px 16px', color: 'var(--muted)' }}>
              <Bell size={32} style={{ opacity: 0.4, marginBottom: '8px' }}/>
              <p style={{ margin: 0, fontSize: '13px' }}>No notifications yet</p>
            </div>
          ) : (
            notifications.map(n => (
              <div
                key={n.id}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '12px',
                  padding: '12px 14px',
                  borderRadius: '12px',
                  background: n.read ? 'rgba(255, 255, 255, 0.03)' : 'rgba(255, 77, 109, 0.08)',
                  border: n.read ? '1px solid rgba(255, 255, 255, 0.06)' : '1px solid rgba(255, 77, 109, 0.25)'
                }}
              >
                <div style={{ padding: '6px', borderRadius: '50%', background: 'rgba(255,255,255,0.06)' }}>
                  {getIconForType(n.type)}
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: '13px', color: '#fff' }}>{n.title}</strong>
                    <span style={{ fontSize: '10px', color: 'var(--muted)' }}>{formatDatePretty(n.created_at)}</span>
                  </div>
                  <p style={{ margin: '4px 0 0', fontSize: '12px', color: '#b7aabd', lineHeight: 1.4 }}>
                    {n.message}
                  </p>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  )
}

export default NotificationCenterModal
