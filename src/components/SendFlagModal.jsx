import { useEffect, useMemo, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { FLAG_COST, FLAG_TAGS, getFlagUsage, sendFlag } from '../lib/flags'
import { watchRewardedAd } from '../lib/ads'

/**
 * Send a Green or Red Flag. Only predefined tags exist (no free text),
 * one anonymous toggle, and the server enforces the daily free limit,
 * coin cost, 72-hour cooldown, and Red Flag shield/ad requirement.
 */
export default function SendFlagModal({ target, onClose, onSent }) {
  const [type, setType] = useState('green')
  const [tag, setTag] = useState(FLAG_TAGS.green[3].id)
  const [anonymous, setAnonymous] = useState(true)
  const [usage, setUsage] = useState(null)
  const [loadingUsage, setLoadingUsage] = useState(true)
  const [sending, setSending] = useState(false)
  const [adBusy, setAdBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)

  const tags = useMemo(() => FLAG_TAGS[type], [type])

  const loadUsage = async () => {
    try {
      const next = await getFlagUsage()
      setUsage(next)
    } catch {
      // usage is only a hint — the server is the source of truth
    } finally {
      setLoadingUsage(false)
    }
  }

  useEffect(() => {
    loadUsage()
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = ''
    }
  }, [])

  const changeType = (nextType) => {
    setType(nextType)
    setTag(FLAG_TAGS[nextType][0].id)
    setError('')
  }

  const freeUsed = type === 'green' ? usage?.greenFreeUsed : usage?.redFreeUsed
  const cost = freeUsed ? FLAG_COST : 0
  const canAfford = !cost || (usage?.coins ?? 0) >= cost
  const shieldAvailable = (usage?.shieldCount ?? 0) > 0
  const adCreditAvailable = (usage?.adCredits ?? 0) > 0
  const needsAd = type === 'red' && !shieldAvailable && !adCreditAvailable
  const useAdCredit = type === 'red' && !shieldAvailable && adCreditAvailable

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!target?.id) {
      setError('That profile is missing an id. Please reload the page.')
      return
    }
    if (!canAfford) {
      setError(`This flag costs ${FLAG_COST} coins, but you only have ${usage?.coins ?? 0}.`)
      return
    }

    setError('')
    setSending(true)
    try {
      if (needsAd) {
        if (!Capacitor.isNativePlatform()) {
          setError('A Red Flag needs a Shield from the shop, or a rewarded ad in the installed app.')
          return
        }
        setAdBusy(true)
        await watchRewardedAd('flag')
        setAdBusy(false)
      }

      const sent = await sendFlag({
        receiverId: target.id,
        type,
        tag,
        isAnonymous: anonymous,
        useAd: needsAd || useAdCredit,
      })

      setResult(sent)
      await loadUsage()
      onSent?.(sent)
    } catch (err) {
      setError(err.message || 'Could not send that flag.')
    } finally {
      setAdBusy(false)
      setSending(false)
    }
  }

  const busy = sending || adBusy
  const submitLabel = adBusy
    ? 'Waiting for ad…'
    : sending
      ? 'Sending…'
      : needsAd
        ? 'Watch ad & send Red Flag'
        : `Send ${type === 'green' ? 'Green' : 'Red'} Flag`

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm overflow-y-auto" onClick={onClose}>
      <div
        className="card w-full max-w-md p-6 space-y-5 max-h-[90vh] overflow-y-auto my-auto border border-white/10 bg-midnight-surface/95 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {result ? (
          <div className="text-center space-y-4 py-2">
            <div className="text-5xl">{result.score_delta > 0 ? '💚' : '🚩'}</div>
            <h2 className="font-display text-xl text-ink">
              {type === 'green' ? 'Green Flag sent!' : 'Red Flag sent'}
            </h2>
            <p className="text-sm text-muted">
              @{target?.username} is now at{' '}
              <span className="font-bold text-ink">{result.new_score}% Green Flag</span>.
            </p>
            <p className="text-xs text-muted">
              {result.used_shield
                ? 'A Shield was used for this Red Flag.'
                : result.used_ad
                  ? 'Rewarded ad used for this Red Flag.'
                  : result.used_free
                    ? 'This was your free flag for today.'
                    : `${result.cost} coins spent.`}
            </p>
            <button type="button" onClick={onClose} className="btn-primary w-full !py-2.5 text-sm font-semibold">
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-xl text-ink">Flag @{target?.username}</h2>
                <p className="text-xs text-muted mt-1">
                  Reputation only. Choose one tag, no free text.
                </p>
              </div>
              <button type="button" onClick={onClose} className="text-muted hover:text-ink text-2xl leading-none">
                ×
              </button>
            </div>

            {/* Type selector */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => changeType('green')}
                className={`rounded-2xl border p-3 text-left transition-all ${
                  type === 'green'
                    ? 'border-emerald-400/60 bg-emerald-400/10 ring-1 ring-emerald-400/40'
                    : 'border-white/10 bg-white/[0.02] hover:bg-white/[0.05]'
                }`}
              >
                <span className="text-xl">💚</span>
                <p className="text-sm font-bold text-ink mt-1">Green Flag</p>
                <p className="text-[10px] text-muted">+2 score</p>
              </button>
              <button
                type="button"
                onClick={() => changeType('red')}
                className={`rounded-2xl border p-3 text-left transition-all ${
                  type === 'red'
                    ? 'border-rose-400/60 bg-rose-400/10 ring-1 ring-rose-400/40'
                    : 'border-white/10 bg-white/[0.02] hover:bg-white/[0.05]'
                }`}
              >
                <span className="text-xl">🚩</span>
                <p className="text-sm font-bold text-ink mt-1">Red Flag</p>
                <p className="text-[10px] text-muted">-3 score (-1 from low-rep senders)</p>
              </button>
            </div>

            {/* Tags */}
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-muted mb-2">Pick a tag</p>
              <div className="grid grid-cols-2 gap-2">
                {tags.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTag(t.id)}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-all ${
                      tag === t.id
                        ? 'border-heart-purple/60 bg-heart-purple/15 text-ink'
                        : 'border-white/10 bg-white/[0.02] text-muted hover:bg-white/[0.05]'
                    }`}
                  >
                    <span className="text-base">{t.emoji}</span>
                    <span className="truncate">{t.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Anonymous toggle */}
            <label className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2.5 cursor-pointer">
              <span>
                <span className="block text-xs font-bold text-ink">Send anonymously</span>
                <span className="block text-[10px] text-muted">
                  {anonymous ? '@you stays hidden' : `@${target?.username} will see your username`}
                </span>
              </span>
              <input
                type="checkbox"
                checked={anonymous}
                onChange={(e) => setAnonymous(e.target.checked)}
                className="h-4 w-4 accent-heart-purple"
              />
            </label>

            {/* Cost / requirements */}
            <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted">Today&apos;s price</span>
                <span className="font-bold text-ink">
                  {loadingUsage ? '…' : cost === 0 ? 'Free flag' : `🪙 ${cost} coins`}
                </span>
              </div>
              {type === 'red' && (
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted">Red Flag protection</span>
                  <span className="font-bold text-ink">
                    {loadingUsage
                      ? '…'
                      : (usage?.shieldCount ?? 0) > 0
                        ? `🛡️ Shield ready (${usage.shieldCount})`
                        : (usage?.adCredits ?? 0) > 0
                          ? '🎬 Ad credit ready'
                          : 'Shield or ad required'}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted">Your balance</span>
                <span className="font-bold text-amber-400">🪙 {usage?.coins ?? 0}</span>
              </div>
            </div>

            {loadingUsage && <p className="text-[10px] text-muted">Checking your daily limit…</p>}

            {error && (
              <p className="text-heart-red text-xs font-semibold rounded-lg bg-heart-red/10 border border-heart-red/20 px-3 py-2">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy || !canAfford}
              className={`w-full !py-2.5 text-sm font-bold rounded-xl transition-all disabled:opacity-50 disabled:cursor-not-allowed ${
                type === 'green'
                  ? 'bg-emerald-500 text-white hover:bg-emerald-400'
                  : 'bg-rose-500 text-white hover:bg-rose-400'
              }`}
            >
              {busy ? submitLabel : canAfford ? submitLabel : 'Not enough coins'}
            </button>

            <p className="text-[10px] text-muted/80 leading-relaxed text-center">
              One sender can flag the same person once every 72 hours. Every flag can be reported — 3
              reports hides it for review.
            </p>
          </form>
        )}
      </div>
    </div>
  )
}
