import React, { useState, useEffect } from 'react'
import { Calendar, Plus, Trash2, Heart, Sparkles, X, Clock } from 'lucide-react'
import { calculateDaysTogether, getAnniversaryCountdown, formatDatePretty } from '../services/coupleFeatures.js'
import { sanitizeInput } from '../services/security.js'
import { configured, supabase } from '../supabase.js'

export function SpecialDatesView({
  spaceId,
  currentUser,
  dates: propDates,
  relationshipStartDate: propStart,
  anniversaryDate: propAnniv,
  onSaveRelationshipDates,
  onAddSpecialDate,
  onDeleteSpecialDate
}) {
  const userScopeId = currentUser?.id || currentUser?.uid || 'anon'
  const scopedDatesKey = `our_universe_special_dates__u_${String(userScopeId).replace(/[^a-zA-Z0-9_-]/g, '_')}_${spaceId || 'default'}`
  const scopedStartKey = `our_universe_relationship_start__u_${String(userScopeId).replace(/[^a-zA-Z0-9_-]/g, '_')}_${spaceId || 'default'}`
  const scopedAnnivKey = `our_universe_anniversary_date__u_${String(userScopeId).replace(/[^a-zA-Z0-9_-]/g, '_')}_${spaceId || 'default'}`

  const [internalDates, setInternalDates] = useState(() => {
    try {
      if (!spaceId || userScopeId === 'anon') return []
      const saved = localStorage.getItem(scopedDatesKey)
      return saved ? JSON.parse(saved) : [
        { id: 'date-1', title: 'First Day We Met', date: '2025-01-01', icon: '💍', category: 'anniversary' },
        { id: 'date-2', title: 'Our Sweet Anniversary', date: '2025-10-24', icon: '🎂', category: 'milestone' }
      ]
    } catch {
      return []
    }
  })

  useEffect(() => {
    if (!spaceId || userScopeId === 'anon') {
      setInternalDates([])
      return
    }
    try {
      const saved = localStorage.getItem(scopedDatesKey)
      setInternalDates(saved ? JSON.parse(saved) : [
        { id: 'date-1', title: 'First Day We Met', date: '2025-01-01', icon: '💍', category: 'anniversary' },
        { id: 'date-2', title: 'Our Sweet Anniversary', date: '2025-10-24', icon: '🎂', category: 'milestone' }
      ])
    } catch {
      setInternalDates([])
    }
  }, [scopedDatesKey, spaceId, userScopeId])

  // Sync from Supabase on mount
  useEffect(() => {
    if (!configured || !supabase || !spaceId) return
    let isMounted = true

    supabase
      .from('special_dates')
      .select('*')
      .eq('space_id', spaceId)
      .order('date', { ascending: true })
      .then(({ data, error }) => {
        if (!error && data && data.length > 0 && isMounted) {
          setInternalDates(prev => {
            const map = new Map()
            data.forEach(d => map.set(d.id, d))
            prev.forEach(d => { if (!map.has(d.id)) map.set(d.id, d) })
            const merged = Array.from(map.values())
            try { localStorage.setItem(scopedDatesKey, JSON.stringify(merged)) } catch {}
            return merged
          })
        }
      })
      .catch(() => {})

    return () => { isMounted = false }
  }, [spaceId])

  const [relStart, setRelStart] = useState(() => {
    return propStart || localStorage.getItem(scopedStartKey) || '2025-01-01'
  })

  const [anniv, setAnniv] = useState(() => {
    return propAnniv || localStorage.getItem(scopedAnnivKey) || '2025-10-24'
  })

  const dates = propDates || internalDates
  const relationshipStartDate = propStart || relStart
  const anniversaryDate = propAnniv || anniv

  const [isComposing, setIsComposing] = useState(false)
  const [isConfiguringAnniv, setIsConfiguringAnniv] = useState(false)
  const [tempStart, setTempStart] = useState(relationshipStartDate || '')
  const [tempAnniv, setTempAnniv] = useState(anniversaryDate || '')

  const [title, setTitle] = useState('')
  const [dateVal, setDateVal] = useState('')
  const [icon, setIcon] = useState('💍')
  const [category, setCategory] = useState('anniversary')

  const daysTogether = calculateDaysTogether(relationshipStartDate)
  const daysUntilAnniv = getAnniversaryCountdown(anniversaryDate)

  const iconOptions = ['💍', '✈️', '💋', '🎂', '☕', '🏡', '🎬', '🌟']

  const handleCreateDate = (e) => {
    e.preventDefault()
    const cleanTitle = sanitizeInput(title, 80)
    if (!cleanTitle || !dateVal) return

    if (onAddSpecialDate) {
      onAddSpecialDate({ title: cleanTitle, date: dateVal, icon, category })
    } else {
      const newD = {
        id: 'date-' + Date.now(),
        space_id: spaceId,
        title: cleanTitle,
        date: dateVal,
        icon,
        category
      }
      setInternalDates(prev => {
        const next = [newD, ...prev]
        try { localStorage.setItem(scopedDatesKey, JSON.stringify(next)) } catch {}
        return next
      })

      // Supabase cloud insertion
      if (configured && supabase && spaceId) {
        supabase.auth.getUser().then(({ data }) => {
          const authUid = data?.user?.id || currentUser?.auth_user_id || currentUser?.id
          if (!authUid) return
          supabase.from('special_dates').insert({
            id: newD.id,
            space_id: spaceId,
            user_id: authUid,
            title: cleanTitle,
            date: dateVal,
            icon,
            category
          }).catch(() => {})
        }).catch(() => {})
      }
    }
    setTitle('')
    setDateVal('')
    setIsComposing(false)
  }

  const handleDelete = (id) => {
    if (onDeleteSpecialDate) {
      onDeleteSpecialDate(id)
    } else {
      setInternalDates(prev => {
        const next = prev.filter(d => d.id !== id)
        try { localStorage.setItem(scopedDatesKey, JSON.stringify(next)) } catch {}
        return next
      })

      // Supabase cloud deletion
      if (configured && supabase) {
        supabase.from('special_dates').delete().eq('id', id).catch(() => {})
      }
    }
  }

  const handleSaveAnniversary = (e) => {
    e.preventDefault()
    setRelStart(tempStart)
    setAnniv(tempAnniv)
    try {
      localStorage.setItem(scopedStartKey, tempStart)
      localStorage.setItem(scopedAnnivKey, tempAnniv)
    } catch {}
    if (onSaveRelationshipDates) {
      onSaveRelationshipDates({ relationshipStartDate: tempStart, anniversaryDate: tempAnniv })
    }
    setIsConfiguringAnniv(false)
  }

  return (
    <div style={{ maxWidth: '900px', margin: '0 auto', padding: '16px' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <span className="eyebrow"><Calendar size={13}/> SACRED CHAPTERS</span>
          <h2 style={{ margin: '4px 0 0', fontSize: '24px', fontWeight: 700 }}>Special Dates & Milestones</h2>
          <p style={{ margin: '4px 0 0', fontSize: '12px', color: '#b7aabd' }}>
            Countdowns, relationship milestones, and days locked in memory.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            className="outline-btn"
            onClick={() => setIsConfiguringAnniv(true)}
            style={{ padding: '8px 14px', fontSize: '13px' }}
          >
            <Clock size={14}/> Set Key Dates
          </button>
          <button
            className="primary-btn"
            onClick={() => setIsComposing(true)}
            style={{ padding: '8px 14px', fontSize: '13px' }}
          >
            <Plus size={14}/> Add Milestone
          </button>
        </div>
      </div>

      {/* Main Days Together & Anniversary Countdown Banner */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '16px', marginBottom: '24px' }}>
        <div className="days-counter-card">
          <div className="days-counter-icon">❤️</div>
          <div>
            <div className="days-counter-number">{daysTogether} Days Together</div>
            <div className="days-counter-label">
              {relationshipStartDate ? `Since ${formatDatePretty(relationshipStartDate)}` : 'Since we started our universe'}
            </div>
          </div>
        </div>

        <div className="anniversary-countdown-card">
          <div className="days-counter-icon" style={{ background: 'rgba(196, 164, 255, 0.2)', color: '#c4a4ff' }}>✨</div>
          <div>
            <div className="days-counter-number" style={{ color: '#c4a4ff' }}>
              {daysUntilAnniv === 0 ? "🎉 Today is our Anniversary!" : `${daysUntilAnniv} Days`}
            </div>
            <div className="days-counter-label">
              {daysUntilAnniv === 0 ? "Happy Anniversary My Love!" : "Until next special anniversary"}
            </div>
          </div>
        </div>
      </div>

      {/* Configure Key Dates Modal / Drawer */}
      {isConfiguringAnniv && (
        <form onSubmit={handleSaveAnniversary} style={{
          background: 'rgba(255, 255, 255, 0.05)',
          border: '1px solid rgba(196, 164, 255, 0.3)',
          borderRadius: '16px',
          padding: '16px',
          marginBottom: '20px'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
            <span style={{ fontSize: '13px', fontWeight: 700, color: '#c4a4ff' }}>Configure Key Couple Dates</span>
            <button type="button" className="icon-btn" onClick={() => setIsConfiguringAnniv(false)} style={{ width: 26, height: 26, padding: 0 }}><X size={14}/></button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
            <label style={{ fontSize: '12px', color: '#b7aabd', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              Relationship Start Date:
              <input
                type="date"
                value={tempStart}
                onChange={e => setTempStart(e.target.value)}
                style={{ padding: '8px 12px', borderRadius: '10px', background: 'rgba(0,0,0,0.4)', border: '1px solid rgba(255,255,255,0.15)', color: '#fff' }}
              />
            </label>
            <label style={{ fontSize: '12px', color: '#b7aabd', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              Anniversary Date:
              <input
                type="date"
                value={tempAnniv}
                onChange={e => setTempAnniv(e.target.value)}
                style={{ padding: '8px 12px', borderRadius: '10px', background: 'rgba(0,0,0,0.4)', border: '1px solid rgba(255,255,255,0.15)', color: '#fff' }}
              />
            </label>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '12px' }}>
            <button type="button" className="text-btn" onClick={() => setIsConfiguringAnniv(false)}>Cancel</button>
            <button type="submit" className="primary-btn compact">Save Dates</button>
          </div>
        </form>
      )}

      {/* Add New Milestone Form */}
      {isComposing && (
        <form onSubmit={handleCreateDate} style={{
          background: 'rgba(255, 255, 255, 0.05)',
          border: '1px solid rgba(255, 77, 109, 0.35)',
          borderRadius: '16px',
          padding: '16px',
          marginBottom: '20px'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
            <span style={{ fontSize: '13px', fontWeight: 700, color: '#ff99ad' }}>Add a Meaningful Date</span>
            <button type="button" className="icon-btn" onClick={() => setIsComposing(false)} style={{ width: 26, height: 26, padding: 0 }}><X size={14}/></button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
            <label style={{ fontSize: '12px', color: '#b7aabd', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              Title / What happened:
              <input
                type="text"
                value={title}
                onChange={e => setTitle(e.target.value)}
                placeholder="e.g. First trip together, Moved in..."
                required
                style={{ padding: '8px 12px', borderRadius: '10px', background: 'rgba(0,0,0,0.4)', border: '1px solid rgba(255,255,255,0.15)', color: '#fff' }}
              />
            </label>
            <label style={{ fontSize: '12px', color: '#b7aabd', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              Date:
              <input
                type="date"
                value={dateVal}
                onChange={e => setDateVal(e.target.value)}
                required
                style={{ padding: '8px 12px', borderRadius: '10px', background: 'rgba(0,0,0,0.4)', border: '1px solid rgba(255,255,255,0.15)', color: '#fff' }}
              />
            </label>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '12px' }}>
            <span style={{ fontSize: '11px', color: '#b7aabd' }}>Icon:</span>
            {iconOptions.map(ic => (
              <button
                key={ic}
                type="button"
                onClick={() => setIcon(ic)}
                style={{
                  background: icon === ic ? 'rgba(255, 77, 109, 0.3)' : 'rgba(255,255,255,0.06)',
                  border: icon === ic ? '1px solid #ff4d6d' : '1px solid transparent',
                  borderRadius: '8px',
                  padding: '4px 8px',
                  fontSize: '15px',
                  cursor: 'pointer'
                }}
              >
                {ic}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '14px' }}>
            <button type="button" className="text-btn" onClick={() => setIsComposing(false)}>Cancel</button>
            <button type="submit" className="primary-btn compact">Add Milestone</button>
          </div>
        </form>
      )}

      {/* Dates List */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {dates.map(d => (
          <div
            key={d.id}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '14px 18px',
              borderRadius: '14px',
              background: 'rgba(25, 20, 32, 0.75)',
              border: '1px solid rgba(255, 255, 255, 0.08)'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
              <span style={{ fontSize: '22px' }}>{d.icon || '📅'}</span>
              <div>
                <strong style={{ fontSize: '14px', color: '#fff', display: 'block' }}>{d.title}</strong>
                <span style={{ fontSize: '11px', color: '#b7aabd' }}>{formatDatePretty(d.date)}</span>
              </div>
            </div>

            <button
              type="button"
              className="icon-btn"
              onClick={() => handleDelete(d.id)}
              style={{ width: 28, height: 28, padding: 0, opacity: 0.5 }}
              title="Delete milestone"
            >
              <Trash2 size={13}/>
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}

export default SpecialDatesView
