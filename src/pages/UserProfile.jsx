import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { getProfileByUsername, likeProfile, getProfileLikeCount } from '../lib/profile'
import { getMyCrush, setCrush } from '../lib/crush'
import { isMutualMatch } from '../lib/directMessages'
import { reportUser } from '../lib/reports'
import { isOnline } from '../lib/presence'
import { timeAgo } from '../lib/time'
import { sendFriendRequest, getFriendsList, pokeUser, getRelationshipStatus, getFriendLevel } from '../lib/friends'
import { getFollowStatus, toggleFollow } from '../lib/follows'
import { sendGift } from '../lib/gifts'
import { getMyInventory } from '../lib/game'
import { getFameTier } from '../lib/fame'
import { flagScoreLabel, getFlagScore } from '../lib/flags'
import { handleImageError } from '../lib/utils'
import { getUserPublicWhispers, deleteWhisper, reportWhisper } from '../lib/whispers'
import ReportModal from '../components/ReportModal'
import PunchOverlay from '../components/PunchOverlay'
import VerifiedBadge from '../components/VerifiedBadge'
import ImageModal from '../components/ImageModal'
import WhisperCard from '../components/WhisperCard'
import ConfirmModal from '../components/ConfirmModal'
import LivingFlag from '../components/LivingFlag'
import FlagHistory from '../components/FlagHistory'
import SendFlagModal from '../components/SendFlagModal'
import ProfileCover from '../components/ProfileCover'
import { supabase } from '../supabaseClient'

