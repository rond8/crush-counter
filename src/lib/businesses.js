import { supabase } from '../supabaseClient'

export const BUSINESS_CATEGORIES = [
  { value: 'cafe', label: 'Cafe', emoji: '☕' },
  { value: 'sari-sari store', label: 'Sari-sari store', emoji: '🏪' },
  { value: 'mall', label: 'Mall', emoji: '🏬' },
  { value: 'restaurant', label: 'Restaurant', emoji: '🍽️' },
  { value: 'bakery', label: 'Bakery', emoji: '🥐' },
  { value: 'barbershop', label: 'Barbershop', emoji: '💈' },
  { value: 'salon', label: 'Salon', emoji: '💅' },
  { value: 'grocery', label: 'Grocery', emoji: '🛒' },
  { value: 'online shop', label: 'Online shop', emoji: '📦' },
  { value: 'service', label: 'Service', emoji: '🧰' },
  { value: 'other', label: 'Other', emoji: '✨' },
]

const CATEGORY_BY_VALUE = Object.fromEntries(BUSINESS_CATEGORIES.map((item) => [item.value, item]))

export function categoryMeta(value) {
  return CATEGORY_BY_VALUE[value] || { value, label: 'Business', emoji: '✨' }
}

const BUSINESS_SELECT = `
  id,
  owner_id,
  name,
  category,
  description,
  address,
  contact,
  image_url,
  created_at,
  owner:profiles!businesses_owner_id_fkey(username, display_name, avatar_url, is_verified),
  business_hearts(count)
`

const POST_SELECT = `
  id,
  business_id,
  author_id,
  title,
  body,
  image_url,
  created_at,
  business_post_hearts(count)
`

function countOf(relation) {
  return Number(relation?.[0]?.count || 0)
}

function shapeBusiness(row, heartedIds) {
  return {
    ...row,
    heartCount: countOf(row.business_hearts),
    hearted: heartedIds ? heartedIds.has(row.id) : false,
    business_hearts: undefined,
  }
}

function shapePost(row, heartedIds) {
  return {
    ...row,
    heartCount: countOf(row.business_post_hearts),
    hearted: heartedIds ? heartedIds.has(row.id) : false,
    business_post_hearts: undefined,
  }
}

export async function getBusinesses(userId) {
  const { data, error } = await supabase
    .from('businesses')
    .select(BUSINESS_SELECT)
    .order('created_at', { ascending: false })
  if (error) throw error

  let heartedIds = new Set()
  if (userId) {
    const { data: hearts, error: heartError } = await supabase
      .from('business_hearts')
      .select('business_id')
      .eq('user_id', userId)
    if (heartError) throw heartError
    heartedIds = new Set((hearts || []).map((heart) => heart.business_id))
  }

  return (data || []).map((row) => shapeBusiness(row, heartedIds))
}

export async function getBusiness(businessId, userId) {
  const { data, error } = await supabase
    .from('businesses')
    .select(BUSINESS_SELECT)
    .eq('id', businessId)
    .maybeSingle()
  if (error) throw error
  if (!data) return null

  let hearted = false
  if (userId) {
    const { data: heart, error: heartError } = await supabase
      .from('business_hearts')
      .select('business_id')
      .eq('business_id', businessId)
      .eq('user_id', userId)
      .maybeSingle()
    if (heartError) throw heartError
    hearted = Boolean(heart)
  }

  return shapeBusiness(data, hearted ? new Set([businessId]) : new Set())
}

export async function getMyBusiness(userId) {
  if (!userId) return null
  const { data, error } = await supabase
    .from('businesses')
    .select(BUSINESS_SELECT)
    .eq('owner_id', userId)
    .maybeSingle()
  if (error) throw error
  return data ? shapeBusiness(data, null) : null
}

export async function saveBusiness(userId, business) {
  const payload = {
    owner_id: userId,
    name: business.name.trim(),
    category: business.category,
    description: business.description?.trim() || null,
    address: business.address?.trim() || null,
    contact: business.contact?.trim() || null,
    image_url: business.imageUrl?.trim() || null,
  }

  if (business.id) {
    const { data, error } = await supabase
      .from('businesses')
      .update(payload)
      .eq('id', business.id)
      .eq('owner_id', userId)
      .select('id')
      .maybeSingle()
    if (error) throw error
    return data
  }

  const { data, error } = await supabase
    .from('businesses')
    .insert(payload)
    .select('id')
    .maybeSingle()
  if (error) throw error
  return data
}

export async function deleteBusiness(businessId, userId) {
  const { error } = await supabase
    .from('businesses')
    .delete()
    .eq('id', businessId)
    .eq('owner_id', userId)
  if (error) throw error
}

export async function getBusinessPosts(businessId, userId) {
  const { data, error } = await supabase
    .from('business_posts')
    .select(POST_SELECT)
    .eq('business_id', businessId)
    .order('created_at', { ascending: false })
  if (error) throw error

  const posts = data || []
  let heartedIds = new Set()
  if (userId && posts.length) {
    const { data: hearts, error: heartError } = await supabase
      .from('business_post_hearts')
      .select('post_id')
      .eq('user_id', userId)
      .in('post_id', posts.map((post) => post.id))
    if (heartError) throw heartError
    heartedIds = new Set((hearts || []).map((heart) => heart.post_id))
  }

  return posts.map((row) => shapePost(row, heartedIds))
}

export async function createBusinessPost(userId, businessId, { title, body, imageUrl }) {
  const { error } = await supabase.from('business_posts').insert({
    business_id: businessId,
    author_id: userId,
    title: title?.trim() || null,
    body: body.trim(),
    image_url: imageUrl?.trim() || null,
  })
  if (error) throw error
}

export async function deleteBusinessPost(postId, businessId) {
  const { error } = await supabase
    .from('business_posts')
    .delete()
    .eq('id', postId)
    .eq('business_id', businessId)
  if (error) throw error
}

export async function setBusinessHeart(businessId, userId, shouldHeart) {
  if (shouldHeart) {
    const { error } = await supabase
      .from('business_hearts')
      .insert({ business_id: businessId, user_id: userId })
    if (error && error.code !== '23505') throw error
    return
  }
  const { error } = await supabase
    .from('business_hearts')
    .delete()
    .eq('business_id', businessId)
    .eq('user_id', userId)
  if (error) throw error
}

export async function setBusinessPostHeart(postId, userId, shouldHeart) {
  if (shouldHeart) {
    const { error } = await supabase
      .from('business_post_hearts')
      .insert({ post_id: postId, user_id: userId })
    if (error && error.code !== '23505') throw error
    return
  }
  const { error } = await supabase
    .from('business_post_hearts')
    .delete()
    .eq('post_id', postId)
    .eq('user_id', userId)
  if (error) throw error
}
