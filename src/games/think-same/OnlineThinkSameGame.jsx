import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { supabase } from '../../supabaseClient'
import { recordGamePlay, recordGameScore } from '../../lib/gameLeaderboards'

const CATEGORIES = [
  { name: 'fruit', emoji: '🍓' },
  { name: 'animals', emoji: '🐶' },
  { name: 'colors', emoji: '🎨' },
  { name: 'things at the beach', emoji: '🏖️' },
  { name: 'date ideas', emoji: '💕' },
  { name: 'pizza toppings', emoji: '🍕' },
  { name: 'things in a bag', emoji: '🎒' },
  { name: 'Filipino food', emoji: '🍛' },
  { name: 'superpowers', emoji: '⚡' },
  { name: 'things that are red', emoji: '🔴' },
]

const ROUNDS = 5
const ROUND_SECONDS = 15
const RING = 2 * Math.PI * 26
const normalize = (value) => value.trim().toLowerCase()

function pickCategories() {
  return [...CATEGORIES].sort(() => Math.random() - 0.5).slice(0, ROUNDS).map((item) => item.name)
}
const findCategory = (name) => CATEGORIES.find((item) => item.name === name) || CATEGORIES[0]

function rankFor(score) {
  if (score >= 5) return { title: 'Mind readers', emoji: '🔮' }
  if (score >= 3) return { title: 'Same wavelength', emoji: '💞' }
  if (score >= 1) return { title: 'Getting there', emoji: '🌱' }
  return { title: 'Total opposites', emoji: '😅' }
}

