import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { getLeaderboard, getTotalUserCount, getMyLeaderboardRank } from '../lib/leaderboard'
import FlagBadge from '../components/FlagBadge'

const RANK_MEDALS = ['🥇', '🥈', '🥉']
const MIN_USERS = 25

function ordinal(n) {
  const v = n % 100
  if (v >= 11 && v <= 13) return `${n}th`
  switch (n % 10) {
    case 1: return `${n}st`
    case 2: return `${n}nd`
    case 3: return `${n}rd`
    default: return `${n}th`
  }
}

export default function Featured() {
  const { profile, session } = useAuth()
  const [profiles, setProfiles] = useState([])
  const [totalUsers, setTotalUsers] = useState(null)
  const [myRank, setMyRank] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    Promise.all([
      getLeaderboard(),
      getTotalUserCount(),
      session ? getMyLeaderboardRank().catch(() => null) : Promise.resolve(null),
    ])
      .then(([leaderboard, count, rank]) => {
        setProfiles(leaderboard)
        setTotalUsers(count)
        setMyRank(rank)
      })
      .catch((err) => setError(err.message || 'Could not load the leaderboard.'))
      .finally(() => setLoading(false))
  }, [session?.user?.id])

  const notEnoughUsers = totalUsers !== null && totalUsers < MIN_USERS
  const myUsername = profile?.username

  return (
    <div className="max-w-2xl mx-auto px-6 py-10 space-y-8">
      <section className="text-center space-y-2">
        <h1 className="font-display text-3xl md:text-4xl">🏆 Featured</h1>
        <p className="text-muted text-sm max-w-md mx-auto">
          The top 10 most famous profiles on Crush Counter — only accounts that chose to be
          featured. Earn fame from 🔥 and 🕯️ items in the{' '}
          <Link to="/spin" className="text-heart-purple hover:underline">
            spin
          </Link>
          .
        </p>
      </section>

      {error && <p className="text-heart-red text-sm text-center">{error}</p>}

      {myRank?.rank != null && (
        <section className="card p-5 sm:p-6 border border-heart-purple/30 bg-gradient-to-b from-heart-purple/10 to-transparent rounded-2xl space-y-2">
          <p className="text-[10px] font-black uppercase tracking-widest text-heart-purple">Your spot</p>
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="font-display text-3xl text-ink font-black">#{myRank.rank}</p>
              <p className="text-sm text-muted mt-1">
                {ordinal(myRank.rank)} of {myRank.total_users} profiles
              </p>
            </div>
            <span className="text-sm font-bold text-heart-yellow whitespace-nowrap bg-heart-yellow/5 px-2 py-1 rounded-lg border border-heart-yellow/20 inline-flex items-center gap-1.5">
              🌟 {myRank.fame ?? 0}
              <FlagBadge score={profile?.flag_score ?? 50} color={profile?.flag_color} size="sm" />
            </span>
          </div>
          {!myRank.opted_in ? (
            <p className="text-xs text-muted">
              Opt in from your{' '}
              <Link to="/dashboard" className="text-heart-purple hover:underline">
                Dashboard
              </Link>{' '}
              to appear on the Featured top 10.
            </p>
          ) : myRank.rank > 10 ? (
            <p className="text-xs text-muted">Keep earning fame to break into the top 10.</p>
          ) : (
            <p className="text-xs text-muted">You&apos;re on the Featured board.</p>
          )}
        </section>
      )}

      {loading ? (
        <p className="text-muted text-sm font-mono text-center">loading…</p>
      ) : notEnoughUsers ? (
        <div className="card p-8 text-center space-y-2">
          <p className="text-3xl">🌱</p>
          <p className="text-sm text-ink font-semibold">The leaderboard isn't open yet</p>
          <p className="text-sm text-muted">
            It unlocks once Crush Counter has {MIN_USERS} accounts — currently {totalUsers}/{MIN_USERS}.
          </p>
        </div>
      ) : profiles.length === 0 ? (
        <div className="card p-8 text-center text-muted text-sm">
          No one has opted in to the leaderboard yet — be the first from your Dashboard.
        </div>
      ) : (
        <div className="space-y-2">
          {profiles.map((p, i) => {
            const isMe = myUsername && p.username === myUsername
            return (
              <Link
                key={p.username}
                to={`/u/${p.username}`}
                className={`card p-4 flex items-center gap-4 hover:ring-2 hover:ring-heart-purple/40 transition-all ${
                  isMe ? 'ring-2 ring-heart-purple/60 bg-heart-purple/5' : i < 3 ? 'ring-1 ring-heart-yellow/40' : ''
                }`}
              >
                <span className="text-lg font-display w-8 text-center text-muted shrink-0">
                  {RANK_MEDALS[i] ?? `#${i + 1}`}
                </span>

                <div className="shrink-0">
                  {p.avatar_url ? (
                    <img src={p.avatar_url} alt="" className="w-11 h-11 rounded-full object-cover ring-2 ring-white/5 shadow-sm" />
                  ) : (
                    <span className="w-11 h-11 rounded-full bg-heart-purple/20 flex items-center justify-center text-sm font-display text-heart-purple font-bold border border-heart-purple/30">
                      {p.username[0]?.toUpperCase()}
                    </span>
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <p className="text-sm font-black text-ink truncate hover:text-heart-purple transition-colors block">
                    @{p.username}
                    {isMe && <span className="ml-2 text-[10px] font-bold uppercase tracking-widest text-heart-purple">You</span>}
                  </p>
                  {(p.gender || p.relationship_status) && (
                    <p className="text-xs text-muted truncate">
                      {[p.gender, p.relationship_status].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>

                <span className="text-sm font-bold text-heart-yellow whitespace-nowrap bg-heart-yellow/5 px-2 py-1 rounded-lg border border-heart-yellow/20 shrink-0 inline-flex items-center gap-1.5">
                  🌟 {p.fame}
                  <FlagBadge score={p.flag_score ?? 50} color={p.flag_color} size="sm" />
                </span>
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}
