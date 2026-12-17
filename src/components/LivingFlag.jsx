import { useEffect, useMemo, useRef, useState } from 'react'
import {
  FLAG_VISUALS,
  clampFlagScore,
  getFlagBlend,
  getFlagTier,
  flagScoreLabel,
} from '../lib/flags'

const CACHE_PREFIX = 'crushcounter:living-flag:'

function cacheKey(userId) {
  return `${CACHE_PREFIX}${userId || 'me'}`
}

function readCachedScore(userId, fallback) {
  try {
    const raw = window.localStorage.getItem(cacheKey(userId))
    if (raw == null) return fallback
    const n = Number(raw)
    return Number.isFinite(n) ? clampFlagScore(n) : fallback
  } catch {
    return fallback
  }
}

function writeCachedScore(userId, score) {
  try {
    window.localStorage.setItem(cacheKey(userId), String(Math.round(score)))
  } catch {
    // Private mode / storage disabled — animation still works.
  }
}

function prefersReducedMotion() {
  try {
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  } catch {
    return false
  }
}

/**
 * The Living Flag.
 *
 * On mount it reads the last score this device saw for this user and
 * linearly animates (LERP) from that score to the live score over
 * 2000 ms. The flag itself is two crossfading tiers (so 75 reads as
 * half_green + full_green), with a slow waving cloth and a sparkle
 * burst when it turns FULL GREEN.
 */
export default function LivingFlag({
  score = 50,
  userId,
  size = 'lg',
  animate = true,
  className = '',
}) {
  const target = clampFlagScore(score)
  const [displayScore, setDisplayScore] = useState(() => {
    const cached = readCachedScore(userId, 50)
    return animate ? cached : target
  })
  const [burst, setBurst] = useState(false)
  const displayRef = useRef(displayScore)
  const burstTimer = useRef(null)
  const rafRef = useRef(null)

  const sparkles = useMemo(
    () =>
      Array.from({ length: 16 }, (_, i) => ({
        id: i,
        x: `${6 + ((i * 37) % 88)}%`,
        drift: `${((i % 5) - 2) * 22}px`,
        delay: `${(i % 7) * 0.09}s`,
        scale: 0.6 + ((i * 13) % 9) / 10,
      })),
    []
  )

  useEffect(() => {
    const from = displayRef.current
    const to = target
    const reduced = prefersReducedMotion()
    const duration = animate && !reduced ? 2000 : 0

    if (duration === 0 || Math.abs(to - from) < 0.01) {
      displayRef.current = to
      setDisplayScore(to)
      writeCachedScore(userId, to)
      return
    }

    const fromTier = getFlagTier(from)
    const toTier = getFlagTier(to)
    if (toTier.key === 'full_green' && fromTier.key !== 'full_green') {
      setBurst(true)
      clearTimeout(burstTimer.current)
      burstTimer.current = setTimeout(() => setBurst(false), 3200)
    }

    const startedAt = performance.now()

    const tick = (now) => {
      const t = Math.min(1, (now - startedAt) / duration)
      const value = from + (to - from) * t
      displayRef.current = value
      setDisplayScore(value)

      if (t < 1) {
        rafRef.current = requestAnimationFrame(tick)
      } else {
        displayRef.current = to
        setDisplayScore(to)
        writeCachedScore(userId, to)
      }
    }

    rafRef.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafRef.current)
  }, [target, userId, animate])

  useEffect(() => {
    return () => clearTimeout(burstTimer.current)
  }, [])

  const tier = getFlagTier(displayScore)
  const blend = getFlagBlend(displayScore)
  const baseVisual = FLAG_VISUALS[blend.base] || FLAG_VISUALS.neutral
  const nextVisual = FLAG_VISUALS[blend.next] || baseVisual
  const fullGreen = tier.key === 'full_green'

  return (
    <div
      className={`living-flag living-flag--${size} ${fullGreen ? 'is-full-green' : ''} ${className}`}
      role="img"
      aria-label={`Living flag at ${flagScoreLabel(displayScore)} (${tier.name})`}
    >
      <span className="living-flag__pole" aria-hidden="true" />
      <div className="living-flag__stage">
        <div
          className="living-flag__cloth"
          style={{ '--flag-glow': baseVisual.glow || 'rgba(255,255,255,0.25)' }}
        >
          <div className="living-flag__layer" style={{ background: baseVisual.gradient }} />
          <div
            className="living-flag__layer"
            style={{ background: nextVisual.gradient, opacity: blend.weight }}
          />
          <div className="living-flag__sheen" aria-hidden="true" />
          {fullGreen && <span className="living-flag__emblem" aria-hidden="true">✦</span>}
        </div>

        {burst && (
          <div className="living-flag__sparkles" aria-hidden="true">
            {sparkles.map((s) => (
              <span
                key={s.id}
                style={{
                  '--x': s.x,
                  '--drift': s.drift,
                  '--delay': s.delay,
                  '--scale': s.scale,
                }}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
