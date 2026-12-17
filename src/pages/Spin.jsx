import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { spinWheel } from '../lib/game'
import { ITEM_INFO } from '../lib/items'
import { watchRewardedAd } from '../lib/ads'
import './Spin.css'

const SPIN_COST = 10

// Wheel items without handshake (includes pet items + coins).
// Ordered so neighbouring sectors never share a rarity colour.
const WHEEL_ORDER = [
  'fire',
  'star',
  'clover',
  'mirror',
  'sword',
  'arrow',
  'magnet',
  'shield',
  'lighter',
  'spear',
  'pettreat',
  'petmedicine',
  'pettoy',
  'punching_gloves',
  'coins',
]

const RARITY = {
  1: { label: 'Common', color: '#9AA6B8' },
  2: { label: 'Rare', color: '#5AA9FF' },
  3: { label: 'Epic', color: '#B57BFF' },
  4: { label: 'Legendary', color: '#F5B84C' },
  5: { label: 'Mythic', color: '#FF5C7A' },
}

const ITEM_RARITY = {
  fire: 2,
  star: 5,
  clover: 1,
  mirror: 4,
  sword: 3,
  shield: 3,
  magnet: 4,
  arrow: 2,
  lighter: 2,
  spear: 5,
  pettreat: 1,
  pettoy: 1,
  petmedicine: 3,
  punching_gloves: 4,
  coins: 2,
}

const ITEMS = {
  ...ITEM_INFO,
  coins: {
    icon: '/images/items/coins.png',
    name: '+3 Coins',
    tagline: 'Straight to your balance — nothing to use later.',
  },
}

const REDUCED_MOTION =
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

const SPIN_MS = REDUCED_MOTION ? 500 : 4200

// Deterministic confetti burst around the reward card.
const SPARKS = Array.from({ length: 14 }, (_, index) => ({
  angle: index * 25 + (index % 3) * 9,
  distance: 90 + (index % 4) * 24,
  delay: (index % 5) * 55,
}))

function rarityOf(key) {
  return RARITY[ITEM_RARITY[key] ?? 1]
}

function polarToCartesian(cx, cy, radius, angleInDegrees) {
  const angleInRadians = ((angleInDegrees - 90) * Math.PI) / 180.0
  return {
    x: cx + radius * Math.cos(angleInRadians),
    y: cy + radius * Math.sin(angleInRadians),
  }
}

function describeSector(cx, cy, radius, startAngle, endAngle) {
  const start = polarToCartesian(cx, cy, radius, endAngle)
  const end = polarToCartesian(cx, cy, radius, startAngle)
  const largeArcFlag = endAngle - startAngle <= 180 ? 0 : 1
  return `M ${cx} ${cy} L ${start.x} ${start.y} A ${radius} ${radius} 0 ${largeArcFlag} 0 ${end.x} ${end.y} Z`
}

function getSectorRotation(type) {
  const total = WHEEL_ORDER.length
  const index = WHEEL_ORDER.indexOf(type)
  const sliceAngle = 360 / total
  const targetCenter = index * sliceAngle + sliceAngle / 2
  return 360 - targetCenter
}

