import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { getGamePlayCount } from '../lib/gameLeaderboards'
import './Gamers.css'

const TABLES = [
  {
    key: 'chess',
    to: '/games/chess',
    index: '01',
    tone: 'chess',
    genre: 'Strategy',
    title: 'Chess Club',
    blurb: 'Ranked 1v1, AI sparring, and private duels at the grand table.',
    tags: ['PvP', 'AI battles'],
  },
  {
    key: 'heart_match',
    to: '/games/heart-match',
    index: '02',
    tone: 'hearts',
    genre: 'Memory',
    title: 'Heart Match',
    blurb: 'Flip fast, hold the pairs, and beat the clock before it beats you.',
    tags: ['Solo', 'Timed'],
  },
  {
    key: 'think_same',
    to: '/games/think-same',
    index: '03',
    tone: 'words',
    genre: 'Social',
    title: 'Think Same',
    blurb: 'Two minds, one word. Guess in sync to keep the streak alive.',
    tags: ['Duo', 'Live'],
  },
]

const FAN_CARDS = ['💜', '💌', '🌟', '🔥', '🎁']

function ArrowIcon({ className = '' }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 12h13m-5.5-5.5L18 12l-5.5 5.5" />
    </svg>
  )
}

function DuoIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  )
}

function WheelIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 3v18M3 12h18m-9 0 6.4-6.4M12 12l-6.4 6.4m6.4-6.4 6.4 6.4M12 12 5.6 5.6" />
      <circle cx="12" cy="12" r="2.4" fill="currentColor" stroke="none" />
    </svg>
  )
}

function MissionIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 21V4.5" />
      <path d="M4 5h13l-2.4 3.5L17 12H4" />
      <circle cx="18.5" cy="18.5" r="2.5" />
    </svg>
  )
}

function StashIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 7 12 3 4 7v10l8 4 8-4V7Z" />
      <path d="m4 7 8 4 8-4M12 11v10" />
    </svg>
  )
}

function TableArt({ tone }) {
  if (tone === 'chess') {
    return (
      <div className="gamers-art gamers-art--chess" aria-hidden="true">
        <div className="gamers-board">
          <span className="gamers-board-knight">♞</span>
          <i className="gamers-board-tick gamers-board-tick--a" />
          <i className="gamers-board-tick gamers-board-tick--b" />
        </div>
        <span className="gamers-art-plaque">The grand table</span>
      </div>
    )
  }

  if (tone === 'hearts') {
    return (
      <div className="gamers-art gamers-art--hearts" aria-hidden="true">
        <div className="gamers-fan">
          {FAN_CARDS.map((symbol, index) => (
            <span key={symbol} className="gamers-fan-card" style={{ '--n': index }}>
              {symbol}
            </span>
          ))}
        </div>
        <span className="gamers-art-plaque">Beat the clock</span>
      </div>
    )
  }

  return (
    <div className="gamers-art gamers-art--words" aria-hidden="true">
      <span className="gamers-bubble gamers-bubble--one">beach day</span>
      <span className="gamers-bubble gamers-bubble--two">
        beach day
        <i>✓</i>
      </span>
      <span className="gamers-art-plaque">Great minds</span>
    </div>
  )
}

