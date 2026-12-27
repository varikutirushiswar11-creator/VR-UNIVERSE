// WebRTC One-to-One Calling Engine for Our Little Universe
// Handles Voice & Video Calls, STUN/TURN Signaling via Supabase Realtime, and Media Stream Controls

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

const DEFAULT_STUN_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:global.stun.twilio.com:3478' }
]

export function getIceServers() {
  const env = (typeof import.meta !== 'undefined' && import.meta.env)
    ? import.meta.env
    : (typeof process !== 'undefined' ? process.env : {})

  const customTurn = env?.VITE_TURN_URL
  const customUser = env?.VITE_TURN_USERNAME
  const customPass = env?.VITE_TURN_CREDENTIAL || env?.VITE_TURN_PASSWORD

  const servers = [...DEFAULT_STUN_SERVERS]

  if (customTurn) {
    // Support comma-separated TURN URLs (e.g. UDP and TCP)
    const turnUrls = customTurn.split(',').map((u) => u.trim()).filter(Boolean)
    turnUrls.forEach((url) => {
      servers.push({
        urls: url,
        username: customUser || undefined,
        credential: customPass || undefined
      })
    })
  }

  return servers
}

// Romantic Sound Generator using Web Audio API (Zero external MP3 dependencies)
class CallSoundEffects {
  constructor() {
    this.ctx = null
    this.ringInterval = null
  }

  init() {
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext
      if (AudioCtx) this.ctx = new AudioCtx()
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {})
    }
  }

  // Incoming romantic melodic chime ringtone (Loops every 2.8s)
  startIncomingRingtone() {
    this.init()
    if (!this.ctx) return
    this.stop()

    const playMelody = () => {
      if (!this.ctx) return
      const notes = [523.25, 659.25, 783.99, 1046.50] // C5, E5, G5, C6 (Sweet love bells)
      notes.forEach((freq, idx) => {
        try {
          const osc = this.ctx.createOscillator()
          const gain = this.ctx.createGain()
          osc.type = 'sine'
          osc.frequency.setValueAtTime(freq, this.ctx.currentTime + idx * 0.18)

          gain.gain.setValueAtTime(0, this.ctx.currentTime + idx * 0.18)
          gain.gain.linearRampToValueAtTime(0.15, this.ctx.currentTime + idx * 0.18 + 0.05)
          gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + idx * 0.18 + 0.8)

          osc.connect(gain)
          gain.connect(this.ctx.destination)

          osc.start(this.ctx.currentTime + idx * 0.18)
          osc.stop(this.ctx.currentTime + idx * 0.18 + 0.85)
        } catch {}
      })
    }

    playMelody()
    this.ringInterval = setInterval(playMelody, 2800)
  }

  // Outgoing gentle dial tone
  startOutgoingRingtone() {
    this.init()
    if (!this.ctx) return
    this.stop()

    const playTone = () => {
      if (!this.ctx) return
      try {
        const osc = this.ctx.createOscillator()
        const gain = this.ctx.createGain()
        osc.type = 'sine'
        osc.frequency.setValueAtTime(440, this.ctx.currentTime)

        gain.gain.setValueAtTime(0, this.ctx.currentTime)
        gain.gain.linearRampToValueAtTime(0.08, this.ctx.currentTime + 0.05)
        gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 1.2)

        osc.connect(gain)
        gain.connect(this.ctx.destination)

        osc.start(this.ctx.currentTime)
        osc.stop(this.ctx.currentTime + 1.25)
      } catch {}
    }

    playTone()
    this.ringInterval = setInterval(playTone, 3200)
  }

  // Call End / Hangup gentle tone
  playEndCallTone() {
    this.init()
    if (!this.ctx) return
    this.stop()

    try {
      const osc = this.ctx.createOscillator()
      const gain = this.ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(440, this.ctx.currentTime)
      osc.frequency.exponentialRampToValueAtTime(220, this.ctx.currentTime + 0.35)

      gain.gain.setValueAtTime(0.12, this.ctx.currentTime)
      gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.35)

      osc.connect(gain)
      gain.connect(this.ctx.destination)

      osc.start(this.ctx.currentTime)
      osc.stop(this.ctx.currentTime + 0.4)
    } catch {}
  }

  stop() {
    if (this.ringInterval) {
      clearInterval(this.ringInterval)
      this.ringInterval = null
    }
  }
}

