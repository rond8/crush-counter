import { useCallback, useEffect, useState, useId } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../supabaseClient'
import { getHeartPopups } from '../lib/feelings'
import { markNotificationRead } from '../lib/notifications'
import HeartArtwork from './HeartArtwork'
import './HeartPopupOverlay.css'

const P = 'M12 21s-7-4.5-9.5-9C1 8.5 3 5 6.5 5c2 0 3.5 1 5.5 3 2-2 3.5-3 5.5-3C21 5 23 8.5 21.5 12 19 16.5 12 21 12 21z'

function Heart({ size = 30, fill, stroke, dashed, ring, glow, shade, swirl, shine, gid }) {
  const reactId = useId().replace(/:/g, '')
  const id = gid || reactId

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      style={{
        filter: glow ? `drop-shadow(0 0 14px ${glow}) drop-shadow(0 0 26px ${glow})` : 'none',
        overflow: 'visible',
      }}
      aria-hidden="true"
    >
      <defs>
        {shade && (
          <linearGradient id={'g' + id} x1="0.2" y1="0" x2="0.8" y2="1">
            <stop offset="0" stopColor={shade[0]} />
            <stop offset="0.55" stopColor={shade[1]} />
            <stop offset="1" stopColor={shade[2]} />
          </linearGradient>
        )}
        {(swirl || shine) && (
          <clipPath id={'c' + id}>
            <path d={P} />
          </clipPath>
        )}
      </defs>
      <path
        d={P}
        fill={shade ? `url(#g${id})` : fill}
        stroke={ring || stroke || 'none'}
        strokeWidth={ring ? 1.6 : 1.1}
        strokeDasharray={dashed ? '2.5 2' : undefined}
        strokeLinejoin="round"
      />
      {shade && <ellipse cx="8" cy="8.7" rx="2.7" ry="1.4" fill="#fff" opacity=".55" transform="rotate(-32 8 8.7)" />}
      {shine && (
        <g clipPath={`url(#c${id})`}>
          <g transform="skewX(-20)">
            <rect className="glint" x="-8" y="0" width="4" height="24" fill="#fff" opacity=".65" />
          </g>
        </g>
      )}
      {swirl && (
        <g clipPath={`url(#c${id})`}>
          <g className="swirl">
            <path d="M12 12.5 a1 1 0 0 1 2 0 a2.5 2.5 0 0 1 -5 0 a4 4 0 0 1 8 0 a5.5 5.5 0 0 1 -11 0" fill="none" stroke="#5f5e5a" strokeWidth="1.1" strokeLinecap="round" />
          </g>
        </g>
      )}
    </svg>
  )
}

