import React, { useState, useEffect } from 'react'
import { Heart, Plus, Trash2, Sparkles, Send, X } from 'lucide-react'
import { sanitizeInput } from '../services/security.js'
import { formatDatePretty } from '../services/coupleFeatures.js'
import { configured, supabase } from '../supabase.js'

export function LoveNotesView({
  spaceId,
  currentUser,
  notes: propNotes,
  onAddNote: propOnAdd,
  onDeleteNote: propOnDelete,
  currentUserName = 'Love'
}) {
  const [internalNotes, setInternalNotes] = useState(() => {
    try {
      const saved = localStorage.getItem('our_universe_love_notes')
      return saved ? JSON.parse(saved) : [
        {
          id: 'note-1',
          message: 'Meeting you was the sweetest thing that ever happened to me. I love our universe! ❤️',
          color: 'rose',
          author_name: 'Your Partner',
          created_at: new Date().toISOString()
        }
      ]
    } catch {
      return []
    }
  })

  // Sync from Supabase on mount
  useEffect(() => {
    if (!configured || !supabase || !spaceId) return
    let isMounted = true

    supabase
      .from('love_notes')
      .select('*')
      .eq('space_id', spaceId)
      .order('created_at', { ascending: false })
      .then(({ data, error }) => {
        if (!error && data && data.length > 0 && isMounted) {
          setInternalNotes(prev => {
            const map = new Map()
            data.forEach(n => map.set(n.id, n))
            prev.forEach(n => { if (!map.has(n.id)) map.set(n.id, n) })
            const merged = Array.from(map.values()).sort((a, b) =>
              String(b.created_at || '').localeCompare(String(a.created_at || ''))
            )
            try { localStorage.setItem('our_universe_love_notes', JSON.stringify(merged)) } catch {}
            return merged
          })
        }
      })
      .catch(() => {})

    return () => { isMounted = false }
  }, [spaceId])

  const notes = propNotes || internalNotes

  const [isComposing, setIsComposing] = useState(false)
  const [message, setMessage] = useState('')
  const [color, setColor] = useState('rose')

  const colors = [
    { key: 'rose', label: 'Rose Blush', hex: '#ff4d6d' },
    { key: 'lavender', label: 'Lavender Dream', hex: '#c4a4ff' },
    { key: 'purple', label: 'Midnight Plum', hex: '#a259ff' },
    { key: 'gold', label: 'Warm Champagne', hex: '#ffc658' }
  ]

  const handleSubmit = (e) => {
    e.preventDefault()
    const clean = sanitizeInput(message, 1000)
    if (!clean) return

    const author = currentUserName || (currentUser?.phone ? `Partner (${currentUser.phone.slice(-4)})` : 'My Love')

    if (propOnAdd) {
      propOnAdd({ message: clean, color, author_name: author })
    } else {
      const newNote = {
        id: 'note-' + Date.now(),
        space_id: spaceId,
        message: clean,
        color,
        author_name: author,
        created_at: new Date().toISOString()
      }
      setInternalNotes(prev => {
        const next = [newNote, ...prev]
        try { localStorage.setItem('our_universe_love_notes', JSON.stringify(next)) } catch {}
        return next
      })

      // Supabase cloud insertion
      if (configured && supabase && spaceId) {
        supabase.from('love_notes').insert({
          id: newNote.id,
          space_id: spaceId,
          user_phone: currentUser?.phone || '9652466818',
          author_name: author,
          message: clean,
          color: color
        }).catch(() => {})
      }
    }
    setMessage('')
    setIsComposing(false)
  }

  const handleDelete = (id) => {
    if (propOnDelete) {
      propOnDelete(id)
    } else {
      setInternalNotes(prev => {
        const next = prev.filter(n => n.id !== id)
        try { localStorage.setItem('our_universe_love_notes', JSON.stringify(next)) } catch {}
        return next
      })

      // Supabase cloud deletion
      if (configured && supabase) {
        supabase.from('love_notes').delete().eq('id', id).catch(() => {})
      }
    }
  }

  return (
    <div style={{ maxWidth: '900px', margin: '0 auto', padding: '16px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <span className="eyebrow"><Heart size={13} fill="currentColor"/> SWEET WHISPERS</span>
          <h2 style={{ margin: '4px 0 0', fontSize: '24px', fontWeight: 700 }}>Love Notes</h2>
          <p style={{ margin: '4px 0 0', fontSize: '12px', color: '#b7aabd' }}>
            Little love letters and sweet notes left for each other.
          </p>
        </div>
        <button
          className="primary-btn"
          onClick={() => setIsComposing(true)}
          style={{ padding: '9px 16px', fontSize: '13px' }}
        >
          <Plus size={15}/> Leave a Love Note
        </button>
      </div>

      {isComposing && (
        <form onSubmit={handleSubmit} style={{
          background: 'rgba(255, 255, 255, 0.05)',
          border: '1px solid rgba(255, 77, 109, 0.35)',
          borderRadius: '18px',
          padding: '18px',
          marginBottom: '24px',
          boxShadow: '0 12px 35px rgba(0,0,0,0.45)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
            <span style={{ fontSize: '13px', fontWeight: 700, color: '#ff99ad', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Sparkles size={14}/> Write to your love
            </span>
            <button type="button" className="icon-btn" onClick={() => setIsComposing(false)} style={{ width: 28, height: 28, padding: 0 }}>
              <X size={15}/>
            </button>
          </div>

          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Write something sweet, silly, or romantic..."
            rows={4}
            required
            style={{
              width: '100%',
              background: 'rgba(0, 0, 0, 0.35)',
              border: '1px solid rgba(255, 255, 255, 0.15)',
              borderRadius: '12px',
              padding: '12px 14px',
              color: '#fff',
              fontSize: '14px',
              fontFamily: 'inherit',
              resize: 'vertical',
              boxSizing: 'border-box',
              outline: 'none'
            }}
          />

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '14px', flexWrap: 'wrap', gap: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '11px', color: '#b7aabd' }}>Theme:</span>
              {colors.map(c => (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setColor(c.key)}
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: '50%',
                    background: c.hex,
                    border: color === c.key ? '2px solid #fff' : '2px solid transparent',
                    boxShadow: color === c.key ? `0 0 10px ${c.hex}` : 'none',
                    cursor: 'pointer'
                  }}
                  title={c.label}
                />
              ))}
            </div>

            <button type="submit" className="primary-btn" style={{ padding: '8px 16px', fontSize: '13px' }}>
              <Send size={14}/> Post Love Note
            </button>
          </div>
        </form>
      )}

      {notes.length === 0 ? (
        <div style={{
          textAlign: 'center',
          padding: '60px 20px',
          background: 'rgba(255, 255, 255, 0.02)',
          borderRadius: '20px',
          border: '1px dashed rgba(255, 255, 255, 0.1)'
        }}>
          <Heart size={36} style={{ color: '#ff4d6d', opacity: 0.6, marginBottom: '12px' }}/>
          <h3 style={{ margin: '0 0 6px', fontSize: '16px' }}>No love notes yet</h3>
          <p style={{ margin: 0, fontSize: '12px', color: '#b7aabd' }}>
            Surprise your partner by leaving the very first secret note.
          </p>
        </div>
      ) : (
        <div className="love-notes-grid">
          {notes.map(note => {
            const hex = colors.find(c => c.key === note.color)?.hex || '#ff4d6d'
            return (
              <div
                key={note.id}
                className="love-note-card"
                style={{
                  '--note-color': hex,
                  background: 'rgba(25, 20, 32, 0.85)',
                  border: `1px solid ${hex}40`,
                  borderRadius: '16px',
                  padding: '16px',
                  position: 'relative',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  boxShadow: `0 8px 24px rgba(0,0,0,0.4)`
                }}
              >
                <div style={{ position: 'absolute', top: '12px', right: '12px' }}>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => handleDelete(note.id)}
                    style={{ width: 24, height: 24, padding: 0, opacity: 0.5 }}
                    title="Delete note"
                  >
                    <Trash2 size={12}/>
                  </button>
                </div>

                <p style={{ margin: '0 0 16px', fontSize: '14px', lineHeight: 1.6, color: '#f3e8f5', whiteSpace: 'pre-wrap' }}>
                  "{note.message}"
                </p>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '11px', color: '#9d8ea4', borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: '10px' }}>
                  <span style={{ fontWeight: 600, color: hex }}>
                    💕 {note.author_name || 'My Love'}
                  </span>
                  <span>{formatDatePretty(note.created_at)}</span>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

export default LoveNotesView
