import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import StudyCards from '../components/StudyCards'

const JIKAN_TOP_URL = 'https://api.jikan.moe/v4/top/anime?limit=24&filter=bypopularity'
const JIKAN_CACHE_KEY = 'anime-study-lounge-top-anime-v1'
const TASKS_KEY = 'anime-study-lounge-tasks-v1'
const DEFAULT_DURATIONS = { focus: 25, short: 5, long: 15 }
const MOTIVATION = [
  'One page, one problem, one small win at a time.',
  'Your next chapter starts with the work you do now.',
  'Take a breath. Find your rhythm. Keep going.',
  'Progress is quiet; let today’s effort speak for itself.',
  'You do not need to finish everything. Just begin.',
]
const SOUND_SEARCHES = [
  { label: 'Lofi beats', query: 'lofi beats study' },
  { label: 'Rain', query: 'rain sounds for studying' },
  { label: 'Cafe', query: 'cafe ambience study' },
  { label: 'Anime OST', query: 'anime soundtrack study' },
]

let animeRequestCache = { data: null, savedAt: 0 }

function Icon({ name, className = 'h-5 w-5' }) {
  const shared = { className, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }
  const paths = {
    play: <><path d="m8 5 12 7-12 7V5Z" /></>,
    pause: <><path d="M8 5v14M16 5v14" /></>,
    reset: <><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /></>,
    skip: <><path d="m5 5 10 7-10 7V5ZM19 5v14" /></>,
    search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
    sparkle: <><path d="m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3Z" /><path d="m19 14 1.1 2.9L23 18l-2.9 1.1L19 22l-1.1-2.9L15 18l2.9-1.1L19 14Z" /></>,
    check: <><path d="m5 12 4 4L19 6" /></>,
    trash: <><path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v6m6-6v6" /></>,
    book: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21V5.5Z" /><path d="M4 17a2.5 2.5 0 0 1 2.5-2.5H20M8 7h8m-8 3h8" /></>,
    spotify: <><circle cx="12" cy="12" r="9" /><path d="M7 10c3.5-1 7-.6 10 1M8 13c2.8-.7 5.7-.3 8.2 1M9 16c2-.5 4-.2 5.8.7" /></>,
  }
  return <svg {...shared}>{paths[name]}</svg>
}

function formatTime(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

function readSavedTasks() {
  if (typeof window === 'undefined') return []
  try {
    const stored = JSON.parse(window.localStorage.getItem(TASKS_KEY) || '[]')
    return Array.isArray(stored) ? stored : []
  } catch {
    return []
  }
}

function playChime() {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext
    if (!AudioContextClass) return
    const context = new AudioContextClass()
    const now = context.currentTime
    ;[660, 880].forEach((frequency, index) => {
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      oscillator.type = 'sine'
      oscillator.frequency.value = frequency
      gain.gain.setValueAtTime(0.0001, now + index * 0.18)
      gain.gain.exponentialRampToValueAtTime(0.12, now + index * 0.18 + 0.025)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + index * 0.18 + 0.32)
      oscillator.connect(gain)
      gain.connect(context.destination)
      oscillator.start(now + index * 0.18)
      oscillator.stop(now + index * 0.18 + 0.34)
    })
    window.setTimeout(() => context.close().catch(() => {}), 900)
  } catch {
    // Audio can be unavailable when the browser blocks Web Audio.
  }
}

function getAnimeList(signal) {
  const isFresh = animeRequestCache.data && Date.now() - animeRequestCache.savedAt < 30 * 60 * 1000
  if (isFresh) return Promise.resolve(animeRequestCache.data)
  try {
    const saved = JSON.parse(localStorage.getItem(JIKAN_CACHE_KEY) || 'null')
    if (saved?.items?.length && Date.now() - saved.savedAt < 30 * 60 * 1000) {
      animeRequestCache = { data: saved.items, savedAt: saved.savedAt }
      return Promise.resolve(saved.items)
    }
  } catch {
    // Ignore malformed or unavailable browser storage and fetch fresh data.
  }
  return fetch(JIKAN_TOP_URL, { signal }).then(async (response) => {
    if (!response.ok) throw new Error('Anime artwork is unavailable right now.')
    const payload = await response.json()
    const items = (payload.data || []).map((anime) => ({
      id: anime.mal_id,
      title: anime.title_english || anime.title,
      image: anime.images?.webp?.large_image_url || anime.images?.jpg?.large_image_url || '',
      score: anime.score,
      synopsis: anime.synopsis,
    })).filter((anime) => anime.image)
    animeRequestCache = { data: items, savedAt: Date.now() }
    try { localStorage.setItem(JIKAN_CACHE_KEY, JSON.stringify({ items, savedAt: animeRequestCache.savedAt })) } catch {}
    return items
  })
}

