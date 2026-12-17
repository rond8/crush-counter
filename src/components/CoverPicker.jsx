import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { updateProfileCover, uploadCover } from '../lib/profile'
import { flagScoreLabel } from '../lib/flags'
import LivingFlag from './LivingFlag'

const MAX_COVER_BYTES = 8 * 1024 * 1024

export default function CoverPicker({ profile, flagScore = 50, onClose, onSaved }) {
  const { user, refreshProfile } = useAuth()
  const fileInputRef = useRef(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const hasCover = Boolean(profile?.cover_url || profile?.cover_type)

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [busy, onClose])

  const saveCover = async (fields, message) => {
    if (!user?.id) return
    setBusy(true)
    setError('')
    try {
      await updateProfileCover(user.id, fields)
      await refreshProfile()
      onSaved(message)
    } catch (err) {
      setError(err.message || 'Could not update your cover.')
      setBusy(false)
    }
  }

  const handleFileChange = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || !user?.id) return

    if (!file.type.startsWith('image/')) {
      setError('Choose an image file (JPG, PNG, WebP, GIF, or AVIF).')
      return
    }
    if (file.size > MAX_COVER_BYTES) {
      setError('Cover photos must be 8 MB or smaller.')
      return
    }

    setBusy(true)
    setError('')
    try {
      const url = await uploadCover(user.id, file)
      await updateProfileCover(user.id, { url, type: 'photo' })
      await refreshProfile()
      onSaved('Cover photo updated')
    } catch (err) {
      setError(err.message || 'Could not upload your cover photo.')
      setBusy(false)
    }
  }

  return (
    <div
      className="modal-backdrop fixed inset-0 z-[70] flex items-end justify-center bg-black/60 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="cover-picker-title"
        className="modal-panel card max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-midnight-border bg-midnight-surface p-5 shadow-2xl sm:rounded-3xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="cover-picker-title" className="font-display text-lg font-black text-ink">
              Profile cover
            </h2>
            <p className="mt-1 text-[11px] leading-relaxed text-muted">
              Pick a photo or let your Living Flag speak for you.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close cover picker"
            className="pressable grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-midnight-border text-muted transition-colors hover:text-ink disabled:opacity-40"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={busy}
            className="group rounded-2xl border border-midnight-border bg-midnight/40 p-2.5 text-left transition-colors hover:border-heart-purple/40 hover:bg-heart-purple/[0.06] disabled:pointer-events-none disabled:opacity-60"
          >
            <span className="relative flex h-16 w-full items-center justify-center overflow-hidden rounded-xl border border-midnight-border bg-gradient-to-br from-heart-purple/20 via-heart-red/10 to-heart-yellow/15">
              {profile?.cover_url ? (
                <img src={profile.cover_url} alt="" className="h-full w-full object-cover" />
              ) : (
                <CameraIcon className="h-6 w-6 text-heart-purple" />
              )}
              <span className="absolute inset-0 grid place-items-center bg-black/25 opacity-0 transition-opacity group-hover:opacity-100">
                <CameraIcon className="h-5 w-5 text-white" />
              </span>
            </span>
            <span className="mt-2 block text-xs font-black text-ink">
              {profile?.cover_url ? 'Replace photo' : 'Upload photo'}
            </span>
            <span className="mt-0.5 block text-[10px] leading-relaxed text-muted">
              JPG, PNG or WebP · 8 MB max
            </span>
          </button>

          <button
            type="button"
            onClick={() => saveCover({ url: null, type: 'flag' }, 'Living Flag set as your cover')}
            disabled={busy}
            className="group rounded-2xl border border-midnight-border bg-midnight/40 p-2.5 text-left transition-colors hover:border-heart-purple/40 hover:bg-heart-purple/[0.06] disabled:pointer-events-none disabled:opacity-60"
          >
            <span className="flex h-16 w-full items-center justify-center overflow-hidden rounded-xl border border-midnight-border bg-midnight/50">
              <LivingFlag score={flagScore} userId={profile?.id} size="sm" animate={false} />
            </span>
            <span className="mt-2 block text-xs font-black text-ink">Use my flag</span>
            <span className="mt-0.5 block text-[10px] leading-relaxed text-muted">
              {flagScoreLabel(flagScore)}
            </span>
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleFileChange}
        />

        {hasCover && (
          <button
            type="button"
            onClick={() => saveCover({ url: null, type: null }, 'Cover removed')}
            disabled={busy}
            className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-400/20 bg-rose-400/5 py-2 text-[11px] font-bold text-rose-400 transition-colors hover:bg-rose-400/10 disabled:pointer-events-none disabled:opacity-50"
          >
            <TrashIcon className="h-3.5 w-3.5" />
            Remove cover
          </button>
        )}

        {busy && (
          <div className="mt-3 flex items-center justify-center gap-2 text-[11px] font-semibold text-muted" role="status">
            <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-heart-purple border-t-transparent" />
            Saving your cover…
          </div>
        )}

        {error && (
          <p role="alert" className="mt-3 rounded-xl border border-heart-red/25 bg-heart-red/10 px-3 py-2 text-[11px] leading-relaxed text-heart-red">
            {error}
          </p>
        )}

        <p className="mt-4 text-[10px] leading-relaxed text-muted/80">
          Your cover is public and appears at the top of your profile. You can change it any time.
        </p>
      </div>
    </div>
  )
}

function CameraIcon({ className = 'h-4 w-4' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 7h3l2-3h6l2 3h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z" />
      <circle cx="12" cy="13" r="4" />
    </svg>
  )
}

function CloseIcon({ className = 'h-4 w-4' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  )
}

function TrashIcon({ className = 'h-4 w-4' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" />
    </svg>
  )
}
