import { FLAG_VISUALS, clampFlagScore, getFlagTier, getFlagTierFromColor } from '../lib/flags'

const SIZES = {
  xs: 7,
  sm: 9,
  md: 11,
  lg: 14,
}

/**
 * Tiny reputation dot used next to Fame numbers and inbox names.
 */
export default function FlagBadge({
  score = 50,
  color,
  size = 'sm',
  showLabel = false,
  className = '',
}) {
  const safeScore = clampFlagScore(score)
  const tier = color ? getFlagTierFromColor(color, safeScore) : getFlagTier(safeScore)
  const px = SIZES[size] || SIZES.sm
  const fullGreen = tier.key === 'full_green'

  return (
    <span
      className={`inline-flex items-center gap-1.5 align-middle ${className}`}
      title={`${Math.round(safeScore)}% Green Flag — ${tier.name}`}
      aria-label={`Flag score ${Math.round(safeScore)} percent, ${tier.name}`}
    >
      <span
        className="inline-block rounded-full shrink-0"
        style={{
          width: px,
          height: px,
          backgroundColor: tier.color,
          boxShadow: fullGreen
            ? `0 0 0 2px rgba(18,196,106,0.18), 0 0 10px ${tier.color}`
            : `0 0 0 2px ${tier.color}22`,
        }}
      />
      {showLabel && (
        <span className="text-[10px] font-bold whitespace-nowrap" style={{ color: tier.text || tier.color }}>
          {Math.round(safeScore)}%
        </span>
      )}
    </span>
  )
}

export function flagTierTextColor(score = 50) {
  return getFlagTier(score).text || FLAG_VISUALS.neutral.text
}
