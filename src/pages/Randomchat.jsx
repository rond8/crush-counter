import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  findRandomMatch,
  checkRandomMatch,
  leaveRandomQueue,
  sendRandomChatMessage,
  sendRandomChatReply,
  getRandomChatMessages,
  getRandomChatMessageMeta,
  toggleRandomChatReaction,
  requestRandomChatTopic,
  getRandomChatTopic,
  getRandomChatFlagScore,
  endRandomChat,
  getRandomChatStatus,
  sendRandomChatFlag,
  getGroupMessages,
  sendGroupMessage,
} from '../lib/Randomchat'
import VerifiedBadge from '../components/VerifiedBadge'
import { timeAgo } from '../lib/time'
import { FLAG_TAGS } from '../lib/flags'
import './Randomchat.css'

const WAIT_POLL_MS = 3000
const CHAT_POLL_MS = 3000
const BODY_MAX = 1000
const CHAT_DURATION_SECONDS = 5 * 60

const RANDOM_TOPICS = [
  'What is a small thing that made you smile today?',
  'If you could instantly learn one skill, what would it be?',
  'What song have you had on repeat lately?',
  'What is your ideal lazy-day activity?',
  'Which place would you love to visit next?',
  'What game, show, or movie would you recommend right now?',
]

const GENDERS = [
  { key: 'all', label: 'Everyone', mark: '✦' },
  { key: 'male', label: 'Men', mark: '♂' },
  { key: 'female', label: 'Women', mark: '♀' },
]

const BOT_PROFILES = [
  { username: 'alex_m99', gender: 'male', avatar_url: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=150&q=80' },
  { username: 'sarah_v', gender: 'female', avatar_url: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=150&q=80' },
  { username: 'jordan_k', gender: 'male', avatar_url: 'https://images.unsplash.com/photo-1570295999919-56ceb5ecca61?auto=format&fit=crop&w=150&q=80' },
  { username: 'emily_spark', gender: 'female', avatar_url: 'https://images.unsplash.com/photo-1438761681033-6461ffad8d80?auto=format&fit=crop&w=150&q=80' },
  { username: 'samuel_d', gender: 'male', avatar_url: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=150&q=80' },
  { username: 'clara_sky', gender: 'female', avatar_url: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=150&q=80' },
  { username: 'dylan_22', gender: 'male', avatar_url: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=150&q=80' },
  { username: 'mia_heart', gender: 'female', avatar_url: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=150&q=80' },
]

function getBotForGender(targetGender) {
  let candidates = BOT_PROFILES
  if (targetGender === 'male') {
    candidates = BOT_PROFILES.filter((b) => b.gender === 'male')
  } else if (targetGender === 'female') {
    candidates = BOT_PROFILES.filter((b) => b.gender === 'female')
  }
  return candidates[Math.floor(Math.random() * candidates.length)] || BOT_PROFILES[0]
}

function getBotTopicResponse(topic) {
  const lower = (topic || '').toLowerCase()
  if (lower.includes('skill')) return "i'd probably learn a new language haha. what about you?"
  if (lower.includes('song')) return 'probably something chill lately. got a song you would recommend?'
  if (lower.includes('game') || lower.includes('show') || lower.includes('movie')) return "i'd recommend something fun and easy to get into. what's your top pick?"
  if (lower.includes('place') || lower.includes('visit')) return 'somewhere with good food and a view. where would you go first?'
  return 'probably a small win from the day. what made you smile?'
}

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

  if (text.includes('m or f') || text.includes('gender') || text.includes('guy') || text.includes('girl') || text.includes('boy') || text.includes('female') || text.includes('male')) {
    return gender === 'female' ? "f, u?" : "m, u?"
  }

  if (text.includes('where') || text.includes('from') || text.includes('location') || text.includes('country') || text.includes('live')) {
    const locReplies = [
      "im from california, u?",
      "from new york! what about you?",
      "texas! how about u?",
      "florida! u?",
      "canada! what about u?",
    ]
    return locReplies[Math.floor(Math.random() * locReplies.length)]
  }

  if (text.includes('wyd') || text.includes('what are you doing') || text.includes('doing') || text.includes('up to')) {
    const activityReplies = [
      "just chilling listening to music, u?",
      "watching netflix haha, u?",
      "relaxing after a long day, what about u?",
      "just scrolling on my phone lol",
    ]
    return activityReplies[Math.floor(Math.random() * activityReplies.length)]
  }

  if (text.includes('how are you') || text.includes('how r u') || text.includes('hru') || text.includes('how u doing')) {
    const hruReplies = [
      "im doing good, thanks! how are you?",
      "pretty good! just relaxing. u?",
      "doing well! how's your day going?",
    ]
    return hruReplies[Math.floor(Math.random() * hruReplies.length)]
  }

  if (text.includes('hi') || text.includes('hey') || text.includes('hello') || text.includes('yo') || text.includes('sup') || text.includes('hola')) {
    const hiReplies = [
      "hey! how's your day going?",
      "yo! what's up?",
      "hey there!",
      "hi! nice to meet you",
    ]
    return hiReplies[Math.floor(Math.random() * hiReplies.length)]
  }

  if (text.includes('name') || text.includes('who are you') || text.includes('call you')) {
    if (session?.partner_anonymous) {
      return "prefer to stay anon for now haha, u can call me stranger or whatever! u?"
    }
    return `im ${session?.partner_username?.split('_')[0] || 'alex'}, u?`
  }

  if (text.includes('bye') || text.includes('gtg') || text.includes('see ya') || text.includes('goodnight')) {
    return "cya! was nice talking to u 👋"
  }

  if (text.includes('game') || text.includes('play') || text.includes('music') || text.includes('movie') || text.includes('anime')) {
    return "oh nice! i love gaming and music too. what are your favorite titles?"
  }

  const fallbacks = [
    "haha nice! how long have you been using this app?",
    "oh really? that's cool",
    "lmao true, same here!",
    "that sounds fun! tell me more",
    "wait really?? haha",
    "lol yeah I get that",
    "agree 100%! what else do you like to do?",
    "sweet! so what brought you to random chat today?",
    "nice! so what are your plans for today?",
  ]
  return fallbacks[Math.floor(Math.random() * fallbacks.length)]
}

function ArrowIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12h13m-5.5-5.5L18 12l-5.5 5.5" />
    </svg>
  )
}

function BackIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M15 19l-7-7 7-7" />
    </svg>
  )
}

function SendIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M3.4 20.4l17.45-7.48a1 1 0 000-1.84L3.4 3.6a.993.993 0 00-1.39.91L2 9.12c0 .5.37.93.87.99L17 12 2.87 13.88c-.5.07-.87.5-.87 1l.01 4.61c0 .71.73 1.2 1.39.91z" />
    </svg>
  )
}

