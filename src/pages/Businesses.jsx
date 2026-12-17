import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import VerifiedBadge from '../components/VerifiedBadge'
import {
  BUSINESS_CATEGORIES,
  categoryMeta,
  getBusinesses,
  getMyBusiness,
  setBusinessHeart,
} from '../lib/businesses'

function HeartIcon({ filled = false, className = 'h-4 w-4' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78Z" />
    </svg>
  )
}

function StoreIcon({ className = 'h-5 w-5' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 10v9a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-9" />
      <path d="M3 10 5 4h14l2 6" />
      <path d="M3 10a3 3 0 0 0 5 2 3 3 0 0 0 4 0 3 3 0 0 0 4 0 3 3 0 0 0 5-2" />
      <path d="M9 20v-5h6v5" />
    </svg>
  )
}

function SearchIcon({ className = 'h-4 w-4' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  )
}

export default function Businesses() {
  const { user } = useAuth()
  const [businesses, setBusinesses] = useState([])
  const [myBusiness, setMyBusiness] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('all')
  const [sort, setSort] = useState('hearts')
  const [busyHeart, setBusyHeart] = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [list, mine] = await Promise.all([
        getBusinesses(user?.id),
        getMyBusiness(user?.id),
      ])
      setBusinesses(list)
      setMyBusiness(mine)
    } catch (err) {
      setError(err.message || 'Could not load businesses. Apply the business migration and try again.')
    } finally {
      setLoading(false)
    }
  }, [user?.id])

  useEffect(() => { load() }, [load])

  const categoriesInUse = useMemo(() => {
    const found = new Set(businesses.map((business) => business.category))
    return BUSINESS_CATEGORIES.filter((item) => found.has(item.value))
  }, [businesses])

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase()
    let list = businesses
    if (category !== 'all') list = list.filter((business) => business.category === category)
    if (term) {
      list = list.filter((business) =>
        [business.name, business.description, business.address, business.owner?.username, business.owner?.display_name]
          .filter(Boolean)
          .some((value) => value.toLowerCase().includes(term))
      )
    }
    if (sort === 'newest') {
      list = [...list].sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    } else if (sort === 'name') {
      list = [...list].sort((a, b) => a.name.localeCompare(b.name))
    } else {
      list = [...list].sort((a, b) => b.heartCount - a.heartCount || new Date(b.created_at) - new Date(a.created_at))
    }
    return list
  }, [businesses, category, search, sort])

  const toggleHeart = async (business) => {
    if (!user?.id || busyHeart === business.id) return
    const shouldHeart = !business.hearted
    setBusyHeart(business.id)
    setBusinesses((current) => current.map((item) =>
      item.id === business.id
        ? { ...item, hearted: shouldHeart, heartCount: Math.max(0, item.heartCount + (shouldHeart ? 1 : -1)) }
        : item
    ))
    try {
      await setBusinessHeart(business.id, user.id, shouldHeart)
    } catch (err) {
      setBusinesses((current) => current.map((item) =>
        item.id === business.id
          ? { ...item, hearted: business.hearted, heartCount: business.heartCount }
          : item
      ))
      setError(err.message || 'Could not save your heart. Try again.')
    } finally {
      setBusyHeart(null)
    }
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 pb-32 sm:px-6 sm:py-8">
      <header className="space-y-2">
        <Link to="/more" className="text-xs font-bold text-heart-purple hover:underline">← More</Link>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[.24em] text-heart-purple">
              <StoreIcon className="h-4 w-4" /> Local & online
            </p>
            <h1 className="mt-1 font-display text-3xl font-black text-ink sm:text-4xl">Businesses</h1>
            <p className="mt-2 max-w-2xl text-sm text-muted">
              Discover cafes, sari-sari stores, malls, and shops run by the community. Heart the places you love — the hearts are their rating.
            </p>
          </div>
          <Link
            to={myBusiness ? `/business/${myBusiness.id}` : '/business/account'}
            className="btn-primary shrink-0 gap-2 !px-4 !py-2.5 text-xs font-bold"
          >
            <StoreIcon className="h-4 w-4" />
            {myBusiness ? 'Manage my business' : 'Create business account'}
          </Link>
        </div>
      </header>

      {error && <p role="alert" className="rounded-xl border border-heart-red/20 bg-heart-red/5 p-3 text-sm text-heart-red">{error}</p>}

      <section className="rounded-2xl border border-midnight-border bg-midnight-surface p-3 sm:p-4">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Search businesses</span>
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"><SearchIcon /></span>
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search a cafe, store, or place…"
              className="w-full rounded-xl border border-midnight-border bg-midnight py-2.5 pl-9 pr-3 text-sm text-ink outline-none placeholder:text-muted/70 focus:border-heart-purple/60"
            />
          </label>
          <select
            value={sort}
            onChange={(event) => setSort(event.target.value)}
            aria-label="Sort businesses"
            className="rounded-xl border border-midnight-border bg-midnight px-3 py-2.5 text-xs font-bold text-ink outline-none focus:border-heart-purple/60"
          >
            <option value="hearts">Most hearts</option>
            <option value="newest">Newest</option>
            <option value="name">A–Z</option>
          </select>
        </div>
        <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setCategory('all')}
            className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-black transition ${category === 'all' ? 'bg-heart-purple text-white' : 'bg-white/5 text-muted hover:bg-white/10 hover:text-ink'}`}
          >
            All places
          </button>
          {categoriesInUse.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => setCategory(item.value)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-black transition ${category === item.value ? 'bg-heart-purple text-white' : 'bg-white/5 text-muted hover:bg-white/10 hover:text-ink'}`}
            >
              {item.emoji} {item.label}
            </button>
          ))}
        </div>
      </section>

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((item) => <div key={item} className="h-64 animate-pulse rounded-2xl bg-white/5" />)}
        </div>
      ) : visible.length ? (
        <section aria-label="Business directory" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((business) => {
            const meta = categoryMeta(business.category)
            return (
              <article key={business.id} className="group relative overflow-hidden rounded-2xl border border-midnight-border bg-midnight-surface transition hover:border-heart-purple/40 hover:shadow-lg">
                <Link to={`/business/${business.id}`} className="block">
                  <div className="relative h-36 overflow-hidden bg-gradient-to-br from-heart-purple/25 via-heart-purple/10 to-midnight">
                    {business.image_url ? (
                      <img
                        src={business.image_url}
                        alt=""
                        loading="lazy"
                        onError={(event) => { event.currentTarget.style.display = 'none' }}
                        className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                      />
                    ) : (
                      <div className="grid h-full place-items-center text-5xl" aria-hidden="true">{meta.emoji}</div>
                    )}
                    <span className="absolute left-3 top-3 rounded-full bg-black/55 px-2.5 py-1 text-[10px] font-black uppercase tracking-wide text-white backdrop-blur">
                      {meta.emoji} {meta.label}
                    </span>
                  </div>
                  <div className="space-y-2 p-4">
                    <div>
                      <h2 className="truncate text-base font-black text-ink">{business.name}</h2>
                      <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-muted">
                        <span>@{business.owner?.username || 'business'}</span>
                        <VerifiedBadge verified={Boolean(business.owner?.is_verified)} />
                      </p>
                    </div>
                    {business.description && <p className="line-clamp-2 text-xs leading-relaxed text-muted">{business.description}</p>}
                    {business.address && (
                      <p className="flex items-center gap-1 truncate text-[11px] text-muted">
                        <svg className="h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="3" /></svg>
                        {business.address}
                      </p>
                    )}
                  </div>
                </Link>
                <button
                  type="button"
                  onClick={() => toggleHeart(business)}
                  disabled={busyHeart === business.id}
                  aria-pressed={business.hearted}
                  aria-label={`${business.hearted ? 'Remove heart from' : 'Heart'} ${business.name}`}
                  className={`absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[11px] font-black backdrop-blur transition disabled:opacity-60 ${
                    business.hearted
                      ? 'bg-heart-red text-white shadow-lg shadow-heart-red/25'
                      : 'bg-black/55 text-white hover:bg-heart-red/90'
                  }`}
                >
                  <HeartIcon filled={business.hearted} className="h-3.5 w-3.5" />
                  {business.heartCount}
                </button>
              </article>
            )
          })}
        </section>
      ) : (
        <div className="rounded-2xl border border-dashed border-midnight-border px-4 py-14 text-center">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-heart-purple/10 text-heart-purple"><StoreIcon className="h-7 w-7" /></div>
          <h2 className="mt-4 text-lg font-black text-ink">
            {businesses.length ? 'No businesses match your filters' : 'No businesses yet'}
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted">
            {businesses.length
              ? 'Try another category or clear your search.'
              : 'Be the first to put your cafe, sari-sari store, or shop on the map.'}
          </p>
          {!businesses.length && (
            <Link to="/business/account" className="btn-primary mt-4 inline-flex !px-4 !py-2.5 text-xs font-bold">
              Create business account
            </Link>
          )}
        </div>
      )}
    </main>
  )
}
