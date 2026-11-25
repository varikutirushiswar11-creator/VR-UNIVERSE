import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import './styles.css'

class UniverseErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error }
  }

  componentDidCatch(error, errorInfo) {
    console.error('UniverseErrorBoundary caught:', error, errorInfo)
  }

  handleReload = () => {
    window.location.reload()
  }

  handleSafeRecovery = () => {
    // Preserve memories in IndexedDB, only clear session cache if corrupt
    try {
      localStorage.removeItem('our_universe_active_space')
    } catch {}
    window.location.reload()
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{
          minHeight: '100vh',
          backgroundColor: '#120e1b',
          color: '#ffffff',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px',
          fontFamily: "'DM Sans', -apple-system, BlinkMacSystemFont, sans-serif",
          textAlign: 'center'
        }}>
          <div style={{
            width: '64px',
            height: '64px',
            borderRadius: '50%',
            background: 'linear-gradient(135deg, #ff4d6d, #c4a4ff)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: '20px',
            boxShadow: '0 0 35px rgba(255, 77, 109, 0.5)'
          }}>
            <span style={{ fontSize: '24px', fontWeight: 700, color: '#fff' }}>VR</span>
          </div>

          <h2 style={{ fontSize: '22px', fontWeight: 600, margin: '0 0 10px', color: '#fff' }}>
            Our Little Universe
          </h2>

          <p style={{ fontSize: '14px', color: 'rgba(255,255,255,0.7)', maxWidth: '320px', lineHeight: 1.5, margin: '0 0 24px' }}>
            Reconnecting to your memories. All your photos and videos are safely preserved.
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', width: '100%', maxWidth: '280px' }}>
            <button
              onClick={this.handleReload}
              style={{
                padding: '14px 20px',
                borderRadius: '999px',
                background: 'linear-gradient(135deg, #ff4d6d, #e02f53)',
                color: '#fff',
                border: 'none',
                fontWeight: 600,
                fontSize: '15px',
                cursor: 'pointer',
                boxShadow: '0 6px 20px rgba(255, 77, 109, 0.4)'
              }}
            >
              Open Universe
            </button>

            <button
              onClick={this.handleSafeRecovery}
              style={{
                padding: '12px 20px',
                borderRadius: '999px',
                background: 'rgba(255,255,255,0.08)',
                color: 'rgba(255,255,255,0.85)',
                border: '1px solid rgba(255,255,255,0.2)',
                fontSize: '13px',
                cursor: 'pointer'
              }}
            >
              Refresh Space
            </button>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}

function mount() {
  const container = document.getElementById('root')
  if (container) {
    createRoot(container).render(
      <React.StrictMode>
        <UniverseErrorBoundary>
          <App />
        </UniverseErrorBoundary>
      </React.StrictMode>
    )
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mount)
} else {
  mount()
}