function Wheel({ rotation, spinning }) {
  const center = 200
  const radius = 166
  const sliceAngle = 360 / WHEEL_ORDER.length
  const ticks = Array.from({ length: 60 }, (_, index) => index * 6)
  const studs = WHEEL_ORDER.map((_, index) => index * sliceAngle)

  return (
    <svg viewBox="0 0 400 400" className="spin-wheel-svg" aria-hidden="true">
      <defs>
        <radialGradient id="spin-wheel-shade" cx="50%" cy="44%" r="54%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.1" />
          <stop offset="40%" stopColor="#ffffff" stopOpacity="0.015" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0.5" />
        </radialGradient>
        <linearGradient id="spin-icon-glass" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.3" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0.09" />
        </linearGradient>
        <linearGradient id="spin-wheel-gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#f8e7b6" />
          <stop offset="45%" stopColor="#e9c97e" />
          <stop offset="100%" stopColor="#a8752a" />
        </linearGradient>
        <radialGradient id="spin-wheel-plate" cx="50%" cy="34%" r="72%">
          <stop offset="0%" stopColor="#171227" />
          <stop offset="62%" stopColor="#0c0a17" />
          <stop offset="100%" stopColor="#07060d" />
        </radialGradient>
      </defs>

      {/* Static gilded rim */}
      <circle cx={center} cy={center} r="197" fill="url(#spin-wheel-plate)" />
      <circle cx={center} cy={center} r="194" fill="none" stroke="url(#spin-wheel-gold)" strokeOpacity="0.55" strokeWidth="1.5" />
      <circle cx={center} cy={center} r="189" fill="none" stroke="rgba(233,201,126,0.16)" strokeWidth="1" />

      <g className="spin-wheel-ticks">
        {ticks.map((angle) => {
          const major = angle % 24 === 0
          const inner = polarToCartesian(center, center, 172, angle)
          const outer = polarToCartesian(center, center, major ? 184 : 179, angle)
          return (
            <line
              key={angle}
              x1={inner.x}
              y1={inner.y}
              x2={outer.x}
              y2={outer.y}
              stroke={major ? '#e9c97e' : 'rgba(233,201,126,0.32)'}
              strokeWidth={major ? 1.8 : 1}
            />
          )
        })}
        {studs.map((angle) => {
          const point = polarToCartesian(center, center, 190.5, angle)
          return (
            <circle
              key={`stud-${angle}`}
              cx={point.x}
              cy={point.y}
              r="2.6"
              fill="url(#spin-wheel-gold)"
              stroke="rgba(10,8,16,0.8)"
              strokeWidth="1"
            />
          )
        })}
      </g>

      {/* Rotating wheel */}
      <g
        className={`spin-wheel-rotor${spinning ? ' is-spinning' : ''}`}
        style={{
          transform: `rotate(${rotation}deg)`,
          transformOrigin: '200px 200px',
          transition: spinning
            ? `transform ${SPIN_MS}ms cubic-bezier(0.16, 0.84, 0.28, 1)`
            : 'none',
        }}
      >
        <circle cx={center} cy={center} r={radius} fill="#0d0b18" />

        {WHEEL_ORDER.map((itemType, index) => {
          const startAngle = index * sliceAngle
          const endAngle = startAngle + sliceAngle
          const meta = rarityOf(itemType)
          return (
            <path
              key={`sector-${itemType}`}
              d={describeSector(center, center, radius, startAngle, endAngle)}
              fill={meta.color}
              fillOpacity={index % 2 === 0 ? 0.17 : 0.11}
              stroke="rgba(240,214,160,0.2)"
              strokeWidth="1"
            />
          )
        })}

        <circle cx={center} cy={center} r={radius} fill="url(#spin-wheel-shade)" />

        {WHEEL_ORDER.map((itemType, index) => {
          const meta = rarityOf(itemType)
          const midAngle = index * sliceAngle + sliceAngle / 2
          const labelPos = polarToCartesian(center, center, 112, midAngle)
          const icon = ITEMS[itemType]?.icon
          return (
            <g
              key={`label-${itemType}`}
              transform={`translate(${labelPos.x} ${labelPos.y}) rotate(${midAngle})`}
            >
              <circle r="21" fill="none" stroke={meta.color} strokeOpacity="0.24" strokeWidth="1" />
              <circle r="17.5" fill="url(#spin-icon-glass)" stroke={meta.color} strokeOpacity="0.6" strokeWidth="1.2" />
              <image href={icon} x="-13" y="-13" width="26" height="26" preserveAspectRatio="xMidYMid meet" />
            </g>
          )
        })}
      </g>

      <circle cx={center} cy={center} r={radius} fill="none" stroke="url(#spin-wheel-gold)" strokeOpacity="0.5" strokeWidth="1.5" />
    </svg>
  )
}

