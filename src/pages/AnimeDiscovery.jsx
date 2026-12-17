import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../supabaseClient'

const API = 'https://graphql.anilist.co'
const CACHE_TTL = 5 * 60 * 1000
const cache = new Map()
const inFlight = new Map()
let requestQueue = Promise.resolve()
let lastRequestAt = 0
// AniList is currently in a reduced-rate period. Stay below its temporary 30 RPM cap.
const REQUEST_GAP = 2500
const GENRES = [
  { name: 'Action', id: 1 }, { name: 'Comedy', id: 4 }, { name: 'Fantasy', id: 10 },
  { name: 'Sci-Fi', id: 24 }, { name: 'Romance', id: 22 },
]

function wait(ms) { return new Promise((resolve) => window.setTimeout(resolve, ms)) }

async function waitForAniListSlot() {
  const scheduled = requestQueue.then(async () => {
    const pause = Math.max(0, REQUEST_GAP - (Date.now() - lastRequestAt))
    if (pause) await wait(pause)
    lastRequestAt = Date.now()
  })
  requestQueue = scheduled.catch(() => {})
  await scheduled
}

const ANIME_FIELDS = `
  id idMal title { romaji english native } description episodes status averageScore
  coverImage { large extraLarge }
  studios(isMain: true) { nodes { name } }
  trailer { id site }
  nextAiringEpisode { airingAt timeUntilAiring episode }
`

const SEASON_QUERY = `query SeasonalAnime($season: MediaSeason!, $year: Int!) {
  Page(page: 1, perPage: 18) {
    media(type: ANIME, season: $season, seasonYear: $year, isAdult: false, sort: POPULARITY_DESC) {
      ${ANIME_FIELDS}
      airingSchedule(notYetAired: true, perPage: 1) { nodes { airingAt episode } }
    }
  }
}`

const SEARCH_QUERY = `query BrowseAnime($search: String, $genres: [String], $page: Int!) {
  Page(page: $page, perPage: 20) {
    media(type: ANIME, search: $search, genre_in: $genres, isAdult: false, sort: SCORE_DESC) {
      ${ANIME_FIELDS}
    }
  }
}`

const CHARACTER_QUERY = `query CharacterBattlePool {
  Page(page: 1, perPage: 50) {
    characters(sort: FAVOURITES_DESC) {
      id
      name { full }
      image { large }
      media(sort: POPULARITY_DESC, type: ANIME) {
        nodes { id title { english romaji } coverImage { large } }
      }
    }
  }
}`

function chooseBattlePair(characters) {
  const eligible = characters.filter((character) => character.name && character.image && character.show)
  if (eligible.length < 2) return []
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const firstIndex = Math.floor(Math.random() * eligible.length)
    const first = eligible[firstIndex]
    const otherShows = eligible.filter((character) => character.showId !== first.showId)
    if (!otherShows.length) return []
    const second = otherShows[Math.floor(Math.random() * otherShows.length)]
    if (first.id !== second.id) return [first, second]
  }
  return []
}

