import { supabase } from '../supabaseClient'

export const PET_SPECIES = ['dog', 'cat', 'bunny', 'dragon', 'chick', 'wolf']

/**
 * Presentation details for each adoptable species. Kept next to the
 * RPC helpers so the pet page, dashboard widget and adoption flow all
 * describe the same creatures the same way.
 */
export const PET_SPECIES_INFO = {
  dog: {
    name: 'Puppy',
    emoji: '🐶',
    tagline: 'A loyal little shadow who follows you everywhere.',
    trait: 'Steady earner',
  },
  cat: {
    name: 'Kitty',
    emoji: '🐱',
    tagline: 'Independent, curious, and quietly fond of you.',
    trait: 'Fame magnet',
    spriteSheet: {
      normal: {
        src: 'https://res.cloudinary.com/oogjnepp/image/upload/v1793341542/virtual-pet-Idle-Pose-512x64px.png',
        frames: 8,
        frameWidth: 64,
        frameHeight: 64,
        scale: 1.4,
        duration: 0.8,
      },
      sick: {
        src: 'https://res.cloudinary.com/oogjnepp/image/upload/v1793341529/sprite-256x256px-6f-sheet.png',
        frames: 6,
        frameWidth: 256,
        frameHeight: 256,
        scale: 0.4,
        duration: 1.0,
      },
    },
  },
  bunny: {
    name: 'Bunny',
    emoji: '🐰',
    tagline: 'Soft-footed and endlessly bouncy.',
    trait: 'Lucky hopper',
  },
  dragon: {
    name: 'Dragon',
    emoji: '🐲',
    tagline: 'Small wings, enormous personality.',
    trait: 'Rare treasure',
  },
  chick: {
    name: 'Chick',
    emoji: '🐥',
    tagline: 'A pocket-sized ball of sunshine.',
    trait: 'Gift finder',
  },
  wolf: {
    name: 'Wolf',
    emoji: '🐺',
    tagline: 'A silver shadow with a nose for trouble.',
    trait: 'Fame hunter',
  },
}

export function getSpeciesInfo(species) {
  return (
    PET_SPECIES_INFO[species] ?? {
      name: species ? species[0].toUpperCase() + species.slice(1) : 'Companion',
      emoji: '🐾',
      tagline: 'A one-of-a-kind companion.',
      trait: 'Mystery',
    }
  )
}

/** Coarse health state used for sprites and habitat styling. */
export function getPetState(pet) {
  if (!pet?.is_alive) return 'dead'
  if (pet.is_sick) return 'sick'
  return 'normal'
}

/**
 * Mood label + emoji. Deliberately derived from the live stats so the
 * habitat reacts immediately after feeding or playing.
 */
export function getPetMood(pet) {
  if (!pet?.is_alive) return { key: 'resting', emoji: '🕊️', label: 'At rest' }
  if (pet.is_sick) return { key: 'sick', emoji: '🤒', label: 'Feeling poorly' }

  const hunger = Number(pet.hunger ?? 0)
  const happiness = Number(pet.happiness ?? 0)
  const health = Number(pet.health ?? 0)

  if (hunger < 20 || happiness < 20 || health < 30) {
    return { key: 'low', emoji: '🥺', label: 'Needs some love' }
  }
  if (hunger >= 70 && happiness >= 70 && health >= 70) {
    return { key: 'thriving', emoji: '😄', label: 'Thriving' }
  }
  return { key: 'content', emoji: '🙂', label: 'Doing okay' }
}

