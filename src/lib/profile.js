import { supabase } from '../supabaseClient'
import { normalizeImageUrl } from './utils'

const USERNAME_RE = /^[a-z0-9_]{3,20}$/

const IMAGE_EXTENSIONS = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
}

/**
 * Purchase permanent premium access with coins (one-time). Reaching
 * 5000 fame unlocks it for free too — this is only needed otherwise.
 */
export async function unlockPremium() {
  const { data, error } = await supabase.rpc('unlock_premium')
  if (error) throw error
  return data
}

/**
 * Look up a single public profile by username, for the profile-viewing
 * page. Only ever returns the fields the person chose to fill in —
 * never crush/admirer/match data, which stays private to each account.
 */
export async function getProfileByUsername(username) {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('username', username.trim().toLowerCase())
    .maybeSingle()
  if (error) throw error
  return data
}

/**
 * Change the caller's username. Validates format client-side (same
 * rule as registration), then relies on the DB's unique constraint
 * for the final say on availability. Crush/admirer/message references
 * to the old username are kept intact automatically by a DB trigger
 * (sync_username_change) — nothing else needs to change on rename.
 */
export async function updateUsername(userId, newUsername) {
  const clean = newUsername.trim().toLowerCase()
  if (!USERNAME_RE.test(clean)) {
    throw new Error('Username must be 3-20 characters: lowercase letters, numbers, underscores.')
  }

  const { error } = await supabase.from('profiles').update({ username: clean }).eq('id', userId)
  if (error) {
    if (error.code === '23505') {
      throw new Error('That username is already taken.')
    }
    throw error
  }
  return clean
}

/**
 * Like a profile — costs 1 coin, gives the owner +1 fame. Repeatable,
 * no limit on how many times you can like the same profile. Choose
 * whether this like is anonymous or shows your username in the
 * resulting notification.
 */
export async function likeProfile(username, anonymous = true) {
  const { error } = await supabase.rpc('like_profile', {
    p_username: username.trim().toLowerCase(),
    p_anonymous: anonymous,
  })
  if (error) throw error
}

/**
 * Total like count for a profile.
 */
export async function getProfileLikeCount(username) {
  const { data, error } = await supabase.rpc('get_profile_like_count', {
    p_username: username.trim().toLowerCase(),
  })
  if (error) throw error
  return data ?? 0
}

/**
 * Update the current user's profile fields.
 */
function missingProfileColumn(error) {
  const msg = error?.message || error?.details || ''
  const match =
    msg.match(/column profiles\.(\w+) does not exist/i) ||
    msg.match(/Could not find the '(\w+)' column/i)
  return match?.[1] ?? null
}

export async function updateProfile(userId, fields) {
  let payload = { ...fields }
  for (let attempt = 0; attempt < 8; attempt++) {
    const { error } = await supabase.from('profiles').update(payload).eq('id', userId)
    if (!error) return
    const column = missingProfileColumn(error)
    if (!column || !(column in payload)) throw error
    const { [column]: _dropped, ...rest } = payload
    payload = rest
  }
  throw new Error('Could not save profile changes.')
}

/**
 * Upload a profile picture to the 'avatars' storage bucket, scoped to
 * the user's own folder, and return its public URL.
 */
export async function uploadAvatar(userId, file) {
  const ext = IMAGE_EXTENSIONS[file.type] || 'jpg'
  const path = `${userId}/profile.${ext}`

  const { error: uploadError } = await supabase.storage
    .from('avatars')
    .upload(path, file, {
      upsert: true,
      cacheControl: '0',
      contentType: file.type || undefined,
    })
  if (uploadError) throw uploadError

  const { data } = supabase.storage.from('avatars').getPublicUrl(path)
  return normalizeImageUrl(data.publicUrl)
}

/**
 * Upload a profile cover to the same public bucket, under the user's own
 * folder. Stored under a different filename so it can never overwrite the
 * profile picture.
 */
export async function uploadCover(userId, file) {
  const ext = IMAGE_EXTENSIONS[file.type] || 'jpg'
  const path = `${userId}/cover.${ext}`

  const { error: uploadError } = await supabase.storage
    .from('avatars')
    .upload(path, file, {
      upsert: true,
      cacheControl: '0',
      contentType: file.type || undefined,
    })
  if (uploadError) throw uploadError

  const { data } = supabase.storage.from('avatars').getPublicUrl(path)
  return normalizeImageUrl(data.publicUrl)
}

/**
 * Persist the chosen cover mode. Kept separate from updateProfile so a
 * project that has not run the cover migration fails loudly instead of
 * silently dropping the new columns.
 */
export async function updateProfileCover(userId, { url = null, type = null }) {
  const { error } = await supabase
    .from('profiles')
    .update({ cover_url: url, cover_type: type })
    .eq('id', userId)

  if (error) {
    if (missingProfileColumn(error)) {
      throw new Error('Profile covers are not enabled yet. Run the latest database migration.')
    }
    throw error
  }
}

/** Copy a sign-in provider's temporary avatar into our permanent public bucket. */
export async function importProviderAvatar(userId, sourceUrl) {
  if (!sourceUrl || !/^https?:\/\//i.test(sourceUrl)) return null

  const response = await fetch(sourceUrl)
  if (!response.ok) throw new Error('Could not download your sign-in profile picture.')

  const blob = await response.blob()
  if (!blob.type.startsWith('image/')) throw new Error('Your sign-in profile picture is not a supported image.')
  if (blob.size > 8 * 1024 * 1024) throw new Error('Your sign-in profile picture is too large to save.')

  const extension = blob.type.split('/')[1]?.replace('jpeg', 'jpg') || 'jpg'
  return uploadAvatar(userId, new File([blob], `provider-avatar.${extension}`, { type: blob.type }))
}

/**
 * Look up registered usernames starting with the given text, so the
 * sender can confirm they've got the right account before sending a
 * heart. Excludes the caller's own username from results.
 */
export async function searchUsernames(query, excludeUsername) {
  const clean = query.trim().toLowerCase()
  if (!clean) return []

  const { data, error } = await supabase
    .from('profiles')
    .select('username, display_name, avatar_url')
    .ilike('username', `${clean}%`)
    .limit(6)
  if (error) throw error

  return (data ?? []).filter((p) => p.username !== excludeUsername)
}
