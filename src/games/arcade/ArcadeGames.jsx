import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { recordGamePlay, recordGameScore } from '../../lib/gameLeaderboards'
import '../block-blast/BlockBlast.css'

/* ------------------------------------------------------------------ */
/* Shared helpers + UI                                                 */
/* ------------------------------------------------------------------ */

const EMPTY_BOARD = () => Array(9).fill(null)

const TIC_TAC_TOE_LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
]

const DIFFICULTIES = [
  { id: 'casual', label: 'Casual', emoji: '😌', blurb: 'Makes the occasional mistake.' },
  { id: 'club', label: 'Club', emoji: '😎', blurb: 'Takes wins and blocks yours.' },
  { id: 'master', label: 'Master', emoji: '😈', blurb: 'Plays a perfect game.' },
]

const RIDDLES = [
  { emojis: '🦁👑', answer: 'The Lion King', options: ['The Lion King', 'Madagascar', 'The Jungle Book', 'Tarzan'] },
  { emojis: '🕷️🕸️🦸', answer: 'Spider-Man', options: ['Spider-Man', 'Batman', 'Ant-Man', 'Venom'] },
  { emojis: '🚢🧊💔', answer: 'Titanic', options: ['Titanic', 'Frozen', 'The Meg', 'Life of Pi'] },
  { emojis: '🧊👸❄️', answer: 'Frozen', options: ['Frozen', 'Cinderella', 'Moana', 'Tangled'] },
  { emojis: '🐟🔍🌊', answer: 'Finding Nemo', options: ['Finding Nemo', 'Shark Tale', 'The Little Mermaid', 'Jaws'] },
  { emojis: '☕❤️', answer: 'Coffee date', options: ['Coffee date', 'Movie night', 'Beach day', 'Road trip'] },
  { emojis: '🎬🍿', answer: 'Movie night', options: ['Movie night', 'Game night', 'Dinner date', 'Sleepover'] },
  { emojis: '🏖️☀️🌊', answer: 'Beach day', options: ['Beach day', 'Ski trip', 'Camping', 'Pool party'] },
  { emojis: '💌❤️', answer: 'Love letter', options: ['Love letter', 'Birthday card', 'Text message', 'Diary'] },
  { emojis: '🎵💃🎉', answer: 'Dance party', options: ['Dance party', 'Karaoke', 'Concert', 'Workout'] },
  { emojis: '🐼🥋', answer: 'Kung Fu Panda', options: ['Kung Fu Panda', 'Bolt', 'Zootopia', 'Rio'] },
  { emojis: '🧙⚡👓', answer: 'Harry Potter', options: ['Harry Potter', 'Merlin', 'Percy Jackson', 'Narnia'] },
  { emojis: '🌹🐺🏰', answer: 'Beauty and the Beast', options: ['Beauty and the Beast', 'Cinderella', 'Aladdin', 'Shrek'] },
  { emojis: '🌙🌹🍷🕯️', answer: 'Candlelit dinner', options: ['Candlelit dinner', 'Picnic', 'Street food run', 'Brunch'] },
]

const CLUE_COUNT = 10
const CLUE_SECONDS = 15

function usePlayerName() {
  const { profile } = useAuth()
  const [playerName, setPlayerName] = useState('')
  const hydrated = useRef(false)

  useEffect(() => {
    if (hydrated.current) return
    if (playerName) {
      hydrated.current = true
      return
    }
    if (!profile) return
    hydrated.current = true
    setPlayerName(profile.display_name || profile.username || 'Player')
  }, [profile, playerName])

  return [playerName, setPlayerName]
}

// Personal best kept in this browser only (leaderboards stay in Supabase)
function useBest(key, lowerIsBetter = false) {
  const storageKey = `game-best:${key}`
  const [best, setBest] = useState(() => {
    try {
      const value = window.localStorage.getItem(storageKey)
      return value === null ? null : Number(value)
    } catch {
      return null
    }
  })

  const submit = (value) => {
    const better = best === null || (lowerIsBetter ? value < best : value > best)
    if (better) {
      setBest(value)
      try {
        window.localStorage.setItem(storageKey, String(value))
      } catch {
        // Storage can be unavailable (private mode); the best just won't persist.
      }
    }
    return better
  }

  return [best, submit]
}

function shuffle(items) {
  const copy = [...items]
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1))
    ;[copy[index], copy[swap]] = [copy[swap], copy[index]]
  }
  return copy
}

function GameStyles() {
  return (
    <style>{`
      @keyframes gx-pop { 0% { transform: scale(.4); opacity: 0 } 70% { transform: scale(1.15) } 100% { transform: scale(1); opacity: 1 } }
      @keyframes gx-shake { 0%,100% { transform: translateX(0) } 20% { transform: translateX(-7px) } 40% { transform: translateX(7px) } 60% { transform: translateX(-4px) } 80% { transform: translateX(4px) } }
      @keyframes gx-float { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-8px) } }
      @keyframes gx-burst { 0% { transform: translate(0,0) scale(.4); opacity: 1 } 100% { transform: translate(var(--x), var(--y)) scale(1.3); opacity: 0 } }
      @keyframes gx-pulse { 0%,100% { opacity: .4 } 50% { opacity: 1 } }
      @keyframes gx-ring { 0% { transform: scale(.5); opacity: .7 } 100% { transform: scale(1.8); opacity: 0 } }
      @keyframes gx-clear { 0% { transform: scale(1); opacity: 1; filter: brightness(2) } 100% { transform: scale(1.6); opacity: 0 } }
      @keyframes gx-drop { 0% { transform: scale(1.25); filter: brightness(1.8) } 100% { transform: scale(1); filter: brightness(1) } }
      @keyframes gx-rise { 0% { transform: translateY(14px) scale(.7); opacity: 0 } 25% { transform: translateY(0) scale(1.1); opacity: 1 } 100% { transform: translateY(-28px) scale(1); opacity: 0 } }
      .gx-pop { animation: gx-pop .4s cubic-bezier(.2,.9,.3,1.3) both }
      .gx-shake { animation: gx-shake .45s ease both }
      .gx-float { animation: gx-float 2.4s ease-in-out infinite }
      .gx-burst { animation: gx-burst 1.1s ease-out forwards }
      .gx-pulse { animation: gx-pulse 1.1s ease-in-out infinite }
      .gx-ring { animation: gx-ring 1s ease-out infinite }
      .gx-clear { animation: gx-clear .5s ease-out forwards; pointer-events: none }
      .gx-drop { animation: gx-drop .3s ease-out }
      .gx-rise { animation: gx-rise 1.3s ease-out forwards }
    `}</style>
  )
}

function Burst({ pieces = ['💖', '✨', '💫', '💕', '⭐', '✨', '💖', '💫'] }) {
  return (
    <div className="pointer-events-none absolute left-1/2 top-1/2 z-10 h-0 w-0">
      {pieces.map((piece, index) => {
        const angle = (index / pieces.length) * Math.PI * 2
        return (
          <span
            key={index}
            className="gx-burst absolute text-xl"
            style={{ '--x': `${Math.cos(angle) * 100}px`, '--y': `${Math.sin(angle) * 80}px` }}
          >
            {piece}
          </span>
        )
      })}
    </div>
  )
}

function GameHeader({ icon, eyebrow, title, description, onReset }) {
  return (
    <div className="flex items-start gap-3">
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-heart-purple/30 bg-gradient-to-br from-heart-purple/25 to-heart-red/15 text-2xl">
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[10px] font-black uppercase tracking-[0.25em] text-heart-purple">{eyebrow}</p>
        <h2 className="font-display text-2xl font-black leading-tight text-ink">{title}</h2>
        <p className="mt-1 text-xs text-muted">{description}</p>
      </div>
      <button type="button" onClick={onReset} className="btn-ghost shrink-0 !px-3 !py-2 text-xs">
        ↻ New
      </button>
    </div>
  )
}

