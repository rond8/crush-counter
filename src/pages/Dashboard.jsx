import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { getMyCrush, getAdmirerStatus, getMatches } from '../lib/crush'
import { setLeaderboardOptIn } from '../lib/leaderboard'
import HeartCard from '../components/HeartCard'
import MutualMatchOverlay from '../components/MutualMatchOverlay'
import PetWidget from '../components/PetWidget'
import HomeSlider from '../components/HomeSlider'
import { Reveal } from '../components/motion'
import { isOnline } from '../lib/presence'
import { timeAgo } from '../lib/time'
import { useTranslation } from '../lib/useTranslation'

export default function Dashboard() {
  const { profile, refreshProfile } = useAuth()
  const { t } = useTranslation()

  const [optInSaving, setOptInSaving] = useState(false)

  const [myCrush, setMyCrush] = useState(null)
  const [admirer, setAdmirer] = useState({ has_admirer: false, admirer_count: 0 })
  const [matches, setMatches] = useState([])
  const [showMatchOverlay, setShowMatchOverlay] = useState(false)
  const prevMatchesRef = useRef(0)
  const [loading, setLoading] = useState(true)

  // Toggle state for the Status Indicator Guide
  const [showGuide, setShowGuide] = useState(false)

  const refresh = useCallback(async () => {
    const [crush, admirerStatus, matchList] = await Promise.all([
      getMyCrush(),
      getAdmirerStatus(),
      getMatches(),
    ])
    setMyCrush(crush)
    setAdmirer(admirerStatus)
    setMatches(matchList)
  }, [])

  useEffect(() => {
    refresh().finally(() => setLoading(false))
  }, [refresh])

  useEffect(() => {
    try {
      const saved = parseInt(localStorage.getItem('mutualMatchShownCount') || '0', 10)
      if (matches.length > (isNaN(saved) ? 0 : saved)) {
        setShowMatchOverlay(true)
        localStorage.setItem('mutualMatchShownCount', String(matches.length))
      }
    } catch (e) {
      if (matches.length > 0 && prevMatchesRef.current === 0) {
        setShowMatchOverlay(true)
      }
    }
    prevMatchesRef.current = matches.length
  }, [matches])

  // Helper function to dynamically set the heart color based on crush status
  // Status values come from the get_my_crush RPC: 'purple' | 'green' | 'yellow' | 'pending'
  const getCrushHeartEmoji = (status) => {
    switch (status) {
      case 'purple': return '💜'   // mutual match
      case 'green': return '💚'    // competition (others also chose this crush)
      case 'yellow': return '💛'   // pending invite (target not registered yet)
      default: return '❤️'
    }
  }

  return (
    <div className="max-w-2xl mx-auto px-6 py-10 space-y-8">
      <HomeSlider />

      {/* Hero Header */}
      <Reveal>
      <section className="text-center space-y-3">
        <h1 className="font-display text-3xl md:text-4xl font-bold tracking-tight">
          {t('dashboard.titleA')} <span className="text-heart-purple">{t('dashboard.titleB')}</span>
        </h1>
        <p className="text-muted text-sm max-w-md mx-auto leading-relaxed">
          {t('dashboard.subtitle')}
        </p>
      </section>
      </Reveal>

      <Reveal delay={60}>
      <Link to="/feelings" className="card card-interactive group flex items-center gap-4 border-heart-purple/30 p-5 transition hover:border-heart-purple/70 hover:bg-heart-purple/5">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-heart-purple/15 text-3xl">💞</span>
        <span className="min-w-0 flex-1"><span className="block font-black text-ink">{t('dashboard.myFeelings')}</span><span className="mt-1 block text-xs text-muted">{t('dashboard.myFeelingsDesc')}</span></span>
        <span className="text-heart-purple transition group-hover:translate-x-1">→</span>
      </Link>
      </Reveal>

      {/* Virtual pet */}
      <Reveal delay={110}>
      <PetWidget />
      </Reveal>

      {/* Leaderboard Opt-In Prompt */}
      {profile?.leaderboard_opt_in === null && (
        <div className="card p-5 flex flex-col sm:flex-row sm:items-center gap-4 border-l-4 border-l-heart-purple">
          <div className="text-3xl shrink-0 self-start sm:self-auto" aria-hidden="true">
            🏆
          </div>
          <div className="flex-1 space-y-0.5">
            <p className="font-semibold text-ink text-sm">{t('dashboard.joinLeaderboard')}</p>
            <p className="text-xs text-muted leading-relaxed">
              {t('dashboard.joinLeaderboardDesc')}
            </p>
          </div>
          <div className="flex gap-2 shrink-0 pt-2 sm:pt-0">
            <button
              disabled={optInSaving}
              onClick={async () => {
                setOptInSaving(true)
                await setLeaderboardOptIn(true).catch(() => {})
                await refreshProfile()
                setOptInSaving(false)
              }}
              className="btn-primary !px-4 !py-2 text-xs"
            >
              {t('dashboard.optIn')}
            </button>
            <button
              disabled={optInSaving}
              onClick={async () => {
                setOptInSaving(true)
                await setLeaderboardOptIn(false).catch(() => {})
                await refreshProfile()
                setOptInSaving(false)
              }}
              className="btn-ghost !px-4 !py-2 text-xs"
            >
              {t('dashboard.noThanks')}
            </button>
          </div>
        </div>
      )}

      {/* Secret Admirer Banner */}
      {admirer.has_admirer && (
        <Reveal>
        <div className="card card-interactive p-5 flex items-center gap-4 bg-heart-red/5 border border-heart-red/30 shadow-sm animate-popIn">
          <span className="text-3xl animate-heartBeat" aria-hidden="true">
            ❤️
          </span>
          <div className="space-y-0.5">
            <p className="font-semibold text-heart-red text-sm">
              {admirer.admirer_count === 1
                ? t('dashboard.secretAdmirerOne')
                : t('dashboard.secretAdmirerMany', { count: admirer.admirer_count })}
            </p>
            <p className="text-xs text-muted leading-relaxed">
              {t('dashboard.secretAdmirerDesc')}
            </p>
          </div>
        </div>
        </Reveal>
      )}

      {/* Mutual Matches Section */}
      {matches.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display text-lg font-semibold text-heart-purple flex items-center gap-2">
            <span>💜 {t('dashboard.mutualMatches')}</span>
          </h2>
          <div className="space-y-2">
            {matches.map((m, i) => (
              <Reveal key={m.username} delay={Math.min(i, 6) * 60}>
              <div
                className="card card-interactive p-4 flex items-center justify-between border-midnight-border/80 hover:border-heart-purple/50 transition-colors shadow-sm"
              >
                <div className="flex items-center gap-3">
                  {m.avatar_url ? (
                    <img
                      src={m.avatar_url}
                      alt={m.username}
                      className="w-9 h-9 rounded-full object-cover ring-2 ring-heart-purple/50"
                    />
                  ) : (
                    <span className="text-2xl animate-pulse">💜</span>
                  )}
                  <Link to={`/u/${m.username}`} className="font-mono text-sm font-semibold text-ink hover:text-heart-purple transition-colors">
                    @{m.username}
                  </Link>
                </div>

                <span className="flex items-center gap-1.5 text-xs text-muted">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      isOnline(m.last_seen) ? 'bg-heart-green shadow-[0_0_6px_rgba(34,197,94,0.6)]' : 'bg-midnight-border'
                    }`}
                    aria-hidden="true"
                  />
                  {isOnline(m.last_seen) ? t('common.online') : m.last_seen ? `Active ${timeAgo(m.last_seen)}` : t('common.offline')}
                </span>
              </div>
              </Reveal>
            ))}
          </div>
        </section>
      )}

      {/* Mutual Match Pop-up Overlay */}
      {showMatchOverlay && (
        <MutualMatchOverlay
          matches={matches}
          myCrush={myCrush}
          onClose={() => setShowMatchOverlay(false)}
        />
      )}
    </div>
  )
}
