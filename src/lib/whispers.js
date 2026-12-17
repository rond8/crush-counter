import { supabase } from '../supabaseClient'

/**
 * Fetch whispers with search, tag filtering, and optional parent_id for replies.
 * Uses v4 for case-insensitive tags and random sorting.
 */
export async function getWhispers(search = '', tag = '', parentId = null) {
  const { data, error } = await supabase.rpc('get_whispers_v4', {
    p_search: search?.trim() || '',
    p_tag: tag?.trim() || '',
    p_parent_id: parentId
  })

  if (error) throw error
  return data ?? []
}

/** Fetch one page of the ranked public whisper feed. */
export async function getWhisperFeedPage(search = '', tag = '', offset = 0, limit = 10) {
  const { data, error } = await supabase.rpc('get_whisper_feed', {
    p_search: search?.trim() || '',
    p_tag: tag?.trim() || '',
    p_limit: limit,
    p_offset: offset,
  })

  if (!error) return enrichWhisperPhotoPaths(data ?? [])

  // Keep the feed usable before the new SQL migration is applied. This
  // compatibility path is capped by the existing RPC's 100-row limit.
  if (error.code === 'PGRST202' || /get_whisper_feed/i.test(error.message || '')) {
    const legacy = await getWhispers(search, tag)
    return enrichWhisperPhotoPaths(legacy.slice(offset, offset + limit))
  }
  throw error
}

/**
 * Post a new secret whisper or a reply with optional attachedMusic.
 */
export async function postWhisper(body, color, tags = [], isAnonymous = true, parentId = null, attachedMusic = null, photoFile = null) {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')

  // Normalize tags to lowercase for consistent searching
  const cleanTags = (tags || []).map(t => t.trim().toLowerCase())

  const imagePath = photoFile ? await uploadWhisperPhoto(user.id, photoFile) : null
  const whisper = {
    user_id: user.id,
    body: body.trim(),
    color: color || '#8B5CF6',
    tags: cleanTags,
    is_anonymous: isAnonymous,
    parent_id: parentId,
    attached_music: attachedMusic,
  }
  // Do not send a null image_path: older databases can accept text posts
  // before the photo column migration has reached PostgREST's schema cache.
  if (imagePath) whisper.image_path = imagePath

  const { error } = await supabase.from('whispers').insert(whisper)

  if (error) {
    if (imagePath) await supabase.storage.from('whisper-photos').remove([imagePath])
    throw error
  }
}

/**
 * Like a whisper.
 */
export async function likeWhisper(whisperId) {
  const { data, error } = await supabase.rpc('like_whisper', { p_whisper_id: whisperId })
  if (error) throw error
  return data // returns boolean (true if newly liked)
}

/** Toggle the signed-in user's repost of a public whisper. */
export async function repostWhisper(whisperId) {
  const { data, error } = await supabase.rpc('toggle_whisper_repost', { p_whisper_id: whisperId })
  if (error) throw error
  return data // true when reposted, false when removed
}

/** Remove one of the signed-in user's repost entries from the feed. */
export async function deleteWhisperRepost(repostId) {
  const { error } = await supabase.rpc('delete_whisper_repost', { p_repost_id: repostId })
  if (error) throw error
}

/**
 * Delete own whisper.
 */
export async function deleteWhisper(whisperId) {
  const { data: whisper, error: readError } = await supabase
    .from('whispers')
    .select('image_path')
    .eq('id', whisperId)
    .maybeSingle()
  if (readError) throw readError

  const { error } = await supabase.rpc('delete_whisper', { p_whisper_id: whisperId })
  if (error) throw error
  if (whisper?.image_path) {
    const { error: storageError } = await supabase.storage.from('whisper-photos').remove([whisper.image_path])
    if (storageError) console.warn('Whisper photo cleanup failed:', storageError)
  }
}

/**
 * Report a whisper.
 */
export async function reportWhisper(whisperId, reason, details) {
  const { error } = await supabase.rpc('report_whisper', {
    p_whisper_id: whisperId,
    p_reason: reason,
    p_details: details
  })
  if (error) throw error
}

/**
 * Fetch non-anonymous whispers for a specific user.
 */
export async function getUserPublicWhispers(username) {
  const { data, error } = await supabase.rpc('get_whispers_v4', {
    p_search: `@${username}`,
    p_tag: '',
    p_parent_id: null
  })

  if (error) throw error
  return (data ?? []).filter(w => !w.is_anonymous && w.author_username === username)
}

