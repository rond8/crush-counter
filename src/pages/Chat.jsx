import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useParams } from 'react-router-dom'
import { isMutualMatch, sendDirectMessage, getConversation } from '../lib/directMessages'
import { getRelationshipStatus, getFriendLevel } from '../lib/friends'
import { supabase } from '../supabaseClient'
import './Chat.css'

const BODY_MAX = 1000
const CHAT_POLL_MS = 3000

const OPENERS = [
  'Hey! Your profile made me smile 😊',
  'Okay, important question: coffee or tea?',
  "What's been the best part of your week?",
]

const EMOJIS = ['❤️', '😊', '😍', '😂', '🔥', '🥺', '✨', '👀', '🌙', '🍀']

function startOfDay(value) {
  const date = new Date(value)
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

function formatStamp(value) {
  const date = new Date(value)
  const diff = Math.round((startOfDay(new Date()) - startOfDay(date)) / 86400000)
  const day = diff === 0 ? 'Today' : diff === 1 ? 'Yesterday' : date.toLocaleDateString([], { month: 'short', day: 'numeric' })
  const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  return { day, time }
}

function useMediaQuery(query) {
  const [matches, setMatches] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(query).matches
      : true,
  )

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined
    const mql = window.matchMedia(query)
    const onChange = () => setMatches(mql.matches)
    onChange()
    mql.addEventListener('change', onChange)
    return () => mql.removeEventListener('change', onChange)
  }, [query])

  return matches
}

function ChevronLeft() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m15 18-6-6 6-6" />
    </svg>
  )
}

function UserIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
    </svg>
  )
}

function SmileIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M8.5 14.5s1.2 2 3.5 2 3.5-2 3.5-2" />
      <path d="M9 9.5h.01M15 9.5h.01" strokeWidth="2.6" />
    </svg>
  )
}

function SendIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M3.4 20.4 21 12 3.4 3.6 3.4 10l12.6 2-12.6 2z" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m5 13 4 4L19 7" />
    </svg>
  )
}