function NameField({ value, onChange }) {
  return (
    <input
      value={value}
      onChange={(event) => onChange(event.target.value)}
      aria-label="Player name"
      className="input-field bg-midnight text-xs sm:max-w-[200px]"
      placeholder="Your name"
    />
  )
}

function StatPill({ label, value, tone = 'text-ink' }) {
  return (
    <div className="rounded-xl border border-midnight-border bg-midnight/60 px-3 py-2 text-center">
      <p className={`font-display text-lg font-black leading-none ${tone}`}>{value}</p>
      <p className="mt-1 text-[8px] font-black uppercase tracking-[0.18em] text-muted">{label}</p>
    </div>
  )
}

function SaveScore({ text, saved, onSave, record }) {
  return (
    <div className="gx-pop relative flex flex-col items-center justify-between gap-3 rounded-xl border border-heart-green/30 bg-heart-green/10 p-4 sm:flex-row">
      <div className="text-center sm:text-left">
        {record && <p className="text-[10px] font-black uppercase tracking-widest text-heart-yellow">🏆 New personal best</p>}
        <span className="text-sm font-bold text-heart-green">{text}</span>
      </div>
      <button type="button" onClick={onSave} disabled={saved} className="btn-primary !px-4 !py-2 text-xs">
        {saved ? 'Saved ✓' : 'Save score'}
      </button>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Tic-Tac-Toe                                                         */
/* ------------------------------------------------------------------ */

function ticTacToeResult(board) {
  for (const line of TIC_TAC_TOE_LINES) {
    const [a, b, c] = line
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a], line }
    }
  }
  return board.every(Boolean) ? { winner: 'draw', line: [] } : null
}

function emptyCells(board) {
  return board.map((value, index) => (value ? null : index)).filter((index) => index !== null)
}

function randomMove(board) {
  const cells = emptyCells(board)
  return cells[Math.floor(Math.random() * cells.length)] ?? null
}

function winningMove(board, mark) {
  for (const index of emptyCells(board)) {
    const next = board.slice()
    next[index] = mark
    if (ticTacToeResult(next)?.winner === mark) return index
  }
  return null
}

function minimax(board, maximizing, depth) {
  const outcome = ticTacToeResult(board)
  if (outcome) {
    if (outcome.winner === 'O') return 10 - depth
    if (outcome.winner === 'X') return depth - 10
    return 0
  }

  const cells = emptyCells(board)
  if (maximizing) {
    let best = -Infinity
    for (const index of cells) {
      const next = board.slice()
      next[index] = 'O'
      best = Math.max(best, minimax(next, false, depth + 1))
    }
    return best
  }

  let best = Infinity
  for (const index of cells) {
    const next = board.slice()
    next[index] = 'X'
    best = Math.min(best, minimax(next, true, depth + 1))
  }
  return best
}

function chooseAiMove(board, difficulty) {
  if (!emptyCells(board).length) return null

  if (difficulty === 'casual') {
    const win = winningMove(board, 'O')
    if (win !== null && Math.random() < 0.45) return win
    return randomMove(board)
  }

  if (difficulty === 'club') {
    const win = winningMove(board, 'O')
    if (win !== null) return win
    const block = winningMove(board, 'X')
    if (block !== null) return block
    if (board[4] === null) return 4
    const corners = [0, 2, 6, 8].filter((index) => board[index] === null)
    if (corners.length) return corners[Math.floor(Math.random() * corners.length)]
    return randomMove(board)
  }

  if (emptyCells(board).length === 9) return 4 // skip the slow first search

  let bestScore = -Infinity
  let bestMove = null
  for (const index of emptyCells(board)) {
    const next = board.slice()
    next[index] = 'O'
    const score = minimax(next, false, 0)
    if (score > bestScore) {
      bestScore = score
      bestMove = index
    }
  }
  return bestMove
}

const TTT_WIN_LINES = ['Nice one! 💜', 'Smooth. Too smooth.', 'The AI is sweating. 😅', 'Crushed it! 🎉']
const TTT_LOSS_LINES = ['Gotcha! 🤖', 'Better luck next round.', 'Beep boop. Easy. 😎', 'The AI sends its regards.']
const TTT_DRAW_LINES = ['A standoff. 🤝', 'Nobody blinks.', 'Evenly matched.']
const pick = (list) => list[Math.floor(Math.random() * list.length)]