/** Record complete normalized search phrases for the public Whisper trends. */
export async function recordWhisperSearch(query) {
  if (!query?.trim() || query.trim().length < 2) return
  const cleanQuery = query.trim().toLowerCase()

  try {
    const { error } = await supabase.rpc('record_whisper_search', { p_query: cleanQuery })
    if (!error) return
  } catch (e) {
    // Ignore RPC failure and proceed to fallback
  }

  try {
    const phrase = cleanQuery
      .replace(/[^\p{L}\p{N}_]+/gu, ' ')
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 120)
    if (phrase.length < 2) return
    const today = new Date().toISOString().slice(0, 10)

    const { data: existing } = await supabase
      .from('whisper_search_stats')
      .select('search_count')
      .eq('term', phrase)
      .eq('searched_on', today)
      .maybeSingle()

    if (existing) {
      await supabase
        .from('whisper_search_stats')
        .update({ search_count: (existing.search_count || 1) + 1 })
        .eq('term', phrase)
        .eq('searched_on', today)
    } else {
      await supabase
        .from('whisper_search_stats')
        .insert({ term: phrase, searched_on: today, search_count: 1 })
    }
  } catch (err) {
    console.warn('recordWhisperSearch notice:', err)
  }
}

async function getWhisperRepostRows() {
  const { data: repostRows, error: repostError } = await supabase
    .from('whisper_reposts')
    .select('whisper_id, created_at')
    .order('created_at', { ascending: false })
    .limit(5000)
  if (repostError) throw repostError
  return repostRows || []
}

async function getTopRepostedWhispers() {
  const repostRows = await getWhisperRepostRows()
  if (!repostRows.length) return []

  const counts = new Map()
  repostRows.forEach(({ whisper_id, created_at }) => {
    const entry = counts.get(whisper_id) || { repost_count: 0, latest_repost_at: created_at }
    entry.repost_count += 1
    counts.set(whisper_id, entry)
  })
  const { data: posts, error: postsError } = await supabase
    .from('whispers')
    .select('id, body, is_anonymous, user_id, parent_id')
    .in('id', [...counts.keys()])
  if (postsError || !posts?.length) return []

  const authorIds = [...new Set(posts.filter((post) => !post.is_anonymous).map((post) => post.user_id))]
  let profilesById = new Map()
  if (authorIds.length) {
    const { data: profiles } = await supabase.from('profiles').select('id, username').in('id', authorIds)
    profilesById = new Map((profiles || []).map((profile) => [profile.id, profile.username]))
  }

  return posts
    .filter((post) => post.parent_id === null)
    .map((post) => ({ ...post, author_username: profilesById.get(post.user_id) || null, ...counts.get(post.id) }))
    .sort((a, b) => b.repost_count - a.repost_count || String(b.latest_repost_at).localeCompare(String(a.latest_repost_at)))
    .slice(0, 10)
}