function Composer({ body, setBody, sending, onSubmit, placeholder, disabled = false }) {
  return (
    <div className="rc-composer safe-area-bottom">
      <form onSubmit={onSubmit} className="rc-composer-form">
        <div className="rc-composer-field">
          <textarea
            rows={1}
            maxLength={BODY_MAX}
            placeholder={placeholder}
            className="rc-input"
            value={body}
            disabled={disabled}
            onChange={(e) => {
              setBody(e.target.value)
              e.target.style.height = 'auto'
              e.target.style.height = `${Math.min(e.target.scrollHeight, 128)}px`
            }}
          />
        </div>
        <button type="submit" disabled={disabled || sending || !body.trim()} className="rc-send" aria-label="Send message">
          <SendIcon />
        </button>
      </form>
    </div>
  )
}

export default function RandomChat() {
  const [phase, setPhase] = useState('idle') // idle | searching | matched | partner_left | group_chat
  const [anonymous, setAnonymous] = useState(true)
  const [targetGender, setTargetGender] = useState('all') // all | male | female
  const [fallback, setFallback] = useState(null)
  const [error, setError] = useState('')
  const [elapsed, setElapsed] = useState(0)

  const [session, setSession] = useState(null)
  const [messages, setMessages] = useState([])
  const [body, setBody] = useState('')
  const [sending, setSending] = useState(false)
  const [chatRemaining, setChatRemaining] = useState(CHAT_DURATION_SECONDS)
  const [chatTimedOut, setChatTimedOut] = useState(false)
  const [flagChoice, setFlagChoice] = useState(null)
  const [flagBusy, setFlagBusy] = useState(false)
  const [flagNotice, setFlagNotice] = useState('')
  const [flagScore, setFlagScore] = useState(null)
  const [topicBusy, setTopicBusy] = useState(false)
  const [botTyping, setBotTyping] = useState(false)
  const [sharedTopic, setSharedTopic] = useState(null)
  const [messageMeta, setMessageMeta] = useState({})
  const [replyingTo, setReplyingTo] = useState(null)

  const phaseRef = useRef(phase)
  const sessionRef = useRef(session)
  const waitTimerRef = useRef(null)
  const chatTimerRef = useRef(null)
  const bottomRef = useRef(null)
  const searchAttemptRef = useRef(0)

  useEffect(() => {
    try { window.localStorage.removeItem('crush-counter.random-chat-bot-memory.v1') } catch {}
  }, [])

  useEffect(() => { phaseRef.current = phase }, [phase])
  useEffect(() => { sessionRef.current = session }, [session])

  // Queue clock for the searching panel.
  useEffect(() => {
    if (phase !== 'searching') {
      setElapsed(0)
      return
    }
    const timer = window.setInterval(() => setElapsed((s) => s + 1), 1000)
    return () => window.clearInterval(timer)
  }, [phase])

  const clearWaitTimer = () => { if (waitTimerRef.current) clearInterval(waitTimerRef.current); waitTimerRef.current = null }
  const clearChatTimer = () => { if (chatTimerRef.current) clearInterval(chatTimerRef.current); chatTimerRef.current = null }

  const enterMatchedState = useCallback((result) => {
    clearWaitTimer()
    setSession({
      id: result.session_id,
      partner_username: result.partner_username,
      partner_avatar_url: result.partner_avatar_url,
      partner_anonymous: result.partner_anonymous,
      partner_is_verified: result.partner_is_verified,
      isBot: Boolean(result.isBot),
      botGender: result.botGender,
    })
    setMessages([])
    setFallback(null)
    setChatRemaining(CHAT_DURATION_SECONDS)
    setChatTimedOut(false)
    setFlagChoice(null)
    setFlagNotice('')
    setFlagScore(result.isBot ? 50 : null)
    setSharedTopic(null)
    setMessageMeta({})
    setReplyingTo(null)
    setBotTyping(false)
    setPhase('matched')
  }, [])

  const connectBotMatch = useCallback(() => {
    searchAttemptRef.current += 1
    clearWaitTimer()
    leaveRandomQueue().catch(() => {})

    const chosenBot = getBotForGender(targetGender)
    const botSession = {
      session_id: 'bot_session_' + Date.now(),
      partner_username: chosenBot.username,
      partner_avatar_url: chosenBot.avatar_url,
      partner_anonymous: anonymous,
      partner_is_verified: Math.random() > 0.5,
      isBot: true,
      botGender: chosenBot.gender,
    }

    enterMatchedState(botSession)

    setTimeout(() => {
      if (phaseRef.current === 'matched' && sessionRef.current?.isBot) {
        setMessages((prev) => {
          if (prev.length > 0) return prev
          const greetings = [
            "hey! how's it going?",
            "hi! nice to meet you",
            "hey there! bored too?",
            "hello! what are you up to?",
            "hey! 👋",
          ]
          const greeting = greetings[Math.floor(Math.random() * greetings.length)]
          return [{
            id: 'msg_' + Date.now(),
            body: greeting,
            is_mine: false,
            created_at: new Date().toISOString(),
          }]
        })
      }
    }, 1800)
  }, [anonymous, targetGender, enterMatchedState])

  // Trigger bot match if queue wait time reaches 15 seconds
  useEffect(() => {
    if (phase === 'searching' && elapsed >= 15) {
      connectBotMatch()
    }
  }, [phase, elapsed, connectBotMatch])

  const startSearch = useCallback(async () => {
    const attempt = ++searchAttemptRef.current
    clearWaitTimer()
    setSession(null)
    setMessages([])
    setError('')
    setPhase('searching')
    try {
      const result = await findRandomMatch(anonymous, targetGender)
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
          is_verified: result?.fallback_is_verified ?? false,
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
  }, [anonymous, targetGender, enterMatchedState])

  const cancelSearch = async () => {
    searchAttemptRef.current += 1
    clearWaitTimer()
    try { await leaveRandomQueue() } catch {}
    setFallback(null)
    setError('')
    setPhase('idle')
  }

  useEffect(() => {
    if (phase !== 'matched' || !session?.id) return
    if (session.isBot) return
    let cancelled = false
    const poll = async () => {
      try {
        const [msgs, status, topic, meta, score] = await Promise.all([
          getRandomChatMessages(session.id),
          getRandomChatStatus(session.id),
          getRandomChatTopic(session.id).catch(() => null),
          getRandomChatMessageMeta(session.id).catch(() => []),
          getRandomChatFlagScore(session.id).catch(() => null),
        ])
        if (cancelled) return
        setSharedTopic(topic || null)
        if (score?.score != null) setFlagScore(score.score)
        const nextMeta = Object.fromEntries(meta.map((row) => [row.message_id, row]))
        setMessageMeta(nextMeta)
        setMessages(msgs.map((message) => ({
          ...message,
          reply_to_id: message.reply_to_id || nextMeta[message.id]?.reply_to_id || null,
        })))
        if (status.ended && !status.ended_by_me) setPhase('partner_left')
      } catch {}
    }
    poll()
    clearChatTimer()
    chatTimerRef.current = setInterval(poll, CHAT_POLL_MS)
    return () => { cancelled = true; clearChatTimer(); }
  }, [phase, session?.id, session?.isBot])

  useEffect(() => {
    if (phase !== 'matched' || !session?.id || chatTimedOut) return
    const timer = window.setInterval(() => {
      setChatRemaining((remaining) => {
        if (remaining <= 1) {
          setChatTimedOut(true)
          return 0
        }
        return remaining - 1
      })
    }, 1000)
    return () => window.clearInterval(timer)
  }, [phase, session?.id, chatTimedOut])

  // Poll for Group Chat
  useEffect(() => {
    if (phase !== 'group_chat') return
    let cancelled = false
    const pollGroup = async () => {
      try {
        const msgs = await getGroupMessages()
        if (cancelled) return
        setMessages([...msgs].reverse())
      } catch {}
    }
    pollGroup()
    const timer = setInterval(pollGroup, CHAT_POLL_MS)
    return () => { cancelled = true; clearInterval(timer); }
  }, [phase])

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages])

  useEffect(() => {
    return () => {
      clearWaitTimer(); clearChatTimer();
      if (phaseRef.current === 'searching') leaveRandomQueue().catch(() => {})
      else if (phaseRef.current === 'matched' && sessionRef.current?.id && !sessionRef.current?.isBot) endRandomChat(sessionRef.current.id).catch(() => {})
    }
  }, [])

  const handleSend = async (e) => {
    e.preventDefault()
    if (!body.trim()) return
    setError('')

    if (phase === 'group_chat') {
      setSending(true)
      try {
        await sendGroupMessage(body)
        setBody('')
        const msgs = await getGroupMessages()
        setMessages([...msgs].reverse())
      } catch (err) { setError(err.message) }
      finally { setSending(false) }
      return
    }

    if (!session?.id) return
    const userText = body.trim()
    setBody('')

    if (session.isBot) {
      const userMsg = {
        id: 'msg_' + Date.now(),
        body: userText,
        is_mine: true,
        reply_to_id: replyingTo?.id ?? null,
        created_at: new Date().toISOString(),
      }
      setMessages((prev) => [...prev, userMsg])
      setReplyingTo(null)

      const currentBotSession = session
      const delay = Math.floor(Math.random() * 1500) + 1500
      setBotTyping(true)

      setTimeout(() => {
        if (phaseRef.current !== 'matched' || sessionRef.current?.id !== currentBotSession.id) {
          setBotTyping(false)
          return
        }
        const replyText = getBotResponseText(userText, currentBotSession)
        const botMsg = {
          id: 'msg_' + Date.now(),
          body: replyText,
          is_mine: false,
          created_at: new Date().toISOString(),
        }
        setMessages((prev) => [...prev, botMsg])
        setBotTyping(false)
      }, delay)

      return
    }

    setSending(true)
    try {
      if (replyingTo?.id) await sendRandomChatReply(session.id, userText, replyingTo.id)
      else await sendRandomChatMessage(session.id, userText)
      setReplyingTo(null)
      const msgs = await getRandomChatMessages(session.id)
      setMessages(msgs)
    } catch (err) { setError(err.message) }
    finally { setSending(false) }
  }

  const handleSkip = async () => {
    if (session?.id && !session.isBot) try { await endRandomChat(session.id) } catch {}
    setSession(null); setMessages([]); await startSearch()
  }

  const handleContinueChat = () => {
    setChatRemaining(CHAT_DURATION_SECONDS)
    setChatTimedOut(false)
  }

  const handleFlag = async (type, tag) => {
    if (!session?.id || flagBusy) return
    setFlagBusy(true)
    setFlagNotice('')
    try {
      if (session.isBot) {
        const delta = Math.floor(Math.random() * 5) + 2
        setFlagScore((current) => Math.max(0, Math.min(100, (current ?? 50) + (type === 'green' ? delta : -delta))))
        setFlagNotice(`${type === 'green' ? 'Green' : 'Red'} flag added for fun.`)
      } else {
        const result = await sendRandomChatFlag(session.id, type, tag)
        if (result?.new_score != null) setFlagScore(result.new_score)
        setFlagNotice(`${type === 'green' ? 'Green' : 'Red'} flag sent anonymously.`)
      }
      setFlagChoice(null)
    } catch (err) {
      setFlagNotice(err.message || 'Could not send that flag.')
    } finally {
      setFlagBusy(false)
    }
  }

  const handleRandomTopic = async () => {
    if (!session?.id || chatTimedOut || topicBusy) return
    setTopicBusy(true)
    setError('')
    try {
      if (session.isBot) {
        const topic = RANDOM_TOPICS[Math.floor(Math.random() * RANDOM_TOPICS.length)]
        setSharedTopic({ id: 'topic_' + Date.now(), topic })
        setBotTyping(true)
        window.setTimeout(() => {
          if (phaseRef.current !== 'matched' || sessionRef.current?.id !== session.id) {
            setBotTyping(false)
            return
          }
          setMessages((prev) => [...prev, {
            id: 'topic-answer_' + Date.now(),
            body: getBotTopicResponse(topic),
            is_mine: false,
            created_at: new Date().toISOString(),
          }])
          setBotTyping(false)
        }, 1100)
      } else {
        setSharedTopic(await requestRandomChatTopic(session.id))
      }
    } catch (err) {
      setError(err.message || 'Could not suggest a topic.')
    } finally {
      setTopicBusy(false)
    }
  }

  const handleReact = async (messageId, reaction) => {
    if (!session?.id || session.isBot) return
    try {
      await toggleRandomChatReaction(session.id, messageId, reaction)
      const meta = await getRandomChatMessageMeta(session.id)
      setMessageMeta(Object.fromEntries(meta.map((row) => [row.message_id, row])))
    } catch (err) { setError(err.message || 'Could not react to that message.') }
  }

  const handleLeave = async () => {
    if (session?.id && !session.isBot) try { await endRandomChat(session.id) } catch {}
    setSession(null); setMessages([]); setPhase('idle')
  }

  const leaveGroup = () => {
    setMessages([])
    setError('')
    setPhase('idle')
  }

  if (phase === 'group_chat') {
    return (
      <div className="rc-chat">
        <header className="rc-chat-head safe-area-top">
          <div className="rc-chat-id">
            <button onClick={leaveGroup} className="rc-back" aria-label="Back to lobby">
              <BackIcon />
            </button>
            <span className="rc-chat-avatar rc-chat-avatar--group" aria-hidden="true">💬</span>
            <div className="rc-chat-names">
              <h1>Group room</h1>
              <p><i className="rc-online" aria-hidden="true" /> Public · everyone welcome</p>
            </div>
          </div>
          <button onClick={leaveGroup} className="rc-btn rc-btn--ghost rc-btn--sm">
            Leave room
          </button>
        </header>

        <div className="rc-thread">
          {messages.length === 0 ? (
            <div className="rc-empty">
              <span className="rc-empty-icon" aria-hidden="true">💬</span>
              <p className="rc-empty-title">Welcome to the group room</p>
              <p className="rc-empty-copy">Be the first to say something to everyone.</p>
            </div>
          ) : (
            <div className="rc-messages">
              {messages.map((m) => (
                <div key={m.id} className={`rc-row${m.is_mine ? ' is-mine' : ''}`}>
                  {!m.is_mine && (
                    <Link to={`/u/${m.sender_username}`} className="rc-row-avatar">
                      {m.sender_username?.[0]?.toUpperCase()}
                    </Link>
                  )}
                  <div className="rc-row-body">
                    {!m.is_mine && (
                      <span className="rc-row-name">@{m.sender_username}</span>
                    )}
                    <div className="rc-bubble">
                      <p>{m.body}</p>
                    </div>
                    <span className="rc-row-time">{timeAgo(m.created_at)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        <Composer body={body} setBody={setBody} sending={sending} onSubmit={handleSend} placeholder="Message the group…" />
      </div>
    )
  }

  if (phase === 'matched' && session) {
    return (
      <div className="rc-chat">
        <header className="rc-chat-head safe-area-top">
          <div className="rc-chat-id">
            <button onClick={handleLeave} className="rc-back" aria-label="Leave the chat">
              <BackIcon />
            </button>

            <span className="rc-avatar-wrap">
              {session.partner_anonymous ? (
                <span className="rc-chat-avatar rc-chat-avatar--anon" aria-hidden="true">🕵️</span>
              ) : session.partner_avatar_url ? (
                <img className="rc-chat-avatar" src={session.partner_avatar_url} alt="" loading="lazy" />
              ) : (
                <Link to={`/u/${session.partner_username}`} className="rc-chat-avatar rc-chat-avatar--initial">
                  {session.partner_username[0].toUpperCase()}
                </Link>
              )}
              <i className="rc-online-dot" aria-hidden="true" />
            </span>

            <div className="rc-chat-names">
              {session.partner_anonymous ? (
                <h1>Stranger</h1>
              ) : (
                <Link to={`/u/${session.partner_username}`} className="rc-chat-name">
                  @{session.partner_username}
                  {session.partner_is_verified && <VerifiedBadge verified={session.partner_is_verified} />}
                </Link>
              )}
              <p>Random match · private{session.isBot ? ' · AI assistant' : ''}</p>
            </div>
          </div>

          <button onClick={handleSkip} className="rc-btn rc-btn--gold rc-btn--sm">
            Skip round
          </button>
        </header>

        <div className="rc-chat-tools">
          <span className={`rc-chat-timer${chatRemaining <= 30 ? ' is-warning' : ''}`}>
            {chatTimedOut ? 'Time is up' : `⏱ ${Math.floor(chatRemaining / 60)}:${String(chatRemaining % 60).padStart(2, '0')}`}
          </span>
          <button type="button" className="rc-chat-tool rc-topic-button" onClick={handleRandomTopic} disabled={chatTimedOut || topicBusy}>
            {topicBusy ? 'Choosing…' : '🎲 Random topic'}
          </button>
          <span className="rc-flag-score" title="The other participant's current Living Flag score">
            {flagScore == null ? 'Flag score loading…' : `💚 ${flagScore}% Green`}
          </span>
          <div className="rc-observation">
              <button type="button" className="rc-chat-tool rc-flag-button rc-flag-button--green" onClick={() => setFlagChoice(flagChoice === 'green' ? null : 'green')}>
                🟢 Green flag
              </button>
              <button type="button" className="rc-chat-tool rc-flag-button rc-flag-button--red" onClick={() => setFlagChoice(flagChoice === 'red' ? null : 'red')}>
                🚩 Red flag
              </button>
              {flagChoice && (
                <div className={`rc-flag-menu rc-flag-menu--${flagChoice}`}>
                  <p>What did you observe?</p>
                  {FLAG_TAGS[flagChoice].map((tag) => (
                    <button key={tag.id} type="button" onClick={() => handleFlag(flagChoice, tag.id)} disabled={flagBusy}>
                      {tag.emoji} {tag.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          {flagNotice && <span className="rc-flag-notice" role="status">{flagNotice}</span>}
        </div>

        <div className="rc-thread">
          {sharedTopic && (
            <div className="rc-shared-topic">
              <span className="rc-shared-topic-label">🎲 Shared topic · both answer</span>
              <p>{sharedTopic.topic}</p>
            </div>
          )}
          {messages.length === 0 ? (
            <div className="rc-empty">
              <span className="rc-empty-icon rc-empty-icon--die" aria-hidden="true">🎲</span>
              <p className="rc-empty-title">
                Matched with {session.partner_anonymous ? 'a stranger' : `@${session.partner_username}`}!
              </p>
              <p className="rc-empty-copy">Say hi — you both landed on the same table.</p>
            </div>
          ) : (
            <div className="rc-messages rc-messages--dm">
              {messages.map((m) => (
                <div key={m.id} className={`rc-dm-row${m.is_mine ? ' is-mine' : ''}`}>
                  {m.reply_to_id && (
                    <div className="rc-reply-preview">Replying to a previous message</div>
                  )}
                  <div className="rc-bubble">
                    <p>{m.body}</p>
                  </div>
                  <span className="rc-row-time">{timeAgo(m.created_at)}</span>
                  <div className="rc-message-actions">
                    <button type="button" onClick={() => setReplyingTo(m)}>↩ Reply</button>
                    {!session.isBot && (
                      <button type="button" onClick={() => handleReact(m.id, '❤️')}>
                        ❤️ {messageMeta[m.id]?.reaction_counts?.['❤️'] || ''}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
          {session.isBot && botTyping && (
            <div className="rc-bot-typing" role="status" aria-label="AI assistant is typing">
              <span className="rc-typing-dots"><i /><i /><i /></span>
              <span>AI assistant is typing…</span>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {replyingTo && (
          <div className="rc-replying-bar">
            <span>Replying to: {replyingTo.body}</span>
            <button type="button" onClick={() => setReplyingTo(null)} aria-label="Cancel reply">×</button>
          </div>
        )}
        <Composer body={body} setBody={setBody} sending={sending} onSubmit={handleSend} placeholder={sharedTopic ? 'Answer the shared topic…' : 'Say something…'} disabled={chatTimedOut} />
        {chatTimedOut && (
          <div className="rc-timeout-backdrop" role="dialog" aria-modal="true" aria-labelledby="rc-timeout-title">
            <div className="rc-timeout-card">
              <span className="rc-timeout-icon">⏳</span>
              <h2 id="rc-timeout-title">Your round is over</h2>
              <p>Would you like to keep talking with this person?</p>
              <div className="rc-timeout-actions">
                <button type="button" className="rc-btn rc-btn--gold" onClick={handleContinueChat}>Continue chatting</button>
                <button type="button" className="rc-btn rc-btn--ghost" onClick={handleSkip}>Find another match</button>
                <button type="button" className="rc-btn rc-btn--ghost" onClick={handleLeave}>Leave chat</button>
              </div>
            </div>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="rc-page">
      <div className="rc-atmosphere" aria-hidden="true">
        <span className="rc-glow rc-glow--1" />
        <span className="rc-glow rc-glow--2" />
        <span className="rc-glow rc-glow--3" />
        <span className="rc-grid" />
      </div>

      <div className="rc-inner">
        <header className="rc-head">
          <p className="rc-kicker">
            <span className="rc-kicker-dot" aria-hidden="true" />
            Crush Counter · Roulette
          </p>
          <h1 className="rc-title">
            Random <em>Chat</em>
          </h1>
          <p className="rc-lede">
            One tap, one stranger, one conversation. No profiles to swipe, no small talk to
            schedule — just roll the dice.
          </p>
          <div className="rc-badges">
            <span>Instant match</span>
            <span>Anonymous optional</span>
            <span>Public group room</span>
          </div>
        </header>

        {phase === 'idle' && (
          <section className="rc-lobby">
            <div className="rc-config">
              <div className="rc-config-block">
                <p className="rc-label">Who do you want to meet?</p>
                <div className="rc-segment" role="group" aria-label="Match preference">
                  {GENDERS.map((g) => (
                    <button
                      key={g.key}
                      type="button"
                      onClick={() => setTargetGender(g.key)}
                      aria-pressed={targetGender === g.key}
                      className={`rc-segment-btn${targetGender === g.key ? ' is-active' : ''}`}
                    >
                      <span aria-hidden="true">{g.mark}</span>
                      {g.label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="rc-toggle">
                <span className="rc-toggle-copy">
                  <b>Stay anonymous</b>
                  <span>Hide your details while you chat.</span>
                </span>
                <input
                  type="checkbox"
                  checked={anonymous}
                  onChange={(e) => setAnonymous(e.target.checked)}
                  className="rc-toggle-input"
                />
                <span className="rc-switch" aria-hidden="true"><i /></span>
              </label>

              <button type="button" onClick={startSearch} className="rc-start">
                <span className="rc-start-mark" aria-hidden="true">⚄</span>
                <span>Start matching</span>
                <ArrowIcon />
              </button>

              <p className="rc-note">
                Matches refresh every three seconds. You can cancel any time before the dice land.
              </p>

              {error && <p className="rc-error">{error}</p>}
            </div>

            <aside className="rc-group">
              <p className="rc-kicker">No waiting room</p>
              <h2>Group room</h2>
              <p className="rc-group-copy">
                Not feeling one-on-one? Drop into the public room and talk to whoever is around.
              </p>
              <div className="rc-group-art" aria-hidden="true">
                <span>💬</span>
                <i>🎲</i>
                <i>💜</i>
              </div>
              <button
                type="button"
                onClick={() => { setMessages([]); setPhase('group_chat') }}
                className="rc-btn rc-btn--ghost"
              >
                Join group chat
                <ArrowIcon />
              </button>
            </aside>
          </section>
        )}

        {phase === 'searching' && (
          <section className="rc-search">
            <div className="rc-search-visual" aria-hidden="true">
              <span className="rc-search-ring" />
              <span className="rc-search-ring rc-search-ring--late" />
              <span className="rc-search-die">🎲</span>
            </div>

            <p className="rc-search-title">Looking for someone…</p>
            <p className="rc-search-sub">
              {elapsed < 60
                ? `${elapsed}s in the queue`
                : `${Math.floor(elapsed / 60)}m ${elapsed % 60}s in the queue`}
              <span aria-hidden="true"> · </span>
              private, one-on-one
            </p>
            <button type="button" onClick={cancelSearch} className="rc-btn rc-btn--ghost">
              Cancel search
            </button>
          </section>
        )}

        {phase === 'searching' && fallback && fallback.username && (
          <section className="rc-fallback">
            <p className="rc-label">While you wait, say hi to</p>
            <div className="rc-fallback-row">
              {fallback.avatar_url ? (
                <img src={fallback.avatar_url} alt="" className="rc-fallback-avatar" loading="lazy" />
              ) : (
                <span className="rc-fallback-avatar rc-fallback-avatar--initial">
                  {fallback.username[0].toUpperCase()}
                </span>
              )}
              <div className="rc-fallback-copy">
                <Link to={`/u/${fallback.username}`} className="rc-fallback-name">
                  @{fallback.username}
                  {fallback.is_verified && <VerifiedBadge verified={fallback.is_verified} />}
                </Link>
                <p>{fallback.bio || 'No bio shared yet.'}</p>
              </div>
              <Link to={`/u/${fallback.username}`} className="rc-btn rc-btn--ghost rc-btn--sm">
                View
              </Link>
            </div>
          </section>
        )}

        {phase === 'partner_left' && (
          <section className="rc-left">
            <span className="rc-left-icon" aria-hidden="true">🚪</span>
            <h2>They left the chat.</h2>
            <p>No hard feelings — the dice are still warm. Roll again?</p>
            <div className="rc-left-actions">
              <button type="button" onClick={startSearch} className="rc-btn rc-btn--gold">
                Find another match
                <ArrowIcon />
              </button>
              <button type="button" onClick={() => setPhase('idle')} className="rc-btn rc-btn--ghost">
                Back to lobby
              </button>
            </div>
          </section>
        )}

        <p className="rc-safety">
          Be kind — the person on the other side is real. Harassment ends the chat.
        </p>
      </div>
    </div>
  )
}
