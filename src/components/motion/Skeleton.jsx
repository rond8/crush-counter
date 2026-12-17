/**
 * Shimmer placeholder for loading states. Replaces `animate-pulse`
 * blocks with a directional shimmer that feels faster.
 */
export default function Skeleton({ className = '' }) {
  return <div aria-hidden="true" className={`skeleton rounded-xl ${className}`} />
}
