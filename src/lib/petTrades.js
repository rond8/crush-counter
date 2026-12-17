import { supabase } from '../supabaseClient'

/**
 * Set on errors thrown when the pet_trades migration has not been
 * applied to the database yet. The pet page uses it to hide the
 * trading UI instead of showing a scary RPC error.
 */
export const PET_TRADES_UNAVAILABLE = 'PET_TRADES_UNAVAILABLE'

function isMissingRpc(error) {
  const message = String(error?.message ?? '').toLowerCase()
  return (
    error?.code === 'PGRST202' ||
    message.includes('could not find the function') ||
    (message.includes('function public.') && message.includes('does not exist')) ||
    message.includes('schema cache')
  )
}

function unavailableError() {
  const error = new Error('Pet trading needs a one-time database update.')
  error.code = PET_TRADES_UNAVAILABLE
  return error
}

/**
 * Pending offers plus offers resolved in the last week, for both sides
 * of a trade. Row shape matches the get_my_pet_trades RPC.
 */
export async function getMyPetTrades() {
  const { data, error } = await supabase.rpc('get_my_pet_trades')
  if (error) {
    if (isMissingRpc(error)) throw unavailableError()
    throw error
  }
  return Array.isArray(data) ? data : []
}

/**
 * Offer one of your pets to another user by username.
 */
export async function sendPetTrade(petId, recipientUsername, message = '') {
  const { data, error } = await supabase.rpc('send_pet_trade', {
    p_pet_id: petId,
    p_recipient_username: recipientUsername,
    p_message: message || null,
  })
  if (error) {
    if (isMissingRpc(error)) throw unavailableError()
    throw error
  }
  return data?.[0] ?? null
}

/**
 * Accept or decline an incoming offer. Accepting moves the pet to the
 * recipient's habitat if they have a free slot.
 */
export async function respondPetTrade(tradeId, accept) {
  const { data, error } = await supabase.rpc('respond_pet_trade', {
    p_trade_id: tradeId,
    p_accept: accept,
  })
  if (error) {
    if (isMissingRpc(error)) throw unavailableError()
    throw error
  }
  return data?.[0] ?? null
}

/**
 * Withdraw a pending offer you sent. The pet stays with you.
 */
export async function cancelPetTrade(tradeId) {
  const { error } = await supabase.rpc('cancel_pet_trade', { p_trade_id: tradeId })
  if (error) {
    if (isMissingRpc(error)) throw unavailableError()
    throw error
  }
}
