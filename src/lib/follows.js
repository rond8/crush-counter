import { supabase } from '../supabaseClient'

export async function getFollowStatus(targetId) {
  const { data, error } = await supabase.rpc('get_follow_status', { p_target_id: targetId })
  if (error) throw error
  const status = Array.isArray(data) ? data[0] : data
  return {
    isFollowing: Boolean(status?.is_following),
    followerCount: Number(status?.follower_count || 0),
    followingCount: Number(status?.following_count || 0),
  }
}

export async function toggleFollow(targetId) {
  const { data, error } = await supabase.rpc('toggle_follow', { p_target_id: targetId })
  if (error) throw error
  return Boolean(data)
}
