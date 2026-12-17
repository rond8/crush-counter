import { useEffect, useMemo, useState, useCallback, useRef } from 'react'
import { Link } from 'react-router-dom'
import { getReceivedCount, getMatches, getAdmirerDates } from '../lib/crush'
import { getHintStatus, unlockHint } from '../lib/hints'
import { useAuth } from '../context/AuthContext'
import { setProximityAlerts, pingMyLocation, checkLocationPermission, requestLocationPermission } from '../lib/proximity'
import { getMyFeelings } from '../lib/feelings'
import './Radar.css'

const MAX_DOTS = 10
const RING_COOLDOWN_MS = 10 * 60_000
const DEFAULT_DOT_COLORS = ['#FF5C7A', '#FFCB57', '#5FD68A', '#38BDF8']
const MUTUAL_PURPLE = '#9d4edd'
const HINT_COST = 20

function useAdmirerDots(count, hasMutual, dates, matches) {
  return useMemo(() => {
    const shown = Math.min(count, MAX_DOTS)
    return Array.from({ length: shown }, (_, i) => {
      const isMutualDot = hasMutual && i === 0
      const angle = (i * 137.5) % 360
      const radius = 40 + ((i * 7) % 3) * 6
      const size = isMutualDot ? 14 : 10 + ((i * 5) % 3) * 3
      const delay = (i * 0.35) % 2.5
      const color = isMutualDot ? MUTUAL_PURPLE : DEFAULT_DOT_COLORS[i % DEFAULT_DOT_COLORS.length]

      let rawDate = dates[i]?.created_at
      if (isMutualDot && matches.length > 0) {
        rawDate = matches[0]?.created_at || matches[0]?.matched_at || new Date().toISOString()
      }

      const formattedDate = rawDate
        ? new Date(rawDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
        : 'Today'

      return {
        id: i,
        angle,
        radius,
        size,
        delay,
        color,
        isMutualDot,
        dateText: formattedDate,
      }
    })
  }, [count, hasMutual, dates, matches])
}

function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4" y="10" width="16" height="10" rx="2.5" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  )
}

