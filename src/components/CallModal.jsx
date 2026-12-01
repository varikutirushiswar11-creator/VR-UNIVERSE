import React, { useEffect, useRef, useState } from 'react'
import {
  Phone, PhoneOff, Mic, MicOff, Video, VideoOff,
  SwitchCamera, ShieldCheck, Heart, Sparkles, AlertCircle, LayoutGrid
} from 'lucide-react'

export function CallModal({ callState, onAccept, onReject, onEndCall, onToggleMute, onToggleCamera, onFlipCamera }) {
  const localVideoRef = useRef(null)
  const remoteVideoRef = useRef(null)
  const remoteAudioRef = useRef(null)
  const [videoLayout, setVideoLayout] = useState('split') // 'split' (both faces clearly visible) | 'pip'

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

  // Attach local stream to preview video (re-runs when state transitions to 'connected')
  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream
      localVideoRef.current.play().catch(() => {})
    }
  }, [localStream, isCameraOff, state, videoLayout])

  // Attach remote stream to audio playback (Single clean audio output to prevent echo)
  useEffect(() => {
    if (remoteAudioRef.current && remoteStream) {
      remoteAudioRef.current.srcObject = remoteStream
      remoteAudioRef.current.play().catch((e) => console.warn('[CallModal] Audio autoplay notice:', e))
    }
  }, [remoteStream, state])

  // Attach remote stream to video element (re-runs when state transitions to 'connected')
  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream
      remoteVideoRef.current.play().catch((e) => console.warn('[CallModal] Video autoplay notice:', e))
    }
  }, [remoteStream, state, videoLayout])

  if (state === 'idle') return null

  const partnerName = partner?.name || 'My Love'
  const partnerPhone = partner?.phone || ''
  const isVideo = callType === 'video'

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

              {/* Local Video (Split pane or Floating PiP) */}
              <div className={videoLayout === 'split' ? 'call-local-split-wrapper' : 'call-local-pip-wrapper'}>
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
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

          {/* Call Header Overlay */}
          <div className="call-header-overlay" style={{ right: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div className="call-header-partner">
              <h3>{partnerName}</h3>
              <span className="call-timer-pill">
                {state === 'reconnecting' ? 'Reconnecting...' : durationText}
              </span>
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
            {/* Mute Button */}
            <button
              className={`call-ctrl-btn ${isMuted ? 'active-mute' : ''}`}
              onClick={onToggleMute}
              title={isMuted ? 'Unmute' : 'Mute'}
              type="button"
            >
              {isMuted ? <MicOff size={22} /> : <Mic size={22} />}
              <span>{isMuted ? 'Unmute' : 'Mute'}</span>
            </button>

            {/* Video Toggle (Only for video calls) */}
            {isVideo && (
              <button
                className={`call-ctrl-btn ${isCameraOff ? 'active-mute' : ''}`}
                onClick={onToggleCamera}
                title={isCameraOff ? 'Turn Camera On' : 'Turn Camera Off'}
                type="button"
              >
                {isCameraOff ? <VideoOff size={22} /> : <Video size={22} />}
                <span>{isCameraOff ? 'Camera On' : 'Camera Off'}</span>
              </button>
            )}

            {/* Flip Camera (Only for video calls) */}
            {isVideo && (
              <button
                className="call-ctrl-btn"
                onClick={onFlipCamera}
                title="Flip Camera"
                type="button"
              >
                <SwitchCamera size={22} />
                <span>Flip</span>
              </button>
            )}

            {/* End Call Button */}
            <button
              className="call-ctrl-btn end-call"
              onClick={onEndCall}
              title="End Call"
              type="button"
            >
              <PhoneOff size={26} />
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
