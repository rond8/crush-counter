import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { generateMovieIcebreaker, getMovieDetails, getMoviePicks, searchMovies } from '../lib/apiServices'

function getWatchlistKey(userId) {
  return `crushcounter-movie-watchlist-${userId || 'guest'}`
}

function getMovieStoreUrl(movie) {
  return movie.storeUrl || `https://www.imdb.com/find/?q=${encodeURIComponent(movie.title)}`
}

export default function MovieClub() {
  const { user } = useAuth()
  const [movies, setMovies] = useState([])
  const [watchlist, setWatchlist] = useState([])
  const [query, setQuery] = useState('')
  const [activeQuery, setActiveQuery] = useState('')
  const [activeTab, setActiveTab] = useState('discover')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [promptMovie, setPromptMovie] = useState(null)
  const [movieDetails, setMovieDetails] = useState(null)
  const [detailsLoading, setDetailsLoading] = useState(false)
  const [detailsError, setDetailsError] = useState('')
  const detailsRequestId = useRef(0)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    try {
      setWatchlist(JSON.parse(localStorage.getItem(getWatchlistKey(user?.id)) || '[]'))
    } catch {
      setWatchlist([])
    }
  }, [user?.id])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError('')
    const request = activeQuery ? searchMovies(activeQuery) : getMoviePicks()
    request
      .then((results) => {
        if (!cancelled) {
          setMovies(results)
          if (!results.length) setError(activeQuery ? 'No movies found. Try another title.' : 'Movie picks are unavailable right now. Please try again.')
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Could not load movies. Please try again.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [activeQuery])

  const visibleMovies = useMemo(() => {
    if (activeTab === 'watchlist') return watchlist
    return movies
  }, [activeTab, movies, watchlist])

  const toggleWatchlist = (movie) => {
    setWatchlist((current) => {
      const exists = current.some((item) => item.id === movie.id)
      const next = exists ? current.filter((item) => item.id !== movie.id) : [movie, ...current]
      try { localStorage.setItem(getWatchlistKey(user?.id), JSON.stringify(next)) } catch {}
      return next
    })
  }

  const pickRandomMovie = () => {
    const choices = watchlist.length ? watchlist : movies
    if (!choices.length) return
    setPromptMovie(choices[Math.floor(Math.random() * choices.length)])
  }

  const openMovieDetails = async (movie) => {
    const requestId = ++detailsRequestId.current
    setMovieDetails(movie)
    setDetailsLoading(true)
    setDetailsError('')
    try {
      const details = await getMovieDetails(movie.id)
      if (requestId === detailsRequestId.current) setMovieDetails(details)
    } catch (err) {
      if (requestId === detailsRequestId.current) setDetailsError(err.message || 'Could not load movie details.')
    } finally {
      if (requestId === detailsRequestId.current) setDetailsLoading(false)
    }
  }

  const closeMovieDetails = () => {
    detailsRequestId.current += 1
    setMovieDetails(null)
    setDetailsLoading(false)
    setDetailsError('')
  }

  const sharePrompt = async () => {
    if (!promptMovie) return
    const text = generateMovieIcebreaker(promptMovie.title)
    try {
      if (navigator.share) await navigator.share({ title: 'Movie conversation starter', text })
      else {
        await navigator.clipboard.writeText(text)
        setCopied(true)
        setTimeout(() => setCopied(false), 1800)
      }
    } catch {
      // Sharing can be dismissed; no action is needed.
    }
  }

  const submitSearch = (event) => {
    event.preventDefault()
    setActiveTab('discover')
    setActiveQuery(query.trim())
  }

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 pb-32 sm:px-6">
      <header className="space-y-2">
        <Link to="/more" className="text-xs font-bold text-heart-purple hover:underline">← More</Link>
        <p className="pt-3 text-xs font-black uppercase tracking-[0.25em] text-heart-purple">For movie lovers</p>
        <h1 className="font-display text-3xl font-black text-ink sm:text-4xl">Movie Club 🍿</h1>
        <p className="max-w-2xl text-sm text-muted">Find something to watch, save picks, and start a movie conversation.</p>
      </header>

      <section id="movie-club" className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.2em] text-heart-purple">For movie lovers</p>
            <h2 className="font-display text-2xl font-black text-ink">Movie Club 🍿</h2>
          </div>
          <button onClick={pickRandomMovie} disabled={!watchlist.length && !movies.length} className="btn-ghost !px-4 !py-2 text-xs disabled:opacity-40">
            Pick tonight’s movie
          </button>
        </div>

        <form onSubmit={submitSearch} className="flex gap-2">
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search movies..."
            aria-label="Search movies"
            className="min-w-0 flex-1 rounded-xl border border-midnight-border bg-midnight-surface px-4 py-3 text-sm text-ink outline-none focus:border-heart-purple"
          />
          <button type="submit" className="btn-primary !px-5 !py-2 text-xs">Search</button>
        </form>

        <div className="flex gap-2 border-b border-midnight-border">
          {[
            { id: 'discover', label: activeQuery ? 'Search results' : 'Movie picks' },
            { id: 'watchlist', label: `My watchlist (${watchlist.length})` },
          ].map((tab) => (
            <button key={tab.id} onClick={() => setActiveTab(tab.id)} className={`border-b-2 px-3 py-2 text-xs font-bold ${activeTab === tab.id ? 'border-heart-purple text-heart-purple' : 'border-transparent text-muted hover:text-ink'}`}>
              {tab.label}
            </button>
          ))}
        </div>

        {loading && activeTab === 'discover' ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {[1, 2, 3, 4, 5].map((item) => <div key={item} className="h-64 animate-pulse rounded-xl bg-white/5" />)}
          </div>
        ) : error && activeTab === 'discover' ? (
          <div className="card p-8 text-center text-sm text-muted">{error}</div>
        ) : visibleMovies.length === 0 ? (
          <div className="card p-8 text-center text-sm text-muted">Your watchlist is empty. Save a movie from Discover to keep it here.</div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {visibleMovies.map((movie) => {
              const saved = watchlist.some((item) => item.id === movie.id)
              return (
                <article key={movie.id} className="overflow-hidden rounded-xl border border-midnight-border bg-midnight-surface">
                  <button type="button" onClick={() => openMovieDetails(movie)} className="block w-full" aria-label={`View details for ${movie.title}`}>
                    <img src={movie.poster || 'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?w=500'} alt={`${movie.title} poster`} loading="lazy" className="aspect-[2/3] w-full bg-black/30 object-cover" />
                  </button>
                  <div className="space-y-2 p-3">
                    <div className="min-h-10">
                      <button type="button" onClick={() => openMovieDetails(movie)} className="line-clamp-2 text-left text-sm font-bold text-ink hover:text-heart-purple">{movie.title}</button>
                      <p className="mt-0.5 text-[10px] text-muted">{movie.releaseDate?.slice(0, 4) || 'Release date unavailable'} · {movie.genre}</p>
                      <a href={getMovieStoreUrl(movie)} target="_blank" rel="noreferrer" className="mt-1 inline-block text-[10px] font-bold text-heart-purple hover:underline">View on IMDb</a>
                    </div>
                    <button onClick={() => toggleWatchlist(movie)} className={`w-full rounded-lg px-2 py-2 text-[10px] font-black uppercase tracking-wide ${saved ? 'bg-heart-purple/15 text-heart-purple' : 'bg-white/5 text-muted hover:text-ink'}`}>
                      {saved ? '♥ Saved' : '+ Watchlist'}
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
        )}

        <div className="rounded-xl border border-midnight-border bg-midnight-surface/70 p-4 text-[10px] leading-relaxed text-muted">
          Movie metadata and posters are provided by the OMDb API under CC BY-NC 4.0. Select a title to open its IMDb page.
        </div>
      </section>

      {movieDetails && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4" role="dialog" aria-modal="true" aria-labelledby="movie-details-title">
          <div className="max-h-[90vh] w-full max-w-xl space-y-4 overflow-y-auto rounded-2xl border border-midnight-border bg-midnight-surface p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-heart-purple">Movie details</p>
                <h2 id="movie-details-title" className="mt-1 font-display text-xl font-black text-ink">{movieDetails.title}</h2>
              </div>
              <button type="button" onClick={closeMovieDetails} aria-label="Close movie details" className="text-xl text-muted hover:text-ink">×</button>
            </div>

            {detailsLoading ? (
              <div className="space-y-3" aria-label="Loading movie details">
                <div className="h-5 animate-pulse rounded bg-white/5" />
                <div className="h-24 animate-pulse rounded bg-white/5" />
              </div>
            ) : detailsError ? (
              <div role="alert" className="rounded-xl border border-heart-red/30 bg-heart-red/10 p-3 text-sm text-heart-red">{detailsError}</div>
            ) : (
              <>
                <div className="flex gap-4">
                  <img src={movieDetails.poster || 'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?w=500'} alt={`${movieDetails.title} poster`} className="h-44 w-32 shrink-0 rounded-xl bg-black/30 object-cover" />
                  <div className="min-w-0 space-y-2 text-xs text-muted">
                    <p>{movieDetails.released || movieDetails.releaseDate} · {movieDetails.runtime} · {movieDetails.rated}</p>
                    <p className="font-semibold text-ink">{movieDetails.genre}</p>
                    {movieDetails.imdbRating && <p className="text-sm font-black text-heart-yellow">⭐ {movieDetails.imdbRating} / 10 on IMDb</p>}
                    {movieDetails.director && <p><span className="font-bold text-ink">Director:</span> {movieDetails.director}</p>}
                  </div>
                </div>
                {movieDetails.plot && <p className="rounded-xl bg-white/[0.03] p-3 text-sm leading-relaxed text-ink/90">{movieDetails.plot}</p>}
                {movieDetails.actors && <p className="text-xs leading-relaxed text-muted"><span className="font-bold text-ink">Cast:</span> {movieDetails.actors}</p>}
                {movieDetails.ratings?.length > 0 && (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {movieDetails.ratings.map((rating) => (
                      <div key={rating.Source} className="rounded-xl bg-white/[0.04] p-3 text-center">
                        <p className="text-[10px] text-muted">{rating.Source}</p>
                        <p className="mt-1 text-sm font-black text-ink">{rating.Value}</p>
                      </div>
                    ))}
                  </div>
                )}
                <a href={getMovieStoreUrl(movieDetails)} target="_blank" rel="noreferrer" className="block text-center text-xs font-bold text-heart-purple hover:underline">Open IMDb page</a>
              </>
            )}
          </div>
        </div>
      )}

      {promptMovie && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-labelledby="movie-prompt-title">
          <div className="w-full max-w-sm space-y-4 rounded-2xl border border-midnight-border bg-midnight-surface p-5 shadow-2xl">
            <div className="flex items-center justify-between gap-3">
              <h2 id="movie-prompt-title" className="font-display text-lg font-black text-ink">Movie night pick</h2>
              <button onClick={() => setPromptMovie(null)} aria-label="Close" className="text-xl text-muted hover:text-ink">×</button>
            </div>
            <div className="flex gap-3">
              <img src={promptMovie.poster} alt="" className="h-28 w-20 rounded-lg object-cover" />
              <div className="min-w-0">
                <p className="font-bold text-ink">{promptMovie.title}</p>
                <p className="mt-2 text-xs leading-relaxed text-muted">{promptMovie.releaseDate || 'Release year unavailable'} · {promptMovie.genre}</p>
              </div>
            </div>
            <p className="rounded-xl bg-heart-purple/10 p-3 text-sm text-ink">{generateMovieIcebreaker(promptMovie.title)}</p>
            <a href={getMovieStoreUrl(promptMovie)} target="_blank" rel="noreferrer" className="block text-center text-xs font-bold text-heart-purple hover:underline">View movie on IMDb</a>
            <button onClick={sharePrompt} className="btn-primary w-full !py-2.5 text-xs">{copied ? 'Copied!' : 'Share conversation starter'}</button>
            <Link to="/whispers" onClick={() => setPromptMovie(null)} className="block text-center text-xs font-bold text-heart-purple hover:underline">Talk about it on Whispers</Link>
          </div>
        </div>
      )}
    </div>
  )
}
