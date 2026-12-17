import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  fetchGamePlayCounts,
  formatGameScore,
  getGameLeaderboard,
  getGameQualification,
  getLocalGamePlayCounts,
  recordGamePlay,
  recordGameScore,
} from '../../lib/gameLeaderboards'
import { useOnlineStatus } from '../../lib/useOnlineStatus'
import './Games.css'

const CARD_SYMBOLS = ['💜', '💌', '🌟', '🔥', '🎁', '♟️']
const THINK_CATEGORIES = ['fruit', 'animals', 'colors', 'things at the beach', 'date ideas']
const FILTERS = ['All', 'Strategy', 'Reflex', 'Social', 'Word', 'Puzzle']

const GAMES = [
  {
    key: 'chess',
    title: 'Chess Club',
    icon: '♟️',
    category: 'Strategy',
    description: 'Global matchmaking, private duels, and three AI levels.',
    to: '/games/chess',
    accent: 'var(--color-heart-purple)',
    badge: 'Classic',
  },
  {
    key: 'block_blast',
    title: 'Block Blast',
    icon: '🧱',
    category: 'Puzzle',
    description: 'Drag blocks onto the grid and blast full rows and columns.',
    to: '/games/block-blast',
    accent: '#a78bfa',
  },
  {
    key: 'heart_match',
    title: 'Heart Match',
    icon: '💜',
    category: 'Reflex',
    description: 'Flip fast, remember the pairs, and beat your best time.',
    to: '/games/heart-match',
    accent: 'var(--color-heart-red)',
  },
  {
    key: 'think_same',
    title: 'Think Same',
    icon: '🧠',
    category: 'Social',
    description: 'Two players, one category, and the same thought — hopefully.',
    to: '/games/think-same',
    accent: '#38bdf8',
  },
  {
    key: 'tic_tac_toe',
    title: 'Heart Tic-Tac-Toe',
    icon: '⭕',
    category: 'Strategy',
    description: 'A best-of-three against an AI that adapts to your level.',
    to: '/games/tic-tac-toe',
    accent: 'var(--color-heart-green)',
  },
  {
    key: 'reflex',
    title: 'Heart Reflex',
    icon: '⚡',
    category: 'Reflex',
    description: 'Five rounds. Tap the instant the heart turns green.',
    to: '/games/reflex',
    accent: 'var(--color-heart-yellow)',
  },
  {
    key: 'emoji_riddle',
    title: 'Emoji Riddle',
    icon: '🧩',
    category: 'Word',
    description: 'Ten emoji clues. Guess the movie, date, or phrase.',
    to: '/games/emoji-riddle',
    accent: '#f472b6',
  },
]

const GAME_KEYS = GAMES.map((game) => game.key)

function createDeck() {
  return [...CARD_SYMBOLS, ...CARD_SYMBOLS]
    .sort(() => Math.random() - 0.5)
    .map((symbol, index) => ({ id: index, symbol }))
}

