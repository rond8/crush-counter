import { supabase } from '../supabaseClient'

/**
 * Top 10 profiles by fame — opted-in accounts only, and only once at
 * least 25 accounts exist overall (returns an empty array before that,
 * or if nobody has opted in yet).
 */
export async function getLeaderboard() {
  const { data, error } = await supabase.rpc('get_leaderboard')
  if (error) throw error
  return data ?? []
}

/**
 * Total registered accounts, to show "X/25 users" progress before the
 * leaderboard unlocks.
 */
export async function getTotalUserCount() {
  const { data, error } = await supabase.rpc('get_total_user_count')
  if (error) throw error
  return data ?? 0
}

/**
 * The signed-in user's fame rank among every profile (1 = highest fame).
 * Falls back to a public count if get_my_leaderboard_rank isn't on the DB yet.
 */
export async function getMyLeaderboardRank() {
  const { data, error } = await supabase.rpc('get_my_leaderboard_rank')
  if (!error) {
    const row = Array.isArray(data) ? data[0] : data
    return row ?? null
  }

  const { data: sessionData } = await supabase.auth.getUser()
  const userId = sessionData?.user?.id
  if (!userId) return null

  const { data: mine, error: mineError } = await supabase
    .from('profiles')
    .select('fame, username, leaderboard_opt_in')
    .eq('id', userId)
    .maybeSingle()
  if (mineError) throw mineError
  if (!mine) return null

  const fame = mine.fame ?? 0
  const username = mine.username ?? ''
  const { count: ahead, error: aheadError } = await supabase
    .from('profiles')
    .select('id', { count: 'exact', head: true })
    .or(`fame.gt.${fame},and(fame.eq.${fame},username.lt.${username})`)
  if (aheadError) throw aheadError

  const { count: total, error: totalError } = await supabase
    .from('profiles')
    .select('id', { count: 'exact', head: true })
  if (totalError) throw totalError

  return {
    rank: (ahead ?? 0) + 1,
    fame,
    opted_in: Boolean(mine.leaderboard_opt_in),
    total_users: total ?? 0,
  }
}

/**
 * Record the caller's answer to "want to be featured on the
 * leaderboard if you rank in the top 10?"
 */
export async function setLeaderboardOptIn(optIn) {
  const { error } = await supabase.rpc('set_leaderboard_opt_in', { p_opt_in: optIn })
  if (error) throw error
}
