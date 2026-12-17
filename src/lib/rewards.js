import { supabase } from '../supabaseClient'
import { showSsvRewardedAd } from './ads'

export const AD_REWARD_DIAMONDS = 5
export const AD_DAILY_LIMIT = 15
export const AD_COOLDOWN_SECONDS = 30
export const MIN_PAYOUT_DIAMONDS = 5000
export const MIN_PAYOUT_PHP = 50
export const DIAMOND_BLOCK = 1000
export const DIAMONDS_PER_PESO = 100 // 1,000 Diamonds = PHP 10.00
export const CHECKIN_REWARDS = [10, 15, 20, 25, 30, 40, 50]

const DEVICE_STORAGE_KEY = 'crush.rewardDeviceId'
let memoryDeviceId = null

export function getRewardDeviceId() {
  try {
    const stored = window.localStorage.getItem(DEVICE_STORAGE_KEY)
    if (stored) return stored

    const generated =
      globalThis.crypto?.randomUUID?.() ||
      `web-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`
    window.localStorage.setItem(DEVICE_STORAGE_KEY, generated)
    return generated
  } catch {
    if (!memoryDeviceId) {
      memoryDeviceId =
        globalThis.crypto?.randomUUID?.() ||
        `web-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`
    }
    return memoryDeviceId
  }
}

function number(value, fallback = 0) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

function normalizeDashboard(row) {
  const balance = Math.max(0, Math.floor(number(row?.reward_diamonds)))
  const adsUsed = Math.max(0, Math.floor(number(row?.ads_used_today)))
  const cooldown = Math.max(0, Math.ceil(number(row?.cooldown_seconds)))

  return {
    rewardDiamonds: balance,
    phpEquivalent: number(row?.php_equivalent, balance / DIAMONDS_PER_PESO),
    minPayoutDiamonds: number(row?.min_payout_diamonds, MIN_PAYOUT_DIAMONDS),
    minPayoutPhp: number(row?.min_payout_php, MIN_PAYOUT_PHP),
    adsUsedToday: adsUsed,
    adDailyLimit: number(row?.ad_daily_limit, AD_DAILY_LIMIT),
    adsRemaining: Math.max(0, number(row?.ad_daily_limit, AD_DAILY_LIMIT) - adsUsed),
    cooldownSeconds: cooldown,
    checkinStreak: Math.max(0, Math.floor(number(row?.checkin_streak))),
    checkinClaimedToday: Boolean(row?.checkin_claimed_today),
    checkinTodayDay: Math.max(1, Math.min(7, Math.floor(number(row?.checkin_today_day, 1)))),
    checkinRewards:
      Array.isArray(row?.checkin_rewards) && row.checkin_rewards.length === 7
        ? row.checkin_rewards.map((value) => number(value))
        : CHECKIN_REWARDS,
    pendingPayoutId: row?.pending_payout_id || null,
  }
}

export async function getRewardsDashboard() {
  const { data, error } = await supabase.rpc('get_reward_dashboard', {
    p_device_id: getRewardDeviceId(),
  })

  if (error) throw error
  const row = Array.isArray(data) ? data[0] : data
  return normalizeDashboard(row)
}

export function getPayoutDiamondsForBalance(balance) {
  return Math.floor(Math.max(0, balance) / DIAMOND_BLOCK) * DIAMOND_BLOCK
}

export async function watchRewardAd(userId) {
  if (!userId) throw new Error('Sign in to earn Reward Diamonds.')

  const deviceId = getRewardDeviceId()
  const reference = globalThis.crypto?.randomUUID?.() ||
    `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`

  const customData = JSON.stringify({
    v: 1,
    user_id: userId,
    device_id: deviceId,
    ref: reference,
  })

  await showSsvRewardedAd({ userId, customData })
  return { deviceId, reference }
}

/**
 * Google's SSV callback is server-to-server, so the credit can land a few
 * seconds after the rewarded video closes. Poll only the server-owned view;
 * never credit optimistically on the client.
 */
export async function waitForAdCredit({
  previousAdsUsed,
  attempts = 20,
  intervalMs = 2000,
} = {}) {
  let latest = null

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (attempt > 0) {
      await new Promise((resolve) => setTimeout(resolve, intervalMs))
    }

    latest = await getRewardsDashboard()
    if (!Number.isFinite(previousAdsUsed) || latest.adsUsedToday > previousAdsUsed) {
      return { confirmed: true, dashboard: latest }
    }
  }

  return { confirmed: false, dashboard: latest ?? (await getRewardsDashboard()) }
}

export async function claimDailyCheckin() {
  const { data, error } = await supabase.rpc('claim_daily_checkin')
  if (error) throw error
  return data || null
}

async function functionErrorMessage(error) {
  let message = error?.message || 'Could not complete the request.'
  const response = error?.context
  if (response && typeof response.json === 'function') {
    try {
      const body = await response.json()
      if (body?.error) message = body.error
    } catch {
      // Keep the SDK's message when the response is not JSON.
    }
  }
  return message
}

export async function requestPayout({
  diamonds,
  method,
  accountName,
  accountNumber,
  ageConfirmed,
}) {
  const { data, error } = await supabase.functions.invoke('request-payout', {
    body: {
      diamonds,
      method,
      account_name: accountName.trim(),
      account_number: accountNumber.trim(),
      age_confirmed: ageConfirmed === true,
    },
  })

  if (error) throw new Error(await functionErrorMessage(error))
  if (!data?.ok) throw new Error(data?.error || 'Could not create the cash-out request.')
  return data.payout
}

export async function getPayoutHistory(limit = 25) {
  const { data, error } = await supabase
    .from('payout_requests')
    .select(
      'id, diamonds_deducted, php_amount, method, account_name, account_number, status, rejection_reason, created_at',
    )
    .order('created_at', { ascending: false })
    .limit(limit)

  if (error) throw error
  return data || []
}

export function formatDiamonds(value) {
  return Math.max(0, number(value)).toLocaleString('en-PH')
}

export function formatPhp(value) {
  return `₱${number(value).toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

export function formatPayoutDate(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('en-PH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function maskAccountNumber(value) {
  const text = String(value || '')
  if (text.length <= 4) return text
  return `${'•'.repeat(Math.min(8, text.length - 4))}${text.slice(-4)}`
}
