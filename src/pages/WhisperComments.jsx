import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { getWhisperFeedPage, getWhispers, likeWhisper, postWhisper } from '../lib/whispers'
import { timeAgo } from '../lib/time'
import GiphyGifPicker from '../components/GiphyGifPicker'
import { RichWhisperText, WhisperReply } from '../components/WhisperCard'
import { supabase } from '../supabaseClient'

// Dedicated comment-thread page at /whisper/:id — replaces the comments
// popup sheet. The parent whisper is pinned at the top, with the writer's
// composer (GIF + anonymous) at the bottom of the thread.
export default function WhisperComments() {
  const { id } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const { user, profile } = useAuth()

  const [parent, setParent] = useState(() => {
    const passed = location.state?.whisper
    return passed && passed.id === id ? passed : null
  })
  const [liked, setLiked] = useState(() => Boolean(location.state?.whisper?.liked_by_me))
  const [likeCount, setLikeCount] = useState(() => (location.state?.whisper?.like_count || 0))

  const [comments, setComments] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshKey, setRefreshKey] = useState(0)
  const [notFound, setNotFound] = useState(false)

  const [replyTarget, setReplyTarget] = useState(null)
  const [draft, setDraft] = useState('')
  const [selectedGif, setSelectedGif] = useState(null)
  const [anonymous, setAnonymous] = useState(true)
  const [sending, setSending] = useState(false)
  const [gifPickerOpen, setGifPickerOpen] = useState(false)
  const [error, setError] = useState('')
  const [isPlayingMusic, setIsPlayingMusic] = useState(false)

  // Hashtags inside the thread jump to the Whisper Wall filtered by that tag.
  const jumpToTag = useCallback((tag) => {
    navigate(`/whispers?tag=${encodeURIComponent(tag)}`)
  }, [navigate])

  const loadComments = useCallback(async () => {
    try {
      const data = await getWhispers('', '', id)
      setComments(data)
      return data
    } catch (err) {
      console.error(err)
      setError('Could not load comments.')
      return []
    } finally {
      setLoading(false)
    }
  }, [id])

  const loadParent = useCallback(async () => {
    // No single-whisper RPC, so scan feed pages for the parent as a
    // deep-link/reload fallback. Comments still work either way.
    let found = false
    for (let offset = 0; offset < 300; offset += 100) {
      try {
        const page = await getWhisperFeedPage('', '', offset, 100)
        if (!page.length) break
        const hit = page.find((item) => item.id === id)
        if (hit) {
          setParent(hit)
          setLiked(Boolean(hit.liked_by_me))
          setLikeCount(hit.like_count || 0)
          found = true
          break
        }
        if (page.length < 100) break
      } catch {
        break
      }
    }
    if (!found) setNotFound(true)
  }, [id])

  useEffect(() => {
    loadComments()
    setNotFound(false)
  }, [loadComments, refreshKey])

  useEffect(() => {
    if (!parent) loadParent()
  }, [parent, loadParent])

  // Pause any playing audio clip when leaving the page.
  useEffect(() => () => {
    if (window._currentAudio) {
      window._currentAudio.pause()
      window._currentAudio = null
    }
  }, [])

  const music = parent?.attached_music || parent?.attachedMusic
  const photoUrl = parent?.image_path
    ? supabase.storage.from('whisper-photos').getPublicUrl(parent.image_path).data.publicUrl
    : null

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
      audio.currentTime = (music.startMs || 0) / 1000
      audio.play().catch(() => {})
      setIsPlayingMusic(true)
      const timer = setTimeout(() => {
        audio.pause()
        if (window._currentAudio === audio) window._currentAudio = null
        setIsPlayingMusic(false)
      }, 30000)
      audio.onended = () => {
        clearTimeout(timer)
        setIsPlayingMusic(false)
      }
    }
  }

  const handleParentLike = async () => {
    if (!user?.id) return
    try {
      const newlyLiked = await likeWhisper(id)
      setLiked(newlyLiked)
      setLikeCount((c) => Math.max(0, c + (newlyLiked ? 1 : -1)))
    } catch {}
  }

  const submitComment = async (event) => {
    event.preventDefault()
    if (!user?.id || sending || (!draft.trim() && !selectedGif)) return
    setSending(true)
    setError('')
    try {
      const body = [draft.trim(), selectedGif?.gifUrl].filter(Boolean).join('\n')
      await postWhisper(body, '#8B5CF6', [], anonymous, replyTarget?.id || id)
      setDraft('')
      setSelectedGif(null)
      setReplyTarget(null)
      await loadComments()
      setRefreshKey((key) => key + 1)
    } catch (submitError) {
      setError(submitError.message || 'Could not send your comment.')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="max-w-2xl mx-auto px-4 py-6 space-y-5 pb-32">
      <div className="flex items-center gap-3">
        <button onClick={() => navigate(-1)} className="p-2 -ml-2 text-muted hover:text-ink" aria-label="Go back">
          <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15 19l-7-7 7-7" /></svg>
        </button>
        <span className="flex-1 text-[10px] font-black uppercase tracking-widest text-heart-purple">Whisper · Comments</span>
      </div>

      {/* Parent whisper pinned at the top */}
      {parent ? (
        <section className="card p-4 sm:p-5 border-midnight-border bg-midnight-surface space-y-3">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2 min-w-0">
              {parent.is_anonymous ? (
                <div className="w-9 h-9 shrink-0 rounded-full bg-slate-800 border border-white/5 grid place-items-center text-base">👤</div>
              ) : (
                <Link to={`/u/${parent.author_username}`} className="w-9 h-9 shrink-0 rounded-full bg-slate-800 border border-white/5 overflow-hidden grid place-items-center font-bold text-heart-purple">
                  {parent.author_avatar_url ? <img src={parent.author_avatar_url} alt="" className="h-full w-full object-cover" /> : parent.author_username?.[0]?.toUpperCase()}
                </Link>
              )}
              {parent.is_anonymous ? <span className="text-sm font-black text-ink">Stranger</span> : <Link to={`/u/${parent.author_username}`} className="text-sm font-black text-ink hover:text-heart-purple truncate">@{parent.author_username}</Link>}
              <span className="text-[10px] text-muted shrink-0">• {timeAgo(parent.created_at)}</span>
            </div>
            <div className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: parent.color, boxShadow: `0 0 8px ${parent.color}` }} />
          </div>

          <RichWhisperText text={parent.body} onTagClick={jumpToTag} className="text-[15px] leading-relaxed text-ink/90 whitespace-pre-wrap font-medium break-words" />

          {photoUrl && (
            <a href={photoUrl} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl">
              <img src={photoUrl} alt="Photo attached to whisper" loading="lazy" className="max-h-[480px] w-full rounded-xl object-contain bg-black/20" />
            </a>
          )}

          {music && (
            <div
              onClick={toggleMusicPlay}
              className="flex items-center gap-3 p-2.5 rounded-2xl bg-heart-purple/15 border border-heart-purple/30 cursor-pointer hover:bg-heart-purple/25 transition-all max-w-sm"
            >
              {music.artworkUrl || music.artwork ? (
                <img src={music.artworkUrl || music.artwork} alt={music.title} className="w-10 h-10 rounded-full object-cover shrink-0" />
              ) : (
                <div className="w-10 h-10 rounded-full bg-pink-500/20 text-pink-400 grid place-items-center text-lg shrink-0">🎵</div>
              )}
              <div className="flex-1 min-w-0">
                <div className="text-xs font-bold text-white truncate">{music.title} - {music.artist}</div>
                <div className="text-[10px] text-purple-300">🎵 iTunes Preview (30s clip)</div>
              </div>
              <span className="w-8 h-8 rounded-full bg-pink-500 text-white grid place-items-center shrink-0 shadow-md">
                {isPlayingMusic ? '⏸' : '▶'}
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={handleParentLike}
            disabled={!user?.id}
            className={`flex items-center gap-1.5 text-sm transition-all hover:scale-110 disabled:opacity-40 ${liked ? 'text-heart-red' : 'text-muted hover:text-heart-red'}`}
          >
            <span className="text-lg">{liked ? '❤️' : '🤍'}</span>
            <span className="text-[11px] font-black">{likeCount}</span>
          </button>
        </section>
      ) : (
        <section className="card p-4 border-midnight-border text-center text-xs text-muted">
          {notFound ? 'This whisper could not be found.' : 'Loading whisper…'}
        </section>
      )}

      {/* Thread */}
      <div className="space-y-5">
        {loading ? (
          [1, 2, 3].map((item) => <div key={item} className="h-14 animate-pulse rounded-xl bg-white/5" />)
        ) : comments.length === 0 ? (
          <div className="py-16 text-center">
            <span className="text-3xl">💬</span>
            <p className="mt-3 text-sm font-bold text-ink">Be the first to comment</p>
            <p className="mt-1 text-xs text-muted">Share a thought or a GIF.</p>
          </div>
        ) : (
          comments.map((comment) => (
            <WhisperReply
              key={`${comment.id}-${refreshKey}`}
              reply={comment}
              currentUser={user}
              setReplyTo={setReplyTarget}
              onTagClick={jumpToTag}
              refreshKey={refreshKey}
            />
          ))
        )}
      </div>

      {/* Composer pinned to the bottom of the thread */}
      <form onSubmit={submitComment} className="relative border-t border-midnight-border bg-midnight-surface p-3 sm:p-4">
        {replyTarget && <div className="mb-2 flex items-center justify-between rounded-xl bg-midnight px-3 py-2 text-[11px] text-muted">
          <span>Replying to {replyTarget.is_anonymous ? 'Stranger' : `@${replyTarget.author_username}`}</span>
          <button type="button" onClick={() => setReplyTarget(null)} className="font-bold text-ink">Cancel</button>
        </div>}
        {selectedGif && <div className="mb-2 flex items-center gap-2 rounded-xl bg-midnight p-2">
          <img src={selectedGif.previewUrl} alt={selectedGif.description} className="h-12 w-12 rounded-lg object-cover" />
          <span className="min-w-0 flex-1 truncate text-xs font-bold text-ink">GIF selected - Powered by GIPHY</span>
          <button type="button" onClick={() => setSelectedGif(null)} className="px-2 text-xs font-bold text-muted hover:text-heart-red">Remove</button>
        </div>}
        {error && <p className="mb-2 text-xs font-bold text-heart-red">{error}</p>}
        <div className="flex items-end gap-2">
          <span className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-full bg-heart-purple/15 text-xs font-black text-heart-purple">
            {profile?.avatar_url ? <img src={profile.avatar_url} alt="" className="h-full w-full object-cover" /> : (profile?.username || '?')[0].toUpperCase()}
          </span>
          <textarea value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={500} rows={1} placeholder="Add a comment..." className="max-h-24 min-h-10 min-w-0 flex-1 resize-y rounded-2xl border border-midnight-border bg-midnight px-3 py-2.5 text-sm text-ink outline-none placeholder:text-muted focus:border-heart-purple" />
          <button type="button" onClick={() => setGifPickerOpen(true)} aria-label="Choose a GIF" className="h-10 shrink-0 rounded-xl border border-midnight-border px-3 text-xs font-black text-heart-purple hover:bg-heart-purple/10">GIF</button>
          <button type="submit" disabled={sending || (!draft.trim() && !selectedGif)} className="h-10 shrink-0 rounded-xl bg-heart-purple px-4 text-xs font-black text-white transition hover:bg-heart-purple/80 disabled:opacity-40">{sending ? 'Sending...' : 'Post'}</button>
        </div>
        <label className="mt-2 flex items-center gap-2 pl-11 text-[10px] font-bold text-muted">
          <input type="checkbox" checked={anonymous} onChange={(event) => setAnonymous(event.target.checked)} className="accent-heart-purple" /> Comment anonymously
        </label>
      </form>

      {gifPickerOpen && <GiphyGifPicker onClose={() => setGifPickerOpen(false)} onSelect={(gif) => { setSelectedGif(gif); setGifPickerOpen(false) }} />}
    </div>
  )
}
