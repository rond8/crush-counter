import { supabase } from '../supabaseClient'

/**
 * Claim the once-per-day coin reward. Safe to call every time the app
 * opens — no-ops if already claimed today.
 */
export async function claimDailyCoins() {
  const { data, error } = await supabase.rpc('claim_daily_coins')
  if (error) throw error
  return data?.[0] ?? { awarded: false, amount: 0, new_balance: 0 }
}

/** Award one small, server-capped coin reward for completing a game. */
export async function claimGameCoinReward(gameKey) {
  const { data, error } = await supabase.rpc('claim_game_coin_reward', {
    p_game_key: gameKey,
  })
  if (error) throw error
  return data?.[0] ?? { awarded: 0, new_balance: null, daily_total: 0 }
}

/**
 * Spend coins on a spin. Returns the item won and the new coin balance.
 */
export async function spinWheel() {
  const { data, error } = await supabase.rpc('spin_wheel')
  if (error) throw error
  return data?.[0] ?? null
}

/**
 * Unused items currently in the caller's inventory.
 */
export async function getMyInventory() {
  const { data, error } = await supabase.rpc('get_my_inventory')
  if (error) throw error
  return data ?? []
}

/**
 * Use a 'fire' item — boosts the caller's own fame. Returns new fame total.
 */
export async function useFire(itemId) {
  const { data, error } = await supabase.rpc('use_fire', { p_item_id: itemId })
  if (error) throw error
  return data
}

/**
 * Use a 'use_lighter' item — gifts fame to another username.
 */
export async function useLighter(itemId, targetUsername) {
  const { error } = await supabase.rpc('use_lighter', {
    p_item_id: itemId,
    p_target_username: targetUsername.trim().toLowerCase(),
  })
  if (error) throw error
}

/**
 * Use a 'punching_gloves' item - starts a 10-second punch session against
 * another profile. Returns the new session id.
 */
export async function usePunchingGloves(itemId, targetUsername) {
  const { data, error } = await supabase.rpc('use_punching_gloves', {
    p_item_id: itemId,
    p_target_username: targetUsername.trim().toLowerCase(),
  })
  if (error) throw error
  return data
}

/**
 * Tap once during an active punch session. Chips -0.5 fame off the target
 * (one fame every second tap). Returns { punches, total_deducted,
 * remaining_seconds, expired }.
 */
export async function punch(sessionId) {
  const { data, error } = await supabase.rpc('punch_target', { p_session_id: sessionId })
  if (error) throw error
  return data
}

/**
 * Use a 'sword' item — marks the caller's messages to their current
 * crush as priority for 24h. Returns the expiry timestamp.
 */
export async function useSword(itemId) {
  const { data, error } = await supabase.rpc('use_sword', { p_item_id: itemId })
  if (error) throw error
  return data
}

/**
 * Use a 'star' item — boosts the caller's own fame (same shape as
 * useFire, just a bigger number since it's rarer). Returns new fame
 * total.
 */
export async function useStar(itemId) {
  const { data, error } = await supabase.rpc('use_star', { p_item_id: itemId })
  if (error) throw error
  return data
}

/**
 * Use a 'shield' item — protects the caller's fame from arrows for
 * 24h. Returns the expiry timestamp.
 */
export async function useShield(itemId) {
  const { data, error } = await supabase.rpc('use_shield', { p_item_id: itemId })
  if (error) throw error
  return data
}

/**
 * Use an 'arrow' item — reduces another username's fame by 5 (never
 * below 0). Throws if the target is currently shielded — in that
 * case the item is NOT consumed server-side, so it's still usable
 * against someone else.
 */
export async function useArrow(itemId, targetUsername) {
  const { error } = await supabase.rpc('use_arrow', {
    p_item_id: itemId,
    p_target_username: targetUsername.trim().toLowerCase(),
  })
  if (error) throw error
}

/**
 * Use a 'magnet' item — steals 3 fame from target player.
 */
export async function useMagnet(itemId, targetUsername) {
  const { data, error } = await supabase.rpc('use_magnet', {
    p_item_id: itemId,
    p_target_username: targetUsername.trim().toLowerCase(),
  })
  if (error) throw error
  return data
}

/**
 * Use a 'clover' item — grants +10 coins instantly.
 */
export async function useClover(itemId) {
  const { data, error } = await supabase.rpc('use_clover', { p_item_id: itemId })
  if (error) throw error
  return data
}

/**
 * Use a 'mirror' item — reflects arrow attacks back for 24h.
 */
export async function useMirror(itemId) {
  const { data, error } = await supabase.rpc('use_mirror', { p_item_id: itemId })
  if (error) throw error
  return data
}

/**
 * Use a 'spear' item — pierces shields/mirrors and reduces target's fame by 8.
 */
export async function useSpear(itemId, targetUsername) {
  const { data, error } = await supabase.rpc('use_spear', {
    p_item_id: itemId,
    p_target_username: targetUsername.trim().toLowerCase(),
  })
  if (error) throw error
  return data
}

/**
 * Use a 'pettreat' item — instantly refills the caller's pet's hunger.
 * Returns the new hunger value.
 */
export async function usePetTreat(itemId) {
  const { data, error } = await supabase.rpc('use_pet_treat', { p_item_id: itemId })
  if (error) throw error
  return data
}

/**
 * Use a 'pettoy' item — instantly boosts the caller's pet's happiness.
 * Returns the new happiness value.
 */
export async function usePetToy(itemId) {
  const { data, error } = await supabase.rpc('use_pet_toy', { p_item_id: itemId })
  if (error) throw error
  return data
}

/**
 * Use a 'petmedicine' item — cures sickness and restores health.
 * Returns { health, is_sick }.
 */
export async function usePetMedicine(itemId) {
  const { data, error } = await supabase.rpc('use_pet_medicine', { p_item_id: itemId })
  if (error) throw error
  return data?.[0] ?? null
}

/**
 * Use a 'mysterybox' item.
 */
export async function useMysteryBox(itemId) {
  const { data, error } = await supabase.rpc('use_mystery_box', { p_item_id: itemId })
  if (error) throw error
  return data?.[0] ?? null
}

/**
 * Sell one unused inventory item for coins.
 * Returns { sold_item_type, coins_awarded, new_balance }.
 */
export async function sellInventoryItem(itemId) {
  const { data, error } = await supabase.rpc('sell_inventory_item', { p_item_id: itemId })
  if (error) throw error
  return data?.[0] ?? null
}
