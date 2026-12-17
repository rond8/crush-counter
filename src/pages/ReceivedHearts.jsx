import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import HeartArtwork from '../components/HeartArtwork'
import { Reveal } from '../components/motion'
import {
  getReceivedAttractiveHearts,
  getReceivedBlueHearts,
  getReceivedGoldenHearts,
  getReceivedMissyouHearts,
  getReceivedQuestionHearts,
} from '../lib/feelings'
import { timeAgo } from '../lib/time'
import './MyFeelings.css'

export default function ReceivedHearts() {
  const [open, setOpen] = useState('blue')
  const [loading, setLoading] = useState(true)
  const [data, setData] = useState({
    attractive: [],
    golden: [],
    blue: [],
    missyou: [],
    question: [],
  })

  useEffect(() => {
    // Tolerant per-RPC: the page still renders if a migration hasn't been
    // applied yet — that section simply shows empty.
    Promise.all([
      getReceivedAttractiveHearts().catch(() => []),
      getReceivedGoldenHearts().catch(() => []),
      getReceivedBlueHearts().catch(() => []),
      getReceivedMissyouHearts().catch(() => []),
      getReceivedQuestionHearts().catch(() => []),
    ])
      .then(([attractive, golden, blue, missyou, question]) => {
        setData({ attractive, golden, blue, missyou, question })
      })
      .finally(() => setLoading(false))
  }, [])

  const toggle = (id) => setOpen((v) => (v === id ? null : id))

  const sections = [
    {
      id: 'attractive',
      kind: 'attractive',
      title: 'Attractive',
      sub: 'They find you attractive — no romance',
      count: `${data.attractive.length}`,
      empty: 'No attractive hearts yet.',
    },
    {
      id: 'golden',
      kind: 'golden',
      title: 'Golden',
      sub: "You're someone's best friend",
      count: `${data.golden.length}`,
      empty: 'No golden hearts yet.',
    },
    {
      id: 'blue',
      kind: 'blue',
      title: 'Blue',
      sub: 'Anonymous words about you — tap to read them all',
      count: `${data.blue.length}`,
      empty: 'No blue-heart words yet.',
    },
    {
      id: 'missyou',
      kind: 'missyou',
      title: 'Miss-you',
      sub: 'Someone is thinking of you',
      count: `${data.missyou.length}`,
      empty: 'Nobody misses you right now. Yet.',
    },
    {
      id: 'question',
      kind: 'question',
      title: 'Question',
      sub: 'Anonymous questions for you — tap to read them all',
      count: `${data.question.length}`,
      empty: 'No questions yet.',
    },
  ]

  const total = sections.reduce((n, s) => n + (s.id === 'attractive' ? data.attractive.length : s.id === 'golden' ? data.golden.length : s.id === 'blue' ? data.blue.length : s.id === 'missyou' ? data.missyou.length : data.question.length), 0)

  const renderItems = (id) => {
    if (loading) {
      return (
        <ul aria-hidden="true" className="mf-inbox-list">
          {[0, 1].map((i) => (
            <li key={i} className="mf-missyou-loading"><span /></li>
          ))}
        </ul>
      )
    }
    if (id === 'blue') {
      if (!data.blue.length) return <p className="mf-full-message">No blue-heart words yet.</p>
      return (
        <ul className="mf-inbox-list">
          {data.blue.map((heart) => (
            <li key={heart.id} className="mf-inbox-item">
              <HeartArtwork kind="blue" size={26} gid={`inbox-blue-${heart.id}`} />
              <span className="mf-inbox-word">“{heart.word}”</span>
            </li>
          ))}
        </ul>
      )
    }
    if (id === 'question') {
      if (!data.question.length) return <p className="mf-full-message">No questions yet.</p>
      return (
        <ul className="mf-inbox-list">
          {data.question.map((heart) => (
            <li key={heart.id} className="mf-inbox-item">
              <HeartArtwork kind="question" size={26} gid={`inbox-q-${heart.id}`} />
              <span className="mf-inbox-main">
                <span className="mf-inbox-word">{heart.question}</span>
                <span className="mf-inbox-time">{timeAgo(heart.created_at)}</span>
              </span>
            </li>
          ))}
        </ul>
      )
    }
    if (id === 'missyou') {
      if (!data.missyou.length) return <p className="mf-full-message">Nobody misses you right now. Yet.</p>
      return (
        <ul className="mf-inbox-list">
          {data.missyou.map((heart) => (
            <li key={heart.id} className="mf-inbox-item">
              <HeartArtwork kind="missyou" size={26} gid={`inbox-my-${heart.id}`} />
              <span className="mf-inbox-main">
                <span className="mf-inbox-word">Someone misses you</span>
                <span className="mf-inbox-time">{timeAgo(heart.created_at)}</span>
              </span>
            </li>
          ))}
        </ul>
      )
    }
    if (id === 'golden') {
      if (!data.golden.length) return <p className="mf-full-message">No golden hearts yet.</p>
      return (
        <ul className="mf-inbox-list">
          {data.golden.map((heart, i) => (
            <li key={`${heart.created_at}-${i}`} className="mf-inbox-item">
              <HeartArtwork kind="golden" size={26} gid={`inbox-g-${i}`} />
              <span className="mf-inbox-main">
                <span className="mf-inbox-word">Someone's best friend is you</span>
                <span className="mf-inbox-time">{timeAgo(heart.updated_at || heart.created_at)}</span>
              </span>
            </li>
          ))}
        </ul>
      )
    }
    if (!data.attractive.length) return <p className="mf-full-message">No attractive hearts yet.</p>
    return (
      <ul className="mf-inbox-list">
        {data.attractive.map((heart, i) => (
          <li key={`${heart.created_at}-${i}`} className="mf-inbox-item">
            <HeartArtwork kind="attractive" size={26} gid={`inbox-a-${i}`} />
            <span className="mf-inbox-main">
              <span className="mf-inbox-word">Someone finds you attractive</span>
              <span className="mf-inbox-time">{timeAgo(heart.created_at)}</span>
            </span>
          </li>
        ))}
      </ul>
    )
  }

  return (
    <div className="max-w-2xl mx-auto px-6 py-10 space-y-6">
      <Reveal>
        <section className="text-center space-y-2">
          <h1 className="font-display text-3xl md:text-4xl">💌 Received hearts</h1>
          <p className="text-muted text-sm">
            {loading ? 'Gathering everything…' : total === 0 ? 'Nothing yet — your hearts are on their way.' : `${total} anonymous ${total === 1 ? 'heart' : 'hearts'} for you.`}
          </p>
        </section>
      </Reveal>

      <div className="space-y-3">
        {sections.map((s, i) => (
          <Reveal key={s.id} delay={Math.min(i, 4) * 60}>
            <section className="mf-heart-section card card-interactive !p-4" aria-label={`${s.title} hearts received`}>
              <button
                type="button"
                className={`mf-picker-head${open === s.id ? ' is-open' : ''}`}
                onClick={() => toggle(s.id)}
                aria-expanded={open === s.id}
              >
                <HeartArtwork kind={s.kind} size={30} gid={`inbox-head-${s.id}`} />
                <span className="mf-picker-text"><strong>{s.title}</strong><small>{s.sub}</small></span>
                <span className="mf-picker-count">{loading ? '…' : s.count}</span>
                <svg className="mf-picker-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true"><path d="M19 9l-7 7-7-7" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </button>
              <div className={`mf-picker-body${open === s.id ? ' is-open' : ''}`}>
                <div className="mf-picker-inner">
                  {renderItems(s.id)}
                </div>
              </div>
            </section>
          </Reveal>
        ))}
      </div>

      <p className="text-center">
        <Link to="/feelings" className="text-sm text-heart-purple hover:underline">← Back to My feelings</Link>
      </p>
    </div>
  )
}
