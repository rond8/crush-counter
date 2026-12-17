import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { postWhisper } from '../lib/whispers'
import { searchUsernames } from '../lib/profile'
import ItunesMusicModal from '../components/ItunesMusicModal'

const COLORS = ['#8B5CF6', '#EF4444', '#F59E0B', '#10B981', '#3B82F6', '#D946EF']

// Dedicated compose page — posting a whisper lives at /whisper/new instead
// of an inline form on the feed. Publishes and returns to the feed.
export default function WhisperCompose() {
  const navigate = useNavigate()
  const { profile } = useAuth()

  const [body, setBody] = useState('')
  const [tags, setTags] = useState([])
  const [tagInput, setTagInput] = useState('')
  const [isAnon, setIsAnon] = useState(true)
  const [selectedColor, setSelectedColor] = useState(COLORS[0])
  const [posting, setPosting] = useState(false)
  const [error, setError] = useState('')

  // Music attachment state
  const [attachedMusic, setAttachedMusic] = useState(null)
  const [showMusicModal, setShowMusicModal] = useState(false)

  // Photo attachment state
  const [photoFile, setPhotoFile] = useState(null)
  const [photoPreview, setPhotoPreview] = useState('')

  // Mention picker state
  const [mentionOpen, setMentionOpen] = useState(false)
  const [mentionQuery, setMentionQuery] = useState('')
  const [mentionResults, setMentionResults] = useState([])
  const [mentionLoading, setMentionLoading] = useState(false)

  useEffect(() => {
    if (!mentionOpen) return undefined
    const clean = mentionQuery.trim()
    if (!clean) {
      setMentionResults([])
      setMentionLoading(false)
      return undefined
    }
    let active = true
    setMentionLoading(true)
    const timer = setTimeout(() => {
      searchUsernames(clean, profile?.username)
        .then((results) => { if (active) setMentionResults(results) })
        .catch(() => { if (active) setMentionResults([]) })
        .finally(() => { if (active) setMentionLoading(false) })
    }, 250)
    return () => { active = false; clearTimeout(timer) }
  }, [mentionQuery, mentionOpen, profile?.username])

  const addMention = (user) => {
    setBody((current) => {
      const clean = current.replace(/[ \t]+$/, '')
      return `${clean ? `${clean} ` : ''}@${user.username} `
    })
    setMentionOpen(false)
    setMentionQuery('')
    setMentionResults([])
  }

  useEffect(() => {
    if (!photoFile) {
      setPhotoPreview('')
      return undefined
    }
    const previewUrl = URL.createObjectURL(photoFile)
    setPhotoPreview(previewUrl)
    return () => URL.revokeObjectURL(previewUrl)
  }, [photoFile])

  const addTag = (tag) => {
    const clean = tag.trim().replace(/#/g, '').toLowerCase()
    if (clean && !tags.includes(clean)) {
      setTags([...tags, clean])
      setTagInput('')
    }
  }

  const handlePost = async (e) => {
    if (e) e.preventDefault()
    if (!body.trim()) return

    setPosting(true)
    setError('')

    // Capture any tag left in the input box
    let finalTags = [...tags]
    const cleanPending = tagInput.trim().replace(/#/g, '').toLowerCase()
    if (cleanPending && !finalTags.includes(cleanPending)) {
      finalTags.push(cleanPending)
    }

    try {
      await postWhisper(body, selectedColor, finalTags, isAnon, null, attachedMusic, photoFile)
      navigate('/whispers')
    } catch (err) {
      setError(err.message || 'Failed to post.')
      setPosting(false)
    }
  }

  return (
    <div className="max-w-2xl mx-auto px-4 py-6 space-y-6 pb-32">
      <div className="flex items-center gap-3">
        <button onClick={() => navigate('/whispers')} className="p-2 -ml-2 text-muted hover:text-ink" aria-label="Back to whispers">
          <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15 19l-7-7 7-7" /></svg>
        </button>
        <span className="flex-1 text-[10px] font-black uppercase tracking-widest text-heart-purple">New Secret</span>
      </div>

      <section className="card p-4 sm:p-5 border-heart-purple/40 bg-midnight-surface shadow-2xl space-y-4 overflow-hidden">
        {error && <p className="text-xs text-heart-red px-2">{error}</p>}

        <div className="flex gap-3 min-w-0">
          <div className="w-10 h-10 rounded-full bg-heart-purple/10 flex items-center justify-center shrink-0 overflow-hidden">
            {isAnon ? '👤' : (profile?.avatar_url ? <img src={profile.avatar_url} className="w-full h-full rounded-full object-cover" alt="" /> : profile?.username?.[0]?.toUpperCase())}
          </div>
          <div className="flex-1 min-w-0 space-y-4">
            <textarea
              placeholder="What's your secret?"
              className="w-full bg-transparent border-none p-0 text-lg resize-none min-h-[100px] focus:ring-0 placeholder:text-muted/30"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              maxLength={500}
              autoFocus
            />

            {/* Attached Music Display */}
            {attachedMusic && (
              <div className="flex items-center justify-between p-2.5 bg-heart-purple/20 border border-heart-purple/40 rounded-xl min-w-0 overflow-hidden gap-2">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  {attachedMusic.artworkUrl ? (
                    <img src={attachedMusic.artworkUrl} alt="" className="w-8 h-8 rounded-full object-cover shrink-0" />
                  ) : (
                    <span className="text-lg shrink-0">🎵</span>
                  )}
                  <div className="text-xs text-white font-bold min-w-0 flex-1">
                    <span className="block truncate">{attachedMusic.title} - {attachedMusic.artist}</span>
                    <span className="block text-[10px] text-purple-300 font-normal">
                      Clip: {attachedMusic.startMs / 1000}s ({attachedMusic.durationMs / 1000}s)
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setAttachedMusic(null)}
                  className="text-xs font-bold text-red-400 hover:text-red-300 px-2 py-1 shrink-0"
                >
                  Remove
                </button>
              </div>
            )}

            {photoPreview && (
              <div className="relative inline-block max-w-full">
                <img src={photoPreview} alt="Photo attached to whisper" className="max-h-48 max-w-full rounded-xl object-contain" />
                <button type="button" onClick={() => setPhotoFile(null)} className="absolute right-2 top-2 rounded-full bg-black/75 px-2 py-1 text-xs text-white">Remove photo</button>
              </div>
            )}

            {/* Tag Display */}
            {tags.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {tags.map(t => (
                  <span key={t} className="text-[10px] text-heart-purple font-black bg-heart-purple/10 px-2 py-0.5 rounded-lg border border-heart-purple/20">
                    #{t.toUpperCase()}
                    <button onClick={() => setTags(tags.filter(x => x !== t))} className="text-muted ml-1.5 hover:text-heart-red font-bold">×</button>
                  </span>
                ))}
              </div>
            )}

            <div className="pt-3 border-t border-white/5 space-y-3 min-w-0">
              <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                <div className="flex items-center gap-1.5 shrink-0">
                  {COLORS.map(c => (
                    <button key={c} type="button" onClick={() => setSelectedColor(c)} className={`w-5 h-5 rounded-full border-2 transition-all ${selectedColor === c ? 'border-white scale-110' : 'border-transparent'}`} style={{ backgroundColor: c }} />
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setShowMusicModal(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-pink-500/20 text-pink-400 hover:bg-pink-500/30 text-xs font-bold transition-all shrink-0"
                >
                  🎵 {attachedMusic ? 'Change Music' : 'Add Music'}
                </button>

                <label className="flex cursor-pointer items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-bold text-ink hover:bg-white/15 shrink-0">
                  Add photo
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      if (file) setPhotoFile(file)
                      e.target.value = ''
                    }}
                  />
                </label>

                <button
                  type="button"
                  onClick={() => setMentionOpen((open) => !open)}
                  className={`flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition-all shrink-0 ${mentionOpen ? 'bg-heart-purple text-white' : 'bg-heart-purple/20 text-heart-purple hover:bg-heart-purple/30'}`}
                >
                  @ Mention
                </button>

                <input
                  type="text"
                  placeholder="#add-topic"
                  className="bg-transparent text-[11px] font-bold text-heart-purple focus:outline-none w-24 placeholder:opacity-50 shrink-0"
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && addTag(tagInput)}
                />
              </div>

              {mentionOpen && (
                <div className="rounded-xl border border-midnight-border bg-midnight p-2.5 space-y-2">
                  <input
                    type="text"
                    placeholder="Search a username to mention…"
                    className="w-full rounded-lg border border-midnight-border bg-midnight-surface px-3 py-2 text-xs text-ink outline-none placeholder:text-muted focus:border-heart-purple"
                    value={mentionQuery}
                    onChange={(e) => setMentionQuery(e.target.value)}
                    autoFocus
                  />
                  <div className="max-h-40 overflow-y-auto space-y-1">
                    {mentionLoading ? (
                      <p className="py-2 text-center text-[11px] text-muted">Searching…</p>
                    ) : mentionResults.length === 0 ? (
                      <p className="py-2 text-center text-[11px] text-muted">
                        {mentionQuery.trim() ? 'No accounts found with that username.' : 'Type at least one letter to search.'}
                      </p>
                    ) : (
                      mentionResults.map((user) => (
                        <button
                          key={user.username}
                          type="button"
                          onClick={() => addMention(user)}
                          className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-heart-purple/10"
                        >
                          <span className="grid h-7 w-7 shrink-0 place-items-center overflow-hidden rounded-full bg-heart-purple/15 text-[10px] font-black text-heart-purple">
                            {user.avatar_url ? <img src={user.avatar_url} alt="" className="h-full w-full object-cover" /> : user.username?.[0]?.toUpperCase()}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-xs font-bold text-ink">{user.display_name || user.username}</span>
                            <span className="block truncate text-[10px] text-muted">@{user.username}</span>
                          </span>
                          <span className="shrink-0 text-[10px] font-black uppercase text-heart-purple">Mention</span>
                        </button>
                      ))
                    )}
                  </div>
                  <p className="text-[10px] text-muted">The mentioned user gets a notification that appears in their bell.</p>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="flex items-center gap-2 cursor-pointer group">
                  <input type="checkbox" checked={isAnon} onChange={e => setIsAnon(e.target.checked)} className="accent-heart-purple w-4 h-4 rounded" />
                  <span className="text-xs font-bold text-muted group-hover:text-ink">Post Anonymously</span>
                </label>

                <button onClick={handlePost} disabled={posting || !body.trim()} className="btn-primary !py-2.5 !px-6 text-xs font-black uppercase tracking-widest shadow-glow-purple ml-auto">
                  {posting ? '...' : 'Publish'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {showMusicModal && (
        <ItunesMusicModal
          onClose={() => setShowMusicModal(false)}
          onSelectTrack={(music) => {
            setAttachedMusic(music)
            setShowMusicModal(false)
          }}
        />
      )}
    </div>
  )
}