export default function Gamers() {
  const { profile } = useAuth()

  const coins = Number(profile?.coins ?? 0)
  const fame = Number(profile?.fame ?? 0)
  const freeSpins = Number(profile?.ad_free_spins ?? 0)
  const name = profile?.display_name || profile?.username || 'New player'
  const handle = `@${profile?.username || 'player'}`
  const initial = name.trim().charAt(0).toUpperCase() || 'P'
  const totalRuns = TABLES.reduce((sum, table) => sum + getGamePlayCount(table.key), 0)

  return (
    <div className="gamers-page">
      <div className="gamers-atmosphere" aria-hidden="true">
        <span className="gamers-glow gamers-glow--1" />
        <span className="gamers-glow gamers-glow--2" />
        <span className="gamers-glow gamers-glow--3" />
        <span className="gamers-scanlines" />
      </div>

      <div className="gamers-inner">
        <section className="gamers-hero">
          <div className="gamers-hero-copy">
            <p className="gamers-eyebrow">
              <span className="gamers-eyebrow-dot" aria-hidden="true" />
              Gamers · The playroom
            </p>

            <h1 className="gamers-title">
              Gamers <em>Lobby</em>
            </h1>

            <p className="gamers-lede">
              Three tables, a lobby full of players, and a wheel that pays out. Everything to play
              tonight lives right here.
            </p>

            <div className="gamers-hero-actions">
              <a href="#tables" className="gamers-btn gamers-btn--gold">
                Choose a table
                <ArrowIcon />
              </a>
              <Link to="/teammates" className="gamers-btn gamers-btn--ghost">
                Find a duo
              </Link>
            </div>

            <div className="gamers-hero-foot">
              <span className="gamers-hero-rule" aria-hidden="true" />
              <p>
                {totalRuns === 0
                  ? 'No runs logged yet — the tables are warm.'
                  : `${totalRuns} run${totalRuns === 1 ? '' : 's'} logged on this device.`}
              </p>
            </div>
          </div>

          <aside className="gamers-card" aria-label="Your player card">
            <div className="gamers-card-head">
              <span className="gamers-card-label">Player card</span>
              <span className="gamers-live">
                <i aria-hidden="true" />
                Online
              </span>
            </div>

            <div className="gamers-card-id">
              <span className="gamers-avatar">
                {profile?.avatar_url ? (
                  <img src={profile.avatar_url} alt="" loading="lazy" />
                ) : (
                  <span>{initial}</span>
                )}
                <i className="gamers-avatar-dot" aria-hidden="true" />
              </span>
              <div className="gamers-card-names">
                <b>{name}</b>
                <span>{handle}</span>
              </div>
            </div>

            <dl className="gamers-card-stats">
              <div>
                <dt>Coins</dt>
                <dd>{coins.toLocaleString()}</dd>
              </div>
              <div>
                <dt>Fame</dt>
                <dd>{fame.toLocaleString()}</dd>
              </div>
              <div>
                <dt>Free spins</dt>
                <dd>{freeSpins}</dd>
              </div>
            </dl>

            <Link to="/spin" className="gamers-card-cta">
              Open the wheel
              <ArrowIcon />
            </Link>
          </aside>
        </section>

        <section id="tables" className="gamers-tables" aria-labelledby="gamers-tables-title">
          <header className="gamers-section-head">
            <div>
              <p className="gamers-kicker">Tonight's tables</p>
              <h2 id="gamers-tables-title">Pick a table</h2>
            </div>
            <Link to="/games" className="gamers-section-link">
              All games
              <ArrowIcon />
            </Link>
          </header>

          <div className="gamers-grid">
            {TABLES.map((table) => {
              const runs = getGamePlayCount(table.key)
              return (
                <Link key={table.key} to={table.to} className={`gamers-table gamers-table--${table.tone}`}>
                  <TableArt tone={table.tone} />

                  <div className="gamers-table-body">
                    <p className="gamers-table-meta">
                      <span className="gamers-table-index">{table.index}</span>
                      <span className="gamers-table-genre">{table.genre}</span>
                    </p>

                    <h3 className="gamers-table-title">{table.title}</h3>
                    <p className="gamers-table-copy">{table.blurb}</p>

                    <div className="gamers-table-tags">
                      {table.tags.map((tag) => (
                        <span key={tag}>{tag}</span>
                      ))}
                    </div>

                    <div className="gamers-table-foot">
                      <span className="gamers-table-runs">
                        {runs === 0 ? 'New to you' : `${runs} run${runs === 1 ? '' : 's'}`}
                      </span>
                      <span className="gamers-table-play">
                        Play
                        <ArrowIcon />
                      </span>
                    </div>
                  </div>
                </Link>
              )
            })}
          </div>
        </section>

        <Link to="/teammates" className="gamers-lobby">
          <span className="gamers-lobby-icon" aria-hidden="true">
            <DuoIcon />
          </span>

          <span className="gamers-lobby-copy">
            <span className="gamers-live gamers-live--solid">
              <i aria-hidden="true" />
              Lobby open
            </span>
            <span className="gamers-lobby-title">Find a Duo</span>
            <span className="gamers-lobby-desc">
              MLBB, COD Mobile, Valorant, Wild Rift. Real players, real queues, no waiting room.
            </span>
          </span>

          <span className="gamers-lobby-tags" aria-hidden="true">
            <span>MLBB</span>
            <span>COD</span>
            <span>Valorant</span>
            <span>Wild Rift</span>
          </span>

          <span className="gamers-btn gamers-btn--mint gamers-btn--sm">
            Launch finder
            <ArrowIcon />
          </span>
        </Link>

        <section className="gamers-rewards" aria-labelledby="gamers-rewards-title">
          <Link to="/spin" className="gamers-wheel">
            <span className="gamers-wheel-disc" aria-hidden="true">
              <span className="gamers-wheel-hub">♥</span>
            </span>

            <span className="gamers-wheel-copy">
              <span className="gamers-kicker">Wheel of hearts</span>
              <span className="gamers-wheel-title" id="gamers-rewards-title">
                Spin for loot
              </span>
              <span className="gamers-wheel-desc">
                Fifteen fates on the rim. Ten coins a turn — free spins from ads go first.
              </span>
              <span className="gamers-wheel-balance">
                {coins.toLocaleString()} <i aria-hidden="true">🪙</i> in your purse
              </span>
            </span>

            <span className="gamers-btn gamers-btn--gold gamers-btn--sm">
              Take a spin
              <ArrowIcon />
            </span>
          </Link>

          <div className="gamers-shortcuts">
            <Link to="/missions" className="gamers-shortcut">
              <span className="gamers-shortcut-icon gamers-shortcut-icon--gold" aria-hidden="true">
                <MissionIcon />
              </span>
              <span className="gamers-shortcut-copy">
                <b>Daily missions</b>
                <span>Claim coins and fame</span>
              </span>
              <ArrowIcon className="gamers-shortcut-arrow" />
            </Link>

            <Link to="/inventory" className="gamers-shortcut">
              <span className="gamers-shortcut-icon gamers-shortcut-icon--purple" aria-hidden="true">
                <StashIcon />
              </span>
              <span className="gamers-shortcut-copy">
                <b>Item stash</b>
                <span>Every spin lands here</span>
              </span>
              <ArrowIcon className="gamers-shortcut-arrow" />
            </Link>

            <p className="gamers-shortcuts-note">
              <WheelIcon />
              Fame follows every match you finish.
            </p>
          </div>
        </section>

        <footer className="gamers-foot">
          <span aria-hidden="true">Crush Counter</span>
          <span aria-hidden="true">Play fair · Earn fame</span>
        </footer>
      </div>
    </div>
  )
}