export default function Radar() {
  const { profile, refreshProfile } = useAuth()
  const [isActive, setIsActive] = useState(false)
  const [count, setCount] = useState(0)
  const [displayCount, setDisplayCount] = useState(0)
  const [matches, setMatches] = useState([])
  const [admirerDates, setAdmirerDates] = useState([])
  const [selectedDot, setSelectedDot] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [hintData, setHintData] = useState({ unlocked: false, hint: null, next_available_at: null })
  const [unlocking, setUnlocking] = useState(false)

  // Proximity scout — runs only while the radar is switched on. Pings the
  // (rounded) GPS once a minute; rings when an admirer is within range.
  // Locked out when location permission is denied, or when the user's
  // feelings heart is black (heart locked — no hearts, no radar).
  const [nearbyCount, setNearbyCount] = useState(0)
  const [locationDenied, setLocationDenied] = useState(false)
  const [heartLocked, setHeartLocked] = useState(false)
  const [proximityError, setProximityError] = useState('')
  const chimeRef = useRef(null)
  const pingBusy = useRef(false)
  const lastRingAt = useRef(0)

  // Reflect a blocked permission on first load so the heart shows locked.
  useEffect(() => {
    checkLocationPermission()
      .then((perm) => { if (perm === 'denied') setLocationDenied(true) })
      .catch(() => {})
    // A black feelings heart locks the radar too ("no hearts can reach you").
    getMyFeelings()
      .then((f) => { if (f?.heart_type === 'black') setHeartLocked(true) })
      .catch(() => {})
  }, [])

  const radarLocked = locationDenied || heartLocked

  const startRinging = useCallback((found) => {
    lastRingAt.current = Date.now()
    setNearbyCount(found)
    try { navigator.vibrate?.([400, 200, 400, 200, 700, 200, 400]) } catch {}
    const chime = chimeRef.current
    if (chime) {
      chime.currentTime = 0
      chime.loop = true
      chime.play().catch(() => {})
    }
  }, [])

  const stopRinging = useCallback(() => {
    setNearbyCount(0)
    chimeRef.current?.pause()
  }, [])

  const recheckPermission = useCallback(async () => {
    setProximityError('')
    const perm = await checkLocationPermission().catch(() => 'denied')
    if (perm === 'denied') {
      setLocationDenied(true)
      setProximityError('Still blocked — location permission is denied.')
    } else {
      setLocationDenied(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    let timer = null

    const doPing = async () => {
      if (pingBusy.current) return
      pingBusy.current = true
      try {
        const result = await pingMyLocation()
        if (cancelled || !result) return
        if (result.admirersNearby > 0 && Date.now() - lastRingAt.current > RING_COOLDOWN_MS) {
          startRinging(result.admirersNearby)
        }
      } catch {
        // Skipped ping (GPS/net hiccup) — retried next cycle.
      } finally {
        pingBusy.current = false
      }
    }

    const arm = async () => {
      const perm = await checkLocationPermission()
      if (cancelled) return
      if (perm === 'prompt') {
        const granted = await requestLocationPermission()
        if (cancelled) return
        if (granted === 'denied') {
          setProximityError('Radar is locked: allow location access in your phone settings, then try again.')
          setLocationDenied(true)
          setIsActive(false)
          return
        }
      } else if (perm === 'denied') {
        setProximityError('Radar is locked: allow location access in your phone settings, then try again.')
        setLocationDenied(true)
        setIsActive(false)
        return
      }
      try {
        await setProximityAlerts(true)
      } catch (err) {
        setProximityError(err.message || 'Could not enable proximity alerts.')
        return
      }
      doPing()
      timer = window.setInterval(doPing, 60_000)
    }

    if (isActive) arm()

    return () => {
      cancelled = true
      if (timer) window.clearInterval(timer)
      chimeRef.current?.pause()
      // Radar off = feature off: stops pinging and wipes the location.
      setProximityAlerts(false).catch(() => {})
      setNearbyCount(0)
    }
  }, [isActive, startRinging])

  const refreshRadar = useCallback(async () => {
    try {
      const [c, m, d, h] = await Promise.all([
        getReceivedCount(),
        getMatches(),
        getAdmirerDates(),
        getHintStatus(),
      ])
      setCount(c || 0)
      setMatches(m || [])
      setAdmirerDates(d || [])
      setHintData(h)
    } catch (err) {
      setError(err.message || 'Could not load radar data.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    refreshRadar()
  }, [refreshRadar])

  // Count-up animation logic
  useEffect(() => {
    if (!isActive) {
      setDisplayCount(0)
      return
    }
    if (displayCount < count) {
      const timer = setTimeout(() => {
        setDisplayCount(prev => prev + 1)
      }, 50)
      return () => clearTimeout(timer)
    } else if (displayCount > count) {
      setDisplayCount(count)
    }
  }, [count, displayCount, isActive])

  const toggleRadar = () => {
    // Locked out: no location permission, or the black heart says no hearts.
    if (radarLocked) return
    const next = !isActive
    setIsActive(next)
    if (next) {
      refreshRadar()
    }
  }

  const handleUnlockHint = async () => {
    if ((profile?.coins ?? 0) < HINT_COST) return alert('Not enough coins!')
    if (!confirm(`Unlock a mystery hint about an admirer for ${HINT_COST} coins? (Limit 1 per week)`)) return

    setUnlocking(true)
    try {
      const result = await unlockHint()
      setHintData(result)
      await refreshProfile()
    } catch (err) {
      alert(err.message)
    } finally {
      setUnlocking(false)
    }
  }

  const hasAdmirers = (count ?? 0) > 0
  const hasMutual = matches.length > 0
  const overflow = Math.max((count ?? 0) - MAX_DOTS, 0)
  const dots = useAdmirerDots(count ?? 0, hasMutual, admirerDates, matches)

  const handleDotClick = (e, dot) => {
    e.stopPropagation()
    if (selectedDot?.id === dot.id) {
      setSelectedDot(null)
    } else {
      setSelectedDot(dot)
    }
  }

  return (
    <div className="rdr-page" onClick={() => setSelectedDot(null)}>
      <div className="rdr-atmosphere" aria-hidden="true">
        <span className="rdr-glow rdr-glow--1" />
        <span className="rdr-glow rdr-glow--2" />
        <span className="rdr-glow rdr-glow--3" />
        <span className="rdr-grid" />
      </div>

      {/* Always mounted so the chime is ready on the first ring. */}
      <audio ref={chimeRef} src="/audio/nearby_ring.wav" preload="auto" className="rdr-audio" />

      <div className="rdr-shell">
        <section className="rdr-head">
          <p className="rdr-kicker">
            <span className="rdr-kicker-dot" aria-hidden="true" />
            Signal room
          </p>
          <h1 className="rdr-title">Radar</h1>

          <span className="rdr-pill">
            <span className="rdr-pill-heart" aria-hidden="true">💖</span>
            <span>
              {loading ? '…' : `${count ?? 0} ${(count ?? 0) === 1 ? 'admirer' : 'admirers'} total`}
            </span>
          </span>

          <p className={`rdr-status${isActive ? ' is-live' : ''}`}>
            <i aria-hidden="true" />
            {isActive ? 'Scanning for admirers…' : 'Radar is offline'}
          </p>
        </section>

        <section className="rdr-scope-card">
          <div className={`rdr-scope${isActive ? ' is-active' : ''}${radarLocked ? ' is-locked' : ''}`}>
            <span className="rdr-rings" aria-hidden="true">
              <i /><i /><i /><i />
            </span>
            <span className="rdr-cross" aria-hidden="true" />
            <span className="rdr-ticks" aria-hidden="true" />

            {isActive && (
              <>
                <span className="rdr-sweep" aria-hidden="true" />
                <span className="rdr-ping" aria-hidden="true" />
                <span className="rdr-ping rdr-ping--late" aria-hidden="true" />
              </>
            )}

            {isActive && dots.map((dot) => {
              const rad = (dot.angle * Math.PI) / 180
              const x = 50 + dot.radius * Math.cos(rad)
              const y = 50 + dot.radius * Math.sin(rad)
              const isSelected = selectedDot?.id === dot.id

              return (
                <button
                  key={dot.id}
                  type="button"
                  className={`rdr-blip${dot.isMutualDot ? ' is-mutual' : ''}${isSelected ? ' is-selected' : ''}`}
                  style={{
                    left: `${x}%`,
                    top: `${y}%`,
                    '--blip-size': `${dot.size}px`,
                    '--blip-color': dot.color,
                    '--blip-delay': `${dot.delay}s`,
                  }}
                  onClick={(e) => handleDotClick(e, dot)}
                  aria-label={
                    dot.isMutualDot
                      ? 'Mutual match — tap for details'
                      : 'Secret admirer — tap for details'
                  }
                  aria-pressed={isSelected}
                >
                  <span className="rdr-blip-dot" aria-hidden="true" />
                </button>
              )
            })}

            <button
              type="button"
              onClick={toggleRadar}
              id="radar-heart"
              className={`rdr-heart${isActive ? ' is-on' : ''}${radarLocked && !isActive ? ' is-locked' : ''}`}
              aria-pressed={isActive}
              aria-label={isActive ? 'Turn the radar off' : 'Turn the radar on'}
            >
              <span className="rdr-heart-glyph" aria-hidden="true">
                {isActive ? (hasMutual ? '💜' : '💖') : radarLocked ? '🖤' : '🤍'}
              </span>
              {radarLocked && !isActive && (
                <span className="rdr-heart-lock" aria-hidden="true">
                  <LockIcon />
                </span>
              )}
            </button>
          </div>

          <div className="rdr-readout">
            {!isActive ? (
              heartLocked ? (
                <>
                  <p className="rdr-readout-title">Your heart is locked 🖤</p>
                  <p className="rdr-readout-note">
                    No red hearts can reach you while your heart is black — the radar stays offline
                    too. Open your heart in My Feelings to sense admirers.
                  </p>
                  <Link to="/feelings" className="rdr-inline-link">
                    Open My Feelings
                  </Link>
                </>
              ) : locationDenied ? (
                <>
                  <p className="rdr-readout-title">Radar is locked</p>
                  <p className="rdr-readout-note">
                    Allow location access for Crush Counter in your phone settings, then check again
                    — without it the radar cannot sense admirers.
                  </p>
                  <button type="button" onClick={recheckPermission} className="rdr-inline-link">
                    Check permission
                  </button>
                </>
              ) : (
                <button type="button" onClick={toggleRadar} className="rdr-turnon">
                  Turn on radar
                </button>
              )
            ) : selectedDot ? (
              <div className="rdr-detail">
                <p className="rdr-detail-type">
                  {selectedDot.isMutualDot ? '💜 Mutual match' : '📍 Secret admirer'}
                </p>
                <p className="rdr-detail-date">Added on {selectedDot.dateText}</p>
              </div>
            ) : loading ? (
              <p className="rdr-readout-loading">Loading…</p>
            ) : error ? (
              <p className="rdr-readout-error">{error}</p>
            ) : (
              <>
                <p className="rdr-count">{displayCount}</p>
                <p className="rdr-readout-copy">
                  {count === 0
                    ? 'No one yet.'
                    : count === 1
                      ? 'person has a crush on you'
                      : 'people have a crush on you'}
                </p>
                {overflow > 0 && <p className="rdr-overflow">+{overflow} more not shown</p>}
              </>
            )}
          </div>
        </section>

        {/* Proximity hit — rings while the radar is on and an admirer is near */}
        {nearbyCount > 0 && (
          <section className="rdr-alert" role="status">
            <span className="rdr-alert-icon" aria-hidden="true">
              <i />
              <span>💘</span>
            </span>
            <div className="rdr-alert-copy">
              <p className="rdr-alert-title">
                {nearbyCount === 1
                  ? 'Your secret admirer is nearby!'
                  : `${nearbyCount} secret admirers are nearby!`}
              </p>
              <p className="rdr-alert-sub">Within 500 m right now — still scanning.</p>
            </div>
            <button
              type="button"
              onClick={stopRinging}
              aria-label="Stop the ring"
              className="rdr-alert-close"
            >
              ✕
            </button>
          </section>
        )}

        {proximityError && <p className="rdr-error">{proximityError}</p>}

        {/* Mystery Hint Section */}
        {hasAdmirers && (
          <section className="rdr-hint" aria-labelledby="rdr-hint-title">
            <header className="rdr-hint-head">
              <div>
                <p className="rdr-kicker">Mystery hint</p>
                <h2 id="rdr-hint-title">One clue a week</h2>
              </div>
              <span className="rdr-hint-badge">Once a week</span>
            </header>

            {hintData.unlocked ? (
              <div className="rdr-hint-revealed">
                <p className="rdr-hint-label">Your current hint</p>
                <p className="rdr-hint-quote">“{hintData.hint}”</p>
                {hintData.next_available_at && (
                  <p className="rdr-hint-next">
                    Next hint available {new Date(hintData.next_available_at).toLocaleDateString()}
                  </p>
                )}
              </div>
            ) : (
              <>
                <p className="rdr-hint-copy">
                  Unlock a mysterious detail about one of your admirers. Is it their location?
                  Their username? Find out now.
                </p>
                <div className="rdr-hint-actions">
                  <button
                    type="button"
                    onClick={handleUnlockHint}
                    disabled={unlocking || (profile?.coins ?? 0) < HINT_COST}
                    className="rdr-btn rdr-btn--gold rdr-btn--wide"
                  >
                    {unlocking ? 'Unlocking…' : `Unlock for ${HINT_COST} coins`}
                  </button>
                  <span className="rdr-hint-balance">
                    {(profile?.coins ?? 0).toLocaleString()} 🪙 in your purse
                  </span>
                </div>
                {(profile?.coins ?? 0) < HINT_COST && (
                  <p className="rdr-hint-short">
                    Need {HINT_COST - (profile?.coins ?? 0)} more coins for this clue.
                  </p>
                )}
              </>
            )}
          </section>
        )}

        <div className="rdr-actions">
          <Link to="/dashboard" className="rdr-btn rdr-btn--gold rdr-btn--wide">
            💌 Set or change your crush
          </Link>
        </div>
      </div>
    </div>
  )
}