function CharacterBattle({ user }) {
  const [characters, setCharacters] = useState([])
  const [round, setRound] = useState(null)
  const [now, setNow] = useState(Date.now())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [submittingVote, setSubmittingVote] = useState(false)
  const [characterRetry, setCharacterRetry] = useState(0)
  const [discussionOpen, setDiscussionOpen] = useState(false)

  useEffect(() => {
    let active = true
    waitForAniListSlot().then(() => fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query: CHARACTER_QUERY }),
    })).then(async (response) => {
      if (!response.ok) {
        const waitSeconds = Number(response.headers.get('Retry-After')) || 60
        throw new Error(response.status === 429 ? `AniList rate limit reached. Try again in about ${waitSeconds} seconds.` : 'Character data is unavailable right now.')
      }
      const body = await response.json()
      if (body.errors?.length) {
        const apiError = new Error(body.errors[0].message || 'Character data is unavailable right now.')
        apiError.status = body.errors[0].status
        apiError.retryAfter = Number(response.headers.get('Retry-After'))
        if (apiError.status === 429) apiError.message = `AniList rate limit reached. Try again in about ${apiError.retryAfter || 60} seconds.`
        throw apiError
      }
      const list = (body.data?.Page?.characters || []).map((character) => {
        const show = character.media?.nodes?.find((media) => media?.id && (media.title?.english || media.title?.romaji))
        if (!show) return null
        return {
          id: character.id,
          name: character.name?.full,
          image: character.image?.large,
          showId: show.id,
          show: show.title.english || show.title.romaji,
          showImage: show.coverImage?.large,
        }
      }).filter((character) => character?.name && character.image)
      if (!active) return
      setCharacters(list)
      if (list.length < 2) setLoading(false)
    }).catch((loadError) => { if (active) { setError(loadError.message || 'Could not load the character battle.'); setLoading(false) } })
    return () => { active = false }
  }, [characterRetry])

  const refreshBattle = useCallback(async (pool = characters) => {
    if (pool.length < 2) return
    const candidates = chooseBattlePair(pool)
    if (candidates.length !== 2) return
    const { data, error: requestError } = await supabase.rpc('get_anime_character_battle', {
      p_candidates: candidates.map(({ id, name, image, showId, show }) => ({ id, name, image, showId, show })),
    })
    if (requestError) throw requestError
    setRound({
      id: data.round_id,
      pair: data.characters || [],
      endsAt: new Date(data.ends_at).getTime(),
      votes: data.votes || {},
      myVote: data.my_vote == null ? null : Number(data.my_vote),
      lastResult: data.last_result || null,
    })
    setError('')
    setLoading(false)
  }, [characters])

  useEffect(() => {
    if (characters.length < 2) return undefined
    let active = true
    const load = () => refreshBattle().catch((loadError) => {
      if (active) { setError(loadError.message || 'Could not load the character battle.'); setLoading(false) }
    })
    load()
    const poll = window.setInterval(load, 20000)
    const clock = window.setInterval(() => setNow(Date.now()), 1000)
    return () => { active = false; window.clearInterval(poll); window.clearInterval(clock) }
  }, [characters, refreshBattle])

  const vote = async (character) => {
    if (!user || !round || round.myVote || submittingVote || now >= round.endsAt) return
    setSubmittingVote(true)
    try {
      const { error: voteError } = await supabase.rpc('vote_anime_character_battle', { p_character_id: Number(character.id) })
      if (voteError) { setError(voteError.message || 'Your vote could not be recorded.'); return }
      await refreshBattle()
    } catch (voteError) {
      setError(voteError.message || 'Your vote could not be recorded.')
    } finally {
      setSubmittingVote(false)
    }
  }

  const timeLeft = Math.max(0, (round?.endsAt || 0) - now)
  const countdown = `${Math.floor(timeLeft / 3600000)}h ${Math.floor((timeLeft % 3600000) / 60000)}m`
  const pair = round?.pair || []
  const result = round?.lastResult
  const announcement = result ? result.tie
    ? `The last 24-hour battle ended in a tie: ${result.first?.name} and ${result.second?.name} each received ${result.first_votes} ${result.first_votes === 1 ? 'vote' : 'votes'}.`
    : `${result.winner?.name} (${result.winner?.show}) won the last 24-hour battle with ${result.votes} ${result.votes === 1 ? 'vote' : 'votes'}!`
    : ''

  return <section aria-labelledby="character-battle-title" className="rounded-3xl border border-heart-purple/25 bg-gradient-to-br from-heart-purple/10 via-midnight-surface to-midnight-surface p-5 sm:p-7">
    <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-black uppercase tracking-[.22em] text-heart-purple">One matchup every 24 hours</p><h2 id="character-battle-title" className="mt-1 text-2xl font-black">Character Battle</h2><p className="mt-1 text-sm text-muted">Two characters from different anime. Vote before the round ends.</p></div>{pair.length === 2 && <p className="rounded-full border border-midnight-border px-4 py-2 text-xs font-bold text-muted">Winner in {countdown}</p>}</div>
    {announcement && <p role="status" className="mt-4 rounded-2xl border border-heart-purple/30 bg-heart-purple/10 p-4 text-sm font-bold text-ink">{announcement}</p>}
    {loading ? <div className="mt-5 h-48 animate-pulse rounded-2xl bg-midnight-card" /> : error && !round ? <div role="status" className="mt-5 text-sm text-muted"><p>{error}</p><button type="button" onClick={() => { setError(''); setLoading(true); setCharacterRetry((value) => value + 1) }} className="mt-3 rounded-full border border-midnight-border px-4 py-2 text-xs font-bold hover:text-ink">Try again</button></div> : pair.length !== 2 ? <p className="mt-5 text-sm text-muted">There aren’t enough characters for a matchup right now. Try again later.</p> : <div className="mt-5 grid gap-4 sm:grid-cols-[1fr_auto_1fr] sm:items-stretch">
      {pair.map((character) => <div key={character.id} className="overflow-hidden rounded-2xl border border-midnight-border bg-midnight-card/70"><div className="grid min-h-40 grid-cols-[7rem_1fr] sm:grid-cols-[8rem_1fr]"><img src={character.image} alt={character.name} loading="lazy" className="h-full min-h-40 w-full object-cover" /><div className="flex min-w-0 flex-col justify-center p-4"><p className="text-xs font-bold uppercase tracking-wider text-muted">{character.show}</p><h3 className="mt-1 line-clamp-2 text-lg font-black text-ink">{character.name}</h3><p className="mt-3 text-xs font-bold text-heart-purple">{round?.votes?.[character.id] || 0} {(round?.votes?.[character.id] || 0) === 1 ? 'vote' : 'votes'}</p><button type="button" disabled={!user || Boolean(round?.myVote) || submittingVote || now >= (round?.endsAt || 0)} onClick={() => vote(character)} className={`mt-3 rounded-full px-4 py-2 text-xs font-black transition disabled:cursor-default ${round?.myVote === Number(character.id) ? 'bg-heart-purple text-white' : 'bg-heart-purple/15 text-heart-purple hover:bg-heart-purple hover:text-white disabled:opacity-50'}`}>{!user ? 'Sign in to vote' : round?.myVote === Number(character.id) ? 'Your vote' : submittingVote ? 'Saving…' : round?.myVote ? 'Voted' : 'Vote'}</button></div></div></div>)}
      <div className="hidden items-center justify-center text-xs font-black text-muted sm:flex">VS</div>
    </div>}{error && round && <p role="status" className="mt-3 text-xs text-heart-red">{error}</p>}
    {round && pair.length === 2 && <button type="button" onClick={() => setDiscussionOpen(true)} className="mt-5 inline-flex items-center gap-2 rounded-full border border-midnight-border bg-midnight-card/70 px-4 py-2.5 text-sm font-bold text-ink transition hover:border-heart-purple/50 hover:text-heart-purple"><span aria-hidden="true">💬</span> Comments</button>}
    {discussionOpen && round && <BattleDiscussion key={round.id} round={round} user={user} onClose={() => setDiscussionOpen(false)} />}
  </section>
}

