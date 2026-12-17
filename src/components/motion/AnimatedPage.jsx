import { useLocation } from 'react-router-dom'

/**
 * Page-transition wrapper. Remounts on every pathname change so the
 * `animate-pageIn` keyframe replays. Pure CSS — no animation library,
 * cheap on low-end Android devices.
 */
export default function AnimatedPage({ children }) {
  const location = useLocation()
  return (
    <div key={location.pathname} className="animate-pageIn">
      {children}
    </div>
  )
}
