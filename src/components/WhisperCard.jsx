import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { getWhispers, likeWhisper, repostWhisper } from '../lib/whispers'
import { timeAgo } from '../lib/time'
import { supabase } from '../supabaseClient'

// Renders whisper text: http(s) links become anchors (GIFs become inline
// images), #hashtags become tappable chips that filter the feed by tag,
// and @usernames become links to the profile.
export function RichWhisperText({ text, className = '', onTagClick }) {
  const parts = (text || '').split(/(https?:\/\/[^\s]+|#[^\s#]+|@[a-zA-Z0-9_]{3,20})/gi)
  return <p className={className}>{parts.map((part, index) => {
    if (!part) return null
    if (/^https?:\/\//i.test(part)) {
      let urlText = part
      let trailing = ''
      while (/[.,!?;:)\]]$/.test(urlText)) {
        trailing = urlText.slice(-1) + trailing
        urlText = urlText.slice(0, -1)
      }
      let isGif = false
      try { isGif = new URL(urlText).pathname.toLowerCase().endsWith('.gif') } catch {}
      if (isGif) {
        let isGiphy = false
        try { isGiphy = new URL(urlText).hostname.endsWith('giphy.com') } catch {}
        return <span key={index}>
          <a href={urlText} target="_blank" rel="noopener noreferrer" className="mt-2 block w-fit max-w-full overflow-hidden rounded-xl">
            <img src={urlText} alt="GIF attached to whisper" loading="lazy" className="max-h-72 max-w-full rounded-xl object-contain" />
          </a>
          {isGiphy && <span className="text-[9px] font-bold text-muted">Via GIPHY</span>}
          {trailing}
        </span>
      }
      return <span key={index}><a href={urlText} target="_blank" rel="noopener noreferrer" className="break-all text-heart-purple underline underline-offset-2">{urlText}</a>{trailing}</span>
    }
    if (/^@/.test(part)) {
      const handle = part.slice(1)
      return (
        <Link key={index} to={`/u/${handle}`} className="font-black text-heart-purple hover:underline" aria-label={`Open ${handle}'s profile`}>
          {part}
        </Link>
      )
    }
    const tagMatch = part.match(/^#([^\s#]+)/)
    if (tagMatch) {
      const tag = tagMatch[1].toLowerCase().replace(/[.,!?;:)\]]+$/, '')
      if (tag) {
        return onTagClick ? (
          <button key={index} type="button" onClick={() => onTagClick(tag)} className="font-black text-heart-purple hover:underline" aria-label={`View whispers tagged #${tag}`}>
            {part}
          </button>
        ) : (
          <span key={index} className="font-black text-heart-purple">{part}</span>
        )
      }
    }
    return <span key={index}>{part}</span>
  })}</p>
}