export default function Chat() {
  const { username } = useParams()
  const isDesktop = useMediaQuery('(min-width: 1024px)')

  const [allowed, setAllowed] = useState(null)
  const [peer, setPeer] = useState(null)
  const [messages, setMessages] = useState([])
  const [loading, setLoading] = useState(true)
  const [relationship, setRelationship] = useState({ status: 'none', points: 0 })

  const [body, setBody] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [emojiOpen, setEmojiOpen] = useState(false)
  const [avatarBroken, setAvatarBroken] = useState(false)

  const bottomRef = useRef(null)
  const textareaRef = useRef(null)
  const conversationRequestRef = useRef(0)

  const refreshConversation = useCallback(async () => {
    const requestId = ++conversationRequestRef.current
    const convo = await getConversation(username)
    if (requestId !== conversationRequestRef.current) return
    setMessages((current) => {
      if (current.length === convo.length && current.every((item, index) => item.id === convo[index]?.id)) return current
      return convo
    })
  }, [username])

  const refresh = useCallback(async () => {
    try {
      const { data: targetProfile } = await supabase
        .from('profiles')
        .select('id, username, display_name, avatar_url')
        .eq('username', username.toLowerCase())
        .maybeSingle()

      setPeer(targetProfile ?? null)

      let currentRelStatus = 'none'
      if (targetProfile) {
        const rel = await getRelationshipStatus(targetProfile.id)
        setRelationship(rel)
        currentRelStatus = rel.status
      }

      const mutual = await isMutualMatch(username)
      const canChat = mutual || currentRelStatus === 'friends'
      setAllowed(canChat)

      if (canChat) await refreshConversation()
    } catch (err) {
      console.error('Refresh error:', err)
      setError(err.message || 'Could not load this conversation.')
      setAllowed(false)
    }
  }, [refreshConversation, username])

  useEffect(() => {
    setLoading(true)
    refresh().finally(() => setLoading(false))
  }, [refresh])

  useEffect(() => {
    if (!allowed) return undefined
    const poll = () => refreshConversation().catch(() => {})
    const timer = window.setInterval(poll, CHAT_POLL_MS)
    return () => {
      window.clearInterval(timer)
      conversationRequestRef.current += 1
    }
  }, [allowed, refreshConversation])

  useEffect(() => {
    setAvatarBroken(false)
    setBody('')
    setError('')
    setEmojiOpen(false)
  }, [username])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages])

  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    if (body) el.style.height = `${Math.min(el.scrollHeight, 132)}px`
  }, [body])

  const handleSend = async (e) => {
    e.preventDefault()
    setError('')
    if (!body.trim() || sending) return

    setSending(true)
    try {
      await sendDirectMessage(username, body)
      setBody('')
      setEmojiOpen(false)
      await refreshConversation()
    } catch (err) {
      setError(err.message || 'Could not send that message.')
    } finally {
      setSending(false)
    }
  }

  const insertEmoji = (emoji) => {
    setBody((prev) => (prev + emoji).slice(0, BODY_MAX))
    setEmojiOpen(false)
    textareaRef.current?.focus()
  }

  const applyOpener = (text) => {
    setBody(text)
    textareaRef.current?.focus()
  }

  const friend = relationship.status === 'friends' ? getFriendLevel(relationship.points) : null
  const displayName = peer?.display_name?.trim() || username
  const initials = (displayName || username).slice(0, 2).toUpperCase()
  const lastMineIndex = messages.reduce((last, message, index) => (message.is_mine ? index : last), -1)

  if (loading) {
    return (
      <div className="chat-loading">
        <span className="chat-loading-orb" aria-hidden="true">♥</span>
        <p>Opening your conversation…</p>
      </div>
    )
  }

  if (!allowed) {
    return (
      <div className="chat-gate">
        <div className="chat-gate-card">
          <span className="chat-gate-art" aria-hidden="true">🔒</span>
          <p className="chat-gate-kicker">Private by design</p>
          <h1>Chats need a mutual match</h1>
          <p>
            This conversation is reserved for mutual matches and friends. Send a heart or a friend
            request to @{username} to unlock it.
          </p>
          <Link to="/dashboard" className="chat-gate-primary">Back to dashboard</Link>
          <Link to={`/u/${username}`} className="chat-gate-secondary">View @{username}'s profile</Link>
        </div>
      </div>
    )
  }

  const shell = (
    <div className={`chat-shell ${isDesktop ? 'is-docked' : 'is-fullscreen'}`}>
      <header className="chat-header">
        <Link to="/messages" className="chat-icon-btn" aria-label="Back to messages">
          <ChevronLeft />
        </Link>

        <Link to={`/u/${username}`} className="chat-person">
          <span className="chat-avatar">
            {peer?.avatar_url && !avatarBroken ? (
              <img src={peer.avatar_url} alt="" onError={() => setAvatarBroken(true)} />
            ) : (
              <span className="chat-avatar-initials">{initials}</span>
            )}
            <span
              className={`chat-avatar-badge${friend ? '' : ' is-match'}`}
              style={friend ? { backgroundColor: friend.color } : undefined}
              title={friend ? `${friend.label} · Level ${friend.lv}` : 'Mutual match'}
              aria-hidden="true"
            >
              ♥
            </span>
          </span>

          <span className="chat-person-copy">
            <span className="chat-person-name">
              <span className="chat-person-display">{displayName}</span>
              <span className="chat-person-handle">@{username}</span>
            </span>
            <span className="chat-person-meta">
              <span className="chat-meta-dot" style={friend ? { backgroundColor: friend.color } : undefined} />
              {friend ? `${friend.label} · Level ${friend.lv}` : 'Mutual match · Chat unlocked'}
            </span>
          </span>
        </Link>

        <Link to={`/u/${username}`} className="chat-profile-link">
          <UserIcon />
          <span>Profile</span>
        </Link>
      </header>

      <div className="chat-canvas">
        {messages.length === 0 ? (
          <div className="chat-empty">
            <span className="chat-empty-art" aria-hidden="true">♥</span>
            <h2>Say hi to {displayName}</h2>
            <p>You matched — one small message is all it takes to start something.</p>
            <div className="chat-openers">
              {OPENERS.map((opener) => (
                <button key={opener} type="button" className="chat-opener" onClick={() => applyOpener(opener)}>
                  {opener}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="chat-thread">
            {messages.map((message, index) => {
              const prev = messages[index - 1]
              const next = messages[index + 1]
              const time = new Date(message.created_at).getTime()
              const prevTime = prev ? new Date(prev.created_at).getTime() : 0
              const dayChanged = !prev || startOfDay(message.created_at) !== startOfDay(prev.created_at)
              const showStamp = dayChanged || time - prevTime > 5 * 60 * 1000
              const bottomGap = !next || new Date(next.created_at).getTime() - time > 5 * 60 * 1000
              const isTail = !next || next.is_mine !== message.is_mine || bottomGap
              const startsGroup = showStamp || (prev && prev.is_mine !== message.is_mine)
              const stamp = showStamp ? formatStamp(message.created_at) : null

              return (
                <div
                  key={message.id}
                  className={`chat-row${message.is_mine ? ' is-mine' : ''}${startsGroup ? ' starts-group' : ''}`}
                >
                  {stamp && (
                    <span className="chat-stamp">
                      {stamp.day}
                      <b>{stamp.time}</b>
                    </span>
                  )}

                  <div
                    className={`chat-bubble ${message.is_mine ? 'is-mine' : 'is-theirs'}${isTail ? ' is-tail' : ''}`}
                  >
                    <p>{message.body}</p>
                  </div>

                  {message.is_mine && index === lastMineIndex && (
                    <span className="chat-sent">
                      Sent
                      <CheckIcon />
                    </span>
                  )}
                </div>
              )
            })}
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <div className="chat-composer-wrap">
        <form className="chat-composer" onSubmit={handleSend}>
          {emojiOpen && (
            <div className="chat-emoji-tray" role="group" aria-label="Quick emoji">
              {EMOJIS.map((emoji) => (
                <button key={emoji} type="button" onClick={() => insertEmoji(emoji)} aria-label={`Add ${emoji}`}>
                  {emoji}
                </button>
              ))}
            </div>
          )}

          <div className="chat-input-row">
            <button
              type="button"
              className={`chat-emoji-btn${emojiOpen ? ' is-active' : ''}`}
              onClick={() => setEmojiOpen((open) => !open)}
              aria-label="Add an emoji"
              aria-expanded={emojiOpen}
            >
              <SmileIcon />
            </button>

            <textarea
              ref={textareaRef}
              rows={1}
              maxLength={BODY_MAX}
              value={body}
              onChange={(event) => setBody(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault()
                  handleSend(event)
                }
              }}
              placeholder={`Message @${username}…`}
              aria-label={`Message @${username}`}
              className="chat-input"
            />

            <button
              type="submit"
              className="chat-send"
              disabled={sending || !body.trim()}
              aria-label={sending ? 'Sending message' : 'Send message'}
            >
              <SendIcon />
            </button>
          </div>

          <div className="chat-composer-foot">
            <span className="chat-hint">Enter to send · Shift + Enter for a new line</span>
            <span className={`chat-count${body.length > BODY_MAX * 0.9 ? ' is-near' : ''}`}>
              {body.length > 0 ? `${body.length} / ${BODY_MAX}` : ''}
            </span>
          </div>
        </form>

        {error && <p className="chat-error" role="alert">{error}</p>}
      </div>
    </div>
  )

  return isDesktop ? shell : createPortal(shell, document.body)
}
