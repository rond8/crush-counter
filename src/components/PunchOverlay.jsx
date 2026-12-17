import { useCallback, useEffect, useRef, useState } from 'react'
import { punch, usePunchingGloves } from '../lib/game'
import { getProfileByUsername } from '../lib/profile'

// 4-frame glove sprite strip (chroma-keyed local copy of the Cloudinary
// sheet). Each frame is 280x560; the tap-to-punch box must keep the same
// 1:2 aspect so frames align and the glove is not distorted.
const SPRITE_URL = '/images/punching_gloves_sprite.png'

/**
 * PunchOverlay — a live, tap-to-punch session against another profile.
 *
 * Mount this with the id of a `punching_gloves` inventory item and the
 * target's username. It consumes the item, opens a `seconds`-long session
 * server-side, then lets the caller tap the screen (or press SPACE) to land
 * punches. Every 2 punches removes 1 fame from the target.
 *
 * When the session ends (timer runs out, the server expires it, or the user
 * presses Stop) `onClose` is called with:
 *   { started, punches, fameDealt, target, error }
 * The parent is responsible for unmounting the overlay in `onClose`.
 */
export default function PunchOverlay({
  itemId,
  targetUsername,
  target: providedTarget = null,
  seconds = 10,
  onClose,
}) {
  const [target, setTarget] = useState(providedTarget)
  const [sessionId, setSessionId] = useState(null)
  const [active, setActive] = useState(false)
  const [starting, setStarting] = useState(true)
  const [startError, setStartError] = useState('')
  const [punches, setPunches] = useState(0)
  const [fameDealt, setFameDealt] = useState(0)
  const [timeLeft, setTimeLeft] = useState(seconds)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [shake, setShake] = useState(false)
  const [spriteLoaded, setSpriteLoaded] = useState(false)

  const endedRef = useRef(false)
  const activeRef = useRef(false)
  const statsRef = useRef({ punches: 0, fameDealt: 0 })
  const startAttemptRef = useRef(null)
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  const close = useCallback(
    (started, errorMsg) => {
      if (endedRef.current) return
      endedRef.current = true
      activeRef.current = false
      setActive(false)
      onCloseRef.current?.({
        started: Boolean(started),
        punches: statsRef.current.punches,
        fameDealt: statsRef.current.fameDealt,
        target: targetUsername,
        error: errorMsg || '',
      })
    },
    [targetUsername],
  )

  // Start the punch session as soon as the overlay mounts. The RPC consumes
  // the gloves item server-side, so it must fire exactly once: the promise is
  // latched so React StrictMode's double effect-invoke reuses the first
  // attempt instead of burning two items.
  useEffect(() => {
    let cancelled = false
    setStarting(true)
    const clean = (targetUsername || '').trim().toLowerCase()
    const startKey = `${itemId || ''}:${clean}`
    if (!startAttemptRef.current || startAttemptRef.current.key !== startKey) {
      startAttemptRef.current = {
        key: startKey,
        promise: Promise.resolve().then(() => {
          if (!itemId) throw new Error('You do not own a Punching Gloves item.')
          return usePunchingGloves(itemId, clean)
        }),
      }
    }
    startAttemptRef.current.promise
      .then((session) => {
        if (cancelled) return
        setSessionId(session)
        setTimeLeft(seconds)
        setStarting(false)
        activeRef.current = true
        setActive(true)
      })
      .catch((err) => {
        startAttemptRef.current = null // allow a retry on a fresh mount
        if (cancelled) return
        setStarting(false)
        setStartError(err?.message || 'Could not start punch session.')
      })
    return () => {
      cancelled = true
    }
  }, [itemId, targetUsername, seconds])

  // Fetch the target's profile so we can show their avatar as the bag.
  useEffect(() => {
    if (providedTarget || !targetUsername) return
    let cancelled = false
    getProfileByUsername(targetUsername)
      .then((p) => {
        if (!cancelled && p) setTarget(p)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [providedTarget, targetUsername])

  // Countdown while the session is active. The updater only decrements —
  // triggering parent setState (close -> onClose) inside a state updater
  // runs during render and trips "Cannot update a component while
  // rendering a different component".
  useEffect(() => {
    if (!active) return
    const id = window.setInterval(() => {
      setTimeLeft((t) => Math.max(0, t - 1))
    }, 1000)
    return () => window.clearInterval(id)
  }, [active])

  // End the session as soon as the timer hits zero.
  useEffect(() => {
    if (active && timeLeft === 0) close(true)
  }, [active, timeLeft, close])

  const doPunch = useCallback(async () => {
    if (!activeRef.current || !sessionId || busy) return
    setBusy(true)
    setShake(true)
    window.setTimeout(() => setShake(false), 110)
    try {
      const res = await punch(sessionId)
      const nextPunches = res?.punches ?? statsRef.current.punches
      statsRef.current.punches = nextPunches
      setPunches(nextPunches)
      if (res?.this_deduction) {
        statsRef.current.fameDealt += res.this_deduction
        setFameDealt(statsRef.current.fameDealt)
      }
      if (typeof res?.remaining_seconds === 'number') {
        setTimeLeft(Math.max(0, Math.ceil(res.remaining_seconds)))
      }
      if (res?.expired) close(true)
    } catch (err) {
      const msg = err?.message || 'Punch failed.'
      setError(msg)
      if (String(msg).toLowerCase().includes('ended')) close(true)
    } finally {
      setBusy(false)
    }
  }, [sessionId, busy, close])

  // Spacebar punches on desktop/laptop.
  useEffect(() => {
    if (!active) return
    const onKeyDown = (e) => {
      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault()
        doPunch()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [active, doPunch])

  // Lock body scroll while overlay is active
  useEffect(() => {
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = ''
    }
  }, [])

  // Preload the 4-frame glove sprite.
  useEffect(() => {
    const img = new Image()
    img.onload = () => setSpriteLoaded(true)
    img.onerror = () => setSpriteLoaded(false)
    img.src = SPRITE_URL
  }, [])

  const displayName = target?.username || targetUsername || ''
  const initial = (displayName || '?').charAt(0).toUpperCase()

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black/90 backdrop-blur-sm p-4 sm:p-8 overflow-y-auto"
    >
      {/* Tap anywhere on the backdrop to punch */}
      <div className="absolute inset-0" onClick={doPunch} aria-hidden="true" />

      <div className="relative z-10 w-full max-w-sm max-h-[90vh] overflow-y-auto my-auto flex flex-col items-center">
        {startError ? (
          <div className="card p-6 text-center space-y-4 border border-white/10 bg-midnight/95">
            <div className="text-4xl">🥊</div>
            <h3 className="text-lg font-display text-ink">Punching Gloves</h3>
            <p className="text-sm text-heart-red font-semibold">{startError}</p>
            <button
              type="button"
              onClick={() => close(false, startError)}
              className="btn-primary w-full !py-2.5 text-sm font-semibold"
            >
              Close
            </button>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-4" onClick={doPunch}>
            {/* Header */}
            <div className="flex flex-col items-center">
              <div className="text-heart-red text-2xl font-black uppercase tracking-wider">Punching</div>
              <div className="text-ink text-lg font-black">@{displayName}</div>
            </div>

            {/* Timer */}
            <div className="flex flex-col items-center">
              <div className="text-heart-red text-5xl font-black font-mono tabular-nums leading-none">
                {timeLeft}
              </div>
              <div className="text-[10px] text-muted uppercase tracking-widest mt-1">seconds left</div>
            </div>

            {/* Target profile as punching bag */}
            <div
              className="relative w-44 h-44 sm:w-48 sm:h-48 flex flex-col items-center justify-center"
              style={{ animation: shake ? 'punchBagShake 0.11s' : 'none' }}
            >
              <div className="w-full h-full rounded-full border-4 border-heart-red/60 bg-white/10 shadow-[0_0_50px_rgba(239,68,68,0.6)] overflow-hidden flex items-center justify-center relative">
                {target?.avatar_url ? (
                  <img
                    src={target.avatar_url}
                    alt={`@${displayName} punching bag`}
                    className="w-full h-full object-cover"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none'
                    }}
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-heart-purple/20 text-heart-purple text-7xl font-bold">
                    {initial}
                  </div>
                )}
                {/* Bag bottom strap */}
                <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-12 h-2.5 rounded-full bg-heart-red/90" />
              </div>
              <div className="absolute -top-7 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1 z-20 whitespace-nowrap">
                <span className="text-[10px] font-black text-heart-red uppercase tracking-wider bg-white/90 px-2.5 py-0.5 rounded-full shadow-sm">
                  PUNCHING BAG
                </span>
                <span className="text-[11px] font-black text-ink bg-white/90 px-2.5 py-0.5 rounded-full shadow-sm">
                  {punches} click{punches === 1 ? '' : 's'} recorded
                </span>
              </div>
            </div>

            {/* Fame dealt */}
            <div className="text-heart-red text-xl font-black">-{fameDealt} fame</div>

            {/* 4-frame glove sprite — tap to punch */}
            <div
              className="relative w-20 h-40 cursor-pointer select-none active:scale-95 transition-transform"
              onClick={doPunch}
              title="Punch!"
            >
              {spriteLoaded ? (
                <div
                  className="absolute inset-0"
                  style={{
                    backgroundImage: `url('${SPRITE_URL}')`,
                    backgroundSize: '400% 100%',
                    backgroundRepeat: 'no-repeat',
                    animation: 'punchSprite 0.36s linear infinite',
                  }}
                />
              ) : (
                <div className="absolute inset-0 flex items-center justify-center text-6xl">🥊</div>
              )}
              {busy ? (
                <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-[10px] font-black text-ink bg-white/90 rounded-full px-2 py-0.5">
                  …
                </span>
              ) : null}
            </div>

            {/* Controls */}
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  close(true)
                }}
                className="btn-ghost !px-4 !py-2 text-xs"
              >
                Stop
              </button>
              <span className="text-[10px] text-muted">Tap screen or press SPACE</span>
            </div>

            {starting && <p className="text-[10px] text-muted">Starting…</p>}
            {error && <p className="text-xs text-heart-red font-bold text-center">{error}</p>}
          </div>
        )}
      </div>
    </div>
  )
}