export function WhisperReply({ reply: initialReply, currentUser, setReplyTo, onTagClick, refreshKey }) {
  const [reply, setReply] = useState(initialReply)
  const [children, setChildren] = useState([])
  const [expanded, setExpanded] = useState(false)
  const [loadingChildren, setLoadingChildren] = useState(false)
  const [liking, setLiking] = useState(false)

  useEffect(() => setReply(initialReply), [initialReply])

  useEffect(() => {
    if (!expanded) return undefined
    let active = true
    setLoadingChildren(true)
    getWhispers('', '', reply.id)
      .then((data) => { if (active) setChildren(data) })
      .catch(() => {})
      .finally(() => { if (active) setLoadingChildren(false) })
    return () => { active = false }
  }, [expanded, reply.id, refreshKey])

  const handleLike = async () => {
    if (!currentUser?.id || liking) return
    setLiking(true)
    try {
      const liked = await likeWhisper(reply.id)
      setReply((current) => ({
        ...current,
        liked_by_me: liked,
        like_count: Math.max(0, (current.like_count || 0) + (liked ? 1 : -1)),
      }))
    } catch {} finally {
      setLiking(false)
    }
  }

  return <div className="space-y-1.5">
    <div className="flex items-center gap-2">
      <span className="grid h-7 w-7 shrink-0 place-items-center overflow-hidden rounded-full border border-heart-purple/15 bg-heart-purple/15 text-[10px] font-black text-heart-purple">
        {!reply.is_anonymous && reply.author_avatar_url ? <img src={reply.author_avatar_url} alt="" className="h-full w-full object-cover" /> : (reply.is_anonymous ? '\u{1F464}' : (reply.author_username || '?')[0].toUpperCase())}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          {reply.is_anonymous ? <span className="text-[10px] font-black text-ink uppercase">Stranger</span> : <Link to={`/u/${reply.author_username}`} className="text-[10px] font-black text-heart-purple hover:underline uppercase">@{reply.author_username}</Link>}
          <span className="text-[9px] text-muted">{'\u00B7'} {timeAgo(reply.created_at)}</span>
        </div>
        <RichWhisperText text={reply.body} onTagClick={onTagClick} className="text-xs leading-relaxed text-ink/80 font-medium whitespace-pre-wrap break-words" />
      </div>
    </div>
    <div className="ml-9 flex items-center gap-1 text-[10px] font-bold text-muted">
      <button type="button" onClick={handleLike} disabled={!currentUser?.id || liking} className={`inline-flex items-center gap-1 rounded-lg px-1.5 py-1 transition-colors hover:bg-ink/5 disabled:opacity-50 ${reply.liked_by_me ? 'text-heart-red' : 'hover:text-heart-red'}`}>
        {reply.liked_by_me ? '\u2665' : '\u2661'} {reply.like_count || 0}
      </button>
      <button type="button" onClick={() => setReplyTo?.({ id: reply.id, author_username: reply.author_username, is_anonymous: reply.is_anonymous })} className="rounded-lg px-1.5 py-1 transition-colors hover:bg-ink/5 hover:text-heart-purple">Reply</button>
      {(reply.reply_count || 0) > 0 && <button type="button" onClick={() => setExpanded((open) => !open)} className="rounded-lg px-1.5 py-1 transition-colors hover:bg-ink/5 hover:text-heart-purple">{expanded ? 'Hide' : `View ${reply.reply_count} ${reply.reply_count === 1 ? 'reply' : 'replies'}`}</button>}
    </div>
    {expanded && <div className="ml-3 space-y-3 border-l border-midnight-border pl-3">
      {loadingChildren ? <span className="text-[10px] text-muted">Loading replies...</span> : children.map((child) => <WhisperReply key={`${child.id}-${refreshKey}`} reply={child} currentUser={currentUser} setReplyTo={setReplyTo} onTagClick={onTagClick} refreshKey={refreshKey} />)}
    </div>}
  </div>
}

function HeartIcon({ filled }) {
  return (
    <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
    </svg>
  )
}

function CommentIcon() {
  return (
    <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
    </svg>
  )
}

function RepostIcon({ className = 'h-[18px] w-[18px]' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4m14-1v2a3 3 0 0 1-3 3H3" />
    </svg>
  )
}

function ShareIcon() {
  return (
    <svg className="h-[17px] w-[17px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="18" cy="5" r="3" />
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="19" r="3" />
      <path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg className="h-[17px] w-[17px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m5 13 4 4L19 7" />
    </svg>
  )
}

function ActionButton({ active, activeClass = '', className = '', children, ...props }) {
  return (
    <button
      type="button"
      className={`inline-flex items-center gap-1.5 rounded-lg px-1.5 py-1.5 text-[11px] font-bold transition-colors disabled:opacity-40 sm:px-2 ${
        active ? activeClass : 'text-muted hover:bg-ink/5 hover:text-ink'
      } ${className}`}
      {...props}
    >
      {children}
    </button>
  )
}

