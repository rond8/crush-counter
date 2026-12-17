import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import {
  completeSpotifyAuthorization,
  connectSpotify,
  disconnectSpotify,
  getSpotifyAccessToken,
  isSpotifyConfigured,
  searchSpotifyTracks,
} from '../lib/spotifyMusic'

function getFavoritesKey(userId) {
  return `crushcounter-spotify-music-favorites-${userId || 'guest'}`
}

function formatDuration(durationMs) {
  const totalSeconds = Math.floor((durationMs || 0) / 1000)
  return `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, '0')}`
}

function SpotifyIcon({ className = 'h-5 w-5' }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M7 10c3.5-1 7-.6 10 1M8 13c2.8-.7 5.7-.3 8.2 1M9 16c2-.5 4-.2 5.8.7" /></svg>
}

function HeartIcon({ filled = false }) {
  return <svg className="h-5 w-5" viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z" /></svg>
}

export default function Music() {
  const { user } = useAuth()
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [tracks, setTracks] = useState([])
  const [total, setTotal] = useState(0)
  const [offset, setOffset] = useState(0)
  const [activeTrack, setActiveTrack] = useState(null)
  const [favorites, setFavorites] = useState([])
  const [activeTab, setActiveTab] = useState('discover')
  const [connected, setConnected] = useState(false)
  const [connecting, setConnecting] = useState(true)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(getFavoritesKey(user?.id)) || '[]')
      setFavorites(Array.isArray(saved) ? saved : [])
    } catch {
      setFavorites([])
    }
  }, [user?.id])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const completed = await completeSpotifyAuthorization()
        const token = await getSpotifyAccessToken()
        if (!cancelled) {
          setConnected(Boolean(token))
          if (completed) setError('Spotify connected. Search for a song or artist to start.')
        }
      } catch (authError) {
        if (!cancelled) setError(authError.message || 'Could not connect to Spotify.')
      } finally {
        if (!cancelled) setConnecting(false)
      }
    })()
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setDebouncedQuery(query.trim())
      setOffset(0)
    }, 400)
    return () => window.clearTimeout(timeout)
  }, [query])

  useEffect(() => {
    if (!connected || debouncedQuery.length < 2 || activeTab !== 'discover') {
      setLoading(false)
      if (activeTab === 'discover' && debouncedQuery.length < 2) {
        setTracks([])
        setTotal(0)
        setError('')
      }
      return undefined
    }
    const controller = new AbortController()
    setLoading(true)
    setError('')
    searchSpotifyTracks(debouncedQuery, offset, controller.signal)
      .then((result) => {
        setTracks((current) => offset === 0 ? result.tracks : [...current, ...result.tracks])
        setTotal(result.total)
        if (!result.tracks.length && offset === 0) setError('No matching tracks. Try another title or artist.')
      })
      .catch((searchError) => {
        if (searchError.name !== 'AbortError') setError(searchError.message || 'Spotify search failed.')
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [activeTab, connected, debouncedQuery, offset])

  const visibleTracks = useMemo(() => activeTab === 'favorites' ? favorites : tracks, [activeTab, favorites, tracks])

  const handleConnect = async () => {
    setError('')
    setConnecting(true)
    try {
      await connectSpotify()
    } catch (connectError) {
      setError(connectError.message || 'Could not start Spotify sign-in.')
      setConnecting(false)
    }
  }

  const handleDisconnect = () => {
    disconnectSpotify()
    setConnected(false)
    setTracks([])
    setTotal(0)
    setActiveTrack(null)
    setError('Spotify disconnected.')
  }

  const toggleFavorite = (track) => {
    setFavorites((current) => {
      const exists = current.some((item) => item.id === track.id)
      const next = exists ? current.filter((item) => item.id !== track.id) : [track, ...current]
      try { localStorage.setItem(getFavoritesKey(user?.id), JSON.stringify(next)) } catch {}
      return next
    })
  }

  const openSpotifySearch = () => {
    const searchTerm = query.trim()
    if (!searchTerm) return
    window.open(`https://open.spotify.com/search/${encodeURIComponent(searchTerm)}`, '_blank', 'noopener,noreferrer')
  }

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 pb-32 sm:px-6">
      <header className="space-y-2">
        <Link to="/more" className="text-xs font-bold text-heart-purple hover:underline">← More</Link>
        <p className="pt-3 text-xs font-black uppercase tracking-[.25em] text-heart-purple">Spotify catalog</p>
        <h1 className="font-display text-3xl font-black text-ink sm:text-4xl">Music Streaming</h1>
        <p className="max-w-2xl text-sm text-muted">Search Spotify’s catalog, play tracks in the embedded player, and keep your favorites on this device.</p>
      </header>

      {activeTrack && (
        <section className="space-y-4 overflow-hidden rounded-2xl border border-heart-purple/40 bg-gradient-to-br from-heart-purple/15 via-midnight-surface to-midnight-surface p-5 shadow-glow-purple">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-midnight-border/60 pb-3">
            <div className="flex min-w-0 items-center gap-3">
              {activeTrack.image ? <img src={activeTrack.image} alt="" className="h-14 w-14 shrink-0 rounded-xl object-cover ring-2 ring-heart-purple/40" /> : <div className="grid h-14 w-14 shrink-0 place-items-center rounded-xl bg-heart-purple/20"><SpotifyIcon /></div>}
              <div className="min-w-0"><span className="inline-block rounded-md bg-heart-purple/20 px-2 py-0.5 text-[10px] font-bold text-heart-purple">Now playing · Spotify</span><h2 className="truncate font-display text-base font-black text-ink">{activeTrack.title}</h2><p className="truncate text-xs text-muted">{activeTrack.artist}{activeTrack.album ? ` · ${activeTrack.album}` : ''}</p></div>
            </div>
            <a href={activeTrack.spotifyUrl} target="_blank" rel="noreferrer" className="btn-primary inline-flex items-center gap-2 !px-3 !py-1.5 text-xs"><SpotifyIcon className="h-4 w-4" />Open in Spotify ↗</a>
          </div>
          <iframe key={activeTrack.id} src={activeTrack.embedUrl} title={`Spotify player for ${activeTrack.title}`} width="100%" height="152" frameBorder="0" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy" className="w-full rounded-xl border-0" />
          <p className="text-center text-[10px] text-muted">Use Spotify’s player controls for playback and volume. Full track availability depends on Spotify and your account or region.</p>
        </section>
      )}

      <section className="space-y-5">
        <form onSubmit={(event) => { event.preventDefault(); setActiveTab('discover'); if (!connected) openSpotifySearch(); else { setDebouncedQuery(query.trim()); setOffset(0) } }} className="flex gap-2">
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search any song, album, or artist" aria-label="Search Spotify music" className="min-w-0 flex-1 rounded-xl border border-midnight-border bg-midnight-surface px-4 py-3 text-sm text-ink outline-none focus:border-heart-purple" />
          <button type="submit" className="btn-primary inline-flex items-center gap-2 !px-4 !py-2 text-xs"><SpotifyIcon className="h-4 w-4" />Search</button>
        </form>

        {!isSpotifyConfigured() ? (
          <div className="rounded-2xl border border-heart-purple/20 bg-heart-purple/5 p-4 text-sm text-muted">
            <p className="font-bold text-ink">Connect Spotify to search and load tracks here.</p>
            <p className="mt-1 text-xs leading-relaxed">Add a Spotify app Client ID and the matching redirect URL to your environment. Or search Spotify directly and open a track there.</p>
            <button type="button" onClick={openSpotifySearch} disabled={!query.trim()} className="mt-3 rounded-full border border-heart-purple/30 px-4 py-2 text-xs font-bold text-heart-purple hover:bg-heart-purple/10 disabled:opacity-40">Search on Spotify ↗</button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-midnight-border bg-midnight-surface/70 px-4 py-3">
            <p className="text-xs text-muted">{connecting ? 'Checking Spotify connection…' : connected ? <><span className="mr-2 inline-block h-2 w-2 rounded-full bg-emerald-400" />Connected · Spotify track search</> : 'Connect Spotify to search its catalog.'}</p>
            <div className="flex gap-2">
              {!connected && <button type="button" onClick={handleConnect} disabled={connecting} className="rounded-full bg-[#1ed760] px-4 py-2 text-xs font-black text-black hover:bg-[#1fdf64] disabled:opacity-50">{connecting ? 'Please wait…' : 'Connect Spotify'}</button>}
              {connected && <button type="button" onClick={handleDisconnect} className="rounded-full border border-midnight-border px-3 py-2 text-xs font-bold text-muted hover:text-ink">Disconnect</button>}
              <button type="button" onClick={openSpotifySearch} disabled={!query.trim()} className="rounded-full border border-heart-purple/30 px-3 py-2 text-xs font-bold text-heart-purple hover:bg-heart-purple/10 disabled:opacity-40">Open Search ↗</button>
            </div>
          </div>
        )}

        {error && <p role="status" className="rounded-xl border border-heart-purple/20 bg-midnight-surface p-3 text-sm text-muted">{error}</p>}

        <div className="flex items-center gap-5 border-b border-midnight-border">
          {[{ id: 'discover', label: 'Discover' }, { id: 'favorites', label: `My Favorites (${favorites.length})` }].map((tab) => <button key={tab.id} type="button" onClick={() => setActiveTab(tab.id)} className={`border-b-2 px-2 py-3 text-xs font-bold ${activeTab === tab.id ? 'border-heart-purple text-heart-purple' : 'border-transparent text-muted hover:text-ink'}`}>{tab.label}</button>)}
          {activeTab === 'discover' && connected && debouncedQuery && <span className="ml-auto text-[10px] text-muted">{total.toLocaleString()} results</span>}
        </div>

        {loading && activeTab === 'discover' ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">{Array.from({ length: 10 }, (_, index) => <div key={index} className="h-64 animate-pulse rounded-2xl bg-white/5" />)}</div>
        ) : visibleTracks.length ? (
          <>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
              {visibleTracks.map((track) => {
                const isFavorite = favorites.some((item) => item.id === track.id)
                const isCurrent = activeTrack?.id === track.id
                return <article key={track.id} className={`group relative overflow-hidden rounded-2xl border transition ${isCurrent ? 'border-heart-purple bg-heart-purple/10 shadow-glow-purple' : 'border-midnight-border bg-midnight-surface hover:border-heart-purple/50'}`}>
                  <button type="button" onClick={() => setActiveTrack(track)} className="block w-full text-left" aria-label={`Play ${track.title} by ${track.artist} in Spotify`}>
                    <div className="relative aspect-square overflow-hidden bg-black/40">
                      {track.image ? <img src={track.image} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" /> : <div className="grid h-full place-items-center text-heart-green"><SpotifyIcon className="h-12 w-12" /></div>}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/10 to-transparent" />
                      <span className="absolute bottom-3 left-3 right-3"><span className="block truncate text-sm font-black text-white">{track.title}</span><span className="mt-1 block truncate text-[10px] text-white/70">{track.artist}</span></span>
                      <span className="absolute right-2 top-2 rounded-full bg-black/65 px-2 py-1 text-[9px] font-bold text-white">{formatDuration(track.durationMs)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 p-3"><span className="truncate text-[10px] text-muted">{track.album || 'Spotify track'}</span><span className="shrink-0 text-[9px] font-bold text-heart-green">Spotify ↗</span></div>
                  </button>
                  <button type="button" onClick={() => toggleFavorite(track)} aria-label={isFavorite ? `Remove ${track.title} from favorites` : `Add ${track.title} to favorites`} aria-pressed={isFavorite} className={`absolute right-2 top-2 rounded-full p-2 shadow-lg backdrop-blur ${isFavorite ? 'bg-heart-red/90 text-white' : 'bg-black/60 text-white hover:bg-heart-red/80'}`}><HeartIcon filled={isFavorite} /></button>
                </article>
              })}
            </div>
            {activeTab === 'discover' && offset + 10 < total && <div className="text-center"><button type="button" onClick={() => setOffset((current) => current + 10)} disabled={loading} className="rounded-full border border-midnight-border px-5 py-2.5 text-xs font-bold text-ink hover:border-heart-purple/50 disabled:opacity-50">{loading ? 'Loading…' : 'Load more tracks'}</button></div>}
          </>
        ) : (
          <div className="card p-8 text-center text-sm text-muted">{activeTab === 'favorites' ? 'No favorite tracks saved yet. Tap the heart on a song to keep it here.' : !connected && isSpotifyConfigured() ? 'Connect Spotify to search and play songs from the catalog.' : query.trim().length < 2 ? 'Search for a song or artist to discover tracks.' : error || 'No tracks found.'}</div>
        )}
      </section>
    </div>
  )
}
