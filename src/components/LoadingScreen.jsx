import { useEffect, useState } from 'react'

const STAGES = [
  { label: 'Waking up your space', progress: 24 },
  { label: 'Syncing your profile', progress: 58 },
  { label: 'Setting the mood', progress: 82 },
]

export default function LoadingScreen() {
  const [stage, setStage] = useState(0)
  const [offline, setOffline] = useState(() => typeof navigator !== 'undefined' && !navigator.onLine)

  useEffect(() => {
    const timer = window.setInterval(() => {
      setStage((current) => Math.min(current + 1, STAGES.length - 1))
    }, 1400)
    const handleOnline = () => setOffline(false)
    const handleOffline = () => setOffline(true)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)

    return () => {
      window.clearInterval(timer)
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  const current = STAGES[stage]

  return (
    <main
      className="relative flex min-h-screen items-center justify-center overflow-hidden bg-midnight px-6 py-12 text-ink animate-fadeIn"
      role="status"
      aria-live="polite"
      aria-label="Loading Crush Counter"
    >
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute left-1/2 top-1/2 h-[32rem] w-[32rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-heart-purple/10 blur-3xl" />
        <div className="absolute -left-24 -top-24 h-72 w-72 rounded-full bg-heart-red/10 blur-3xl" />
        <div className="absolute -bottom-32 -right-20 h-80 w-80 rounded-full bg-heart-yellow/5 blur-3xl" />
        <div className="absolute inset-0 opacity-[0.035] [background-image:linear-gradient(rgba(255,255,255,.7)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.7)_1px,transparent_1px)] [background-size:44px_44px]" />
      </div>

      <section className="relative w-full max-w-sm text-center">
        <div className="mx-auto mb-8 flex h-28 w-28 items-center justify-center rounded-[2rem] border border-heart-purple/25 bg-heart-purple/10 shadow-glow animate-floatSoft">
          <div className="flex h-20 w-20 items-center justify-center rounded-[1.5rem] border border-white/10 bg-midnight-surface/80 p-4 shadow-2xl">
            <img src="/icons/logo-mark.svg" alt="" className="h-full w-full object-contain animate-heartBeat" />
          </div>
        </div>

        <p className="font-display text-3xl font-black tracking-tight text-ink">
          crush<span className="text-heart-purple">counter</span>
        </p>
        <p className="mt-2 text-xs font-medium text-muted">A little heart-powered corner of the internet.</p>

        <div className="mx-auto mt-10 max-w-xs text-left">
          <div className="mb-2 flex items-center justify-between gap-4 text-[10px] font-black uppercase tracking-[0.18em]">
            <span className="text-muted">{offline ? 'Offline mode' : current.label}</span>
            <span className="text-heart-purple">{current.progress}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-midnight-surface ring-1 ring-midnight-border">
            <div
              className="h-full rounded-full bg-gradient-to-r from-heart-purple to-heart-red transition-[width] duration-700 ease-out"
              style={{ width: `${current.progress}%` }}
            />
          </div>
          <div className="mt-4 flex items-center gap-2 text-[10px] font-semibold text-muted">
            <span className={`h-2 w-2 rounded-full ${offline ? 'bg-heart-yellow' : 'bg-heart-green animate-pulse'}`} />
            <span>{offline ? 'Waiting for a connection. Your cached space is safe.' : 'Connecting securely…'}</span>
          </div>
        </div>

        <div className="mt-10 flex justify-center gap-2" aria-hidden="true">
          {STAGES.map((item, index) => (
            <span
              key={item.label}
              className={`h-1.5 rounded-full transition-all duration-500 ${index <= stage ? 'w-8 bg-heart-purple' : 'w-1.5 bg-midnight-border'}`}
            />
          ))}
        </div>
      </section>
    </main>
  )
}
