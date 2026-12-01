import React, { useState, useEffect, useRef } from 'react'
import {
  Send, Image as ImageIcon, Phone, Video, Heart, Check, CheckCheck,
  Clock, Sparkles, Smile, X, PhoneCall, PhoneIncoming, PhoneMissed,
  ArrowDown, Loader2, AlertCircle, Bell, CornerUpLeft, Trash2,
  ArrowUpRight, ArrowDownLeft
} from 'lucide-react'
import { isSamePhone } from '../services/chat.js'

const QUICK_EMOJIS = ['❤️', '🥰', '✨', '💋', '🌹', '🥺', '🔥', '💕']
const REACTION_EMOJIS = ['❤️', '😂', '😮', '😢', '🙏', '🔥']

export function ChatView({
  spaceId,
  currentUser,
  partner,
  messages = [],
  onSendMessage,
  onSendPhoto,
  onRetryMessage,
  onStartVoiceCall,
  onStartVideoCall,
  onToggleReaction,
  onUnsendMessage,
  isPartnerTyping = false,
  isPartnerOnline = false,
  onEnableNotifications,
  notificationPermission = 'default',
  onTyping,
  onLoadEarlier,
  hasMoreEarlier = false
}) {
  const [inputText, setInputText] = useState('')
  const [showEmojiPicker, setShowEmojiPicker] = useState(false)
  const [selectedPhotoPreview, setSelectedPhotoPreview] = useState(null)
  const [sendingMedia, setSendingMedia] = useState(false)
  const [activeMediaLightbox, setActiveMediaLightbox] = useState(null)
  const [replyToMessage, setReplyToMessage] = useState(null)
  const [activeActionMsgId, setActiveActionMsgId] = useState(null)

  const messagesEndRef = useRef(null)
  const fileInputRef = useRef(null)
  const chatScrollContainerRef = useRef(null)

  const partnerName = partner?.name || 'My Love'
  const partnerPhone = partner?.phone || ''

  // Scroll to bottom immediately on mount so latest message is visible first (previous messages above)
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'auto', block: 'end' })
  }, [])

  // Smooth scroll when new messages arrive or partner is typing
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages.length, isPartnerTyping])

  function handleInputChange(e) {
    setInputText(e.target.value)
    if (onTyping) onTyping()
  }

  function handleSend(e) {
    if (e) e.preventDefault()
    if (!inputText.trim()) return

    onSendMessage({
      content: inputText.trim(),
      replyTo: replyToMessage
        ? {
            id: replyToMessage.id,
            sender_name: isSamePhone(replyToMessage.sender_phone, currentUser?.phone)
              ? 'You'
              : (replyToMessage.sender_name || partnerName),
            content: replyToMessage.media_type === 'image' ? '📷 Photo' : (replyToMessage.content || '').slice(0, 90)
          }
        : null
    })
    setInputText('')
    setReplyToMessage(null)
    setShowEmojiPicker(false)
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  async function handleFileSelected(e) {
    const file = e.target.files?.[0]
    if (!file) return

    setSendingMedia(true)
    try {
      await onSendPhoto(file)
    } finally {
      setSendingMedia(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  function formatMessageTime(isoString) {
    if (!isoString) return ''
    try {
      const dt = new Date(isoString)
      return dt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
    } catch {
      return ''
    }
  }

  function formatMessageDateHeader(isoString) {
    if (!isoString) return ''
    try {
      const dt = new Date(isoString)
      const now = new Date()
      const isToday = dt.toDateString() === now.toDateString()
      if (isToday) return 'Today'

      const yesterday = new Date(now)
      yesterday.setDate(now.getDate() - 1)
      if (dt.toDateString() === yesterday.toDateString()) return 'Yesterday'

      return dt.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })
    } catch {
      return ''
    }
  }

  return (
    <div className="chat-view-container">
      {/* 1. Romantic Chat Header */}
      <div className="chat-header">
        <div className="chat-header-user">
          <div className="chat-avatar-wrapper">
            <div className="chat-avatar-circle">
              {partnerName.slice(0, 2).toUpperCase()}
            </div>
            <span
              className="chat-online-dot"
              style={{
                background: isPartnerOnline ? '#22c55e' : '#6b7280',
                boxShadow: isPartnerOnline ? '0 0 8px rgba(34,197,94,0.85)' : 'none'
              }}
              title={isPartnerOnline ? 'Active now' : 'Offline'}
            />
          </div>

          <div className="chat-user-info">
            <h2 className="chat-user-name">{partnerName}</h2>
            <span className="chat-user-status">
              {isPartnerTyping ? (
                <span className="typing-status">typing... ♡</span>
              ) : isPartnerOnline ? (
                <span style={{ color: '#4ade80', fontWeight: 600 }}>Active now</span>
              ) : (
                partnerPhone || 'Our Private Space'
              )}
            </span>
          </div>
        </div>

        {/* Call & Notification Buttons in Top Header */}
        <div className="chat-header-actions">
          {notificationPermission === 'default' && onEnableNotifications && (
            <button
              className="chat-call-btn"
              onClick={onEnableNotifications}
              title="Enable instant mobile message alerts"
              type="button"
              style={{ width: 'auto', padding: '0 10px', gap: '5px', fontSize: '11px', borderRadius: '999px' }}
            >
              <Bell size={14} /> <span>Alerts</span>
            </button>
          )}
          <button
            className="chat-call-btn voice"
            onClick={onStartVoiceCall}
            title="Start Voice Call"
            type="button"
          >
            <Phone size={17} />
          </button>

          <button
            className="chat-call-btn video"
            onClick={onStartVideoCall}
            title="Start Video Call"
            type="button"
          >
            <Video size={17} />
          </button>
        </div>
      </div>

      {/* Mobile Notification Permission Banner (1-tap enable) */}
      {notificationPermission === 'default' && onEnableNotifications && (
        <div
          role="button"
          tabIndex={0}
          onClick={onEnableNotifications}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
            padding: '9px 14px',
            background: 'linear-gradient(90deg, rgba(255,77,109,0.22), rgba(196,164,255,0.18))',
            borderBottom: '1px solid rgba(255, 139, 168, 0.3)',
            fontSize: '12px',
            color: '#fff',
            cursor: 'pointer'
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '7px' }}>
            <Bell size={14} color="#ff8ba8" />
            <span>Tap to get mobile notifications for new messages</span>
          </span>
          <span style={{ fontWeight: 700, color: '#ff8ba8', flexShrink: 0 }}>Enable</span>
        </div>
      )}

      {/* 2. Messages List */}
      <div className="chat-messages-scroll" ref={chatScrollContainerRef}>
        {hasMoreEarlier && (
          <div className="load-earlier-wrapper">
            <button className="load-earlier-btn" onClick={onLoadEarlier} type="button">
              <Clock size={13} /> Load earlier memories
            </button>
          </div>
        )}

        {messages.length === 0 ? (
          <div className="chat-empty-state">
            <div className="chat-empty-heart">
              <Heart size={36} fill="rgba(255, 105, 180, 0.4)" color="#ff6584" />
            </div>
            <h3>Our Private Conversation</h3>
            <p>Every word, photo, and voice call stays locked in our two-person universe.</p>
            <div className="chat-starter-pills">
              <button onClick={() => setInputText('I love you so much ❤️')} type="button">
                "I love you so much ❤️"
              </button>
              <button onClick={() => setInputText('Thinking about you right now ✨')} type="button">
                "Thinking about you right now ✨"
              </button>
            </div>
          </div>
        ) : (
          messages.map((msg, index) => {
            const isMe = isSamePhone(msg.sender_phone, currentUser?.phone) || msg.sender_phone === currentUser?.phone
            const prevMsg = messages[index - 1]
            const showDateHeader =
              !prevMsg ||
              new Date(msg.created_at).toDateString() !== new Date(prevMsg.created_at).toDateString()

            const isCallEvent = msg.media_type === 'call_event'
            const isImage = msg.media_type === 'image' && msg.media_url

            return (
              <React.Fragment key={msg.id || msg.client_id || index}>
                {showDateHeader && (
                  <div className="chat-date-divider">
                    <span>{formatMessageDateHeader(msg.created_at)}</span>
                  </div>
                )}

                {/* Compact Call Activity Pill (Right = You started, Left = Partner started) */}
                {isCallEvent ? (
                  <div className={`chat-call-card-row compact ${isMe ? 'me' : 'partner'}`}>
                    <div className={`chat-call-pill ${isMe ? 'outgoing' : 'incoming'} ${msg.content?.includes('Missed') ? 'missed' : ''}`}>
                      {isMe ? (
                        <ArrowUpRight size={13} color={msg.content?.includes('Missed') ? '#ff6584' : '#a8f0be'} />
                      ) : (
                        <ArrowDownLeft size={13} color={msg.content?.includes('Missed') ? '#ff6584' : '#7dd3fc'} />
                      )}
                      {msg.content?.includes('Missed') ? (
                        <PhoneMissed size={13} color="#ff6584" />
                      ) : msg.call_type === 'video' ? (
                        <Video size={13} color="#a8f0be" />
                      ) : (
                        <PhoneCall size={13} color="#a8f0be" />
                      )}
                      <span className="chat-call-pill-label">
                        {msg.content?.includes('started')
                          ? msg.content
                          : `${isMe ? 'You' : partnerName} started · ${msg.content}`}
                      </span>
                      {!msg.content?.includes('(') && (
                        <span className="chat-call-pill-time">{formatMessageTime(msg.created_at)}</span>
                      )}
                      {msg.content?.includes('Missed') && (
                        <button
                          className="chat-call-pill-back"
                          onClick={msg.call_type === 'video' ? onStartVideoCall : onStartVoiceCall}
                          type="button"
                        >
                          Call Back
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  /* Standard Chat Bubble (double-tap to ❤️ like Instagram DM) */
                  <div className={`chat-bubble-row ${isMe ? 'me' : 'partner'}`}>
                    <div
                      className={`chat-bubble ${isMe ? 'bubble-me' : 'bubble-partner'}`}
                      onDoubleClick={() => onToggleReaction && onToggleReaction(msg, '❤️')}
                      title="Double-tap to heart"
                    >
                      {/* Quoted Reply Snippet (Instagram DM style) */}
                      {msg.reply_to && (
                        <div className="chat-reply-quote">
                          <span className="chat-reply-quote-sender">{msg.reply_to.sender_name || 'Reply'}</span>
                          <span className="chat-reply-quote-text">{msg.reply_to.content}</span>
                        </div>
                      )}

                      {/* Photo Attachment */}
                      {isImage && (
                        <div
                          className="chat-bubble-photo-wrapper"
                          onClick={() => setActiveMediaLightbox(msg.media_url)}
                        >
                          <img
                            src={msg.media_url}
                            alt="Attachment"
                            loading="lazy"
                            className="chat-bubble-photo"
                          />
                        </div>
                      )}

                      {/* Text Message Content */}
                      {msg.content && (
                        <div className="chat-bubble-text">{msg.content}</div>
                      )}

                      {/* Message Footer (Time + Status) */}
                      <div className="chat-bubble-footer">
                        <span className="chat-bubble-time">
                          {formatMessageTime(msg.created_at)}
                        </span>

                        {isMe && (
                          <span
                            className={`chat-status-icon ${msg.status || 'sent'}`}
                            title={
                              msg.status === 'sending'
                                ? 'Sending...'
                                : msg.status === 'read'
                                  ? 'Read'
                                  : msg.status === 'delivered'
                                    ? 'Delivered to partner device'
                                    : 'Sent'
                            }
                          >
                            {msg.status === 'sending' && <Clock size={11} className="animate-spin" />}
                            {(!msg.status || msg.status === 'sent') && (
                              <Check size={13} strokeWidth={2.4} className="tick-single" />
                            )}
                            {msg.status === 'delivered' && (
                              <CheckCheck size={14} strokeWidth={2.4} className="tick-double-delivered" />
                            )}
                            {msg.status === 'read' && (
                              <CheckCheck size={14} strokeWidth={2.5} className="tick-double-read" />
                            )}
                            {msg.status === 'failed' && (
                              <button
                                type="button"
                                className="chat-retry-pill"
                                onClick={() => onRetryMessage && onRetryMessage(msg)}
                                title="Sending failed. Click to retry"
                                style={{
                                  background: 'rgba(255, 77, 109, 0.2)',
                                  border: '1px solid #ff4d6d',
                                  color: '#ff8ba8',
                                  fontSize: '10px',
                                  padding: '2px 6px',
                                  borderRadius: '8px',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '3px',
                                  cursor: 'pointer'
                                }}
                              >
                                <AlertCircle size={10} color="#ff4d6d" /> Retry
                              </button>
                            )}
                          </span>
                        )}
                      </div>

                      {/* Reactions Pill Display */}
                      {msg.reactions && Object.keys(msg.reactions).length > 0 && (
                        <div className="chat-reactions-display">
                          {Array.from(new Set(Object.values(msg.reactions))).map((emoji, eIdx) => (
                            <span
                              key={eIdx}
                              className="chat-reaction-emoji"
                              onClick={() => onToggleReaction(msg, emoji)}
                            >
                              {emoji}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Instagram-style Action Buttons: React Picker, Reply, Unsend */}
                    <div className="chat-bubble-hover-actions" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', position: 'relative' }}>
                      <button
                        className="chat-quick-react-btn"
                        onClick={() => setActiveActionMsgId(prev => prev === msg.id ? null : msg.id)}
                        title="React"
                        type="button"
                      >
                        <Smile size={12} />
                      </button>
                      <button
                        className="chat-quick-react-btn"
                        onClick={() => {
                          setReplyToMessage(msg)
                          setActiveActionMsgId(null)
                        }}
                        title="Reply"
                        type="button"
                      >
                        <CornerUpLeft size={12} />
                      </button>
                      {isMe && onUnsendMessage && (
                        <button
                          className="chat-quick-react-btn"
                          onClick={() => {
                            setActiveActionMsgId(null)
                            onUnsendMessage(msg.id)
                          }}
                          title="Unsend message"
                          type="button"
                        >
                          <Trash2 size={12} />
                        </button>
                      )}

                      {activeActionMsgId === msg.id && (
                        <div className="chat-reaction-popover">
                          {REACTION_EMOJIS.map((em) => (
                            <button
                              key={em}
                              type="button"
                              className="chat-reaction-popover-btn"
                              onClick={() => {
                                onToggleReaction && onToggleReaction(msg, em)
                                setActiveActionMsgId(null)
                              }}
                            >
                              {em}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </React.Fragment>
            )
          })
        )}

        {/* Live Typing Indicator */}
        {isPartnerTyping && (
          <div className="chat-typing-row">
            <div className="chat-typing-bubble">
              <span className="typing-dot" />
              <span className="typing-dot" />
              <span className="typing-dot" />
              <span className="typing-text">{partnerName} is typing...</span>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* 3. Input Controls Bar */}
      <div className="chat-input-container">
        {/* Reply Quote Preview Bar */}
        {replyToMessage && (
          <div className="chat-reply-preview-bar">
            <div className="chat-reply-preview-copy">
              <strong>
                Replying to {isSamePhone(replyToMessage.sender_phone, currentUser?.phone) ? 'yourself' : (replyToMessage.sender_name || partnerName)}
              </strong>
              <span>
                {replyToMessage.media_type === 'image' ? '📷 Photo' : replyToMessage.content}
              </span>
            </div>
            <button
              type="button"
              className="chat-icon-btn"
              onClick={() => setReplyToMessage(null)}
              aria-label="Cancel reply"
            >
              <X size={15} />
            </button>
          </div>
        )}

        {/* Quick Emoji Bar (Toggled or inline) */}
        {showEmojiPicker && (
          <div className="chat-quick-emojis">
            {QUICK_EMOJIS.map((emoji, idx) => (
              <button
                key={idx}
                type="button"
                className="quick-emoji-btn"
                onClick={() => setInputText((prev) => prev + emoji)}
              >
                {emoji}
              </button>
            ))}
          </div>
        )}

        <form onSubmit={handleSend} className="chat-input-form">
          {/* Photo Attachment Button */}
          <button
            type="button"
            className="chat-icon-btn"
            onClick={() => fileInputRef.current?.click()}
            title="Send photo"
            disabled={sendingMedia}
          >
            {sendingMedia ? <Loader2 size={18} className="animate-spin" /> : <ImageIcon size={19} />}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            hidden
            onChange={handleFileSelected}
          />

          {/* Emoji Tray Toggle */}
          <button
            type="button"
            className={`chat-icon-btn ${showEmojiPicker ? 'active' : ''}`}
            onClick={() => setShowEmojiPicker(!showEmojiPicker)}
            title="Quick emojis"
          >
            <Smile size={19} />
          </button>

          {/* Message Text Input */}
          <input
            type="text"
            className="chat-text-input"
            value={inputText}
            onChange={handleInputChange}
            onKeyDown={handleKeyDown}
            placeholder={`Message ${partnerName}... ♡`}
            autoComplete="off"
          />

          {/* Send Button */}
          <button
            type="submit"
            className="chat-send-btn"
            disabled={!inputText.trim()}
            title="Send message"
          >
            <Send size={16} />
          </button>
        </form>
      </div>

      {/* Lightbox for Fullscreen Attachment View */}
      {activeMediaLightbox && (
        <div className="chat-lightbox-backdrop" onClick={() => setActiveMediaLightbox(null)}>
          <button
            className="chat-lightbox-close"
            onClick={() => setActiveMediaLightbox(null)}
            type="button"
          >
            <X size={20} />
          </button>
          <img src={activeMediaLightbox} alt="Attachment fullscreen" className="chat-lightbox-img" />
        </div>
      )}
    </div>
  )
}
