import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { getWhisperFeedPage, deleteWhisper, deleteWhisperRepost, reportWhisper, recordWhisperSearch } from '../lib/whispers'
import ReportModal from '../components/ReportModal'
import ConfirmModal from '../components/ConfirmModal'
import WhisperCard from '../components/WhisperCard'
import WhisperFeedAd from '../components/WhisperFeedAd'
import Skeleton from '../components/motion/Skeleton'

const POPULAR_TOPICS = ['Secret', 'Crush', 'Rant', 'Joke', 'Confession', 'Advice']
const FEED_PAGE_SIZE = 10

function ArrowIcon({ className = 'h-4 w-4' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12h14m-6-6 6 6-6 6" />
    </svg>
  )
}

function FeedSkeleton() {
  return (
    <div className="space-y-3" aria-hidden="true">
      {[0, 1, 2].map((item) => (
        <div key={item} className="card rounded-2xl p-4 sm:p-5">
          <div className="flex gap-3">
            <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1 space-y-2.5">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-11/12" />
              <Skeleton className="h-3 w-2/3" />
              <div className="flex gap-3 pt-2">
                <Skeleton className="h-5 w-12" />
                <Skeleton className="h-5 w-12" />
                <Skeleton className="h-5 w-12" />
              </div>
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

export default function Whispers() {
  const { session, profile, user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()

  const [feed, setFeed] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(true)
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')
  const [actionError, setActionError] = useState('')
  const [deleting, setDeleting] = useState(false)

  const activeTag = (searchParams.get('tag') || '').trim().toLowerCase().replace(/#/g, '')

  const setActiveTag = useCallback((tag) => {
    const clean = (tag || '').trim().toLowerCase().replace(/#/g, '')
    const next = new URLSearchParams(searchParams)
    if (clean) next.set('tag', clean)
    else next.delete('tag')
    setSearchParams(next, { replace: true })
  }, [searchParams, setSearchParams])

  const loadMoreRef = useRef(null)
  const feedOffsetRef = useRef(0)
  const requestIdRef = useRef(0)
  const loadingMoreRef = useRef(false)
  const hasMoreRef = useRef(true)

  const [reportingId, setReportingId] = useState(null)
  const [deletingTarget, setDeletingTarget] = useState(null)

  const fetchFeed = useCallback(async (reset = true) => {
    if (!reset && (loadingMoreRef.current || !hasMoreRef.current)) return

    const requestId = reset ? ++requestIdRef.current : requestIdRef.current
    const offset = reset ? 0 : feedOffsetRef.current
    if (reset) {
      loadingMoreRef.current = false
      setLoadingMore(false)
      feedOffsetRef.current = 0
      hasMoreRef.current = true
      setHasMore(true)
      setLoading(true)
      setFeed([])
      setError('')
    } else {
      loadingMoreRef.current = true
      setLoadingMore(true)
    }
    try {
      const data = await getWhisperFeedPage(search, activeTag, offset, FEED_PAGE_SIZE)
      if (requestId !== requestIdRef.current) return
      setFeed((current) => {
        if (reset) return data
        const existingIds = new Set(current.map((item) => item.feed_entry_id || item.id))
        return [...current, ...data.filter((item) => !existingIds.has(item.feed_entry_id || item.id))]
      })
      feedOffsetRef.current = offset + data.length
      hasMoreRef.current = data.length === FEED_PAGE_SIZE
      setHasMore(hasMoreRef.current)
    } catch (err) {
      console.error(err)
      if (requestId === requestIdRef.current) setError('Could not load whispers.')
    } finally {
      if (requestId === requestIdRef.current) {
        if (reset) setLoading(false)
        else {
          loadingMoreRef.current = false
          setLoadingMore(false)
        }
      }
    }
  }, [search, activeTag])

  useEffect(() => {
    const timer = setTimeout(() => fetchFeed(), 400)
    return () => clearTimeout(timer)
  }, [fetchFeed])

  const submitWhisperSearch = () => {
    if (search.trim().length >= 2) recordWhisperSearch(search.trim()).catch(() => {})
  }

  useEffect(() => {
    const sentinel = loadMoreRef.current
    if (!sentinel || loading || loadingMore || !hasMore) return undefined
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) fetchFeed(false)
    }, { rootMargin: '500px 0px' })
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [fetchFeed, loading, loadingMore, hasMore])

  const hasFilters = search.trim() !== '' || activeTag !== ''
  const customTag = activeTag && !POPULAR_TOPICS.some((topic) => topic.toLowerCase() === activeTag)
  const isPremium = profile?.premium_unlocked || (profile?.fame ?? 0) >= 5000

  const resetFilters = () => {
    setSearch('')
    setActiveTag('')
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4 px-4 pb-32 pt-4 sm:pt-6">
      {/* ---------------- Hero ---------------- */}
      <section className="relative overflow-hidden rounded-3xl border border-heart-purple/25 bg-gradient-to-br from-heart-purple/25 via-heart-purple/5 to-transparent p-5 sm:p-7">
        <div className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full bg-heart-purple/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-12 h-44 w-44 rounded-full bg-heart-red/10 blur-3xl" />

        <div className="relative space-y-4">
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-heart-purple/30 bg-heart-purple/10 px-2.5 py-1 text-[9px] font-black uppercase tracking-[0.2em] text-heart-purple">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-heart-purple" />
              Anonymous confessions
            </span>

            <Link
              to="/stats"
              className="group inline-flex shrink-0 items-center gap-1 text-[9px] font-black uppercase tracking-[0.18em] text-muted transition-colors hover:text-heart-purple"
            >
              Trending
              <svg className="h-3 w-3 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M7 17 17 7M9 7h8v8" />
              </svg>
            </Link>
          </div>

          <div>
            <h1 className="font-display text-4xl font-black italic leading-none tracking-tight text-ink sm:text-5xl">
              Whispers
            </h1>
            <p className="mt-2 max-w-md text-xs leading-relaxed text-muted sm:text-sm">
              Secrets, crushes and confessions — shared without a name. Tap a topic to follow the
              conversation.
            </p>
          </div>
        </div>
      </section>

      {/* ---------------- Composer prompt ---------------- */}
      {session ? (
        <Link
          to="/whisper/new"
          className="card card-interactive group flex items-center gap-3 rounded-2xl p-3.5"
        >
          <span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-full border border-heart-purple/20 bg-heart-purple/15 text-sm font-black text-heart-purple">
            {profile?.avatar_url ? (
              <img src={profile.avatar_url} alt="" className="h-full w-full object-cover" />
            ) : (
              profile?.username?.[0]?.toUpperCase() || '👤'
            )}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold text-ink">What's your secret?</span>
            <span className="mt-0.5 block text-[10px] text-muted">
              Post anonymously, add music or a photo.
            </span>
          </span>
          <span className="btn-primary !rounded-xl !px-4 !py-2 text-[10px] font-black uppercase tracking-widest">
            Whisper
          </span>
        </Link>
      ) : (
        <Link
          to="/login"
          className="card card-interactive group flex items-center gap-3 rounded-2xl border-dashed p-3.5"
        >
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-heart-purple/20 bg-heart-purple/10 text-heart-purple">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3a9 9 0 1 0 9 9" />
              <path d="M12 8v4l3 2" />
              <path d="M19 3v4h-4" />
            </svg>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold text-ink">Sign in to share a secret</span>
            <span className="mt-0.5 block text-[10px] text-muted">
              Join the wall — every whisper starts with a name you never have to give.
            </span>
          </span>
          <span className="text-heart-purple transition-transform group-hover:translate-x-1">
            <ArrowIcon />
          </span>
        </Link>
      )}

      {/* ---------------- Search & topics ---------------- */}
      <section className="space-y-3">
        <div className="relative">
          <svg
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <circle cx="10.8" cy="10.8" r="6.8" />
            <path d="m16 16 5 5" />
          </svg>
          <input
            type="text"
            placeholder="Search secrets or topics…"
            className="input-field !rounded-2xl !py-3 pl-11 pr-11 text-sm"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter') submitWhisperSearch() }}
            aria-label="Search whispers"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted transition-colors hover:text-ink"
            >
              ✕
            </button>
          )}
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <button
            type="button"
            onClick={() => setActiveTag('')}
            aria-pressed={!activeTag}
            className={`shrink-0 rounded-full border px-3.5 py-1.5 text-[9px] font-black uppercase tracking-[0.16em] transition-colors ${
              !activeTag
                ? 'border-transparent bg-heart-purple text-midnight shadow-lg shadow-heart-purple/20'
                : 'border-ink/10 bg-ink/[0.04] text-muted hover:border-ink/20 hover:text-ink'
            }`}
          >
            All
          </button>

          {POPULAR_TOPICS.map((topic) => {
            const lower = topic.toLowerCase()
            const active = activeTag === lower
            return (
              <button
                key={topic}
                type="button"
                onClick={() => setActiveTag(active ? '' : lower)}
                aria-pressed={active}
                className={`shrink-0 rounded-full border px-3.5 py-1.5 text-[9px] font-black uppercase tracking-[0.16em] transition-colors ${
                  active
                    ? 'border-transparent bg-heart-purple text-midnight shadow-lg shadow-heart-purple/20'
                    : 'border-ink/10 bg-ink/[0.04] text-muted hover:border-ink/20 hover:text-ink'
                }`}
              >
                #{topic}
              </button>
            )
          })}

          {customTag && (
            <button
              type="button"
              onClick={() => setActiveTag('')}
              aria-pressed
              className="shrink-0 rounded-full border border-transparent bg-heart-purple px-3.5 py-1.5 text-[9px] font-black uppercase tracking-[0.16em] text-midnight shadow-lg shadow-heart-purple/20"
            >
              #{activeTag} ✕
            </button>
          )}
        </div>

        {hasFilters && (
          <div className="flex items-center justify-between gap-2 px-1">
            <p className="min-w-0 truncate text-[10px] font-bold uppercase tracking-wider text-muted">
              {activeTag ? (
                <>Filtering <span className="text-heart-purple">#{activeTag}</span></>
              ) : (
                'Search results'
              )}
              {search.trim() && activeTag ? ` for “${search.trim()}”` : ''}
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="shrink-0 text-[9px] font-black uppercase tracking-[0.16em] text-heart-purple transition-opacity hover:opacity-75"
            >
              Reset
            </button>
          </div>
        )}
      </section>

      {/* ---------------- Feed heading ---------------- */}
      <div className="flex items-center justify-between px-1">
        <h2 className="text-[9px] font-black uppercase tracking-[0.2em] text-muted">
          Latest whispers
        </h2>
        <span className="inline-flex items-center gap-1.5 text-[9px] font-black uppercase tracking-[0.16em] text-muted">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-heart-green" />
          Live
        </span>
      </div>

      {actionError && (
        <div className="flex items-start gap-2 rounded-xl border border-heart-red/25 bg-heart-red/10 px-3 py-2.5 text-[11px] font-semibold text-heart-red">
          <span aria-hidden="true">⚠️</span>
          <p className="min-w-0 flex-1">{actionError}</p>
          <button
            type="button"
            onClick={() => setActionError('')}
            aria-label="Dismiss error"
            className="shrink-0 opacity-70 transition-opacity hover:opacity-100"
          >
            ✕
          </button>
        </div>
      )}

      {/* ---------------- Feed ---------------- */}
      {loading ? (
        <FeedSkeleton />
      ) : error && feed.length === 0 ? (
        <div className="card flex flex-col items-center gap-3 rounded-2xl px-6 py-12 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-heart-red/10 text-2xl">
            ⚠️
          </div>
          <div className="space-y-1">
            <h3 className="font-display text-lg font-black text-ink">The wall went quiet</h3>
            <p className="max-w-xs text-xs leading-relaxed text-muted">{error}</p>
          </div>
          <button
            type="button"
            onClick={() => fetchFeed(true)}
            className="rounded-xl border border-ink/15 px-4 py-2 text-[10px] font-black uppercase tracking-[0.16em] text-ink transition-colors hover:border-heart-purple/40"
          >
            Try again
          </button>
        </div>
      ) : feed.length === 0 ? (
        <div className="card flex flex-col items-center gap-3 rounded-2xl px-6 py-14 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-heart-purple/10 text-2xl">
            🤫
          </div>
          <div className="space-y-1">
            <h3 className="font-display text-lg font-black text-ink">
              {hasFilters ? 'No whispers found' : 'The wall is quiet'}
            </h3>
            <p className="max-w-xs text-xs leading-relaxed text-muted">
              {hasFilters
                ? 'Try another topic or a different search.'
                : 'Be the first to break the silence.'}
            </p>
          </div>
          {hasFilters ? (
            <button
              type="button"
              onClick={resetFilters}
              className="rounded-xl border border-ink/15 px-4 py-2 text-[10px] font-black uppercase tracking-[0.16em] text-ink transition-colors hover:border-heart-purple/40"
            >
              Clear filters
            </button>
          ) : session ? (
            <Link
              to="/whisper/new"
              className="btn-primary !rounded-xl !px-4 !py-2 text-[10px] font-black uppercase tracking-widest"
            >
              Post a whisper
            </Link>
          ) : (
            <Link
              to="/login"
              className="rounded-xl border border-ink/15 px-4 py-2 text-[10px] font-black uppercase tracking-[0.16em] text-ink transition-colors hover:border-heart-purple/40"
            >
              Sign in to post
            </Link>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {error && (
            <p className="rounded-xl border border-heart-red/25 bg-heart-red/10 px-3 py-2 text-center text-[11px] font-semibold text-heart-red">
              {error}
            </p>
          )}

          {feed.map((w, index) => (
            <Fragment key={w.feed_entry_id || w.id}>
              <WhisperCard
                whisper={w}
                currentUser={user}
                currentProfile={profile}
                onDelete={() => setDeletingTarget(w.is_repost ? { type: 'repost', id: w.feed_entry_id } : { type: 'whisper', id: w.id })}
                onReport={() => setReportingId(w.id)}
                setActiveTag={setActiveTag}
              />
              {!isPremium && index % FEED_PAGE_SIZE === 1 && <WhisperFeedAd />}
            </Fragment>
          ))}
        </div>
      )}

      {!loading && hasMore && <div ref={loadMoreRef} aria-hidden="true" className="h-1" />}

      {loadingMore && (
        <div className="flex items-center justify-center gap-2 py-4 text-[10px] font-black uppercase tracking-[0.16em] text-muted">
          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-heart-purple border-t-transparent" />
          Loading more whispers…
        </div>
      )}

      {!loading && !loadingMore && !hasMore && feed.length > 0 && (
        <p className="py-4 text-center text-[9px] font-black uppercase tracking-[0.2em] text-muted/70">
          You've reached the end of the wall
        </p>
      )}

      <ConfirmModal
        isOpen={Boolean(deletingTarget)}
        title="Delete?"
        message={deletingTarget?.type === 'repost' ? 'Remove your repost from the feed?' : 'Remove this whisper?'}
        loading={deleting}
        onConfirm={async () => {
          if (!deletingTarget) return
          setDeleting(true)
          setActionError('')
          try {
            if (deletingTarget.type === 'repost') {
              const sourceId = feed.find((w) => w.feed_entry_id === deletingTarget.id)?.id
              await deleteWhisperRepost(deletingTarget.id)
              setFeed((prev) => prev
                .filter((w) => w.feed_entry_id !== deletingTarget.id)
                .map((w) => w.id === sourceId
                  ? { ...w, repost_count: Math.max(0, (w.repost_count || 0) - 1), reposted_by_me: false }
                  : w))
            } else {
              await deleteWhisper(deletingTarget.id)
              setFeed((prev) => prev.filter((w) => w.id !== deletingTarget.id))
            }
            feedOffsetRef.current = Math.max(0, feedOffsetRef.current - 1)
            setDeletingTarget(null)
          } catch (err) {
            setActionError(err.message || 'Could not delete that whisper.')
          } finally {
            setDeleting(false)
          }
        }}
        onClose={() => setDeletingTarget(null)}
      />

      {reportingId && (
        <ReportModal
          title="Report whisper"
          onSubmit={async (reason, details) => {
            await reportWhisper(reportingId, reason, details)
          }}
          onClose={() => setReportingId(null)}
        />
      )}
    </div>
  )
}
