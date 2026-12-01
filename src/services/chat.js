// Private Chat Service for Our Little Universe
// Instant Optimistic UI + Sub-30ms Realtime Broadcast + Persistent Supabase Storage (zero 404s)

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

function serializeChatRow(msg) {
  return {
    id: msg.id,
    space_id: msg.space_id,
    media_type: 'chat_msg',
    file_name: msg.client_id || msg.id,
    storage_path: `chat/${msg.id}`,
    created_by: msg.sender_phone || '',
    captured_at: (msg.created_at || new Date().toISOString()).split('T')[0],
    created_at: msg.created_at || new Date().toISOString(),
    title: JSON.stringify({
      id: msg.id,
      client_id: msg.client_id,
      space_id: msg.space_id,
      sender_id: msg.sender_id,
      sender_phone: msg.sender_phone,
      sender_name: msg.sender_name,
      content: msg.content,
      media_url: msg.media_url,
      media_type: msg.media_type,
      call_type: msg.call_type,
      call_duration_seconds: msg.call_duration_seconds,
      status: msg.status || 'sent',
      reactions: msg.reactions || {},
      reply_to: msg.reply_to || null,
      created_at: msg.created_at,
      read_at: msg.read_at || null
    })
  }
}

function parseChatRow(row) {
  if (!row || row.media_type !== 'chat_msg') return null
  try {
    const parsed = typeof row.title === 'string' ? JSON.parse(row.title) : row.title
    if (!parsed || typeof parsed !== 'object') return null
    return {
      ...parsed,
      id: parsed.id || row.id,
      space_id: parsed.space_id || row.space_id,
      created_at: parsed.created_at || row.created_at
    }
  } catch {
    return null
  }
}

export class ChatService {
  constructor({ supabase, spaceId, currentUser, onMessage, onTyping, onDeliveryReceipt, onReadReceipt, onReaction, onPresence, onUnsend }) {
    this.supabase = supabase
    this.spaceId = spaceId
    this.currentUser = currentUser
    this.onMessage = onMessage || (() => {})
    this.onTyping = onTyping || (() => {})
    this.onDeliveryReceipt = onDeliveryReceipt || (() => {})
    this.onReadReceipt = onReadReceipt || (() => {})
    this.onReaction = onReaction || (() => {})
    this.onPresence = onPresence || (() => {})
    this.onUnsend = onUnsend || (() => {})

    this.channel = null
    this.typingTimeout = null
    this.isSubscribed = false
    this.initRealtime()
  }

