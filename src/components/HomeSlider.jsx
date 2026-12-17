import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../supabaseClient'
import { watchRewardedAd } from '../lib/ads'
import { useAuth } from '../context/AuthContext'

export default function HomeSlider() {
  const { refreshProfile } = useAuth()
  const [slides, setSlides] = useState([])
  const [currentIndex, setCurrentIndex] = useState(0)
  const [loading, setLoading] = useState(true)

  const [watchingAd, setWatchingAd] = useState(false)
  const [adRewardChoice, setAdRewardChoice] = useState(null) // 'coins' or 'spin'

  useEffect(() => {
    async function fetchSlides() {
      const { data, error } = await supabase
        .from('home_slides')
        .select('*')
        .eq('is_active', true)
        .order('priority', { ascending: true })

      if (!error && data) {
        setSlides(data)
      }
      setLoading(false)
    }
    fetchSlides()
  }, [])

  useEffect(() => {
    if (slides.length <= 1 || adRewardChoice) return

    const timer = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % slides.length)
    }, 4000)

    return () => clearInterval(timer)
  }, [slides, adRewardChoice])

  const handleAction = async (action) => {
    if (action === 'rewarded_ad') {
      setAdRewardChoice('coins')
      return
    }
  }

  const handleWatchAd = async (type) => {
    if (watchingAd) return
    setWatchingAd(true)
    try {
      await watchRewardedAd(type)
      await refreshProfile()
      setAdRewardChoice(null)
      alert(type === 'coins' ? '🎬 +5 coins added!' : '🎬 +1 free spin added!')
    } catch (err) {
      alert(err.message)
    } finally {
      setWatchingAd(false)
    }
  }

  if (loading) {
    return (
      <div className="home-slider home-slider--loading" aria-hidden="true">
        <span className="home-slider-skeleton" />
      </div>
    )
  }

  if (slides.length === 0) return null

  const goToSlide = (index) => {
    setAdRewardChoice(null)
    setCurrentIndex(index)
  }

  return (
    <section className="home-spotlight">
      <div className="home-slider">
        <div className="home-slider-viewport">
          <div
            className="home-slider-track"
            style={{ transform: `translateX(-${currentIndex * 100}%)` }}
          >
            {slides.map((slide) => (
              <article className="home-slide" key={slide.id}>
                {slide.image_url && (
                  <img
                    src={slide.image_url}
                    alt={slide.title || ''}
                    className="home-slide-image"
                  />
                )}

                <div className="home-slide-scrim" />

                <div className="home-slide-content">
                  <span className="home-slide-rule" aria-hidden="true" />

                  <h2>{slide.title}</h2>

                  {slide.description && <p>{slide.description}</p>}

                  {adRewardChoice && slide.button_link === 'action:rewarded_ad' ? (
                    <div className="home-slide-ad">
                      <button
                        type="button"
                        onClick={() => handleWatchAd('coins')}
                        disabled={watchingAd}
                        className="home-slide-btn"
                      >
                        {watchingAd ? '...' : '🪙 +5 Coins'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleWatchAd('spin')}
                        disabled={watchingAd}
                        className="home-slide-btn"
                      >
                        {watchingAd ? '...' : '🎡 Free Spin'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setAdRewardChoice(null)}
                        disabled={watchingAd}
                        className="home-slide-btn home-slide-btn--ghost"
                        aria-label="Cancel reward choice"
                      >
                        ×
                      </button>
                    </div>
                  ) : (
                    slide.button_text &&
                    slide.button_link && (
                      <div className="home-slide-actions">
                        {slide.button_link.startsWith('http') ? (
                          <a
                            href={slide.button_link}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="home-slide-btn"
                          >
                            {slide.button_text}
                          </a>
                        ) : slide.button_link.startsWith('action:') ? (
                          <button
                            type="button"
                            onClick={() => handleAction(slide.button_link.replace('action:', ''))}
                            className="home-slide-btn"
                          >
                            {slide.button_text}
                          </button>
                        ) : (
                          <Link to={slide.button_link} className="home-slide-btn">
                            {slide.button_text}
                          </Link>
                        )}
                      </div>
                    )
                  )}
                </div>
              </article>
            ))}
          </div>
        </div>

        <div className="home-slider-bar">
          {slides.length > 1 ? (
            <div className="home-slider-dots" role="group" aria-label="Slides">
              {slides.map((slide, index) => (
                <button
                  key={slide.id}
                  type="button"
                  onClick={() => goToSlide(index)}
                  className={`home-slider-dot${index === currentIndex ? ' is-active' : ''}`}
                  aria-label={`Show slide ${index + 1}`}
                  aria-current={index === currentIndex ? 'true' : undefined}
                />
              ))}
            </div>
          ) : (
            <span aria-hidden="true" />
          )}

          <span className="home-slider-count" aria-hidden="true">
            <b>{String(currentIndex + 1).padStart(2, '0')}</b> / {String(slides.length).padStart(2, '0')}
          </span>
        </div>

        {slides.length > 1 && (
          <div className="home-slider-progress" aria-hidden="true">
            <span
              key={currentIndex}
              style={{ animationPlayState: adRewardChoice ? 'paused' : 'running' }}
            />
          </div>
        )}
      </div>
    </section>
  )
}