/** Load aggregate Whisper activity for the More page's Trending Now screen. */
export async function getWhisperStats() {
  let rpcData = null
  try {
    const { data, error } = await supabase.rpc('get_whisper_stats')
    if (!error && data) {
      rpcData = data
    }
  } catch (err) {
    console.warn('RPC get_whisper_stats warning, applying fallback:', err)
  }

  // Fetch search terms from table if needed
  let search_terms = rpcData?.search_terms || []
  if (!search_terms.length) {
    try {
      const { data: termsData } = await supabase
        .from('whisper_search_stats')
        .select('term, search_count')
        .order('search_count', { ascending: false })
        .limit(10)

      if (termsData && termsData.length > 0) {
        search_terms = termsData.map((t) => ({ term: t.term, search_count: Number(t.search_count) }))
      }
    } catch {
      // Table fallback warning handled
    }
  }

  let top_reposts = rpcData?.top_reposts || []
  if (!top_reposts.length) {
    try { top_reposts = await getTopRepostedWhispers() } catch { /* Keep the rest of Trending Now available. */ }
  }

  if (rpcData?.repost_aware === true) {
    return {
      sounds: rpcData.sounds || [],
      search_terms,
      top_hashtags: rpcData.top_hashtags || [],
      top_reposts,
    }
  }

  // Full client fallback query if RPC is not available
  try {
    const { data: whispersData } = await supabase
      .from('whispers')
      .select('id, body, tags, attached_music, created_at')
      .is('parent_id', null)
      .order('created_at', { ascending: false })
      .limit(200)

    const whispersList = whispersData || []
    let repostRows = []
    try { repostRows = await getWhisperRepostRows() } catch { /* Stats from the post list remain available. */ }
    const repostCounts = new Map()
    repostRows.forEach(({ whisper_id }) => repostCounts.set(whisper_id, (repostCounts.get(whisper_id) || 0) + 1))
    const listedIds = new Set(whispersList.map((item) => item.id))
    const repostSourceIds = [...new Set(repostRows.map((item) => item.whisper_id).filter((id) => !listedIds.has(id)))]
    let repostedWhispers = []
    for (let index = 0; index < repostSourceIds.length; index += 200) {
      const { data } = await supabase
        .from('whispers')
        .select('id, body, tags, attached_music, created_at, is_anonymous, user_id, parent_id')
        .in('id', repostSourceIds.slice(index, index + 200))
      repostedWhispers.push(...(data || []))
    }
    const postsById = new Map([...whispersList, ...repostedWhispers].map((post) => [post.id, post]))

    // 1. Extract top sounds
    const soundMap = new Map()
    const postsWithActivity = [...whispersList, ...repostedWhispers]
    postsWithActivity.forEach((w) => {
      if (w.attached_music && w.attached_music.title) {
        const title = w.attached_music.title.trim()
        const artist = w.attached_music.artist?.trim() || 'Unknown Artist'
        const key = `${title.toLowerCase()}-${artist.toLowerCase()}`
        const existing = soundMap.get(key) || { title, artist, usage_count: 0 }
        existing.usage_count += 1 + (repostCounts.get(w.id) || 0)
        soundMap.set(key, existing)
      }
    })
    const sounds = [...soundMap.values()]
      .sort((a, b) => b.usage_count - a.usage_count)
      .slice(0, 10)

    // 2. Extract top hashtags in last 24 hours
    const now = Date.now()
    const last24h = now - 24 * 60 * 60 * 1000
    const recentCutoff = Date.now() - 24 * 60 * 60 * 1000
    const recentReposts = repostRows.filter((item) => new Date(item.created_at).getTime() >= recentCutoff)
    const recentWhispers = postsWithActivity.filter(
      (w) => new Date(w.created_at).getTime() >= last24h
    )
    const tagMap = new Map()
    const addTags = (w, weight = 1) => {
      if (Array.isArray(w.tags)) {
        w.tags.forEach((tag) => {
          if (tag && tag.trim()) {
            const cleanTag = tag.trim().toLowerCase()
            tagMap.set(cleanTag, (tagMap.get(cleanTag) || 0) + weight)
          }
        })
      }
    }
    if (recentWhispers.length || recentReposts.length) {
      recentWhispers.forEach((whisper) => addTags(whisper))
      recentReposts.forEach((repost) => {
        const sourceWhisper = postsById.get(repost.whisper_id)
        if (sourceWhisper) addTags(sourceWhisper)
      })
    } else {
      postsWithActivity.forEach((whisper) => addTags(whisper, 1 + (repostCounts.get(whisper.id) || 0)))
    }

    const top_hashtags = [...tagMap.entries()]
      .map(([tag, usage_count]) => ({ tag, usage_count }))
      .sort((a, b) => b.usage_count - a.usage_count)
      .slice(0, 10)

    return {
      sounds,
      search_terms,
      top_hashtags,
      top_reposts
    }
  } catch (fallbackErr) {
    console.warn('Whisper stats fallback warning:', fallbackErr)
    return { sounds: [], search_terms, top_hashtags: [] }
  }
}

async function compressWhisperPhoto(file) {
  if (!file?.type?.startsWith('image/')) throw new Error('Choose an image file.')
  if (file.size > 15 * 1024 * 1024) throw new Error('Choose a photo smaller than 15 MB.')

  const image = await loadWhisperImage(file)
  try {
    const scale = Math.min(1, 1400 / Math.max(image.width, image.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.width * scale))
    canvas.height = Math.max(1, Math.round(image.height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Could not process this photo. Try another image.')
    context.drawImage(image, 0, 0, canvas.width, canvas.height)

    let quality = 0.78
    let blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', quality))
    while (blob && blob.size > 400 * 1024 && quality > 0.4) {
      quality -= 0.1
      blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', quality))
    }
    if (!blob) throw new Error('Could not process this photo. Try another image.')
    if (blob.size > 400 * 1024) throw new Error('This photo is still too large after compression. Choose a smaller image.')
    return blob
  } finally {
    image.close?.()
  }
}

function loadWhisperImage(file) {
  if (typeof createImageBitmap === 'function') return createImageBitmap(file)
  return new Promise((resolve, reject) => {
    const image = new Image()
    const url = URL.createObjectURL(file)
    image.onload = () => {
      URL.revokeObjectURL(url)
      resolve(image)
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Could not read this photo. Try another image.'))
 
    }
    image.src = url
  })
}

async function uploadWhisperPhoto(userId, file) {
  const compressed = await compressWhisperPhoto(file)
  const id = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`
  const path = `${userId}/${id}.webp`
  const { error } = await supabase.storage.from('whisper-photos').upload(path, compressed, {
    contentType: 'image/webp',
    cacheControl: '31536000',
    upsert: false,
  })
  if (error) throw error
  return path
}

async function enrichWhisperPhotoPaths(rows) {
  if (!rows.length || rows.every((row) => Object.prototype.hasOwnProperty.call(row, 'image_path'))) return rows
  const ids = [...new Set(rows.map((row) => row.id).filter(Boolean))]
  if (!ids.length) return rows
  const { data, error } = await supabase.from('whispers').select('id, image_path').in('id', ids)
  if (error) return rows
  const imagePaths = new Map((data ?? []).map((row) => [row.id, row.image_path]))
  return rows.map((row) => ({ ...row, image_path: imagePaths.get(row.id) ?? null }))
}
