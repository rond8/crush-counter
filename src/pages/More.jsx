import { Link } from 'react-router-dom'
import { useTranslation } from '../lib/useTranslation'

function MoreIcon({ type }) {
  const common = { className: 'h-5 w-5', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }
  if (type === 'anime') return <svg {...common}><path d="M12 3.2c1.2 2 1.2 3.7 0 5.1-1.2-1.4-1.2-3.1 0-5.1ZM20.8 8.5c-1.1 2.1-2.5 3-4.3 2.7.3-1.8 2.2-2.7 4.3-2.7ZM18.2 18c-2.3-.2-3.7-1.2-4.1-3 .9-.4 1.8-.4 2.6.1.8.6 1.3 1.5 1.5 2.9ZM5.8 18c.2-1.4.7-2.3 1.5-2.9.8-.5 1.7-.5 2.6-.1-.4 1.8-1.8 2.8-4.1 3ZM3.2 8.5c2.1 0 4 .9 4.3 2.7-1.8.3-3.2-.6-4.3-2.7Z" /><circle cx="12" cy="12" r="2.2" /><circle cx="12" cy="12" r="8.7" /></svg>
  if (type === 'movies') return <svg {...common}><path d="M4 4h16v16H4zM4 9h16M8 4v5m4-5v5m4-5v5M8 9v11m4-11v11m4-11v11" /></svg>
  if (type === 'music') return <svg {...common}><path d="M9 18V5l11-2v13M9 9l11-2" /><ellipse cx="6" cy="18" rx="3" ry="2" /><ellipse cx="17" cy="16" rx="3" ry="2" /></svg>
  if (type === 'study') return <svg {...common}><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21V5.5Z" /><path d="M4 17a2.5 2.5 0 0 1 2.5-2.5H20M8 7h8m-8 3h8" /></svg>
  if (type === 'products') return <svg {...common}><path d="m12 3 9 4.5v9L12 21l-9-4.5v-9L12 3Z" /><path d="m3.5 7.7 8.5 4.2 8.5-4.2M12 12v9" /></svg>
  if (type === 'business') return <svg {...common}><path d="M4 10v9a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-9M3 10l2-6h14l2 6" /><path d="M3 10a3 3 0 0 0 5 2 3 3 0 0 0 4 0 3 3 0 0 0 4 0 3 3 0 0 0 5-2M9 20v-5h6v5" /></svg>
  if (type === 'art') return <svg {...common}><path d="M12 3a9 9 0 1 0 0 18h1.1a1.9 1.9 0 0 0 1.3-3.3 1.8 1.8 0 0 1 1.3-3.1h1.1A4.2 4.2 0 0 0 21 10.4C21 6.3 17 3 12 3Z" /><circle cx="7.5" cy="10" r=".8" fill="currentColor" /><circle cx="11" cy="7" r=".8" fill="currentColor" /><circle cx="15.5" cy="8" r=".8" fill="currentColor" /></svg>
  if (type === 'rewards') return <svg {...common}><path d="M6.2 3.5h11.6L22 9l-10 11.5L2 9l4.2-5.5Z" /><path d="M2.4 9h19.2M8.2 3.8 12 20.2 15.8 3.8M6.2 3.6 9 9m8.8-5.4L15 9" /></svg>
  return <svg {...common}><path d="M3 20h18M5 16l5-5 4 3 6-8M16 6h4v4" /></svg>
}

function ArrowIcon() {
  return <svg className="h-4 w-4 shrink-0 transition group-hover:translate-x-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6" /></svg>
}

export default function More() {
  const { t } = useTranslation()
  const OPTIONS = [
    { to: '/rewards', type: 'rewards', titleKey: 'more.rewards', descKey: 'more.rewardsDesc' },
    { to: '/stats', type: 'trending', titleKey: 'more.trending', descKey: 'more.trendingDescShort' },
    { to: '/anime', type: 'anime', titleKey: 'more.anime', descKey: 'more.animeDesc' },
    { to: '/movies', type: 'movies', titleKey: 'more.movies', descKey: 'more.moviesDesc' },
    { to: '/music', type: 'music', titleKey: 'more.music', descKey: 'more.musicDesc' },
    { to: '/study', type: 'study', titleKey: 'more.study', descKey: 'more.studyDesc' },
    { to: '/businesses', type: 'business', titleKey: 'more.business', descKey: 'more.businessDesc' },
    { to: '/suggested-products', type: 'products', titleKey: 'more.products', descKey: 'more.productsDesc' },
    { to: '/art-corner', type: 'art', titleKey: 'more.art', descKey: 'more.artDesc' },
  ]
  return (
    <div className="mx-auto max-w-5xl px-4 py-4 pb-1 sm:px-6 sm:py-8 sm:pb-4 space-y-4">
      {/* Featured Trending Now Top Banner */}
      <section className="rounded-2xl border border-heart-purple/30 bg-gradient-to-r from-heart-purple/20 via-midnight-surface to-midnight-surface p-4 sm:p-5 shadow-lg space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-heart-purple">
            <span className="text-base">🔥</span>
            <span>{t('more.trendingNow')}</span>
          </div>
          <Link to="/stats" className="text-xs font-bold text-heart-purple hover:underline flex items-center gap-1">
            {t('more.viewWhisperStats')} <ArrowIcon />
          </Link>
        </div>
        <p className="text-xs text-muted">
          {t('more.trendingDesc')}
        </p>
        <div className="flex flex-wrap gap-2 pt-1">
          {['#crush', '#confession', '#secret', '#advice', '#love'].map((tag) => (
            <Link
              key={tag}
              to={`/whispers?tag=${encodeURIComponent(tag.replace('#', ''))}`}
              className="rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-ink hover:bg-heart-purple hover:text-white transition-colors"
            >
              {tag}
            </Link>
          ))}
        </div>
      </section>

      <header className="space-y-1.5 pt-2">
        <p className="text-[10px] font-black uppercase tracking-[0.22em] text-heart-purple">{t('more.exploreNew')}</p>
        <h1 className="font-display text-2xl font-black text-ink sm:text-3xl">{t('more.title')}</h1>
        <p className="text-xs text-muted sm:text-sm">{t('more.subtitle')}</p>
      </header>

      <section aria-label="Explore more features" className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-3">
        {OPTIONS.map((option) => (
          <Link key={option.to} to={option.to} className="group flex min-h-20 items-center gap-2.5 rounded-xl border border-midnight-border bg-midnight-surface px-3 py-2.5 transition hover:border-heart-purple/50 hover:bg-heart-purple/[0.04] sm:min-h-24 sm:gap-3 sm:rounded-2xl sm:px-4 sm:py-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-heart-purple/15 text-heart-purple sm:h-10 sm:w-10"><MoreIcon type={option.type} /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-black leading-tight text-ink sm:text-sm">{t(option.titleKey)}</span>
              <span className="mt-1 block line-clamp-2 text-[10px] leading-snug text-muted sm:text-xs">{t(option.descKey)}</span>
            </span>
            <span className="text-heart-purple"><ArrowIcon /></span>
          </Link>
        ))}
      </section>
    </div>
  )
}