export default function OnlineThinkSameGame({ onScore = () => {} }) {
  const { profile } = useAuth()
  const channelRef = useRef(null)
  const roleRef = useRef(null)
  const roomRef = useRef(null)
  const roundRef = useRef(1)
  const opponentRef = useRef(null)
  const catsRef = useRef([])
  const startedRef = useRef(false)
  const readyTimerRef = useRef(null)
  const phaseRef = useRef('idle')

  const [phase, setPhase] = useState('idle') // idle | searching | matched | playing | reveal | finished | abandoned
  const [opponent, setOpponent] = useState(null)
  const [cats, setCats] = useState([])
  const [round, setRound] = useState(1)
  const [draft, setDraft] = useState('')
  const [mine, setMine] = useState(null)
  const [theirs, setTheirs] = useState(null)
  const [lastMatch, setLastMatch] = useState(false)
  const [score, setScore] = useState(0)
  const [streak, setStreak] = useState(0)
  const [timeLeft, setTimeLeft] = useState(ROUND_SECONDS)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)

  phaseRef.current = phase

  useEffect(() => () => teardown(), [])

  // Reveal once both answers are in
  useEffect(() => {
    if (phase !== 'playing' || mine === null || theirs === null) return
    const matched = mine !== '' && normalize(mine) === normalize(theirs)
    setLastMatch(matched)
    if (matched) {
      setScore((value) => value + 1)
      setStreak((value) => value + 1)
    } else {
      setStreak(0)
    }
    setPhase('reveal')
  }, [phase, mine, theirs])

  // Round countdown
  useEffect(() => {
    if (phase !== 'playing' || mine !== null) return
    if (timeLeft <= 0) {
      lockAnswer(draft)
      return
    }
    const timer = window.setTimeout(() => setTimeLeft((value) => value - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [phase, mine, timeLeft])

  // Host drives the pace
  useEffect(() => {
    if (phase !== 'reveal') return
    const timer = window.setTimeout(() => {
      if (roleRef.current === 'host') advance()
    }, 2800)
    return () => window.clearTimeout(timer)
  }, [phase])

  function teardown() {
    window.clearInterval(readyTimerRef.current)
    channelRef.current?.untrack()
    channelRef.current?.unsubscribe()
    channelRef.current = null
  }

  function send(payload) {
    return channelRef.current?.send({
      type: 'broadcast',
      event: 'game',
      payload: { ...payload, room: roomRef.current },
    })
  }

  function resetAll() {
    teardown()
    roleRef.current = null
    roomRef.current = null
    opponentRef.current = null
    startedRef.current = false
    roundRef.current = 1
    setOpponent(null)
    setCats([])
    setRound(1)
    setDraft('')
    setMine(null)
    setTheirs(null)
    setScore(0)
    setStreak(0)
    setSaved(false)
    setTimeLeft(ROUND_SECONDS)
  }

  function startRound(number) {
    roundRef.current = number
    setRound(number)
    setMine(null)
    setTheirs(null)
    setDraft('')
    setTimeLeft(ROUND_SECONDS)
    setPhase('playing')
  }

  function beginMatch(list) {
    window.clearInterval(readyTimerRef.current)
    startedRef.current = true
    catsRef.current = list
    setCats(list)
    setScore(0)
    setStreak(0)
    startRound(1)
  }

  function handleGame(payload) {
    if (!payload || payload.room !== roomRef.current) return

    if (payload.type === 'ready' && roleRef.current === 'host') {
      if (!startedRef.current) beginMatch(pickCategories())
      send({ type: 'match-start', cats: catsRef.current })
    }
    if (payload.type === 'match-start' && roleRef.current === 'guest' && !startedRef.current) {
      beginMatch(payload.cats)
    }
    if (payload.type === 'answer' && payload.round === roundRef.current) {
      setTheirs(payload.answer)
    }
    if (payload.type === 'next-round') startRound(payload.round)
    if (payload.type === 'finished') setPhase('finished')
  }

  async function findPlayer() {
    if (!profile?.id) return
    resetAll()
    setError('')
    setPhase('searching')
    recordGamePlay('think_same')

    const channel = supabase
      .channel('think-same-online', { config: { presence: { key: profile.id } } })
      .on('presence', { event: 'sync' }, () => {
        if (roomRef.current) return
        // Everyone computes the same pairing from the same lobby list
        const searching = Object.values(channel.presenceState())
          .flat()
          .filter((player) => player.status === 'searching')
          .sort((a, b) => (a.user_id < b.user_id ? -1 : 1))
        const index = searching.findIndex((player) => player.user_id === profile.id)
        if (index === -1) return
        const partner = searching[index % 2 === 0 ? index + 1 : index - 1]
        if (!partner) return

        const ids = [profile.id, partner.user_id].sort()
        roomRef.current = ids.join(':')
        roleRef.current = ids[0] === profile.id ? 'host' : 'guest'
        opponentRef.current = partner
        setOpponent(partner)
        setPhase('matched')
        channel.track({ user_id: profile.id, username: profile.username, status: 'matched' })

        if (roleRef.current === 'guest') {
          send({ type: 'ready' })
          readyTimerRef.current = window.setInterval(() => send({ type: 'ready' }), 900)
        }
      })
      .on('presence', { event: 'leave' }, ({ leftPresences }) => {
        const current = opponentRef.current
        if (!current || phaseRef.current === 'finished') return
        if (leftPresences.some((player) => player.user_id === current.user_id)) {
          setPhase('abandoned')
        }
      })
      .on('broadcast', { event: 'game' }, ({ payload }) => handleGame(payload))

    channelRef.current = channel
    const status = await channel.subscribe(async (subscriptionStatus) => {
      if (subscriptionStatus === 'SUBSCRIBED') {
        await channel.track({ user_id: profile.id, username: profile.username, status: 'searching' })
      }
    })
    if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
      setError('Could not connect to the online lobby.')
      setPhase('idle')
    }
  }

  function leave() {
    resetAll()
    setPhase('idle')
  }

  function lockAnswer(value) {
    if (mine !== null) return
    const answer = value.trim()
    setMine(answer)
    send({ type: 'answer', round: roundRef.current, answer })
  }

  function submitAnswer(event) {
    event.preventDefault()
    if (!draft.trim()) return
    lockAnswer(draft)
  }

  function advance() {
    if (roundRef.current >= ROUNDS) {
      send({ type: 'finished' })
      setPhase('finished')
      return
    }
    const next = roundRef.current + 1
    send({ type: 'next-round', round: next })
    startRound(next)
  }

  function saveScore() {
    if (saved || phase !== 'finished') return
    recordGameScore('think_same', profile?.username || 'Online player', score)
    setSaved(true)
    onScore()
  }

  const categoryName = cats[round - 1]
  const category = categoryName ? findCategory(categoryName) : CATEGORIES[0]
  const urgent = timeLeft <= 5

  return (
    <section className="card relative overflow-hidden p-5 sm:p-7 border border-heart-red/30 bg-gradient-to-br from-heart-red/15 via-midnight to-midnight space-y-5">
      <style>{`
        @keyframes ts-pop { 0% { transform: scale(.6) rotateY(90deg); opacity: 0 } 70% { transform: scale(1.08) rotateY(0) } 100% { transform: scale(1); opacity: 1 } }
        @keyframes ts-shake { 0%,100% { transform: translateX(0) } 20% { transform: translateX(-6px) } 40% { transform: translateX(6px) } 60% { transform: translateX(-4px) } 80% { transform: translateX(4px) } }
        @keyframes ts-float { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-8px) } }
        @keyframes ts-burst { 0% { transform: translate(0,0) scale(.4); opacity: 1 } 100% { transform: translate(var(--x), var(--y)) scale(1.3); opacity: 0 } }
        @keyframes ts-pulse { 0%,100% { opacity: .35 } 50% { opacity: 1 } }
        .ts-pop { animation: ts-pop .55s cubic-bezier(.2,.9,.3,1.2) both }
        .ts-shake { animation: ts-shake .45s ease both }
        .ts-float { animation: ts-float 2.4s ease-in-out infinite }
        .ts-burst { animation: ts-burst 1.1s ease-out forwards }
        .ts-pulse { animation: ts-pulse 1.2s ease-in-out infinite }
      `}</style>

      <header className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.25em] text-heart-red">Online 1v1</p>
          <h2 className="font-display text-2xl font-black text-ink mt-1 leading-tight">Let's Think the Same Thing</h2>
        </div>
        {(phase === 'playing' || phase === 'reveal') && streak >= 2 && (
          <span className="ts-pop shrink-0 rounded-full bg-heart-red/20 border border-heart-red/40 px-3 py-1 text-xs font-black text-heart-red">
            🔥 {streak} streak
          </span>
        )}
      </header>

      {error && <p className="text-xs text-heart-red">{error}</p>}

      {phase === 'idle' && (
        <div className="text-center space-y-5 py-2">
          <div className="ts-float text-6xl">🧠💭🧠</div>
          <p className="text-sm text-muted max-w-xs mx-auto">
            Both of you get a topic. Type the first word that pops into your head. Match to score. No peeking!
          </p>
          <div className="flex justify-center gap-4 text-[11px] text-muted">
            <span>⏱️ {ROUND_SECONDS}s a round</span>
            <span>🎯 {ROUNDS} rounds</span>
          </div>
          <button type="button" onClick={findPlayer} className="btn-primary w-full text-base">
            Find a player 💘
          </button>
        </div>
      )}

      {phase === 'searching' && (
        <div className="text-center space-y-4 py-4">
          <div className="flex justify-center gap-2 text-3xl">
            {['💭', '💭', '💭'].map((item, index) => (
              <span key={index} className="ts-pulse" style={{ animationDelay: `${index * 0.25}s` }}>{item}</span>
            ))}
          </div>
          <p className="text-sm font-bold text-ink">Looking for a kindred spirit...</p>
          <p className="text-xs text-muted">Keep this page open while we pair you.</p>
          <button type="button" onClick={leave} className="btn-ghost !py-2 text-xs">Cancel search</button>
        </div>
      )}

      {phase === 'matched' && (
        <div className="text-center space-y-3 py-4 ts-pop">
          <p className="text-4xl">🤝</p>
          <p className="text-base text-heart-green font-black">Matched with @{opponent?.username}</p>
          <p className="text-xs text-muted">Get ready. Think fast!</p>
        </div>
      )}

      {(phase === 'playing' || phase === 'reveal') && (
        <div className="space-y-5">
          <div className="flex items-center justify-center gap-2">
            {Array.from({ length: ROUNDS }, (_, index) => {
              const number = index + 1
              const state = number < round || (number === round && phase === 'reveal') ? 'done' : number === round ? 'now' : 'next'
              return (
                <span
                  key={number}
                  className={`h-2 rounded-full transition-all ${state === 'now' ? 'w-8 bg-heart-red' : state === 'done' ? 'w-4 bg-heart-green' : 'w-4 bg-white/15'}`}
                />
              )
            })}
          </div>

          <div className="flex items-center justify-between gap-4">
            <div key={round} className="ts-pop flex-1 text-center sm:text-left">
              <p className="text-5xl">{category.emoji}</p>
              <p className="text-[10px] uppercase tracking-widest text-muted mt-2">Round {round} of {ROUNDS} · Name something in</p>
              <p className="text-xl font-black text-ink capitalize leading-tight">{category.name}</p>
            </div>
            <div className="relative h-16 w-16 shrink-0">
              <svg viewBox="0 0 64 64" className="h-16 w-16 -rotate-90">
                <circle cx="32" cy="32" r="26" fill="none" stroke="currentColor" strokeWidth="6" className="text-white/10" />
                <circle
                  cx="32" cy="32" r="26" fill="none" strokeWidth="6" strokeLinecap="round"
                  strokeDasharray={RING}
                  strokeDashoffset={RING * (1 - (phase === 'playing' ? timeLeft : 0) / ROUND_SECONDS)}
                  className={`transition-all duration-1000 ease-linear ${urgent ? 'text-heart-red' : 'text-heart-green'}`}
                  stroke="currentColor"
                />
              </svg>
              <span className={`absolute inset-0 flex items-center justify-center text-lg font-black ${urgent && phase === 'playing' ? 'text-heart-red ts-pulse' : 'text-ink'}`}>
                {phase === 'playing' ? timeLeft : '✓'}
              </span>
            </div>
          </div>

          {phase === 'playing' && (
            <form onSubmit={submitAnswer} className="space-y-3">
              <input
                autoFocus
                disabled={mine !== null}
                value={draft}
                maxLength={24}
                onChange={(event) => setDraft(event.target.value)}
                className="input-field w-full bg-midnight text-center text-xl font-bold"
                placeholder="First thing that comes to mind..."
              />
              <button disabled={mine !== null || !draft.trim()} className="btn-primary w-full">
                {mine !== null ? (
                  <span className="ts-pulse">Locked in 🔒 waiting for @{opponent?.username}...</span>
                ) : (
                  'Lock it in 🔒'
                )}
              </button>
              <p className="text-center text-[11px] text-muted">
                {theirs !== null && mine === null ? '👀 Your opponent already locked in. Your turn!' : 'No peeking at their answer.'}
              </p>
            </form>
          )}

          {phase === 'reveal' && (
            <div className="space-y-4">
              <div className={`grid grid-cols-2 gap-3 ${lastMatch ? '' : 'ts-shake'}`}>
                <RevealCard label="You" word={mine} match={lastMatch} delay="0s" />
                <RevealCard label={`@${opponent?.username || 'opponent'}`} word={theirs} match={lastMatch} delay=".25s" />
              </div>
              <div className="relative text-center">
                {lastMatch && <Burst />}
                <p className={`ts-pop text-2xl font-black ${lastMatch ? 'text-heart-green' : 'text-muted'}`} style={{ animationDelay: '.5s' }}>
                  {lastMatch ? '✨ Same thought! +1' : 'So close... 😬'}
                </p>
                <p className="text-[11px] text-muted mt-1">
                  {roleRef.current === 'host'
                    ? round >= ROUNDS ? 'Tallying results...' : 'Next round starting...'
                    : 'Next round starting...'}
                </p>
              </div>
            </div>
          )}

          <div className="flex justify-between text-xs text-muted">
            <span>Score <b className="text-ink">{score}</b>/{ROUNDS}</span>
            <span>vs @{opponent?.username}</span>
          </div>
        </div>
      )}

      {phase === 'finished' && (
        <div className="text-center space-y-4 ts-pop">
          <div className="relative">
            <Burst />
            <p className="ts-float text-6xl">{rankFor(score).emoji}</p>
          </div>
          <p className="text-2xl font-black text-ink">{rankFor(score).title}</p>
          <p className="text-sm text-heart-green font-bold">
            {score}/{ROUNDS} matching thoughts with @{opponent?.username}
          </p>
          <div className="flex justify-center gap-2">
            <button type="button" onClick={saveScore} disabled={saved} className="btn-primary !py-2 text-xs">
              {saved ? 'Score saved ✓' : 'Save score'}
            </button>
            <button type="button" onClick={findPlayer} className="btn-ghost !py-2 text-xs">Play again</button>
          </div>
        </div>
      )}

      {phase === 'abandoned' && (
        <div className="text-center space-y-3 py-4">
          <p className="text-4xl">👋</p>
          <p className="text-sm font-bold text-ink">@{opponent?.username} left the match.</p>
          <button type="button" onClick={findPlayer} className="btn-primary !py-2 text-xs">Find another player</button>
        </div>
      )}
    </section>
  )
}

function RevealCard({ label, word, match, delay }) {
  return (
    <div
      className={`ts-pop rounded-2xl border p-4 text-center ${match ? 'border-heart-green/60 bg-heart-green/10' : 'border-white/10 bg-white/5'}`}
      style={{ animationDelay: delay }}
    >
      <p className="text-[10px] uppercase tracking-widest text-muted truncate">{label}</p>
      <p className="mt-2 text-xl font-black text-ink break-words">{word || '—'}</p>
    </div>
  )
}

function Burst() {
  const pieces = ['💖', '✨', '💫', '💕', '⭐', '✨', '💖', '💫']
  return (
    <div className="pointer-events-none absolute left-1/2 top-1/2 h-0 w-0">
      {pieces.map((piece, index) => {
        const angle = (index / pieces.length) * Math.PI * 2
        return (
          <span
            key={index}
            className="ts-burst absolute text-xl"
            style={{ '--x': `${Math.cos(angle) * 90}px`, '--y': `${Math.sin(angle) * 70}px` }}
          >
            {piece}
          </span>
        )
      })}
    </div>
  )
}