export default function UserProfile() {
  const { username } = useParams()
  const { profile: myProfile, session, refreshProfile, user } = useAuth()
  const navigate = useNavigate()

  const [target, setTarget] = useState(null)
  const [myCrush, setMyCrush] = useState(null)
  const [matched, setMatched] = useState(false)
  const [whispers, setWhispers] = useState([])
  const [loadingWhispers, setLoadingWhispers] = useState(false)
  const [wishlists, setWishlists] = useState([])
  const [loadingWishlists, setLoadingWishlists] = useState(false)

  // Relationship State
  const [relStatus, setRelStatus] = useState('none') // none | pending_sent | pending_received | friends
  const [friendPoints, setFriendPoints] = useState(0)
  const [friendSending, setFriendSending] = useState(false)
  const [followStatus, setFollowStatus] = useState({ isFollowing: false, followerCount: 0, followingCount: 0 })
  const [followBusy, setFollowBusy] = useState(false)
  const [sending, setSending] = useState(false)

  const [likeCount, setLikeCount] = useState(0)
  const [liking, setLiking] = useState(false)
  const [likeError, setLikeError] = useState('')
  const [showLikeChoice, setShowLikeChoice] = useState(false)
  const [targetFlag, setTargetFlag] = useState(null)
  const [showSendFlag, setShowSendFlag] = useState(false)
  const [flagRefreshKey, setFlagRefreshKey] = useState(0)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [showReport, setShowReport] = useState(false)

  const [reportingWhisperId, setReportingWhisperId] = useState(null)
  const [deletingWhisperId, setDeletingWhisperId] = useState(null)

  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const [showGiftChoice, setShowGiftChoice] = useState(false)
  const [gifting, setGifting] = useState(false)

  // Inventory (for Punching Gloves)
  const [inventory, setInventory] = useState([])

  // Punching gloves — the shared PunchOverlay runs the live session.
  const [punchUse, setPunchUse] = useState(null) // { itemId, username } while overlay is open
  const [punchResult, setPunchResult] = useState(null)

  const [viewingImage, setViewImage] = useState(null)

  const isSelf = myProfile?.username === username?.toLowerCase()
  const hasGlove = inventory.some((i) => i.item_type === 'punching_gloves')

  const refresh = useCallback(async () => {
    setNotFound(false)
    setError('')
    try {
      const targetProfile = await getProfileByUsername(username)

      if (!targetProfile) {
        setNotFound(true)
        setLoading(false)
        return
      }

      setLoadingWhispers(true)
      setLoadingWishlists(true)
      const [crush, likes, rel, userWhispers, userWishlists, follows, inventoryList, flagScore] = await Promise.all([
        getMyCrush(),
        getProfileLikeCount(username).catch(() => 0),
        getRelationshipStatus(targetProfile.id),
        getUserPublicWhispers(username).catch(() => []),
        supabase
          .from('wishlists')
          .select('id, poster_id, title, type, game_name, affiliate_link, created_at')
          .eq('poster_id', targetProfile.id)
          .eq('status', 'active')
          .order('created_at', { ascending: false })
          .then(({ data, error: wishError }) => {
            if (wishError) throw wishError
            return data || []
          })
          .catch((wishError) => {
            console.error('Could not load profile wishlists:', wishError)
            return []
          }),
        getFollowStatus(targetProfile.id).catch(() => ({ isFollowing: false, followerCount: 0, followingCount: 0 })),
        getMyInventory().catch(() => []),
        getFlagScore(targetProfile.id).catch(() => null),
      ])

      setTarget(targetProfile)
      setMyCrush(crush)
      setLikeCount(likes)
      setTargetFlag(flagScore)
      setRelStatus(rel.status)
      setFriendPoints(rel.points)
      setFollowStatus(follows)
      setInventory(inventoryList || [])
      setWhispers(userWhispers)
      setLoadingWhispers(false)
      setWishlists(userWishlists)
      setLoadingWishlists(false)

      const mutual = await isMutualMatch(username).catch(() => false)
      setMatched(mutual)
      setLoading(false)
    } catch (err) {
      setError(err.message || 'Could not load this profile.')
      setLoading(false)
    }
  }, [username])

  useEffect(() => {
    if (showGiftChoice || punchResult || showSendFlag || showReport) {
      document.body.style.overflow = 'hidden'
      return () => {
        document.body.style.overflow = ''
      }
    }
  }, [showGiftChoice, punchResult, showSendFlag, showReport])

  const handleDeleteWishlist = async (wish) => {
    if (!isSelf || !target?.id || !window.confirm(`Delete “${wish.title || 'this wish'}”?`)) return
    const { error: deleteError } = await supabase
      .from('wishlists')
      .delete()
      .eq('id', wish.id)
      .eq('poster_id', target.id)
    if (deleteError) {
      setError(deleteError.message || 'Could not delete this wish.')
      return
    }
    setWishlists((current) => current.filter((item) => item.id !== wish.id))
  }

  useEffect(() => {
    setLoading(true)
    refresh()
  }, [refresh])

  const handleSetCrush = async () => {
    setError('')
    setSuccess('')
    setSending(true)
    try {
      await setCrush(username)
      setSuccess(`@${username} is now your crush.`)
      await refresh()
    } catch (err) {
      setError(err.message || 'Could not set that crush.')
    } finally {
      setSending(false)
    }
  }

  const handleAddFriend = async () => {
    if (!session) return navigate('/login')
    setFriendSending(true)
    try {
      await sendFriendRequest(username)
      setRelStatus('pending_sent')
      alert(`Friend request sent to @${username}!`)
    } catch (err) {
      alert(err.message || 'Could not send friend request.')
    } finally {
      setFriendSending(false)
    }
  }

  const handleToggleFollow = async () => {
    if (!session) return navigate('/login')
    setFollowBusy(true)
    try {
      const isFollowing = await toggleFollow(target.id)
      setFollowStatus((current) => ({ ...current, isFollowing, followerCount: Math.max(0, current.followerCount + (isFollowing ? 1 : -1)) }))
    } catch (err) {
      setError(err.message || 'Could not update follow status.')
    } finally {
      setFollowBusy(false)
    }
  }

  const handleLike = async (anonymous) => {
    if (!session) return navigate('/login')
    setLikeError('')
    setLiking(true)
    setShowLikeChoice(false)
    try {
      await likeProfile(username, anonymous)
      setLikeCount((c) => c + 1)
      await refreshProfile()
    } catch (err) {
      setLikeError(err.message || 'Could not like this profile.')
    } finally {
      setLiking(false)
    }
  }

  const handleSendGift = async (type) => {
    if (!session) return navigate('/login')
    setGifting(true)
    setError('')
    try {
      await sendGift(username, type)
      setSuccess(`You sent a ${type} to @${username}!`)
      setShowGiftChoice(false)
      await refreshProfile()
      await refresh() // Refresh points
    } catch (err) {
      setError(err.message || 'Could not send gift.')
    } finally {
      setGifting(false)
    }
  }

  const handlePoke = async () => {
    try {
      await pokeUser(username)
      alert(`You poked @${username}! 👉`)
    } catch (err) { alert(err.message) }
  }

  /* --------------------------------------------------------------
   * Punching Gloves — 10-second tap-to-punch session on this profile.
   * The shared PunchOverlay consumes the glove, runs the session and
   * reports the summary through onClose.
   * -------------------------------------------------------------- */

  const startPunch = () => {
    const glove = inventory.find((i) => i.item_type === 'punching_gloves')
    if (!glove) return
    setPunchUse({ itemId: glove.id, username })
  }

  const closePunch = (res) => {
    setPunchUse(null)
    setPunchResult({
      started: Boolean(res?.started),
      punches: res?.punches ?? 0,
      fameDealt: res?.fameDealt ?? 0,
      target: res?.target || username,
      error: res?.error || '',
    })
    if (res?.started) {
      // The glove was consumed server-side and the target's fame changed —
      // refresh the page data (target profile + inventory counts).
      refresh().catch(() => {})
      refreshProfile?.()
    }
  }

  const handleCopyUsername = () => {
    navigator.clipboard.writeText(username)
    alert(`@${username} copied to clipboard!`)
  }

  const handleShareProfile = async () => {
    const shareData = {
      title: `Check out @${username} on Crush Counter!`,
      text: `Find @${username} and more on Crush Counter. Send anonymous hearts and find your match!`,
      url: window.location.href,
    }

    if (navigator.share) {
      try {
        await navigator.share(shareData)
      } catch (err) {
        console.error('Share failed:', err)
      }
    } else {
      navigator.clipboard.writeText(window.location.href)
      alert('Profile link copied to clipboard!')
    }
  }

  if (loading) {
    return (
      <div className="max-w-xl mx-auto px-6 py-12 space-y-6">
        <div className="card p-8 text-center space-y-4 animate-pulse bg-white/5 rounded-2xl">
          <div className="w-24 h-24 rounded-full bg-white/10 mx-auto" />
          <div className="h-6 bg-white/10 rounded w-1/3 mx-auto" />
        </div>
      </div>
    )
  }

  if (!loading && !target && error) {
    return (
      <div className="max-w-md mx-auto px-6 py-16 text-center space-y-4">
        <h1 className="font-display text-2xl text-ink font-bold">Could not load profile</h1>
        <p className="text-muted text-sm">{error}</p>
      </div>
    )
  }

  if (notFound) {
    return (
      <div className="max-w-md mx-auto px-6 py-16 text-center space-y-4">
        <div className="w-16 h-16 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-3xl mx-auto">
          🕵️
        </div>
        <h1 className="font-display text-2xl text-ink font-bold">User Not Found</h1>
        <p className="text-muted text-sm">
          There is no active user with the username <span className="font-mono text-ink">@{username}</span>.
        </p>
        <button
          onClick={() => navigate(-1)}
          className="btn-ghost !px-5 !py-2 text-xs font-semibold border border-white/10 hover:bg-white/5"
        >
          Go Back
        </button>
      </div>
    )
  }

  if (isSelf) {
    return (
      <div className="max-w-md mx-auto px-6 py-16 text-center space-y-4">
        <div className="w-16 h-16 rounded-full bg-heart-purple/20 border border-heart-purple/30 text-heart-purple flex items-center justify-center text-3xl mx-auto">
          👋
        </div>
        <h1 className="font-display text-2xl text-ink font-bold">This is your profile</h1>
        <p className="text-muted text-sm">You are currently looking at your public preview.</p>
        <Link to="/profile" className="btn-primary !px-5 !py-2.5 text-xs font-semibold inline-flex">
          Manage Your Profile
        </Link>
      </div>
    )
  }

  const isMyCrush = myCrush?.target_username === username?.toLowerCase()
  const online = isOnline(target?.last_seen)
  const fameTier = getFameTier(target?.fame ?? 0)
  const flagTierScore = targetFlag?.score ?? target?.flag_score ?? 50
  const friendLevel = getFriendLevel(friendPoints)

  return (
    <div className="max-w-2xl mx-auto px-6 py-10 space-y-6">
      {/* Main Profile Header Card */}
      <section className="card border border-white/10 bg-gradient-to-b from-white/[0.04] to-transparent rounded-2xl overflow-hidden shadow-xl">
        <ProfileCover profile={target} flagScore={flagTierScore} label="Profile" />

        <div className="relative p-6 sm:p-8 text-center space-y-5">

        {/* Tier Badge Background Decoration */}
        <div
          className="absolute -top-10 -right-10 w-40 h-40 rounded-full blur-3xl opacity-20 pointer-events-none"
          style={{ backgroundColor: fameTier.color }}
        />

        {/* Living Flag */}
        <div className="relative flex flex-col items-center gap-2">
          {target?.cover_type !== 'flag' && (
            <LivingFlag score={flagTierScore} userId={target?.id} size="md" />
          )}
          <p className="text-[11px] font-black uppercase tracking-[0.18em] text-ink/90">
            {flagScoreLabel(flagTierScore)}
          </p>
          <button
            type="button"
            onClick={() => setShowSendFlag(true)}
            className="text-[10px] font-bold text-heart-purple hover:underline"
          >
            🚩 Send a flag
          </button>
        </div>

        {/* Avatar & Online Indicator */}
        <div
          className="relative w-24 h-24 mx-auto cursor-pointer group"
          onClick={() => target?.avatar_url && setViewImage(target.avatar_url)}
        >
          {target?.avatar_url ? (
            <div className="relative w-24 h-24">
              <img
                src={target.avatar_url}
                alt={`@${target.username}`}
                className={`w-24 h-24 rounded-full object-cover ring-2 ring-heart-purple/50 shadow-md group-hover:opacity-90 transition-all ${fameTier.aura}`}
                onError={handleImageError}
              />
              <div className="avatar-fallback hidden w-24 h-24 rounded-full bg-heart-purple/20 border border-heart-purple/40 text-heart-purple items-center justify-center text-3xl font-bold font-display shadow-md">
                {target?.username?.[0]?.toUpperCase() ?? '?'}
              </div>
              <div className="absolute inset-0 rounded-full bg-black/20 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                <span className="text-white text-[10px] font-bold uppercase tracking-wider">View</span>
              </div>
            </div>
          ) : (
            <div className={`w-24 h-24 rounded-full bg-heart-purple/20 border border-heart-purple/40 text-heart-purple flex items-center justify-center text-3xl font-bold font-display shadow-md transition-all ${fameTier.aura}`}>
              {target?.username?.[0]?.toUpperCase() ?? '?'}
            </div>
          )}
          <span
            className={`absolute bottom-1 right-1 w-4 h-4 rounded-full border-2 border-midnight-bg ${
              online ? 'bg-emerald-400' : 'bg-white/20'
            }`}
            title={online ? 'Online now' : 'Offline'}
          />
        </div>

        {/* Username, Badges, Fame */}
        <div className="space-y-1.5">
          <div className="flex flex-col items-center gap-1 mb-2">
            <span
              className="text-[9px] font-black uppercase tracking-[0.25em] px-2.5 py-0.5 rounded-full border"
              style={{ backgroundColor: `${fameTier.color}15`, color: fameTier.color, borderColor: `${fameTier.color}30` }}
            >
              {fameTier.emoji} {fameTier.label}
            </span>
          </div>

          <div className="inline-flex items-center justify-center gap-1.5 flex-wrap">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink">
              @{target?.username}
            </h1>
            <button
              onClick={handleCopyUsername}
              className="p-1.5 rounded-lg bg-midnight-surface border border-midnight-border text-muted hover:text-ink transition-colors"
              title="Copy username"
            >
              <svg className="w-3.5 h-3.5 fill-none stroke-current stroke-2" viewBox="0 0 24 24">
                <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" />
              </svg>
            </button>
            <VerifiedBadge verified={Boolean(target?.is_verified)} />
          </div>

          {/* Status & Location Meta */}
          <div className="flex items-center justify-center gap-2 text-xs text-muted">
            <span>{online ? 'Online now' : target?.last_seen ? `Active ${timeAgo(target.last_seen)}` : 'Offline'}</span>
            {target?.location && <span>• {target.location}</span>}
          </div>
        </div>

        {/* Friendship Level Badge */}
        {relStatus === 'friends' && (
           <div className="py-2 animate-in zoom-in-95 duration-500">
              <div className="inline-flex flex-col items-center p-3 rounded-2xl bg-white/5 border border-white/10 shadow-inner">
                 <span className="text-[10px] font-black uppercase text-muted tracking-tighter mb-1">Friendship Progress</span>
                 <div className="flex items-center gap-2">
                    <span className="text-xl">💝</span>
                    <div className="text-left">
                       <p className="text-xs font-black leading-none" style={{ color: friendLevel.color }}>Lv.{friendLevel.lv} {friendLevel.label}</p>
                       <p className="text-[9px] text-muted font-bold mt-1">{friendPoints} Points</p>
                    </div>
                 </div>
                 <div className="w-32 h-1 bg-white/5 rounded-full mt-2 overflow-hidden">
                    <div className="h-full transition-all duration-1000" style={{ width: `${Math.min(100, (friendPoints % 200) / 2)}%`, backgroundColor: friendLevel.color }} />
                 </div>
              </div>
           </div>
        )}

        {/* Bio */}
        {target?.bio && (
          <p className="text-sm text-ink/90 max-w-md mx-auto leading-relaxed italic">
            "{target.bio}"
          </p>
        )}

        {/* Interests & Hobbies Section */}
        {(target?.hobbies || target?.likes || target?.favorite_artist) && (
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            {target?.hobbies && (
              <div className="px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs font-medium text-ink flex items-center gap-2">
                <span className="opacity-60">🎨</span>
                {target.hobbies}
              </div>
            )}
            {target?.likes && (
              <div className="px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs font-medium text-ink flex items-center gap-2">
                <span className="opacity-60">❤️</span>
                {target.likes}
              </div>
            )}
            {target?.favorite_artist && (
              <div className="px-3 py-1.5 rounded-xl bg-heart-purple/10 border border-heart-purple/20 text-xs font-medium text-ink flex items-center gap-2">
                <span className="opacity-60">🎵</span>
                {target.favorite_artist}
              </div>
            )}
          </div>
        )}

        {/* Social Actions */}
        <div className="pt-3 border-t border-white/5 flex flex-col items-center gap-3">
          <div className="flex gap-2 flex-wrap justify-center">
            <button
              onClick={handleToggleFollow}
              disabled={followBusy}
              aria-pressed={followStatus.isFollowing}
              className={followStatus.isFollowing ? 'btn-ghost !px-5 !py-2 text-xs font-semibold border border-white/10 rounded-full' : 'btn-primary !px-5 !py-2 text-xs font-semibold rounded-full'}
            >
              {followBusy ? 'Updating…' : followStatus.isFollowing ? 'Following' : 'Follow'}
              {!followBusy && ` · ${followStatus.followerCount}`}
            </button>
            <button
              onClick={handleShareProfile}
              className="btn-ghost !px-5 !py-2 text-xs font-semibold border border-white/10 hover:bg-white/5 inline-flex items-center gap-2 rounded-full transition-transform hover:scale-[1.02]"
            >
              <span>🔗</span>
              <span>Share Profile</span>
            </button>

            {showLikeChoice ? (
              <div className="space-y-2 bg-white/5 p-3 rounded-xl border border-white/10 animate-fade-in w-full max-w-xs">
                <p className="text-xs font-medium text-ink">How would you like to send love?</p>
                <div className="flex gap-2">
                  <button
                    onClick={() => handleLike(true)}
                    disabled={liking}
                    className="btn-ghost flex-1 !py-1.5 text-xs font-semibold border border-white/10 hover:bg-white/10"
                  >
                    🕵️ Secret
                  </button>
                  <button
                    onClick={() => handleLike(false)}
                    disabled={liking}
                    className="btn-primary flex-1 !py-1.5 text-xs font-semibold"
                  >
                    😎 Named
                  </button>
                </div>
                <button
                  onClick={() => setShowLikeChoice(false)}
                  disabled={liking}
                  className="text-[11px] text-muted hover:text-ink block mx-auto pt-1"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <>
                <button
                  onClick={() => (session ? setShowLikeChoice(true) : navigate('/login'))}
                  disabled={liking}
                  className="btn-ghost !px-5 !py-2 text-xs font-semibold border border-white/10 hover:bg-white/5 inline-flex items-center gap-2 rounded-full transition-transform hover:scale-[1.02]"
                >
                  <span className="text-rose-400">🧡</span>
                  <span>{liking ? 'Liking…' : 'Send Like'}</span>
                </button>

                <button
                  onClick={() => (session ? setShowSendFlag(true) : navigate('/login'))}
                  className="btn-ghost !px-5 !py-2 text-xs font-semibold border border-white/10 hover:bg-white/5 inline-flex items-center gap-2 rounded-full transition-transform hover:scale-[1.02]"
                >
                  <span>🚩</span>
                  <span>Send Flag</span>
                </button>

                {/* Friend Button Logic */}
                {relStatus === 'none' && (
                  <button
                    onClick={handleAddFriend}
                    disabled={friendSending}
                    className="btn-primary !px-5 !py-2 text-xs font-semibold inline-center gap-2 rounded-full transition-transform hover:scale-[1.02]"
                  >
                    <span>🤝</span>
                    <span>{friendSending ? '...' : 'Add Friend'}</span>
                  </button>
                )}
                {relStatus === 'pending_sent' && (
                  <button
                    disabled
                    className="btn-ghost !px-5 !py-2 text-xs font-semibold border border-white/10 text-muted rounded-full cursor-default opacity-70"
                  >
                    🕒 Requested
                  </button>
                )}
                {relStatus === 'pending_received' && (
                   <Link
                    to="/friends"
                    className="btn-primary !px-5 !py-2 text-xs font-semibold inline-center gap-2 rounded-full animate-pulse"
                   >
                     Accept Request
                   </Link>
                )}
                {relStatus === 'friends' && (
                   <button
                    onClick={handlePoke}
                    className="btn-ghost !px-5 !py-2 text-xs font-semibold border border-white/10 hover:bg-white/5 inline-flex items-center gap-2 rounded-full transition-transform hover:scale-[1.02]"
                  >
                    <span>👉</span>
                    <span>Poke</span>
                  </button>
                )}

                <button
                  onClick={() => (session ? setShowGiftChoice(true) : navigate('/login'))}
                  className="btn-ghost !px-5 !py-2 text-xs font-semibold border border-white/10 hover:bg-white/5 inline-flex items-center gap-2 rounded-full transition-transform hover:scale-[1.02]"
                >
                  <span>🎁</span>
                  <span>Send Gift</span>
                </button>

                {!isSelf && hasGlove && !punchUse && !punchResult && (
                  <button
                    onClick={startPunch}
                    className="btn-ghost !px-5 !py-2 text-xs font-semibold border border-white/10 hover:bg-white/5 inline-flex items-center gap-2 rounded-full transition-transform hover:scale-[1.02]"
                  >
                    <span>🥊</span>
                    <span>Punch Profile</span>
                  </button>
                )}
              </>
            )}
          </div>

          <p className="text-xs text-muted">
            Received <strong className="text-ink">{likeCount}</strong> like{likeCount === 1 ? '' : 's'}
          </p>
          {likeError && <p className="text-heart-red text-xs">{likeError}</p>}
        </div>
        </div>
      </section>

      <FlagHistory
        userId={target?.id}
        title={`Flags @${target?.username} received`}
        refreshKey={flagRefreshKey}
      />

      {/* Send Living Flag modal */}
      {showSendFlag && (
        <SendFlagModal
          target={target}
          onClose={() => setShowSendFlag(false)}
          onSent={() => {
            setFlagRefreshKey((k) => k + 1)
            if (target?.id) {
              getFlagScore(target.id).then(setTargetFlag).catch(() => {})
            }
          }}
        />
      )}

      {/* Gift Modal */}
      {showGiftChoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="card max-w-sm w-full p-6 text-center space-y-4 shadow-2xl border border-white/10 bg-midnight/95 scale-in-center max-h-[90vh] overflow-y-auto my-auto">
            <div className="flex justify-between items-center">
               <h3 className="text-lg font-display text-ink">Send a Gift</h3>
               <button onClick={() => setShowGiftChoice(false)} className="text-muted text-xl">&times;</button>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <GiftOption type="rose" cost={5} icon="🌹" onSelect={handleSendGift} disabled={gifting} />
              <GiftOption type="chocolate" cost={10} icon="🍫" onSelect={handleSendGift} disabled={gifting} />
              <GiftOption type="crown" cost={50} icon="👑" onSelect={handleSendGift} disabled={gifting} />
            </div>
            <p className="text-[10px] text-muted italic">+ Friendship Points for sending gifts!</p>
          </div>
        </div>
      )}

      {/* Punch session overlay — shared component */}
      {punchUse && (
        <PunchOverlay
          itemId={punchUse.itemId}
          targetUsername={punchUse.username}
          target={target}
          onClose={closePunch}
        />
      )}

      {/* Punch result */}
      {punchResult && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-6 overflow-y-auto">
          <div className="card p-8 text-center max-w-sm w-full shadow-2xl border border-white/10 bg-midnight/95 max-h-[90vh] overflow-y-auto my-auto">
            {punchResult.error ? (
              <>
                <div className="text-5xl mb-3">🥊</div>
                <h3 className="text-lg font-display text-ink mb-1">Punch session failed</h3>
                <p className="text-sm text-heart-red mb-5">{punchResult.error}</p>
              </>
            ) : (
              <>
                <div className="text-5xl mb-3">🥊</div>
                <h3 className="text-lg font-display text-ink mb-1">Punch session over</h3>
                <p className="text-sm text-muted mb-5">
                  {punchResult.punches} punch{punchResult.punches !== 1 ? 'es' : ''} landed on{' '}
                  <span className="font-semibold text-ink">@{punchResult.target}</span> &mdash;{' '}
                  <span className="text-heart-red font-bold">-{punchResult.fameDealt} fame</span>
                </p>
              </>
            )}
            <button
              onClick={() => setPunchResult(null)}
              className="btn-primary w-full !py-2.5 text-sm font-semibold"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Mutual Match Banner */}
      {matched && (
        <section className="card p-5 text-center border border-heart-purple/50 bg-heart-purple/10 shadow-lg rounded-2xl space-y-3 animate-fade-in">
          <div className="space-y-1">
            <h3 className="text-base font-bold text-ink flex items-center justify-center gap-1.5">
              <span>💜</span> Mutual Match!
            </h3>
            <p className="text-xs text-muted">You both have set each other as your active crush.</p>
          </div>
          <Link
            to={`/chat/${target?.username}`}
            className="btn-primary !px-5 !py-2 text-xs font-semibold inline-flex items-center gap-2"
          >
            <span>💬</span> Open Chat
          </Link>
        </section>
      )}

      {/* User's Public Whispers */}
      {(loadingWishlists || wishlists.length > 0) && (
        <section className="space-y-4">
          <h2 className="text-sm font-black uppercase tracking-widest text-muted px-1">@{target?.username}’s Wishlists</h2>
          {loadingWishlists ? (
            <div className="card p-4 text-sm text-muted">Loading wishlists…</div>
          ) : (
            <div className="space-y-2">
              {wishlists.map((wish) => (
                <div key={wish.id} className="card p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-sm text-ink truncate">{wish.title || 'Wishlist item'}</p>
                    <p className="text-xs text-muted mt-1">{wish.type === 'shopee' ? 'Shopee product' : wish.game_name || 'Game top-up'}</p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <a href={wish.affiliate_link} target="_blank" rel="noopener noreferrer" className="text-xs text-heart-purple hover:underline">View</a>
                    {isSelf && <button onClick={() => handleDeleteWishlist(wish)} className="text-xs font-semibold text-rose-400 hover:text-rose-300">Delete</button>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* User's Public Whispers */}
      {whispers.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-sm font-black uppercase tracking-widest text-muted px-1 flex items-center gap-2">
             <span>🤫</span> Public Whispers
          </h2>
          <div className="space-y-3">
             {whispers.map(w => (
               <WhisperCard
                 key={w.id}
                 whisper={w}
                 currentUser={user}
                 currentProfile={myProfile}
                 onDelete={() => setDeletingWhisperId(w.id)}
                 onReport={() => setReportingWhisperId(w.id)}
               />
             ))}
          </div>
        </section>
      )}

      {/* Crush Action Box */}
      <section className="card p-6 text-center border border-white/5 bg-white/[0.02] rounded-2xl space-y-3">
        {isMyCrush ? (
          <div className="space-y-3">
            <p className="text-xs font-medium text-muted">
              💌 <span className="font-mono text-ink">@{target?.username}</span> is currently set as your crush.
            </p>
            <div className="flex flex-col sm:flex-row justify-center gap-2.5">
              <Link to="/messages" className="btn-primary !px-4 !py-2 text-xs font-semibold">
                Send Direct Message
              </Link>
              <Link
                to="/dashboard"
                className="btn-ghost !px-4 !py-2 text-xs font-semibold border border-white/10 hover:bg-white/5"
              >
                Change Active Crush
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-muted">Want to express your interest confidentially?</p>
            <button
              onClick={handleSetCrush}
              disabled={sending}
              className="btn-primary !px-6 !py-2.5 text-xs font-semibold inline-flex items-center gap-2 hover:scale-[1.02] transition-transform"
            >
              <span>💌</span>
              <span>{sending ? 'Updating…' : 'Set as My Crush'}</span>
            </button>
          </div>
        )}
        {error && <p className="text-heart-red text-xs font-medium">{error}</p>}
        {success && <p className="text-emerald-400 text-xs font-medium">{success}</p>}
      </section>

      {/* Footer / Report Link */}
      <div className="text-center pt-2">
        <button
          onClick={() => setShowReport(true)}
          className="text-xs text-muted/80 hover:text-heart-red transition-colors inline-flex items-center gap-1.5"
        >
          <span>🚩</span>
          <span>Report user or profile</span>
        </button>
      </div>

      {showReport && (
        <ReportModal
          title={`Report @${target?.username}`}
          onSubmit={(reason, details) => reportUser(target.username, reason, details)}
          onClose={() => setShowReport(false)}
        />
      )}

      {viewingImage && (
        <ImageModal src={viewingImage} onClose={() => setViewImage(null)} />
      )}

      {/* Whisper Actions Modals */}
      <ConfirmModal
        isOpen={Boolean(deletingWhisperId)}
        title="Delete?"
        message="Remove this whisper?"
        onConfirm={async () => {
          try {
            await deleteWhisper(deletingWhisperId)
            setWhispers(prev => prev.filter(w => w.id !== deletingWhisperId))
            setDeletingWhisperId(null)
          } catch (err) { alert(err.message) }
        }}
        onClose={() => setDeletingWhisperId(null)}
      />

      {reportingWhisperId && (
        <ReportModal
          title="Report Whisper"
          onSubmit={(r, d) => {
            reportWhisper(reportingWhisperId, r, d)
            alert('Report submitted.')
            setReportingWhisperId(null)
          }}
          onClose={() => setReportingWhisperId(null)}
        />
      )}
    </div>
  )
}

function GiftOption({ type, cost, icon, onSelect, disabled }) {
  return (
    <button
      onClick={() => onSelect(type)}
      disabled={disabled}
      className="flex flex-col items-center gap-1.5 p-3 rounded-2xl bg-white/5 border border-white/5 hover:border-heart-purple/40 hover:bg-heart-purple/5 transition-all group disabled:opacity-50"
    >
      <span className="text-2xl group-hover:scale-110 transition-transform">{icon}</span>
      <span className="text-[10px] font-bold text-ink capitalize">{type}</span>
      <span className="text-[9px] text-amber-400">🪙 {cost}</span>
    </button>
  )
}

