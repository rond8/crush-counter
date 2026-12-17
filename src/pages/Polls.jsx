import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import {
  getPollRows,
  groupPolls,
  createPoll,
  submitOption,
  closePoll,
  deletePoll,
  votePoll,
  uploadPollImage,
  joinContestPoll,
  approveOption,
  rejectOption,
} from '../lib/polls'
import { timeAgo } from '../lib/time'
import Skeleton from '../components/motion/Skeleton'

const PRESET_COLORS = ['#8B5CF6', '#EF4444', '#F59E0B', '#10B981', '#3B82F6', '#D946EF']

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'live', label: 'Live' },
  { key: 'weekly', label: 'Contests' },
  { key: 'community', label: 'Community' },
  { key: 'closed', label: 'Closed' },
]

const POLL_TYPES = [
  { key: 'A', icon: '🗳️', title: 'Admin only', desc: 'You choose every option.' },
  { key: 'B', icon: '💡', title: 'Community', desc: 'Anyone can suggest options.' },
  { key: 'W', icon: '🏆', title: 'Weekly contest', desc: '10 coins to join · 500 prize.' },
]

const TYPE_META = {
  A: { label: 'Topic', icon: '🗳️', className: 'border-heart-purple/30 bg-heart-purple/10 text-heart-purple' },
  B: { label: 'Community', icon: '💡', className: 'border-sky-500/30 bg-sky-500/10 text-sky-600' },
  W: { label: 'Weekly contest', icon: '🏆', className: 'border-amber-500/30 bg-amber-500/10 text-amber-600' },
}

const NOTICE_ICONS = { success: '✅', error: '⚠️', info: '💬' }

const emptyOptions = () => [
  { label: '', color: PRESET_COLORS[0], image_url: '' },
  { label: '', color: PRESET_COLORS[1], image_url: '' },
]

const clampPct = (value) => Math.max(0, Math.min(100, value))
const pctOf = (count, total) => (total > 0 ? clampPct((count / total) * 100) : 0)
const formatPct = (value) => (value > 0 && value < 0.1 ? '<0.1' : value.toFixed(1))

function Badge({ className = '', children }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-[0.14em] ${className}`}
    >
      {children}
    </span>
  )
}

function StatTile({ value, label, accent = 'text-ink' }) {
  return (
    <div className="rounded-2xl border border-ink/10 bg-midnight-surface/70 px-3 py-2.5 backdrop-blur-sm">
      <p className={`font-display text-xl font-black leading-none ${accent}`}>{value}</p>
      <p className="mt-1 text-[9px] font-black uppercase tracking-[0.16em] text-muted">{label}</p>
    </div>
  )
}

function RankMedal({ rank }) {
  const tone =
    rank === 1
      ? 'bg-gradient-to-br from-amber-200 to-amber-500 text-midnight shadow-lg shadow-amber-500/25'
      : rank === 2
        ? 'bg-gradient-to-br from-slate-100 to-slate-400 text-slate-900'
        : rank === 3
          ? 'bg-gradient-to-br from-orange-300 to-orange-500 text-midnight'
          : 'bg-ink/[0.06] text-muted'

  return (
    <div className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-mono text-[10px] font-black ${tone}`}>
      {rank}
    </div>
  )
}

function PollGlyph({ type }) {
  const isContest = type === 'W'
  const isCommunity = type === 'B'
  return (
    <div
      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border text-lg ${
        isContest
          ? 'border-amber-500/30 bg-amber-500/10'
          : isCommunity
            ? 'border-sky-500/25 bg-sky-500/10'
            : 'border-heart-purple/25 bg-heart-purple/10'
      }`}
    >
      {isContest ? '🏆' : isCommunity ? '💡' : '🗳️'}
    </div>
  )
}

function OptionAvatar({ option }) {
  const color = option.color || null
  const style = color
    ? { backgroundColor: `${color}22`, borderColor: `${color}55` }
    : undefined

  return option.image_url ? (
    <img
      src={option.image_url}
      alt=""
      loading="lazy"
      className="h-10 w-10 shrink-0 rounded-full object-cover ring-2 ring-ink/10"
    />
  ) : (
    <div
      style={style}
      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border ${
        color ? '' : 'border-heart-purple/25 bg-heart-purple/10'
      }`}
    >
      <span className="text-xs font-black uppercase text-ink">
        {(option.label || '?').trim().charAt(0)}
      </span>
    </div>
  )
}

