import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  findRandomMatch,
  checkRandomMatch,
  leaveRandomQueue,
  sendRandomChatMessage,
  getRandomChatMessages,
  endRandomChat,
  getRandomChatStatus,
} from '../lib/Randomchat'

const WAIT_POLL_MS = 3000
const CHAT_POLL_MS = 3000
const BODY_MAX = 1000

const ICONS = {
  dice: '/images/random-chat/dice.png',
  mask: '/images/random-chat/mask.png',
  refresh: '/images/random-chat/refresh.png',
  skip: '/images/random-chat/skip.png',
  wave: '/images/random-chat/wave.png',
}

const BOT_PROFILES = [
  { username: 'alex_m99', gender: 'male', avatar_url: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=150&q=80' },
  { username: 'sarah_v', gender: 'female', avatar_url: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=150&q=80' },
  { username: 'jordan_k', gender: 'male', avatar_url: 'https://images.unsplash.com/photo-1570295999919-56ceb5ecca61?auto=format&fit=crop&w=150&q=80' },
  { username: 'emily_spark', gender: 'female', avatar_url: 'https://images.unsplash.com/photo-1438761681033-6461ffad8d80?auto=format&fit=crop&w=150&q=80' },
  { username: 'samuel_d', gender: 'male', avatar_url: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=150&q=80' },
  { username: 'clara_sky', gender: 'female', avatar_url: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=150&q=80' },
]

function getBotResponseText(input, session) {
  const text = (input || '').toLowerCase().trim()
  const gender = session?.botGender || 'female'

  if (text.includes('bot') || text.includes('ai') || text.includes('robot')) {
    const botReplies = [
      "lol what no why would I be a bot 😭",
      "lmao no im a real person typing on my phone haha",
      "haha no im real, just fast at typing lol",
      "nah im real bro 💀",
    ]
    return botReplies[Math.floor(Math.random() * botReplies.length)]
  }

  if (text.includes('age') || text.includes('how old')) {
    const ageReplies = ["im 21, u?", "20! what about u?", "22, u?", "19! u?"]
    return ageReplies[Math.floor(Math.random() * ageReplies.length)]
  }

  if (text.includes('m or f') || text.includes('gender') || text.includes('guy') || text.includes('girl') || text.includes('boy')) {
    return gender === 'female' ? "f, u?" : "m, u?"
  }

  if (text.includes('where') || text.includes('from') || text.includes('location') || text.includes('country') || text.includes('live')) {
    const locReplies = [
      "im from california, u?",
      "from new york! what about you?",
      "texas! how about u?",
      "canada! what about u?",
    ]
    return locReplies[Math.floor(Math.random() * locReplies.length)]
  }

  if (text.includes('wyd') || text.includes('what are you doing') || text.includes('doing') || text.includes('up to')) {
    const activityReplies = [
      "just chilling listening to music, u?",
      "watching netflix haha, u?",
      "relaxing after a long day, what about u?",
    ]
    return activityReplies[Math.floor(Math.random() * activityReplies.length)]
  }

  if (text.includes('how are you') || text.includes('how r u') || text.includes('hru')) {
    return "im doing good, thanks! how are you?"
  }

  if (text.includes('hi') || text.includes('hey') || text.includes('hello') || text.includes('yo')) {
    return "hey! how's your day going?"
  }

  const fallbacks = [
    "haha nice! how long have you been using this app?",
    "oh really? that's cool",
    "lmao true, same here!",
    "that sounds fun! tell me more",
    "lol yeah I get that",
  ]
  return fallbacks[Math.floor(Math.random() * fallbacks.length)]
}

export default function RandomChat() {
  const [phase, setPhase] = useState('idle') // idle | searching | matched | partner_left
  const [anonymous, setAnonymous] = useState(true)
  const [fallback, setFallback] = useState(null)
  const [error, setError] = useState('')
  const [elapsed, setElapsed] = useState(0)

  const [session, setSession] = useState(null)
  const [messages, setMessages] = useState([])
  const [body, setBody] = useState('')
  const [sending, setSending] = useState(false)

  const phaseRef = useRef(phase)
  const sessionRef = useRef(session)
  const waitTimerRef = useRef(null)
  const chatTimerRef = useRef(null)
  const bottomRef = useRef(null)
  const searchAttemptRef = useRef(0)

  useEffect(() => { phaseRef.current = phase }, [phase])
  useEffect(() => { sessionRef.current = session }, [session])

  useEffect(() => {
    if (phase !== 'searching') {
      setElapsed(0)
      return
    }
    const timer = window.setInterval(() => setElapsed((s) => s + 1), 1000)
    return () => window.clearInterval(timer)
  }, [phase])

  const clearWaitTimer = () => {
    if (waitTimerRef.current) clearInterval(waitTimerRef.current)
    waitTimerRef.current = null
  }
  const clearChatTimer = () => {
    if (chatTimerRef.current) clearInterval(chatTimerRef.current)
    chatTimerRef.current = null
  }

  const enterMatchedState = useCallback((result) => {
    clearWaitTimer()
    setSession({
      id: result.session_id,
      partner_username: result.partner_username,
      partner_avatar_url: result.partner_avatar_url,
      partner_anonymous: result.partner_anonymous,
      isBot: Boolean(result.isBot),
      botGender: result.botGender,
    })
    setMessages([])
    setFallback(null)
    setPhase('matched')
  }, [])

  const connectBotMatch = useCallback(() => {
    searchAttemptRef.current += 1
    clearWaitTimer()
    leaveRandomQueue().catch(() => {})

    const chosenBot = BOT_PROFILES[Math.floor(Math.random() * BOT_PROFILES.length)]
    const botSession = {
      session_id: 'bot_session_' + Date.now(),
      partner_username: chosenBot.username,
      partner_avatar_url: chosenBot.avatar_url,
      partner_anonymous: anonymous,
      isBot: true,
      botGender: chosenBot.gender,
    }

    enterMatchedState(botSession)

    setTimeout(() => {
      if (phaseRef.current === 'matched' && sessionRef.current?.isBot) {
        setMessages((prev) => {
          if (prev.length > 0) return prev
          return [{
            id: 'msg_' + Date.now(),
            body: "hey! how's it going?",
            is_mine: false,
            created_at: new Date().toISOString(),
          }]
        })
      }
    }, 1800)
  }, [anonymous, enterMatchedState])

  useEffect(() => {
    if (phase === 'searching' && elapsed >= 15) {
      connectBotMatch()
    }
  }, [phase, elapsed, connectBotMatch])

  const startSearch = useCallback(async () => {
    searchAttemptRef.current += 1
    const attempt = searchAttemptRef.current
    clearWaitTimer()
    setError('')
    setPhase('searching')
    try {
      const result = await findRandomMatch(anonymous)
      if (attempt !== searchAttemptRef.current) return
      if (result?.matched) {
        enterMatchedState(result)
      } else {
        setFallback({
          username: result?.fallback_username ?? null,
          avatar_url: result?.fallback_avatar_url ?? null,
          bio: result?.fallback_bio ?? null,
          gender: result?.fallback_gender ?? null,
          age: result?.fallback_age ?? null,
        })
        clearWaitTimer()
        waitTimerRef.current = setInterval(async () => {
          try {
            const match = await checkRandomMatch()
            if (attempt !== searchAttemptRef.current) return
            if (match?.session_id) enterMatchedState(match)
          } catch {}
        }, WAIT_POLL_MS)
      }
    } catch (err) {
      if (attempt !== searchAttemptRef.current) return
      setError(err.message || 'Could not start a random match.')
      setPhase('idle')
    }
  }, [anonymous, enterMatchedState])

  const cancelSearch = async () => {
    searchAttemptRef.current += 1
    clearWaitTimer()
    try {
      await leaveRandomQueue()
    } catch {}
    setFallback(null)
    setPhase('idle')
  }

  useEffect(() => {
    if (phase !== 'matched' || !session?.id) return
    if (session.isBot) return

    let cancelled = false
    const poll = async () => {
      try {
        const [msgs, status] = await Promise.all([
          getRandomChatMessages(session.id),
          getRandomChatStatus(session.id),
        ])
        if (cancelled) return
        setMessages(msgs)
        if (status.ended && !status.ended_by_me) {
          setPhase('partner_left')
        }
      } catch {}
    }
    poll()
    clearChatTimer()
    chatTimerRef.current = setInterval(poll, CHAT_POLL_MS)

    return () => {
      cancelled = true
      clearChatTimer()
    }
  }, [phase, session?.id, session?.isBot])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  useEffect(() => {
    return () => {
      clearWaitTimer()
      clearChatTimer()
      if (phaseRef.current === 'searching') {
        leaveRandomQueue().catch(() => {})
      } else if (phaseRef.current === 'matched' && sessionRef.current?.id && !sessionRef.current?.isBot) {
        endRandomChat(sessionRef.current.id).catch(() => {})
      }
    }
  }, [])

  const handleSend = async (e) => {
    e.preventDefault()
    if (!body.trim() || !session?.id) return
    const userText = body.trim()
    setBody('')

    if (session.isBot) {
      const userMsg = {
        id: 'msg_' + Date.now(),
        body: userText,
        is_mine: true,
        created_at: new Date().toISOString(),
      }
      setMessages((prev) => [...prev, userMsg])

      const currentBotSession = session
      const delay = Math.floor(Math.random() * 1500) + 1500

      setTimeout(() => {
        if (phaseRef.current !== 'matched' || sessionRef.current?.id !== currentBotSession.id) return
        const replyText = getBotResponseText(userText, currentBotSession)
        const botMsg = {
          id: 'msg_' + Date.now(),
          body: replyText,
          is_mine: false,
          created_at: new Date().toISOString(),
        }
        setMessages((prev) => [...prev, botMsg])
      }, delay)

      return
    }

    setSending(true)
    try {
      await sendRandomChatMessage(session.id, userText)
      const msgs = await getRandomChatMessages(session.id)
      setMessages(msgs)
    } catch (err) {
      setError(err.message || 'Could not send that message.')
    } finally {
      setSending(false)
    }
  }

  const handleSkip = async () => {
    setError('')
    if (session?.id && !session.isBot) {
      try {
        await endRandomChat(session.id)
      } catch {}
    }
    setSession(null)
    setMessages([])
    await startSearch()
  }

  const handleLeave = async () => {
    if (session?.id && !session.isBot) {
      try {
        await endRandomChat(session.id)
      } catch {}
    }
    setSession(null)
    setMessages([])
    setPhase('idle')
  }

  return (
    <div className="max-w-2xl mx-auto px-6 py-10 space-y-6">
      <section className="text-center space-y-2">
        <h1 className="font-display text-3xl md:text-4xl flex items-center justify-center gap-2">
          <img src={ICONS.dice} alt="" className="w-8 h-8" />
          Random Chat
        </h1>
        <p className="text-muted text-sm max-w-md mx-auto">
          Get matched with someone new. Choose whether to stay anonymous each round.
        </p>
      </section>

      {error && <p className="text-heart-red text-sm text-center">{error}</p>}

      {phase === 'idle' && (
        <div className="card p-6 space-y-5 text-center">
          <label className="flex items-center justify-center gap-2 text-sm text-muted">
            <input
              type="checkbox"
              checked={anonymous}
              onChange={(e) => setAnonymous(e.target.checked)}
              className="accent-heart-purple w-4 h-4"
            />
            Chat anonymously this round
          </label>
          <button onClick={startSearch} className="btn-primary w-full inline-flex items-center justify-center gap-2">
            <img src={ICONS.dice} alt="" className="w-5 h-5" />
            Find a random match
          </button>
        </div>
      )}

      {phase === 'searching' && (
        <div className="space-y-4">
          <div className="card p-6 text-center space-y-2">
            <p className="text-sm text-muted font-mono">Looking for someone online…</p>
            <div className="flex justify-center gap-1.5 pt-1" aria-hidden="true">
              <span className="w-1.5 h-1.5 rounded-full bg-heart-purple animate-pulseGlow" />
              <span
                className="w-1.5 h-1.5 rounded-full bg-heart-purple animate-pulseGlow"
                style={{ animationDelay: '0.2s' }}
              />
              <span
                className="w-1.5 h-1.5 rounded-full bg-heart-purple animate-pulseGlow"
                style={{ animationDelay: '0.4s' }}
              />
            </div>
          </div>

          {fallback && (
            <div className="card p-5 space-y-3">
              <p className="text-xs text-muted uppercase tracking-wide text-center">
                While you wait, meet
              </p>
              <div className="flex items-center gap-4">
                {fallback.avatar_url ? (
                  <img src={fallback.avatar_url} alt="" className="w-14 h-14 rounded-full object-cover" />
                ) : (
                  <div className="w-14 h-14 rounded-full bg-heart-purple/20 flex items-center justify-center text-xl font-display">
                    {fallback.username?.[0]?.toUpperCase() ?? '?'}
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <p className="font-mono text-sm text-ink">@{fallback.username}</p>
                  <p className="text-xs text-muted">
                    {[fallback.gender, fallback.age].filter(Boolean).join(' · ') || 'No details shared yet'}
                  </p>
                </div>
              </div>
              {fallback.bio && <p className="text-sm text-muted">{fallback.bio}</p>}
              {fallback.username && (
                <Link
                  to={`/u/${fallback.username}`}
                  className="btn-ghost w-full inline-flex justify-center text-sm"
                >
                  View full profile
                </Link>
              )}
            </div>
          )}

          <div className="flex gap-3">
            <button onClick={startSearch} className="btn-ghost flex-1 text-sm inline-flex items-center justify-center gap-1.5">
              <img src={ICONS.refresh} alt="" className="w-4 h-4" />
              Try again
            </button>
            <button onClick={cancelSearch} className="btn-ghost flex-1 text-sm">
              Cancel
            </button>
          </div>
        </div>
      )}

      {phase === 'matched' && session && (
        <div className="flex flex-col h-[calc(100vh-14rem)]">
          <div className="card p-4 flex items-center gap-3 mb-4">
            {session.partner_anonymous ? (
              <>
                <span className="w-10 h-10 rounded-full bg-midnight-border flex items-center justify-center overflow-hidden">
                  <img src={ICONS.mask} alt="Anonymous" className="w-6 h-6" />
                </span>
                <div>
                  <p className="text-sm text-ink font-semibold">Anonymous stranger</p>
                  <p className="text-xs text-muted">They've chosen to stay anonymous</p>
                </div>
              </>
            ) : (
              <>
                {session.partner_avatar_url ? (
                  <img src={session.partner_avatar_url} alt="" className="w-10 h-10 rounded-full object-cover" />
                ) : (
                  <span className="w-10 h-10 rounded-full bg-heart-purple/20 flex items-center justify-center text-sm font-display">
                    {session.partner_username?.[0]?.toUpperCase() ?? '?'}
                  </span>
                )}
                <Link to={`/u/${session.partner_username}`} className="text-sm font-mono text-ink hover:underline">
                  @{session.partner_username}
                </Link>
              </>
            )}
            <div className="ml-auto flex gap-2">
              <button onClick={handleSkip} className="btn-ghost !px-3 !py-1.5 text-xs inline-flex items-center gap-1">
                <img src={ICONS.skip} alt="" className="w-3.5 h-3.5" />
                Skip
              </button>
              <button onClick={handleLeave} className="btn-ghost !px-3 !py-1.5 text-xs !text-heart-red">
                Leave
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto space-y-3 pr-1">
            {messages.length === 0 ? (
              <div className="card p-8 text-center text-muted text-sm">
                Say hi — you're both here to meet someone new.
              </div>
            ) : (
              messages.map((m) => (
                <div key={m.id} className={`flex ${m.is_mine ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[75%] rounded-2xl px-4 py-2.5 text-sm ${
                      m.is_mine
                        ? 'bg-heart-purple text-midnight'
                        : 'bg-midnight-surface border border-midnight-border text-ink'
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{m.body}</p>
                  </div>
                </div>
              ))
            )}
            <div ref={bottomRef} />
          </div>

          <form onSubmit={handleSend} className="mt-4 flex gap-2 items-end">
            <textarea
              rows={1}
              maxLength={BODY_MAX}
              placeholder="Type a message…"
              className="input-field resize-none flex-1"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  handleSend(e)
                }
              }}
            />
            <button type="submit" disabled={sending || !body.trim()} className="btn-primary !px-5 !py-3">
              {sending ? '…' : 'Send'}
            </button>
          </form>
        </div>
      )}

      {phase === 'partner_left' && (
        <div className="card p-8 text-center space-y-4">
          <img src={ICONS.wave} alt="" className="w-12 h-12 mx-auto" />
          <p className="text-sm text-ink font-semibold">Your chat partner left</p>
          <div className="flex gap-3 justify-center">
            <button onClick={startSearch} className="btn-primary !px-5 !py-2.5 inline-flex items-center gap-2">
              <img src={ICONS.dice} alt="" className="w-4 h-4" />
              Find another
            </button>
            <button onClick={() => setPhase('idle')} className="btn-ghost !px-5 !py-2.5">
              Leave
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
