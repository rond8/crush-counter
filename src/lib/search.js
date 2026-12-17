import { supabase } from '../supabaseClient'

function searchTerms(query) {
  return [...new Set((query.toLowerCase().match(/[\p{L}\p{N}_]+/gu) || [])
    .filter((term) => term.length >= 2))].slice(0, 4)
}

/** Search profiles by any word in a multiword query and rank the best matches. */
export async function globalSearchUsers(query) {
  const terms = searchTerms(query || '')
  if (!terms.length) return []

  const filters = terms.flatMap((term) => [
    `username.ilike.%${term}%`,
    `display_name.ilike.%${term}%`,
  ])
  const { data, error } = await supabase
    .from('profiles')
    .select('id, username, display_name, avatar_url, fame, is_verified')
    .or(filters.join(','))
    .limit(30)
  if (error) throw error

  const ranked = (data ?? []).map((user) => {
    const username = (user.username || '').toLowerCase()
    const displayName = (user.display_name || '').toLowerCase()
    const score = terms.reduce((total, term) => total
      + (username.includes(term) ? 2 : 0)
      + (displayName.includes(term) ? 1 : 0), 0)
    return { user, score }
  })

  return ranked
    .sort((a, b) => b.score - a.score || (b.user.fame || 0) - (a.user.fame || 0))
    .slice(0, 10)
    .map(({ user }) => user)
}

/** Search whispers by each word, prioritizing results that match more terms. */
export async function globalSearchWhispers(query) {
  const terms = searchTerms(query || '')
  if (!terms.length) return []

  try {
    const results = await Promise.all(terms.map(async (term) => {
      const { data, error } = await supabase.rpc('get_whispers_v4', {
        p_search: term,
        p_tag: '',
        p_parent_id: null
      })
      if (error) throw error
      return data ?? []
    }))

    const ranked = new Map()
    results.forEach((rows) => rows.forEach((whisper) => {
      const text = `${whisper.body || ''} ${whisper.author_username || ''}`.toLowerCase()
      const score = terms.reduce((total, term) => total + (text.includes(term) ? 1 : 0), 0)
      const previous = ranked.get(whisper.id)
      if (previous) previous.score = Math.max(previous.score, score)
      else ranked.set(whisper.id, { whisper, score })
    }))

    return [...ranked.values()]
      .sort((a, b) => b.score - a.score || new Date(b.whisper.created_at) - new Date(a.whisper.created_at))
      .slice(0, 10)
      .map(({ whisper }) => whisper)
  } catch (err) {
    console.warn('RPC get_whispers_v4 search warning:', err)
  }

  try {
    const results = await Promise.all(terms.map(async (term) => {
      const { data, error } = await supabase
        .from('whispers')
        .select('id, body, created_at, is_anonymous, user_id')
        .ilike('body', `%${term}%`)
        .is('parent_id', null)
        .limit(10)
      if (error) throw error
      return data ?? []
    }))
    const unique = new Map(results.flat().map((whisper) => [whisper.id, whisper]))
    return [...unique.values()]
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .slice(0, 10)
      .map((whisper) => ({
        id: whisper.id,
        body: whisper.body,
        created_at: whisper.created_at,
        author_username: whisper.is_anonymous ? 'Anonymous' : 'User',
        like_count: 0,
        reply_count: 0,
      }))
  } catch (err) {
    console.warn('Fallback whisper search error:', err)
    return []
  }
}

/** Common app routes for quick navigation. */
export const APP_SHORTCUTS = [
  { label: 'Spin Wheel', to: '/spin', icon: '\u{1F3A1}' },
  { label: 'Art Corner', to: '/art-corner', icon: '\u{1F3A8}' },
  { label: 'Whisper Wall', to: '/whispers', icon: '\u{1F92B}' },
  { label: 'Admirers Radar', to: '/radar', icon: '\u{1F4E1}' },
  { label: 'Shop Items', to: '/shop', icon: '\u{1F6CD}\uFE0F' },
  { label: 'Missions', to: '/missions', icon: '\u{1F3AF}' },
  { label: 'Music Streaming', to: '/music', icon: '\u{1F3B5}' },
  { label: 'Movie Club', to: '/movies', icon: '\u{1F3AC}' },
  { label: 'Edit Profile', to: '/profile/edit', icon: '\u270F\uFE0F' },
]
