import { useEffect, useState } from 'react'
import { getSpeciesInfo } from '../lib/pet'
import './PetSheetSprite.css'

const REFERENCE_PX = 100 // `scale` in the config is relative to a 100px box

/**
 * Resolve which sheet to play for a species + state.
 * Returns { sheet, frozen } or null when the species has no sheet.
 * - dead: uses its own sheet if defined, otherwise the sick/normal
 *   sheet frozen on the first frame (the memorial CSS greys it out).
 */
export function resolveSpriteSheet(species, state = 'normal') {
  const sheets = getSpeciesInfo(species)?.spriteSheet
  if (!sheets) return null
  if (sheets[state]) return { sheet: sheets[state], frozen: false }
  if (state === 'dead') {
    const fallback = sheets.sick ?? sheets.normal
    return fallback ? { sheet: fallback, frozen: true } : null
  }
  return sheets.normal ? { sheet: sheets.normal, frozen: false } : null
}

/**
 * Plays a horizontal sprite sheet. Fills its parent's width/height
 * (set via className) and scales the frame responsively.
 */
export default function PetSheetSprite({ sheet, frozen = false, alt = '', className = '', onError }) {
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
    const img = new Image()
    img.onerror = () => {
      setFailed(true)
      onError?.()
    }
    img.src = sheet.src
    return () => {
      img.onerror = null
    }
  }, [sheet.src, onError])

  if (failed) return null

  const widthPct = ((sheet.frameWidth * (sheet.scale ?? 1)) / REFERENCE_PX) * 100

  return (
    <span className={`pet-sheet ${className}`} role="img" aria-label={alt}>
      <span
        className={`pet-sheet-frame${frozen ? ' is-frozen' : ''}`}
        style={{
          width: `${widthPct}%`,
          aspectRatio: `${sheet.frameWidth} / ${sheet.frameHeight}`,
          backgroundImage: `url(${sheet.src})`,
          backgroundSize: `${sheet.frames * 100}% 100%`,
          '--sheet-frames': sheet.frames,
          '--sheet-duration': `${sheet.duration ?? 1}s`,
        }}
      />
    </span>
  )
}
