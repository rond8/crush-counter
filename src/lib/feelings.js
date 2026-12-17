import { supabase } from '../supabaseClient'

export async function getMyFeelings() {
  const { data, error } = await supabase.rpc('get_my_feelings')
  if (error) throw error
  return data
}

export async function saveMyFeeling({ heartType, targetUsername = '', targetLabel = '' }) {
  const { error } = await supabase.rpc('set_my_feelings', {
    p_heart_type: heartType,
    p_target_username: targetUsername.trim().toLowerCase() || null,
    p_target_label: targetLabel.trim() || null,
  })
  if (error) throw error
}

export async function saveAttractiveHearts(usernames) {
  const { error } = await supabase.rpc('set_attractive_hearts', { p_usernames: usernames })
  if (error) throw error
}

export async function getMyGoldenHeart() {
  const { data, error } = await supabase.rpc('get_my_golden_heart')
  if (error) throw error
  return data
}

export async function saveMyGoldenHeart(username) {
  const normalizedUsername = username?.trim().replace(/^@/, '').toLowerCase() || null
  const { error } = await supabase.rpc('set_my_golden_heart', {
    p_username: normalizedUsername,
  })
  if (error) throw error
}

export async function sendBlueHeart(username, word) {
  const { error } = await supabase.rpc('send_blue_heart', {
    p_username: username.trim().replace(/^@/, '').toLowerCase(),
    p_word: word.trim(),
  })
  if (error) throw error
}

export async function getReceivedBlueHearts() {
  const { data, error } = await supabase.rpc('get_my_received_blue_hearts')
  if (error) throw error
  return data ?? []
}

export async function sendMissyouHeart(username) {
  const { error } = await supabase.rpc('send_missyou_heart', {
    p_username: username.trim().replace(/^@/, '').toLowerCase(),
  })
  if (error) throw error
}

export async function getReceivedMissyouHearts() {
  const { data, error } = await supabase.rpc('get_my_received_missyou_hearts')
  if (error) throw error
  return data ?? []
}

export async function getSentMissyouHearts() {
  const { data, error } = await supabase.rpc('get_my_sent_missyou_hearts')
  if (error) throw error
  return data ?? []
}

export async function sendQuestionHeart(username, question) {
  const { error } = await supabase.rpc('send_question_heart', {
    p_username: username.trim().replace(/^@/, '').toLowerCase(),
    p_question: question.trim(),
  })
  if (error) throw error
}

export async function getReceivedQuestionHearts() {
  const { data, error } = await supabase.rpc('get_my_received_question_hearts')
  if (error) throw error
  return data ?? []
}

export async function getReceivedAttractiveHearts() {
  const { data, error } = await supabase.rpc('get_my_received_attractive_hearts')
  if (error) throw error
  return data ?? []
}

export async function getReceivedGoldenHearts() {
  const { data, error } = await supabase.rpc('get_my_received_golden_hearts')
  if (error) throw error
  return data ?? []
}

export async function getCrushCompetitionCount() {
  const { data, error } = await supabase.rpc('get_my_crush_competition_count')
  if (error) throw error
  return data ?? 0
}

export async function getAttractiveReceivedCount() {
  const { data, error } = await supabase.rpc('get_my_attractive_received_count')
  if (error) throw error
  return data ?? 0
}

export async function getHeartPopups() {
  const { data, error } = await supabase.rpc('get_my_heart_popups')
  if (error) return []
  return data ?? []
}

export async function getCrushHeartNotice(target) {
  if (!target || !target.trim()) return null
  const { data, error } = await supabase.rpc('get_crush_heart_notice', {
    p_target: target.trim().toLowerCase(),
  })
  if (error) return null
  return data
}