export const POPUP_TYPES = {
  heart_red: {
    group: 'in', label: 'Red heart', color: '#e24b4a', glow: '#ff6b5e', heart: { fill: '#e24b4a' },
    title: 'Someone has a crush on you', body: 'A red heart just landed. They are keeping their name to themselves for now.',
    chip: 'New Admirer', primary: 'Open my feelings', secondary: 'Later', link: '/feelings',
  },
  heart_golden: {
    group: 'in', label: 'Golden heart', color: '#c98f12', glow: '#ffd35c', sparkle: '#ffd35c', rays: true,
    heart: { stroke: '#8a5a10', shade: ['#fff1b8', '#ffc93c', '#b8801a'], shine: true, gid: 'g' },
    title: 'Someone picked you as a best friend', body: 'You are their golden heart.',
    primary: 'Say thanks', secondary: 'Later', link: '/feelings',
  },
  heart_earthquake: {
    group: 'in', label: 'Crush earthquake', color: '#8b5e3c', glow: '#c08a5b', earthquake: true,
    heart: { fill: '#8b5e3c', stroke: '#56351f' },
    title: 'Your crush sent a heart to someone else',
    body: 'Your crush just sent a heart to someone else. Brace yourself!',
    primary: 'Open my feelings', secondary: 'Later', link: '/feelings',
  },
  fame_loss: {
    group: 'in', label: 'Arrow hit', color: '#e58b36', glow: '#ffb347', arrowHit: true,
    heart: { fill: '#e58b36', stroke: '#8a4b16' },
    title: 'You were hit by an arrow!',
    body: 'An arrow hit your fame.',
    primary: 'See notifications', secondary: 'Later', link: '/notifications',
  },
  heart_purple: {
    group: 'in', label: 'Purple heart', color: '#7f77dd', glow: '#a79dff', heart: { fill: '#7f77dd' },
    title: 'It is mutual!', body: 'You both have a crush on each other.',
    chip: 'Mutual Match 💜', primary: 'Open my feelings', secondary: 'Later', link: '/feelings',
  },
  heart_messy: {
    group: 'in', label: 'Messy heart', color: '#888780', glow: '#b4b2a9', wob: true,
    heart: { fill: '#b4b2a9', stroke: '#5f5e5a', dashed: true, swirl: true, gid: 'm' },
    title: 'Someone sent you a messy heart', body: 'They like you, but their feelings are spinning. They are not sure yet.',
    primary: 'Open my feelings', secondary: 'Later', link: '/feelings',
  },
  heart_green: {
    group: 'in', label: 'Green heart', color: '#639922', glow: '#8bd13f', heart: { fill: '#639922' },
    title: 'You are not the only one', body: 'Other people have a crush on your crush too.',
    primary: 'See my hearts', secondary: 'Close', link: '/feelings',
  },
  heart_attractive: {
    group: 'in', label: 'Attractive heart', color: '#d4537e', glow: '#ff9fc4',
    sparkle: '#ffb3cc',
    heart: { stroke: '#8f2f57', shade: ['#ffc7da', '#e8608f', '#a83262'], shine: true, gid: 'a' },
    title: 'Someone thinks you are attractive', body: 'You received an attractive heart.',
    primary: 'See my hearts', secondary: 'Close', link: '/feelings',
  },
  heart_missyou: {
    group: 'in', label: 'Miss-you heart', color: '#5f7ea6', glow: '#93b4d9',
    sparkle: '#ffe9a8', artwork: 'missyou',
    heart: { stroke: '#35465f', shade: ['#ccd9ee', '#8298bc', '#4b5f82'], gid: 'y' },
    title: 'Someone misses you', body: 'Someone is thinking of you right now and sent you a miss-you heart.',
    chip: 'Miss You 🌙', primary: 'Send one back', secondary: 'Later', link: '/feelings',
  },
  heart_question: {
    group: 'in', label: 'Question heart', color: '#e07b39', glow: '#ffab6b',
    sparkle: '#ffe0bd', artwork: 'question',
    heart: { stroke: '#7a3a1a', shade: ['#ffe0bd', '#f4905c', '#b34a22'], gid: 'q' },
    title: 'Someone asked you a question', body: 'Someone sent you an anonymous question.',
    chip: 'Question ❓', primary: 'See it', secondary: 'Later', link: '/received',
  },
  black: {
    group: 'out', label: 'Black heart', color: '#4a4a48', glow: '#9d8cff', heart: { fill: '#2c2c2a' },
    title: 'Red hearts are turned off', body: 'Your crush is not accepting red hearts from anyone right now.',
    primary: 'Choose someone else', secondary: 'Close', link: '/feelings',
  },
  relationship: {
    group: 'out', label: 'In a relationship', color: '#e24b4a', glow: '#ff6b5e', heart: { fill: '#e24b4a', ring: '#f5b800' },
    title: 'Your crush is in a relationship', body: 'They already have someone. You can keep your crush or pick someone new.',
    primary: 'Choose someone else', secondary: 'Keep my crush', link: '/feelings',
  },
}

