import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import HomeSlider from '../components/HomeSlider'
import { getCurrentEvent } from '../lib/event'
import { useTranslation } from '../lib/useTranslation'
import './Home.css'

const HEARTS = [
  {
    labelKey: 'home.mutualMatch',
    detailKey: 'home.mutualMatchDesc',
    color: '#b57bff',
    glow: 'rgba(181, 123, 255, 0.55)',
  },
  {
    labelKey: 'home.competition',
    detailKey: 'home.competitionDesc',
    color: '#6ee7b7',
    glow: 'rgba(110, 231, 183, 0.42)',
  },
  {
    labelKey: 'home.secretAdmirer',
    detailKey: 'home.secretAdmirerDesc',
    color: '#ff6b8a',
    glow: 'rgba(255, 107, 138, 0.5)',
  },
  {
    labelKey: 'home.inviteNeeded',
    detailKey: 'home.inviteNeededDesc',
    color: '#f3d27a',
    glow: 'rgba(243, 210, 122, 0.42)',
  },
]

function ArrowIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 12h15" />
      <path d="m13 6 6 6-6 6" />
    </svg>
  )
}

function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4.5" y="10" width="15" height="10.5" rx="2.5" />
      <path d="M8 10V7.5a4 4 0 0 1 8 0V10" />
      <path d="M12 14.5v2" />
    </svg>
  )
}

function TrophyIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 4h8v4.5a4 4 0 0 1-8 0V4Z" />
      <path d="M8 6H5v1.2A3.3 3.3 0 0 0 8.3 10.5M16 6h3v1.2a3.3 3.3 0 0 1-3.3 3.3" />
      <path d="M12 12.5V17M9 20h6M10 17h4" />
    </svg>
  )
}

function MegaphoneIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 11v2a1 1 0 0 0 1 1h3l8 4V6L7 10H4a1 1 0 0 0-1 1Z" />
      <path d="M7 14v4a2 2 0 0 0 2 2h1v-5" />
      <path d="M18 9.5v5" />
    </svg>
  )
}

export default function Home() {
  const { t } = useTranslation()
  const [event, setEvent] = useState(null)

  useEffect(() => {
    getCurrentEvent()
      .then(setEvent)
      .catch(() => {
        // Non-critical — the landing page works fine with no banner.
      })
  }, [])

  return (
    <div className="home-page">
      <div className="home-sky" aria-hidden="true">
        <span className="home-sky-orb home-sky-orb--1" />
        <span className="home-sky-orb home-sky-orb--2" />
        <span className="home-sky-orb home-sky-orb--3" />
      </div>

      <div className="home-inner">
        <section className="home-hero">
          <div className="home-hero-copy">
            <p className="home-eyebrow">
              <span className="home-eyebrow-dot" aria-hidden="true" />
              {t('home.eyebrow')}
            </p>

            <h1 className="home-title">
              crush<span>counter</span>
            </h1>

            <p className="home-tagline">{t('home.tagline')}</p>

            <div className="home-actions">
              <Link to="/register" className="home-btn home-btn--primary">
                {t('home.getStarted')}
                <ArrowIcon />
              </Link>
              <Link to="/login" className="home-btn home-btn--ghost">
                {t('home.signIn')}
              </Link>
            </div>

            <p className="home-assurance">
              <LockIcon />
              {t('home.assurance')}
            </p>
          </div>

          <div className="home-hero-art" aria-hidden="true">
            <span className="home-art-halo" />
            <span className="home-art-orbit home-art-orbit--outer" />
            <span className="home-art-orbit home-art-orbit--inner" />
            <span className="home-art-heart">♥</span>
            <span className="home-art-mini home-art-mini--1">♥</span>
            <span className="home-art-mini home-art-mini--2">♥</span>
            <span className="home-art-mini home-art-mini--3">♥</span>
            <span className="home-art-mini home-art-mini--4">♥</span>
            <span className="home-art-spark home-art-spark--1" />
            <span className="home-art-spark home-art-spark--2" />
            <span className="home-art-spark home-art-spark--3" />
          </div>
        </section>

        {event && (
          <Link to="/event" className="home-event">
            <span className="home-event-media">
              {event.image_url ? <img src={event.image_url} alt="" /> : <span aria-hidden="true">🎉</span>}
            </span>
            <span className="home-event-copy">
              <span className="home-event-kicker">
                <i aria-hidden="true" />
                {t('home.happeningNow')}
              </span>
              <strong>{event.title}</strong>
              {event.body && <span className="home-event-body">{event.body}</span>}
            </span>
            <span className="home-event-arrow" aria-hidden="true">
              <ArrowIcon />
            </span>
          </Link>
        )}

        <HomeSlider />

        <section aria-labelledby="home-hearts-title">
          <header className="home-section-head">
            <p className="home-kicker">01</p>
            <h2 id="home-hearts-title">{t('home.howItWorks')}</h2>
            <p className="home-section-copy">{t('home.heartsIntro')}</p>
          </header>

          <div className="home-heart-grid">
            {HEARTS.map((heart, index) => (
              <article
                key={heart.labelKey}
                className="home-heart-card"
                style={{ '--heart': heart.color, '--heart-glow': heart.glow }}
              >
                <span className="home-heart-index" aria-hidden="true">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <span className="home-heart-mark" aria-hidden="true">♥</span>
                <h3>{t(heart.labelKey)}</h3>
                <p>{t(heart.detailKey)}</p>
              </article>
            ))}
          </div>
        </section>

        <section aria-labelledby="home-explore-title">
          <header className="home-section-head">
            <p className="home-kicker">02</p>
            <h2 id="home-explore-title">{t('home.explore')}</h2>
          </header>

          <div className="home-explore-grid">
            <Link to="/featured" className="home-explore-card">
              <span className="home-explore-icon" aria-hidden="true">
                <TrophyIcon />
              </span>
              <span className="home-explore-copy">
                <h3>{t('home.featured')}</h3>
                <p>{t('home.featuredDesc')}</p>
              </span>
              <span className="home-explore-arrow" aria-hidden="true">
                <ArrowIcon />
              </span>
            </Link>

            <Link to="/announcements" className="home-explore-card">
              <span className="home-explore-icon" aria-hidden="true">
                <MegaphoneIcon />
              </span>
              <span className="home-explore-copy">
                <h3>{t('home.announcements')}</h3>
                <p>{t('home.announcementsDesc')}</p>
              </span>
              <span className="home-explore-arrow" aria-hidden="true">
                <ArrowIcon />
              </span>
            </Link>
          </div>
        </section>

        <section className="home-cta" aria-labelledby="home-cta-title">
          <span className="home-cta-watermark" aria-hidden="true">♥</span>
          <div className="home-cta-copy">
            <h2 id="home-cta-title">{t('home.ctaTitle')}</h2>
            <p>{t('home.ctaBody')}</p>
            <div className="home-actions">
              <Link to="/register" className="home-btn home-btn--primary">
                {t('home.getStarted')}
                <ArrowIcon />
              </Link>
              <Link to="/login" className="home-btn home-btn--ghost">
                {t('home.signIn')}
              </Link>
            </div>
          </div>
        </section>

        <p className="home-age">{t('home.mustBe18')}</p>
      </div>
    </div>
  )
}
