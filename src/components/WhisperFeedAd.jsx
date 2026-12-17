import { useEffect, useId, useRef, useState } from 'react'
import { Capacitor, registerPlugin } from '@capacitor/core'
import { getAdsLive, TEST_BANNER_AD_UNIT_ID, WHISPER_FEED_BANNER_AD_UNIT_ID } from '../lib/ads'

const WhisperInlineAd = registerPlugin('WhisperInlineAd')

export default function WhisperFeedAd() {
  const slotRef = useRef(null)
  const placementId = `whisper-feed-${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const [adUnitId, setAdUnitId] = useState(TEST_BANNER_AD_UNIT_ID)

  useEffect(() => {
    if (Capacitor.getPlatform() !== 'android') return undefined

    let active = true
    getAdsLive()
      .then((adsLive) => {
        if (active) setAdUnitId(adsLive ? WHISPER_FEED_BANNER_AD_UNIT_ID : TEST_BANNER_AD_UNIT_ID)
      })
      .catch(() => {})

    const element = slotRef.current
    if (!element) return () => { active = false }

    let frame = 0
    const updatePosition = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const rect = element.getBoundingClientRect()
        WhisperInlineAd.updateBanner({
          placementId,
          adUnitId,
          x: rect.left,
          y: rect.top + Math.max(0, (rect.height - 50) / 2),
          width: rect.width,
          visible: true,
        }).catch(() => {})
      })
    }

    const observer = new IntersectionObserver(updatePosition, { rootMargin: '120px 0px' })
    observer.observe(element)
    window.addEventListener('scroll', updatePosition, true)
    window.addEventListener('resize', updatePosition)
    const resizeObserver = new ResizeObserver(updatePosition)
    resizeObserver.observe(element)

    return () => {
      active = false
      cancelAnimationFrame(frame)
      observer.disconnect()
      resizeObserver.disconnect()
      window.removeEventListener('scroll', updatePosition, true)
      window.removeEventListener('resize', updatePosition)
      WhisperInlineAd.removeBanner({ placementId }).catch(() => {})
    }
  }, [placementId, adUnitId])

  if (Capacitor.getPlatform() !== 'android') return null

  return (
    <div
      ref={slotRef}
      aria-label="Advertisement"
      className="relative min-h-[70px] flex items-center justify-center border-y border-midnight-border/60 bg-midnight-surface/50"
    >
      <span className="absolute left-2 top-1 text-[9px] uppercase tracking-widest text-muted/70">Ad</span>
    </div>
  )
}
