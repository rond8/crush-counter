import { useEffect, useState } from 'react'
import { registerGiphyGifSend, searchGiphyGifs } from '../lib/giphy'

export default function GiphyGifPicker({ onSelect, onClose }) {
  const [query, setQuery] = useState('')
  const [gifs, setGifs] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setLoading(true)
      setError('')
      try {
        const results = await searchGiphyGifs(query, controller.signal)
        setGifs(results)
      } catch (requestError) {
        if (requestError.name !== 'AbortError') {
          setGifs([])
          setError(requestError.message || 'Could not load GIPHY GIFs.')
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }, 250)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query])

  const selectGif = (gif) => {
    registerGiphyGifSend(gif.analyticsUrl)
    onSelect({ ...gif, searchQuery: query })
  }

  return <div className="absolute inset-0 z-20 flex min-h-0 flex-col bg-midnight-surface">
    <div className="flex items-center gap-3 border-b border-midnight-border p-4">
      <div className="relative min-w-0 flex-1">
        <input
          autoFocus
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search GIPHY GIFs"
          className="w-full rounded-full border border-midnight-border bg-midnight px-4 py-2.5 text-sm text-ink outline-none focus:border-heart-purple"
          aria-label="Search GIPHY GIFs"
        />
      </div>
      <button type="button" onClick={onClose} className="rounded-full px-3 py-2 text-xs font-bold text-muted hover:bg-white/5 hover:text-ink">Close</button>
    </div>

    {loading ? <div className="grid flex-1 grid-cols-3 gap-2 overflow-y-auto p-3 sm:grid-cols-4">{Array.from({ length: 12 }, (_, index) => <div key={index} className="aspect-square animate-pulse rounded-xl bg-white/5" />)}</div> : error ? (
      <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
        <p className="text-sm font-bold text-ink">GIF search unavailable</p>
        <p className="mt-2 max-w-sm text-xs leading-relaxed text-muted">{error}</p>
        {error.includes('VITE_GIPHY_API_KEY') && <a href="https://developers.giphy.com/dashboard/" target="_blank" rel="noreferrer" className="mt-3 text-xs font-bold text-heart-purple underline">Get a GIPHY API key</a>}
      </div>
    ) : gifs.length === 0 ? (
      <p className="flex flex-1 items-center justify-center text-sm text-muted">No GIFs found. Try another search.</p>
    ) : (
      <div className="grid min-h-0 flex-1 grid-cols-3 gap-2 overflow-y-auto p-3 sm:grid-cols-4">
        {gifs.map((gif) => <button key={gif.id} type="button" onClick={() => selectGif(gif)} title={gif.description} aria-label={`Send GIF: ${gif.description}`} className="aspect-square overflow-hidden rounded-xl bg-midnight transition hover:ring-2 hover:ring-heart-purple focus:outline-none focus:ring-2 focus:ring-heart-purple">
          <img src={gif.previewUrl} alt={gif.description} loading="lazy" className="h-full w-full object-cover" />
        </button>)}
      </div>
    )}

    <div className="border-t border-midnight-border px-4 py-2 text-right text-[10px] font-bold text-muted">Powered by GIPHY</div>
  </div>
}