export const soundEffects = new CallSoundEffects()

// WebRTC Call Manager
export class CallManager {
  constructor({ supabase, spaceId, currentUser, onStateChange, onRemoteStream, onCallLog }) {
    this.supabase = supabase
    this.spaceId = spaceId
    this.currentUser = currentUser
    this.onStateChange = onStateChange || (() => {})
    this.onRemoteStream = onRemoteStream || (() => {})
    this.onCallLog = onCallLog || (() => {})

    this.peerConnection = null
    this.localStream = null
    this.remoteStream = null
    this.channel = null

    // Call State Machine: idle, calling, ringing, incoming, connecting, connected, reconnecting, ended, failed
    this.callState = 'idle'
    this.callType = 'voice' // voice, video
    this.partner = null
    this.facingMode = 'user'
    this.isMuted = false
    this.isCameraOff = false
    this.callStartTime = null
    this.durationTimer = null
    this.callTimeoutTimer = null
    this.wakeLock = null
    this.pendingOffer = null
    this.pendingIceCandidates = []
    this.callLoggedForSession = false
    this.isOutgoingCall = false
    this.callerName = ''
    this.callInitiatedAt = null

    this.initSignalChannel()
  }

  // Subscribe to Supabase Realtime Broadcast channel for low-latency call signaling
  initSignalChannel() {
    if (!this.supabase || !this.spaceId) return

    if (this.channel) {
      try {
        this.supabase.removeChannel(this.channel)
      } catch {}
      this.channel = null
    }

    this.channel = this.supabase.channel(`space_call_${this.spaceId}`, {
      config: { broadcast: { self: false } }
    })

    this.channel
      .on('broadcast', { event: 'call_signal' }, (payload) => {
        if (payload?.payload) {
          this.handleSignal(payload.payload)
        }
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          console.log(`[CallManager] Subscribed to call signaling room: space_call_${this.spaceId}`)
        }
      })
  }

  sendSignal(signal) {
    if (!this.channel) return
    try {
      this.channel.send({
        type: 'broadcast',
        event: 'call_signal',
        payload: {
          ...signal,
          spaceId: this.spaceId,
          senderPhone: this.currentUser?.phone || '',
          senderName: this.currentUser?.name || 'My Love',
          timestamp: Date.now()
        }
      })
    } catch (err) {
      console.warn('[CallManager] sendSignal notice:', err)
    }
  }

  // Handle incoming signaling messages
  async handleSignal(signal) {
    if (!signal) return
    // Prevent self-loop if message sent from same phone
    if (isSamePhone(signal.senderPhone, this.currentUser?.phone)) return

    // Ignore signals older than 60 seconds (stale reconnects)
    if (signal.timestamp && Date.now() - signal.timestamp > 60000) return

    switch (signal.type) {
      case 'offer':
        await this.handleIncomingOffer(signal)
        break

      case 'ringing':
        if (this.callState === 'calling') {
          this.setCallState('ringing')
        }
        break

      case 'answer':
        await this.handleIncomingAnswer(signal)
        break

      case 'candidate':
        await this.handleIncomingCandidate(signal)
        break

      case 'reject':
        this.handleCallRejected(signal.reason || 'declined')
        break

      case 'end':
        this.endCall(false, 'Partner ended the call')
        break

      default:
        break
    }
  }

  // Initiate an outgoing call
  async startCall(callType = 'voice', partner = null) {
    // Prevent duplicate calls if already in progress
    if (this.callState !== 'idle') {
      console.warn('[CallManager] Call already in progress, ignoring startCall')
      return
    }

    try {
      this.callType = callType
      this.partner = partner || { name: 'My Love', phone: 'partner' }
      this.isOutgoingCall = true
      this.callerName = this.currentUser?.name || this.currentUser?.phone || 'You'
      this.callInitiatedAt = Date.now()
      this.callLoggedForSession = false
      this.pendingIceCandidates = []
      this.setCallState('calling')
      soundEffects.startOutgoingRingtone()

      // Request Screen Wake Lock if available
      try {
        if ('wakeLock' in navigator) {
          this.wakeLock = await navigator.wakeLock.request('screen')
        }
      } catch {}

      // 1. Acquire microphone / camera
      await this.getMediaStream(callType)

      // 2. Create RTCPeerConnection with STUN/TURN
      this.createPeerConnection()

      // 3. Add local tracks to peer connection
      if (this.localStream) {
        this.localStream.getTracks().forEach((track) => {
          this.peerConnection.addTrack(track, this.localStream)
        })
      }

      // 4. Create HD-tuned offer
      const rawOffer = await this.peerConnection.createOffer({
        offerToReceiveAudio: true,
        offerToReceiveVideo: callType === 'video'
      })
      const offer = this.enhanceSdpQuality(rawOffer)
      await this.peerConnection.setLocalDescription(offer)

      // 5. Send offer signal to partner
      this.sendSignal({
        type: 'offer',
        callType,
        sdp: offer,
        caller: {
          phone: this.currentUser?.phone,
          name: this.currentUser?.name || 'My Love'
        }
      })

      // 6. 45-second timeout if no answer
      if (this.callTimeoutTimer) clearTimeout(this.callTimeoutTimer)
      this.callTimeoutTimer = setTimeout(() => {
        if (this.callState === 'calling' || this.callState === 'ringing') {
          this.endCall(true, 'No answer')
        }
      }, 45000)
    } catch (err) {
      console.error('[CallManager] startCall error:', err)
      soundEffects.stop()
      const reason = err.name === 'NotAllowedError'
        ? 'Microphone / Camera permission denied'
        : (err.name === 'NotFoundError' ? 'No microphone or camera found' : 'Could not start call: ' + err.message)
      this.endCall(false, reason)
    }
  }

  // Handle incoming call offer from partner
  async handleIncomingOffer(signal) {
    // If already in a call, notify caller as busy
    if (this.callState !== 'idle') {
      this.sendSignal({ type: 'reject', reason: 'busy' })
      return
    }

    this.callType = signal.callType || 'voice'
    this.partner = signal.caller || { name: 'My Love', phone: signal.senderPhone }
    this.isOutgoingCall = false
    this.callerName = signal.caller?.name || signal.caller?.phone || this.partner?.name || 'Partner'
    this.callInitiatedAt = Date.now()
    this.callLoggedForSession = false
    this.pendingOffer = signal.sdp
    this.pendingIceCandidates = []

    this.setCallState('incoming')
    soundEffects.startIncomingRingtone()

    // Notify caller that partner phone is ringing
    this.sendSignal({ type: 'ringing' })

    // Auto-timeout incoming call after 45s
    if (this.callTimeoutTimer) clearTimeout(this.callTimeoutTimer)
    this.callTimeoutTimer = setTimeout(() => {
      if (this.callState === 'incoming') {
        soundEffects.stop()
        this.endCall(false, 'Missed call')
        this.logCallRecord('missed', 0)
      }
    }, 45000)
  }

  // Accept incoming call
  async acceptCall() {
    try {
      soundEffects.stop()
      if (this.callTimeoutTimer) clearTimeout(this.callTimeoutTimer)

      this.setCallState('connecting')

      // Screen Wake Lock
      try {
        if ('wakeLock' in navigator) {
          this.wakeLock = await navigator.wakeLock.request('screen')
        }
      } catch {}

      // 1. Get user media
      await this.getMediaStream(this.callType)

      // 2. Create RTCPeerConnection
      this.createPeerConnection()

      // 3. Add local tracks
      if (this.localStream) {
        this.localStream.getTracks().forEach((track) => {
          this.peerConnection.addTrack(track, this.localStream)
        })
      }

      // 4. Set remote offer & drain queued ICE candidates
      if (this.pendingOffer) {
        await this.peerConnection.setRemoteDescription(new RTCSessionDescription(this.pendingOffer))
        await this.drainPendingIceCandidates()
      }

      // 5. Create HD-tuned answer
      const rawAnswer = await this.peerConnection.createAnswer()
      const answer = this.enhanceSdpQuality(rawAnswer)
      await this.peerConnection.setLocalDescription(answer)

      // 6. Send answer back to caller
      this.sendSignal({
        type: 'answer',
        sdp: answer
      })
    } catch (err) {
      console.error('[CallManager] acceptCall error:', err)
      const reason = err.name === 'NotAllowedError'
        ? 'Microphone / Camera permission denied'
        : 'Failed to connect: ' + err.message
      this.endCall(true, reason)
    }
  }

  // Reject incoming call (caller logs the missed call once upon receiving 'reject')
  rejectCall() {
    soundEffects.stop()
    if (this.callTimeoutTimer) clearTimeout(this.callTimeoutTimer)
    this.sendSignal({ type: 'reject', reason: 'declined' })
    this.cleanup()
    this.setCallState('idle')
  }

  // Handle answer from callee
  async handleIncomingAnswer(signal) {
    if (!this.peerConnection || !signal.sdp) return
    try {
      soundEffects.stop()
      if (this.callTimeoutTimer) clearTimeout(this.callTimeoutTimer)

      this.setCallState('connecting')
      await this.peerConnection.setRemoteDescription(new RTCSessionDescription(signal.sdp))
      await this.drainPendingIceCandidates()
    } catch (err) {
      console.error('[CallManager] setRemoteDescription answer error:', err)
    }
  }

  // Handle incoming ICE candidate (Queues if remoteDescription not ready)
  async handleIncomingCandidate(signal) {
    if (!signal?.candidate) return

    // If peer connection or remote description isn't ready yet, queue candidate
    if (!this.peerConnection || !this.peerConnection.remoteDescription) {
      this.pendingIceCandidates.push(signal.candidate)
      return
    }

    try {
      await this.peerConnection.addIceCandidate(new RTCIceCandidate(signal.candidate))
    } catch (err) {
      console.warn('[CallManager] addIceCandidate error:', err)
    }
  }

  // Drain all pending ICE candidates after remote description is set
  async drainPendingIceCandidates() {
    if (!this.peerConnection || !this.peerConnection.remoteDescription) return
    while (this.pendingIceCandidates.length > 0) {
      const candidate = this.pendingIceCandidates.shift()
      try {
        await this.peerConnection.addIceCandidate(new RTCIceCandidate(candidate))
      } catch (err) {
        console.warn('[CallManager] Queued candidate error:', err)
      }
    }
  }

  handleCallRejected(reason) {
    soundEffects.stop()
    if (this.callTimeoutTimer) clearTimeout(this.callTimeoutTimer)
    const msg = reason === 'busy'
      ? 'Partner is in another call'
      : (reason === 'permission_denied' ? 'Partner permission denied' : 'Call declined')
    this.endCall(false, msg)
  }

  // Initialize RTCPeerConnection with STUN/TURN servers
  createPeerConnection() {
    if (this.peerConnection) {
      try {
        this.peerConnection.close()
      } catch {}
      this.peerConnection = null
    }

    const config = {
      iceServers: getIceServers(),
      iceCandidatePoolSize: 10
    }

    this.peerConnection = new RTCPeerConnection(config)

    // Handle local ICE candidates
    this.peerConnection.onicecandidate = (event) => {
      if (event.candidate) {
        this.sendSignal({
          type: 'candidate',
          candidate: event.candidate
        })
      }
    }

    // Handle remote media track arrival
    this.peerConnection.ontrack = (event) => {
      if (event.streams && event.streams[0]) {
        this.remoteStream = event.streams[0]
      } else {
        if (!this.remoteStream) {
          this.remoteStream = new MediaStream()
        }
        this.remoteStream.addTrack(event.track)
      }
      this.onRemoteStream(this.remoteStream)
      this.notifyState()
    }

    // Connection state changes
    this.peerConnection.onconnectionstatechange = () => {
      const state = this.peerConnection?.connectionState
      console.log('[CallManager] Connection state:', state)

      if (state === 'connected') {
        soundEffects.stop()
        this.setCallState('connected')
        this.startCallDurationTimer()
        this.tuneMediaQuality()
      } else if (state === 'disconnected') {
        this.setCallState('reconnecting')
        try { this.peerConnection?.restartIce?.() } catch {}
      } else if (state === 'failed') {
        this.endCall(false, 'Call connection lost')
      }
    }

    // ICE connection state changes
    this.peerConnection.oniceconnectionstatechange = () => {
      const iceState = this.peerConnection?.iceConnectionState
      console.log('[CallManager] ICE state:', iceState)

      if (iceState === 'connected' || iceState === 'completed') {
        soundEffects.stop()
        if (this.callState !== 'connected') {
          this.setCallState('connected')
          this.startCallDurationTimer()
          this.tuneMediaQuality()
        }
      } else if (iceState === 'disconnected') {
        this.setCallState('reconnecting')
        try { this.peerConnection?.restartIce?.() } catch {}
      } else if (iceState === 'failed') {
        this.endCall(false, 'Call connection failed')
      }
    }
  }

  // Enhance Opus voice clarity & packet-loss resilience in SDP
  enhanceSdpQuality(desc) {
    if (!desc?.sdp) return desc
    try {
      let sdp = desc.sdp
      const opusMatch = sdp.match(/a=rtpmap:(\d+) opus\/48000\/2/i)
      if (opusMatch) {
        const pt = opusMatch[1]
        const fmtpRegex = new RegExp(`a=fmtp:${pt} ([^\\r\\n]+)`, 'i')
        if (fmtpRegex.test(sdp)) {
          sdp = sdp.replace(
            fmtpRegex,
            `a=fmtp:${pt} minptime=10;useinbandfec=1;usedtx=0;maxaveragebitrate=64000;maxplaybackrate=48000`
          )
        } else {
          sdp = sdp.replace(
            new RegExp(`(a=rtpmap:${pt} opus\\/48000\\/2\\r?\\n)`, 'i'),
            `$1a=fmtp:${pt} minptime=10;useinbandfec=1;usedtx=0;maxaveragebitrate=64000;maxplaybackrate=48000\r\n`
          )
        }
      }
      return { type: desc.type, sdp }
    } catch {
      return desc
    }
  }

  // Boost Opus voice bitrate & HD 720p video framerate stability
  async tuneMediaQuality() {
    if (!this.peerConnection?.getSenders) return
    try {
      const senders = this.peerConnection.getSenders()
      for (const sender of senders) {
        if (!sender.track) continue
        const params = sender.getParameters()
        if (!params.encodings || params.encodings.length === 0) {
          params.encodings = [{}]
        }
        if (sender.track.kind === 'video') {
          params.encodings[0].maxBitrate = 2000000 // 2.0 Mbps crisp 720p30
          params.degradationPreference = 'maintain-framerate'
        } else if (sender.track.kind === 'audio') {
          params.encodings[0].maxBitrate = 64000 // 64 kbps HD Opus voice
        }
        await sender.setParameters(params).catch(() => {})
      }
    } catch {}
  }

  // Acquire media stream (HD Microphone & Camera)
  async getMediaStream(callType) {
    const isVideo = callType === 'video'
    const audioConstraints = {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true
    }

    const videoConstraints = isVideo
      ? {
          facingMode: this.facingMode,
          width: { ideal: 1280, max: 1920 },
          height: { ideal: 720, max: 1080 },
          frameRate: { ideal: 30, min: 20, max: 30 }
        }
      : false

    this.localStream = await navigator.mediaDevices.getUserMedia({
      audio: audioConstraints,
      video: videoConstraints
    })

    return this.localStream
  }

  // Toggle Microphone Mute
  toggleMute() {
    if (!this.localStream) return false
    const audioTrack = this.localStream.getAudioTracks()[0]
    if (audioTrack) {
      audioTrack.enabled = !audioTrack.enabled
      this.isMuted = !audioTrack.enabled
      this.notifyState()
      return this.isMuted
    }
    return false
  }

  // Toggle Camera On/Off
  toggleCamera() {
    if (!this.localStream || this.callType !== 'video') return false
    const videoTrack = this.localStream.getVideoTracks()[0]
    if (videoTrack) {
      videoTrack.enabled = !videoTrack.enabled
      this.isCameraOff = !videoTrack.enabled
      this.notifyState()
      return this.isCameraOff
    }
    return false
  }

  // Flip Camera (Front / Back on mobile — stop old track first so Android hardware releases camera)
  async flipCamera() {
    if (this.callType !== 'video' || !this.localStream) return
    this.facingMode = this.facingMode === 'user' ? 'environment' : 'user'

    try {
      const oldVideoTrack = this.localStream.getVideoTracks()[0]
      if (oldVideoTrack) {
        this.localStream.removeTrack(oldVideoTrack)
        oldVideoTrack.stop()
      }

      const newStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: this.facingMode },
          width: { ideal: 1280 },
          height: { ideal: 720 }
        }
      })

      const newVideoTrack = newStream.getVideoTracks()[0]

      if (this.peerConnection && newVideoTrack) {
        const sender = this.peerConnection.getSenders().find((s) => s.track && s.track.kind === 'video')
        if (sender) {
          await sender.replaceTrack(newVideoTrack)
        }
      }

      if (newVideoTrack) {
        this.localStream.addTrack(newVideoTrack)
      }
      this.notifyState()
    } catch (err) {
      console.warn('[CallManager] Flip camera failed:', err)
    }
  }

  // End Call & Clean up all resources
  endCall(notifyPartner = true, message = '') {
    soundEffects.stop()
    soundEffects.playEndCallTone()

    if (this.callTimeoutTimer) {
      clearTimeout(this.callTimeoutTimer)
      this.callTimeoutTimer = null
    }

    const duration = this.getDurationSeconds()
    // Only the caller (who started the call) logs the call event so it never duplicates on both phones
    if (!this.callLoggedForSession && this.isOutgoingCall) {
      if (this.callState === 'connected' || this.callState === 'reconnecting') {
        this.callLoggedForSession = true
        this.logCallRecord('completed', duration)
      } else if (
        this.callState === 'calling' ||
        this.callState === 'ringing' ||
        this.callState === 'connecting'
      ) {
        this.callLoggedForSession = true
        this.logCallRecord('missed', 0)
      }
    }

    if (notifyPartner) {
      this.sendSignal({ type: 'end', reason: message })
    }

    this.cleanup()
    this.setCallState('ended', message)

    setTimeout(() => {
      this.setCallState('idle')
    }, 1800)
  }

  // Full resource cleanup (Audio/Video tracks, WakeLock, PeerConnection)
  cleanup() {
    if (this.durationTimer) {
      clearInterval(this.durationTimer)
      this.durationTimer = null
    }

    if (this.localStream) {
      this.localStream.getTracks().forEach((track) => track.stop())
      this.localStream = null
    }

    if (this.remoteStream) {
      this.remoteStream.getTracks().forEach((track) => track.stop())
      this.remoteStream = null
    }

    if (this.peerConnection) {
      try {
        this.peerConnection.close()
      } catch {}
      this.peerConnection = null
    }

    if (this.wakeLock) {
      try {
        this.wakeLock.release()
      } catch {}
      this.wakeLock = null
    }

    this.pendingOffer = null
    this.pendingIceCandidates = []
    this.callStartTime = null
    this.callInitiatedAt = null
    this.callerName = ''
    this.isOutgoingCall = false
    this.callLoggedForSession = false
  }

  startCallDurationTimer() {
    this.callStartTime = Date.now()
    if (this.durationTimer) clearInterval(this.durationTimer)

    this.durationTimer = setInterval(() => {
      this.notifyState()
    }, 1000)
  }

  getDurationSeconds() {
    if (!this.callStartTime) return 0
    return Math.floor((Date.now() - this.callStartTime) / 1000)
  }

  getFormattedDuration() {
    const totalSecs = this.getDurationSeconds()
    const mins = Math.floor(totalSecs / 60)
    const secs = totalSecs % 60
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
  }

  setCallState(newState, message = '') {
    this.callState = newState
    this.callMessage = message
    this.notifyState()
  }

  notifyState() {
    this.onStateChange({
      callState: this.callState,
      callType: this.callType,
      partner: this.partner,
      localStream: this.localStream,
      remoteStream: this.remoteStream,
      isMuted: this.isMuted,
      isCameraOff: this.isCameraOff,
      facingMode: this.facingMode,
      durationText: this.getFormattedDuration(),
      durationSeconds: this.getDurationSeconds(),
      message: this.callMessage
    })
  }

  // Record completed or missed call in call_logs and chat_messages
  async logCallRecord(status, durationSeconds) {
    if (!this.spaceId) return
    const callLogId = 'call-' + Date.now()
    const callRecord = {
      id: callLogId,
      space_id: this.spaceId,
      caller_id: this.currentUser?.id || 'user',
      caller_phone: this.currentUser?.phone || '',
      caller_name: this.currentUser?.name || 'My Love',
      receiver_phone: this.partner?.phone || '',
      call_type: this.callType,
      status,
      duration_seconds: durationSeconds,
      started_at: this.callStartTime ? new Date(this.callStartTime).toISOString() : new Date().toISOString(),
      ended_at: new Date().toISOString()
    }

    // Emit call summary into Chat timeline via onCallLog (who started + start/end timing)
    const fmt12 = (ms) => {
      try {
        return new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
      } catch {
        return ''
      }
    }
    const starterRaw = String(this.callerName || this.currentUser?.name || 'Partner')
    const starter = starterRaw.split('(')[0].trim() || 'Partner'
    const callLabel = this.callType === 'video' ? 'video call' : 'voice call'
    const startMs = this.callStartTime || this.callInitiatedAt || Date.now()
    const endMs = Date.now()
    const startStr = fmt12(startMs)
    const endStr = fmt12(endMs)
    const isUnconnected = status === 'missed' || status === 'declined'

    const summaryText = isUnconnected
      ? `${starter} started ${callLabel} · Missed (${startStr})`
      : `${starter} started ${callLabel} · ${startStr} - ${endStr} (${this.getFormattedDuration()})`

    try {
      this.onCallLog({
        callType: this.callType,
        status,
        durationSeconds,
        summaryText,
        callRecord
      })
    } catch {}

    // Save to space-scoped local call history
    try {
      const logKey = `our_universe_call_logs_${this.spaceId || 'default'}`
      const raw = localStorage.getItem(logKey)
      const list = raw ? JSON.parse(raw) : []
      localStorage.setItem(logKey, JSON.stringify([callRecord, ...list].slice(0, 100)))
    } catch {}
  }

  destroy() {
    this.cleanup()
    if (this.channel && this.supabase) {
      try {
        this.supabase.removeChannel(this.channel)
      } catch {}
      this.channel = null
    }
  }
}