export default function WhisperCard({ whisper, currentUser, onDelete, onReport, onRepost, setActiveTag }) {
  const navigate = useNavigate()
  const [w, setW] = useState(whisper)
  const [isPlayingMusic, setIsPlayingMusic] = useState(false)
  const [liking, setLiking] = useState(false)
  const [reposting, setReposting] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [copied, setCopied] = useState(false)

  const menuRef = useRef(null)
  const copyTimer = useRef(null)

  useEffect(() => setW(whisper), [whisper])

  useEffect(() => {
    return () => {
      if (window._currentAudio) {
        window._currentAudio.pause()
        window._currentAudio = null
      }
      clearTimeout(copyTimer.current)
    }
  }, [])

  useEffect(() => {
    if (!menuOpen) return undefined
    const handlePointerDown = (event) => {
      if (!menuRef.current?.contains(event.target)) setMenuOpen(false)
    }
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [menuOpen])

  const music = w.attached_music || w.attachedMusic
  const photoUrl = w.image_url || (w.image_path
    ? supabase.storage.from('whisper-photos').getPublicUrl(w.image_path).data.publicUrl
    : null)
  const accent = w.color || '#8B5CF6'
  const canDelete = Boolean(w.is_repost ? w.is_my_repost_entry : (w.author_id && w.author_id === currentUser?.id))

  const toggleMusicPlay = () => {
    if (!music?.previewUrl) return
    if (isPlayingMusic) {
      if (window._currentAudio) {
        window._currentAudio.pause()
        window._currentAudio = null
      }
      setIsPlayingMusic(false)
    } else {
      if (window._currentAudio) {
        window._currentAudio.pause()
      }
      const audio = new Audio(music.previewUrl)
      window._currentAudio = audio
      const startSec = (music.startMs || 0) / 1000
      audio.currentTime = startSec
      audio.play().catch(() => {})
      setIsPlayingMusic(true)

      const durationSec = 30
      const timer = setTimeout(() => {
        audio.pause()
        if (window._currentAudio === audio) {
          window._currentAudio = null
        }
        setIsPlayingMusic(false)
      }, durationSec * 1000)

      audio.onended = () => {
        clearTimeout(timer)
        setIsPlayingMusic(false)
      }
    }
  }

  const handleLike = async () => {
    if (!currentUser?.id) return navigate('/login')
    if (liking) return
    setLiking(true)
    try {
      const liked = await likeWhisper(w.id)
      setW((prev) => ({
        ...prev,
        liked_by_me: liked,
        like_count: Math.max(0, (prev.like_count || 0) + (liked ? 1 : -1)),
      }))
    } catch {} finally {
      setLiking(false)
    }
  }

  const handleRepost = async () => {
    if (!currentUser?.id) return navigate('/login')
    if (reposting) return
    setReposting(true)
    try {
      const reposted = await repostWhisper(w.id)
      setW((prev) => ({
        ...prev,
        reposted_by_me: reposted,
        repost_count: Math.max(0, (prev.repost_count || 0) + (reposted ? 1 : -1)),
      }))
      onRepost?.(w.id, reposted)
    } catch (error) {
      alert(error.message || 'Could not repost this whisper.')
    } finally {
      setReposting(false)
    }
  }

  // Hashtag tap: filter the feed in place on the Whisper Wall, or jump to the
  // wall with that tag from any other surface (profile pages, comment pages).
  const handleTagClick = useCallback((tag) => {
    if (setActiveTag) setActiveTag(tag)
    else navigate(`/whispers?tag=${encodeURIComponent(tag)}`)
  }, [setActiveTag, navigate])

  const handleShare = async () => {
    const url = `${window.location.origin}/whisper/${w.id}`
    const text = `"${w.body}" — a whisper on Crush Counter`
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Whisper', text, url })
        return
      } catch {}
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`)
      setCopied(true)
      clearTimeout(copyTimer.current)
      copyTimer.current = setTimeout(() => setCopied(false), 2000)
    } catch {}
  }

  return (
    <article className="card relative overflow-hidden rounded-2xl transition-colors hover:border-heart-purple/25">
      <span
        aria-hidden="true"
        className="absolute inset-y-0 left-0 w-[3px]"
        style={{ backgroundColor: accent }}
      />

      <div className="p-4 sm:p-5">
        {w.is_repost && (
          <div className="mb-2 flex items-center gap-1.5 pl-0.5 text-[10px] font-bold uppercase tracking-wider text-muted">
            <RepostIcon className="h-3 w-3" />
            <span className="min-w-0 truncate">
              Reposted by <span className="text-ink/80">@{w.reposted_by_username || 'someone'}</span>
            </span>
          </div>
        )}

        <div className="flex gap-3">
          {/* Avatar */}
          <div className="shrink-0">
            {w.is_anonymous ? (
              <div className="grid h-10 w-10 place-items-center rounded-full border border-heart-purple/20 bg-gradient-to-br from-heart-purple/25 to-heart-red/10 text-heart-purple">
                <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M20 21v-1a6 6 0 0 0-6-6H10a6 6 0 0 0-6 6v1" />
                  <circle cx="12" cy="8" r="4" />
                </svg>
              </div>
            ) : (
              <Link
                to={`/u/${w.author_username}`}
                className="block h-10 w-10 overflow-hidden rounded-full border border-ink/10 bg-heart-purple/10 transition hover:ring-2 hover:ring-heart-purple/40"
              >
                {w.author_avatar_url ? (
                  <img src={w.author_avatar_url} alt="" className="h-full w-full object-cover" />
                ) : (
                  <span className="grid h-full w-full place-items-center text-xs font-black text-heart-purple">
                    {w.author_username?.[0]?.toUpperCase() || '?'}
                  </span>
                )}
              </Link>
            )}
          </div>

          <div className="min-w-0 flex-1">
            {/* Header */}
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  {w.is_anonymous ? (
                    <span className="text-sm font-black text-ink">Stranger</span>
                  ) : (
                    <Link
                      to={`/u/${w.author_username}`}
                      className="truncate text-sm font-black text-ink transition-colors hover:text-heart-purple hover:underline"
                    >
                      @{w.author_username}
                    </Link>
                  )}
                  {w.is_friend && (
                    <span className="rounded-full border border-heart-purple/25 bg-heart-purple/10 px-1.5 py-0.5 text-[8px] font-black uppercase tracking-wider text-heart-purple">
                      Friend
                    </span>
                  )}
                </div>

                <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] font-medium text-muted">
                  <span>{timeAgo(w.created_at)}</span>
                  <span className="h-1 w-1 rounded-full bg-muted/40" aria-hidden="true" />
                  <span className="inline-flex items-center gap-1">
                    <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: accent }} aria-hidden="true" />
                    {w.is_anonymous ? 'Anonymous' : 'Public'}
                  </span>
                </p>
              </div>

              {/* Options menu */}
              <div ref={menuRef} className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setMenuOpen((open) => !open)}
                  aria-label="Whisper options"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  className="grid h-8 w-8 place-items-center rounded-lg text-muted transition-colors hover:bg-ink/5 hover:text-ink"
                >
                  <svg className="h-4 w-4" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
                    <path d="M10 6a2 2 0 110-4 2 2 0 010 4zM10 12a2 2 0 110-4 2 2 0 010 4zM10 18a2 2 0 110-4 2 2 0 010 4z" />
                  </svg>
                </button>

                {menuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 top-full z-40 mt-1 w-36 overflow-hidden rounded-xl border border-midnight-border bg-midnight-surface p-1 shadow-2xl"
                  >
                    {canDelete ? (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false)
                          onDelete?.()
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[11px] font-bold text-heart-red transition-colors hover:bg-heart-red/10"
                      >
                        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M3 6h18M8 6V4h8v2m-9 0 1 14h8l1-14" />
                        </svg>
                        Delete
                      </button>
                    ) : (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false)
                          onReport?.()
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[11px] font-bold text-amber-600 transition-colors hover:bg-amber-500/10"
                      >
                        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M5 22V3M5 4h11l-2 4 2 4H5" />
                        </svg>
                        Report
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Body */}
            <RichWhisperText
              text={w.body}
              onTagClick={handleTagClick}
              className="mt-1.5 whitespace-pre-wrap break-words text-[15px] font-medium leading-relaxed text-ink/90"
            />

            {photoUrl && (
              <a href={photoUrl} target="_blank" rel="noreferrer" className="mt-2.5 block overflow-hidden rounded-xl border border-ink/10 bg-ink/[0.03]">
                <img src={photoUrl} alt="Photo attached to whisper" loading="lazy" className="max-h-[500px] w-full object-contain" />
              </a>
            )}

            {/* Attached music */}
            {music && (
              <button
                type="button"
                onClick={toggleMusicPlay}
                aria-label={isPlayingMusic ? 'Pause music preview' : 'Play music preview'}
                className="mt-2.5 flex w-full max-w-sm items-center gap-2.5 rounded-xl border border-heart-purple/25 bg-heart-purple/[0.07] p-2 text-left transition-colors hover:bg-heart-purple/15"
              >
                {music.artworkUrl || music.artwork ? (
                  <img src={music.artworkUrl || music.artwork} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" />
                ) : (
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-heart-purple/15 text-heart-purple">
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M9 18V5l12-2v13" />
                      <circle cx="6" cy="18" r="3" />
                      <circle cx="18" cy="16" r="3" />
                    </svg>
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[11px] font-bold text-ink">
                    {music.title} · {music.artist}
                  </span>
                  <span className="block text-[9px] font-semibold uppercase tracking-wider text-heart-purple">
                    {isPlayingMusic ? 'Playing · 30s preview' : 'iTunes preview · 30s'}
                  </span>
                </span>
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-heart-purple text-midnight shadow-md">
                  {isPlayingMusic ? (
                    <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <rect x="6" y="5" width="4" height="14" rx="1" />
                      <rect x="14" y="5" width="4" height="14" rx="1" />
                    </svg>
                  ) : (
                    <svg className="h-3.5 w-3.5 translate-x-px" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <path d="M8 5v14l11-7z" />
                    </svg>
                  )}
                </span>
              </button>
            )}

            {/* Tags */}
            {w.tags && w.tags.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {w.tags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => handleTagClick(tag)}
                    className="rounded-full border border-heart-purple/20 bg-heart-purple/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-heart-purple transition-colors hover:bg-heart-purple/20"
                  >
                    #{tag}
                  </button>
                ))}
              </div>
            )}

            {/* Actions */}
            <div className="mt-3 flex items-center justify-between gap-0.5 border-t border-ink/10 pt-2.5 sm:justify-start sm:gap-1">
              <ActionButton
                onClick={handleLike}
                disabled={liking}
                active={Boolean(w.liked_by_me)}
                activeClass="text-heart-red"
                aria-label={w.liked_by_me ? 'Unlike whisper' : 'Like whisper'}
                aria-pressed={Boolean(w.liked_by_me)}
              >
                <HeartIcon filled={Boolean(w.liked_by_me)} />
                <span>{w.like_count || 0}</span>
              </ActionButton>

              <ActionButton
                onClick={() => navigate(`/whisper/${w.id}`)}
                aria-label="Open comments"
              >
                <CommentIcon />
                <span>{w.reply_count || 0}</span>
              </ActionButton>

              <ActionButton
                onClick={handleRepost}
                disabled={reposting}
                active={Boolean(w.reposted_by_me)}
                activeClass="text-heart-green"
                aria-label={w.reposted_by_me ? 'Undo repost' : 'Repost whisper'}
                aria-pressed={Boolean(w.reposted_by_me)}
              >
                <RepostIcon />
                <span>{w.repost_count || 0}</span>
              </ActionButton>

              <ActionButton
                onClick={handleShare}
                aria-label={copied ? 'Whisper link copied' : 'Share whisper'}
                className="sm:ml-auto"
              >
                {copied ? <CheckIcon /> : <ShareIcon />}
                <span className="hidden sm:inline">{copied ? 'Copied' : 'Share'}</span>
              </ActionButton>
            </div>
          </div>
        </div>
      </div>
    </article>
  )
}
