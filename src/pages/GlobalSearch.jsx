import { useState, useEffect, useCallback, useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { globalSearchUsers, globalSearchWhispers, APP_SHORTCUTS } from '../lib/search'
import { getFameTier } from '../lib/fame'
import VerifiedBadge from '../components/VerifiedBadge'
import { timeAgo } from '../lib/time'
import { handleImageError } from '../lib/utils'
import { getWhisperStats, recordWhisperSearch } from '../lib/whispers'
import { getLeaderboard } from '../lib/leaderboard'

const RECENT_SEARCHES_KEY = 'crushcounter:recent-searches'

// Top-1 of the fame leaderboard, fetched once per session —
// reused across mounts so the Easter egg is cheap to check.
let topOfLeaderboardCache

// Easter egg pages: exact (normalized) search terms that pop an overlay
// with an image and a Facebook link. `ink` darkens light-gray stencil
// artwork so it reads on the white card; photos use ink: false.
const EASTER_EGG_PAGES = [
  {
    match: 'ton ave',
    image: '/images/stencil_transparent.png',
    alt: 'Stencil',
    ink: true,
    facebook: 'https://www.facebook.com/tontononoon',
  },
  {
    match: 'nepthali lomongo',
    image: '/images/nepthali.jpg',
    alt: 'Nepthali Aia G. Lomongo',
    ink: false,
    facebook: 'https://www.facebook.com/nepthaliaia.g.lomongo',
  },
  {
    match: 'esmering',
    image: 'https://res.cloudinary.com/oogjnepp/image/upload/v1792495584/purple_heart_slow_raise.gif',
    alt: 'Esmering — the shy purple heart',
    // Animated GIF: show it as a plain popup on a dark card — no draw-in
    // wipe, no pencil (draw animations fight the GIF's own motion).
    draw: false,
    dark: true,
    ink: false,
  },
]

function loadRecentSearches() {
  try {
    const saved = JSON.parse(localStorage.getItem(RECENT_SEARCHES_KEY) || '[]')
    return Array.isArray(saved) ? saved.filter((item) => typeof item === 'string').slice(0, 8) : []
  } catch {
    return []
  }
}

export default function GlobalSearch() {
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState({ users: [], whispers: [] })
  const [loading, setLoading] = useState(false)
  const [recentSearches, setRecentSearches] = useState(loadRecentSearches)
  const [popularSearches, setPopularSearches] = useState([])
  const searchRequest = useRef(0)

  // Easter egg: searching for exactly the #1 fame profile reveals them.
  const [topUser, setTopUser] = useState(null)
  const [dismissedFor, setDismissedFor] = useState(null)

  useEffect(() => {
    let active = true
    if (topOfLeaderboardCache === undefined) {
      topOfLeaderboardCache = getLeaderboard()
        .then((rows) => (Array.isArray(rows) && rows.length ? rows[0] : null))
        .catch(() => null)
    }
    Promise.resolve(topOfLeaderboardCache)
      .then((top) => { if (active) setTopUser(top) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    getWhisperStats()
      .then((stats) => {
        if (active) setPopularSearches((stats.search_terms || []).map((item) => item.term).filter((term) => term?.includes(' ')))
      })
      .catch(() => {})
    return () => { active = false }
  }, [])

  const handleSearch = useCallback(async (q) => {
    if (!q || q.length < 2) {
      searchRequest.current += 1
      setResults({ users: [], whispers: [] })
      setLoading(false)
      return
    }
    const requestId = ++searchRequest.current
    setLoading(true)
    try {
      const [users, whispers] = await Promise.all([
        globalSearchUsers(q).catch(() => []),
        globalSearchWhispers(q).catch(() => [])
      ])
      if (requestId === searchRequest.current) setResults({ users, whispers })
    } catch (err) {
      console.error(err)
    } finally {
      if (requestId === searchRequest.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    const timer = setTimeout(() => handleSearch(query), 300)
    return () => clearTimeout(timer)
  }, [query, handleSearch])

  const submitSearch = () => {
    const phrase = query.trim()
    if (phrase.length < 2) return
    recordWhisperSearch(phrase).catch(() => {})
    setRecentSearches((current) => {
      const updated = [phrase, ...current.filter((item) => item.toLowerCase() !== phrase.toLowerCase())].slice(0, 8)
      try { localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(updated)) } catch {}
      return updated
    })
  }

  const queryWords = query.trim().toLowerCase().match(/[\p{L}\p{N}_]+/gu) || []
  const suggestionSources = query.trim() ? [...recentSearches, ...popularSearches] : popularSearches
  const searchSuggestions = [...new Set(suggestionSources)]
    .filter((term) => term.toLowerCase() !== query.trim().toLowerCase())
    .filter((term) => !queryWords.length || queryWords.every((word) => term.toLowerCase().includes(word)))
    .slice(0, 5)

  const chooseSuggestion = (term) => setQuery(term)
  const clearRecentSearches = () => {
    setRecentSearches([])
    try { localStorage.removeItem(RECENT_SEARCHES_KEY) } catch {}
  }

  const shortcutTerms = queryWords
  const filteredShortcuts = APP_SHORTCUTS.filter((shortcut) => {
    const label = shortcut.label.toLowerCase()
    return shortcutTerms.some((term) => label.includes(term))
  })

  // Easter eggs: exact-match search terms that pop a surprise overlay.
  // dismissedFor remembers which query was closed so the overlay stays
  // dismissed while the text remains, but returns if retyped.
  // Easter eggs: exact-match search terms that pop a surprise overlay.
  // Matching normalizes casing and extra whitespace so names typed with
  // sloppy spacing still hit. dismissedFor remembers which query was
  // closed so the overlay stays dismissed while the text remains, but
  // returns if retyped.
  const normalizedQuery = query.trim().toLowerCase().replace(/\s+/g, ' ')
  const crownQuery = topUser ? String(topUser.username).toLowerCase() : null
  const showCrown = Boolean(topUser && normalizedQuery && crownQuery === normalizedQuery && dismissedFor !== normalizedQuery)
  const activeEgg = EASTER_EGG_PAGES.find((egg) => egg.match === normalizedQuery) || null
  const showEgg = Boolean(activeEgg && dismissedFor !== normalizedQuery)
  const dismissEasterEgg = () => setDismissedFor(normalizedQuery)

  // Plain-GIF eggs (draw: false) are a flash popup: no card, no close
  // button — they dismiss themselves after 3 seconds.
  useEffect(() => {
    if (!showEgg || activeEgg?.draw !== false) return undefined
    const timer = setTimeout(() => setDismissedFor(normalizedQuery), 3000)
    return () => clearTimeout(timer)
  }, [showEgg, activeEgg, normalizedQuery])

  return (
    <div className="max-w-2xl mx-auto px-4 py-6 space-y-6 pb-32">
      {/* Search Header */}
      <div className="flex items-center gap-3">
        <button onClick={() => navigate(-1)} className="p-2 -ml-2 text-muted hover:text-ink">
          <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15 19l-7-7 7-7" /></svg>
        </button>
        <div className="flex-1 relative">
           <span className="absolute left-4 top-1/2 -translate-y-1/2 text-muted">🔍</span>
           <input
             type="text"
             autoFocus
             placeholder="Search people, whispers, or features..."
             className="w-full bg-midnight-surface border border-midnight-border rounded-2xl py-3 pl-12 pr-12 text-sm font-bold text-ink outline-none focus:ring-2 ring-heart-purple/40 transition-all"
             value={query}
             onChange={(e) => setQuery(e.target.value)}
             onKeyDown={(event) => { if (event.key === 'Enter') submitSearch() }}
           />
           <button type="button" onClick={submitSearch} aria-label="Search" className="absolute right-3 top-1/2 -translate-y-1/2 rounded-xl p-2 text-heart-purple transition hover:bg-heart-purple/10 hover:text-ink">
             <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 5 5" /></svg>
           </button>
        </div>
      </div>

      {!query && (
        <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2">
           {recentSearches.length > 0 && <section className="space-y-3">
             <div className="flex items-center justify-between px-2">
               <h2 className="text-[10px] font-black uppercase tracking-widest text-muted">Recent searches</h2>
               <button type="button" onClick={clearRecentSearches} className="text-[10px] font-bold text-heart-purple hover:text-ink">Clear</button>
             </div>
             <div className="flex flex-wrap gap-2">
               {recentSearches.map((term) => <button key={term} type="button" onClick={() => chooseSuggestion(term)} className="rounded-full border border-midnight-border bg-midnight-surface px-3 py-2 text-xs font-bold text-ink hover:border-heart-purple/50">↺ {term}</button>)}
             </div>
           </section>}
           {searchSuggestions.length > 0 && <section className="space-y-3">
             <h2 className="text-[10px] font-black uppercase tracking-widest text-muted px-2">Suggested searches</h2>
             <div className="flex flex-wrap gap-2">
               {searchSuggestions.map((term) => <button key={term} type="button" onClick={() => chooseSuggestion(term)} className="rounded-full border border-heart-purple/20 bg-heart-purple/5 px-3 py-2 text-xs font-bold text-ink hover:border-heart-purple/50">⌕ {term}</button>)}
             </div>
           </section>}
           <section className="space-y-3">
             <h2 className="text-[10px] font-black uppercase tracking-widest text-muted px-2">Quick Navigation</h2>
             <div className="grid grid-cols-2 gap-2">
                {APP_SHORTCUTS.map(s => (
                  <Link key={s.to} to={s.to} className="card p-4 flex items-center gap-3 hover:bg-heart-purple/5 border-white/5 transition-all">
                    <span className="text-xl">{s.icon}</span>
                    <span className="text-xs font-bold text-ink">{s.label}</span>
                  </Link>
                ))}
             </div>
           </section>
        </div>
      )}

      {query && (
        <div className="space-y-8 animate-in fade-in">
           {searchSuggestions.length > 0 && <section className="space-y-3">
             <h2 className="text-[10px] font-black uppercase tracking-widest text-muted px-2">Suggested searches</h2>
             <div className="flex flex-wrap gap-2">
               {searchSuggestions.map((term) => <button key={term} type="button" onClick={() => chooseSuggestion(term)} className="rounded-full border border-midnight-border bg-midnight-surface px-3 py-2 text-xs font-bold text-ink hover:border-heart-purple/50">⌕ {term}</button>)}
             </div>
           </section>}
           {/* Shortcuts / Pages */}
           {filteredShortcuts.length > 0 && (
             <section className="space-y-3">
                <h2 className="text-[10px] font-black uppercase tracking-widest text-heart-purple px-2">Features Found</h2>
                <div className="space-y-1">
                   {filteredShortcuts.map(s => (
                     <Link key={s.to} to={s.to} className="card p-3 flex items-center justify-between hover:bg-midnight-surface border-white/5">
                        <div className="flex items-center gap-3">
                           <span className="text-lg">{s.icon}</span>
                           <span className="text-xs font-bold text-ink">{s.label}</span>
                        </div>
                        <span className="text-muted">→</span>
                     </Link>
                   ))}
                </div>
             </section>
           )}

           {/* User Results */}
           <section className="space-y-3">
             <h2 className="text-[10px] font-black uppercase tracking-widest text-muted px-2">People</h2>
             {loading ? (
                <div className="p-4 bg-white/5 rounded-2xl animate-pulse h-16" />
             ) : results.users.length === 0 ? (
                <p className="text-xs text-muted italic px-2">No users found.</p>
             ) : (
                <div className="space-y-1">
                   {results.users.map(u => {
                      const tier = getFameTier(u.fame)
                      return (
                        <Link key={u.id} to={`/u/${u.username}`} className="card p-3 flex items-center justify-between hover:bg-midnight-surface border-white/5 transition-all">
                           <div className="flex items-center gap-3">
                              <div className="relative w-10 h-10 rounded-full bg-slate-800 flex items-center justify-center overflow-hidden border border-white/10">
                                 {u.avatar_url && <img src={u.avatar_url} alt="" onError={handleImageError} className="w-full h-full object-cover" />}
                                 <span className={`avatar-fallback absolute inset-0 items-center justify-center text-sm font-bold text-ink ${u.avatar_url ? 'hidden' : 'flex'}`}>
                                   {(u.username || '?')[0].toUpperCase()}
                                 </span>
                              </div>
                              <div className="min-w-0">
                                 <div className="flex items-center gap-1">
                                    <span className="text-sm font-black text-ink">@{u.username}</span>
                                    <VerifiedBadge verified={u.is_verified} />
                                 </div>
                                 <p className="text-[10px] text-muted font-bold" style={{ color: tier.color }}>{tier.emoji} {tier.label}</p>
                              </div>
                           </div>
                           <span className="text-xs font-black text-heart-purple mr-2">View</span>
                        </Link>
                      )
                   })}
                </div>
             )}
           </section>

           {/* Whisper Results */}
           <section className="space-y-3">
              <h2 className="text-[10px] font-black uppercase tracking-widest text-muted px-2">Whispers</h2>
              {loading ? (
                <div className="p-4 bg-white/5 rounded-2xl animate-pulse h-24" />
              ) : results.whispers.length === 0 ? (
                <p className="text-xs text-muted italic px-2">No matching secrets found.</p>
              ) : (
                <div className="space-y-3">
                   {results.whispers.map(w => (
                     <Link key={w.id} to="/whispers" className="card p-4 block border-white/5 hover:border-heart-purple/20 transition-all">
                        <div className="flex items-center gap-2 mb-2">
                           <span className="text-[10px] font-black text-ink">@{w.author_username}</span>
                           <span className="text-[9px] text-muted">• {timeAgo(w.created_at)}</span>
                        </div>
                        <p className="text-xs text-ink/80 line-clamp-2 italic font-medium">"{w.body}"</p>
                        <div className="flex items-center gap-3 mt-3">
                           <span className="text-[9px] font-black text-muted">❤️ {w.like_count}</span>
                           <span className="text-[9px] font-black text-muted">💬 {w.reply_count}</span>
                        </div>
                     </Link>
                   ))}
                </div>
              )}
           </section>
        </div>
      )}

      {/* Easter egg — searching the exact username of the leaderboard
          #1 overlays their profile with the "looking for me?" reveal. */}
      {showCrown && (
        <div
          className="modal-backdrop fixed inset-0 z-[90] flex items-center justify-center bg-black/70 p-6"
          onClick={dismissEasterEgg}
        >
          <section
            className="card modal-panel p-6 sm:p-8 w-full max-w-xs text-center space-y-4 border border-heart-yellow/40 bg-midnight-surface shadow-2xl relative"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={dismissEasterEgg}
              aria-label="Close"
              className="absolute top-3 right-3 grid h-8 w-8 place-items-center rounded-full bg-white/5 text-muted hover:text-ink"
            >
              ×
            </button>

            <span className="block text-5xl animate-heartBeat" aria-hidden="true">👑</span>

            <div className="mx-auto w-20 h-20 rounded-full bg-slate-800 flex items-center justify-center overflow-hidden border-2 border-heart-yellow/40">
              {topUser.avatar_url && (
                <img src={topUser.avatar_url} alt="" onError={handleImageError} className="w-full h-full object-cover" />
              )}
              <span className={`avatar-fallback absolute inset-0 items-center justify-center text-xl font-bold text-ink ${topUser.avatar_url ? 'hidden' : 'flex'}`}>
                {String(topUser.username || '?')[0].toUpperCase()}
              </span>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-center gap-1">
                <span className="text-sm font-black text-ink">@{topUser.username}</span>
                <VerifiedBadge verified={topUser.is_verified} />
              </div>
              {topUser.fame != null && (
                <p className="text-[10px] font-bold" style={{ color: getFameTier(topUser.fame).color }}>
                  {getFameTier(topUser.fame).emoji} #{1} on the leaderboard · 🌟 {topUser.fame}
                </p>
              )}
            </div>

            <p className="font-display text-3xl font-black text-ink">looking for me?</p>

            <Link
              to={`/u/${topUser.username}`}
              onClick={dismissEasterEgg}
              className="inline-flex items-center gap-2 rounded-xl bg-heart-purple px-4 py-2.5 text-sm font-black text-white hover:opacity-90 transition"
            >
              View profile →
            </Link>
          </section>
        </div>
      )}

      {/* Easter egg — exact-match searches (EASTER_EGG_PAGES) slowly draw
          the artwork on a white card with a Facebook page link. */}
      {showEgg && activeEgg && (
        <div
          className="modal-backdrop fixed inset-0 z-[90] flex items-center justify-center bg-black/70 p-6"
          onClick={dismissEasterEgg}
        >
          <div
            className={`relative w-full max-w-sm ${activeEgg.draw === false
              ? '!bg-transparent !p-0 !shadow-none !ring-0'
              : `rounded-3xl p-5 shadow-2xl ring-1 ring-black/10 ${activeEgg.dark ? 'bg-[#0a0612] ring-heart-purple/40' : 'bg-white'}`}`}
            onClick={(e) => e.stopPropagation()}
          >
            {activeEgg.draw !== false && (
              <button
                type="button"
                onClick={dismissEasterEgg}
                aria-label="Close"
                className="absolute -top-3 -right-3 z-10 grid h-9 w-9 place-items-center rounded-full bg-midnight-surface border border-midnight-border text-lg text-muted shadow-lg hover:text-ink"
              >
                ×
              </button>
            )}

            {/* The drawing: image wipes in left-to-right while a pencil
                rides the reveal edge. Pencil sits above the image so it
                looks like it is the thing drawing the lines. Eggs with
                draw: false (animated GIFs) skip the effect entirely. */}
            <div className="relative mx-auto w-fit">
              <img
                src={activeEgg.image}
                alt={activeEgg.alt}
                draggable={false}
                className={`max-h-[55dvh] max-w-full rounded-2xl select-none ${activeEgg.draw === false ? '' : 'draw-in'} ${activeEgg.ink ? 'ink-art' : ''}`}
              />
              {activeEgg.draw !== false && (
                <div
                  className="draw-pencil pointer-events-none absolute -top-4 bottom-0 w-px"
                  aria-hidden="true"
                >
                  <span className="absolute -top-1 -left-2.5 text-xl">✏️</span>
                  <span
                    className="absolute top-5 bottom-0 w-px"
                    style={{ background: 'linear-gradient(to bottom, rgba(0,0,0,0.35), rgba(0,0,0,0.05))' }}
                  />
                </div>
              )}
            </div>

            {activeEgg.facebook && (
              <a
                href={activeEgg.facebook}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[#1877F2] px-4 py-2.5 text-sm font-black text-white transition hover:opacity-90"
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden="true">
                  <path d="M13.5 21v-7h2.4l.4-3h-2.8V9.1c0-.9.3-1.5 1.6-1.5h1.3V4.9c-.6-.1-1.4-.2-2.2-.2-2.2 0-3.7 1.3-3.7 3.8V11H8v3h2.5v7h3z" />
                </svg>
                Follow on Facebook
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
