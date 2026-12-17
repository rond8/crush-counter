import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { getReceivedCount, getMatches } from '../lib/crush'
import { getMyReceivedGifts } from '../lib/gifts'
import { getFameTier, getNextTier } from '../lib/fame'
import { flagScoreLabel, getFlagTier, getMyFlagScore } from '../lib/flags'
import { handleImageError } from '../lib/utils'
import VerifiedBadge from '../components/VerifiedBadge'
import LivingFlag from '../components/LivingFlag'
import FlagHistory from '../components/FlagHistory'
import ProfileCover from '../components/ProfileCover'
import CoverPicker from '../components/CoverPicker'
import { supabase } from '../supabaseClient'

const GIFT_META = {
  rose: { emoji: '🌹', label: 'Rose' },
  chocolate: { emoji: '🍫', label: 'Chocolate' },
  crown: { emoji: '👑', label: 'Crown' },
}

export default function Profile() {
  const { profile, user } = useAuth()
  const fame = profile?.fame ?? 0
  const tier = getFameTier(fame)
  const nextTier = getNextTier(fame)

  const isVerified = Boolean(profile?.is_verified)

  const [receivedCount, setReceivedCount] = useState(null)
  const [matchCount, setMatchCount] = useState(null)
  const [gifts, setGifts] = useState([])
  const [wishes, setWishes] = useState([])
  const [wishesLoading, setWishesLoading] = useState(true)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [flag, setFlag] = useState(null)
  const [toast, setToast] = useState('')
  const [showCoverPicker, setShowCoverPicker] = useState(false)
  const toastTimer = useRef(null)

  useEffect(() => {
    let cancelled = false
    if (!user?.id) return () => { cancelled = true }

    const loadFlag = () => {
      getMyFlagScore()
        .then((row) => { if (!cancelled) setFlag(row) })
        .catch(() => {})
    }

    loadFlag()
    window.addEventListener('focus', loadFlag)
    return () => {
      cancelled = true
      window.removeEventListener('focus', loadFlag)
    }
  }, [user?.id])

  useEffect(() => {
    let cancelled = false
    Promise.all([getReceivedCount(), getMatches(), getMyReceivedGifts()])
      .then(([count, matches, giftList]) => {
        if (cancelled) return
        setReceivedCount(count)
        setMatchCount(matches.length)
        setGifts(giftList)
      })
      .catch((err) => !cancelled && setError(err.message || 'Could not load your stats.'))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    if (!user?.id) return () => { cancelled = true }
    supabase
      .from('wishlists')
      .select('id, poster_id, title, type, game_name, affiliate_link, created_at')
      .eq('poster_id', user.id)
      .eq('status', 'active')
      .order('created_at', { ascending: false })
      .then(({ data, error: wishError }) => {
        if (cancelled) return
        if (wishError) setError(wishError.message || 'Could not load your wishlists.')
        else setWishes(data || [])
      })
      .finally(() => !cancelled && setWishesLoading(false))
    return () => { cancelled = true }
  }, [user?.id])

  useEffect(() => () => clearTimeout(toastTimer.current), [])

  const showToast = (message) => {
    setToast(message)
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(''), 2400)
  }

  const deleteWish = async (wish) => {
    if (!window.confirm(`Delete “${wish.title || 'this wish'}”?`)) return
    const { error: deleteError } = await supabase
      .from('wishlists')
      .delete()
      .eq('id', wish.id)
      .eq('poster_id', user.id)
    if (deleteError) {
      setError(deleteError.message || 'Could not delete this wish.')
      return
    }
    setWishes((current) => current.filter((item) => item.id !== wish.id))
    showToast('Wish removed')
  }

  const displayName = profile?.display_name?.trim()
  const showDisplayName = Boolean(displayName && displayName.toLowerCase() !== (profile?.username || '').toLowerCase())
  const handle = `@${profile?.username ?? 'member'}`

  // Parse social links (from JSON column or individual fields)
  const social = profile?.social_links || {}
  const instagram = social.instagram ?? profile?.instagram
  const twitter = social.twitter ?? profile?.twitter
  const facebook = social.facebook ?? profile?.facebook
  const tiktok = social.tiktok ?? profile?.tiktok

  const hasSocials = Boolean(instagram || twitter || facebook || tiktok)
  const hasAdmirers = (receivedCount ?? 0) > 0
  const flagScore = flag?.score ?? profile?.flag_score ?? 50
  const flagTier = getFlagTier(flagScore)
  const clampedFlagScore = Math.max(0, Math.min(100, Math.round(flagScore)))

  const interests = [
    profile?.hobbies && { key: 'hobbies', icon: '🎨', label: profile.hobbies },
    profile?.likes && { key: 'likes', icon: '💜', label: profile.likes },
    profile?.favorite_artist && { key: 'artist', icon: '🎵', label: profile.favorite_artist },
  ].filter(Boolean)

  const joined = profile?.created_at ? new Date(profile.created_at) : null
  const joinedLabel = joined && !Number.isNaN(joined.getTime())
    ? joined.toLocaleDateString(undefined, { month: 'short', year: 'numeric' })
    : null

  const metaChips = [
    profile?.age && { key: 'age', icon: 'calendar', label: `${profile.age} yrs` },
    profile?.location && { key: 'location', icon: 'pin', label: profile.location },
    profile?.gender && { key: 'gender', icon: 'user', label: profile.gender },
    profile?.relationship_status && { key: 'status', icon: 'heart', label: profile.relationship_status },
  ].filter(Boolean)

  const tierSpan = nextTier ? Math.max(1, nextTier.min - tier.min) : 1
  const fameProgress = nextTier
    ? Math.min(100, Math.max(0, ((fame - tier.min) / tierSpan) * 100))
    : 100

  const handleCopyUsername = async () => {
    if (!profile?.username) return
    try {
      await navigator.clipboard.writeText(profile.username)
      showToast(`@${profile.username} copied`)
    } catch {
      showToast('Could not copy username')
    }
  }

  const handleShareProfile = async () => {
    const profileUrl = `${window.location.origin}/u/${profile?.username}`
    const shareData = {
      title: 'Find me on Crush Counter!',
      text: 'Send me a secret heart on Crush Counter. Who knows, we might be a match!',
      url: profileUrl,
    }

    if (navigator.share) {
      try {
        await navigator.share(shareData)
      } catch (err) {
        if (err?.name !== 'AbortError') console.error('Share failed:', err)
      }
    } else {
      try {
        await navigator.clipboard.writeText(profileUrl)
        showToast('Profile link copied')
      } catch {
        showToast('Could not copy profile link')
      }
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5 px-4 pb-32 pt-5 sm:space-y-6 sm:px-6 sm:py-8">
      {/* ----------------------------- Hero ----------------------------- */}
      <section className="relative overflow-hidden rounded-[28px] border border-midnight-border bg-midnight-surface shadow-[0_24px_70px_-38px_rgba(0,0,0,0.85)]">
        <ProfileCover
          profile={profile}
          flagScore={flagScore}
          label="Your profile"
          onChangeCover={() => setShowCoverPicker(true)}
        />

        <div className="relative px-5 pb-6 sm:px-8 sm:pb-8">
          <div className="-mt-14 flex flex-col items-center text-center sm:-mt-16">
            {/* Avatar */}
            <div className="relative">
              <div className="rounded-full bg-gradient-to-br from-heart-purple via-heart-red to-heart-yellow p-[3px] shadow-glow">
                <div className="rounded-full bg-midnight-surface p-[3px]">
                  <div className="relative h-24 w-24 overflow-hidden rounded-full bg-heart-purple/15 sm:h-28 sm:w-28">
                    {profile?.avatar_url ? (
                      <>
                        <img
                          src={profile.avatar_url}
                          alt="Your avatar"
                          className="h-full w-full object-cover"
                          onError={handleImageError}
                        />
                        <div className="avatar-fallback hidden h-full w-full items-center justify-center font-display text-3xl font-black text-heart-purple">
                          {profile?.username?.[0]?.toUpperCase() ?? '?'}
                        </div>
                      </>
                    ) : (
                      <div className="flex h-full w-full items-center justify-center font-display text-3xl font-black text-heart-purple">
                        {profile?.username?.[0]?.toUpperCase() ?? '?'}
                      </div>
                    )}
                  </div>
                </div>
              </div>
              <Link
                to="/profile/edit"
                aria-label="Edit profile photo"
                title="Edit profile photo"
                className="pressable absolute -bottom-0.5 right-0 grid h-8 w-8 place-items-center rounded-full border-2 border-midnight-surface bg-heart-purple text-midnight shadow-lg transition-transform hover:scale-105"
              >
                <PencilIcon className="h-3.5 w-3.5" />
              </Link>
            </div>

            {/* Tier */}
            <span
              className="mt-3 inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[9px] font-black uppercase tracking-[0.18em] shadow-sm"
              style={{ backgroundColor: `${tier.color}15`, color: tier.color, borderColor: `${tier.color}35` }}
            >
              <span aria-hidden="true">{tier.emoji}</span>
              {tier.label} tier
            </span>

            {/* Name */}
            <div className="mt-2 flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
              <h1 className="font-display text-3xl font-black leading-tight tracking-tight text-ink sm:text-4xl">
                {showDisplayName ? displayName : handle}
              </h1>
              <VerifiedBadge verified={isVerified} />
              <button
                type="button"
                onClick={handleCopyUsername}
                className="pressable grid h-7 w-7 place-items-center rounded-lg border border-midnight-border bg-midnight/60 text-muted transition-colors hover:border-heart-purple/40 hover:text-ink"
                title="Copy username"
                aria-label="Copy username"
              >
                <CopyIcon className="h-3.5 w-3.5" />
              </button>
            </div>
            {showDisplayName && <p className="mt-0.5 text-sm font-medium text-muted">{handle}</p>}
            {joinedLabel && (
              <p className="mt-1 text-[9px] font-bold uppercase tracking-[0.16em] text-muted/70">
                Member since {joinedLabel}
              </p>
            )}

            {/* Bio */}
            {profile?.bio && (
              <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-ink/85">
                {profile.bio}
              </p>
            )}

            {/* Meta chips */}
            {metaChips.length > 0 && (
              <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                {metaChips.map((chip) => (
                  <span
                    key={chip.key}
                    className="inline-flex max-w-full items-center gap-1.5 truncate rounded-full border border-midnight-border bg-midnight/50 px-2.5 py-1 text-[11px] font-semibold text-muted"
                  >
                    <MetaIcon name={chip.icon} className="h-3.5 w-3.5 shrink-0 text-heart-purple/80" />
                    <span className="truncate">{chip.label}</span>
                  </span>
                ))}
              </div>
            )}

            {/* Interest chips */}
            {interests.length > 0 && (
              <div className="mt-2 flex flex-wrap justify-center gap-1.5">
                {interests.map((interest) => (
                  <span
                    key={interest.key}
                    className="inline-flex max-w-full items-center gap-1.5 truncate rounded-full border border-heart-purple/20 bg-heart-purple/10 px-2.5 py-1 text-[11px] font-semibold text-ink/90"
                    title={interest.label}
                  >
                    <span aria-hidden="true">{interest.icon}</span>
                    <span className="truncate">{interest.label}</span>
                  </span>
                ))}
              </div>
            )}

            {/* Socials */}
            {hasSocials && (
              <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                {instagram && <SocialLink href={`https://instagram.com/${instagram}`} label={`Instagram @${instagram}`} tone="instagram" handle={instagram} icon={<InstagramIcon />} />}
                {twitter && <SocialLink href={`https://x.com/${twitter}`} label={`X @${twitter}`} tone="twitter" handle={twitter} icon={<XIcon />} />}
                {facebook && <SocialLink href={`https://facebook.com/${facebook}`} label={`Facebook ${facebook}`} tone="facebook" handle={facebook} icon={<FacebookIcon />} />}
                {tiktok && <SocialLink href={`https://tiktok.com/@${tiktok}`} label={`TikTok @${tiktok}`} tone="tiktok" handle={tiktok} icon={<TikTokIcon />} />}
              </div>
            )}

            {/* Actions */}
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              <Link
                to="/profile/edit"
                className="btn-primary gap-2 !px-4 !py-2 text-xs font-bold"
              >
                <PencilIcon className="h-4 w-4" />
                Edit profile
              </Link>
              <button
                type="button"
                onClick={handleShareProfile}
                className="btn-ghost gap-2 !px-4 !py-2 text-xs font-semibold"
              >
                <ShareIcon className="h-4 w-4 text-muted" />
                Share
              </button>
              <Link
                to={`/u/${profile?.username}`}
                className="btn-ghost gap-2 !px-4 !py-2 text-xs font-semibold"
              >
                <EyeIcon className="h-4 w-4 text-muted" />
                Public view
              </Link>

              <div className="flex items-center gap-1.5">
                <IconLink to="/settings" label="Settings">
                  <SettingsIcon className="h-4 w-4" />
                </IconLink>
                <IconLink to="/inventory" label="Inventory">
                  <BoxIcon className="h-4 w-4" />
                </IconLink>
                <IconLink to="/businesses" label="Businesses">
                  <StoreIcon className="h-4 w-4" />
                </IconLink>
                {isVerified && (
                  <IconLink to="/verify" label="Verification status" className="border-sky-500/30 text-sky-400 hover:border-sky-400/50 hover:bg-sky-500/10 hover:text-sky-300">
                    <ShieldIcon className="h-4 w-4" />
                  </IconLink>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {error && (
        <div role="alert" className="flex items-start gap-2.5 rounded-2xl border border-heart-red/30 bg-heart-red/10 px-4 py-3 text-sm text-heart-red">
          <InfoIcon className="mt-0.5 h-4 w-4 shrink-0" />
          <p className="min-w-0 break-words">{error}</p>
        </div>
      )}

      {/* ---------------------------- Stats ---------------------------- */}
      <section aria-label="Your stats" className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
        <StatTile
          to="/radar"
          ariaLabel="View people who have a crush on you"
          icon={<HeartIcon className="h-4 w-4" />}
          iconClass="bg-heart-red/10 text-heart-red"
          accentClass="text-heart-red"
          label="Admirers"
          value={receivedCount}
          loading={loading}
          pulse={hasAdmirers}
        />
        <StatTile
          icon={<UsersIcon className="h-4 w-4" />}
          iconClass="bg-heart-purple/10 text-heart-purple"
          accentClass="text-heart-purple"
          label="Matches"
          value={matchCount}
          loading={loading}
        />
        <StatTile
          icon={<StarIcon className="h-4 w-4" filled />}
          iconClass="bg-heart-yellow/10 text-heart-yellow"
          accentClass="text-heart-yellow"
          label="Fame"
          value={fame}
        />
        <StatTile
          icon={<CoinIcon className="h-4 w-4" />}
          iconClass="bg-heart-green/10 text-heart-green"
          accentClass="text-heart-green"
          label="Coins"
          value={Number(profile?.coins ?? 0)}
        />
      </section>

      {/* --------------------- Fame progress card ---------------------- */}
      <section className="card relative overflow-hidden p-5 sm:p-6">
        <div
          className="pointer-events-none absolute -right-16 -top-16 h-44 w-44 rounded-full opacity-20 blur-3xl"
          style={{ backgroundColor: tier.color }}
        />
        <div className="relative flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[9px] font-black uppercase tracking-[0.24em] text-muted">Fame journey</p>
            <h2 className="mt-1 flex items-center gap-2 font-display text-lg font-black text-ink">
              <span aria-hidden="true">{tier.emoji}</span>
              {tier.label}
              {nextTier && (
                <span className="text-xs font-semibold text-muted">
                  → <span style={{ color: nextTier.color }}>{nextTier.label}</span>
                </span>
              )}
            </h2>
          </div>
          <span
            className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-black tabular-nums"
            style={{ backgroundColor: `${tier.color}12`, color: tier.color, borderColor: `${tier.color}30` }}
          >
            <StarIcon className="h-3.5 w-3.5" filled />
            {fame.toLocaleString()}
          </span>
        </div>

        <div className="relative mt-4">
          <div
            className="h-2.5 overflow-hidden rounded-full border border-midnight-border/60 bg-midnight"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(fameProgress)}
            aria-label={nextTier ? `Progress to ${nextTier.label}` : 'Top fame tier reached'}
          >
            <div
              className="h-full rounded-full transition-[width] duration-700 ease-out"
              style={{
                width: `${fameProgress}%`,
                background: `linear-gradient(90deg, ${tier.color}, ${nextTier?.color ?? tier.color})`,
              }}
            />
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[10px] font-semibold text-muted">
            <span>
              {nextTier
                ? `${Math.max(0, nextTier.min - fame).toLocaleString()} fame to ${nextTier.label}`
                : 'Top tier reached — you are a legend.'}
            </span>
            <span className="tabular-nums">
              {nextTier ? `${fame.toLocaleString()} / ${nextTier.min.toLocaleString()}` : `${fame.toLocaleString()} fame`}
            </span>
          </div>
        </div>
      </section>

      {/* ----------------------- Verified perks ----------------------- */}
      {isVerified && (
        <section className="flex items-start gap-3 rounded-2xl border border-sky-500/25 bg-sky-500/[0.07] p-4">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-sky-500/25 bg-sky-500/10 text-sky-400">
            <ShieldIcon className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-black uppercase tracking-[0.16em] text-sky-400">Verified perks</p>
            <p className="mt-1 text-[11px] leading-relaxed text-muted">
              Your account is verified, so your profile stands out in search and your spin
              experience gets a special verified glow.
            </p>
          </div>
        </section>
      )}

      {/* ----------------------- Living Flag -------------------------- */}
      <section className="card relative overflow-hidden p-5 sm:p-6">
        <div
          className="pointer-events-none absolute -bottom-16 -left-16 h-48 w-48 rounded-full opacity-20 blur-3xl"
          style={{ backgroundColor: flagTier.color }}
        />
        <div className="relative grid gap-5 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center">
          <div className="flex justify-center">
            <LivingFlag score={flagScore} userId={profile?.id} size="lg" />
          </div>

          <div className="min-w-0 space-y-3 text-center sm:text-left">
            <div>
              <p className="text-[9px] font-black uppercase tracking-[0.24em] text-muted">Living Flag · Reputation</p>
              <h2 className="mt-1 font-display text-2xl font-black leading-tight" style={{ color: flagTier.text || flagTier.color }}>
                {flagScoreLabel(flagScore)}
              </h2>
              <p className="text-[10px] font-bold uppercase tracking-[0.18em]" style={{ color: flagTier.text || flagTier.color }}>
                {flagTier.name}
              </p>
            </div>

            <div>
              <div
                className="relative h-2.5 rounded-full"
                style={{ background: 'linear-gradient(90deg, #FF5C7A 0%, #B9B3C9 50%, #5FD68A 100%)' }}
                role="img"
                aria-label={`Flag score ${clampedFlagScore} out of 100`}
              >
                <span
                  className="absolute top-1/2 h-4 w-4 -translate-y-1/2 rounded-full border-2 border-midnight-surface bg-ink shadow-md"
                  style={{ left: `calc(${clampedFlagScore}% - 8px)` }}
                />
              </div>
              <div className="mt-1.5 flex items-center justify-between text-[9px] font-bold uppercase tracking-[0.16em] text-muted/70">
                <span>Red</span>
                <span>Neutral</span>
                <span>Green</span>
              </div>
            </div>

            <div className="flex flex-wrap justify-center gap-1.5 sm:justify-start">
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/25 bg-emerald-400/10 px-2.5 py-1 text-[10px] font-bold text-emerald-400">
                🌱 {flag?.green_count ?? 0} green
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-rose-400/25 bg-rose-400/10 px-2.5 py-1 text-[10px] font-bold text-rose-400">
                🚩 {flag?.red_count ?? 0} red
              </span>
            </div>

            <p className="mx-auto max-w-sm text-[11px] leading-relaxed text-muted sm:mx-0">
              Your flag shifts green or red from flags other people send you. It fades 1 point
              toward neutral every day without a new flag.
            </p>
          </div>
        </div>
      </section>

      {/* -------------------------- Wishlists ------------------------- */}
      <section className="card overflow-hidden">
        <header className="flex items-center justify-between gap-3 border-b border-midnight-border/70 px-5 py-4">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-black leading-tight text-ink">My Wishlists</h2>
            <p className="mt-0.5 text-[11px] text-muted">
              {wishes.length > 0 ? `${wishes.length} active ${wishes.length === 1 ? 'wish' : 'wishes'}` : 'Ideas you have shared with admirers.'}
            </p>
          </div>
          <Link
            to="/wishlist"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-heart-purple/25 bg-heart-purple/10 px-3 py-2 text-[11px] font-bold text-heart-purple transition-colors hover:bg-heart-purple/20"
          >
            <PlusIcon className="h-3.5 w-3.5" />
            Add a wish
          </Link>
        </header>

        <div className="p-3.5 sm:p-5">
          {wishesLoading ? (
            <div className="space-y-2">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex items-center gap-3 rounded-xl border border-midnight-border/60 p-3">
                  <span className="skeleton h-10 w-10 shrink-0 rounded-xl" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <span className="skeleton block h-3 w-1/2 rounded-md" />
                    <span className="skeleton block h-2.5 w-1/3 rounded-md" />
                  </div>
                </div>
              ))}
            </div>
          ) : wishes.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-midnight-border bg-midnight/30 px-5 py-8 text-center">
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-heart-purple/10 text-heart-purple">
                <GiftIcon className="h-6 w-6" />
              </span>
              <p className="text-sm font-bold text-ink">No wishes yet</p>
              <p className="max-w-xs text-[11px] leading-relaxed text-muted">
                Share a gift idea and let admirers know what would make you smile.
              </p>
              <Link to="/wishlist" className="mt-1 text-[11px] font-bold text-heart-purple hover:underline">
                Post your first wish →
              </Link>
            </div>
          ) : (
            <div className="space-y-2">
              {wishes.map((wish) => {
                const isShopee = wish.type === 'shopee'
                return (
                  <div
                    key={wish.id}
                    className="group flex items-center gap-3 rounded-xl border border-midnight-border/60 bg-midnight/30 p-3 transition-colors hover:border-heart-purple/30 hover:bg-heart-purple/[0.04]"
                  >
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-heart-purple/10 text-heart-purple">
                      {isShopee ? <BagIcon className="h-5 w-5" /> : <GamepadIcon className="h-5 w-5" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-ink">{wish.title || 'Wishlist item'}</p>
                      <p className="mt-0.5 truncate text-[10px] font-medium text-muted">
                        {isShopee ? 'Shopee product' : wish.game_name || 'Game top-up'}
                      </p>
                    </div>
                    <a
                      href={wish.affiliate_link}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`View ${wish.title || 'wish'}`}
                      className="pressable grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-midnight-border bg-midnight/40 text-muted transition-colors hover:border-heart-purple/40 hover:text-heart-purple"
                    >
                      <ExternalIcon className="h-3.5 w-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => deleteWish(wish)}
                      aria-label={`Delete ${wish.title || 'wish'}`}
                      className="pressable grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-midnight-border bg-midnight/40 text-muted transition-colors hover:border-rose-400/40 hover:text-rose-400"
                    >
                      <TrashIcon className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </section>

      {/* ---------------------- Gifts received ------------------------ */}
      {gifts.length > 0 && (
        <section className="card overflow-hidden">
          <header className="flex items-center justify-between gap-3 border-b border-midnight-border/70 px-5 py-4">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-heart-purple/10 text-heart-purple">
                <GiftIcon className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <h2 className="font-display text-lg font-black leading-tight text-ink">Gifts received</h2>
                <p className="text-[11px] text-muted">Little tokens from your admirers.</p>
              </div>
            </div>
            <span className="shrink-0 rounded-full border border-heart-purple/25 bg-heart-purple/10 px-2.5 py-1 text-[10px] font-black text-heart-purple">
              {gifts.length} total
            </span>
          </header>
          <div className="grid grid-cols-2 gap-2.5 p-3.5 sm:grid-cols-3 sm:gap-3 sm:p-5">
            {gifts.map((gift) => {
              const meta = GIFT_META[gift.gift_type] || { emoji: '🎁', label: 'Gift' }
              return (
                <div
                  key={gift.id}
                  className="flex flex-col items-center gap-1.5 rounded-2xl border border-heart-purple/15 bg-gradient-to-br from-heart-purple/10 to-transparent p-3 text-center"
                >
                  <span className="grid h-11 w-11 place-items-center rounded-full border border-heart-purple/20 bg-midnight/50 text-2xl shadow-inner" aria-hidden="true">
                    {meta.emoji}
                  </span>
                  <p className="w-full truncate text-[11px] font-bold text-ink">From @{gift.from_username}</p>
                  <p className="text-[9px] font-medium text-muted">
                    {meta.label} · {new Date(gift.created_at).toLocaleDateString()}
                  </p>
                </div>
              )
            })}
          </div>
        </section>
      )}

      {/* ------------------------ Flag history ------------------------ */}
      <FlagHistory userId={profile?.id} title="Flags you've received" />

      {/* --------------------------- Footer --------------------------- */}
      <div className="flex items-start gap-3 rounded-2xl border border-midnight-border/70 bg-midnight-surface/60 p-4">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-heart-purple/10 text-heart-purple">
          <ShieldIcon className="h-4 w-4" />
        </span>
        <p className="min-w-0 text-[11px] leading-relaxed text-muted">
          Your crush count includes everyone who currently has you as their crush. It updates as
          people change theirs. We never show you who, unless it&apos;s mutual.
        </p>
      </div>

      {/* ---------------------------- Toast --------------------------- */}
      {showCoverPicker && (
        <CoverPicker
          profile={profile}
          flagScore={flagScore}
          onClose={() => setShowCoverPicker(false)}
          onSaved={(message) => {
            setShowCoverPicker(false)
            showToast(message)
          }}
        />
      )}

      {toast && (
        <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[70] flex justify-center px-4 sm:bottom-8">
          <div
            role="status"
            aria-live="polite"
            className="animate-popIn rounded-full border border-midnight-border bg-midnight-surface px-4 py-2 text-xs font-bold text-ink shadow-xl"
          >
            {toast}
          </div>
        </div>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Small building blocks                                              */
/* ------------------------------------------------------------------ */

function StatTile({ to, icon, iconClass, accentClass, label, value, loading = false, pulse = false, ariaLabel }) {
  const content = (
    <>
      <div className="flex items-start justify-between gap-2">
        <span className={`grid h-9 w-9 place-items-center rounded-xl ${iconClass}`}>{icon}</span>
        <span className="flex items-center gap-1">
          {pulse && (
            <span className="relative flex h-2 w-2" title="New admirers">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-heart-red opacity-70" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-heart-red" />
            </span>
          )}
          {to && <ArrowUpRightIcon className="h-3.5 w-3.5 text-muted/50" />}
        </span>
      </div>
      <div className="mt-3">
        {loading ? (
          <span className="skeleton block h-6 w-12 rounded-md" />
        ) : (
          <p className={`font-display text-2xl font-black leading-none tabular-nums ${accentClass}`}>
            {value == null ? '—' : Number(value).toLocaleString()}
          </p>
        )}
        <p className="mt-1.5 text-[9px] font-black uppercase tracking-[0.16em] text-muted">{label}</p>
      </div>
    </>
  )

  const className = `card-interactive relative overflow-hidden rounded-2xl border border-midnight-border bg-midnight-surface p-4 ${
    to ? 'block hover:border-heart-purple/30' : ''
  }`

  return to ? (
    <Link to={to} aria-label={ariaLabel} className={className}>
      {content}
    </Link>
  ) : (
    <div className={className}>{content}</div>
  )
}

function SocialLink({ href, label, tone, handle, icon }) {
  const tones = {
    instagram: 'border-pink-500/20 bg-pink-500/10 text-pink-400 hover:bg-pink-500/20',
    twitter: 'border-sky-500/20 bg-sky-500/10 text-sky-400 hover:bg-sky-500/20',
    facebook: 'border-blue-500/20 bg-blue-500/10 text-blue-400 hover:bg-blue-500/20',
    tiktok: 'border-emerald-500/20 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20',
  }

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      title={label}
      className={`pressable inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold transition-colors ${tones[tone]}`}
    >
      <span className="h-3.5 w-3.5 shrink-0">{icon}</span>
      <span className="truncate">{handle}</span>
    </a>
  )
}

function IconLink({ to, label, children, className = '' }) {
  return (
    <Link
      to={to}
      aria-label={label}
      title={label}
      className={`pressable grid h-9 w-9 place-items-center rounded-xl border border-midnight-border bg-midnight/50 text-muted transition-colors hover:border-heart-purple/35 hover:text-ink ${className}`}
    >
      {children}
    </Link>
  )
}

function MetaIcon({ name, className = 'h-4 w-4' }) {
  if (name === 'calendar') {
    return (
      <Icon className={className}>
        <rect x="3" y="4" width="18" height="18" rx="2" />
        <path d="M16 2v4M8 2v4M3 10h18" />
      </Icon>
    )
  }
  if (name === 'pin') {
    return (
      <Icon className={className}>
        <path d="M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0 1 18 0Z" />
        <circle cx="12" cy="10" r="3" />
      </Icon>
    )
  }
  if (name === 'user') {
    return (
      <Icon className={className}>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21a8 8 0 0 1 16 0" />
      </Icon>
    )
  }
  return <HeartIcon className={className} />
}

/* ------------------------------------------------------------------ */
/* Icons                                                              */
/* ------------------------------------------------------------------ */

function Icon({ children, className = 'h-4 w-4' }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

function HeartIcon({ className }) {
  return (
    <Icon className={className}>
      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78Z" />
    </Icon>
  )
}

function StarIcon({ className, filled = false }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m12 2 2.6 6.9 7.4.5-5.7 4.8 1.8 7.2L12 17.5 5.9 21.4l1.8-7.2L2 9.4l7.4-.5L12 2Z" />
    </svg>
  )
}

function CopyIcon({ className }) {
  return (
    <Icon className={className}>
      <rect x="9" y="9" width="12" height="12" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </Icon>
  )
}

function PencilIcon({ className }) {
  return (
    <Icon className={className}>
      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
      <path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5Z" />
    </Icon>
  )
}

function ShareIcon({ className }) {
  return (
    <Icon className={className}>
      <circle cx="18" cy="5" r="3" />
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="19" r="3" />
      <path d="m8.6 10.6 6.8-4M8.6 13.4l6.8 4" />
    </Icon>
  )
}

function EyeIcon({ className }) {
  return (
    <Icon className={className}>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </Icon>
  )
}

function SettingsIcon({ className }) {
  return (
    <Icon className={className}>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
    </Icon>
  )
}

function BoxIcon({ className }) {
  return (
    <Icon className={className}>
      <path d="m12 3 9 4.5v9L12 21l-9-4.5v-9L12 3Z" />
      <path d="m3.5 7.7 8.5 4.2 8.5-4.2M12 12v9M7.5 5.2l9 4.5" />
    </Icon>
  )
}

function StoreIcon({ className }) {
  return (
    <Icon className={className}>
      <path d="M4 10v9a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-9M3 10l2-6h14l2 6" />
      <path d="M3 10a3 3 0 0 0 5 2 3 3 0 0 0 4 0 3 3 0 0 0 4 0 3 3 0 0 0 5-2M9 20v-5h6v5" />
    </Icon>
  )
}

function ShieldIcon({ className }) {
  return (
    <Icon className={className}>
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
      <path d="m9 12 2 2 4-4" />
    </Icon>
  )
}

function UsersIcon({ className }) {
  return (
    <Icon className={className}>
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
    </Icon>
  )
}

function CoinIcon({ className }) {
  return (
    <Icon className={className}>
      <ellipse cx="12" cy="6" rx="7" ry="3" />
      <path d="M5 6v4c0 1.7 3.1 3 7 3s7-1.3 7-3V6" />
      <path d="M5 10v4c0 1.7 3.1 3 7 3s7-1.3 7-3v-4" />
    </Icon>
  )
}

function PlusIcon({ className }) {
  return (
    <Icon className={className}>
      <path d="M12 5v14M5 12h14" />
    </Icon>
  )
}

function GiftIcon({ className }) {
  return (
    <Icon className={className}>
      <rect x="3" y="8" width="18" height="4" rx="1" />
      <path d="M12 8v13M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
      <path d="M7.5 8a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 0 1 0 5" />
    </Icon>
  )
}

function BagIcon({ className }) {
  return (
    <Icon className={className}>
      <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4H6Z" />
      <path d="M3 6h18M16 10a4 4 0 0 1-8 0" />
    </Icon>
  )
}

function GamepadIcon({ className }) {
  return (
    <Icon className={className}>
      <rect x="2" y="6" width="20" height="12" rx="4" />
      <path d="M6 12h4M8 10v4M15 11h.01M18 13h.01" />
    </Icon>
  )
}

function ExternalIcon({ className }) {
  return (
    <Icon className={className}>
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
      <path d="M15 3h6v6M10 14 21 3" />
    </Icon>
  )
}

function TrashIcon({ className }) {
  return (
    <Icon className={className}>
      <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" />
    </Icon>
  )
}

function InfoIcon({ className }) {
  return (
    <Icon className={className}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 16v-4M12 8h.01" />
    </Icon>
  )
}

function ArrowUpRightIcon({ className }) {
  return (
    <Icon className={className}>
      <path d="M7 17 17 7M8 7h9v9" />
    </Icon>
  )
}

function InstagramIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-full w-full" aria-hidden="true">
      <rect x="2" y="2" width="20" height="20" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <path d="M17.5 6.5h.01" />
    </svg>
  )
}

function XIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="h-full w-full" aria-hidden="true">
      <path d="M4 4l16 16M20 4 4 20" />
    </svg>
  )
}

function FacebookIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-full w-full" aria-hidden="true">
      <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3V2Z" />
    </svg>
  )
}

function TikTokIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-full w-full" aria-hidden="true">
      <path d="M9 18V5l12-2v13" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="18" cy="16" r="3" />
    </svg>
  )
}
