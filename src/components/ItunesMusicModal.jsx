import { useEffect, useState } from 'react'

// iTunes music picker used by the whisper composer. Lets the user preview
// a 30s clip and choose the trim start before attaching it to a post.
export default function ItunesMusicModal({ onClose, onSelectTrack }) {
  const [query, setQuery] = useState('')
  const [tracks, setTracks] = useState([])
  const [loading, setLoading] = useState(false)
  const [playingId, setPlayingId] = useState(null)
  const [startMsMap, setStartMsMap] = useState({})
  const [error, setError] = useState('')

  useEffect(() => {
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = ''
    }
  }, [])

  const handleSearch = async (e) => {
    if (e) e.preventDefault()
    if (!query.trim()) return

    setLoading(true)
    setError('')
    try {
      const res = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(query.trim())}&media=music&limit=10`)
      const data = await res.json()
      if (data.results && data.results.length > 0) {
        setTracks(data.results.filter(t => t.previewUrl))
      } else {
        setTracks([])
        setError('No music found.')
      }
    } catch (err) {
      setError('Failed to fetch music from iTunes API.')
    } finally {
      setLoading(false)
    }
  }

  const togglePreview = (track) => {
    if (playingId === track.trackId) {
      if (window._currentAudio) {
        window._currentAudio.pause()
        window._currentAudio = null
      }
      setPlayingId(null)
    } else {
      if (window._currentAudio) {
        window._currentAudio.pause()
      }
      const audio = new Audio(track.previewUrl)
      window._currentAudio = audio
      const startSec = (startMsMap[track.trackId] || 0) / 1000
      audio.currentTime = startSec
      audio.play().catch(() => {})
      setPlayingId(track.trackId)

      const timer = setTimeout(() => {
        audio.pause()
        setPlayingId(null)
      }, 30000)

      audio.onended = () => {
        clearTimeout(timer)
        setPlayingId(null)
      }
    }
  }

  const handleAttach = (track) => {
    if (window._currentAudio) {
      window._currentAudio.pause()
      window._currentAudio = null
    }
    const startMs = startMsMap[track.trackId] || 0
    onSelectTrack({
      title: track.trackName,
      artist: track.artistName,
      artworkUrl: track.artworkUrl100 || '',
      previewUrl: track.previewUrl,
      startMs: startMs,
      durationMs: 30000
    })
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md p-5 space-y-4 text-left shadow-2xl max-h-[90vh] overflow-y-auto my-auto">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-pink-400">🎵 Add Music to Post</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-white text-xl">×</button>
        </div>

        <form onSubmit={handleSearch} className="flex gap-2">
          <input
            type="text"
            placeholder="Search song or artist..."
            className="flex-1 bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 ring-pink-500"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
          />
          <button type="submit" className="bg-pink-500 hover:bg-pink-600 text-white font-bold px-4 py-2 rounded-xl text-sm">
            Search
          </button>
        </form>

        {loading ? (
          <div className="py-10 text-center text-sm text-gray-400">Loading iTunes tracks...</div>
        ) : error ? (
          <div className="py-6 text-center text-sm text-red-400">{error}</div>
        ) : (
          <div className="max-h-80 overflow-y-auto space-y-3 pr-1">
            {tracks.map((track) => {
              const valStart = startMsMap[track.trackId] || 0
              return (
                <div key={track.trackId} className="p-3 bg-slate-800/80 border border-slate-700/60 rounded-xl space-y-2">
                  <div className="flex items-center gap-3">
                    <img src={track.artworkUrl100} alt="" className="w-12 h-12 rounded-lg object-cover" />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-bold text-white truncate">{track.trackName}</div>
                      <div className="text-xs text-gray-400 truncate">{track.artistName}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => togglePreview(track)}
                      className="w-9 h-9 rounded-full bg-purple-600/30 text-purple-400 hover:bg-purple-600/50 flex items-center justify-center text-sm"
                    >
                      {playingId === track.trackId ? '⏸' : '▶'}
                    </button>
                  </div>

                  {playingId === track.trackId && (
                    <div className="space-y-1 pt-1">
                      <div className="flex justify-between text-[11px] text-purple-300">
                        <span>Trim Start: {valStart / 1000}s</span>
                        <span>30s clip</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="20000"
                        step="1000"
                        value={valStart}
                        onChange={(e) => setStartMsMap({ ...startMsMap, [track.trackId]: Number(e.target.value) })}
                        className="w-full accent-pink-500"
                      />
                    </div>
                  )}

                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => handleAttach(track)}
                      className="bg-pink-500 hover:bg-pink-600 text-white font-bold text-xs px-3 py-1.5 rounded-lg"
                    >
                      Attach
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