export default function Polls() {
  const { profile } = useAuth()

  const [polls, setPolls] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [isAdmin, setIsAdmin] = useState(false)
  const [showAdmin, setShowAdmin] = useState(false)

  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [expandedPolls, setExpandedPolls] = useState({})
  const [showDescription, setShowDescription] = useState({})

  const [votingKey, setVotingKey] = useState(null)
  const [joiningId, setJoiningId] = useState(null)
  const [submittingOptionId, setSubmittingOptionId] = useState(null)
  const [busyOptionId, setBusyOptionId] = useState(null)
  const [optionDrafts, setOptionDrafts] = useState({})

  const [notice, setNotice] = useState(null)
  const noticeTimer = useRef(null)
  const requestRef = useRef(0)

  // Admin studio form
  const [question, setQuestion] = useState('')
  const [description, setDescription] = useState('')
  const [pollImage, setPollImage] = useState('')
  const [isUploadingPollImage, setIsUploadingPollImage] = useState(false)
  const [pollType, setPollType] = useState('A')
  const [options, setOptions] = useState(emptyOptions)
  const [publishing, setPublishing] = useState(false)

  const notify = useCallback((message, type = 'info') => {
    clearTimeout(noticeTimer.current)
    setNotice({ message, type, id: Date.now() })
    noticeTimer.current = setTimeout(() => setNotice(null), 4200)
  }, [])

  useEffect(() => () => clearTimeout(noticeTimer.current), [])

  const fetchPolls = useCallback(async () => {
    const requestId = ++requestRef.current
    setLoading(true)
    try {
      const rows = await getPollRows()
      if (requestId !== requestRef.current) return
      setPolls(groupPolls(rows))
      setError('')
    } catch (err) {
      if (requestId === requestRef.current) {
        setError(err.message || 'Could not load polls.')
      }
    } finally {
      if (requestId === requestRef.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    setIsAdmin(profile?.is_admin === true)
  }, [profile])

  useEffect(() => {
    fetchPolls()
  }, [fetchPolls, profile?.id])

  const togglePoll = (pollId) => {
    setExpandedPolls((prev) => ({ ...prev, [pollId]: !prev[pollId] }))
  }

  const toggleDescription = (pollId) => {
    setShowDescription((prev) => ({ ...prev, [pollId]: !prev[pollId] }))
  }

  const updateOption = (index, patch) => {
    setOptions((prev) => prev.map((opt, i) => (i === index ? { ...opt, ...patch } : opt)))
  }

  const addOptionField = () => {
    setOptions((prev) => [
      ...prev,
      { label: '', color: PRESET_COLORS[prev.length % PRESET_COLORS.length], image_url: '' },
    ])
  }

  const removeOptionField = (index) => {
    setOptions((prev) => (prev.length <= 2 ? prev : prev.filter((_, i) => i !== index)))
  }

  const handleOptionImageUpload = async (index, file) => {
    if (!file) return
    updateOption(index, { uploading: true })
    try {
      const publicUrl = await uploadPollImage(file)
      updateOption(index, { image_url: publicUrl })
    } catch (err) {
      notify(`Upload failed: ${err.message}`, 'error')
    } finally {
      updateOption(index, { uploading: false })
    }
  }

  const handlePollImageUpload = async (file) => {
    if (!file) return
    setIsUploadingPollImage(true)
    try {
      const publicUrl = await uploadPollImage(file)
      setPollImage(publicUrl)
    } catch (err) {
      notify(`Upload failed: ${err.message}`, 'error')
    } finally {
      setIsUploadingPollImage(false)
    }
  }

  const resetForm = () => {
    setQuestion('')
    setDescription('')
    setPollImage('')
    setPollType('A')
    setOptions(emptyOptions())
  }

  const handleCreatePoll = async (e) => {
    e.preventDefault()
    if (!question.trim()) return notify('Add a question before publishing.', 'error')

    const validOptions = options
      .map((o) => ({ ...o, label: o.label.trim() }))
      .filter((o) => o.label !== '')

    if (validOptions.length < 2) {
      return notify('A poll needs at least two options.', 'error')
    }

    setPublishing(true)
    try {
      await createPoll(question, validOptions, pollType, pollImage, description)
      resetForm()
      notify('Poll published — it is live now.', 'success')
      fetchPolls()
    } catch (err) {
      notify(err.message, 'error')
    } finally {
      setPublishing(false)
    }
  }

  const handleVote = async (option, useCoin = false) => {
    if (!profile) return notify('Sign in to cast a vote.', 'error')
    if (useCoin && (profile.coins ?? 0) < 1) {
      return notify('You need at least 1 coin for an extra vote.', 'error')
    }

    const key = `${option.id}:${useCoin ? 'coin' : 'free'}`
    setVotingKey(key)
    try {
      await votePoll(option.id, useCoin)
      notify(
        useCoin ? 'Extra vote counted · −1 coin' : `Vote counted for “${option.label}”.`,
        'success'
      )
      await fetchPolls()
    } catch (err) {
      notify(err.message, 'error')
    } finally {
      setVotingKey(null)
    }
  }

  const handleJoinContest = async (pollId) => {
    if (!profile) return notify('Sign in to join the contest.', 'error')
    if ((profile.coins ?? 0) < 10) {
      return notify('You need 10 coins to join this contest.', 'error')
    }
    if (!window.confirm('Join this weekly contest for 10 coins? You will be added as a candidate.')) {
      return
    }

    setJoiningId(pollId)
    try {
      await joinContestPoll(pollId)
      notify('You are in the contest. Good luck!', 'success')
      fetchPolls()
    } catch (err) {
      notify(err.message, 'error')
    } finally {
      setJoiningId(null)
    }
  }

  const handleSubmitUserOption = async (pollId) => {
    const label = (optionDrafts[pollId] || '').trim()
    if (!label) return

    setSubmittingOptionId(pollId)
    try {
      await submitOption(pollId, label)
      setOptionDrafts((prev) => ({ ...prev, [pollId]: '' }))
      notify('Suggestion sent for review.', 'success')
      fetchPolls()
    } catch (err) {
      notify(err.message, 'error')
    } finally {
      setSubmittingOptionId(null)
    }
  }

  const handleApproveOption = async (optionId) => {
    setBusyOptionId(optionId)
    try {
      await approveOption(optionId)
      notify('Option approved.', 'success')
      fetchPolls()
    } catch (err) {
      notify(err.message, 'error')
    } finally {
      setBusyOptionId(null)
    }
  }

  const handleRejectOption = async (optionId) => {
    if (!window.confirm('Reject this suggested option? It will be removed.')) return
    setBusyOptionId(optionId)
    try {
      await rejectOption(optionId)
      notify('Suggestion rejected.', 'info')
      fetchPolls()
    } catch (err) {
      notify(err.message, 'error')
    } finally {
      setBusyOptionId(null)
    }
  }

  const handleClose = async (poll) => {
    const message =
      poll.type === 'W'
        ? 'Close this contest? Voting stops and the leader is paid the 500 coin prize.'
        : 'Close this poll? Voting will stop.'
    if (!window.confirm(message)) return

    try {
      await closePoll(poll.id)
      notify('Poll closed.', 'success')
      fetchPolls()
    } catch (err) {
      notify(err.message, 'error')
    }
  }

  const handleDelete = async (pollId) => {
    if (!window.confirm('Delete this poll and all its votes? This cannot be undone.')) return
    try {
      await deletePoll(pollId)
      notify('Poll deleted.', 'info')
      fetchPolls()
    } catch (err) {
      notify(err.message, 'error')
    }
  }

  const stats = useMemo(() => {
    const totalVotes = polls.reduce(
      (sum, poll) => sum + poll.options.reduce((acc, opt) => acc + (opt.vote_count || 0), 0),
      0
    )
    const liveContests = polls.filter((poll) => poll.type === 'W' && !poll.closed_at).length
    return { topics: polls.length, totalVotes, liveContests }
  }, [polls])

  const filterCounts = useMemo(
    () => ({
      all: polls.length,
      live: polls.filter((poll) => !poll.closed_at).length,
      weekly: polls.filter((poll) => poll.type === 'W').length,
      community: polls.filter((poll) => poll.type === 'B').length,
      closed: polls.filter((poll) => poll.closed_at).length,
    }),
    [polls]
  )

  const visiblePolls = useMemo(() => {
    const needle = query.trim().toLowerCase()

    return polls
      .filter((poll) => {
        if (filter === 'live' && poll.closed_at) return false
        if (filter === 'weekly' && poll.type !== 'W') return false
        if (filter === 'community' && poll.type !== 'B') return false
        if (filter === 'closed' && !poll.closed_at) return false

        if (!needle) return true
        return (
          poll.question?.toLowerCase().includes(needle) ||
          poll.description?.toLowerCase().includes(needle) ||
          poll.options.some((opt) => opt.label?.toLowerCase().includes(needle))
        )
      })
      .sort((a, b) => {
        const closedDelta = Number(!!a.closed_at) - Number(!!b.closed_at)
        if (closedDelta !== 0) return closedDelta
        return new Date(b.created_at || 0) - new Date(a.created_at || 0)
      })
  }, [polls, filter, query])

  const hasActiveFilters = query.trim() !== '' || filter !== 'all'

  return (
    <div className="mx-auto max-w-3xl space-y-5 px-4 pb-32 pt-6 sm:pt-8">
      {/* ---------------- Hero ---------------- */}
      <section className="relative overflow-hidden rounded-3xl border border-heart-purple/25 bg-gradient-to-br from-heart-purple/25 via-heart-purple/5 to-transparent p-5 sm:p-7">
        <div className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full bg-heart-purple/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-12 h-44 w-44 rounded-full bg-heart-red/10 blur-3xl" />

        <div className="relative space-y-4">
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-heart-purple/30 bg-heart-purple/10 px-2.5 py-1 text-[9px] font-black uppercase tracking-[0.2em] text-heart-purple">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-heart-purple" />
              Live community board
            </span>

            {isAdmin && (
              <button
                type="button"
                onClick={() => setShowAdmin((prev) => !prev)}
                aria-expanded={showAdmin}
                className={`rounded-full border px-3 py-1 text-[9px] font-black uppercase tracking-[0.18em] transition-colors ${
                  showAdmin
                    ? 'border-heart-purple bg-heart-purple text-midnight'
                    : 'border-ink/15 bg-ink/[0.04] text-muted hover:border-heart-purple/40 hover:text-ink'
                }`}
              >
                {showAdmin ? 'Hide studio' : 'Admin studio'}
              </button>
            )}
          </div>

          <div>
            <h1 className="font-display text-4xl font-black italic leading-none tracking-tight text-ink sm:text-5xl">
              Polls
            </h1>
            <p className="mt-2 max-w-md text-xs leading-relaxed text-muted sm:text-sm">
              Vote for the people, topics and moments the community is talking about — then see who
              tops the board.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <StatTile value={stats.topics.toLocaleString()} label="Topics" />
            <StatTile
              value={stats.totalVotes.toLocaleString()}
              label="Votes"
              accent="text-heart-purple"
            />
            <StatTile
              value={stats.liveContests.toLocaleString()}
              label="Contests"
              accent="text-amber-600"
            />
          </div>
        </div>
      </section>

      {/* ---------------- Notice ---------------- */}
      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="fixed left-1/2 top-20 z-[70] w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 animate-riseIn"
        >
          <div className="flex items-start gap-2.5 rounded-2xl border border-ink/10 bg-midnight-surface/95 px-3.5 py-3 text-xs font-semibold text-ink shadow-2xl backdrop-blur-md">
            <span aria-hidden="true">{NOTICE_ICONS[notice.type] || NOTICE_ICONS.info}</span>
            <p className="min-w-0 flex-1 leading-snug">{notice.message}</p>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Dismiss notification"
              className="shrink-0 text-muted transition-colors hover:text-ink"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* ---------------- Admin studio ---------------- */}
      {isAdmin && showAdmin && (
        <section className="card animate-riseIn overflow-hidden border-heart-purple/25">
          <div className="flex items-center justify-between gap-3 border-b border-ink/10 bg-heart-purple/[0.06] px-4 py-3">
            <div>
              <h2 className="font-display text-sm font-black uppercase tracking-[0.16em] text-ink">
                New poll
              </h2>
              <p className="text-[10px] text-muted">Publish a ranking in a few taps.</p>
            </div>
            <button
              type="button"
              onClick={() => setShowAdmin(false)}
              className="rounded-lg border border-ink/15 px-2.5 py-1 text-[9px] font-black uppercase tracking-[0.16em] text-muted transition-colors hover:text-ink"
            >
              Close
            </button>
          </div>

          <form onSubmit={handleCreatePoll} className="space-y-4 p-4">
            <div className="flex gap-3">
              <div className="relative shrink-0">
                <label
                  className={`flex h-20 w-20 cursor-pointer items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed transition-colors ${
                    pollImage
                      ? 'border-solid border-heart-purple/50'
                      : 'border-ink/20 bg-ink/[0.03] hover:border-heart-purple/40'
                  }`}
                  title="Upload a cover image"
                >
                  {isUploadingPollImage ? (
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-heart-purple border-t-transparent" />
                  ) : pollImage ? (
                    <img src={pollImage} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <span className="flex flex-col items-center gap-0.5 text-muted">
                      <span className="text-lg">🖼️</span>
                      <span className="text-[8px] font-black uppercase tracking-wider">Cover</span>
                    </span>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handlePollImageUpload(e.target.files?.[0])}
                  />
                </label>
                {pollImage && (
                  <button
                    type="button"
                    onClick={() => setPollImage('')}
                    aria-label="Remove cover image"
                    className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-heart-red text-[9px] text-white shadow-lg"
                  >
                    ✕
                  </button>
                )}
              </div>

              <div className="min-w-0 flex-1 space-y-2">
                <input
                  type="text"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="What are we ranking?"
                  aria-label="Poll question"
                  className="input-field !py-2.5 text-sm font-bold"
                  required
                />
                <p className="text-[10px] leading-snug text-muted">
                  Keep it short and specific — the title is the hook.
                </p>
              </div>
            </div>

            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Rules, context or prize details (optional)…"
              aria-label="Poll description"
              className="input-field min-h-[70px] resize-none text-xs"
            />

            <div>
              <p className="mb-1.5 text-[9px] font-black uppercase tracking-[0.18em] text-muted">
                Poll mode
              </p>
              <div className="grid gap-2 sm:grid-cols-3">
                {POLL_TYPES.map((type) => {
                  const active = pollType === type.key
                  return (
                    <button
                      key={type.key}
                      type="button"
                      onClick={() => setPollType(type.key)}
                      aria-pressed={active}
                      className={`rounded-xl border p-2.5 text-left transition-all ${
                        active
                          ? 'border-heart-purple bg-heart-purple/10'
                          : 'border-ink/10 bg-ink/[0.03] hover:border-ink/20'
                      }`}
                    >
                      <span className="flex items-center gap-1.5">
                        <span aria-hidden="true">{type.icon}</span>
                        <span
                          className={`text-[9px] font-black uppercase tracking-[0.14em] ${
                            active ? 'text-heart-purple' : 'text-ink'
                          }`}
                        >
                          {type.title}
                        </span>
                      </span>
                      <span className="mt-0.5 block text-[10px] leading-snug text-muted">
                        {type.desc}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-[9px] font-black uppercase tracking-[0.18em] text-muted">
                Options
              </p>
              {options.map((opt, idx) => (
                <div
                  key={idx}
                  className="flex items-center gap-2 rounded-xl border border-ink/10 bg-ink/[0.03] p-1.5"
                >
                  <label
                    className="relative flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-dashed border-ink/20 bg-ink/[0.04] text-sm"
                    title="Upload an option image"
                  >
                    {opt.image_url ? (
                      <img src={opt.image_url} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <span aria-hidden="true">📷</span>
                    )}
                    {opt.uploading && (
                      <span className="absolute inset-0 flex items-center justify-center bg-midnight/70">
                        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-heart-purple border-t-transparent" />
                      </span>
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleOptionImageUpload(idx, e.target.files?.[0])}
                    />
                  </label>

                  <input
                    type="color"
                    value={opt.color}
                    onChange={(e) => updateOption(idx, { color: e.target.value })}
                    aria-label={`Color for option ${idx + 1}`}
                    className="h-7 w-7 shrink-0 cursor-pointer rounded-full border border-ink/10 bg-transparent p-0"
                  />

                  <input
                    type="text"
                    value={opt.label}
                    onChange={(e) => updateOption(idx, { label: e.target.value })}
                    placeholder={`Option ${idx + 1}`}
                    aria-label={`Option ${idx + 1} name`}
                    className="min-w-0 flex-1 bg-transparent px-1 text-xs font-bold text-ink outline-none placeholder:text-muted/50"
                    required
                  />

                  {options.length > 2 && (
                    <button
                      type="button"
                      onClick={() => removeOptionField(idx)}
                      aria-label={`Remove option ${idx + 1}`}
                      className="px-1.5 text-muted transition-colors hover:text-heart-red"
                    >
                      ✕
                    </button>
                  )}
                </div>
              ))}

              <button
                type="button"
                onClick={addOptionField}
                className="w-full rounded-xl border border-dashed border-ink/15 py-2 text-[9px] font-black uppercase tracking-[0.18em] text-muted transition-colors hover:border-heart-purple/40 hover:text-ink"
              >
                + Add option
              </button>
            </div>

            <button
              type="submit"
              disabled={publishing}
              className="btn-primary w-full !py-3 text-[10px] font-black uppercase tracking-[0.2em]"
            >
              {publishing ? 'Publishing…' : 'Publish poll'}
            </button>
          </form>
        </section>
      )}

      {/* ---------------- Toolbar ---------------- */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <svg
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search polls and options…"
              aria-label="Search polls"
              className="input-field !py-2.5 pl-10 pr-10 text-xs font-semibold"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-black text-muted transition-colors hover:text-ink"
              >
                ✕
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={fetchPolls}
            disabled={loading}
            aria-label="Refresh polls"
            className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl border border-ink/10 bg-ink/[0.04] text-muted transition-colors hover:border-heart-purple/40 hover:text-ink disabled:opacity-50"
          >
            <svg
              className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M21 12a9 9 0 1 1-2.64-6.36" />
              <path d="M21 3v6h-6" />
            </svg>
          </button>
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {FILTERS.map((item) => {
            const active = filter === item.key
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setFilter(item.key)}
                aria-pressed={active}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[9px] font-black uppercase tracking-[0.16em] transition-colors ${
                  active
                    ? 'border-transparent bg-ink text-midnight'
                    : 'border-ink/10 bg-ink/[0.04] text-muted hover:border-ink/20 hover:text-ink'
                }`}
              >
                {item.label}
                <span
                  className={`rounded-full px-1.5 py-0.5 font-mono text-[8px] ${
                    active ? 'bg-midnight/15 text-midnight' : 'bg-ink/10 text-muted'
                  }`}
                >
                  {filterCounts[item.key]}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {/* ---------------- Content ---------------- */}
      {loading && polls.length === 0 ? (
        <div className="space-y-3">
          <Skeleton className="h-40 w-full rounded-3xl" />
          <Skeleton className="h-28 w-full rounded-2xl" />
          <Skeleton className="h-28 w-full rounded-2xl" />
        </div>
      ) : error && polls.length === 0 ? (
        <div className="card flex flex-col items-center gap-3 px-6 py-12 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-heart-red/10 text-2xl">
            ⚠️
          </div>
          <div className="space-y-1">
            <h3 className="font-display text-lg font-black text-ink">Could not load polls</h3>
            <p className="max-w-xs text-xs leading-relaxed text-muted">{error}</p>
          </div>
          <button
            type="button"
            onClick={fetchPolls}
            className="rounded-xl border border-ink/15 px-4 py-2 text-[10px] font-black uppercase tracking-[0.16em] text-ink transition-colors hover:border-heart-purple/40"
          >
            Try again
          </button>
        </div>
      ) : visiblePolls.length === 0 ? (
        <div className="card flex flex-col items-center gap-3 px-6 py-14 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-heart-purple/10 text-2xl">
            🗳️
          </div>
          <div className="space-y-1">
            <h3 className="font-display text-lg font-black text-ink">
              {hasActiveFilters ? 'No polls match that' : 'No polls yet'}
            </h3>
            <p className="max-w-xs text-xs leading-relaxed text-muted">
              {hasActiveFilters
                ? 'Try a different filter or search term.'
                : isAdmin
                  ? 'Open the admin studio to publish the first ranking.'
                  : 'Check back soon — a new ranking is on the way.'}
            </p>
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setQuery('')
                setFilter('all')
              }}
              className="rounded-xl border border-ink/15 px-4 py-2 text-[10px] font-black uppercase tracking-[0.16em] text-ink transition-colors hover:border-heart-purple/40"
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {visiblePolls.map((poll, pollIndex) => {
            const isClosed = !!poll.closed_at
            const isExpanded = !!expandedPolls[poll.id]
            const typeMeta = TYPE_META[poll.type] || TYPE_META.A
            const displayOptions = poll.options
              .filter((opt) => opt.is_approved !== false || isAdmin)
              .sort((a, b) => (b.vote_count || 0) - (a.vote_count || 0))
            const totalVotes = displayOptions.reduce((sum, opt) => sum + (opt.vote_count || 0), 0)
            const leader = displayOptions[0]
            const runnerUp = displayOptions[1]
            const leaderGap = leader && runnerUp ? leader.vote_count - runnerUp.vote_count : 0
            const pendingCount = poll.options.filter((opt) => opt.is_approved === false).length
            const leaderPct = leader ? pctOf(leader.vote_count, totalVotes) : 0
            const hasVoted = !!poll.my_option_id

            return (
              <article
                key={poll.id}
                className={`card animate-riseIn overflow-hidden ${isClosed ? 'opacity-75' : ''}`}
                style={{ animationDelay: `${Math.min(pollIndex, 6) * 45}ms` }}
              >
                {/* Cover */}
                {poll.image_url && (
                  <div className="relative h-32 w-full overflow-hidden sm:h-40">
                    <img
                      src={poll.image_url}
                      alt=""
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-midnight-surface via-midnight-surface/40 to-transparent" />
                    <div className="absolute inset-x-4 top-4 flex flex-wrap gap-1.5">
                      <Badge className={typeMeta.className}>
                        <span aria-hidden="true">{typeMeta.icon}</span>
                        {typeMeta.label}
                      </Badge>
                      {isClosed && (
                        <Badge className="border-heart-red/30 bg-heart-red/10 text-heart-red">
                          Closed
                        </Badge>
                      )}
                      {poll.type === 'W' && !isClosed && (
                        <Badge className="border-amber-500/30 bg-amber-500/10 text-amber-600">
                          500 🪙 prize
                        </Badge>
                      )}
                    </div>
                  </div>
                )}

                <div className="p-4 sm:p-5">
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      onClick={() => togglePoll(poll.id)}
                      aria-expanded={isExpanded}
                      className="flex min-w-0 flex-1 items-start gap-3 text-left"
                    >
                      {!poll.image_url && <PollGlyph type={poll.type} />}

                      <div className="min-w-0 flex-1">
                        {!poll.image_url && (
                          <div className="mb-1.5 flex flex-wrap gap-1.5">
                            <Badge className={typeMeta.className}>{typeMeta.label}</Badge>
                            {isClosed && (
                              <Badge className="border-heart-red/30 bg-heart-red/10 text-heart-red">
                                Closed
                              </Badge>
                            )}
                            {poll.type === 'W' && !isClosed && (
                              <Badge className="border-amber-500/30 bg-amber-500/10 text-amber-600">
                                500 🪙 prize
                              </Badge>
                            )}
                          </div>
                        )}

                        <h2 className="font-display text-lg font-black leading-tight text-ink sm:text-2xl">
                          {poll.question}
                        </h2>

                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] font-bold uppercase tracking-wider text-muted">
                          <span>{totalVotes.toLocaleString()} votes</span>
                          <span className="h-1 w-1 rounded-full bg-muted/50" aria-hidden="true" />
                          <span>
                            {displayOptions.length} {displayOptions.length === 1 ? 'option' : 'options'}
                          </span>
                          {poll.created_at && (
                            <>
                              <span className="h-1 w-1 rounded-full bg-muted/50" aria-hidden="true" />
                              <span>{timeAgo(poll.created_at)}</span>
                            </>
                          )}
                          {hasVoted && !isClosed && (
                            <>
                              <span className="h-1 w-1 rounded-full bg-muted/50" aria-hidden="true" />
                              <span className="text-emerald-600">✓ Voted today</span>
                            </>
                          )}
                          {isAdmin && pendingCount > 0 && (
                            <>
                              <span className="h-1 w-1 rounded-full bg-muted/50" aria-hidden="true" />
                              <span className="text-amber-600">{pendingCount} pending</span>
                            </>
                          )}
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => togglePoll(poll.id)}
                      aria-expanded={isExpanded}
                      aria-label={isExpanded ? 'Collapse poll' : 'Expand poll'}
                      className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-ink/10 bg-ink/[0.04] text-muted transition-colors hover:border-heart-purple/40 hover:text-ink"
                    >
                      <svg
                        className={`h-4 w-4 transition-transform duration-300 ${
                          isExpanded ? 'rotate-180' : ''
                        }`}
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="m6 9 6 6 6-6" />
                      </svg>
                    </button>
                  </div>

                  {/* Description */}
                  {poll.description && (
                    <div className="mt-3">
                      <button
                        type="button"
                        onClick={() => toggleDescription(poll.id)}
                        aria-expanded={!!showDescription[poll.id]}
                        className="text-[9px] font-black uppercase tracking-[0.16em] text-heart-purple transition-opacity hover:opacity-80"
                      >
                        {showDescription[poll.id] ? '− Hide details' : '+ About this poll'}
                      </button>
                      {showDescription[poll.id] && (
                        <p className="mt-1.5 animate-fadeIn rounded-xl border border-ink/10 bg-ink/[0.03] p-2.5 text-[11px] leading-relaxed text-ink/80">
                          {poll.description}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Leader preview (collapsed) */}
                  {!isExpanded && leader && (
                    <div className="mt-3 rounded-xl border border-ink/10 bg-ink/[0.03] p-2.5">
                      {totalVotes > 0 ? (
                        <div className="flex items-center gap-2.5">
                          <span className="text-sm" aria-hidden="true">
                            {!isClosed && leaderGap > 0 ? '👑' : '🎯'}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="truncate text-xs font-bold text-ink">
                                {leader.label || 'Untitled option'}
                              </span>
                              <span className="shrink-0 font-mono text-[10px] font-black text-heart-purple">
                                {formatPct(leaderPct)}%
                              </span>
                            </div>
                            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-ink/10">
                              <div
                                className="h-full rounded-full transition-all duration-700"
                                style={{
                                  width: `${leaderPct > 0 ? Math.max(leaderPct, 2) : 0}%`,
                                  backgroundColor: leader.color || 'var(--color-heart-purple)',
                                }}
                              />
                            </div>
                          </div>
                        </div>
                      ) : (
                        <p className="py-0.5 text-center text-[9px] font-black uppercase tracking-[0.18em] text-muted">
                          No votes yet — be the first
                        </p>
                      )}
                      <button
                        type="button"
                        onClick={() => togglePoll(poll.id)}
                        className="mt-2 w-full text-center text-[9px] font-black uppercase tracking-[0.2em] text-muted transition-colors hover:text-heart-purple"
                      >
                        See full ranking →
                      </button>
                    </div>
                  )}

                  {/* Full ranking */}
                  {isExpanded && (
                    <div className="mt-4 space-y-2 animate-fadeIn">
                      {displayOptions.length === 0 && (
                        <p className="rounded-xl border border-dashed border-ink/15 p-4 text-center text-[11px] text-muted">
                          No options have been added yet.
                        </p>
                      )}

                      {displayOptions.map((option, index) => {
                        const pct = pctOf(option.vote_count, totalVotes)
                        const isSelected = poll.my_option_id === option.id
                        const isPending = option.is_approved === false
                        const isVotingFree = votingKey === `${option.id}:free`
                        const isVotingCoin = votingKey === `${option.id}:coin`
                        const gap = index > 0 && leader ? leader.vote_count - option.vote_count : 0
                        const barColor = option.color || 'var(--color-heart-purple)'
                        const barGlow =
                          index === 0 && totalVotes > 0 && option.color
                            ? `0 0 14px ${option.color}66`
                            : undefined

                        return (
                          <div
                            key={option.id}
                            className={`rounded-2xl border p-2.5 transition-colors sm:p-3 ${
                              isSelected
                                ? 'border-heart-purple/50 bg-heart-purple/10'
                                : isPending
                                  ? 'border-dashed border-amber-500/30 bg-amber-500/5'
                                  : 'border-ink/10 bg-ink/[0.025]'
                            }`}
                          >
                            <div className="flex items-center gap-2.5">
                              <RankMedal rank={index + 1} />
                              <OptionAvatar option={option} />

                              <div className="min-w-0 flex-1">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <p
                                        className={`truncate text-[13px] font-bold ${
                                          isPending ? 'text-muted' : 'text-ink'
                                        }`}
                                      >
                                        {option.label || 'Untitled option'}
                                      </p>
                                      {isPending && (
                                        <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[8px] font-black uppercase tracking-wider text-amber-600">
                                          Pending
                                        </span>
                                      )}
                                      {isSelected && (
                                        <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[8px] font-black uppercase tracking-wider text-emerald-600">
                                          Your vote
                                        </span>
                                      )}
                                    </div>

                                    <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[10px] font-medium text-muted">
                                      <span className="font-mono">
                                        {(option.vote_count || 0).toLocaleString()} votes
                                      </span>
                                      {index === 0 && totalVotes > 0 && runnerUp && (
                                        <span
                                          className={
                                            leaderGap > 0
                                              ? 'font-bold text-emerald-600'
                                              : 'font-bold text-amber-600'
                                          }
                                        >
                                          · {leaderGap > 0 ? `+${leaderGap} ahead` : 'tied'}
                                        </span>
                                      )}
                                      {gap > 0 && <span>· {gap.toLocaleString()} behind</span>}
                                    </p>
                                  </div>

                                  <span className="shrink-0 font-display text-lg font-black leading-none text-ink">
                                    {formatPct(pct)}
                                    <span className="text-[9px]">%</span>
                                  </span>
                                </div>

                                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-ink/10">
                                  <div
                                    className="h-full rounded-full transition-all duration-700"
                                    style={{
                                      width: `${pct > 0 ? Math.max(pct, 2) : 0}%`,
                                      backgroundColor: barColor,
                                      boxShadow: barGlow,
                                    }}
                                  />
                                </div>
                              </div>

                              <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center">
                                {!isClosed && !isPending && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleVote(option, false)}
                                      disabled={votingKey !== null || isSelected || hasVoted}
                                      aria-label={`Vote for ${option.label}`}
                                      title={
                                        hasVoted && !isSelected
                                          ? 'Your free vote for today is already used'
                                          : undefined
                                      }
                                      className={`h-8 rounded-lg px-2.5 text-[9px] font-black uppercase tracking-widest transition-all ${
                                        isSelected
                                          ? 'bg-heart-purple/20 text-heart-purple'
                                          : 'bg-heart-purple text-midnight hover:brightness-110 active:scale-95'
                                      } disabled:opacity-60`}
                                    >
                                      {isVotingFree ? '…' : isSelected ? 'Voted' : 'Vote'}
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => handleVote(option, true)}
                                      disabled={votingKey !== null}
                                      aria-label={`Cast an extra vote for ${option.label} for 1 coin`}
                                      title="Extra vote · 1 coin"
                                      className="flex h-8 items-center gap-0.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2 text-[9px] font-black text-amber-600 transition-all hover:bg-amber-500 hover:text-midnight active:scale-95 disabled:opacity-50"
                                    >
                                      {isVotingCoin ? '…' : '🪙1'}
                                    </button>
                                  </>
                                )}

                                {isAdmin && isPending && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleApproveOption(option.id)}
                                      disabled={busyOptionId === option.id}
                                      aria-label={`Approve ${option.label}`}
                                      title="Approve suggestion"
                                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-[10px] font-black text-emerald-600 transition-colors hover:bg-emerald-500 hover:text-midnight disabled:opacity-50"
                                    >
                                      ✓
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleRejectOption(option.id)}
                                      disabled={busyOptionId === option.id}
                                      aria-label={`Reject ${option.label}`}
                                      title="Reject suggestion"
                                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-heart-red/30 bg-heart-red/10 text-[10px] font-black text-heart-red transition-colors hover:bg-heart-red hover:text-white disabled:opacity-50"
                                    >
                                      ✕
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>
                        )
                      })}

                      {/* Weekly contest entry */}
                      {poll.type === 'W' && !isClosed && (
                        <div className="mt-1 overflow-hidden rounded-2xl border border-amber-500/30 bg-gradient-to-r from-amber-500/10 to-transparent p-3.5">
                          <div className="flex items-center gap-3">
                            <span className="text-2xl" aria-hidden="true">
                              🏆
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="text-[10px] font-black uppercase tracking-[0.16em] text-amber-600">
                                Weekly contest
                              </p>
                              <p className="text-[10px] text-muted">
                                Entry 10 coins · Winner takes 500 coins
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleJoinContest(poll.id)}
                            disabled={joiningId === poll.id}
                            className="mt-3 w-full rounded-xl border border-amber-500/40 bg-amber-500/15 py-2.5 text-[9px] font-black uppercase tracking-[0.2em] text-amber-600 transition-colors hover:bg-amber-500 hover:text-midnight disabled:opacity-60"
                          >
                            {joiningId === poll.id ? 'Joining…' : 'Join the contest'}
                          </button>
                        </div>
                      )}

                      {/* Community suggestion */}
                      {poll.type === 'B' && !isClosed && (
                        <div className="mt-1 rounded-2xl border border-dashed border-heart-purple/30 bg-heart-purple/[0.04] p-2.5">
                          <div className="flex items-center gap-2">
                            <span aria-hidden="true">💡</span>
                            <input
                              type="text"
                              value={optionDrafts[poll.id] || ''}
                              onChange={(e) =>
                                setOptionDrafts((prev) => ({ ...prev, [poll.id]: e.target.value }))
                              }
                              placeholder="Suggest an option…"
                              aria-label={`Suggest an option for ${poll.question}`}
                              className="min-w-0 flex-1 bg-transparent text-xs font-semibold text-ink outline-none placeholder:text-muted/60"
                            />
                            <button
                              type="button"
                              onClick={() => handleSubmitUserOption(poll.id)}
                              disabled={
                                submittingOptionId === poll.id || !(optionDrafts[poll.id] || '').trim()
                              }
                              className="rounded-lg bg-heart-purple px-3 py-1.5 text-[9px] font-black uppercase tracking-widest text-midnight transition-all hover:brightness-110 disabled:opacity-40"
                            >
                              {submittingOptionId === poll.id ? '…' : 'Send'}
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Admin actions */}
                      {isAdmin && (
                        <div className="mt-1 flex items-center justify-between gap-2 border-t border-ink/10 pt-3">
                          <span className="text-[8px] font-black uppercase tracking-[0.18em] text-muted">
                            Admin
                          </span>
                          <div className="flex gap-2">
                            {!isClosed && (
                              <button
                                type="button"
                                onClick={() => handleClose(poll)}
                                className="rounded-lg border border-amber-500/30 px-3 py-1.5 text-[9px] font-black uppercase tracking-widest text-amber-600 transition-colors hover:bg-amber-500/10"
                              >
                                Close poll
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDelete(poll.id)}
                              className="rounded-lg border border-heart-red/30 px-3 py-1.5 text-[9px] font-black uppercase tracking-widest text-heart-red transition-colors hover:bg-heart-red/10"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