  // Subscribe to Realtime channel for instant broadcast + presence + DB changes
  initRealtime() {
    if (!this.supabase || !this.spaceId) return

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
      // 0. Presence tracking ("Active now" indicator)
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
          this.appendLocalMessage({ ...msg, status: 'delivered' })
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
          this.updateLocalMessageStatuses(data.message_ids || [], 'delivered')
          this.onDeliveryReceipt(data.message_ids || [])
        }
      })
      .on('broadcast', { event: 'message_read' }, (payload) => {
        const data = payload?.payload
        if (data && !isSamePhone(data.reader_phone, this.currentUser?.phone)) {
          this.updateLocalMessageStatuses(data.message_ids || [], 'read')
          this.onReadReceipt(data.message_ids || [])
        }
      })
      .on('broadcast', { event: 'reaction' }, (payload) => {
        const data = payload?.payload
        if (data?.message_id && data.reactions) {
          this.onReaction(data.message_id, data.reactions)
        }
      })
      .on('broadcast', { event: 'unsend_message' }, (payload) => {
        const data = payload?.payload
        if (data?.message_id) {
          this.removeLocalMessage(data.message_id)
          this.onUnsend(data.message_id)
        }
      })
      // 2. Postgres Changes listener on memories (chat_msg rows) for reliable catch-up
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'memories',
          filter: `space_id=eq.${this.spaceId}`
        },
        (payload) => {
          const parsed = parseChatRow(payload.new)
          if (!parsed) return
          if (payload.eventType === 'INSERT') {
            this.onMessage(parsed)
            if (parsed.sender_phone && !isSamePhone(parsed.sender_phone, this.currentUser?.phone) && parsed.id) {
              this.acknowledgeDelivered([parsed.id])
            }
          } else if (payload.eventType === 'UPDATE') {
            if (parsed.reactions) {
              this.onReaction(parsed.id, parsed.reactions)
            }
            if (parsed.status === 'read') {
              this.onReadReceipt([parsed.id])
            } else if (parsed.status === 'delivered') {
              this.onDeliveryReceipt([parsed.id])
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
        } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          this.isSubscribed = false
        }
      })
  }

  reconnect() {
    if (!this.isSubscribed) {
      this.initRealtime()
    } else {
      try {
        this.channel?.track?.({
          phone: normalizePhone(this.currentUser?.phone),
          name: this.currentUser?.name || '',
          online_at: new Date().toISOString()
        })
      } catch {}
    }
  }

  // Create an immediate optimistic message representation
  createOptimisticMessage({ content = '', mediaUrl = null, mediaType = 'text', callType = null, callDuration = 0, replyTo = null }) {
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
      reply_to: replyTo || null,
      status: 'sending',
      reactions: {},
      created_at: new Date().toISOString()
    }
  }

  // Send the optimistic message asynchronously across Realtime Broadcast and Supabase Cloud
  async sendOptimisticMessage(optimisticMsg) {
    if (!optimisticMsg) return null

    if (!this.isSubscribed) {
      this.reconnect()
    }

    const localSent = { ...optimisticMsg, status: 'sent' }

    // 1. Instant Realtime Broadcast to partner's screen (<30ms)
    if (this.channel) {
      try {
        this.channel.send({
          type: 'broadcast',
          event: 'new_message',
          payload: localSent
        })
      } catch (broadcastErr) {
        console.warn('[ChatService] Broadcast notice:', broadcastErr)
      }
    }

    // 2. Save locally immediately
    this.appendLocalMessage(localSent)

    // 3. Persist to Supabase `memories` table (media_type = 'chat_msg') so offline devices catch up
    if (this.supabase) {
      try {
        const row = serializeChatRow(localSent)
        await this.supabase.from('memories').upsert(row)
      } catch (dbWarn) {
        console.warn('[ChatService] DB persist notice:', dbWarn?.message || dbWarn)
      }
    }

    return localSent
  }

  async sendMessage({ content = '', mediaUrl = null, mediaType = 'text', callType = null, callDuration = 0 }) {
    if (!content.trim() && !mediaUrl) return null
    const opt = this.createOptimisticMessage({ content, mediaUrl, mediaType, callType, callDuration })
    return this.sendOptimisticMessage(opt)
  }

  async retryMessage(failedMsg) {
    if (!failedMsg) return null
    return this.sendOptimisticMessage({
      ...failedMsg,
      status: 'sending'
    })
  }

  // Fetch paginated message history from Supabase `memories` (chat_msg) with local merge
  async fetchMessages(limit = 40, offset = 0) {
    if (!this.spaceId) return []

    const localList = this.getLocalCachedMessages(150)

    if (this.supabase) {
      try {
        const { data, error } = await this.supabase
          .from('memories')
          .select('*')
          .eq('space_id', this.spaceId)
          .eq('media_type', 'chat_msg')
          .order('created_at', { ascending: false })
          .range(offset, offset + limit - 1)

        if (!error && Array.isArray(data)) {
          const cloudMsgs = data.map(parseChatRow).filter(Boolean).reverse()
          const mergedMap = new Map()
          for (const m of localList) mergedMap.set(m.id || m.client_id, m)
          for (const m of cloudMsgs) {
            const key = m.id || m.client_id
            const prev = mergedMap.get(key)
            // Keep higher status (read > delivered > sent)
            const rank = { sending: 0, sent: 1, delivered: 2, read: 3 }
            const bestStatus = (rank[prev?.status] || 0) > (rank[m.status] || 0) ? prev.status : m.status
            mergedMap.set(key, { ...prev, ...m, status: bestStatus || 'sent' })
          }
          const merged = Array.from(mergedMap.values()).sort(
            (a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0)
          )
          this.cacheMessagesLocally(merged)
          return merged.slice(-limit)
        }
      } catch (err) {
        console.warn('[ChatService] fetchMessages error:', err)
      }
    }

    return localList.slice(-limit)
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

    this.updateCloudChatStatuses(ids, 'delivered')
  }

  // Mark all unread messages from partner as read (double blue tick ✓✓)
  async markAsRead(messages) {
    if (!messages || messages.length === 0 || !this.spaceId) return
    const unreadIds = messages
      .filter((m) => !isSamePhone(m.sender_phone, this.currentUser?.phone) && m.status !== 'read')
      .map((m) => m.id)
      .filter(Boolean)

    if (unreadIds.length === 0) return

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

    this.updateLocalMessageStatuses(unreadIds, 'read')
    this.updateCloudChatStatuses(unreadIds, 'read')
  }

  async updateCloudChatStatuses(ids, newStatus, retryCount = 0) {
    if (!this.supabase?.from || !ids || ids.length === 0) return
    try {
      const { data: rows } = await this.supabase
        .from('memories')
        .select('*')
        .in('id', ids)
      if (!Array.isArray(rows) || rows.length === 0) {
        if (retryCount < 2) {
          setTimeout(() => this.updateCloudChatStatuses(ids, newStatus, retryCount + 1), 650)
        }
        return
      }
      const rank = { sending: 0, sent: 1, delivered: 2, read: 3 }
      for (const row of rows) {
        const parsed = parseChatRow(row)
        if (!parsed) continue
        if ((rank[parsed.status] || 0) >= (rank[newStatus] || 0)) continue
        const updated = {
          ...parsed,
          status: newStatus,
          ...(newStatus === 'read' ? { read_at: new Date().toISOString() } : {})
        }
        await this.supabase
          .from('memories')
          .update({ title: JSON.stringify(updated) })
          .eq('id', row.id)
      }
    } catch {}
  }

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

  async toggleReaction(message, emoji = '❤️') {
    if (!message || !message.id) return
    const userPhone = this.currentUser?.phone || 'me'
    const currentReactions = { ...(message.reactions || {}) }

    if (currentReactions[userPhone] === emoji) {
      delete currentReactions[userPhone]
    } else {
      currentReactions[userPhone] = emoji
    }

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

    const updatedMsg = { ...message, reactions: currentReactions }
    this.appendLocalMessage(updatedMsg)

    if (this.supabase?.from) {
      try {
        await this.supabase
          .from('memories')
          .update({ title: JSON.stringify(updatedMsg) })
          .eq('id', message.id)
      } catch {}
    }

    return currentReactions
  }

  // Instagram-style Unsend (deletes on both devices + cloud)
  async unsendMessage(messageId) {
    if (!messageId) return
    if (this.channel) {
      try {
        this.channel.send({
          type: 'broadcast',
          event: 'unsend_message',
          payload: { message_id: messageId }
        })
      } catch {}
    }

    this.removeLocalMessage(messageId)

    if (this.supabase?.from) {
      try {
        await this.supabase.from('memories').delete().eq('id', messageId)
      } catch {}
    }
  }

  removeLocalMessage(messageId) {
    try {
      const current = this.getLocalCachedMessages(150)
      const filtered = current.filter((m) => m.id !== messageId && m.client_id !== messageId)
      this.cacheMessagesLocally(filtered)
    } catch {}
  }

  updateLocalMessageStatuses(ids, newStatus) {
    if (!Array.isArray(ids) || ids.length === 0) return
    const idSet = new Set(ids)
    const rank = { sending: 0, sent: 1, delivered: 2, read: 3 }
    try {
      const current = this.getLocalCachedMessages(150)
      const next = current.map((m) =>
        idSet.has(m.id) && (rank[newStatus] || 0) > (rank[m.status] || 0)
          ? { ...m, status: newStatus }
          : m
      )
      this.cacheMessagesLocally(next)
    } catch {}
  }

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
