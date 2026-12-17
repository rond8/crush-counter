import { supabase } from '../supabaseClient'

/**
 * Living Flag — five visual tiers. Scores map 1:1 to these bands:
 *   0-25 full red | 26-40 half red | 41-60 neutral | 61-85 half green | 86-100 full green
 */
export const FLAG_TIERS = [
  {
    key: 'full_red',
    name: 'Full Red',
    min: 0,
    max: 25,
    color: '#FF3B5C',
    soft: '#FF8FA3',
    text: '#FF8FA3',
    gradient: 'linear-gradient(135deg, #FF7A93 0%, #FF3B5C 46%, #A80F2C 100%)',
    glow: 'rgba(255, 59, 92, 0.55)',
  },
  {
    key: 'half_red',
    name: 'Half Red',
    min: 26,
    max: 40,
    color: '#FF7D95',
    soft: '#FFC2CE',
    text: '#FF9AAF',
    gradient: 'linear-gradient(135deg, #FFD3DB 0%, #FF8FA3 48%, #DB3F5E 100%)',
    glow: 'rgba(255, 125, 149, 0.4)',
  },
  {
    key: 'neutral',
    name: 'Neutral',
    min: 41,
    max: 60,
    color: '#B9B3C9',
    soft: '#E8E3F5',
    text: '#C9C3DA',
    gradient: 'linear-gradient(135deg, #F7F4FC 0%, #DCD6E8 50%, #A9A2BC 100%)',
    glow: 'rgba(200, 195, 220, 0.3)',
  },
  {
    key: 'half_green',
    name: 'Half Green',
    min: 61,
    max: 85,
    color: '#3FBF6E',
    soft: '#9BE8B4',
    text: '#6FE093',
    gradient: 'linear-gradient(135deg, #D3FADE 0%, #6FE093 46%, #2FAA5C 100%)',
    glow: 'rgba(63, 191, 110, 0.45)',
  },
  {
    key: 'full_green',
    name: 'Full Green',
    min: 86,
    max: 100,
    color: '#12C46A',
    soft: '#7CFFA4',
    text: '#7CFFA4',
    gradient: 'linear-gradient(135deg, #B6FFCF 0%, #42E886 46%, #078A47 100%)',
    glow: 'rgba(48, 255, 140, 0.7)',
  },
]

export const FLAG_VISUALS = FLAG_TIERS.reduce((acc, tier) => {
  acc[tier.key] = tier
  return acc
}, {})

export const FLAG_TAGS = {
  green: [
    { id: 'loyal', label: 'Loyal', emoji: '🛡️' },
    { id: 'funny', label: 'Funny', emoji: '😂' },
    { id: 'good_listener', label: 'Good listener', emoji: '👂' },
    { id: 'kind', label: 'Kind', emoji: '💚' },
    { id: 'honest', label: 'Honest', emoji: '💎' },
  ],
  red: [
    { id: 'dry_texter', label: 'Dry texter', emoji: '💤' },
    { id: 'ghosts', label: 'Ghosts you', emoji: '👻' },
    { id: 'plays_games', label: 'Plays games', emoji: '🎮' },
    { id: 'rude', label: 'Rude', emoji: '😤' },
    { id: 'selfish', label: 'Selfish', emoji: '🙄' },
  ],
}

export const FLAG_TAG_LOOKUP = Object.fromEntries(
  [...FLAG_TAGS.green, ...FLAG_TAGS.red].map((tag) => [tag.id, tag])
)

// Coins charged for flags beyond the one free Green/Red per day.
// The database enforces the same price; keep this in sync with
// supabase/migrations/20261022_living_flag.sql.
export const FLAG_COST = 5

export function clampFlagScore(score) {
  const n = Number(score)
  if (!Number.isFinite(n)) return 50
  return Math.min(100, Math.max(0, n))
}

export function getFlagTier(score = 50) {
  const s = clampFlagScore(score)
  return FLAG_TIERS.find((tier) => s >= tier.min && s <= tier.max) || FLAG_TIERS[2]
}

export function getFlagColor(score = 50) {
  return getFlagTier(score).key
}

export function getFlagTierFromColor(color, score = 50) {
  if (color && FLAG_VISUALS[color]) return FLAG_VISUALS[color]
  return getFlagTier(score)
}

export function flagScoreLabel(score = 50) {
  return `${Math.round(clampFlagScore(score))}% Green Flag`
}

export function flagTagMeta(tag) {
  return FLAG_TAG_LOOKUP[tag] || { id: tag, label: String(tag || '').replace(/_/g, ' '), emoji: '🏷️' }
}

/**
 * How much of the next flag asset should be crossfaded over the current
 * one at this score. 75 -> roughly half_green 42% + full_green 58%,
 * which is exactly the slow morph look described in the spec.
 */
export function getFlagBlend(score = 50) {
  const s = clampFlagScore(score)

  if (s <= 25) {
    return { base: 'full_red', next: 'half_red', weight: s / 25 }
  }
  if (s <= 40) {
    return { base: 'half_red', next: 'neutral', weight: (s - 25) / 15 }
  }
  if (s <= 50) {
    return { base: 'neutral', next: 'half_red', weight: ((50 - s) / 10) * 0.35 }
  }
  if (s <= 60) {
    return { base: 'neutral', next: 'half_green', weight: ((s - 50) / 10) * 0.35 }
  }
  if (s <= 85) {
    return { base: 'half_green', next: 'full_green', weight: (s - 60) / 25 }
  }
  return { base: 'full_green', next: 'full_green', weight: 0 }
}

function firstRow(data) {
  if (Array.isArray(data)) return data[0] ?? null
  return data ?? null
}

export async function getFlagScore(userId = null) {
  const { data, error } = await supabase.rpc('get_flag_score', { p_user_id: userId })
  if (error) throw error
  return firstRow(data)
}

export async function getMyFlagScore() {
  const { data, error } = await supabase.rpc('get_my_flag_score')
  if (error) throw error
  return firstRow(data)
}

export async function getFlagUsage() {
  const { data, error } = await supabase.rpc('get_flag_usage')
  if (error) throw error
  const row = firstRow(data)
  if (!row) return null
  return {
    coins: row.coins ?? 0,
    greenFreeUsed: Boolean(row.green_free_used),
    redFreeUsed: Boolean(row.red_free_used),
    adCredits: row.ad_credits ?? 0,
    shieldCount: row.shield_count ?? 0,
  }
}

export async function getFlagHistory(userId = null, limit = 50) {
  const { data, error } = await supabase.rpc('get_flag_history', {
    p_user_id: userId,
    p_limit: limit,
  })
  if (error) throw error
  return data ?? []
}

export async function sendFlag({
  receiverId,
  type,
  tag,
  isAnonymous = true,
  useAd = false,
}) {
  const { data, error } = await supabase.rpc('send_flag', {
    p_receiver_id: receiverId,
    p_type: type,
    p_tag: tag,
    p_is_anonymous: isAnonymous,
    p_use_ad: useAd,
  })
  if (error) throw error
  return firstRow(data)
}

export async function reportFlag(flagId, reason, details) {
  const { data, error } = await supabase.rpc('report_flag', {
    p_flag_id: flagId,
    p_reason: reason,
    p_details: details?.trim() || null,
  })
  if (error) throw error
  return firstRow(data)
}

/** Refresh the caller's local profile row after a flag changes their score. */
export async function refreshMyFlagScore() {
  const row = await getMyFlagScore()
  if (!row) return null
  return row
}
