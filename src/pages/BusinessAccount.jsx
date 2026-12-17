import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import {
  BUSINESS_CATEGORIES,
  deleteBusiness,
  getMyBusiness,
  saveBusiness,
} from '../lib/businesses'

const EMPTY_FORM = {
  name: '',
  category: 'cafe',
  description: '',
  address: '',
  contact: '',
  imageUrl: '',
}

function isValidHttps(value) {
  try {
    return new URL(value).protocol === 'https:'
  } catch {
    return false
  }
}

export default function BusinessAccount() {
  const { user, profile } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState(EMPTY_FORM)
  const [business, setBusiness] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    if (!user?.id) return () => { cancelled = true }
    getMyBusiness(user.id)
      .then((row) => {
        if (cancelled) return
        setBusiness(row)
        if (row) {
          setForm({
            name: row.name || '',
            category: row.category || 'cafe',
            description: row.description || '',
            address: row.address || '',
            contact: row.contact || '',
            imageUrl: row.image_url || '',
          })
        }
      })
      .catch((err) => !cancelled && setError(err.message || 'Could not load your business account.'))
      .finally(() => !cancelled && setLoading(false))
    return () => { cancelled = true }
  }, [user?.id])

  const update = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }))

  const submit = async (event) => {
    event.preventDefault()
    setError('')
    const imageUrl = form.imageUrl.trim()
    if (imageUrl && !isValidHttps(imageUrl)) {
      setError('Photo URL must start with https://')
      return
    }
    if (!form.name.trim()) {
      setError('Give your business a name.')
      return
    }
    setSaving(true)
    try {
      const saved = await saveBusiness(user.id, {
        id: business?.id,
        ...form,
      })
      navigate(saved?.id ? `/business/${saved.id}` : '/businesses')
    } catch (err) {
      if (err.code === '23505') setError('This account already has a business page.')
      else setError(err.message || 'Could not save your business account.')
      setSaving(false)
    }
  }

  const remove = async () => {
    if (!business?.id) return
    const confirmed = window.confirm(`Delete “${business.name}”? Its posts and hearts will be removed permanently.`)
    if (!confirmed) return
    setDeleting(true)
    setError('')
    try {
      await deleteBusiness(business.id, user.id)
      navigate('/businesses')
    } catch (err) {
      setError(err.message || 'Could not delete your business account.')
      setDeleting(false)
    }
  }

  const previewImage = form.imageUrl.trim() && isValidHttps(form.imageUrl.trim()) ? form.imageUrl.trim() : ''

  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-6 pb-32 sm:px-6 sm:py-8">
      <header className="space-y-2">
        <Link to="/businesses" className="text-xs font-bold text-heart-purple hover:underline">← Businesses</Link>
        <p className="text-[10px] font-black uppercase tracking-[.24em] text-heart-purple">
          {business ? 'Your business page' : 'Business account'}
        </p>
        <h1 className="font-display text-3xl font-black text-ink sm:text-4xl">
          {business ? `Manage ${business.name}` : 'Open a business account'}
        </h1>
        <p className="max-w-2xl text-sm text-muted">
          {business
            ? 'Update your shop details. Changes show up on your public business page right away.'
            : 'Turn your account into a business page for your cafe, sari-sari store, mall, or shop. Post updates and collect hearts from the community.'}
        </p>
      </header>

      {error && <p role="alert" className="rounded-xl border border-heart-red/20 bg-heart-red/5 p-3 text-sm text-heart-red">{error}</p>}

      {loading ? (
        <div className="h-96 animate-pulse rounded-3xl bg-white/5" />
      ) : (
        <form onSubmit={submit} className="space-y-4 rounded-3xl border border-midnight-border bg-midnight-surface p-5 sm:p-6">
          <div className="flex items-center gap-3 rounded-2xl border border-heart-purple/20 bg-heart-purple/5 p-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-full bg-heart-purple/15 text-sm font-black text-heart-purple">
              {profile?.avatar_url
                ? <img src={profile.avatar_url} alt="" className="h-full w-full object-cover" />
                : profile?.username?.[0]?.toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-ink">
                {profile?.display_name || profile?.username || 'Your account'}
              </p>
              <p className="truncate text-[11px] text-muted">
                This business page is owned by @{profile?.username || 'your account'}.
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-xs font-bold text-muted sm:col-span-1">
              Business name
              <input
                required
                maxLength={80}
                value={form.name}
                onChange={update('name')}
                placeholder="e.g. Ate Nena's Sari-Sari Store"
                className="mt-1.5 w-full rounded-xl border border-midnight-border bg-midnight px-3 py-2.5 text-sm text-ink outline-none placeholder:text-muted/60 focus:border-heart-purple/60"
              />
            </label>

            <label className="text-xs font-bold text-muted sm:col-span-1">
              Category
              <select
                required
                value={form.category}
                onChange={update('category')}
                className="mt-1.5 w-full rounded-xl border border-midnight-border bg-midnight px-3 py-2.5 text-sm text-ink outline-none focus:border-heart-purple/60"
              >
                {BUSINESS_CATEGORIES.map((item) => (
                  <option key={item.value} value={item.value}>{item.emoji} {item.label}</option>
                ))}
              </select>
            </label>

            <label className="text-xs font-bold text-muted sm:col-span-2">
              About your business
              <textarea
                rows={4}
                maxLength={600}
                value={form.description}
                onChange={update('description')}
                placeholder="What do you sell? What makes your place special?"
                className="mt-1.5 w-full resize-none rounded-xl border border-midnight-border bg-midnight px-3 py-2.5 text-sm text-ink outline-none placeholder:text-muted/60 focus:border-heart-purple/60"
              />
              <span className="mt-1 block text-right text-[10px] font-normal text-muted">{form.description.length}/600</span>
            </label>

            <label className="text-xs font-bold text-muted sm:col-span-2">
              Address or area
              <input
                maxLength={200}
                value={form.address}
                onChange={update('address')}
                placeholder="e.g. Purok 3, Brgy. San Isidro, Davao City"
                className="mt-1.5 w-full rounded-xl border border-midnight-border bg-midnight px-3 py-2.5 text-sm text-ink outline-none placeholder:text-muted/60 focus:border-heart-purple/60"
              />
            </label>

            <label className="text-xs font-bold text-muted sm:col-span-1">
              Contact (optional)
              <input
                maxLength={80}
                value={form.contact}
                onChange={update('contact')}
                placeholder="e.g. 0917 123 4567"
                className="mt-1.5 w-full rounded-xl border border-midnight-border bg-midnight px-3 py-2.5 text-sm text-ink outline-none placeholder:text-muted/60 focus:border-heart-purple/60"
              />
            </label>

            <label className="text-xs font-bold text-muted sm:col-span-1">
              Cover photo URL (optional)
              <input
                type="url"
                value={form.imageUrl}
                onChange={update('imageUrl')}
                placeholder="https://…"
                className="mt-1.5 w-full rounded-xl border border-midnight-border bg-midnight px-3 py-2.5 text-sm text-ink outline-none placeholder:text-muted/60 focus:border-heart-purple/60"
              />
            </label>
          </div>

          {previewImage && (
            <div className="overflow-hidden rounded-2xl border border-midnight-border">
              <img src={previewImage} alt="Business cover preview" className="h-40 w-full object-cover" />
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/5 pt-4">
            {business ? (
              <button
                type="button"
                onClick={remove}
                disabled={deleting || saving}
                className="rounded-xl px-3 py-2 text-xs font-bold text-heart-red transition hover:bg-heart-red/10 disabled:opacity-50"
              >
                {deleting ? 'Deleting…' : 'Delete business account'}
              </button>
            ) : <span />}
            <div className="ml-auto flex items-center gap-2">
              <Link to={business ? `/business/${business.id}` : '/businesses'} className="btn-ghost !px-4 !py-2.5 text-xs font-bold">
                Cancel
              </Link>
              <button
                type="submit"
                disabled={saving || !form.name.trim()}
                className="btn-primary !px-5 !py-2.5 text-xs font-bold disabled:opacity-50"
              >
                {saving ? 'Saving…' : business ? 'Save changes' : 'Create business account'}
              </button>
            </div>
          </div>
        </form>
      )}
    </main>
  )
}
