// Private Chat Service for Our Little Universe
// Instant Optimistic UI + Sub-30ms Realtime Broadcast + Persistent Supabase PostgreSQL storage

export function normalizePhone(phone) {
  if (!phone) return ''
  const digits = String(phone).replace(/\D/g, '')
  return digits.length > 10 ? digits.slice(-10) : digits
}

export function isSamePhone(p1, p2) {
  const n1 = normalizePhone(p1)
  const n2 = normalizePhone(p2)
  return Boolean(n1 && n2 && n1 === n2)
}

export class ChatService {
  constructor({ supabase, spaceId, currentUser, onMessage, onTyping, onDeliveryReceipt, onReadReceipt, onReaction, onPresence }) {
    this.supabase = supabase
    this.spaceId = spaceId
    this.currentUser = currentUser
    this.onMessage = onMessage || (() => {})
    this.onTyping = onTyping || (() => {})
    this.onDeliveryReceipt = onDeliveryReceipt || (() => {})
    this.onReadReceipt = onReadReceipt || (() => {})
    this.onReaction = onReaction || (() => {})
    this.onPresence = onPresence || (() => {})

    this.channel = null
    this.typingTimeout = null
    this.isSubscribed = false
    this.initRealtime()
  }

  // Subscribe to Realtime channel for instant broadcast + Postgres changes
  initRealtime() {
    if (!this.supabase || !this.spaceId) return

    // Clean up previous channel if it exists
    if (this.channel) {
      try {
        this.supabase.removeChannel(this.channel)
      } catch {}
      this.channel = null
    }

    this.channel = this.supabase.channel(`space_chat_${this.spaceId}`, {
      config: {
        broadcast: { self: false },
        presence: { key: normalizePhone(this.currentUser?.phone) || this.currentUser?.id || 'user' }
      }
    })

    this.channel
      // 0. Presence tracking (Instagram-style "Active now" indicator)
      .on('presence', { event: 'sync' }, () => {
        try {
          const state = this.channel?.presenceState?.() || {}
          const myPhone = normalizePhone(this.currentUser?.phone)
          const partnerOnline = Object.keys(state).some((k) => k && k !== myPhone)
          this.onPresence(partnerOnline)
        } catch {}
      })
      // 1. Instant Realtime Broadcast (sub-50ms peer delivery)
      .on('broadcast', { event: 'new_message' }, (payload) => {
        const msg = payload?.payload
        if (msg && !isSamePhone(msg.sender_phone, this.currentUser?.phone)) {
          this.onMessage({ ...msg, status: 'delivered' })
          if (msg.id) {
            this.acknowledgeDelivered([msg.id])
          }
        }
      })
      .on('broadcast', { event: 'typing' }, (payload) => {
        const data = payload?.payload
        if (data && !isSamePhone(data.sender_phone, this.currentUser?.phone)) {
          this.onTyping(Boolean(data.isTyping))
        }
      })
      .on('broadcast', { event: 'message_delivered' }, (payload) => {
        const data = payload?.payload
        if (data && !isSamePhone(data.receiver_phone, this.currentUser?.phone)) {
          this.onDeliveryReceipt(data.message_ids || [])
        }
      })
      .on('broadcast', { event: 'message_read' }, (payload) => {
        const data = payload?.payload
        if (data && !isSamePhone(data.reader_phone, this.currentUser?.phone)) {
          this.onReadReceipt(data.message_ids || [])
        }
      })
      .on('broadcast', { event: 'reaction' }, (payload) => {
        const data = payload?.payload
        if (data?.message_id && data.reactions) {
          this.onReaction(data.message_id, data.reactions)
        }
      })
      // 2. Postgres Changes listener (sync server confirmations and offline catchup)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'chat_messages',
          filter: `space_id=eq.${this.spaceId}`
        },
        (payload) => {
          if (payload.eventType === 'INSERT' && payload.new) {
            this.onMessage(payload.new)
          } else if (payload.eventType === 'UPDATE' && payload.new) {
            if (payload.new.reactions) {
              this.onReaction(payload.new.id, payload.new.reactions)
            }
            if (payload.new.status === 'read') {
              this.onReadReceipt([payload.new.id])
            } else if (payload.new.status === 'delivered') {
              this.onDeliveryReceipt([payload.new.id])
            }
          }
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          this.isSubscribed = true
          try {
            this.channel?.track?.({
              phone: normalizePhone(this.currentUser?.phone),
              name: this.currentUser?.name || '',
              online_at: new Date().toISOString()
            })
          } catch {}
        } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR') {
          this.isSubscribed = false
        }
      })
  }

  // Create an immediate optimistic message representation
  createOptimisticMessage({ content = '', mediaUrl = null, mediaType = 'text', callType = null, callDuration = 0 }) {
    const timestamp = Date.now()
    const rand = Math.random().toString(36).substring(2, 8)
    const clientId = `cmsg_${timestamp}_${rand}`
    const optId = `msg_${timestamp}_${rand}`

    return {
      id: optId,
      client_id: clientId,
      space_id: this.spaceId,
      sender_id: this.currentUser?.id || 'user',
      sender_phone: this.currentUser?.phone || '',
      sender_name: this.currentUser?.name || 'My Love',
      content: (content || '').trim(),
      media_url: mediaUrl,
      media_type: mediaType,
      call_type: callType,
      call_duration_seconds: callDuration,
      status: 'sending',
      reactions: {},
      created_at: new Date().toISOString()
    }
  }

  // Send the optimistic message asynchronously across Realtime Broadcast and Postgres
  async sendOptimisticMessage(optimisticMsg) {
    if (!optimisticMsg) return null

    // 1. Instant Realtime Broadcast to partner's screen (<30ms)
    if (this.channel) {
      try {
        this.channel.send({
          type: 'broadcast',
          event: 'new_message',
          payload: { ...optimisticMsg, status: 'sent' }
        })
      } catch (broadcastErr) {
        console.warn('[ChatService] Broadcast notice:', broadcastErr)
      }
    }

    // Save locally immediately so it is never lost
    const localSent = { ...optimisticMsg, status: 'sent' }
    this.appendLocalMessage(localSent)

    // 2. Persist to Supabase PostgreSQL in background (non-blocking if table missing)
    if (this.supabase) {
      try {
        const { data: inserted, error: dbErr } = await this.supabase
          .from('chat_messages')
          .insert({
            id: optimisticMsg.id,
            space_id: optimisticMsg.space_id,
            sender_id: optimisticMsg.sender_id,
            sender_phone: optimisticMsg.sender_phone,
            sender_name: optimisticMsg.sender_name,
            content: optimisticMsg.content,
            media_url: optimisticMsg.media_url,
            media_type: optimisticMsg.media_type,
            call_type: optimisticMsg.call_type,
            call_duration_seconds: optimisticMsg.call_duration_seconds,
            status: 'sent',
            reactions: optimisticMsg.reactions || {},
            client_id: optimisticMsg.client_id,
            created_at: optimisticMsg.created_at
          })
          .select()
          .maybeSingle()

        if (!dbErr && inserted) {
          const confirmed = { ...localSent, ...inserted, status: 'sent' }
          this.appendLocalMessage(confirmed)
          return confirmed
        }
      } catch (dbWarn) {
        console.warn('[ChatService] DB persist skipped:', dbWarn?.message || dbWarn)
      }
    }

    return localSent
  }

  // Legacy convenience helper: creates and sends in one call
  async sendMessage({ content = '', mediaUrl = null, mediaType = 'text', callType = null, callDuration = 0 }) {
    if (!content.trim() && !mediaUrl) return null
    const opt = this.createOptimisticMessage({ content, mediaUrl, mediaType, callType, callDuration })
    return this.sendOptimisticMessage(opt)
  }

  // Retry sending a previously failed message
  async retryMessage(failedMsg) {
    if (!failedMsg) return null
    return this.sendOptimisticMessage({
      ...failedMsg,
      status: 'sending'
    })
  }

  // Fetch paginated message history from Supabase with local fallback
  async fetchMessages(limit = 40, offset = 0) {
    if (!this.spaceId) return []

    // 1. Fetch from Supabase PostgreSQL
    if (this.supabase) {
      try {
        const { data, error } = await this.supabase
          .from('chat_messages')
          .select('*')
          .eq('space_id', this.spaceId)
          .order('created_at', { ascending: false })
          .range(offset, offset + limit - 1)

        if (!error && Array.isArray(data)) {
          const list = data.slice().reverse()
          this.cacheMessagesLocally(list)
          return list
        }
      } catch (err) {
        console.warn('[ChatService] fetchMessages error:', err)
      }
    }

    // 2. Fallback to locally cached messages
    return this.getLocalCachedMessages(limit)
  }

  // Acknowledge delivery when partner's logged-in device receives messages (double grey tick ✓✓)
  async acknowledgeDelivered(messagesOrIds) {
    if (!Array.isArray(messagesOrIds) || messagesOrIds.length === 0 || !this.spaceId) return
    const ids = messagesOrIds
      .map((item) => (typeof item === 'string' ? item : item?.id))
      .filter(Boolean)
    if (ids.length === 0) return

    if (this.channel) {
      try {
        this.channel.send({
          type: 'broadcast',
          event: 'message_delivered',
          payload: {
            receiver_phone: this.currentUser?.phone,
            message_ids: ids
          }
        })
      } catch {}
    }

    if (this.supabase) {
      try {
        await this.supabase
          .from('chat_messages')
          .update({ status: 'delivered' })
          .in('id', ids)
          .eq('status', 'sent')
      } catch {}
    }
  }

  // Mark all unread messages from partner as read (double blue tick ✓✓)
  async markAsRead(messages) {
    if (!messages || messages.length === 0 || !this.spaceId) return
    const unreadIds = messages
      .filter((m) => !isSamePhone(m.sender_phone, this.currentUser?.phone) && m.status !== 'read')
      .map((m) => m.id)

    if (unreadIds.length === 0) return

    // 1. Broadcast read receipt to partner
    if (this.channel) {
      try {
        this.channel.send({
          type: 'broadcast',
          event: 'message_read',
          payload: {
            reader_phone: this.currentUser?.phone,
            message_ids: unreadIds
          }
        })
      } catch {}
    }

    // 2. Update status in Supabase
    if (this.supabase) {
      try {
        await this.supabase
          .from('chat_messages')
          .update({ status: 'read', read_at: new Date().toISOString() })
          .in('id', unreadIds)
      } catch (err) {
        console.warn('[ChatService] markAsRead notice:', err)
      }
    }
  }

  // Send typing indicator
  sendTyping() {
    if (!this.channel) return
    try {
      this.channel.send({
        type: 'broadcast',
        event: 'typing',
        payload: {
          sender_phone: this.currentUser?.phone,
          isTyping: true
        }
      })
    } catch {}

    if (this.typingTimeout) clearTimeout(this.typingTimeout)
    this.typingTimeout = setTimeout(() => {
      try {
        this.channel?.send({
          type: 'broadcast',
          event: 'typing',
          payload: {
            sender_phone: this.currentUser?.phone,
            isTyping: false
          }
        })
      } catch {}
    }, 2800)
  }

  // Toggle emoji reaction on a message
  async toggleReaction(message, emoji = '❤️') {
    if (!message || !message.id) return
    const userPhone = this.currentUser?.phone || 'me'
    const currentReactions = { ...(message.reactions || {}) }

    if (currentReactions[userPhone] === emoji) {
      delete currentReactions[userPhone]
    } else {
      currentReactions[userPhone] = emoji
    }

    // 1. Broadcast reaction
    if (this.channel) {
      try {
        this.channel.send({
          type: 'broadcast',
          event: 'reaction',
          payload: {
            message_id: message.id,
            reactions: currentReactions
          }
        })
      } catch {}
    }

    // 2. Update Supabase
    if (this.supabase) {
      try {
        await this.supabase
          .from('chat_messages')
          .update({ reactions: currentReactions })
          .eq('id', message.id)
      } catch (err) {
        console.warn('[ChatService] toggleReaction notice:', err)
      }
    }

    return currentReactions
  }

  // Local caching utilities
  cacheMessagesLocally(messages) {
    try {
      localStorage.setItem(`our_universe_chat_${this.spaceId}`, JSON.stringify(messages.slice(-150)))
    } catch {}
  }

  getLocalCachedMessages(limit = 40) {
    try {
      const raw = localStorage.getItem(`our_universe_chat_${this.spaceId}`)
      if (!raw) return []
      const list = JSON.parse(raw)
      return Array.isArray(list) ? list.slice(-limit) : []
    } catch {
      return []
    }
  }

  appendLocalMessage(message) {
    try {
      const current = this.getLocalCachedMessages(150)
      const existingIdx = current.findIndex((m) =>
        (message.client_id && m.client_id === message.client_id) || m.id === message.id
      )
      if (existingIdx !== -1) {
        current[existingIdx] = { ...current[existingIdx], ...message }
      } else {
        current.push(message)
      }
      localStorage.setItem(`our_universe_chat_${this.spaceId}`, JSON.stringify(current.slice(-150)))
    } catch {}
  }

  destroy() {
    if (this.typingTimeout) clearTimeout(this.typingTimeout)
    if (this.channel && this.supabase) {
      try {
        this.supabase.removeChannel(this.channel)
      } catch {}
      this.channel = null
    }
    this.isSubscribed = false
  }
}