export default function Games() {
  const [leaderboardVersion, setLeaderboardVersion] = useState(0)
  const [activeFilter, setActiveFilter] = useState('All')
  const [playCounts, setPlayCounts] = useState(() => getLocalGamePlayCounts(GAME_KEYS))
  const [statsSource, setStatsSource] = useState('local')
  const [statsLoading, setStatsLoading] = useState(true)
  const isOnline = useOnlineStatus()

  useEffect(() => {
    let active = true

    if (!isOnline) {
      setPlayCounts(getLocalGamePlayCounts(GAME_KEYS))
      setStatsSource('local')
      setStatsLoading(false)
      return () => {
        active = false
      }
    }

    setStatsLoading(true)

    fetchGamePlayCounts()
      .then((counts) => {
        if (!active) return
        setPlayCounts(
          Object.fromEntries(
            GAME_KEYS.map((gameKey) => [gameKey, Number(counts[gameKey]) || 0]),
          ),
        )
        setStatsSource('database')
      })
      .catch(() => {
        if (!active) return
        setPlayCounts(getLocalGamePlayCounts(GAME_KEYS))
        setStatsSource('local')
      })
      .finally(() => {
        if (active) setStatsLoading(false)
      })

    return () => {
      active = false
    }
  }, [leaderboardVersion, isOnline])

  const stats = useMemo(() => {
    const next = {}
    for (const game of GAMES) {
      next[game.key] = {
        plays: playCounts[game.key] ?? 0,
        entries: getGameLeaderboard(game.key),
      }
    }
    return next
  }, [leaderboardVersion, playCounts])

  const totalPlays = Object.values(stats).reduce((total, game) => total + game.plays, 0)
  const playedGames = Object.values(stats).filter((game) => game.plays > 0).length
  const chessGame = GAMES.find((game) => game.key === 'chess')
  const mostPlayedGame = useMemo(
    () => GAMES.reduce((leader, game) => {
      const leaderPlays = stats[leader.key]?.plays || 0
      const gamePlays = stats[game.key]?.plays || 0
      return gamePlays > leaderPlays ? game : leader
    }, GAMES[0]),
    [stats],
  )
  const filteredGames = activeFilter === 'All'
    ? GAMES
    : GAMES.filter((game) => game.category === activeFilter)
  const countsLabel = statsSource === 'database'
    ? 'Live play counts'
    : statsLoading
      ? 'Syncing play counts'
      : 'Local counts'

  const refreshLeaderboards = () => setLeaderboardVersion((version) => version + 1)

  return (
    <div className="mx-auto max-w-5xl animate-fade-in space-y-4 px-4 py-5 sm:space-y-5 sm:px-6 sm:py-8">
      {!isOnline && (
        <section
          role="status"
          aria-live="polite"
          className="flex items-start gap-3 rounded-2xl border border-heart-yellow/30 bg-heart-yellow/10 p-4 animate-fadeIn"
        >
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-heart-yellow/25 bg-heart-yellow/15 text-heart-yellow">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M2 2l20 20M8.5 8.5A6.5 6.5 0 0 1 18 12M5 12a9.7 9.7 0 0 1 2.5-1.7M2 8.8A15.9 15.9 0 0 1 7 6.2M12 20h.01M8.8 16.2a5 5 0 0 1 3.2-1.1M15.5 16.5a5 5 0 0 0-1.3-.9" />
            </svg>
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-black text-ink">You&apos;re offline — so we opened the Games Hall</p>
            <p className="mt-1 text-[11px] leading-relaxed text-muted">
              Profiles, chats, and hearts need an internet connection, so Crush Counter moved you
              here where the arcade still works. Your scores stay on this device, and this page
              will update automatically when you&apos;re back online.
            </p>
          </div>
        </section>
      )}

      <section className="games-hero animate-riseIn">
        <div className="games-hero-content grid gap-4 p-4 sm:gap-5 sm:p-6 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-heart-purple/25 bg-heart-purple/10 px-2.5 py-1 text-[9px] font-black uppercase tracking-[0.2em] text-heart-purple">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-heart-purple" />
                Crush Arcade
              </span>
              <span className={`inline-flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.18em] ${isOnline ? 'text-muted' : 'text-heart-yellow'}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${isOnline && statsSource === 'database' ? 'bg-heart-green' : 'bg-heart-yellow'}`} />
                {isOnline ? (
                  <>
                    {GAMES.length} games
                    <span className="sm:hidden">· {statsSource === 'database' ? 'live' : statsLoading ? 'syncing' : 'local'}</span>
                    <span className="hidden sm:inline">· {countsLabel}</span>
                  </>
                ) : (
                  'offline · games only'
                )}
              </span>
            </div>

            <h1 className="mt-3 font-display text-3xl font-black leading-tight text-ink sm:text-4xl">
              Games <span className="text-heart-purple">Hall</span>
            </h1>
            <p className="mt-2 max-w-lg text-xs leading-relaxed text-muted sm:text-sm">
              {isOnline
                ? 'Pick a game. Play a round. Leave your mark.'
                : 'Offline mode is on. Only games are available; scores stay on this device.'}
            </p>

            <div className="mt-4 flex flex-wrap gap-2">
              <a href="#arcade" className="btn-primary !px-4 !py-2 text-xs">
                Browse games
              </a>
              <Link to={mostPlayedGame.to} className="btn-ghost !px-4 !py-2 text-xs">
                Play {mostPlayedGame.title} →
              </Link>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <HeroStat value={GAMES.length} label="Games" />
              <HeroStat value={totalPlays.toLocaleString()} label="Plays" />
              <HeroStat value={playedGames} label="Played" />
            </div>
          </div>

          <div className="space-y-2">
            <FeaturedGameCard
              game={mostPlayedGame}
              stats={stats[mostPlayedGame.key]}
              label={mostPlayedGame.key === 'chess' ? '👑 Most played · ♟️ Chess classic' : '👑 Most played'}
            />
            {mostPlayedGame.key !== 'chess' && (
              <FeaturedGameCard
                game={chessGame}
                stats={stats[chessGame.key]}
                label="♟️ Chess classic"
              />
            )}
          </div>
        </div>
      </section>

      <section id="arcade" className="scroll-mt-20 space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-display text-xl font-black text-ink sm:text-2xl">Choose a game</h2>
            <p className="mt-0.5 text-[11px] text-muted">Tap a card to play. High scores stay on this device.</p>
          </div>
          <div className="grid grid-cols-3 gap-1.5 sm:flex sm:flex-wrap" role="group" aria-label="Filter games">
            {FILTERS.map((filter) => (
              <button
                key={filter}
                type="button"
                onClick={() => setActiveFilter(filter)}
                aria-pressed={activeFilter === filter}
                className={`shrink-0 rounded-full border px-2.5 py-1.5 text-[9px] font-black uppercase tracking-widest transition-colors ${
                  activeFilter === filter
                    ? 'border-heart-purple/50 bg-heart-purple/15 text-heart-purple'
                    : 'border-midnight-border bg-midnight-surface text-muted hover:border-heart-purple/30 hover:text-ink'
                }`}
              >
                {filter}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
          {filteredGames.map((game) => (
            <GameCard
              key={game.key}
              game={game}
              stats={stats[game.key]}
              mostPlayedKey={mostPlayedGame.key}
            />
          ))}
        </div>

        {filteredGames.length === 0 && (
          <div className="card p-6 text-center text-sm text-muted">
            No games in this lane yet. Try another filter.
          </div>
        )}
      </section>

      <Link
        to="/teammates"
        className="games-lobby-strip group flex items-center gap-3 rounded-2xl border border-heart-green/20 bg-heart-green/5 px-4 py-3 transition-colors hover:border-heart-green/40 hover:bg-heart-green/10"
      >
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-heart-green/25 bg-heart-green/10 text-lg">
          🎮
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-[9px] font-black uppercase tracking-[0.18em] text-heart-green">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-heart-green" />
            Lobby open
          </p>
          <p className="truncate text-sm font-bold text-ink">Find a teammate for your next run</p>
        </div>
        <span className="games-card-play shrink-0 text-xs font-black transition-transform group-hover:translate-x-0.5">→</span>
      </Link>

      <details className="games-leaderboard-panel overflow-hidden rounded-2xl border border-midnight-border bg-midnight-surface">
        <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-heart-yellow/25 bg-heart-yellow/10 text-lg">🏆</span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-black text-ink">Local legends</p>
            <p className="text-[10px] text-muted">High scores saved on this device</p>
          </div>
          <span className="ml-auto text-[9px] font-black uppercase tracking-widest text-muted">High scores</span>
          <span className="games-details-chevron text-sm text-muted" aria-hidden="true">⌄</span>
        </summary>
        <div className="border-t border-midnight-border p-3 sm:p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <p className="text-[9px] font-black uppercase tracking-widest text-muted">Top 2 per game</p>
            <button
              type="button"
              onClick={refreshLeaderboards}
              className="rounded-full border border-midnight-border px-2.5 py-1 text-[9px] font-black uppercase tracking-widest text-muted transition-colors hover:border-heart-purple/30 hover:text-ink"
            >
              ↻ Refresh
            </button>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {GAMES.map((game) => (
              <Leaderboard
                key={game.key}
                gameKey={game.key}
                title={`${game.icon} ${game.title}`}
                accent={game.accent}
                to={game.to}
                limit={2}
                refreshToken={leaderboardVersion}
              />
            ))}
          </div>
        </div>
      </details>
    </div>
  )
}

function HeroStat({ value, label }) {
  return (
    <span className="games-hero-stat">
      <strong>{value}</strong>
      <span>{label}</span>
    </span>
  )
}

function FeaturedGameCard({ game, stats, label }) {
  const best = stats?.entries?.[0]
  const plays = stats?.plays ?? 0

  return (
    <Link
      to={game.to}
      style={{ '--game-accent': game.accent }}
      className="games-featured-card group"
      aria-label={`Play ${game.title}`}
    >
      <span className="games-featured-icon" aria-hidden="true">{game.icon}</span>
      <div className="min-w-0 flex-1">
        <p className="games-featured-label">{label}</p>
        <p className="truncate text-sm font-black leading-tight text-ink">{game.title}</p>
        <p className="mt-0.5 truncate text-[9px] font-bold text-muted">
          {plays.toLocaleString()} {plays === 1 ? 'play' : 'plays'}
          <span className="mx-1.5 text-midnight-border">·</span>
          {best ? `Best ${formatGameScore(game.key, best.score)}` : 'No score yet'}
        </p>
      </div>
      <span className="games-card-play shrink-0 text-sm font-black transition-transform group-hover:translate-x-0.5" aria-hidden="true">→</span>
    </Link>
  )
}

function GameCard({ game, stats, mostPlayedKey }) {
  const best = stats?.entries?.[0]
  const plays = stats?.plays ?? 0
  const isMostPlayed = game.key === mostPlayedKey
  const isClassic = game.key === 'chess'

  return (
    <Link
      to={game.to}
      style={{ '--game-accent': game.accent }}
      className={`games-hub-card group ${isMostPlayed || isClassic ? 'is-featured' : ''}`}
      aria-label={`Play ${game.title}`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="games-hub-icon" aria-hidden="true">{game.icon}</span>
        <span className="games-card-play text-sm font-black transition-transform group-hover:translate-x-0.5" aria-hidden="true">→</span>
      </div>

      <div className="mt-2.5 flex min-w-0 items-center gap-1.5">
        <h3 className="truncate text-sm font-black leading-tight text-ink">{game.title}</h3>
        {isMostPlayed && <span className="shrink-0 text-[10px]" title="Most played" aria-label="Most played">👑</span>}
        {isClassic && !isMostPlayed && <span className="shrink-0 text-[10px]" title="Chess classic" aria-label="Chess classic">♟️</span>}
      </div>

      <div className="mt-1 flex min-w-0 items-center gap-1.5 text-[8px] font-black uppercase tracking-widest text-muted">
        <span className="truncate">{game.category}</span>
        <span className="text-midnight-border">·</span>
        <span className="shrink-0">{plays.toLocaleString()} plays</span>
      </div>

      <p className="mt-2 hidden truncate border-t border-midnight-border pt-2 text-[10px] font-bold text-muted sm:block">
        {best ? `Best ${formatGameScore(game.key, best.score)}` : 'No score yet'}
      </p>
    </Link>
  )
}

export function Leaderboard({ gameKey, title, refreshToken, accent = 'var(--color-heart-purple)', to, limit = 5 }) {
  const entries = getGameLeaderboard(gameKey)

  return (
    <div
      style={{ '--game-accent': accent }}
      className="relative overflow-hidden rounded-2xl border border-midnight-border bg-midnight-surface p-5 shadow-xl"
    >
      <span className="games-board-accent absolute inset-x-0 top-0 h-1 opacity-70" />
      <div className="mb-4 flex items-center justify-between gap-2">
        <h3 className="truncate text-xs font-black uppercase tracking-widest text-ink">{title}</h3>
        <span className="shrink-0 text-[9px] font-bold uppercase tracking-widest text-muted">
          Top {limit}
        </span>
      </div>

      {entries.length === 0 ? (
        <div className="py-6 text-center">
          <p className="text-xs text-muted">No records yet.</p>
          {to && (
            <Link
              to={to}
              className="mt-2 inline-block text-[10px] font-black uppercase tracking-widest text-heart-purple hover:underline"
            >
              Set the first score →
            </Link>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          {entries.slice(0, limit).map((entry, index) => (
            <div
              key={entry.id}
              className="flex items-center justify-between gap-3 rounded-xl border border-transparent px-2 py-1.5 transition-colors hover:border-heart-purple/15 hover:bg-heart-purple/5"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[10px] font-black ${rankClass(index)}`}>
                  {index + 1}
                </span>
                <span className="truncate text-xs font-bold text-ink">{entry.playerName}</span>
              </div>
              <div className="shrink-0 text-right">
                <span className="block text-xs font-black text-ink">{formatGameScore(gameKey, entry.score)}</span>
                <span className="block text-[8px] font-bold uppercase tracking-tighter text-muted">
                  {getGameQualification(gameKey, entry.score)}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      <span className="hidden">{refreshToken}</span>
    </div>
  )
}

function rankClass(index) {
  if (index === 0) return 'border border-amber-400/30 bg-amber-400/20 text-amber-400'
  if (index === 1) return 'border border-slate-400/25 bg-slate-400/15 text-ink'
  if (index === 2) return 'border border-orange-500/20 bg-orange-500/15 text-orange-500'
  return 'border border-midnight-border bg-midnight/60 text-muted'
}

export function MemoryGame({ onScore = () => {} }) {
  const [deck, setDeck] = useState(createDeck)
  const [flipped, setFlipped] = useState([])
  const [matched, setMatched] = useState([])
  const [moves, setMoves] = useState(0)
  const [locked, setLocked] = useState(false)
  const [playerName, setPlayerName] = useState('Player')
  const [startedAt, setStartedAt] = useState(null)
  const [elapsed, setElapsed] = useState(0)
  const [saved, setSaved] = useState(false)
  const [hasPlayed, setHasPlayed] = useState(false)

  const complete = matched.length === deck.length

  useEffect(() => {
    if (complete || !startedAt) return undefined
    const timer = window.setInterval(() => setElapsed(Date.now() - startedAt), 250)
    return () => window.clearInterval(timer)
  }, [complete, startedAt])

  const resetGame = () => {
    setDeck(createDeck())
    setFlipped([])
    setMatched([])
    setMoves(0)
    setLocked(false)
    setElapsed(0)
    setStartedAt(null)
    setSaved(false)
    setHasPlayed(false)
  }

  const handleCardClick = (card) => {
    if (locked || flipped.includes(card.id) || matched.includes(card.id)) return
    if (!hasPlayed) {
      recordGamePlay('heart_match')
      setHasPlayed(true)
      setStartedAt(Date.now())
    }
    const nextFlipped = [...flipped, card.id]
    setFlipped(nextFlipped)
    if (nextFlipped.length !== 2) return
    setMoves((value) => value + 1)
    const firstCard = deck.find((item) => item.id === nextFlipped[0])
    const secondCard = deck.find((item) => item.id === nextFlipped[1])
    if (firstCard.symbol === secondCard.symbol) {
      setMatched((value) => [...value, ...nextFlipped])
      setFlipped([])
      return
    }
    setLocked(true)
    window.setTimeout(() => {
      setFlipped([])
      setLocked(false)
    }, 700)
  }

  const finish = () => {
    if (saved || !complete) return
    const finishTime = Math.max(1, Math.ceil(elapsed / 1000))
    recordGameScore('heart_match', playerName || 'Player', finishTime)
    setSaved(true)
    onScore()
  }

  return (
    <section className="card border border-midnight-border p-5 sm:p-7 space-y-5">
      <GameHeader
        eyebrow="Solo speed run"
        title="Heart Match"
        description="Find every pair as quickly as possible. Your fastest time climbs the leaderboard."
        onReset={resetGame}
      />

      <div className="grid grid-cols-2 gap-2">
        <input
          value={playerName}
          onChange={(event) => setPlayerName(event.target.value)}
          aria-label="Player name"
          className="input-field bg-midnight text-xs"
          placeholder="Your name"
        />
        <div className="input-field bg-midnight text-xs text-muted">
          Time: {Math.ceil(elapsed / 1000)}s · Moves: {moves}
        </div>
      </div>

      <div className="mx-auto grid max-w-xl grid-cols-4 gap-2 sm:grid-cols-6 sm:gap-3">
        {deck.map((card) => {
          const visible = flipped.includes(card.id) || matched.includes(card.id)
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => handleCardClick(card)}
              aria-label={visible ? `Card ${card.symbol}` : 'Hidden card'}
              className={`flex aspect-square items-center justify-center rounded-xl border text-2xl transition-all sm:text-3xl ${
                visible
                  ? 'border-heart-purple/50 bg-heart-purple/20'
                  : 'border-midnight-border bg-midnight/60 hover:border-heart-purple/40'
              }`}
            >
              {visible ? card.symbol : '♡'}
            </button>
          )
        })}
      </div>

      {complete && (
        <ResultBar
          text={`Finished in ${Math.max(1, Math.ceil(elapsed / 1000))} seconds · ${matched.length / 2}/6 pairs`}
          saved={saved}
          onSave={finish}
        />
      )}
    </section>
  )
}

export function ThinkSameGame({ onScore = () => {} }) {
  const [first, setFirst] = useState('Player 1')
  const [second, setSecond] = useState('Player 2')
  const [category, setCategory] = useState(THINK_CATEGORIES[0])
  const [phase, setPhase] = useState('setup')
  const [round, setRound] = useState(1)
  const [firstAnswer, setFirstAnswer] = useState('')
  const [secondAnswer, setSecondAnswer] = useState('')
  const [scores, setScores] = useState([0, 0])
  const [saved, setSaved] = useState(false)

  const start = () => {
    setPhase('first')
    setRound(1)
    setScores([0, 0])
    setSaved(false)
    setFirstAnswer('')
    setSecondAnswer('')
  }

  const submitFirst = (event) => {
    event.preventDefault()
    if (firstAnswer.trim()) setPhase('second')
  }

  const submitSecond = (event) => {
    event.preventDefault()
    if (!secondAnswer.trim()) return
    const matched = firstAnswer.trim().toLowerCase() === secondAnswer.trim().toLowerCase()
    setScores((value) => (matched ? [value[0] + 1, value[1] + 1] : value))
    setPhase('result')
  }

  const nextRound = () => {
    setFirstAnswer('')
    setSecondAnswer('')
    setRound((value) => value + 1)
    setPhase('first')
  }

  const finish = () => {
    if (saved) return
    const winner = scores[0] === scores[1] ? 'Draw' : scores[0] > scores[1] ? first : second
    recordGameScore('think_same', winner, scores[0])
    setSaved(true)
    onScore()
  }

  return (
    <section className="card border border-heart-red/20 bg-heart-red/5 p-5 sm:p-7 space-y-5">
      <GameHeader
        eyebrow="Online 1v1 word game"
        title="Let's Think the Same Thing"
        description="Find another online player and choose the same word without seeing their answer."
        onReset={() => setPhase('setup')}
      />

      {phase === 'setup' && (
        <div className="space-y-4">
          <PlayerNames first={first} second={second} setFirst={setFirst} setSecond={setSecond} />
          <div>
            <label className="text-xs text-muted">Category</label>
            <select
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              className="input-field mt-1 w-full bg-midnight"
            >
              {THINK_CATEGORIES.map((item) => <option key={item}>{item}</option>)}
            </select>
          </div>
          <button type="button" onClick={start} className="btn-primary w-full">Start round 1</button>
        </div>
      )}

      {phase !== 'setup' && (
        <div className="space-y-4">
          <div className="flex justify-between text-xs text-muted">
            <span>Round {round}/5 · {category}</span>
            <span>{first}: {scores[0]} · {second}: {scores[1]}</span>
          </div>

          {phase === 'first' && (
            <AnswerForm player={first} answer={firstAnswer} setAnswer={setFirstAnswer} onSubmit={submitFirst} />
          )}
          {phase === 'second' && (
            <AnswerForm player={second} answer={secondAnswer} setAnswer={setSecondAnswer} onSubmit={submitSecond} />
          )}

          {phase === 'result' && (
            <div className="space-y-3 text-center">
              <p className="text-3xl">
                {firstAnswer.trim().toLowerCase() === secondAnswer.trim().toLowerCase() ? '✨ Same thought!' : 'Almost!'}
              </p>
              <p className="text-sm text-muted">
                {first} chose <strong className="text-ink">{firstAnswer}</strong>; {second} chose{' '}
                <strong className="text-ink">{secondAnswer}</strong>.
              </p>
              {round < 5 ? (
                <button type="button" onClick={nextRound} className="btn-primary">Next round</button>
              ) : (
                <ResultBar
                  text={`${scores[0] === scores[1] ? 'Draw game' : `${scores[0] > scores[1] ? first : second} wins`} · ${scores[0]} matching thoughts`}
                  saved={saved}
                  onSave={finish}
                />
              )}
            </div>
          )}
        </div>
      )}
    </section>
  )
}

function GameHeader({ eyebrow, title, description, onReset }) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <p className="text-xs font-black uppercase tracking-widest text-heart-purple">{eyebrow}</p>
        <h2 className="mt-1 font-display text-2xl font-black text-ink">{title}</h2>
        <p className="mt-1 text-xs text-muted">{description}</p>
      </div>
      <button type="button" onClick={onReset} className="btn-ghost shrink-0 !px-4 !py-2 text-xs">
        New game
      </button>
    </div>
  )
}

function PlayerNames({ first, second, setFirst, setSecond }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <input
        value={first}
        onChange={(event) => setFirst(event.target.value)}
        aria-label="First player name"
        className="input-field bg-midnight text-xs"
        placeholder="Player 1"
      />
      <input
        value={second}
        onChange={(event) => setSecond(event.target.value)}
        aria-label="Second player name"
        className="input-field bg-midnight text-xs"
        placeholder="Player 2"
      />
    </div>
  )
}

function AnswerForm({ player, answer, setAnswer, onSubmit }) {
  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <p className="text-center text-sm font-bold text-ink">{player}, enter your word</p>
      <input
        autoFocus
        value={answer}
        onChange={(event) => setAnswer(event.target.value)}
        className="input-field w-full bg-midnight text-center"
        placeholder="Type one word"
      />
      <button className="btn-primary w-full">Lock answer</button>
    </form>
  )
}

function ResultBar({ text, saved, onSave }) {
  return (
    <div className="flex flex-col items-center justify-between gap-3 rounded-xl border border-heart-green/20 bg-heart-green/10 p-4 sm:flex-row">
      <span className="text-sm font-bold text-heart-green">{text}</span>
      <button type="button" onClick={onSave} disabled={saved} className="btn-primary !px-4 !py-2 text-xs">
        {saved ? 'Saved' : 'Save score'}
      </button>
    </div>
  )
}