function parseSpotifyContent(input) {
  const value = input.trim()
  const uriMatch = value.match(/^spotify:(track|album|playlist|artist|show|episode):([a-zA-Z0-9]+)$/)
  if (uriMatch) return { type: uriMatch[1], id: uriMatch[2] }
  try {
    const url = new URL(value)
    if (!['open.spotify.com', 'www.open.spotify.com'].includes(url.hostname)) return null
    const parts = url.pathname.split('/').filter(Boolean)
    const type = parts[0] === 'embed' ? parts[1] : parts[0]
    const id = parts[0] === 'embed' ? parts[2] : parts[1]
    if (!['track', 'album', 'playlist', 'artist', 'show', 'episode'].includes(type) || !id) return null
    return { type, id }
  } catch {
    return null
  }
}

export default function Study() {
  const [anime, setAnime] = useState([])
  const [animeError, setAnimeError] = useState('')
  const [backgroundIndex, setBackgroundIndex] = useState(0)
  const [focusBackground, setFocusBackground] = useState(false)
  const [quoteIndex, setQuoteIndex] = useState(0)
  const [mode, setMode] = useState('focus')
  const [durations, setDurations] = useState(DEFAULT_DURATIONS)
  const [secondsLeft, setSecondsLeft] = useState(DEFAULT_DURATIONS.focus * 60)
  const [running, setRunning] = useState(false)
  const [focusSessions, setFocusSessions] = useState(0)
  const [tasks, setTasks] = useState(readSavedTasks)
  const [newTask, setNewTask] = useState('')
  const [spotifyQuery, setSpotifyQuery] = useState('')
  const [spotifyInput, setSpotifyInput] = useState('')
  const [spotifyContent, setSpotifyContent] = useState(null)
  const [spotifyError, setSpotifyError] = useState('')

  const currentAnime = anime[backgroundIndex] || null
  const timerLabel = mode === 'focus' ? 'Focus Time' : mode === 'short' ? 'Short Break' : 'Long Break'
  const timerDuration = durations[mode] * 60
  const spotifyEmbedUrl = spotifyContent
    ? `https://open.spotify.com/embed/${spotifyContent.type}/${spotifyContent.id}?utm_source=generator&theme=0`
    : ''
  const spotifyFrameHeight = spotifyContent?.type === 'playlist' || spotifyContent?.type === 'album' || spotifyContent?.type === 'artist' ? 352 : 152

  const advanceMode = useCallback(() => {
    if (mode === 'focus') {
      const completed = focusSessions + 1
      setFocusSessions(completed)
      const nextMode = completed % 4 === 0 ? 'long' : 'short'
      setMode(nextMode)
      setSecondsLeft(durations[nextMode] * 60)
    } else {
      setMode('focus')
      setSecondsLeft(durations.focus * 60)
    }
  }, [durations, focusSessions, mode])

  useEffect(() => {
    let cancelled = false
    const controller = new AbortController()
    getAnimeList(controller.signal)
      .then((items) => { if (!cancelled) setAnime(items) })
      .catch((error) => { if (!cancelled && error.name !== 'AbortError') setAnimeError(error.message || 'Could not load anime backgrounds.') })
    return () => { cancelled = true; controller.abort() }
  }, [])

  useEffect(() => {
    if (!running) return undefined
    const interval = window.setInterval(() => setSecondsLeft((current) => Math.max(0, current - 1)), 1000)
    return () => window.clearInterval(interval)
  }, [running])

  useEffect(() => {
    if (!running || secondsLeft !== 0) return
    setRunning(false)
    playChime()
    advanceMode()
  }, [advanceMode, running, secondsLeft])

  useEffect(() => {
    const previousTitle = document.title
    return () => { document.title = previousTitle }
  }, [])

  useEffect(() => {
    document.title = `(${formatTime(secondsLeft)}) ${timerLabel} | Anime Study Lounge`
  }, [secondsLeft, timerLabel])

  useEffect(() => {
    try { window.localStorage.setItem(TASKS_KEY, JSON.stringify(tasks)) } catch {}
  }, [tasks])

  useEffect(() => {
    if (anime.length < 2 || focusBackground) return undefined
    const interval = window.setInterval(() => setQuoteIndex((current) => (current + 1) % MOTIVATION.length), 45000)
    return () => window.clearInterval(interval)
  }, [anime.length, focusBackground])

  const animeBackdrop = useMemo(() => currentAnime?.image ? {
    backgroundImage: `linear-gradient(110deg, rgba(8, 10, 22, .92), rgba(12, 10, 25, .72)), url("${currentAnime.image}")`,
  } : undefined, [currentAnime])

  const changeMode = (nextMode) => {
    setRunning(false)
    setMode(nextMode)
    setSecondsLeft(durations[nextMode] * 60)
  }

  const updateDuration = (key, value) => {
    const minutes = Math.max(1, Math.min(120, Number(value) || 1))
    setDurations((current) => ({ ...current, [key]: minutes }))
    if (mode === key && !running) setSecondsLeft(minutes * 60)
  }

  const resetTimer = () => { setRunning(false); setSecondsLeft(timerDuration) }

  const addTask = (event) => {
    event.preventDefault()
    const title = newTask.trim()
    if (!title) return
    setTasks((current) => [{ id: `${Date.now()}-${Math.random()}`, title, done: false }, ...current])
    setNewTask('')
  }

  const toggleTask = (taskId) => setTasks((current) => current.map((task) => task.id === taskId ? { ...task, done: !task.done } : task))
  const deleteTask = (taskId) => setTasks((current) => current.filter((task) => task.id !== taskId))

  const loadSpotify = (event) => {
    event.preventDefault()
    const parsed = parseSpotifyContent(spotifyInput)
    if (!parsed) {
      setSpotifyError('Paste a Spotify track, album, playlist, or artist link (or a Spotify URI).')
      return
    }
    setSpotifyContent(parsed)
    setSpotifyError('')
  }

  const searchSpotify = (query = spotifyQuery) => {
    const cleanQuery = query.trim()
    if (!cleanQuery) return
    window.open(`https://open.spotify.com/search/${encodeURIComponent(cleanQuery)}`, '_blank', 'noopener,noreferrer')
  }

  const cycleBackground = () => {
    if (!anime.length) return
    setBackgroundIndex((index) => (index + 1) % anime.length)
  }

  return (
    <div className="relative isolate min-h-[calc(100vh-4rem)] overflow-hidden bg-[#080a12] text-white">
      {animeBackdrop && !focusBackground && <div className="pointer-events-none absolute inset-0 -z-20 scale-105 bg-cover bg-center opacity-90 transition-all duration-700" style={animeBackdrop} />}
      <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top_left,rgba(139,92,246,.18),transparent_45%),linear-gradient(to_bottom,rgba(8,10,18,.25),#080a12_80%)]" />
      <main className="mx-auto max-w-7xl space-y-7 px-4 py-6 pb-32 sm:px-6 lg:py-9">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Link to="/more" className="text-xs font-bold text-violet-300 hover:underline">← More</Link>
            <p className="mt-4 text-[10px] font-black uppercase tracking-[.3em] text-violet-300">A softer place to focus</p>
            <h1 className="mt-1 text-3xl font-black tracking-tight sm:text-4xl">Anime Study Lounge</h1>
            <p className="mt-2 max-w-2xl text-sm text-slate-300">Settle in, pick a scene, and make a little progress at a time.</p>
          </div>
          <button type="button" onClick={() => setFocusBackground((current) => !current)} aria-pressed={focusBackground} className={`inline-flex items-center gap-2 rounded-full border px-4 py-2.5 text-xs font-bold transition ${focusBackground ? 'border-violet-400 bg-violet-500/20 text-violet-100' : 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'}`}>
            <Icon name="sparkle" className="h-4 w-4" />{focusBackground ? 'Focus background on' : 'Turn on focus mode'}
          </button>
        </header>

        <section className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(330px,.65fr)]">
          <article className="rounded-[2rem] border border-white/10 bg-slate-950/50 p-5 shadow-2xl shadow-black/30 backdrop-blur-xl sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                {[['focus', 'Focus'], ['short', 'Short break'], ['long', 'Long break']].map(([key, label]) => (
                  <button key={key} type="button" onClick={() => changeMode(key)} aria-pressed={mode === key} className={`rounded-full px-4 py-2 text-xs font-bold transition ${mode === key ? 'bg-violet-500 text-white shadow-lg shadow-violet-950/50' : 'bg-white/5 text-slate-300 hover:bg-white/10'}`}>{label}</button>
                ))}
              </div>
              <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-400">Session {focusSessions + 1} · Every 4th break is long</span>
            </div>

            <div className="grid gap-6 py-8 sm:grid-cols-[1fr_220px] sm:items-center sm:py-10">
              <div className="text-center sm:text-left">
                <p className="text-xs font-bold uppercase tracking-[.28em] text-violet-200/80">{timerLabel}</p>
                <p className="mt-3 font-mono text-7xl font-black leading-none tracking-tight tabular-nums sm:text-8xl" aria-live="off">{formatTime(secondsLeft)}</p>
                <div className="mt-7 flex justify-center gap-3 sm:justify-start">
                  <button type="button" onClick={() => setRunning((value) => !value)} className="inline-flex min-w-32 items-center justify-center gap-2 rounded-full bg-violet-500 px-6 py-3 text-sm font-black shadow-lg shadow-violet-950/40 transition hover:bg-violet-400">
                    <Icon name={running ? 'pause' : 'play'} className="h-4 w-4" />{running ? 'Pause' : 'Start'}
                  </button>
                  <button type="button" onClick={resetTimer} aria-label="Reset timer" className="rounded-full border border-white/15 p-3 text-slate-200 transition hover:bg-white/10"><Icon name="reset" /></button>
                  <button type="button" onClick={advanceMode} aria-label="Skip to next timer mode" className="rounded-full border border-white/15 p-3 text-slate-200 transition hover:bg-white/10"><Icon name="skip" /></button>
                </div>
              </div>
              <div className="rounded-2xl border border-white/10 bg-black/20 p-4">
                <p className="mb-3 text-[10px] font-black uppercase tracking-[.2em] text-slate-400">Customize minutes</p>
                <div className="grid grid-cols-3 gap-2">
                  {Object.entries({ focus: 'Work', short: 'Short', long: 'Long' }).map(([key, label]) => (
                    <label key={key} className="text-center text-[10px] font-bold text-slate-400">{label}
                      <input type="number" min="1" max="120" value={durations[key]} onChange={(event) => updateDuration(key, event.target.value)} aria-label={`${label} duration in minutes`} className="mt-2 w-full rounded-xl border border-white/10 bg-slate-900/80 px-2 py-2 text-center text-sm font-black text-white outline-none focus:border-violet-400" />
                    </label>
                  ))}
                </div>
                <p className="mt-3 text-center text-[10px] text-slate-500">1 to 120 minutes per mode</p>
              </div>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label="Timer progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(((timerDuration - secondsLeft) / timerDuration) * 100)}>
              <div className="h-full rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-400 transition-[width] duration-500" style={{ width: `${Math.max(0, Math.min(100, ((timerDuration - secondsLeft) / timerDuration) * 100))}%` }} />
            </div>
          </article>

          <section className="rounded-[2rem] border border-white/10 bg-slate-950/50 p-5 shadow-xl backdrop-blur-xl sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div><p className="text-[10px] font-black uppercase tracking-[.24em] text-violet-300">Session notes</p><h2 className="mt-1 text-xl font-black">Tiny goals, big arc</h2></div>
              <Icon name="check" className="h-6 w-6 text-emerald-300" />
            </div>
            <form onSubmit={addTask} className="mt-5 flex gap-2">
              <input value={newTask} onChange={(event) => setNewTask(event.target.value)} maxLength={120} placeholder="What will you work on?" aria-label="Add a study task" className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/25 px-3 py-3 text-sm text-white outline-none placeholder:text-slate-500 focus:border-violet-400" />
              <button type="submit" className="rounded-xl bg-violet-500 px-4 text-sm font-black hover:bg-violet-400">Add</button>
            </form>
            <ul className="mt-4 max-h-[250px] space-y-2 overflow-y-auto pr-1">
              {tasks.map((task) => (
                <li key={task.id} className="flex items-center gap-3 rounded-xl border border-white/5 bg-white/[.035] px-3 py-2.5">
                  <button type="button" onClick={() => toggleTask(task.id)} aria-label={task.done ? `Mark ${task.title} incomplete` : `Complete ${task.title}`} aria-pressed={task.done} className={`grid h-5 w-5 shrink-0 place-items-center rounded-md border ${task.done ? 'border-emerald-400 bg-emerald-400 text-slate-950' : 'border-white/25 text-transparent hover:border-violet-300'}`}><Icon name="check" className="h-3.5 w-3.5" /></button>
                  <span className={`min-w-0 flex-1 break-words text-sm ${task.done ? 'text-slate-500 line-through' : 'text-slate-200'}`}>{task.title}</span>
                  <button type="button" onClick={() => deleteTask(task.id)} aria-label={`Delete ${task.title}`} className="rounded-lg p-1.5 text-slate-500 transition hover:bg-rose-400/10 hover:text-rose-300"><Icon name="trash" className="h-4 w-4" /></button>
                </li>
              ))}
              {tasks.length === 0 && <li className="rounded-xl border border-dashed border-white/10 px-4 py-8 text-center text-sm text-slate-500">Add a goal for this session. Your list stays on this device.</li>}
            </ul>
          </section>
        </section>

        <StudyCards />

        <section className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(320px,.7fr)]">
          <article className="overflow-hidden rounded-[2rem] border border-white/10 bg-slate-950/50 shadow-xl backdrop-blur-xl">
            <div className="flex flex-wrap items-center justify-between gap-3 p-5 sm:px-6">
              <div><p className="text-[10px] font-black uppercase tracking-[.24em] text-violet-300">Jikan · Top anime</p><h2 className="mt-1 text-xl font-black">Choose your scene</h2></div>
              <div className="flex items-center gap-2">
                {currentAnime && <span className="max-w-36 truncate text-xs text-slate-400">{currentAnime.title}</span>}
                <button type="button" disabled={!anime.length} onClick={cycleBackground} className="rounded-full border border-white/10 px-3 py-2 text-xs font-bold text-slate-200 transition hover:bg-white/10 disabled:opacity-50">Next backdrop ↗</button>
              </div>
            </div>
            <div className="flex gap-3 overflow-x-auto px-5 pb-5 sm:px-6">
              {anime.length ? anime.map((item, index) => (
                <button key={item.id} type="button" onClick={() => setBackgroundIndex(index)} aria-label={`Use ${item.title} as the background`} aria-pressed={backgroundIndex === index} className={`relative h-28 w-20 shrink-0 overflow-hidden rounded-xl border transition sm:h-32 sm:w-24 ${backgroundIndex === index ? 'border-violet-300 ring-2 ring-violet-400/50' : 'border-white/10 opacity-70 hover:opacity-100'}`}>
                  <img src={item.image} alt="" loading="lazy" className="h-full w-full object-cover" />
                  <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/90 to-transparent px-1.5 pb-1.5 pt-5 text-left text-[9px] font-bold">{item.title}</span>
                </button>
              )) : animeError ? <p role="status" className="py-8 text-sm text-slate-400">{animeError} The lounge will use its calm fallback background.</p> : [1, 2, 3, 4, 5, 6].map((item) => <div key={item} className="h-28 w-20 shrink-0 animate-pulse rounded-xl bg-white/10 sm:h-32 sm:w-24" />)}
            </div>
          </article>

          <article className="rounded-[2rem] border border-white/10 bg-slate-950/50 p-5 shadow-xl backdrop-blur-xl sm:p-6">
            <div className="flex items-center gap-2 text-violet-300"><Icon name="spotify" /><p className="text-[10px] font-black uppercase tracking-[.24em]">Spotify soundboard</p></div>
            <h2 className="mt-1 text-xl font-black">Your soundtrack, your Spotify</h2>
            <div className="mt-4 grid grid-cols-2 gap-2">
              {SOUND_SEARCHES.map((preset) => <button key={preset.label} type="button" onClick={() => searchSpotify(preset.query)} className="rounded-xl border border-white/10 bg-white/[.04] px-3 py-2.5 text-left text-xs font-bold text-slate-200 transition hover:border-emerald-300/30 hover:bg-emerald-400/10">{preset.label}<span className="ml-1 text-emerald-300">↗</span></button>)}
            </div>
            <form onSubmit={(event) => { event.preventDefault(); searchSpotify() }} className="mt-3 flex gap-2">
              <input value={spotifyQuery} onChange={(event) => setSpotifyQuery(event.target.value)} placeholder="Search any song or artist" aria-label="Search all Spotify music" className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/25 px-3 py-2.5 text-xs text-white outline-none placeholder:text-slate-500 focus:border-emerald-300/70" />
              <button type="submit" className="rounded-xl border border-emerald-300/20 px-3 text-xs font-bold text-emerald-200 hover:bg-emerald-400/10">Search Spotify</button>
            </form>
            <p className="mt-2 text-[10px] text-slate-500">Open a result in Spotify, choose Share → Copy link, then paste it below.</p>
            <form onSubmit={loadSpotify} className="mt-4 space-y-2">
              <label htmlFor="spotify-link" className="text-xs font-semibold text-slate-300">Embed any Spotify song, album, artist, or playlist</label>
              <div className="flex gap-2">
                <input id="spotify-link" value={spotifyInput} onChange={(event) => setSpotifyInput(event.target.value)} placeholder="Paste Spotify link or URI" className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/25 px-3 py-2.5 text-xs text-white outline-none placeholder:text-slate-500 focus:border-emerald-300/70" />
                <button type="submit" className="rounded-xl bg-emerald-500 px-3 text-xs font-black text-slate-950 hover:bg-emerald-400">Load</button>
              </div>
              {spotifyError && <p role="alert" className="text-xs text-rose-300">{spotifyError}</p>}
            </form>
            {spotifyContent ? <iframe key={spotifyEmbedUrl} title="Spotify music player" src={spotifyEmbedUrl} width="100%" height={spotifyFrameHeight} allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy" className="mt-4 rounded-xl border-0" /> : (
              <div className="mt-4 rounded-xl border border-dashed border-white/10 px-4 py-5 text-center text-xs leading-relaxed text-slate-400">Choose a vibe to find music on Spotify, then paste any Spotify link above to play it here. The Spotify player has its own playback and volume controls.</div>
            )}
            <p className="mt-3 text-[10px] leading-relaxed text-slate-500">Spotify provides playback in its embedded player. Full playback availability depends on Spotify, your account, and your region.</p>
          </article>
        </section>

        <section className="flex flex-col gap-3 rounded-2xl border border-violet-300/15 bg-violet-950/20 px-5 py-4 backdrop-blur-md sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3"><Icon name="sparkle" className="mt-0.5 h-5 w-5 shrink-0 text-violet-300" /><div><p className="text-[10px] font-black uppercase tracking-[.22em] text-violet-200">A little encouragement</p><p className="mt-1 text-sm text-slate-200">“{MOTIVATION[quoteIndex]}”</p>{currentAnime && <p className="mt-1 text-[10px] text-slate-500">Scene: {currentAnime.title}{currentAnime.score ? ` · MAL ${currentAnime.score}` : ''}</p>}</div></div>
          <button type="button" onClick={() => setQuoteIndex((index) => (index + 1) % MOTIVATION.length)} className="self-start rounded-full border border-white/10 px-3 py-2 text-xs font-bold text-slate-300 hover:bg-white/5 sm:self-auto">Another thought ↻</button>
        </section>
        <p className="text-center text-[10px] text-slate-600">Anime artwork and scores from Jikan API v4. Encouragement lines are original lounge prompts, not anime quotations.</p>
      </main>
    </div>
  )
}
