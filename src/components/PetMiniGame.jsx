import { useEffect, useRef, useState } from 'react'

const WIN_SCORE = 5
const GAME_SECONDS = 15

/**
 * "Catch the hearts" — a tiny reflex game used by the pet page.
 * The win callback is delayed just long enough to show the success
 * state before the parent closes the modal.
 */
export default function PetMiniGame({ onWin, onClose }) {
  const [score, setScore] = useState(0)
  const [pos, setPos] = useState({ x: 50, y: 46 })
  const [timeLeft, setTimeLeft] = useState(GAME_SECONDS)

  const won = score >= WIN_SCORE
  const lost = !won && timeLeft <= 0
  const finished = won || lost

  const onWinRef = useRef(onWin)
  useEffect(() => {
    onWinRef.current = onWin
  }, [onWin])

  useEffect(() => {
    if (finished) return undefined
    const timer = setInterval(() => {
      setTimeLeft((seconds) => Math.max(0, seconds - 1))
    }, 1000)
    return () => clearInterval(timer)
  }, [finished])

  useEffect(() => {
    if (!won) return undefined
    const timer = setTimeout(() => onWinRef.current?.(), 900)
    return () => clearTimeout(timer)
  }, [won])

  useEffect(() => {
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [])

  const moveTarget = () => {
    setPos({
      x: 12 + Math.random() * 76,
      y: 14 + Math.random() * 68,
    })
  }

  const catchHeart = () => {
    if (finished) return
    setScore((current) => Math.min(WIN_SCORE, current + 1))
    moveTarget()
  }

  const reset = () => {
    setScore(0)
    setTimeLeft(GAME_SECONDS)
    setPos({ x: 50, y: 46 })
  }

  const timePercent = Math.max(0, (timeLeft / GAME_SECONDS) * 100)

  return (
    <div
      className="modal-backdrop fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="Pet playtime mini-game"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="modal-panel relative w-full max-w-md overflow-hidden rounded-3xl border border-heart-purple/30 bg-midnight-surface p-5 text-ink shadow-2xl sm:p-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-20 h-52 w-52 rounded-full bg-heart-purple/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-16 h-52 w-52 rounded-full bg-heart-red/10 blur-3xl"
        />

        <div className="relative flex items-start justify-between gap-3">
          <div>
            <p className="text-[9px] font-black uppercase tracking-[0.28em] text-heart-purple">Playtime</p>
            <h2 className="mt-1 font-display text-2xl font-black leading-tight">Catch the hearts</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="pressable grid h-9 w-9 shrink-0 place-items-center rounded-full border border-midnight-border text-lg leading-none text-muted transition-colors hover:border-heart-purple/40 hover:text-ink"
            aria-label="Close mini-game"
          >
            ×
          </button>
        </div>

        <p className="relative mt-2 text-[11px] leading-relaxed text-muted">
          Tap 5 hearts before the timer runs out. Your pet is watching!
        </p>

        <div className="relative mt-4 h-72 overflow-hidden rounded-2xl border border-white/10 bg-[radial-gradient(circle_at_20%_15%,rgba(181,123,255,0.22),transparent_55%),radial-gradient(circle_at_80%_85%,rgba(255,92,122,0.16),transparent_55%),linear-gradient(180deg,#221238_0%,#150c24_100%)]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-70 [background-image:radial-gradient(1.5px_1.5px_at_12%_22%,#fff,transparent),radial-gradient(1.2px_1.2px_at_34%_12%,rgba(255,255,255,0.7),transparent),radial-gradient(1.6px_1.6px_at_58%_30%,rgba(255,238,200,0.8),transparent),radial-gradient(1.2px_1.2px_at_78%_16%,rgba(255,255,255,0.6),transparent),radial-gradient(1.4px_1.4px_at_88%_42%,rgba(255,255,255,0.5),transparent)]"
          />

          <div className="absolute inset-x-3 top-3 z-10 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 rounded-full border border-white/10 bg-black/30 px-2.5 py-1.5 backdrop-blur">
              {Array.from({ length: WIN_SCORE }).map((_, index) => (
                <span
                  key={index}
                  className={`text-[11px] leading-none transition-transform ${
                    index < score ? 'scale-110 opacity-100' : 'opacity-25 grayscale'
                  }`}
                  aria-hidden="true"
                >
                  ❤️
                </span>
              ))}
              <span className="ml-1 text-[10px] font-black text-white/90">
                {score}/{WIN_SCORE}
              </span>
            </div>
            <span
              className={`rounded-full border px-2.5 py-1.5 text-[10px] font-black backdrop-blur ${
                timeLeft <= 5 && !finished
                  ? 'border-heart-red/50 bg-heart-red/20 text-heart-red'
                  : 'border-white/10 bg-black/30 text-white/90'
              }`}
            >
              {timeLeft}s
            </span>
          </div>

          {!finished ? (
            <button
              type="button"
              onClick={catchHeart}
              className="absolute z-10 grid h-14 w-14 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full text-3xl transition-all duration-200 ease-out hover:scale-110 active:scale-90"
              style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
              aria-label="Catch the heart"
            >
              <span className="absolute inset-0 animate-ping rounded-full bg-heart-red/20 [animation-duration:1.8s]" aria-hidden="true" />
              <span className="relative drop-shadow-[0_6px_14px_rgba(255,92,122,0.6)]" aria-hidden="true">❤️</span>
            </button>
          ) : (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-black/40 px-6 text-center backdrop-blur-[2px]">
              <span className="text-4xl" aria-hidden="true">{won ? '🎉' : '⏰'}</span>
              <p className="font-display text-xl font-black text-white">
                {won ? 'Playtime complete!' : 'Time is up!'}
              </p>
              <p className="text-[11px] leading-relaxed text-white/70">
                {won
                  ? 'Your pet had the best time. Saving the happy boost…'
                  : `You caught ${score} of ${WIN_SCORE} hearts. Give it another try.`}
              </p>
              {lost && (
                <button
                  type="button"
                  onClick={reset}
                  className="btn-primary mt-2 !px-4 !py-2 text-[10px]"
                >
                  Try again
                </button>
              )}
            </div>
          )}
        </div>

        <div className="relative mt-3 flex items-center gap-3">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
            <span
              className={`block h-full rounded-full transition-[width] duration-500 ease-linear ${
                timeLeft <= 5 ? 'bg-heart-red' : 'bg-heart-purple'
              }`}
              style={{ width: `${timePercent}%` }}
            />
          </div>
          <span className="text-[9px] font-black uppercase tracking-[0.16em] text-muted">
            {finished ? (won ? 'Success' : 'Finished') : 'Tap fast'}
          </span>
        </div>
      </div>
    </div>
  )
}