export function TicTacToeGame({ onScore = () => {} }) {
  const [board, setBoard] = useState(EMPTY_BOARD)
  const [turn, setTurn] = useState('X')
  const [difficulty, setDifficulty] = useState('club')
  const [result, setResult] = useState(null)
  const [round, setRound] = useState(1)
  const [history, setHistory] = useState([])
  const [saved, setSaved] = useState(false)
  const [hasPlayed, setHasPlayed] = useState(false)
  const [quip, setQuip] = useState('')
  const [playerName, setPlayerName] = usePlayerName()

  const tally = {
    wins: history.filter((item) => item === 'W').length,
    losses: history.filter((item) => item === 'L').length,
    draws: history.filter((item) => item === 'D').length,
  }
  const matchComplete = round >= 3 && Boolean(result)

  useEffect(() => {
    if (result) return
    const outcome = ticTacToeResult(board)
    if (!outcome) return

    setResult(outcome)
    setHistory((previous) => [
      ...previous,
      outcome.winner === 'X' ? 'W' : outcome.winner === 'O' ? 'L' : 'D',
    ])
    setQuip(pick(outcome.winner === 'X' ? TTT_WIN_LINES : outcome.winner === 'O' ? TTT_LOSS_LINES : TTT_DRAW_LINES))
  }, [board, result])

  useEffect(() => {
    if (turn !== 'O' || result || matchComplete) return undefined
    if (ticTacToeResult(board)) return undefined

    const move = chooseAiMove(board, difficulty)
    if (move === null) return undefined

    const timer = window.setTimeout(() => {
      setBoard((previous) => {
        if (previous[move]) return previous
        const next = previous.slice()
        next[move] = 'O'
        return next
      })
      setTurn('X')
    }, 450)

    return () => window.clearTimeout(timer)
  }, [board, turn, result, difficulty, matchComplete])

  const handleCell = (index) => {
    if (matchComplete || result || turn !== 'X' || board[index]) return
    if (!hasPlayed) {
      recordGamePlay('tic_tac_toe')
      setHasPlayed(true)
    }
    const next = board.slice()
    next[index] = 'X'
    setBoard(next)
    setTurn('O')
  }

  const resetBoard = (firstTurn = 'X') => {
    setBoard(EMPTY_BOARD())
    setTurn(firstTurn)
    setResult(null)
    setQuip('')
  }

  const newMatch = () => {
    resetBoard('X')
    setRound(1)
    setHistory([])
    setSaved(false)
    setHasPlayed(false)
  }

  const changeDifficulty = (nextDifficulty) => {
    if (nextDifficulty === difficulty) return
    setDifficulty(nextDifficulty)
    newMatch()
  }

  const nextRound = () => {
    if (round >= 3) return
    const upcoming = round + 1
    setRound(upcoming)
    resetBoard(upcoming % 2 === 0 ? 'O' : 'X') // the AI opens round 2
  }

  const saveScore = () => {
    if (saved || !matchComplete) return
    recordGameScore('tic_tac_toe', playerName.trim() || 'Player', tally.wins)
    setSaved(true)
    onScore()
  }

  const canPlay = !result && turn === 'X' && !matchComplete
  const thinking = turn === 'O' && !result

  const status = result
    ? result.winner === 'draw'
      ? 'Draw!'
      : result.winner === 'X'
        ? 'You win this round!'
        : 'The AI takes this round.'
    : thinking
      ? 'AI is thinking'
      : 'Your move. You are ✕'

  const level = DIFFICULTIES.find((item) => item.id === difficulty)

  return (
    <section className="card relative space-y-5 overflow-hidden border border-heart-purple/25 bg-gradient-to-br from-heart-purple/10 via-midnight to-midnight p-5 sm:p-7">
      <GameStyles />
      <GameHeader
        icon="⭕"
        eyebrow="Solo strategy"
        title="Heart Tic-Tac-Toe"
        description="Best of three against the AI. Wins go on the leaderboard."
        onReset={newMatch}
      />

      <div className="flex flex-col gap-2 sm:flex-row">
        <NameField value={playerName} onChange={setPlayerName} />
        <div className="grid flex-1 grid-cols-3 gap-2">
          {DIFFICULTIES.map((item) => (
            <button
              key={item.id}
              type="button"
              title={item.blurb}
              onClick={() => changeDifficulty(item.id)}
              className={`rounded-xl border px-2 py-2 text-[10px] font-black uppercase tracking-widest transition-all ${
                difficulty === item.id
                  ? 'border-heart-purple/60 bg-heart-purple/20 text-heart-purple shadow-[0_0_14px_rgba(168,85,247,.25)]'
                  : 'border-midnight-border bg-midnight/60 text-muted hover:border-heart-purple/30'
              }`}
            >
              <span className="mr-1">{item.emoji}</span>{item.label}
            </button>
          ))}
        </div>
      </div>
      <p className="-mt-2 text-center text-[11px] text-muted">{level.blurb}</p>

      <div className="flex items-center justify-between gap-3">
        <div className="flex gap-2">
          {[0, 1, 2].map((slot) => {
            const value = history[slot]
            return (
              <span
                key={slot}
                className={`flex h-8 w-8 items-center justify-center rounded-full border text-xs font-black ${
                  value === 'W' ? 'gx-pop border-heart-green/60 bg-heart-green/20 text-heart-green'
                    : value === 'L' ? 'gx-pop border-heart-red/60 bg-heart-red/20 text-heart-red'
                      : value === 'D' ? 'gx-pop border-midnight-border bg-white/10 text-muted'
                        : slot === history.length ? 'border-heart-purple/50 text-heart-purple gx-pulse' : 'border-midnight-border text-muted/40'
                }`}
              >
                {value || slot + 1}
              </span>
            )
          })}
        </div>
        <span className="text-[11px] font-bold uppercase tracking-widest text-muted">
          <span className="text-heart-green">W {tally.wins}</span>
          <span className="mx-1.5 opacity-40">·</span>
          <span className="text-heart-red">L {tally.losses}</span>
          <span className="mx-1.5 opacity-40">·</span>
          D {tally.draws}
        </span>
      </div>

      <div className="relative mx-auto w-full max-w-sm">
        {result?.winner === 'X' && <Burst />}
        <div className={`grid w-full grid-cols-3 gap-2 sm:gap-3 ${result?.winner === 'O' ? 'gx-shake' : ''}`} role="grid" aria-label="Tic-tac-toe board">
          {board.map((cell, index) => {
            const isWinning = result?.line?.includes(index)
            return (
              <button
                key={index}
                type="button"
                role="gridcell"
                onClick={() => handleCell(index)}
                disabled={Boolean(cell) || !canPlay}
                aria-label={`Row ${Math.floor(index / 3) + 1}, column ${(index % 3) + 1}: ${cell || 'empty'}`}
                className={`group flex aspect-square items-center justify-center rounded-2xl border text-5xl font-black transition-all sm:text-6xl ${
                  isWinning
                    ? 'border-heart-green/60 bg-heart-green/15 ring-2 ring-heart-green/40 shadow-[0_0_24px_rgba(74,222,128,.35)]'
                    : 'border-midnight-border bg-midnight/60 enabled:hover:-translate-y-0.5 enabled:hover:border-heart-purple/50 enabled:hover:bg-heart-purple/10'
                }`}
              >
                {cell ? (
                  <span
                    className={`gx-pop ${cell === 'X' ? 'text-heart-purple' : 'text-heart-red'}`}
                    style={{ textShadow: '0 0 18px currentColor' }}
                  >
                    {cell === 'X' ? '✕' : '◯'}
                  </span>
                ) : (
                  canPlay && <span className="text-heart-purple opacity-0 transition-opacity group-hover:opacity-25">✕</span>
                )}
              </button>
            )
          })}
        </div>
      </div>

      <div className="text-center" aria-live="polite">
        <p className="text-sm font-black text-ink">
          {status}
          {thinking && <span className="gx-pulse ml-1">…</span>}
        </p>
        {quip && <p className="gx-pop mt-1 text-xs text-muted">{quip}</p>}
      </div>

      {result && round < 3 && (
        <button type="button" onClick={nextRound} className="btn-primary w-full">
          Round {round + 1} →{round + 1 === 2 ? ' (AI goes first)' : ''}
        </button>
      )}

      {matchComplete && (
        <SaveScore
          text={`${tally.wins} win${tally.wins === 1 ? '' : 's'} · ${tally.draws} draw${tally.draws === 1 ? '' : 's'} · ${tally.losses} loss${tally.losses === 1 ? '' : 'es'}`}
          saved={saved}
          onSave={saveScore}
        />
      )}

      {matchComplete && saved && (
        <button type="button" onClick={newMatch} className="btn-ghost w-full !py-2 text-xs">
          Play another match
        </button>
      )}
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* Reflex                                                              */
/* ------------------------------------------------------------------ */

const REFLEX_ROUNDS = 5

function reflexRating(milliseconds, early) {
  if (early) return { label: 'Too early! 💥', tone: 'text-heart-red' }
  if (milliseconds < 220) return { label: '⚡ Lightning', tone: 'text-heart-yellow' }
  if (milliseconds < 300) return { label: '🔥 Fast', tone: 'text-heart-green' }
  if (milliseconds < 420) return { label: '👍 Solid', tone: 'text-heart-purple' }
  return { label: '🐢 Warm up', tone: 'text-muted' }
}

export function ReflexGame({ onScore = () => {} }) {
  const [phase, setPhase] = useState('idle')
  const [round, setRound] = useState(1)
  const [times, setTimes] = useState([])
  const [earlyFlags, setEarlyFlags] = useState([])
  const [lastTime, setLastTime] = useState(null)
  const [lastEarly, setLastEarly] = useState(false)
  const [saved, setSaved] = useState(false)
  const [newBest, setNewBest] = useState(false)
  const [hasPlayed, setHasPlayed] = useState(false)
  const [playerName, setPlayerName] = usePlayerName()
  const [best, submitBest] = useBest('reflex', true)
  const timeoutRef = useRef(null)
  const readyAtRef = useRef(0)

  useEffect(() => () => window.clearTimeout(timeoutRef.current), [])

  const average = times.length
    ? Math.round(times.reduce((total, time) => total + time, 0) / times.length)
    : 0

  useEffect(() => {
    if (phase === 'done' && average) setNewBest(submitBest(average))
  }, [phase])

  const beginRound = () => {
    if (phase !== 'idle') return
    if (!hasPlayed) {
      recordGamePlay('reflex')
      setHasPlayed(true)
    }
    window.clearTimeout(timeoutRef.current)
    setLastTime(null)
    setLastEarly(false)
    setPhase('waiting')
    const delay = 1200 + Math.random() * 2600
    timeoutRef.current = window.setTimeout(() => {
      readyAtRef.current = performance.now()
      setPhase('ready')
    }, delay)
  }

  const finishRound = (milliseconds, early) => {
    setTimes((previous) => [...previous, milliseconds])
    setEarlyFlags((previous) => [...previous, early])
    setLastTime(milliseconds)
    setLastEarly(early)
    setPhase('result')
  }

  const handleTap = () => {
    if (phase === 'idle') {
      beginRound()
      return
    }
    if (phase === 'waiting') {
      window.clearTimeout(timeoutRef.current)
      finishRound(1000, true)
      return
    }
    if (phase === 'ready') {
      const milliseconds = Math.max(1, Math.round(performance.now() - readyAtRef.current))
      finishRound(milliseconds, false)
    }
  }

  const nextRound = () => {
    if (round >= REFLEX_ROUNDS) {
      setPhase('done')
      return
    }
    setRound((value) => value + 1)
    setLastTime(null)
    setLastEarly(false)
    setPhase('idle')
  }

  const resetGame = () => {
    window.clearTimeout(timeoutRef.current)
    setPhase('idle')
    setRound(1)
    setTimes([])
    setEarlyFlags([])
    setLastTime(null)
    setLastEarly(false)
    setSaved(false)
    setNewBest(false)
    setHasPlayed(false)
  }

  const saveScore = () => {
    if (saved || phase !== 'done') return
    recordGameScore('reflex', playerName.trim() || 'Player', average)
    setSaved(true)
    onScore()
  }

  const rating = lastTime !== null ? reflexRating(lastTime, lastEarly) : null
  const finalRating = reflexRating(average, false)

  const arenaTone = {
    idle: 'border-heart-purple/30 bg-gradient-to-br from-heart-purple/15 to-midnight text-ink hover:border-heart-purple/60',
    waiting: 'border-heart-red/50 bg-gradient-to-br from-heart-red/25 to-heart-red/5 text-heart-red',
    ready: 'border-heart-green/70 bg-gradient-to-br from-heart-green/40 to-heart-green/10 text-heart-green shadow-[0_0_50px_rgba(74,222,128,.4)]',
    result: lastEarly
      ? 'gx-shake border-heart-red/50 bg-heart-red/10 text-heart-red'
      : 'border-heart-yellow/40 bg-heart-yellow/10 text-heart-yellow',
    done: 'border-midnight-border bg-midnight/60 text-ink',
  }[phase]

  return (
    <section className="card relative space-y-5 overflow-hidden border border-heart-purple/25 bg-gradient-to-br from-heart-purple/10 via-midnight to-midnight p-5 sm:p-7">
      <GameStyles />
      <GameHeader
        icon="⚡"
        eyebrow="Solo reflex"
        title="Heart Reflex"
        description={`${REFLEX_ROUNDS} rounds. Tap the instant it turns green. Jump the gun and it costs 1 second.`}
        onReset={resetGame}
      />

      <div className="flex flex-col gap-2 sm:flex-row">
        <NameField value={playerName} onChange={setPlayerName} />
        <div className="grid flex-1 grid-cols-3 gap-2">
          <StatPill label="Round" value={`${Math.min(round, REFLEX_ROUNDS)}/${REFLEX_ROUNDS}`} />
          <StatPill label="Average" value={average ? `${average}ms` : '—'} tone="text-heart-purple" />
          <StatPill label="Best run" value={best ? `${best}ms` : '—'} tone="text-heart-yellow" />
        </div>
      </div>

      {phase !== 'done' && (
        <button
          type="button"
          onPointerDown={(event) => {
            if (event.pointerType === 'mouse' && event.button !== 0) return
            if (phase === 'result') return
            handleTap()
          }}
          onClick={(event) => {
            if (event.detail === 0 && phase !== 'result') handleTap() // keyboard activation
          }}
          disabled={phase === 'result'}
          className={`relative flex min-h-[250px] w-full touch-manipulation select-none flex-col items-center justify-center gap-3 overflow-hidden rounded-[2rem] border px-6 text-center transition-colors duration-150 sm:min-h-[290px] ${arenaTone}`}
        >
          {phase === 'ready' && <span className="gx-ring absolute h-40 w-40 rounded-full border-4 border-heart-green" />}
          <span className={`relative text-7xl ${phase === 'idle' ? 'gx-float' : ''} ${phase === 'waiting' ? 'gx-pulse' : ''}`} aria-hidden="true">
            {phase === 'idle' ? '💜' : phase === 'waiting' ? '🛑' : phase === 'ready' ? '💚' : lastEarly ? '💥' : '⏱️'}
          </span>
          {phase === 'result' ? (
            <span className="relative space-y-1" aria-live="polite">
              <span className="block font-display text-5xl font-black">{lastTime}<span className="text-xl"> ms</span></span>
              <span className={`block text-base font-black ${rating.tone}`}>{rating.label}</span>
            </span>
          ) : (
            <span className="relative text-xl font-black sm:text-2xl" aria-live="polite">
              {phase === 'idle' && `Start round ${round}`}
              {phase === 'waiting' && 'Wait for green…'}
              {phase === 'ready' && 'TAP NOW!'}
            </span>
          )}
          {phase === 'idle' && <span className="relative text-xs text-muted">Tap anywhere on this panel</span>}
          {phase === 'waiting' && <span className="relative text-xs opacity-70">Steady…</span>}
        </button>
      )}

      <div className="flex items-end justify-center gap-2" aria-label="Round times">
        {Array.from({ length: REFLEX_ROUNDS }, (_, index) => {
          const time = times[index]
          const early = earlyFlags[index]
          const height = time ? Math.max(14, Math.min(time, 600) / 600 * 56) : 8
          return (
            <div key={index} className="flex w-12 flex-col items-center gap-1">
              <span className="text-[9px] font-bold text-muted">{time ? `${time}` : ''}</span>
              <div
                className={`w-full rounded-t-lg transition-all duration-500 ${
                  time ? (early ? 'bg-heart-red/60' : 'bg-gradient-to-t from-heart-purple/60 to-heart-green/70') : 'bg-white/10'
                }`}
                style={{ height }}
              />
              <span className="text-[9px] font-black uppercase text-muted">R{index + 1}</span>
            </div>
          )
        })}
      </div>

      {phase === 'result' && (
        <button type="button" onClick={nextRound} className="btn-primary w-full">
          {round >= REFLEX_ROUNDS ? 'See final score →' : `Round ${round + 1} →`}
        </button>
      )}

      {phase === 'done' && (
        <div className="gx-pop relative space-y-4 rounded-[2rem] border border-heart-purple/25 bg-heart-purple/10 p-6 text-center">
          {newBest && <Burst pieces={['⚡', '✨', '💚', '⭐', '⚡', '✨', '💜', '⭐']} />}
          <p className="gx-float text-5xl" aria-hidden="true">{finalRating.label.split(' ')[0]}</p>
          <p className="font-display text-4xl font-black text-ink">{average}<span className="text-lg"> ms avg</span></p>
          <p className={`text-sm font-black ${finalRating.tone}`}>{finalRating.label.split(' ').slice(1).join(' ')}</p>
          <SaveScore text={`Average ${average} ms over ${REFLEX_ROUNDS} rounds`} saved={saved} onSave={saveScore} record={newBest} />
          {saved && (
            <button type="button" onClick={resetGame} className="btn-ghost w-full !py-2 text-xs">
              Run it again
            </button>
          )}
        </div>
      )}
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* Emoji Riddle                                                        */
/* ------------------------------------------------------------------ */

function buildDeck() {
  return shuffle(RIDDLES)
    .slice(0, CLUE_COUNT)
    .map((riddle) => ({ ...riddle, options: shuffle(riddle.options) }))
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D']

export function EmojiRiddleGame({ onScore = () => {} }) {
  const [deck, setDeck] = useState(buildDeck)
  const [started, setStarted] = useState(false)
  const [index, setIndex] = useState(0)
  const [selected, setSelected] = useState(null)
  const [score, setScore] = useState(0)
  const [streak, setStreak] = useState(0)
  const [timeLeft, setTimeLeft] = useState(CLUE_SECONDS)
  const [removed, setRemoved] = useState([])
  const [fiftyUsed, setFiftyUsed] = useState(false)
  const [finished, setFinished] = useState(false)
  const [saved, setSaved] = useState(false)
  const [newBest, setNewBest] = useState(false)
  const [hasPlayed, setHasPlayed] = useState(false)
  const [playerName, setPlayerName] = usePlayerName()
  const [best, submitBest] = useBest('emoji_riddle')

  const current = deck[index]
  const isCorrect = selected === current?.answer
  const timedOut = selected === '__timeout__'

  const markPlayed = () => {
    if (hasPlayed) return
    recordGamePlay('emoji_riddle')
    setHasPlayed(true)
  }

  useEffect(() => {
    if (!started || selected || finished) return undefined
    if (timeLeft <= 0) {
      markPlayed()
      setSelected('__timeout__')
      setStreak(0)
      return undefined
    }
    const timer = window.setTimeout(() => setTimeLeft((value) => value - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [started, selected, finished, timeLeft])

  useEffect(() => {
    if (finished) setNewBest(submitBest(score))
  }, [finished])

  const choose = (option) => {
    if (selected || finished || !started) return
    markPlayed()
    setSelected(option)
    if (option === current.answer) {
      setScore((value) => value + 1)
      setStreak((value) => value + 1)
    } else {
      setStreak(0)
    }
  }

  const useFiftyFifty = () => {
    if (fiftyUsed || selected || !started) return
    const wrong = current.options.filter((option) => option !== current.answer)
    setRemoved(shuffle(wrong).slice(0, 2))
    setFiftyUsed(true)
  }

  const next = () => {
    if (!selected) return
    if (index >= deck.length - 1) {
      setFinished(true)
      return
    }
    setIndex((value) => value + 1)
    setSelected(null)
    setRemoved([])
    setTimeLeft(CLUE_SECONDS)
  }

  const resetGame = () => {
    setDeck(buildDeck())
    setStarted(false)
    setIndex(0)
    setSelected(null)
    setScore(0)
    setStreak(0)
    setTimeLeft(CLUE_SECONDS)
    setRemoved([])
    setFiftyUsed(false)
    setFinished(false)
    setSaved(false)
    setNewBest(false)
    setHasPlayed(false)
  }

  const saveScore = () => {
    if (saved || !finished) return
    recordGameScore('emoji_riddle', playerName.trim() || 'Player', score)
    setSaved(true)
    onScore()
  }

  const urgent = timeLeft <= 5

  return (
    <section className="card relative space-y-5 overflow-hidden border border-heart-purple/25 bg-gradient-to-br from-heart-purple/10 via-midnight to-midnight p-5 sm:p-7">
      <GameStyles />
      <GameHeader
        icon="🎭"
        eyebrow="Solo wordplay"
        title="Emoji Riddle"
        description={`${CLUE_COUNT} clues, ${CLUE_SECONDS} seconds each. What are the emojis hiding?`}
        onReset={resetGame}
      />

      <div className="flex flex-col gap-2 sm:flex-row">
        <NameField value={playerName} onChange={setPlayerName} />
        <div className="grid flex-1 grid-cols-3 gap-2">
          <StatPill label="Correct" value={score} tone="text-heart-green" />
          <StatPill label="Streak" value={streak >= 2 ? `🔥 ${streak}` : streak} tone="text-heart-red" />
          <StatPill label="Best" value={best ?? '—'} tone="text-heart-yellow" />
        </div>
      </div>

      {!started && !finished && (
        <div className="space-y-5 rounded-[2rem] border border-heart-purple/20 bg-gradient-to-br from-heart-purple/15 to-transparent px-6 py-10 text-center">
          <p className="gx-float text-6xl" aria-hidden="true">🤔💭✨</p>
          <p className="mx-auto max-w-xs text-sm text-muted">
            Decode the emojis before the timer runs out. You get one 50/50 lifeline per game.
          </p>
          <button type="button" onClick={() => setStarted(true)} className="btn-primary w-full text-base">
            Start the riddles 🎭
          </button>
        </div>
      )}

      {started && !finished && current && (
        <>
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-widest text-muted">
              <span>Clue {index + 1}/{deck.length}</span>
              <span className={urgent && !selected ? 'gx-pulse text-heart-red' : ''}>⏱ {selected ? '—' : `${timeLeft}s`}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-white/10">
              <div
                className={`h-full rounded-full transition-all duration-1000 ease-linear ${urgent ? 'bg-heart-red' : 'bg-gradient-to-r from-heart-purple to-heart-green'}`}
                style={{ width: selected ? '100%' : `${(timeLeft / CLUE_SECONDS) * 100}%`, opacity: selected ? 0.3 : 1 }}
              />
            </div>
          </div>

          <div
            key={index}
            className="gx-pop rounded-[2rem] border border-heart-purple/25 bg-gradient-to-br from-heart-purple/20 via-heart-purple/5 to-transparent px-6 py-10 text-center"
          >
            <p className="text-6xl leading-none sm:text-7xl" aria-label="Emoji clue">{current.emojis}</p>
            <p className="mt-4 text-[10px] font-black uppercase tracking-[0.25em] text-muted">What is it?</p>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {current.options.map((option, optionIndex) => {
              const gone = removed.includes(option)
              const revealCorrect = Boolean(selected) && option === current.answer
              const revealWrong = selected === option && option !== current.answer
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => choose(option)}
                  disabled={Boolean(selected) || gone}
                  className={`flex items-center gap-3 rounded-xl border px-3 py-3 text-left text-sm font-bold transition-all ${
                    gone
                      ? 'pointer-events-none scale-95 border-midnight-border opacity-15'
                      : revealCorrect
                        ? 'gx-pop border-heart-green/70 bg-heart-green/20 text-heart-green shadow-[0_0_18px_rgba(74,222,128,.3)]'
                        : revealWrong
                          ? 'gx-shake border-heart-red/70 bg-heart-red/15 text-heart-red'
                          : 'border-midnight-border bg-midnight/60 text-ink enabled:hover:-translate-y-0.5 enabled:hover:border-heart-purple/50 enabled:hover:bg-heart-purple/10 disabled:opacity-50'
                  }`}
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/10 text-[11px] font-black">
                    {OPTION_LETTERS[optionIndex]}
                  </span>
                  {option}
                </button>
              )
            })}
          </div>

          {!selected && (
            <button
              type="button"
              onClick={useFiftyFifty}
              disabled={fiftyUsed}
              className="btn-ghost w-full !py-2 text-xs disabled:opacity-40"
            >
              {fiftyUsed ? '50/50 used' : '✂️ Use 50/50 lifeline'}
            </button>
          )}

          {selected && (
            <div className="space-y-3">
              <p className={`gx-pop text-center text-sm font-black ${isCorrect ? 'text-heart-green' : 'text-heart-red'}`} aria-live="polite">
                {isCorrect
                  ? streak >= 3 ? `🔥 ${streak} in a row!` : '✨ Exactly right!'
                  : timedOut ? `⏰ Time's up! It was ${current.answer}.` : `Not quite. It was ${current.answer}.`}
              </p>
              <button type="button" onClick={next} className="btn-primary w-full">
                {index >= deck.length - 1 ? 'See final score →' : 'Next clue →'}
              </button>
            </div>
          )}
        </>
      )}

      {finished && (
        <div className="relative space-y-4">
          <div className="gx-pop relative rounded-[2rem] border border-heart-purple/25 bg-heart-purple/10 px-6 py-10 text-center">
            {score >= 6 && <Burst />}
            <p className="gx-float text-6xl" aria-hidden="true">{score >= 9 ? '🏆' : score >= 6 ? '✨' : '💭'}</p>
            <p className="mt-3 font-display text-4xl font-black text-ink">{score}/{deck.length}</p>
            <p className="mt-1 text-sm text-muted">
              {score >= deck.length ? 'Every clue decoded. Show-off.' : score >= 8 ? 'Sharp eye for emoji.' : score >= 5 ? 'A solid warm-up.' : 'The clues will be gentler next time.'}
            </p>
          </div>
          <SaveScore text={`Final score · ${score} of ${deck.length}`} saved={saved} onSave={saveScore} record={newBest && score > 0} />
          {saved && (
            <button type="button" onClick={resetGame} className="btn-ghost w-full !py-2 text-xs">
              Play another round
            </button>
          )}
        </div>
      )}
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* Block Blast                                                         */
/* ------------------------------------------------------------------ */

const BLOCK_BOARD_SIZE = 8
const BLOCK_COLORS = [
  'var(--color-heart-purple)',
  'var(--color-heart-red)',
  'var(--color-heart-green)',
  'var(--color-heart-yellow)',
  '#38bdf8',
  '#f472b6',
]

const BLOCK_SHAPES = [
  { cells: [[0, 0]], weight: 2 },
  { cells: [[0, 0], [0, 1]], weight: 4 },
  { cells: [[0, 0], [1, 0]], weight: 4 },
  { cells: [[0, 0], [0, 1], [0, 2]], weight: 4 },
  { cells: [[0, 0], [1, 0], [2, 0]], weight: 4 },
  { cells: [[0, 0], [0, 1], [0, 2], [0, 3]], weight: 2 },
  { cells: [[0, 0], [1, 0], [2, 0], [3, 0]], weight: 2 },
  { cells: [[0, 0], [0, 1], [1, 0], [1, 1]], weight: 3 },
  { cells: [[0, 0], [1, 0], [1, 1]], weight: 3 },
  { cells: [[0, 1], [1, 0], [1, 1]], weight: 3 },
  { cells: [[0, 0], [0, 1], [1, 0]], weight: 3 },
  { cells: [[0, 0], [0, 1], [1, 1]], weight: 3 },
  { cells: [[0, 0], [0, 1], [0, 2], [1, 1]], weight: 2 },
  { cells: [[0, 0], [1, 0], [1, 1], [1, 2]], weight: 2 },
  { cells: [[0, 1], [1, 0], [1, 1], [1, 2]], weight: 2 },
  { cells: [[0, 0], [0, 1], [0, 2], [1, 0]], weight: 2 },
  { cells: [[0, 1], [0, 2], [1, 0], [1, 1]], weight: 1 },
  { cells: [[0, 0], [0, 1], [1, 1], [1, 2]], weight: 1 },
  { cells: [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2]], weight: 1 },
  { cells: [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [2, 1]], weight: 1 },
  { cells: [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2], [2, 0], [2, 1], [2, 2]], weight: 1 },
]

const BLOCK_SHAPE_POOL = BLOCK_SHAPES.flatMap((shape) => Array(shape.weight).fill(shape))
let blockPieceSequence = 0

function makeBlockPiece(shape) {
  const height = Math.max(...shape.cells.map(([row]) => row)) + 1
  const width = Math.max(...shape.cells.map(([, col]) => col)) + 1
  blockPieceSequence += 1
  return {
    id: `block-${Date.now()}-${blockPieceSequence}`,
    cells: shape.cells,
    width,
    height,
    color: BLOCK_COLORS[Math.floor(Math.random() * BLOCK_COLORS.length)],
  }
}

function createBlockPieces() {
  const shapes = [0, 1, 2].map(() => BLOCK_SHAPE_POOL[Math.floor(Math.random() * BLOCK_SHAPE_POOL.length)])
  if (shapes.every((shape) => shape.cells.length >= 4)) {
    shapes[0] = BLOCK_SHAPES[1]
  }
  return shapes.map(makeBlockPiece)
}

function emptyBlockBoard() {
  return Array(BLOCK_BOARD_SIZE * BLOCK_BOARD_SIZE).fill(null)
}

function blockIndex(row, col) {
  return row * BLOCK_BOARD_SIZE + col
}

function canPlaceBlock(board, piece, row, col) {
  if (!piece) return false
  return piece.cells.every(([cellRow, cellCol]) => {
    const boardRow = row + cellRow
    const boardCol = col + cellCol
    if (boardRow < 0 || boardRow >= BLOCK_BOARD_SIZE) return false
    if (boardCol < 0 || boardCol >= BLOCK_BOARD_SIZE) return false
    return !board[blockIndex(boardRow, boardCol)]
  })
}

function canPlaceBlockAnywhere(board, piece) {
  if (!piece) return false
  for (let row = 0; row <= BLOCK_BOARD_SIZE - piece.height; row += 1) {
    for (let col = 0; col <= BLOCK_BOARD_SIZE - piece.width; col += 1) {
      if (canPlaceBlock(board, piece, row, col)) return true
    }
  }
  return false
}

function clearBlockLines(board) {
  const rows = []
  const cols = []

  for (let row = 0; row < BLOCK_BOARD_SIZE; row += 1) {
    if (Array.from({ length: BLOCK_BOARD_SIZE }, (_, col) => board[blockIndex(row, col)]).every(Boolean)) {
      rows.push(row)
    }
  }

  for (let col = 0; col < BLOCK_BOARD_SIZE; col += 1) {
    if (Array.from({ length: BLOCK_BOARD_SIZE }, (_, row) => board[blockIndex(row, col)]).every(Boolean)) {
      cols.push(col)
    }
  }

  const clearedIndexes = new Set()
  rows.forEach((row) => {
    for (let col = 0; col < BLOCK_BOARD_SIZE; col += 1) clearedIndexes.add(blockIndex(row, col))
  })
  cols.forEach((col) => {
    for (let row = 0; row < BLOCK_BOARD_SIZE; row += 1) clearedIndexes.add(blockIndex(row, col))
  })

  // Remember what was there so the blast animation can play on the empty cells
  const cleared = [...clearedIndexes].map((index) => ({ index, color: board[index] }))
  clearedIndexes.forEach((index) => {
    board[index] = null
  })

  return { rows, cols, cleared }
}

function centeredBlockAnchor(piece, row, col) {
  return {
    row: Math.min(
      Math.max(row - Math.floor((piece.height - 1) / 2), 0),
      BLOCK_BOARD_SIZE - piece.height,
    ),
    col: Math.min(
      Math.max(col - Math.floor((piece.width - 1) / 2), 0),
      BLOCK_BOARD_SIZE - piece.width,
    ),
  }
}

function boardCellFromPoint(x, y) {
  const element = document.elementFromPoint(x, y)?.closest('[data-board-cell]')
  if (!element) return null
  const [row, col] = element.dataset.boardCell.split('-').map(Number)
  return { row, col }
}

export function BlockBlastGame({ onScore = () => {} }) {
  const [board, setBoard] = useState(emptyBlockBoard)
  const [pieces, setPieces] = useState(createBlockPieces)
  const [score, setScore] = useState(0)
  const [linesCleared, setLinesCleared] = useState(0)
  const [combo, setCombo] = useState(0)
  const [selectedPiece, setSelectedPiece] = useState(null)
  const [dragPreview, setDragPreview] = useState(null)
  const [hoverCell, setHoverCell] = useState(null)
  const [gameOver, setGameOver] = useState(false)
  const [saved, setSaved] = useState(false)
  const [newBest, setNewBest] = useState(false)
  const [hasPlayed, setHasPlayed] = useState(false)
  const [flash, setFlash] = useState(null)
  const [bursts, setBursts] = useState([])
  const [justPlaced, setJustPlaced] = useState([])
  const [playerName, setPlayerName] = usePlayerName()
  const [best, submitBest] = useBest('block_blast')
  const dragRef = useRef(null)
  const flashTimerRef = useRef(null)
  const burstTimerRef = useRef(null)
  const flashKeyRef = useRef(0)

  useEffect(() => () => {
    window.clearTimeout(flashTimerRef.current)
    window.clearTimeout(burstTimerRef.current)
  }, [])

  const announce = (message, tone = 'good') => {
    flashKeyRef.current += 1
    setFlash({ text: message, tone, key: flashKeyRef.current })
    window.clearTimeout(flashTimerRef.current)
    flashTimerRef.current = window.setTimeout(() => setFlash(null), 1300)
  }

  const resetGame = () => {
    setBoard(emptyBlockBoard())
    setPieces(createBlockPieces())
    setScore(0)
    setLinesCleared(0)
    setCombo(0)
    setSelectedPiece(null)
    setDragPreview(null)
    setHoverCell(null)
    setGameOver(false)
    setSaved(false)
    setNewBest(false)
    setHasPlayed(false)
    setFlash(null)
    setBursts([])
    setJustPlaced([])
    dragRef.current = null
  }

  const placePiece = (piece, row, col) => {
    if (gameOver || !canPlaceBlock(board, piece, row, col)) return false

    const nextBoard = board.slice()
    const placedIndexes = []
    piece.cells.forEach(([cellRow, cellCol]) => {
      const index = blockIndex(row + cellRow, col + cellCol)
      nextBoard[index] = piece.color
      placedIndexes.push(index)
    })

    const { rows, cols, cleared } = clearBlockLines(nextBoard)
    const lines = rows.length + cols.length
    const nextCombo = lines > 0 ? combo + 1 : 0
    const comboBonus = lines > 0 && nextCombo > 1 ? (nextCombo - 1) * 50 : 0
    const gained = piece.cells.length * 10 + lines * 100 + (lines > 1 ? (lines - 1) * 50 : 0) + comboBonus

    const remaining = pieces.map((item) => (item?.id === piece.id ? null : item))
    const nextPieces = remaining.every((item) => item === null) ? createBlockPieces() : remaining
    const over = !nextPieces.some((item) => item && canPlaceBlockAnywhere(nextBoard, item))
    const total = score + gained

    setBoard(nextBoard)
    setPieces(nextPieces)
    setScore(total)
    setLinesCleared((value) => value + lines)
    setCombo(nextCombo)
    setSelectedPiece(null)
    setDragPreview(null)
    setGameOver(over)
    setJustPlaced(placedIndexes)
    setBursts(cleared)
    window.clearTimeout(burstTimerRef.current)
    burstTimerRef.current = window.setTimeout(() => {
      setBursts([])
      setJustPlaced([])
    }, 520)

    if (over) setNewBest(submitBest(total))

    if (!hasPlayed) {
      recordGamePlay('block_blast')
      setHasPlayed(true)
    }

    if (lines > 1) {
      announce(`${lines} LINES! +${gained}`, 'big')
    } else if (lines === 1) {
      announce(nextCombo > 1 ? `Combo x${nextCombo}! +${gained}` : `Line! +${gained}`, 'big')
    } else {
      announce(`+${gained}`)
    }

    return true
  }

  const handlePiecePointerDown = (event, piece) => {
    if (gameOver) return
    if (event.pointerType === 'mouse' && event.button !== 0) return
    event.preventDefault()
    const cellElement = event.target.closest('[data-piece-cell]')
    dragRef.current = {
      pieceId: piece.id,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      grabRow: cellElement ? Number(cellElement.dataset.pieceRow) : 0,
      grabCol: cellElement ? Number(cellElement.dataset.pieceCol) : 0,
      moved: false,
    }
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // Pointer capture is a progressive enhancement.
    }
  }

  const handlePiecePointerMove = (event) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const deltaX = event.clientX - drag.startX
    const deltaY = event.clientY - drag.startY
    if (!drag.moved && Math.hypot(deltaX, deltaY) < 6) return
    drag.moved = true

    const cell = boardCellFromPoint(event.clientX, event.clientY)
    const piece = pieces.find((item) => item?.id === drag.pieceId)
    if (!cell || !piece) {
      setDragPreview(null)
      return
    }

    const row = cell.row - drag.grabRow
    const col = cell.col - drag.grabCol
    setDragPreview({
      pieceId: piece.id,
      row,
      col,
      valid: canPlaceBlock(board, piece, row, col),
    })
  }

  const handlePiecePointerUp = (event) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    dragRef.current = null
    try {
      event.currentTarget.releasePointerCapture(event.pointerId)
    } catch {
      // Ignore browsers that already released capture.
    }

    const piece = pieces.find((item) => item?.id === drag.pieceId)
    if (!piece) {
      setDragPreview(null)
      return
    }

    if (!drag.moved) {
      setSelectedPiece((current) => (current === piece.id ? null : piece.id))
      setDragPreview(null)
      return
    }

    const cell = boardCellFromPoint(event.clientX, event.clientY)
    if (cell) {
      const placed = placePiece(piece, cell.row - drag.grabRow, cell.col - drag.grabCol)
      if (!placed) setSelectedPiece(piece.id)
    } else {
      setSelectedPiece(piece.id)
    }
    setDragPreview(null)
  }

  const handlePiecePointerCancel = () => {
    dragRef.current = null
    setDragPreview(null)
  }

  const togglePiece = (pieceId) => {
    if (gameOver) return
    setSelectedPiece((current) => (current === pieceId ? null : pieceId))
  }

  const handleBoardCellClick = (row, col) => {
    if (gameOver || !selectedPiece) return
    const piece = pieces.find((item) => item?.id === selectedPiece)
    if (!piece) return
    const anchor = centeredBlockAnchor(piece, row, col)
    if (!placePiece(piece, anchor.row, anchor.col)) {
      announce('Does not fit there', 'bad')
    }
  }

  const selectedPreview = (() => {
    if (!selectedPiece || !hoverCell || dragPreview) return null
    const piece = pieces.find((item) => item?.id === selectedPiece)
    if (!piece) return null
    const anchor = centeredBlockAnchor(piece, hoverCell.row, hoverCell.col)
    return {
      pieceId: piece.id,
      row: anchor.row,
      col: anchor.col,
      valid: canPlaceBlock(board, piece, anchor.row, anchor.col),
    }
  })()

  const activePreview = dragPreview || selectedPreview

  const previewStateForCell = (row, col) => {
    if (!activePreview) return null
    const piece = pieces.find((item) => item?.id === activePreview.pieceId)
    if (!piece) return null
    const localRow = row - activePreview.row
    const localCol = col - activePreview.col
    if (!piece.cells.some(([cellRow, cellCol]) => cellRow === localRow && cellCol === localCol)) {
      return null
    }
    return activePreview.valid ? 'valid' : 'invalid'
  }

  const saveScore = () => {
    if (saved || !gameOver) return
    recordGameScore('block_blast', playerName.trim() || 'Player', score)
    setSaved(true)
    onScore()
  }

  const remainingPieces = pieces.filter(Boolean).length
  const burstMap = new Map(bursts.map((item) => [item.index, item.color]))

  return (
    <section className="card relative space-y-5 overflow-hidden border border-heart-purple/25 bg-gradient-to-br from-heart-purple/10 via-midnight to-midnight p-5 sm:p-7">
      <GameStyles />
      <GameHeader
        icon="🧱"
        eyebrow="Solo puzzle"
        title="Block Blast"
        description="Drag blocks onto the grid, or tap a block then a cell. Clear lines back to back for combos."
        onReset={resetGame}
      />

      <div className="grid grid-cols-4 gap-2">
        <StatPill label="Score" value={score.toLocaleString()} />
        <StatPill label="Best" value={best === null ? '—' : Math.max(best, score).toLocaleString()} tone="text-heart-yellow" />
        <StatPill label="Lines" value={linesCleared} tone="text-heart-green" />
        <StatPill label="Combo" value={combo > 1 ? `🔥 x${combo}` : '—'} tone="text-heart-red" />
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <NameField value={playerName} onChange={setPlayerName} />
        <div className="input-field flex flex-1 items-center justify-between gap-3 bg-midnight text-xs text-muted">
          <span className="truncate">
            {gameOver ? 'Run complete' : selectedPiece ? 'Tap a cell to place' : 'Drag or tap a block'}
          </span>
          <span className="shrink-0">{gameOver ? 'No moves left' : `${remainingPieces} pieces left`}</span>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_0.9fr] lg:items-start">
        <div>
          <div className="relative mx-auto w-full max-w-sm">
            {flash && (
              <div
                key={flash.key}
                className={`gx-rise pointer-events-none absolute inset-x-0 top-1/3 z-20 text-center font-display font-black drop-shadow-[0_2px_12px_rgba(0,0,0,.8)] ${
                  flash.tone === 'big' ? 'text-3xl text-heart-yellow' : flash.tone === 'bad' ? 'text-xl text-heart-red' : 'text-xl text-heart-green'
                }`}
              >
                {flash.text}
              </div>
            )}
            <div
              className="block-blast-board grid w-full grid-cols-8 gap-1 rounded-2xl border p-2 sm:gap-1.5 sm:p-2.5"
              onMouseLeave={() => setHoverCell(null)}
            >
              {board.map((cell, index) => {
                const row = Math.floor(index / BLOCK_BOARD_SIZE)
                const col = index % BLOCK_BOARD_SIZE
                const preview = previewStateForCell(row, col)
                const previewClass = preview ? `is-${preview}` : ''
                const burstColor = burstMap.get(index)
                const style = cell ? { background: cell } : burstColor ? { background: burstColor } : undefined

                return (
                  <button
                    key={index}
                    type="button"
                    data-board-cell={`${row}-${col}`}
                    onClick={() => handleBoardCellClick(row, col)}
                    onMouseEnter={() => setHoverCell({ row, col })}
                    disabled={gameOver}
                    aria-label={`Row ${row + 1}, column ${col + 1}: ${cell ? 'filled' : 'empty'}`}
                    className={`block-blast-cell aspect-square rounded-md border transition-colors ${
                      cell ? 'is-filled' : ''
                    } ${previewClass} ${justPlaced.includes(index) ? 'gx-drop' : ''} ${burstColor && !cell ? 'gx-clear' : ''}`}
                    style={style}
                  />
                )
              })}
            </div>
          </div>
          <p className="mx-auto mt-3 max-w-sm text-center text-[10px] text-muted">
            Complete a row or column to blast it. Chain clears for combo bonuses.
          </p>
        </div>

        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            {pieces.map((piece, index) => {
              if (!piece) {
                return (
                  <div
                    key={`empty-${index}`}
                    className="min-h-[110px] rounded-2xl border border-dashed border-midnight-border/70"
                  />
                )
              }

              const fits = canPlaceBlockAnywhere(board, piece)
              const isSelected = selectedPiece === piece.id

              return (
                <button
                  key={piece.id}
                  type="button"
                  onPointerDown={(event) => handlePiecePointerDown(event, piece)}
                  onPointerMove={handlePiecePointerMove}
                  onPointerUp={handlePiecePointerUp}
                  onPointerCancel={handlePiecePointerCancel}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      togglePiece(piece.id)
                    }
                  }}
                  aria-label={`Select ${piece.cells.length}-block piece`}
                  aria-pressed={isSelected}
                  className={`block-blast-piece gx-pop flex min-h-[110px] touch-none select-none flex-col items-center justify-center rounded-2xl border p-2 transition-all hover:-translate-y-0.5 ${
                    isSelected ? 'is-selected scale-[1.05] shadow-[0_0_20px_rgba(168,85,247,.35)]' : ''
                  } ${fits ? '' : 'opacity-40'} ${gameOver ? 'pointer-events-none opacity-30' : ''}`}
                >
                  <div
                    className="grid gap-1"
                    style={{ gridTemplateColumns: `repeat(${piece.width}, 1.35rem)` }}
                  >
                    {Array.from({ length: piece.height }).map((_, row) => (
                      Array.from({ length: piece.width }).map((_, col) => {
                        const filled = piece.cells.some(([cellRow, cellCol]) => cellRow === row && cellCol === col)
                        return (
                          <span
                            key={`${row}-${col}`}
                            data-piece-cell={filled ? 'true' : undefined}
                            data-piece-row={row}
                            data-piece-col={col}
                            className={`h-[1.35rem] w-[1.35rem] rounded-[5px] ${
                              filled ? 'border border-black/10 shadow-sm' : 'opacity-0'
                            }`}
                            style={filled ? { background: piece.color } : undefined}
                          />
                        )
                      })
                    ))}
                  </div>
                </button>
              )
            })}
          </div>

          <p className="text-center text-[10px] text-muted">
            Pieces cannot be rotated. Greyed pieces have nowhere to go.
          </p>
        </div>
      </div>

      {gameOver && (
        <div className="block-blast-over gx-pop relative space-y-3 rounded-[2rem] border p-6 text-center">
          {newBest && <Burst pieces={['🧱', '✨', '💥', '⭐', '🧱', '✨', '💫', '💥']} />}
          <p className="gx-float text-5xl" aria-hidden="true">🧱</p>
          <div>
            <p className="font-display text-2xl font-black text-ink">No moves left</p>
            <p className="mt-1 text-sm text-muted">
              Final score <strong className="text-ink">{score.toLocaleString()}</strong> ·{' '}
              {linesCleared} line{linesCleared === 1 ? '' : 's'} cleared
            </p>
          </div>
          <SaveScore text={`Final score · ${score.toLocaleString()} points`} saved={saved} onSave={saveScore} record={newBest && score > 0} />
          {saved && (
            <button type="button" onClick={resetGame} className="btn-ghost w-full !py-2 text-xs">
              Play another round
            </button>
          )}
        </div>
      )}
    </section>
  )
}