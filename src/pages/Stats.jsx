import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { getWhisperStats } from '../lib/whispers'

function StatSection({ title, subtitle, children, className = '' }) {
  return (
    <section className={`min-w-0 rounded-2xl border border-midnight-border bg-midnight-surface p-4 shadow-sm sm:p-5 lg:p-6 ${className}`}>
      <header className="mb-4 min-w-0">
        <h2 className="break-words font-display text-base font-black leading-snug text-ink sm:text-lg">{title}</h2>
        <p className="mt-1 break-words text-[11px] leading-relaxed text-muted sm:text-xs">{subtitle}</p>
      </header>
      {children}
    </section>
  )
}

function EmptyState({ children }) {
  return <p className="rounded-xl border border-dashed border-midnight-border bg-white/[0.02] p-4 text-xs leading-relaxed text-muted">{children}</p>
}

function Rank({ index }) {
  return <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-heart-purple/10 text-xs font-black text-heart-purple">{index + 1}</span>
}

export default function Stats() {
  const [stats, setStats] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    getWhisperStats()
      .then((data) => { if (active) setStats(data) })
      .catch((err) => {
        console.error(err)
        if (active) setError('Could not load trending data. Please try again.')
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  const hashtags = stats?.top_hashtags?.length ? stats.top_hashtags : stats?.top_posts || []

  return (
    <main className="mx-auto w-full max-w-7xl min-w-0 space-y-6 overflow-x-hidden px-3 py-5 pb-32 sm:space-y-8 sm:px-6 sm:py-8 lg:px-8">
      <header className="flex min-w-0 flex-col gap-4 rounded-2xl border border-midnight-border bg-gradient-to-br from-heart-purple/10 via-midnight-surface to-midnight-surface p-4 sm:flex-row sm:items-end sm:justify-between sm:p-6">
        <div className="min-w-0">
          <Link to="/more" className="text-xs font-bold text-heart-purple hover:underline">← More</Link>
          <p className="mt-4 text-[10px] font-black uppercase tracking-[.25em] text-heart-purple sm:text-xs">Community activity</p>
          <h1 className="mt-1 break-words font-display text-3xl font-black leading-tight text-ink sm:text-4xl">Trending Now</h1>
          <p className="mt-2 max-w-xl text-xs leading-relaxed text-muted sm:text-sm">A quick look at the tags, reposts, sounds, and searches moving through Whispers.</p>
        </div>
        <Link to="/featured" className="btn-primary inline-flex w-full shrink-0 items-center justify-center gap-2 !px-4 !py-3 text-xs sm:w-auto">
          <span aria-hidden="true">🏆</span> Leaderboard <span aria-hidden="true">→</span>
        </Link>
      </header>

      {error && <div role="alert" className="break-words rounded-xl border border-heart-red/30 bg-heart-red/10 p-4 text-sm text-heart-red">{error}</div>}

      {loading ? (
        <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2" aria-label="Loading trending data" aria-busy="true">
          {[1, 2, 3, 4].map((item) => <div key={item} className="h-64 min-w-0 animate-pulse rounded-2xl border border-white/5 bg-white/[0.035]" />)}
        </div>
      ) : stats ? (
        <div className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2 lg:gap-5">
          <StatSection title="Trending hashtags" subtitle="Tag activity from new Whispers and reposts over the last 24 hours.">
            {hashtags.length ? <ol className="space-y-2">
              {hashtags.map((item, index) => {
                const tagName = typeof item === 'string' ? item : item.tag || item.title || item.body
                const count = Number(item.usage_count || item.daily_likes || 1)
                return <li key={`${tagName}-${index}`} className="min-w-0">
                  <Link to={`/whispers?tag=${encodeURIComponent(tagName)}`} className="flex min-w-0 items-center gap-2.5 rounded-xl border border-transparent bg-white/[0.03] p-2.5 transition hover:border-heart-purple/20 hover:bg-white/[0.06] sm:gap-3 sm:p-3">
                    <Rank index={index} />
                    <span className="min-w-0 flex-1 truncate text-sm font-bold text-ink">#{tagName}</span>
                    <span className="max-w-[38%] shrink-0 truncate rounded-full bg-heart-purple/10 px-2.5 py-1 text-[10px] font-bold text-heart-purple sm:max-w-none">{count} {count === 1 ? 'post' : 'posts'}</span>
                  </Link>
                </li>
              })}
            </ol> : <EmptyState>No hashtags have been posted in the last 24 hours yet. Add tags when posting a Whisper.</EmptyState>}
          </StatSection>

          <StatSection title="Most reposted Whispers" subtitle="The posts with the most reposts across the community.">
            {stats.top_reposts?.length ? <ol className="space-y-2">
              {stats.top_reposts.map((item, index) => <li key={item.id || `${item.body}-${index}`} className="flex min-w-0 items-start gap-2.5 rounded-xl bg-white/[0.03] p-3 sm:gap-3">
                <Rank index={index} />
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-3 break-words text-sm font-bold leading-relaxed text-ink">{item.body}</p>
                  <p className="mt-1 break-all text-[10px] text-muted">{item.is_anonymous ? 'Stranger' : `@${item.author_username || 'member'}`}</p>
                </div>
                <span className="max-w-[30%] shrink-0 whitespace-nowrap rounded-full bg-heart-green/10 px-2 py-1 text-[10px] font-black text-heart-green">↻ {item.repost_count}</span>
              </li>)}
            </ol> : <EmptyState>No Whispers have been reposted yet.</EmptyState>}
          </StatSection>

          <StatSection title="Top Whisper sounds" subtitle="Tracks attached to posts, with reposts counted as activity.">
            {stats.sounds?.length ? <ol className="space-y-2">
              {stats.sounds.map((sound, index) => <li key={`${sound.title}-${sound.artist}`} className="grid min-w-0 grid-cols-[2rem_minmax(0,1fr)] items-start gap-2 rounded-xl bg-white/[0.03] p-3 sm:grid-cols-[2rem_minmax(0,1fr)_auto] sm:items-center sm:gap-3">
                <Rank index={index} />
                <div className="min-w-0">
                  <p className="break-words text-sm font-bold leading-snug text-ink">{sound.title}</p>
                  <p className="mt-1 break-words text-[10px] text-muted">{sound.artist || 'Unknown artist'}</p>
                </div>
                <span className="col-start-2 max-w-full rounded-full bg-white/5 px-2.5 py-1 text-[10px] font-bold text-muted sm:col-auto sm:whitespace-nowrap">{sound.usage_count} {sound.usage_count === 1 ? 'post' : 'posts'}</span>
              </li>)}
            </ol> : <EmptyState>No music has been attached to a Whisper yet.</EmptyState>}
          </StatSection>

          <StatSection title="Most searched" subtitle="Popular Whisper search terms and phrases from the last 30 days.">
            {stats.search_terms?.length ? <ol className="space-y-2">
              {stats.search_terms.map((item, index) => <li key={item.term} className="flex min-w-0 items-center gap-2.5 rounded-xl bg-white/[0.03] p-2.5 sm:gap-3 sm:p-3">
                <Rank index={index} />
                <span className="min-w-0 flex-1 break-words text-sm font-bold capitalize text-ink">{item.term}</span>
                <span className="max-w-[38%] shrink-0 whitespace-nowrap rounded-full bg-white/5 px-2 py-1 text-[10px] font-bold text-muted">{item.search_count} searches</span>
              </li>)}
            </ol> : <EmptyState>Click Search on Whispers to start building this list.</EmptyState>}
          </StatSection>

          <section className="flex min-w-0 flex-col gap-4 rounded-2xl border border-heart-purple/25 bg-gradient-to-br from-heart-purple/10 to-midnight-surface p-5 sm:flex-row sm:items-center sm:p-6 md:col-span-2">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-heart-purple/15 text-2xl" aria-hidden="true">🏆</span>
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-lg font-black text-ink sm:text-xl">See the community leaderboard</h2>
              <p className="mt-1 break-words text-xs leading-relaxed text-muted sm:text-sm">Find the most famous profiles and celebrate the people making Crush Counter fun.</p>
            </div>
            <Link to="/featured" className="btn-primary inline-flex w-full shrink-0 justify-center !px-5 !py-2.5 text-xs sm:w-auto">Open leaderboard</Link>
          </section>
        </div>
      ) : null}
    </main>
  )
}