function Pointer() {
  return (
    <svg viewBox="0 0 48 64" className="spin-pointer" aria-hidden="true">
      <defs>
        <linearGradient id="spin-pointer-gold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff0c4" />
          <stop offset="45%" stopColor="#e9c97e" />
          <stop offset="100%" stopColor="#a8752a" />
        </linearGradient>
      </defs>
      <path
        d="M24 62 L4 20 A20 20 0 1 1 44 20 Z"
        fill="url(#spin-pointer-gold)"
        stroke="#2b1c07"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <circle cx="24" cy="21" r="7.5" fill="#160f05" stroke="#f8e7b6" strokeWidth="2" />
      <circle cx="24" cy="21" r="2.6" fill="#f6dda2" />
    </svg>
  )
}

export default function Spin() {
  const { profile, refreshProfile } = useAuth()
  const isVerified = Boolean(profile?.is_verified)
  const hasPremium = Boolean(profile?.premium_unlocked) || (profile?.fame ?? 0) >= 5000

  const [spinning, setSpinning] = useState(false)
  const [wheelRotation, setWheelRotation] = useState(0)
  const [result, setResult] = useState(null)
  const [reveal, setReveal] = useState(null)
  const [error, setError] = useState('')

  const [watchingAd, setWatchingAd] = useState(false)
  const [adError, setAdError] = useState('')
  const [adSuccess, setAdSuccess] = useState('')

  const spinTimer = useRef(null)
  const collectRef = useRef(null)
  // State updates are async, so a fast double-tap can slip past `spinning`.
  // This ref blocks the second request before it ever leaves the browser.
  const spinLockRef = useRef(false)

  const freeSpins = Number(profile?.ad_free_spins ?? 0)
  const coinBalance = Number(profile?.coins ?? 0)
  const canSpin = freeSpins > 0 || coinBalance >= SPIN_COST
  const isButtonDisabled = spinning || !canSpin

  const dropMeta = result ? rarityOf(result.item_type) : RARITY[2]

  useEffect(() => () => {
    if (spinTimer.current) clearTimeout(spinTimer.current)
    spinLockRef.current = false
  }, [])

  // Entering the page with a wallet cached from another tab or an earlier
  // session can offer a spin the server will reject. Pull the real balance
  // once on mount. The ref keeps profile updates from re-running the effect.
  const didSyncWallet = useRef(false)
  useEffect(() => {
    if (didSyncWallet.current) return
    didSyncWallet.current = true
    refreshProfile().catch(() => {})
  }, [refreshProfile])

  useEffect(() => {
    if (!reveal) return undefined

    collectRef.current?.focus()
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const onKeyDown = (event) => {
      if (event.key === 'Escape') setReveal(null)
    }
    window.addEventListener('keydown', onKeyDown)

    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [reveal])

  const handleSpin = async () => {
    if (spinLockRef.current || spinning) return

    if (!canSpin) {
      setError('Not enough coins — watch a bonus ad or come back tomorrow.')
      return
    }

    spinLockRef.current = true
    setError('')
    setReveal(null)
    setSpinning(true)

    try {
      const spinResult = await spinWheel()

      // The RPC returns a null item (with HTTP 200) when the purse is empty,
      // so an expected "can't afford it" turn never shows up as a failed
      // request in the console.
      if (spinResult && !spinResult.item_type) {
        setSpinning(false)
        setError('Not enough coins — watch a bonus ad or come back tomorrow.')
        try {
          await refreshProfile()
        } finally {
          spinLockRef.current = false
        }
        return
      }

      if (!spinResult?.item_type || !ITEMS[spinResult.item_type]) {
        throw new Error('The wheel came back empty. Please try again.')
      }

      // Sync the wallet while the wheel turns. If the balance was stale,
      // the next click won't offer a turn the server will reject.
      refreshProfile().catch(() => {})

      const targetRotation = getSectorRotation(spinResult.item_type)
      const baseRotation = wheelRotation - (wheelRotation % 360)
      setWheelRotation(baseRotation + 1440 + targetRotation)

      if (spinTimer.current) clearTimeout(spinTimer.current)
      spinTimer.current = setTimeout(async () => {
        spinTimer.current = null
        spinLockRef.current = false
        setSpinning(false)
        setResult(spinResult)
        setReveal(spinResult)
        try {
          await refreshProfile()
        } catch {
          // A failed profile refresh shouldn't hide the prize.
        }
      }, SPIN_MS)
    } catch (err) {
      setSpinning(false)

      const message = String(err?.message || '')
      if (/not enough coins/i.test(message)) {
        setError('Not enough coins — watch a bonus ad or come back tomorrow.')
      } else if (/not authenticated|jwt|session/i.test(message)) {
        setError('Your session expired. Please sign in again.')
      } else if (/check constraint|inventory_items/i.test(message)) {
        setError('The wheel hit a snag while storing your prize. Please try again.')
      } else {
        setError(message || 'Could not spin right now.')
      }

      // A rejected spin is usually a stale balance or free-spin count.
      // Refresh it so the button reflects what the server actually knows.
      try {
        await refreshProfile()
      } catch {
        // Keep the error we already showed.
      } finally {
        spinLockRef.current = false
      }
    }
  }

  const handleWatchAd = async (rewardType) => {
    if (watchingAd) return

    setAdError('')
    setAdSuccess('')
    setWatchingAd(true)
    try {
      await watchRewardedAd(rewardType)
      setAdSuccess(rewardType === 'coins' ? '🎬 +5 coins added to your purse.' : '🎬 +1 free spin ready to use.')
      await refreshProfile()
    } catch (err) {
      setAdError(err?.message || 'Could not complete that ad.')
    } finally {
      setWatchingAd(false)
    }
  }

  const statusText = spinning
    ? 'The wheel is turning'
    : reveal
      ? 'The wheel has spoken'
      : canSpin
        ? 'The wheel is listening'
        : 'Out of coins'

  const statusTone = spinning ? 'is-spinning' : !canSpin ? 'is-empty' : 'is-ready'

  return (
    <div className="spin-shell">
      <div className="spin-page">
        <header className="spin-header">
          <div className="spin-header-copy">
            <p className="spin-kicker">
              Crush Counter <span>//</span> Fortune
            </p>
            <h1 className="spin-title">Wheel of Hearts</h1>
            <p className="spin-sub">
              Fifteen fates on the rim. Ten coins a turn — free spins from ads are spent first.
            </p>
          </div>

          <div className="spin-wallet">
            <div className="spin-purse">
              <span className="spin-purse-icon" aria-hidden="true">🪙</span>
              <div>
                <b>{Number(profile?.coins ?? 0).toLocaleString()}</b>
                <span>Coins</span>
              </div>
            </div>
            <div className="spin-purse">
              <span className="spin-purse-icon" aria-hidden="true">🌟</span>
              <div>
                <b>{Number(profile?.fame ?? 0).toLocaleString()}</b>
                <span>Fame</span>
              </div>
            </div>
            {freeSpins > 0 && (
              <div className="spin-purse is-free">
                <span className="spin-purse-icon" aria-hidden="true">🎬</span>
                <div>
                  <b>{freeSpins}</b>
                  <span>Free spin{freeSpins === 1 ? '' : 's'}</span>
                </div>
              </div>
            )}
          </div>
        </header>

        <div className="spin-layout">
          <section className={`spin-stage${spinning ? ' is-spinning' : ''}`} aria-label="Wheel of Hearts">
            <div className="spin-stage-head">
              <p className={`spin-status ${statusTone}`} aria-live="polite">
                <span className="spin-status-dot" aria-hidden="true" />
                {statusText}
              </p>
              <p className="spin-stage-cost">
                {freeSpins > 0 ? `${freeSpins} free` : `${SPIN_COST} coins`}
                <span>/ turn</span>
              </p>
            </div>

            <div
              className="spin-wheel-wrap"
              role="img"
              aria-label={`Wheel of Hearts with ${WHEEL_ORDER.length} possible prizes`}
            >
              <span className="spin-wheel-aura" aria-hidden="true" />
              <span className="spin-wheel-ring" aria-hidden="true" />
              <Wheel rotation={wheelRotation} spinning={spinning} />
              <span className="spin-wheel-gloss" aria-hidden="true" />
              <div className="spin-pointer-slot">
                <Pointer />
              </div>
              <div className="spin-hub" aria-hidden="true">
                <div className="spin-hub-core">
                  <span>♥</span>
                </div>
              </div>
            </div>

            <div className="spin-controls">
              <button
                type="button"
                className="spin-cta"
                onClick={handleSpin}
                disabled={isButtonDisabled}
              >
                <span>{spinning ? 'The wheel turns…' : freeSpins > 0 ? 'Use a free spin' : 'Spin the wheel'}</span>
                <span className="spin-cta-cost">
                  {spinning ? '···' : freeSpins > 0 ? 'FREE' : `🪙 ${SPIN_COST}`}
                </span>
              </button>

              {!spinning && !canSpin && (
                <p className="spin-note is-warning">
                  Out of coins — grab a bonus below or come back tomorrow for your daily coins.
                </p>
              )}
              {!spinning && canSpin && freeSpins > 0 && (
                <p className="spin-note">Your free spin is used before any coins.</p>
              )}
              {error && <p className="spin-error" role="alert">{error}</p>}

              {(isVerified || hasPremium) && (
                <div className="spin-perks">
                  {isVerified && (
                    <span className="spin-perk is-verified">
                      <span aria-hidden="true">✦</span> Verified shimmer
                    </span>
                  )}
                  {hasPremium && (
                    <span className="spin-perk is-premium">
                      <span aria-hidden="true">♛</span> Premium — ad-free
                    </span>
                  )}
                </div>
              )}
            </div>
          </section>

          <aside className="spin-rail">
            <section
              className="spin-card spin-drop"
              style={{ '--r-color': dropMeta.color }}
              aria-live="polite"
            >
              <div className="spin-card-head">
                <p className="spin-card-kicker">Latest drop</p>
                {result && <span className="spin-rarity">{dropMeta.label}</span>}
              </div>

              {result ? (
                <div className="spin-drop-body">
                  <div className="spin-drop-art">
                    <img src={ITEMS[result.item_type]?.icon} alt="" />
                  </div>
                  <div className="spin-drop-copy">
                    <h2>{ITEMS[result.item_type]?.name}</h2>
                    <p>{ITEMS[result.item_type]?.tagline}</p>
                  </div>
                </div>
              ) : (
                <div className="spin-drop-empty">
                  <span aria-hidden="true">✦</span>
                  <p>No drop yet. Give the gold ring a turn.</p>
                </div>
              )}
            </section>

            <section className="spin-card spin-bonus">
              <div className="spin-card-head">
                <p className="spin-card-kicker">Bonus drops</p>
                <span className="spin-card-tag">Ads</span>
              </div>

              {hasPremium ? (
                <div className="spin-bonus-premium">
                  <p>
                    <span aria-hidden="true">♛</span> Premium members skip ads entirely — your extra spins are already ad-free.
                  </p>
                </div>
              ) : (
                <>
                  <p className="spin-bonus-copy">A short ad, a small fortune. Choose one.</p>
                  <div className="spin-ad-actions">
                    <button
                      type="button"
                      className="spin-ad-btn"
                      onClick={() => handleWatchAd('coins')}
                      disabled={watchingAd}
                    >
                      <span aria-hidden="true">🪙</span>
                      <b>+5 coins</b>
                      <small>Watch ad</small>
                    </button>
                    <button
                      type="button"
                      className="spin-ad-btn is-ghost"
                      onClick={() => handleWatchAd('spin')}
                      disabled={watchingAd}
                    >
                      <span aria-hidden="true">🎡</span>
                      <b>Free spin</b>
                      <small>Watch ad</small>
                    </button>
                  </div>
                  {watchingAd && <p className="spin-ad-note">Loading ad…</p>}
                </>
              )}

              {adError && <p className="spin-ad-error" role="alert">{adError}</p>}
              {adSuccess && <p className="spin-ad-success">{adSuccess}</p>}
            </section>

            <section className="spin-card spin-fates">
              <div className="spin-card-head">
                <p className="spin-card-kicker">On the rim</p>
                <span className="spin-card-tag">{WHEEL_ORDER.length} fates</span>
              </div>

              <p className="spin-fates-copy">Every sector is a prize you can land on.</p>

              <ul className="spin-fate-list">
                {WHEEL_ORDER.map((key) => {
                  const item = ITEMS[key]
                  const meta = rarityOf(key)
                  if (!item) return null
                  return (
                    <li key={key} className="spin-fate" style={{ '--r-color': meta.color }}>
                      <span className="spin-fate-icon">
                        <img src={item.icon} alt="" />
                      </span>
                      <span className="spin-fate-name">{item.name}</span>
                      <span className="spin-fate-rarity">{meta.label}</span>
                    </li>
                  )
                })}
              </ul>
            </section>

            <Link to="/inventory" className="spin-inventory">
              <span className="spin-inventory-icon" aria-hidden="true">🎒</span>
              <span className="spin-inventory-copy">
                <b>Your armory</b>
                <small>Use, gift, or sell what you win.</small>
              </span>
              <span className="spin-inventory-arrow" aria-hidden="true">→</span>
            </Link>
          </aside>
        </div>
      </div>

      {reveal &&
        createPortal(
          <div
            className="spin-scrim"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setReveal(null)
            }}
          >
          <div
            className="spin-reveal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="spin-reveal-title"
            style={{ '--r-color': rarityOf(reveal.item_type).color }}
            tabIndex={-1}
            ref={collectRef}
          >
            <span className="spin-reveal-rays" aria-hidden="true" />
            {SPARKS.map((spark, index) => (
              <span
                key={index}
                className="spin-spark"
                aria-hidden="true"
                style={{
                  '--spark-angle': `${spark.angle}deg`,
                  '--spark-distance': `${spark.distance}px`,
                  '--spark-delay': `${spark.delay}ms`,
                }}
              />
            ))}

            <button
              type="button"
              className="spin-reveal-close"
              onClick={() => setReveal(null)}
              aria-label="Close reward"
            >
              ×
            </button>

            <p className="spin-reveal-kicker">The wheel has spoken</p>
            <span className="spin-reveal-rarity">{rarityOf(reveal.item_type).label}</span>

            <div className="spin-reveal-art">
              <span className="spin-reveal-halo" aria-hidden="true" />
              <img src={ITEMS[reveal.item_type]?.icon} alt="" />
            </div>

            <h2 id="spin-reveal-title">{ITEMS[reveal.item_type]?.name}</h2>
            <p className="spin-reveal-copy">{ITEMS[reveal.item_type]?.tagline}</p>

            <p className="spin-reveal-foot">
              {reveal.item_type === 'coins' ? 'Added to your purse' : 'Added to your armory'}
              {typeof reveal.new_balance === 'number' && (
                <span> · {Number(reveal.new_balance).toLocaleString()} coins left</span>
              )}
            </p>

            <button
              type="button"
              className="spin-btn-gold"
              onClick={() => setReveal(null)}
            >
              Collect
            </button>

            {(isVerified || hasPremium) && (
              <p className="spin-reveal-perk">
                {isVerified ? '✦ Verified shimmer made that reveal brighter.' : '♛ Premium spin — faster reveal.'}
              </p>
            )}
          </div>
        </div>,
          document.body,
        )}
    </div>
  )
}
