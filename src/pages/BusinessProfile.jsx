import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import VerifiedBadge from '../components/VerifiedBadge'
import { timeAgo } from '../lib/time'
import {
  categoryMeta,
  createBusinessPost,
  deleteBusinessPost,
  getBusiness,
  getBusinessPosts,
  setBusinessHeart,
  setBusinessPostHeart,
} from '../lib/businesses'

function HeartIcon({ filled = false, className = 'h-4 w-4' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78Z" />
    </svg>
  )
}

function IconBase({ children, className = 'h-4 w-4' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  )
}

function isValidHttps(value) {
  try {
    return new URL(value).protocol === 'https:'
  } catch {
    return false
  }
}

export default function BusinessProfile() {
  const { id } = useParams()
  const { user, profile } = useAuth()
  const [business, setBusiness] = useState(null)
  const [posts, setPosts] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [hearting, setHearting] = useState(false)
  const [heartingPost, setHeartingPost] = useState(null)
  const [composerOpen, setComposerOpen] = useState(false)
  const [form, setForm] = useState({ title: '', body: '', imageUrl: '' })
  const [posting, setPosting] = useState(false)

  const isOwner = Boolean(user?.id && business?.owner_id === user.id)

  const load = useCallback(async () => {
    if (!id) return
    setLoading(true)
    setError('')
    try {
      const [found, list] = await Promise.all([
        getBusiness(id, user?.id),
        getBusinessPosts(id, user?.id),
      ])
      setBusiness(found)
      setPosts(list)
    } catch (err) {
      setError(err.message || 'Could not load this business.')
    } finally {
      setLoading(false)
    }
  }, [id, user?.id])

  useEffect(() => { load() }, [load])

  const toggleHeart = async () => {
    if (!user?.id || !business || hearting) return
    const shouldHeart = !business.hearted
    const previous = { hearted: business.hearted, heartCount: business.heartCount }
    setHearting(true)
    setBusiness((current) => current ? {
      ...current,
      hearted: shouldHeart,
      heartCount: Math.max(0, current.heartCount + (shouldHeart ? 1 : -1)),
    } : current)
    try {
      await setBusinessHeart(business.id, user.id, shouldHeart)
    } catch (err) {
      setBusiness((current) => current ? { ...current, ...previous } : current)
      setError(err.message || 'Could not save your heart. Try again.')
    } finally {
      setHearting(false)
    }
  }

  const togglePostHeart = async (post) => {
    if (!user?.id || heartingPost === post.id) return
    const shouldHeart = !post.hearted
    const next = {
      hearted: shouldHeart,
      heartCount: Math.max(0, post.heartCount + (shouldHeart ? 1 : -1)),
    }
    setHeartingPost(post.id)
    setPosts((current) => current.map((item) => item.id === post.id ? { ...item, ...next } : item))
    try {
      await setBusinessPostHeart(post.id, user.id, shouldHeart)
    } catch (err) {
      setPosts((current) => current.map((item) => item.id === post.id ? { ...item, hearted: post.hearted, heartCount: post.heartCount } : item))
      setError(err.message || 'Could not save your heart. Try again.')
    } finally {
      setHeartingPost(null)
    }
  }

  const publish = async (event) => {
    event.preventDefault()
    setError('')
    const imageUrl = form.imageUrl.trim()
    if (imageUrl && !isValidHttps(imageUrl)) {
      setError('Photo URL must start with https://')
      return
    }
    if (!form.body.trim()) return
    setPosting(true)
    try {
      await createBusinessPost(user.id, business.id, {
        title: form.title,
        body: form.body,
        imageUrl,
      })
      setForm({ title: '', body: '', imageUrl: '' })
      setComposerOpen(false)
      await load()
    } catch (err) {
      setError(err.message || 'Could not publish this update.')
    } finally {
      setPosting(false)
    }
  }

  const removePost = async (post) => {
    if (!window.confirm('Delete this update? Its hearts will be removed too.')) return
    try {
      await deleteBusinessPost(post.id, business.id)
      setPosts((current) => current.filter((item) => item.id !== post.id))
    } catch (err) {
      setError(err.message || 'Could not delete this update.')
    }
  }

  const share = async () => {
    const url = window.location.href
    try {
      if (navigator.share) await navigator.share({ title: business?.name, url })
      else {
        await navigator.clipboard.writeText(url)
        setError('')
        window.alert('Business link copied.')
      }
    } catch {
      // Sharing was cancelled — nothing to do.
    }
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-4xl space-y-4 px-4 py-6 pb-32 sm:px-6 sm:py-8">
        <div className="h-52 animate-pulse rounded-3xl bg-white/5" />
        <div className="h-32 animate-pulse rounded-2xl bg-white/5" />
      </main>
    )
  }

  if (!business) {
    return (
      <main className="mx-auto max-w-xl px-4 py-20 text-center">
        <div className="rounded-3xl border border-dashed border-midnight-border p-8">
          <h1 className="text-xl font-black text-ink">Business not found</h1>
          <p className="mt-2 text-sm text-muted">{error || 'This business page may have been removed.'}</p>
          <Link to="/businesses" className="btn-primary mt-5 inline-flex !px-4 !py-2.5 text-xs font-bold">Back to businesses</Link>
        </div>
      </main>
    )
  }

  const meta = categoryMeta(business.category)

  return (
    <main className="mx-auto max-w-4xl space-y-5 px-4 py-6 pb-32 sm:px-6 sm:py-8">
      <div className="flex items-center justify-between gap-3">
        <Link to="/businesses" className="text-xs font-bold text-heart-purple hover:underline">← Businesses</Link>
        {isOwner && (
          <Link to="/business/account" className="rounded-full border border-midnight-border px-3 py-1.5 text-[11px] font-bold text-muted transition hover:border-heart-purple/50 hover:text-ink">
            Edit business page
          </Link>
        )}
      </div>

      {error && <p role="alert" className="rounded-xl border border-heart-red/20 bg-heart-red/5 p-3 text-sm text-heart-red">{error}</p>}

      <section className="overflow-hidden rounded-3xl border border-midnight-border bg-midnight-surface">
        <div className="relative h-44 bg-gradient-to-br from-heart-purple/30 via-heart-purple/10 to-midnight sm:h-56">
          {business.image_url ? (
            <img
              src={business.image_url}
              alt=""
              onError={(event) => { event.currentTarget.style.display = 'none' }}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="grid h-full place-items-center text-6xl" aria-hidden="true">{meta.emoji}</div>
          )}
          <span className="absolute left-4 top-4 rounded-full bg-black/55 px-3 py-1 text-[10px] font-black uppercase tracking-wide text-white backdrop-blur">
            {meta.emoji} {meta.label}
          </span>
        </div>

        <div className="space-y-4 p-5 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <h1 className="font-display text-2xl font-black text-ink sm:text-3xl">{business.name}</h1>
              <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                <span>Owned by</span>
                <Link to={`/u/${business.owner?.username}`} className="font-bold text-heart-purple hover:underline">
                  @{business.owner?.username || 'business'}
                </Link>
                <VerifiedBadge verified={Boolean(business.owner?.is_verified)} />
                {business.owner?.display_name && <span>· {business.owner.display_name}</span>}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={share}
                className="grid h-11 w-11 place-items-center rounded-full border border-midnight-border text-muted transition hover:border-heart-purple/50 hover:text-ink"
                aria-label="Share this business"
              >
                <IconBase><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="m8.6 10.6 6.8-4M8.6 13.4l6.8 4" /></IconBase>
              </button>
              <button
                type="button"
                onClick={toggleHeart}
                disabled={hearting}
                aria-pressed={business.hearted}
                aria-label={`${business.hearted ? 'Remove heart from' : 'Heart'} ${business.name}`}
                className={`inline-flex h-11 items-center gap-2 rounded-full px-4 text-sm font-black transition disabled:opacity-60 ${
                  business.hearted
                    ? 'bg-heart-red text-white shadow-lg shadow-heart-red/25'
                    : 'border border-midnight-border bg-midnight text-muted hover:border-heart-red/40 hover:text-heart-red'
                }`}
              >
                <HeartIcon filled={business.hearted} className="h-4 w-4" />
                {business.heartCount}
              </button>
            </div>
          </div>

          {business.description && <p className="whitespace-pre-line text-sm leading-relaxed text-muted">{business.description}</p>}

          <div className="flex flex-wrap gap-3 border-t border-white/5 pt-4 text-xs text-muted">
            {business.address && (
              <span className="inline-flex items-center gap-1.5">
                <IconBase><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="3" /></IconBase>
                {business.address}
              </span>
            )}
            {business.contact && (
              <span className="inline-flex items-center gap-1.5">
                <IconBase><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.8a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.28-1.28a2 2 0 0 1 2.11-.45c.9.34 1.84.57 2.8.7A2 2 0 0 1 22 16.92Z" /></IconBase>
                {business.contact}
              </span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <HeartIcon className="h-3.5 w-3.5 text-heart-red" filled={business.heartCount > 0} />
              {business.heartCount === 1 ? '1 heart' : `${business.heartCount} hearts`}
            </span>
          </div>
        </div>
      </section>

      {isOwner && (
        <section className="rounded-2xl border border-heart-purple/25 bg-heart-purple/[0.04] p-4 sm:p-5">
          {!composerOpen ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-black text-ink">Post an update</h2>
                <p className="text-xs text-muted">Share news, promos, or new items with your customers.</p>
              </div>
              <button type="button" onClick={() => setComposerOpen(true)} className="btn-primary !px-4 !py-2.5 text-xs font-bold">
                Write a post
              </button>
            </div>
          ) : (
            <form onSubmit={publish} className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-sm font-black text-ink">New update</h2>
                <button type="button" onClick={() => setComposerOpen(false)} className="text-xs font-bold text-muted hover:text-ink">Cancel</button>
              </div>
              <input
                maxLength={120}
                value={form.title}
                onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))}
                placeholder="Headline (optional)"
                className="w-full rounded-xl border border-midnight-border bg-midnight px-3 py-2.5 text-sm text-ink outline-none placeholder:text-muted/60 focus:border-heart-purple/60"
              />
              <textarea
                required
                rows={3}
                maxLength={1000}
                value={form.body}
                onChange={(event) => setForm((current) => ({ ...current, body: event.target.value }))}
                placeholder={`What's new at ${business.name}?`}
                className="w-full resize-none rounded-xl border border-midnight-border bg-midnight px-3 py-2.5 text-sm text-ink outline-none placeholder:text-muted/60 focus:border-heart-purple/60"
              />
              <input
                type="url"
                value={form.imageUrl}
                onChange={(event) => setForm((current) => ({ ...current, imageUrl: event.target.value }))}
                placeholder="Photo URL (optional, https://…)"
                className="w-full rounded-xl border border-midnight-border bg-midnight px-3 py-2.5 text-sm text-ink outline-none placeholder:text-muted/60 focus:border-heart-purple/60"
              />
              <div className="flex justify-end">
                <button type="submit" disabled={posting || !form.body.trim()} className="btn-primary !px-4 !py-2.5 text-xs font-bold disabled:opacity-50">
                  {posting ? 'Publishing…' : 'Publish update'}
                </button>
              </div>
            </form>
          )}
        </section>
      )}

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-black uppercase tracking-wider text-muted">Updates from {business.name}</h2>
          <span className="text-[11px] font-bold text-muted">{posts.length}</span>
        </div>

        {posts.length ? posts.map((post) => (
          <article key={post.id} className="rounded-2xl border border-midnight-border bg-midnight-surface p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                {post.title && <h3 className="text-base font-black text-ink">{post.title}</h3>}
                <p className="text-[11px] text-muted">{timeAgo(post.created_at)}</p>
              </div>
              {isOwner && (
                <button
                  type="button"
                  onClick={() => removePost(post)}
                  aria-label="Delete this update"
                  className="shrink-0 rounded-lg px-2 py-1 text-lg leading-none text-muted transition hover:bg-heart-red/10 hover:text-heart-red"
                >
                  ×
                </button>
              )}
            </div>

            <p className="mt-2 whitespace-pre-line break-words text-sm leading-relaxed text-ink/90">{post.body}</p>

            {post.image_url && (
              <img
                src={post.image_url}
                alt=""
                loading="lazy"
                onError={(event) => { event.currentTarget.style.display = 'none' }}
                className="mt-3 max-h-96 w-full rounded-xl border border-midnight-border object-cover"
              />
            )}

            <div className="mt-3 flex items-center justify-end border-t border-white/5 pt-3">
              <button
                type="button"
                onClick={() => togglePostHeart(post)}
                disabled={heartingPost === post.id}
                aria-pressed={post.hearted}
                aria-label={`${post.hearted ? 'Remove heart from' : 'Heart'} this update`}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-black transition disabled:opacity-60 ${
                  post.hearted
                    ? 'bg-heart-red/10 text-heart-red'
                    : 'text-muted hover:bg-heart-red/5 hover:text-heart-red'
                }`}
              >
                <HeartIcon filled={post.hearted} className="h-4 w-4" />
                {post.heartCount}
              </button>
            </div>
          </article>
        )) : (
          <div className="rounded-2xl border border-dashed border-midnight-border px-4 py-12 text-center">
            <p className="text-sm font-bold text-ink">No updates yet</p>
            <p className="mt-1 text-xs text-muted">
              {isOwner ? 'Post your first update above so customers know what is new.' : 'Follow this business page for future promos and news.'}
            </p>
          </div>
        )}
      </section>
    </main>
  )
}