/** Local YYYY-MM-DD string, matching the plain date returned by Postgres. */
export function todayStr() {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function hasClaimedPetYieldToday(pet) {
  return Boolean(pet?.last_yield_date) && pet.last_yield_date === todayStr()
}

/* ------------------------------------------------------------------
   Levels
   XP is stored on the pet and the level is derived with the same
   formula used by the database: floor(sqrt(xp / 25)) + 1.
   Level 2 arrives at 25 XP, level 3 at 100 XP, level 4 at 225 XP…
   ------------------------------------------------------------------ */

export const PET_XP_STEP = 25
export const PET_MAX_SLOTS = 3

export function getPetLevel(pet) {
  const stored = Number(pet?.level)
  if (Number.isFinite(stored) && stored >= 1) return Math.floor(stored)

  const xp = Math.max(0, Number(pet?.xp) || 0)
  return Math.max(1, Math.floor(Math.sqrt(xp / PET_XP_STEP)) + 1)
}

export function getPetLevelProgress(pet) {
  const level = getPetLevel(pet)
  const xp = Math.max(0, Number(pet?.xp) || 0)
  const base = PET_XP_STEP * (level - 1) ** 2
  const next = PET_XP_STEP * level ** 2
  const earned = Math.max(0, xp - base)
  const needed = Math.max(1, next - base)

  return {
    level,
    xp,
    base,
    next,
    earned,
    needed,
    remaining: Math.max(0, needed - earned),
    percent: Math.min(100, Math.round((earned / needed) * 100)),
  }
}

export function getPetKey(pet) {
  return pet?.id ?? pet?.owner_id ?? null
}

export function nextPetSlotCost(currentSlots) {
  return 100 * Math.max(1, Math.min(PET_MAX_SLOTS, Number(currentSlots) || 1))
}


const ASSET_BASE = 'https://ifhtaieggnvoaeuecuxd.supabase.co/storage/v1/object/public/game-assets'

/**
 * Sprite formats, in the order PetSprite should try them. Animated
 * GIFs are preferred; PNG artwork still works as a fallback.
 */
export const PET_SPRITE_EXTENSIONS = ['gif', 'png']

/**
 * Custom art lives in its own folder so the legacy static PNGs in
 * `pets/` cannot hide the built-in animated rig. Upload to
 * `game-assets/pets/custom/` to override the rig for a species.
 */
const PET_SPRITE_FOLDER = 'pets/custom'

/**
 * Bump this after replacing artwork in the bucket. Uploaded files keep
 * their URL, so a version query string is the only way to force phones
 * to drop the cached copy. See PET_SPRITES.md.
 */
export const PET_SPRITE_VERSION = 1

/**
 * Path to a sprite for a species + state. state is
 * 'normal' | 'sick' | 'dead'. Served from the public 'game-assets'
 * bucket in Supabase Storage rather than a local /public folder.
 */
export function getPetImage(species, state = 'normal', extension = 'gif') {
  const suffix = state === 'normal' ? '' : `_${state}`
  return `${ASSET_BASE}/${PET_SPRITE_FOLDER}/${species}${suffix}.${extension}?v=${PET_SPRITE_VERSION}`
}

/**
 * Candidate URLs for a sprite, tried in order by PetSprite. This lets
 * species migrate to GIF one at a time without breaking the rest.
 */
export function getPetImageCandidates(species, state = 'normal') {
  if (!species) return []
  return PET_SPRITE_EXTENSIONS.map((extension) => getPetImage(species, state, extension))
}

/**
 * Pick a random species client-side. Used only for the first, free
 * reveal before any coins are involved — purely cosmetic, since the
 * server independently validates whatever species is eventually
 * submitted to adoptPet().
 */
export function rollRandomSpecies() {
  return PET_SPECIES[Math.floor(Math.random() * PET_SPECIES.length)]
}

/**
 * Reroll to a new random species — costs 1 coin, deducted
 * server-side. Returns the new species.
 */
export async function rerollPetSpecies() {
  const { data, error } = await supabase.rpc('reroll_pet_species')
  if (error) throw error
  return data
}

/**
 * True when the database hasn't had the multi-pet migration applied
 * yet. In that case we fall back to the original single-pet RPCs so
 * the page keeps working while the SQL is being rolled out.
 */
function isMissingRpc(error) {
  const message = String(error?.message ?? '').toLowerCase()
  return (
    error?.code === 'PGRST202' ||
    message.includes('could not find the function') ||
    (message.includes('function public.') && message.includes('does not exist'))
  )
}

/**
 * The caller's current single pet, or null if they've never adopted
 * one. Kept as a fallback for databases that haven't run the
 * multi-pet migration yet.
 */
export async function getMyPet() {
  const { data, error } = await supabase.rpc('get_my_pet')
  if (error) throw error
  const pet = data?.[0] ?? null
  return pet ? { ...pet, id: pet.id ?? pet.owner_id } : null
}

/**
 * All pets belonging to the caller (living and memorial pets). The
 * page filters to living companions; dead rows are kept until the
 * next adoption clears them out.
 */
export async function getMyPets() {
  const { data, error } = await supabase.rpc('get_my_pets')

  if (!error) return data ?? []

  if (!isMissingRpc(error)) throw error

  // Pre-migration fallback: one pet per account.
  const pet = await getMyPet()
  return pet ? [pet] : []
}

/**
 * Adopt a new companion. Returns the new pet row when the server
 * supports multiple pets, otherwise null.
 */
export async function adoptPet(name, species) {
  const { data, error } = await supabase.rpc('adopt_pet_v2', {
    p_name: name.trim(),
    p_species: species,
  })

  if (!error) return data?.[0] ?? null
  if (!isMissingRpc(error)) throw error

  const fallback = await supabase.rpc('adopt_pet', {
    p_name: name.trim(),
    p_species: species,
  })
  if (fallback.error) throw fallback.error
  return null
}

/**
 * Feed a specific pet — costs 5 coins, restores hunger and earns XP.
 */
export async function feedPet(petId) {
  if (petId) {
    const { data, error } = await supabase.rpc('feed_pet_v2', { p_pet_id: petId })
    if (!error) return data?.[0] ?? null
    if (!isMissingRpc(error)) throw error
  }

  const { data, error } = await supabase.rpc('feed_pet')
  if (error) throw error
  return data?.[0] ?? null
}

/**
 * Play with a specific pet — costs 5 coins, restores happiness,
 * spends a little hunger and earns XP.
 */
export async function playWithPet(petId) {
  if (petId) {
    const { data, error } = await supabase.rpc('play_with_pet_v2', { p_pet_id: petId })
    if (!error) return data?.[0] ?? null
    if (!isMissingRpc(error)) throw error
  }

  const { data, error } = await supabase.rpc('play_with_pet')
  if (error) throw error
  return data?.[0] ?? null
}

/**
 * Heal a specific sick pet — costs 15 coins, cures sickness, restores
 * health and earns XP.
 */
export async function healPet(petId) {
  if (petId) {
    const { data, error } = await supabase.rpc('heal_pet_v2', { p_pet_id: petId })
    if (!error) return data?.[0] ?? null
    if (!isMissingRpc(error)) throw error
  }

  const { data, error } = await supabase.rpc('heal_pet')
  if (error) throw error
  return data?.[0] ?? null
}

/**
 * Permanently release one companion.
 */
export async function abandonPet(petId) {
  if (petId) {
    const { error } = await supabase.rpc('abandon_pet_v2', { p_pet_id: petId })
    if (!error) return
    if (!isMissingRpc(error)) throw error
  }

  const { error } = await supabase.rpc('abandon_pet')
  if (error) throw error
}

/**
 * Buy the next habitat slot. The caller starts with one slot and can
 * expand to three. Cost is 100 × current slots (100, then 200).
 */
export async function buyPetSlot() {
  const { data, error } = await supabase.rpc('buy_pet_slot')
  if (error) {
    if (isMissingRpc(error)) {
      throw new Error('Habitat expansion is not available yet. Please try again after the next update.')
    }
    throw error
  }
  return data?.[0] ?? null
}

export const SPECIES_YIELD_INFO = {
  dog: { icon: '🪙', label: '+2 coins per day' },
  cat: { icon: '🌟', label: '+2 fame per day' },
  dragon: { icon: '🔥', label: 'A fire item or +10 coins per day' },
  bunny: { icon: '🪙', label: '+1-3 coins per day' },
  chick: { icon: '🎁', label: 'A random item per day' },
  wolf: { icon: '🐺', label: '+2 coins per day · hunts rivals for fame' },
}

/**
 * Collect one pet's once-per-day yield. Reward depends on species —
 * see SPECIES_YIELD_INFO. Fails if already claimed today, the pet
 * has passed away, or the pet is too neglected (hunger or happiness
 * at 0) to produce anything.
 */
export async function claimPetYield(petId) {
  if (petId) {
    const { data, error } = await supabase.rpc('claim_pet_yield_v2', { p_pet_id: petId })
    if (!error) return data?.[0] ?? null
    if (!isMissingRpc(error)) throw error
  }

  const { data, error } = await supabase.rpc('claim_pet_yield')
  if (error) throw error
  return data?.[0] ?? null
}

/**
 * Send a wolf after another user's fame. Once per wolf per day; the
 * victim gets a fame-loss notification. Returns
 * { stolen, my_fame, target_fame, target_username }.
 */
export async function stealFameWithWolf(petId, targetUsername) {
  const { data, error } = await supabase.rpc('steal_fame_with_wolf', {
    p_pet_id: petId,
    p_target_username: String(targetUsername ?? '').trim().replace(/^@+/, ''),
  })
  if (error) {
    if (isMissingRpc(error)) {
      throw new Error('Wolf hunts are not available yet. Please try again after the next update.')
    }
    throw error
  }
  return data?.[0] ?? null
}

/**
 * Bring a passed-away companion back after a completed rewarded ad.
 * Returns the revived pet row.
 */
export async function revivePet(petId) {
  const { data, error } = await supabase.rpc('revive_pet_with_ad', { p_pet_id: petId })
  if (error) {
    if (isMissingRpc(error)) {
      throw new Error('Revival is not available yet. Please try again after the next update.')
    }
    throw error
  }
  return data?.[0] ?? null
}