function BattleDiscussion({ round, user, onClose }) {
  const [comments, setComments] = useState([])
  const [draft, setDraft] = useState('')
  const [replyTo, setReplyTo] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const loadComments = useCallback(async () => {
    const { data, error: loadError } = await supabase.rpc('get_anime_character_battle_comments', { p_round_id: round.id })
    if (loadError) throw loadError
    setComments(Array.isArray(data) ? data : [])
    setLoading(false)
    setError('')
  }, [round.id])

  useEffect(() => {
    let active = true
    const load = async () => {
      try { await loadComments() } catch (loadError) { if (active) { setError(loadError.message || 'Could not load comments.'); setLoading(false) } }
    }
    load()
    const poll = window.setInterval(load, 20000)
    return () => { active = false; window.clearInterval(poll) }
  }, [loadComments])

  const submit = async (event) => {
    event.preventDefault()
    if (!user || !round.myVote || !draft.trim() || busy) return
    setBusy(true)
    try {
      const { error: postError } = await supabase.rpc('post_anime_character_battle_comment', {
        p_round_id: round.id,
        p_body: draft.trim(),
        p_parent_id: replyTo?.id || null,
      })
      if (postError) throw postError
      setDraft('')
      setReplyTo(null)
      await loadComments()
    } catch (postError) {
      setError(postError.message || 'Could not post your comment.')
    } finally { setBusy(false) }
  }

  const toggleLike = async (comment) => {
    if (!user || busy) return
    setBusy(true)
    try {
      const { error: likeError } = await supabase.rpc('toggle_anime_character_battle_comment_like', { p_comment_id: comment.id })
      if (likeError) throw likeError
      await loadComments()
    } catch (likeError) {
      setError(likeError.message || 'Could not update the like.')
    } finally { setBusy(false) }
  }

  const repliesByParent = useMemo(() => comments.reduce((groups, comment) => {
    if (comment.parent_id) groups[comment.parent_id] = [...(groups[comment.parent_id] || []), comment]
    return groups
  }, {}), [comments])
  const roots = comments.filter((comment) => !comment.parent_id)
  const votedCharacter = round.pair.find((character) => Number(character.id) === Number(round.myVote))

  return <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/70 sm:items-center sm:p-5" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section role="dialog" aria-modal="true" aria-labelledby="battle-comments-title" className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl border border-midnight-border bg-midnight-surface shadow-2xl sm:rounded-3xl">
      <header className="flex items-center justify-between border-b border-midnight-border px-5 py-4"><div><h2 id="battle-comments-title" className="font-black text-ink">Battle comments</h2><p className="mt-0.5 text-xs text-muted">{comments.length} comments · vote choice is shown with every comment</p></div><button type="button" onClick={onClose} aria-label="Close comments" className="rounded-full px-3 py-1 text-2xl leading-none text-muted hover:bg-midnight-card hover:text-ink">×</button></header>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4" aria-live="polite">
        {loading ? <div className="py-12 text-center text-sm text-muted">Loading comments…</div> : roots.length === 0 ? <div className="py-12 text-center text-sm text-muted">No comments yet. Vote and start the conversation.</div> : roots.map((comment) => {
          const replies = repliesByParent[comment.id] || []
          const choice = round.pair.find((character) => Number(character.id) === Number(comment.vote_character_id))
          return <article key={comment.id} className="flex gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-full bg-heart-purple/15 text-xs font-black text-heart-purple">{comment.avatar_url ? <img src={comment.avatar_url} alt="" className="h-full w-full object-cover" /> : (comment.display_name || comment.username || '?').slice(0, 1).toUpperCase()}</span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="text-xs font-black text-ink">{comment.display_name || comment.username}</span><span className="text-[10px] text-muted">@{comment.username}</span><time className="text-[10px] text-muted">{new Date(comment.created_at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</time></div>
              <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-5 text-ink">{comment.body}</p>
              {choice && <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-heart-purple/10 px-2.5 py-1 text-[10px] font-bold text-heart-purple"><span aria-hidden="true">🗳</span> Voted for {choice.name}</span>}
              <div className="mt-2 flex items-center gap-4 text-[11px] font-bold text-muted"><button type="button" disabled={!user || busy} onClick={() => toggleLike(comment)} className={`inline-flex items-center gap-1 transition hover:text-heart-red disabled:opacity-50 ${comment.liked_by_me ? 'text-heart-red' : ''}`} aria-label={comment.liked_by_me ? 'Unlike comment' : 'Like comment'}><span aria-hidden="true">{comment.liked_by_me ? '♥' : '♡'}</span> {comment.like_count || 0}</button><button type="button" disabled={!user || !round.myVote} onClick={() => setReplyTo(comment)} className="transition hover:text-heart-purple disabled:opacity-50">Reply</button></div>
              {replies.length > 0 && <div className="mt-3 space-y-3 border-l border-midnight-border pl-3">{replies.map((reply) => {
                const replyChoice = round.pair.find((character) => Number(character.id) === Number(reply.vote_character_id))
                return <div key={reply.id} className="flex gap-2.5"><span className="grid h-7 w-7 shrink-0 place-items-center overflow-hidden rounded-full bg-midnight-card text-[10px] font-black text-muted">{reply.avatar_url ? <img src={reply.avatar_url} alt="" className="h-full w-full object-cover" /> : (reply.display_name || reply.username || '?').slice(0, 1).toUpperCase()}</span><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-x-2"><span className="text-xs font-black text-ink">{reply.display_name || reply.username}</span><span className="text-[10px] text-muted">@{reply.username}</span></div><p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink">{reply.body}</p>{replyChoice && <span className="mt-1 inline-flex rounded-full bg-heart-purple/10 px-2 py-0.5 text-[10px] font-bold text-heart-purple">Voted for {replyChoice.name}</span>}<button type="button" disabled={!user || busy} onClick={() => toggleLike(reply)} className={`mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-muted hover:text-heart-red disabled:opacity-50 ${reply.liked_by_me ? 'text-heart-red' : ''}`}><span aria-hidden="true">{reply.liked_by_me ? '♥' : '♡'}</span> {reply.like_count || 0}</button></div></div>
              })}</div>}
            </div>
          </article>
        })}
      </div>
      <footer className="border-t border-midnight-border p-4">
        {error && <p role="alert" className="mb-2 text-xs text-heart-red">{error}</p>}
        {replyTo && <div className="mb-2 flex items-center justify-between rounded-xl bg-midnight-card px-3 py-2 text-xs text-muted"><span>Replying to @{replyTo.username}</span><button type="button" onClick={() => setReplyTo(null)} className="font-bold text-ink">Cancel</button></div>}
        {!user ? <p className="text-center text-xs text-muted">Sign in to comment, reply, or like.</p> : !round.myVote ? <p className="text-center text-xs text-muted">Vote in this battle to join the discussion.</p> : <form onSubmit={submit} className="flex items-end gap-2"><div className="min-w-0 flex-1"><p className="mb-1 text-[10px] font-bold text-heart-purple">You voted for {votedCharacter?.name || 'a character'}</p><textarea value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={500} rows={1} placeholder={replyTo ? 'Write a reply…' : 'Add a comment…'} className="max-h-24 min-h-11 w-full resize-y rounded-2xl border border-midnight-border bg-midnight-card px-4 py-3 text-sm text-ink outline-none placeholder:text-muted focus:border-heart-purple" /></div><button type="submit" disabled={!draft.trim() || busy} className="mb-0.5 rounded-full bg-heart-purple px-4 py-3 text-xs font-black text-white disabled:opacity-50">{busy ? '…' : replyTo ? 'Reply' : 'Post'}</button></form>}
      </footer>
    </section>
  </div>
}

function normalizeAnime(item) {
  const date = item.nextAiringEpisode?.airingAt || item.airingSchedule?.nodes?.[0]?.airingAt
  const day = date ? new Date(date * 1000).toLocaleDateString(undefined, { weekday: 'long' }) : ''
  const description = item.description?.replace(/<br\s*\/?\s*>/gi, '\n').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>') || ''
  const image = item.coverImage?.extraLarge || item.coverImage?.large
  return {
    mal_id: item.idMal || `anilist-${item.id}`,
    title: item.title?.english || item.title?.romaji || item.title?.native || 'Untitled anime',
    title_english: item.title?.english || '',
    synopsis: description,
    score: item.averageScore == null ? null : (item.averageScore / 10).toFixed(1),
    status: item.status?.replaceAll('_', ' ') || 'Unknown',
    episodes: item.episodes ?? (item.nextAiringEpisode ? `Airing · ep ${item.nextAiringEpisode.episode}` : null),
    studios: item.studios?.nodes || [],
    broadcast: { day },
    images: { jpg: { large_image_url: image, image_url: image } },
    trailer: item.trailer?.site === 'youtube' && item.trailer.id
      ? { embed_url: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(item.trailer.id)}` }
      : null,
  }
}

async function queryAniList(query, variables, cacheKey) {
  const key = cacheKey
  const saved = cache.get(key)
  if (saved && Date.now() - saved.time < CACHE_TTL) return saved.data
  if (inFlight.has(key)) return inFlight.get(key)

  const request = (async () => {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await waitForAniListSlot()

      const controller = new AbortController()
      const timeout = window.setTimeout(() => controller.abort(), 20000)
      try {
        const response = await fetch(API, {
          method: 'POST',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ query, variables }),
        })
        if (!response.ok) {
          const error = new Error(response.status === 429 ? 'AniList is rate limiting requests. Please wait a moment and retry.' : `AniList returned ${response.status}.`)
          error.status = response.status
          error.retryAfter = Number(response.headers.get('Retry-After'))
          throw error
        }
        const body = await response.json()
          if (body.errors?.length) {
            const apiError = new Error(body.errors.map((item) => item.message).join(' '))
            apiError.status = body.errors[0].status
            apiError.retryAfter = Number(response.headers.get('Retry-After'))
            throw apiError
          }
        const data = (body.data?.Page?.media || []).map(normalizeAnime)
        cache.set(key, { data, time: Date.now() })
        return data
      } catch (error) {
        const canRetry = attempt < 2 && (!error.status || error.status === 429 || error.status >= 500)
        if (!canRetry) {
          if (saved?.data) return saved.data
          if (error.name === 'AbortError') throw new Error('The anime service timed out. Please try again.')
          if (!error.status) throw new Error('Could not reach AniList. Check your connection and try again.')
          throw error
        }
        const retryDelay = error.retryAfter > 0 ? error.retryAfter * 1000 : error.status === 429 ? 60000 : 900 * (attempt + 1)
        await wait(retryDelay)
      } finally {
        window.clearTimeout(timeout)
      }
    }
    return []
  })()
  inFlight.set(key, request)
  try { return await request } finally { inFlight.delete(key) }
}

function Icon({ name, className = 'h-5 w-5' }) {
  const common = { className, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }
  if (name === 'heart') return <svg {...common}><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z" /></svg>
  if (name === 'search') return <svg {...common}><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
  if (name === 'star') return <svg {...common}><path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z" fill="currentColor" /></svg>
  if (name === 'play') return <svg {...common}><path d="m8 5 11 7-11 7V5Z" /></svg>
  return <svg {...common}><path d="m18 15-6-6-6 6" /></svg>
}

function Poster({ anime, className = '' }) {
  const [failed, setFailed] = useState(false)
  const image = anime?.images?.jpg?.large_image_url || anime?.images?.jpg?.image_url || anime?.images?.webp?.image_url
  return image && !failed
    ? <img src={image} alt={`${anime.title} poster`} loading="lazy" onError={() => setFailed(true)} className={`h-full w-full object-cover ${className}`} />
    : <div className={`flex h-full w-full items-center justify-center bg-midnight-card p-4 text-center text-sm font-bold text-muted ${className}`}>No poster available</div>
}

function AnimeCard({ anime, saved, onToggle, onSelect, compact = false }) {
  return <article className={`group overflow-hidden rounded-2xl border border-midnight-border bg-midnight-surface transition hover:-translate-y-1 hover:border-heart-purple/60 ${compact ? 'w-40 shrink-0 sm:w-48' : ''}`}>
    <button type="button" onClick={() => onSelect(anime)} className={`relative block w-full overflow-hidden bg-midnight-card text-left ${compact ? 'aspect-[3/4]' : 'aspect-[3/4]'}`} aria-label={`View details for ${anime.title}`}>
      <Poster anime={anime} />
      <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-black/75 px-2 py-1 text-xs font-black text-heart-yellow"><Icon name="star" className="h-3.5 w-3.5" />{anime.score ?? '—'}</span>
    </button>
    <div className="p-3">
      <div className="flex items-start justify-between gap-2">
        <button type="button" onClick={() => onSelect(anime)} className="line-clamp-2 min-h-10 text-left text-sm font-bold text-ink hover:text-heart-purple">{anime.title}</button>
        <button type="button" onClick={() => onToggle(anime)} className={`shrink-0 rounded-full p-1.5 transition ${saved ? 'text-heart-red' : 'text-muted hover:text-heart-red'}`} aria-label={saved ? `Remove ${anime.title} from My List` : `Add ${anime.title} to My List`} aria-pressed={saved}><Icon name="heart" className="h-5 w-5" /></button>
      </div>
      <p className="mt-1 truncate text-xs text-muted">{anime.broadcast?.day || anime.status || 'Anime'}</p>
    </div>
  </article>
}

function AnimeModal({ anime, onClose, saved, onToggle }) {
  useEffect(() => {
    if (!anime) return undefined
    const handleKey = (event) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [anime, onClose])
  if (!anime) return null
  return <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/80 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section role="dialog" aria-modal="true" aria-labelledby="anime-modal-title" className="my-auto max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-3xl border border-midnight-border bg-midnight-surface shadow-2xl">
      <div className="flex items-center justify-between border-b border-midnight-border px-5 py-4"><p className="text-xs font-black uppercase tracking-[.2em] text-heart-purple">Anime details</p><button type="button" onClick={onClose} className="rounded-full px-3 py-1 text-2xl text-muted hover:bg-midnight-card hover:text-ink" aria-label="Close details">×</button></div>
      <div className="grid gap-6 p-5 sm:grid-cols-[180px_1fr] sm:p-7"><div className="mx-auto aspect-[3/4] w-44 overflow-hidden rounded-xl bg-midnight-card sm:mx-0"><Poster anime={anime} /></div>
        <div><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 id="anime-modal-title" className="text-2xl font-black text-ink">{anime.title}</h2>{anime.title_english && anime.title_english !== anime.title && <p className="mt-1 text-sm text-muted">{anime.title_english}</p>}</div><button type="button" onClick={() => onToggle(anime)} className={`inline-flex items-center gap-2 rounded-full border border-midnight-border px-4 py-2 text-sm font-bold ${saved ? 'text-heart-red' : 'text-ink hover:text-heart-red'}`}><Icon name="heart" />{saved ? 'In My List' : 'Add to My List'}</button></div>
          <div className="mt-4 flex flex-wrap gap-2 text-xs font-bold"><span className="rounded-full bg-midnight-card px-3 py-1.5 text-heart-yellow">★ {anime.score ?? 'Unrated'}</span><span className="rounded-full bg-midnight-card px-3 py-1.5 text-ink">{anime.status || 'Status unknown'}</span><span className="rounded-full bg-midnight-card px-3 py-1.5 text-ink">{anime.episodes ?? '—'} episodes</span></div>
          <p className="mt-5 text-sm font-bold text-ink">Studio{anime.studios?.length === 1 ? '' : 's'} <span className="font-normal text-muted">{anime.studios?.map((studio) => studio.name).join(', ') || 'Not listed'}</span></p>
          <h3 className="mt-5 text-sm font-black text-ink">Synopsis</h3><p className="mt-2 whitespace-pre-line text-sm leading-6 text-muted">{anime.synopsis || 'No synopsis is available.'}</p>
        </div></div>
      {anime.trailer?.embed_url && <div className="px-5 pb-6 sm:px-7"><h3 className="mb-3 text-sm font-black text-ink">Trailer</h3><div className="aspect-video overflow-hidden rounded-2xl bg-black"><iframe className="h-full w-full" src={anime.trailer.embed_url} title={`${anime.title} trailer`} loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen /></div></div>}
    </section>
  </div>
}

function Skeletons({ horizontal = false }) { return <div className={horizontal ? 'flex gap-4 overflow-hidden' : 'grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5'}>{Array.from({ length: horizontal ? 5 : 10 }, (_, i) => <div key={i} className={`animate-pulse overflow-hidden rounded-2xl border border-midnight-border bg-midnight-surface ${horizontal ? 'w-40 shrink-0 sm:w-48' : ''}`}><div className="aspect-[3/4] bg-midnight-card" /><div className="space-y-2 p-3"><div className="h-3 w-4/5 rounded bg-midnight-card" /><div className="h-3 w-1/2 rounded bg-midnight-card" /></div></div>)}</div> }

export default function AnimeDiscovery() {
  const { user } = useAuth()
  const watchlistKey = `crushcounter-anime-watchlist-${user?.id || 'guest'}`
  const [seasonal, setSeasonal] = useState([])
  const [results, setResults] = useState([])
  const [watchlist, setWatchlist] = useState([])
  const [query, setQuery] = useState('')
  const searchInputRef = useRef(null)
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [genre, setGenre] = useState(null)
  const [activeTab, setActiveTab] = useState('discover')
  const [seasonLoading, setSeasonLoading] = useState(true)
  const [resultsLoading, setResultsLoading] = useState(true)
  const [seasonError, setSeasonError] = useState('')
  const [resultsError, setResultsError] = useState('')
  const [selectedAnime, setSelectedAnime] = useState(null)
  const [resultsRetry, setResultsRetry] = useState(0)
  const [seasonRetry, setSeasonRetry] = useState(0)

  const now = new Date()
  const season = now.getMonth() < 3 ? 'WINTER' : now.getMonth() < 6 ? 'SPRING' : now.getMonth() < 9 ? 'SUMMER' : 'FALL'

  useEffect(() => {
    try { setWatchlist(JSON.parse(localStorage.getItem(watchlistKey) || '[]')) } catch { setWatchlist([]) }
  }, [watchlistKey])

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 400)
    return () => window.clearTimeout(timer)
  }, [query])

  useEffect(() => {
    let active = true
    setSeasonLoading(true); setSeasonError('')
    const variables = { season, year: now.getFullYear() }
    const key = `season:${season}:${variables.year}`
    queryAniList(SEASON_QUERY, variables, key).then((data) => { if (active) setSeasonal(data) }).catch((error) => { if (active) setSeasonError(error.message || 'Could not load this season.') }).finally(() => { if (active) setSeasonLoading(false) })
    return () => { active = false }
  }, [season, now.getFullYear(), seasonRetry])

  useEffect(() => {
    let active = true
    setResultsLoading(true); setResultsError('')
    const genreName = GENRES.find((item) => item.id === genre)?.name
    const variables = { search: debouncedQuery || null, genres: genreName ? [genreName] : null, page: 1 }
    const key = `browse:${JSON.stringify(variables)}`
    queryAniList(SEARCH_QUERY, variables, key).then((data) => { if (active) setResults(data) }).catch((error) => { if (active) setResultsError(error.message || 'Could not load anime.') }).finally(() => { if (active) setResultsLoading(false) })
    return () => { active = false }
  }, [debouncedQuery, genre, resultsRetry])

  const toggleWatchlist = useCallback((anime) => {
    setWatchlist((current) => {
      const exists = current.some((item) => item.mal_id === anime.mal_id)
      const next = exists ? current.filter((item) => item.mal_id !== anime.mal_id) : [{ ...anime }, ...current]
      try { localStorage.setItem(watchlistKey, JSON.stringify(next)) } catch { /* Keep the in-memory list usable if storage is full or unavailable. */ }
      return next
    })
  }, [watchlistKey])
  const savedIds = useMemo(() => new Set(watchlist.map((item) => item.mal_id)), [watchlist])
  const visibleResults = activeTab === 'list' ? watchlist : results

  return <div className="min-h-screen bg-midnight px-4 py-7 pb-32 text-ink sm:px-6 lg:px-8"><div className="mx-auto max-w-7xl space-y-10">
    <header className="flex flex-wrap items-end justify-between gap-4"><div><Link to="/more" className="text-xs font-bold text-muted hover:text-heart-purple">← More</Link><p className="mt-4 text-xs font-black uppercase tracking-[.25em] text-heart-purple">Find your next favorite</p><h1 className="mt-2 text-3xl font-black sm:text-4xl">Anime Discovery</h1><p className="mt-2 max-w-2xl text-sm text-muted">Explore this season, browse top rated series, and keep your watchlist close.</p></div><div className="rounded-2xl border border-midnight-border bg-midnight-surface px-4 py-3 text-sm text-muted"><span className="font-black text-ink">{watchlist.length}</span> saved to My List</div></header>

    <CharacterBattle user={user} />

    <section aria-labelledby="season-title"><div className="mb-4 flex items-end justify-between gap-3"><div><p className="text-xs font-black uppercase tracking-[.2em] text-heart-purple">Currently airing</p><h2 id="season-title" className="mt-1 text-2xl font-black">Airing This Season</h2></div><div className="hidden items-center gap-1 text-xs text-muted sm:flex"><Icon name="play" className="h-4 w-4" /> Swipe or scroll</div></div>
      {seasonLoading ? <Skeletons horizontal /> : seasonError ? <ErrorState message={seasonError} onRetry={() => { cache.delete(`season:${season}:${now.getFullYear()}`); setSeasonRetry((value) => value + 1) }} /> : seasonal.length ? <div className="flex snap-x gap-4 overflow-x-auto pb-3">{seasonal.map((anime) => <div className="snap-start" key={anime.mal_id}><AnimeCard anime={anime} saved={savedIds.has(anime.mal_id)} onToggle={toggleWatchlist} onSelect={setSelectedAnime} compact /></div>)}</div> : <EmptyState message="No seasonal anime are available right now." />}
    </section>

    <section aria-labelledby="browse-title"><div className="mb-5 flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-black uppercase tracking-[.2em] text-heart-purple">Browse the catalogue</p><h2 id="browse-title" className="mt-1 text-2xl font-black">Top Rated Anime</h2></div><div className="flex rounded-full border border-midnight-border bg-midnight-surface p-1"><button type="button" onClick={() => setActiveTab('discover')} className={`rounded-full px-4 py-2 text-xs font-black ${activeTab === 'discover' ? 'bg-heart-purple text-white' : 'text-muted'}`}>Discover</button><button type="button" onClick={() => setActiveTab('list')} className={`rounded-full px-4 py-2 text-xs font-black ${activeTab === 'list' ? 'bg-heart-purple text-white' : 'text-muted'}`}>My List ({watchlist.length})</button></div></div>
      {activeTab === 'discover' && <div className="mb-4 space-y-4"><div className="flex items-center gap-3 rounded-2xl border border-midnight-border bg-midnight-surface px-4 py-3 focus-within:border-heart-purple"><button type="button" onClick={() => { searchInputRef.current?.focus(); setDebouncedQuery(query.trim()) }} className="shrink-0 text-muted transition hover:text-heart-purple" aria-label="Search anime"><Icon name="search" className="h-4 w-4" /></button><input ref={searchInputRef} value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') setDebouncedQuery(query.trim()) }} placeholder="Search anime titles…" className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-muted" aria-label="Search anime" />{query && <button type="button" onClick={() => setQuery('')} className="text-xs font-bold text-muted hover:text-ink">Clear</button>}</div><div className="flex flex-wrap gap-2" aria-label="Filter by genre"><button type="button" onClick={() => setGenre(null)} aria-pressed={!genre} className={`rounded-full border px-4 py-2 text-xs font-bold transition ${!genre ? 'border-heart-purple bg-heart-purple text-white' : 'border-midnight-border bg-midnight-surface text-muted hover:text-ink'}`}>All genres</button>{GENRES.map((item) => <button type="button" key={item.name} onClick={() => setGenre(genre === item.id ? null : item.id)} aria-pressed={genre === item.id} className={`rounded-full border px-4 py-2 text-xs font-bold transition ${genre === item.id ? 'border-heart-purple bg-heart-purple text-white' : 'border-midnight-border bg-midnight-surface text-muted hover:text-ink'}`}>{item.name}</button>)}</div></div>}
      {activeTab === 'discover' && resultsLoading ? <Skeletons /> : activeTab === 'discover' && resultsError ? <ErrorState message={resultsError} onRetry={() => setResultsRetry((value) => value + 1)} /> : visibleResults.length ? <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">{visibleResults.map((anime) => <AnimeCard key={anime.mal_id} anime={anime} saved={savedIds.has(anime.mal_id)} onToggle={toggleWatchlist} onSelect={setSelectedAnime} />)}</div> : <EmptyState message={activeTab === 'list' ? 'Your list is empty. Save an anime with the heart button to find it here.' : 'No anime matched those filters. Try a different title or genre.'} />}
    </section>
    <AnimeModal anime={selectedAnime} onClose={() => setSelectedAnime(null)} saved={selectedAnime ? savedIds.has(selectedAnime.mal_id) : false} onToggle={toggleWatchlist} />
  </div></div>
}

function EmptyState({ message }) { return <div className="rounded-2xl border border-dashed border-midnight-border bg-midnight-surface/60 px-5 py-10 text-center text-sm text-muted">{message}</div> }
function ErrorState({ message, onRetry }) { return <div role="alert" className="rounded-2xl border border-heart-red/30 bg-heart-red/10 p-5 text-sm text-ink"><p>{message}</p><button type="button" onClick={onRetry} className="mt-3 rounded-full bg-midnight-surface px-4 py-2 text-xs font-black text-ink hover:bg-midnight-card">Try again</button></div> }
