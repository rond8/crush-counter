import { useEffect, useMemo, useState } from 'react'
import { getPetImageCandidates } from '../lib/pet'
import './PetSprite.css'

/* ------------------------------------------------------------------ *
 * Companion sprites                                                   *
 *                                                                     *
 * Built-in art is a 3-frame flipbook per species and state, cut from  *
 * the approved sprite sheet into three square cells (see              *
 * PET_SPRITES.md). Custom artwork uploaded to Supabase Storage takes  *
 * priority and fades in over the flipbook once it loads.              *
 * ------------------------------------------------------------------ */

const STRIPS = import.meta.glob('../assets/pets/*-{idle,sick,dead}.png', {
  eager: true,
  query: '?url',
  import: 'default',
})

const SPECIES_LABEL = {
  dog: 'Puppy',
  cat: 'Kitty',
  bunny: 'Bunny',
  dragon: 'Dragon',
  chick: 'Chick',
  wolf: 'Wolf',
}

// Custom artwork lives in Supabase Storage (see PET_SPRITES.md). Once a URL
// 404s for this session we remember it, so a page with five pets does not
// retry the same missing file on every mount.
const missingCustomSprites = new Set()

function stripUrl(species, state) {
  const file = state === 'dead' ? 'dead' : state === 'sick' ? 'sick' : 'idle'
  return STRIPS[`../assets/pets/${species}-${file}.png`] ?? STRIPS['../assets/pets/dog-idle.png']
}

export default function PetSprite({
  species = 'dog',
  state = 'normal',
  mood = 'content',
  className = 'w-24 h-24',
  alt = '',
}) {
  const dead = state === 'dead'
  const sick = state === 'sick'
  const happy = !dead && !sick && (mood === 'thriving' || mood === 'happy')
  const low = !dead && !sick && !happy && mood === 'low'
  const label = alt || `${SPECIES_LABEL[species] ?? 'Pet'}${dead ? ' at rest' : sick ? ' feeling poorly' : ''}`

  /* ------------------------- custom artwork ------------------------- */
  const customCandidates = useMemo(() => getPetImageCandidates(species, state), [species, state])
  const customKey = `${species}:${state}`
  const [customIndex, setCustomIndex] = useState(0)
  const [customStatus, setCustomStatus] = useState(() =>
    missingCustomSprites.has(customKey) || customCandidates.length === 0 ? 'missing' : 'loading'
  )

  useEffect(() => {
    setCustomIndex(0)
    setCustomStatus(
      missingCustomSprites.has(customKey) || customCandidates.length === 0 ? 'missing' : 'loading'
    )
  }, [customKey, customCandidates.length])

  const handleCustomError = () => {
    if (customIndex < customCandidates.length - 1) {
      setCustomIndex((index) => index + 1)
      return
    }
    missingCustomSprites.add(customKey)
    setCustomStatus('missing')
  }

  const customSrc = customCandidates[customIndex]
  const sheet = stripUrl(species, state)

  const sheetClass = [
    'pet-flip',
    dead ? 'pet-flip--dead' : sick ? 'pet-flip--sick' : 'pet-flip--idle',
    happy ? 'is-happy' : '',
    low ? 'is-low' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <span role="img" aria-label={label} className={`pet-sprite-wrap ${className}`.trim()}>
      <span
        aria-hidden="true"
        className={sheetClass}
        style={{ backgroundImage: `url("${sheet}")` }}
      />

      {customStatus !== 'missing' && customSrc && (
        <img
          key={customSrc}
          src={customSrc}
          alt=""
          draggable={false}
          className={`pet-sprite__custom${customStatus === 'ready' ? ' is-ready' : ''}`}
          onLoad={() => setCustomStatus('ready')}
          onError={handleCustomError}
        />
      )}
    </span>
  )
}