export default function HeartPopupOverlay({ customPopups, onFinishCustom }) {
  const { session, profile } = useAuth()
  const navigate = useNavigate()

  const [queue, setQueue] = useState([])
  const [idx, setIdx] = useState(0)

  useEffect(() => {
    if (queue.length > 0 && idx < queue.length) {
      document.body.style.overflow = 'hidden'
      return () => {
        document.body.style.overflow = ''
      }
    }
  }, [queue.length, idx])

  const fetchUnreadPopups = useCallback(async () => {
    if (!session) return
    try {
      const popups = await getHeartPopups()
      if (Array.isArray(popups) && popups.length > 0) {
        setQueue((current) => {
          const queuedIds = new Set(current.map((item) => item.id))
          const newPopups = popups.filter((item) => !queuedIds.has(item.id))
          return newPopups.length ? [...current, ...newPopups] : current
        })
      }
    } catch {
      // Ignore polling errors
    }
  }, [session])

  useEffect(() => {
    if (!session) return
    if (customPopups && customPopups.length > 0) {
      setQueue(customPopups)
      setIdx(0)
      return
    }
    fetchUnreadPopups()
    const timer = setInterval(fetchUnreadPopups, 5000)
    const channel = supabase
      .channel(`heart-popups:${session?.user?.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `recipient_id=eq.${session?.user?.id}`,
        },
        fetchUnreadPopups
      )
      .subscribe()

    return () => {
      clearInterval(timer)
      supabase.removeChannel(channel)
    }
  }, [session, customPopups, fetchUnreadPopups])

  if (!queue.length || idx >= queue.length) return null

  const currentItem = queue[idx]
  const typeKey = currentItem.type || 'heart_red'
  const config = POPUP_TYPES[typeKey] || POPUP_TYPES.heart_red

  const displayTitle = currentItem.title || config.title
  const displayBody = currentItem.body || config.body
  const displayChip = currentItem.chip || config.chip

  const handleNext = async (andNavigate = false) => {
    if (currentItem.id) {
      markNotificationRead(currentItem.id).catch(() => {})
    }

    if (andNavigate) {
      const link = currentItem.link || config.link || '/feelings'
      navigate(link)
    }

    if (idx < queue.length - 1) {
      setIdx((prev) => prev + 1)
    } else {
      setQueue([])
      setIdx(0)
      if (onFinishCustom) onFinishCustom()
    }
  }

  const handleCloseAll = () => {
    queue.forEach((item) => {
      if (item.id) markNotificationRead(item.id).catch(() => {})
    })
    setQueue([])
    setIdx(0)
    if (onFinishCustom) onFinishCustom()
  }

  return (
    <div className={`hp-back${config.earthquake ? ' hp-earthquake' : ''}${config.arrowHit ? ' hp-arrow-attack' : ''}`} onClick={handleCloseAll}>
      <div className="hp-pop" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={displayTitle}>
        <div className="hp-tint" style={{ background: `radial-gradient(circle at 50% 30%, ${config.glow}, transparent 70%)` }} />
        <button className="hp-x" onClick={handleCloseAll} aria-label="Close">×</button>

        <div className="hp-stage">
          {[8, 24, 40, 58, 72, 88].map((l, i) => (
            <span className="hp-fl" key={i} style={{ left: l + '%', animationDelay: i * 0.45 + 's' }}>
              <Heart size={14 + (i % 3) * 4} fill={config.color} />
            </span>
          ))}

          {config.rays && <div className="hp-rays" />}

          {config.sparkle &&
            [['14%', '18%', 18], ['80%', '14%', 14], ['86%', '58%', 20], ['8%', '62%', 12], ['62%', '4%', 12]].map(([l, tp, z], i) => (
              <svg key={i} className="hp-sp" style={{ left: l, top: tp, animationDelay: i * 0.35 + 's' }} width={z} height={z} viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 2 L14 10 L22 12 L14 14 L12 22 L10 14 L2 12 L10 10 Z" fill={config.sparkle} />
              </svg>
            ))}

          {config.arrowHit && (
            <div className="hp-arrow-hit" aria-hidden="true">
              <span className="hp-arrow-projectile">➶</span>
              <span className="hp-arrow-impact">💥</span>
            </div>
          )}
          <div className={`hp-hw${config.wob ? ' wob' : ''}${config.arrowHit ? ' hp-hit-profile' : ''}`}>
            {config.arrowHit ? (
              <div className="hp-profile-target">
                {profile?.avatar_url ? (
                  <img src={profile.avatar_url} alt="" />
                ) : (
                  <span>{profile?.username?.charAt(0)?.toUpperCase() || '👤'}</span>
                )}
              </div>
            ) : config.artwork ? (
              <HeartArtwork kind={config.artwork} size={130} gid={`popup-${currentItem.id || 'artwork'}`} />
            ) : (
              <Heart size={130} {...config.heart} glow={config.glow} />
            )}
            {currentItem.count && <div className="hp-num">{currentItem.count}</div>}
          </div>
        </div>

        <h2>{displayTitle}</h2>
        <p>{displayBody}</p>

        {displayChip && (
          <span className="hp-chip" style={{ background: config.color + '22', color: config.color }}>
            {displayChip}
          </span>
        )}

        <div className="hp-btns">
          <button className="hp-btn-p" style={{ background: config.color }} onClick={() => handleNext(true)}>
            {config.primary}
          </button>
          <button className="hp-btn-s" onClick={() => handleNext(false)}>
            {queue.length > 1 && idx < queue.length - 1 ? 'Next heart' : config.secondary}
          </button>
        </div>

        {queue.length > 1 && (
          <div className="hp-dots">
            {Array.from({ length: queue.length }).map((_, i) => (
              <i key={i} className={i === idx ? 'on' : ''} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
