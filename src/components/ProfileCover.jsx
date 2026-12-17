import { flagScoreLabel, getFlagTier } from '../lib/flags'
import LivingFlag from './LivingFlag'

/**
 * The banner at the top of a profile. It can show an uploaded photo, the
 * owner's Living Flag, or the default gradient when no cover is set.
 */
export default function ProfileCover({
  profile,
  flagScore = 50,
  label = 'Profile',
  onChangeCover,
  className = '',
}) {
  const coverUrl = profile?.cover_url
  const coverType = profile?.cover_type
  const showPhoto = Boolean(coverUrl) && coverType !== 'flag'
  const showFlag = coverType === 'flag'
  const tier = getFlagTier(flagScore)

  return (
    <div className={`relative h-36 overflow-hidden sm:h-44 ${className}`}>
      {/* Base gradient doubles as the fallback if a photo fails to load. */}
      <div className="absolute inset-0 bg-gradient-to-br from-heart-purple/45 via-heart-red/20 to-heart-yellow/20" />

      {showPhoto && (
        <img
          src={coverUrl}
          alt="Profile cover"
          className="absolute inset-0 h-full w-full object-cover"
          onError={(event) => {
            event.currentTarget.style.display = 'none'
          }}
        />
      )}

      {showFlag && (
        <>
          <div
            className="absolute inset-0"
            style={{
              background: `linear-gradient(115deg, ${tier.color}42 0%, ${tier.color}10 48%, transparent 72%)`,
            }}
          />
          <div
            className="pointer-events-none absolute -right-12 -top-20 h-56 w-56 rounded-full opacity-30 blur-3xl"
            style={{ backgroundColor: tier.color }}
          />
          <div className="absolute inset-y-0 -right-2 flex items-center sm:right-6">
            <LivingFlag score={flagScore} userId={profile?.id} size="lg" />
          </div>
        </>
      )}

      {!showPhoto && !showFlag && (
        <>
          <div className="pointer-events-none absolute -left-12 -top-20 h-48 w-48 rounded-full bg-heart-purple/50 blur-3xl" />
          <div className="pointer-events-none absolute -right-8 -top-10 h-40 w-40 rounded-full bg-heart-red/35 blur-3xl" />
          <div className="pointer-events-none absolute bottom-0 left-1/3 h-24 w-40 rounded-full bg-heart-yellow/20 blur-3xl" />
          <div
            className="pointer-events-none absolute inset-0 opacity-20"
            style={{
              backgroundImage: 'radial-gradient(circle at 1px 1px, white 1px, transparent 0)',
              backgroundSize: '18px 18px',
            }}
          />
        </>
      )}

      <div
        className={`pointer-events-none absolute inset-0 ${
          showPhoto
            ? 'bg-gradient-to-t from-black/60 via-black/10 to-black/25'
            : 'bg-gradient-to-t from-midnight-surface/50 via-transparent to-transparent'
        }`}
      />

      <div className="relative flex h-full items-start gap-2 px-4 pt-4 sm:px-6">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-midnight-border/50 bg-midnight/40 px-2.5 py-1 text-[9px] font-black uppercase tracking-[0.2em] text-ink/80 backdrop-blur">
          <SparkleIcon className="h-3 w-3" />
          {label}
        </span>
      </div>

      {showFlag && (
        <span
          className="absolute bottom-3 right-3 inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[9px] font-black uppercase tracking-[0.14em] backdrop-blur sm:right-6"
          style={{
            backgroundColor: `${tier.color}22`,
            borderColor: `${tier.color}45`,
            color: tier.text || tier.color,
          }}
        >
          <span
            aria-hidden="true"
            className="h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: tier.color }}
          />
          {flagScoreLabel(flagScore)}
        </span>
      )}

      {onChangeCover && (
        <button
          type="button"
          onClick={onChangeCover}
          aria-label="Change cover"
          title="Change cover"
          className={`absolute bottom-3 z-10 inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-black/35 px-3 py-2 text-[10px] font-bold text-white backdrop-blur-sm transition-colors hover:bg-black/50 ${
            showFlag ? 'left-3' : 'right-3'
          }`}
        >
          <CameraIcon className="h-4 w-4" />
          <span className="hidden sm:inline">Change cover</span>
        </button>
      )}
    </div>
  )
}

function SparkleIcon({ className = 'h-4 w-4' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8" />
    </svg>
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
