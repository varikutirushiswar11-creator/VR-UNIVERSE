import React, { useEffect, useRef, useState } from 'react'
import {
  Phone, PhoneOff, Mic, MicOff, Video, VideoOff,
  SwitchCamera, ShieldCheck, Heart, Sparkles, AlertCircle, LayoutGrid,
  Volume2, Volume1, ArrowLeft
} from 'lucide-react'

const FACE_FILTERS = [
  { id: 'none', label: 'Normal', css: 'none' },
  { id: 'warm', label: 'Warm Glow', css: 'brightness(1.08) contrast(1.04) saturate(1.18) sepia(0.14)' },
  { id: 'rose', label: 'Rosy', css: 'brightness(1.1) contrast(1.03) saturate(1.22) hue-rotate(-8deg)' },
  { id: 'bw', label: 'B&W', css: 'grayscale(1) contrast(1.15) brightness(1.05)' }
]

export function CallModal({ callState, onAccept, onReject, onEndCall, onToggleMute, onToggleCamera, onFlipCamera }) {
  const localVideoRef = useRef(null)
  const remoteVideoRef = useRef(null)
  const remoteAudioRef = useRef(null)
  const [videoLayout, setVideoLayout] = useState('split') // 'split' (both faces clearly visible) | 'pip'
  const [isSpeakerOn, setIsSpeakerOn] = useState(false) // Default to Earpiece on voice calls
  const [filterIndex, setFilterIndex] = useState(0)
  const [isMinimized, setIsMinimized] = useState(false)

  const {
    callState: state,
    callType,
    partner,
    localStream,
    remoteStream,
    isMuted,
    isCameraOff,
    facingMode,
    durationText,
    message
  } = callState

  const activeFilter = FACE_FILTERS[filterIndex] || FACE_FILTERS[0]

  // Reset per-call UI state when idle or callType changes (Voice -> Earpiece default, Video -> Speaker default)
  useEffect(() => {
    if (state === 'idle') {
      setIsMinimized(false)
      setFilterIndex(0)
      setIsSpeakerOn(false)
    } else if (state === 'calling' || state === 'incoming') {
      setIsSpeakerOn(callType === 'video')
    }
  }, [state, callType])

  // Route audio between Earpiece (when supported via setSinkId) and Loudspeaker without muting incoming voice
  useEffect(() => {
    const audioEl = remoteAudioRef.current
    if (!audioEl) return
    audioEl.muted = false

    const routeAudioOutput = async () => {
      try {
        if (typeof audioEl.setSinkId === 'function' && navigator.mediaDevices?.enumerateDevices) {
          const devices = await navigator.mediaDevices.enumerateDevices()
          const outputs = devices.filter((d) => d.kind === 'audiooutput')
          if (outputs.length > 0) {
            if (isSpeakerOn) {
              const speakerDev =
                outputs.find((d) => /speaker/i.test(d.label)) ||
                outputs.find((d) => d.deviceId === 'default') ||
                outputs[0]
              if (speakerDev?.deviceId) {
                await audioEl.setSinkId(speakerDev.deviceId).catch(() => {})
                audioEl.volume = 1.0
                return
              }
            } else {
              const earpieceDev =
                outputs.find((d) => /earpiece|receiver|handset|communications/i.test(d.label)) ||
                outputs.find((d) => d.deviceId === 'communications') ||
                outputs.find((d) => d.deviceId !== 'default')
              if (earpieceDev?.deviceId) {
                await audioEl.setSinkId(earpieceDev.deviceId).catch(() => {})
                audioEl.volume = 0.85
                return
              }
            }
          }
        }
      } catch {}
      // Graceful volume fallback when OS/browser doesn't expose separate earpiece sinkId
      audioEl.volume = isSpeakerOn ? 1.0 : 0.35
    }

    routeAudioOutput()
  }, [isSpeakerOn, state, remoteStream])

  // Attach local stream to preview video (re-runs when state transitions to 'connected')
  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream
      localVideoRef.current.play().catch(() => {})
    }
  }, [localStream, isCameraOff, state, videoLayout, isMinimized])

  // Attach remote stream to audio playback (Single clean audio output to prevent echo)
  useEffect(() => {
    if (remoteAudioRef.current && remoteStream) {
      remoteAudioRef.current.srcObject = remoteStream
      remoteAudioRef.current.muted = false
      remoteAudioRef.current.play().catch((e) => console.warn('[CallModal] Audio autoplay notice:', e))
    }
  }, [remoteStream, state])

  // Attach remote stream to video element (re-runs when state transitions to 'connected')
  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream
      remoteVideoRef.current.play().catch((e) => console.warn('[CallModal] Video autoplay notice:', e))
    }
  }, [remoteStream, state, videoLayout, isMinimized])

  if (state === 'idle') return null

  const partnerName = partner?.name || 'My Love'
  const partnerPhone = partner?.phone || ''
  const isVideo = callType === 'video'

  // Background Minimized Floating Call Pill (Call keeps running in background!)
  if (isMinimized && (state === 'connected' || state === 'reconnecting' || state === 'calling' || state === 'ringing' || state === 'connecting')) {
    return (
      <>
        <audio ref={remoteAudioRef} autoPlay playsInline />
        <div className="call-mini-pill" onClick={() => setIsMinimized(false)} role="button" tabIndex={0}>
          <div className="call-mini-left">
            <span className="call-mini-dot" />
            <div>
              <strong>{partnerName}</strong>
              <small>{state === 'connected' ? `${isVideo ? 'Video' : 'Voice'} · ${durationText}` : 'Calling...'}</small>
            </div>
          </div>
          <div className="call-mini-actions" onClick={(e) => e.stopPropagation()}>
            <button type="button" className={`call-mini-btn ${isMuted ? 'muted' : ''}`} onClick={onToggleMute} title={isMuted ? 'Unmute' : 'Mute'}>
              {isMuted ? <MicOff size={15} /> : <Mic size={15} />}
            </button>
            <button type="button" className="call-mini-btn" onClick={() => setIsSpeakerOn(s => !s)} title={isSpeakerOn ? 'Speaker (tap for Earpiece)' : 'Earpiece (tap for Speaker)'}>
              {isSpeakerOn ? <Volume2 size={15} /> : <Volume1 size={15} />}
            </button>
            <button type="button" className="call-mini-btn end" onClick={onEndCall} title="End Call">
              <PhoneOff size={15} />
            </button>
          </div>
        </div>
      </>
    )
  }

  return (
    <div className="call-overlay-backdrop">
      {/* Hidden audio element ensuring audio stream always plays regardless of video state */}
      <audio ref={remoteAudioRef} autoPlay playsInline />

      {/* 1. Incoming Call Screen */}
      {state === 'incoming' && (
        <div className="call-incoming-card">
          <div className="call-pulse-avatar-wrapper">
            <div className="call-pulse-ring ring-1" />
            <div className="call-pulse-ring ring-2" />
            <div className="call-avatar">
              <Heart size={44} fill="#ff6584" color="#ff6584" />
            </div>
          </div>

          <div className="call-incoming-info">
            <span className="call-eyebrow">
              <Sparkles size={13} /> INCOMING {isVideo ? 'VIDEO' : 'VOICE'} CALL
            </span>
            <h2 className="call-partner-name">{partnerName}</h2>
            {partnerPhone && <span className="call-partner-phone">{partnerPhone}</span>}
            <p className="call-status-label">Your partner is calling our universe...</p>
          </div>

          <div className="call-incoming-actions">
            <button
              className="call-action-btn decline"
              onClick={onReject}
              title="Decline"
              type="button"
            >
              <PhoneOff size={28} />
              <span>Decline</span>
            </button>

            <button
              className="call-action-btn accept"
              onClick={onAccept}
              title="Accept"
              type="button"
            >
              <Phone size={28} />
              <span>Accept</span>
            </button>
          </div>
        </div>
      )}

      {/* 2. Outgoing Ringing / Connecting Screen */}
      {(state === 'calling' || state === 'ringing' || state === 'connecting') && (
        <div className="call-incoming-card">
          <div className="call-pulse-avatar-wrapper">
            <div className="call-pulse-ring ring-1" />
            <div className="call-avatar">
              {isVideo ? <Video size={42} color="#ff8ba8" /> : <Phone size={42} color="#ff8ba8" />}
            </div>
          </div>

          <div className="call-incoming-info">
            <span className="call-eyebrow">
              OUR LITTLE UNIVERSE {isVideo ? 'VIDEO' : 'VOICE'} CALL
            </span>
            <h2 className="call-partner-name">{partnerName}</h2>
            {partnerPhone && <span className="call-partner-phone">{partnerPhone}</span>}
            <p className="call-status-label">
              {state === 'ringing'
                ? "Ringing partner's phone..."
                : (state === 'connecting' ? 'Connecting private line...' : 'Calling partner...')}
            </p>
          </div>

          <div className="call-connecting-actions">
            <button
              className="call-action-btn decline"
              onClick={onEndCall}
              title="Cancel Call"
              type="button"
            >
              <PhoneOff size={28} />
              <span>Cancel</span>
            </button>
          </div>
        </div>
      )}

      {/* 3. Connected Active Call Screen */}
      {(state === 'connected' || state === 'reconnecting') && (
        <div className="call-active-container">
          {/* Video Streams Container */}
          {isVideo ? (
            <div className={`call-video-grid ${videoLayout === 'split' ? 'layout-split' : 'layout-pip'}`}>
              {/* Partner Video */}
              <div className="call-remote-video-wrapper">
                <video
                  ref={remoteVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className="call-remote-video"
                />
                {!remoteStream && (
                  <div className="call-video-placeholder">
                    <Heart size={48} color="#ff8ba8" />
                    <span>Waiting for partner's video...</span>
                  </div>
                )}
                <span className="call-pane-label">{partnerName}</span>
              </div>

              {/* Local Video (Split pane or Floating PiP with live face filter) */}
              <div className={videoLayout === 'split' ? 'call-local-split-wrapper' : 'call-local-pip-wrapper'}>
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
                  style={{ filter: activeFilter.css }}
                  className={`call-local-video ${facingMode === 'user' ? 'mirrored' : ''} ${isCameraOff ? 'hidden' : ''}`}
                />
                {isCameraOff && (
                  <div className="call-pip-placeholder">
                    <VideoOff size={24} color="#ff8ba8" />
                  </div>
                )}
                {videoLayout === 'split' && <span className="call-pane-label">You</span>}
              </div>
            </div>
          ) : (
            /* Voice Call Graphic Display */
            <div className="call-voice-active-graphic">
              <div className="call-pulse-avatar-wrapper">
                <div className="call-pulse-ring ring-1 active" />
                <div className="call-avatar voice-hero">
                  <Heart size={56} fill="#ff6584" color="#ff6584" />
                </div>
              </div>
              <h2 className="call-partner-name">{partnerName}</h2>
              <span className="call-voice-badge">
                <ShieldCheck size={14} color="#a8f0be" /> Encrypted Direct WebRTC Line
              </span>
            </div>
          )}

          {/* Call Header Overlay with Back (Background Call) & Layout Toggle */}
          <div className="call-header-overlay" style={{ right: '16px', left: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <button
                type="button"
                className="call-layout-toggle-btn"
                onClick={() => setIsMinimized(true)}
                title="Back to app (keep call running in background)"
                style={{ padding: '8px 11px' }}
              >
                <ArrowLeft size={16} />
                <span>Back</span>
              </button>
              <div className="call-header-partner">
                <h3>{partnerName}</h3>
                <span className="call-timer-pill">
                  {state === 'reconnecting' ? 'Reconnecting...' : durationText}
                </span>
              </div>
            </div>
            {isVideo && (
              <button
                type="button"
                className="call-layout-toggle-btn"
                onClick={() => setVideoLayout(v => v === 'split' ? 'pip' : 'split')}
                title="Switch Split View / PiP"
              >
                <LayoutGrid size={15} />
                <span>{videoLayout === 'split' ? 'Full' : 'Split'}</span>
              </button>
            )}
          </div>

          {/* Reconnecting Alert Banner */}
          {state === 'reconnecting' && (
            <div className="call-reconnecting-banner">
              <AlertCircle size={16} />
              <span>Poor network connection. Reconnecting...</span>
            </div>
          )}

          {/* Call Controls Bar */}
          <div className="call-controls-bar">
            {/* Mute Toggle */}
            <button
              className={`call-ctrl-btn ${isMuted ? 'active-mute' : ''}`}
              onClick={onToggleMute}
              title={isMuted ? 'Unmute' : 'Mute'}
              type="button"
            >
              {isMuted ? <MicOff size={20} /> : <Mic size={20} />}
              <span>{isMuted ? 'Unmute' : 'Mute'}</span>
            </button>

            {/* Earpiece / Speaker Single Toggle (Default: Earpiece for voice calls) */}
            <button
              className={`call-ctrl-btn ${isSpeakerOn ? 'active-filter' : ''}`}
              onClick={() => setIsSpeakerOn(s => !s)}
              title={isSpeakerOn ? 'Speaker On (tap to switch to Earpiece)' : 'Earpiece Mode (tap to switch to Speaker)'}
              type="button"
            >
              {isSpeakerOn ? <Volume2 size={20} /> : <Volume1 size={20} />}
              <span>{isSpeakerOn ? 'Speaker' : 'Earpiece'}</span>
            </button>

            {/* Video Toggle (Only for video calls) */}
            {isVideo && (
              <button
                className={`call-ctrl-btn ${isCameraOff ? 'active-mute' : ''}`}
                onClick={onToggleCamera}
                title={isCameraOff ? 'Turn Camera On' : 'Turn Camera Off'}
                type="button"
              >
                {isCameraOff ? <VideoOff size={20} /> : <Video size={20} />}
                <span>{isCameraOff ? 'Cam On' : 'Cam Off'}</span>
              </button>
            )}

            {/* 3 Face Filters Single Toggle (Only for video calls) */}
            {isVideo && (
              <button
                className={`call-ctrl-btn ${filterIndex > 0 ? 'active-filter' : ''}`}
                onClick={() => setFilterIndex(i => (i + 1) % FACE_FILTERS.length)}
                title="Cycle Face Filters (Normal / Warm Glow / Rosy / B&W)"
                type="button"
              >
                <Sparkles size={20} />
                <span>{activeFilter.label}</span>
              </button>
            )}

            {/* Front / Back Camera Single Toggle (Only for video calls) */}
            {isVideo && (
              <button
                className="call-ctrl-btn"
                onClick={onFlipCamera}
                title="Switch Front / Back Camera"
                type="button"
              >
                <SwitchCamera size={20} />
                <span>{facingMode === 'environment' ? 'Back' : 'Front'}</span>
              </button>
            )}

            {/* End Call Button */}
            <button
              className="call-ctrl-btn end-call"
              onClick={onEndCall}
              title="End Call"
              type="button"
            >
              <PhoneOff size={24} />
              <span>End</span>
            </button>
          </div>
        </div>
      )}

      {/* 4. Call Ended or Failed Notice */}
      {(state === 'ended' || state === 'failed') && (
        <div className="call-incoming-card ended">
          <div className="call-avatar ended">
            <PhoneOff size={36} color="#ff8ba8" />
          </div>
          <h2 className="call-partner-name">{partnerName}</h2>
          <p className="call-status-label">{message || (state === 'failed' ? 'Call failed' : 'Call ended')}</p>
        </div>
      )}
    </div>
  )
}
