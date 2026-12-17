import { useEffect, useState } from 'react'
import { ITEM_INFO } from '../lib/items'

export default function ItemAnimationOverlay({ itemType, targetUsername, onComplete }) {
  const [stage, setStage] = useState('start') // 'start' | 'flying' | 'impact'
  const item = ITEM_INFO[itemType] || { name: 'Item', icon: '' }

  useEffect(() => {
    const t1 = setTimeout(() => setStage('flying'), 150)
    const t2 = setTimeout(() => setStage('impact'), 750)
    const t3 = setTimeout(() => {
      if (onComplete) onComplete()
    }, 1400)

    return () => {
      clearTimeout(t1)
      clearTimeout(t2)
      clearTimeout(t3)
    }
  }, [onComplete])

  return (
    <div className="fixed inset-0 z-[99999] pointer-events-none flex items-center justify-center overflow-hidden bg-black/40 backdrop-blur-[2px] animate-fade-in">
      {/* Arrow / Spear Flying Shoot Animation */}
      {(itemType === 'arrow' || itemType === 'spear') && (
        <div className="relative w-full h-full flex items-center justify-center">
          {/* Target username badge */}
          {targetUsername && (
            <div className="absolute top-1/4 rounded-full bg-midnight/90 border border-heart-red/60 px-4 py-2 text-xs font-black text-ink shadow-2xl flex items-center gap-2 animate-bounce">
              <span>🎯 Target:</span>
              <span className="text-heart-red">@{targetUsername}</span>
            </div>
          )}

          {/* Flying Arrow / Spear Image */}
          <div className="relative">
            {/* Speed trail */}
            <div
              className={`absolute top-1/2 left-1/2 -translate-y-1/2 w-48 h-3 bg-gradient-to-r from-heart-red to-transparent rounded-full blur-sm transition-all duration-700 ${
                stage === 'flying' ? 'scale-x-150 opacity-100' : 'scale-x-0 opacity-0'
              }`}
            />

            {/* Item Image shooting across screen */}
            <div
              className={`w-32 h-32 md:w-44 md:h-44 transition-all duration-700 ease-out transform flex items-center justify-center ${
                stage === 'start'
                  ? '-translate-x-96 translate-y-48 scale-75 -rotate-45 opacity-0'
                  : stage === 'flying'
                  ? 'translate-x-0 translate-y-0 scale-125 -rotate-12 opacity-100 filter drop-shadow-[0_0_25px_rgba(239,68,68,0.9)]'
                  : 'translate-x-96 -translate-y-48 scale-150 rotate-12 opacity-0'
              }`}
            >
              {item.icon ? (
                <img src={item.icon} alt={item.name} className="w-full h-full object-contain" />
              ) : (
                <span className="text-8xl">🏹</span>
              )}
            </div>

            {/* Impact Explosion */}
            {stage === 'impact' && (
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="w-36 h-36 rounded-full bg-heart-red/30 border-2 border-heart-red animate-ping" />
                <span className="absolute text-4xl md:text-5xl font-black text-heart-red drop-shadow-glow">
                  💥 HIT!
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Fire / Lighter Animation */}
      {(itemType === 'fire' || itemType === 'lighter') && (
        <div className="relative flex flex-col items-center justify-center space-y-3">
          <div className="w-32 h-32 md:w-40 md:h-40 animate-bounce filter drop-shadow-[0_0_35px_rgba(245,158,11,0.9)]">
            {item.icon ? (
              <img src={item.icon} alt={item.name} className="w-full h-full object-contain" />
            ) : (
              <span className="text-8xl">🔥</span>
            )}
          </div>
          <p className="text-lg font-black text-amber-400 tracking-wider uppercase animate-pulse">
            {item.name} Activated! +5
          </p>
        </div>
      )}

      {/* Shield / Mirror Animation */}
      {(itemType === 'shield' || itemType === 'mirror' || itemType === 'shield_gold') && (
        <div className="relative flex flex-col items-center justify-center space-y-3">
          <div className="w-40 h-40 rounded-full border-4 border-cyan-400 bg-cyan-500/20 backdrop-blur-md flex items-center justify-center p-4 shadow-[0_0_50px_rgba(34,211,238,0.8)] animate-pulse">
            {item.icon ? (
              <img src={item.icon} alt={item.name} className="w-full h-full object-contain" />
            ) : (
              <span className="text-7xl">🛡️</span>
            )}
          </div>
          <p className="text-base font-black text-cyan-300 tracking-wider uppercase">
            {item.name} Activated!
          </p>
        </div>
      )}

      {/* Star / Crown / Clover / Mystery Box / Other Items */}
      {itemType !== 'arrow' &&
        itemType !== 'spear' &&
        itemType !== 'fire' &&
        itemType !== 'lighter' &&
        itemType !== 'shield' &&
        itemType !== 'mirror' &&
        itemType !== 'shield_gold' && (
          <div className="relative flex flex-col items-center justify-center space-y-3">
            <div className="w-32 h-32 md:w-40 md:h-40 animate-pulse filter drop-shadow-[0_0_40px_rgba(250,204,21,0.9)]">
              {item.icon ? (
                <img src={item.icon} alt={item.name} className="w-full h-full object-contain" />
              ) : (
                <span className="text-8xl">🌟</span>
              )}
            </div>
            <p className="text-lg font-black text-yellow-300 tracking-wider uppercase">
              {item.name} Activated!
            </p>
          </div>
        )}
    </div>
  )
}
