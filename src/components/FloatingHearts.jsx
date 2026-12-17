import { useEffect, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../supabaseClient'

const HEART_IMAGES = [
  'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="%23B57BFF"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>',
  'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="%235FD68A"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>',
  'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="%23FF5C7A"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>',
  'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="%23FFCB57"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>',
]

function makeParticles(count) {
  return Array.from({ length: count }, (_, i) => {
    const left = (i * 37) % 100
    const delay = (i * 2.3) % 15
    const duration = 15 + ((i * 7) % 12)
    const size = 16 + ((i * 3) % 12)
    const image = HEART_IMAGES[i % HEART_IMAGES.length]
    return { id: i, left, delay, duration, size, image }
  })
}

const particles = makeParticles(8)

function getDailyCountKey() {
  const today = new Date().toISOString().slice(0, 10)
  return `crushcounter-special-hearts-${today}`
}

function getMobileDailyCount() {
  try {
    return parseInt(localStorage.getItem(getDailyCountKey()) || '0', 10)
  } catch {
    return 0
  }
}

function incrementMobileDailyCount() {
  try {
    const count = getMobileDailyCount() + 1
    localStorage.setItem(getDailyCountKey(), count.toString())
    return count
  } catch {
    return 1
  }
}

export default function FloatingHearts() {
  const { profile, refreshProfile } = useAuth()
  const [specialHearts, setSpecialHearts] = useState([])
  const [popupModal, setPopupModal] = useState(null)

  useEffect(() => {
    const isDesktop =
      typeof window !== 'undefined' &&
      (window.innerWidth >= 1024 || !('ontouchstart' in window))

    const spawnSpecialHeart = () => {
      // Limit to 3-4 times a day on mobile
      if (!isDesktop) {
        const dailyCount = getMobileDailyCount()
        if (dailyCount >= 4) return
      }

      setSpecialHearts((prev) => {
        if (prev.length >= 1) return prev
        const isFlaming = Math.random() < 0.45 // 45% flaming, 55% gray
        const newHeart = {
          id: `special-${Date.now()}-${Math.random()}`,
          type: isFlaming ? 'flaming' : 'gray',
          left: Math.floor(Math.random() * 70) + 15, // 15% to 85%
          duration: Math.floor(Math.random() * 4) + 12, // 12s to 16s float duration
        }
        return [...prev, newHeart]
      })
    }

    // Interval: Desktop/laptop = every 2 minutes (120,000 ms), Mobile = spaced out
    const intervalMs = isDesktop ? 120000 : 90000
    const timer = setInterval(spawnSpecialHeart, intervalMs)
    const initialTimer = setTimeout(spawnSpecialHeart, 5000)

    return () => {
      clearInterval(timer)
      clearTimeout(initialTimer)
    }
  }, [])

  const handleHeartClick = async (heart) => {
    setSpecialHearts((prev) => prev.filter((h) => h.id !== heart.id))

    const isDesktop =
      typeof window !== 'undefined' &&
      (window.innerWidth >= 1024 || !('ontouchstart' in window))

    if (!isDesktop) {
      incrementMobileDailyCount()
    }

    if (heart.type === 'gray') {
      setPopupModal({
        type: 'gray',
        title: '🩶 Heart Drained',
        message: 'Sorry, the heart is already drained by other users!',
      })
    } else if (heart.type === 'flaming') {
      const fameReward = Math.floor(Math.random() * 3) + 2 // 2 to 4 fame points
      if (profile?.id) {
        try {
          const currentFame = profile.fame || 0
          await supabase
            .from('profiles')
            .update({ fame: currentFame + fameReward })
            .eq('id', profile.id)
          if (refreshProfile) refreshProfile().catch(() => {})
        } catch (err) {
          console.warn('Fame update notice:', err)
        }
      }

      setPopupModal({
        type: 'flaming',
        title: '🔥 Flaming Heart Caught!',
        message: `You got +${fameReward} Fame Points!`,
      })
    }
  }

  return (
    <>
      {/* Background ambient floating particles */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" style={{ zIndex: -1 }} aria-hidden="true">
        {particles.map((p) => (
          <img
            key={p.id}
            src={p.image}
            alt=""
            className="absolute bottom-0 animate-floatUp object-contain opacity-0"
            style={{
              left: `${p.left}%`,
              width: `${p.size}px`,
              height: `${p.size}px`,
              animationDelay: `${p.delay}s`,
              animationDuration: `${p.duration}s`,
            }}
          />
        ))}
      </div>

      {/* Interactive Floating Special Hearts (Gray & Flaming) */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-[9990]">
        {specialHearts.map((heart) => (
          <button
            key={heart.id}
            type="button"
            onClick={() => handleHeartClick(heart)}
            className="pointer-events-auto absolute bottom-0 animate-floatUp cursor-pointer hover:scale-125 transition-transform filter active:scale-95 focus:outline-none"
            style={{
              left: `${heart.left}%`,
              animationDuration: `${heart.duration}s`,
            }}
            title={heart.type === 'flaming' ? 'Click to catch Flaming Heart!' : 'Click to catch Gray Heart!'}
          >
            {heart.type === 'flaming' ? (
              <div className="relative flex items-center justify-center text-4xl sm:text-5xl animate-bounce filter drop-shadow-[0_0_18px_rgba(245,158,11,0.95)]">
                <span className="absolute -top-3 text-2xl animate-pulse">🔥</span>
                <span>❤️</span>
              </div>
            ) : (
              <div className="relative flex items-center justify-center text-4xl sm:text-5xl filter drop-shadow-[0_0_12px_rgba(150,150,150,0.8)] opacity-90 hover:opacity-100">
                <span>🩶</span>
              </div>
            )}
          </button>
        ))}
      </div>

      {/* Result Pop-up Modal */}
      {popupModal && (
        <div className="modal-backdrop fixed inset-0 z-[99999] flex items-center justify-center bg-black/70 backdrop-blur-md p-4 pointer-events-auto">
          <div className="modal-panel card max-w-sm w-full p-6 text-center space-y-4 shadow-2xl border border-white/10 bg-midnight/95 rounded-2xl">
            <div className="flex justify-center text-5xl">
              {popupModal.type === 'flaming' ? '🔥' : '🩶'}
            </div>
            <div className="space-y-1">
              <h3 className="text-lg font-display font-black text-ink">
                {popupModal.title}
              </h3>
              <p className="text-sm text-muted leading-relaxed">
                {popupModal.message}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPopupModal(null)}
              className="btn-primary w-full !py-2.5 text-xs font-black uppercase tracking-wider rounded-xl shadow-lg"
            >
              {popupModal.type === 'flaming' ? 'Awesome! 🔥' : 'Got it'}
            </button>
          </div>
        </div>
      )}
    </>
  )
}
