import { useEffect, useRef, useState, useId } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import HeartArtwork from '../components/HeartArtwork'
import UsernameSearchInput from '../components/UsernameSearchInput'
import HeartPopupOverlay from '../components/HeartPopupOverlay'
import { getMyCrush } from '../lib/crush'
import {
  getAttractiveReceivedCount,
  getCrushCompetitionCount,
  getCrushHeartNotice,
  getMyGoldenHeart,
  getMyFeelings,
  getReceivedBlueHearts,
  getReceivedMissyouHearts,
  getSentMissyouHearts,
  saveAttractiveHearts,
  saveMyGoldenHeart,
  saveMyFeeling,
  sendBlueHeart,
  sendMissyouHeart,
  sendQuestionHeart,
} from '../lib/feelings'
import { timeAgo } from '../lib/time'
import './MyFeelings.css'

const HEARTS = [
  { id: 'pink', label: 'I have a crush', color: '#ff5c93', fill: '#ff5c93' },
  { id: 'relationship', label: 'In a relationship', color: '#ff6b5e', fill: '#ff6b5e' },
  { id: 'black', label: 'No red hearts, please', color: '#9d8cff', fill: '#17121c' },
  { id: 'messy', label: 'Not sure yet', color: '#b4b2a9', fill: '#b4b2a9', messy: true },
]

const HEART_PATH = 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z'

const Sfx = (() => {
  let ctx = null
  let on = true
  const get = () => {
    if (!on) return null
    if (!ctx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext
      if (!AudioContextClass) return null
      ctx = new AudioContextClass()
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {})
    return ctx
  }
  const tone = (context, frequency, offset, duration, type, volume, endFrequency) => {
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    const startAt = context.currentTime + offset
    oscillator.type = type
    oscillator.frequency.setValueAtTime(frequency, startAt)
    if (endFrequency) oscillator.frequency.exponentialRampToValueAtTime(endFrequency, startAt + duration)
    gain.gain.setValueAtTime(0.0001, startAt)
    gain.gain.exponentialRampToValueAtTime(volume, startAt + 0.012)
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration)
    oscillator.connect(gain).connect(context.destination)
    oscillator.start(startAt)
    oscillator.stop(startAt + duration + 0.02)
  }
  const noise = (context, offset, duration, volume, startFrequency, endFrequency) => {
    const length = Math.floor(context.sampleRate * duration)
    const buffer = context.createBuffer(1, length, context.sampleRate)
    const channel = buffer.getChannelData(0)
    for (let i = 0; i < length; i++) channel[i] = Math.random() * 2 - 1
    const source = context.createBufferSource()
    const filter = context.createBiquadFilter()
    const gain = context.createGain()
    const startAt = context.currentTime + offset
    source.buffer = buffer
    filter.type = 'bandpass'
    filter.Q.value = 1.2
    filter.frequency.setValueAtTime(startFrequency, startAt)
    filter.frequency.exponentialRampToValueAtTime(endFrequency, startAt + duration)
    gain.gain.setValueAtTime(0.0001, startAt)
    gain.gain.exponentialRampToValueAtTime(volume, startAt + duration * 0.3)
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration)
    source.connect(filter).connect(gain).connect(context.destination)
    source.start(startAt)
  }
  return {
    setOn(value) { on = value },
    tick() { const context = get(); if (context) tone(context, 1400, 0, 0.04, 'triangle', 0.05) },
    lock() {
      const context = get()
      if (!context) return
      noise(context, 0, 0.5, 0.12, 1400, 300)
      tone(context, 900, 0.78, 0.05, 'square', 0.09)
      noise(context, 0.78, 0.06, 0.15, 3000, 1500)
      tone(context, 150, 1.0, 0.22, 'sine', 0.4, 55)
      tone(context, 660, 1.06, 0.55, 'sine', 0.05)
      tone(context, 990, 1.1, 0.55, 'sine', 0.04)
    },
    launch() {
      const context = get()
      if (!context) return
      tone(context, 420, 0, 0.16, 'sine', 0.1, 300)
      noise(context, 0.2, 0.8, 0.1, 400, 3200)
      ;[1046, 1318, 1568, 1760, 2093, 1568].forEach((frequency, index) => tone(context, frequency, 0.25 + index * 0.1, 0.28, 'sine', 0.05))
      tone(context, 400, 1.0, 0.14, 'sine', 0.16, 820)
      tone(context, 880, 1.05, 0.4, 'sine', 0.06)
    },
    sweet() {
      const c = get()
      if (!c) return
      tone(c, 784, 0, 0.18, 'sine', 0.12, 1175)
      tone(c, 1568, 0.12, 0.35, 'sine', 0.07)
      tone(c, 2093, 0.2, 0.3, 'sine', 0.04)
    },
    golden() {
      const c = get()
      if (!c) return
      ;[523, 659, 784, 1047, 1319].forEach((f, i) => {
        tone(c, f, i * 0.09, 0.7, 'triangle', 0.09)
        tone(c, f * 2, i * 0.09 + 0.02, 0.5, 'sine', 0.03)
      })
      noise(c, 0.3, 0.7, 0.05, 4000, 9000)
      tone(c, 262, 0, 1, 'sine', 0.1)
      tone(c, 392, 0, 1, 'sine', 0.07)
    },
  }
})()

function HeartSvg({ heart, className = '', dashed = false, shine = false, gid }) {
  const reactId = useId().replace(/:/g, '')
  const clipId = `ch${gid || reactId}`
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill={dashed ? 'none' : heart.fill} stroke={heart.id === 'relationship' ? '#ffd65c' : heart.messy || dashed ? '#ffa6c4' : heart.fill} strokeWidth={heart.id === 'relationship' ? 2.2 : dashed || heart.messy ? 1.7 : 0.5} strokeDasharray={dashed || heart.messy ? '3 2' : undefined} strokeLinejoin="round">
      {shine && (
        <defs>
          <clipPath id={clipId}>
            <path d={HEART_PATH} />
          </clipPath>
        </defs>
      )}
      <path d={HEART_PATH} />
      {shine && (
        <g clipPath={`url(#${clipId})`}>
          <g transform="skewX(-20)">
            <rect className="glint" x="-8" y="0" width="4" height="24" fill="#fff" opacity=".65" />
          </g>
        </g>
      )}
    </svg>
  )
}

function Burst({ kind }) {
  const g = kind === 'g'
  const n = g ? 12 : 8
  const col = g ? ['#ffd35c', '#fff1b8', '#ffc93c'] : ['#ff9fc4', '#ffc7da', '#e8608f']
  return (
    <div className="burst">
      {g && <div className="sun" />}
      <div className="ring3" style={{ borderColor: col[0] }} />
      {Array.from({ length: n }).map((_, i) => (
        <span className="pt" key={i} style={{ '--a': (i * 360) / n + 'deg', animationDelay: (i % 2) * 0.06 + 's', background: col[i % 3] }} />
      ))}
    </div>
  )
}

function Sparkles({ color }) {
  return [['26%', '14%', 12], ['68%', '10%', 10], ['74%', '40%', 14], ['20%', '42%', 9]].map(([l, t, z], i) => (
    <svg key={i} className="sp" style={{ left: l, top: t, animationDelay: i * 0.4 + 's' }} width={z} height={z} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 2 L14 10 L22 12 L14 14 L12 22 L10 14 L2 12 L10 10 Z" fill={color} />
    </svg>
  ))
}

export default function MyFeelings() {
  const { profile, refreshProfile } = useAuth()
  const [slide, setSlide] = useState(0)
  const [feeling, setFeeling] = useState(null)
  const [competitionCount, setCompetitionCount] = useState(0)
  const [attractiveReceivedCount, setAttractiveReceivedCount] = useState(0)
  const [heartType, setHeartType] = useState('pink')
  const [crushStatus, setCrushStatus] = useState(null)
  const [targetUsername, setTargetUsername] = useState('')
  const [targetLabel, setTargetLabel] = useState('')
  const [attractiveTargets, setAttractiveTargets] = useState([])
  const [candidate, setCandidate] = useState('')
  const [goldenCandidate, setGoldenCandidate] = useState('')
  const [goldenTarget, setGoldenTarget] = useState('')
  const [blueCandidate, setBlueCandidate] = useState('')
  const [blueWord, setBlueWord] = useState('')
  const [receivedBlueHearts, setReceivedBlueHearts] = useState([])
  const [questionCandidate, setQuestionCandidate] = useState('')
  const [questionText, setQuestionText] = useState('')
  const [missyouCandidate, setMissyouCandidate] = useState('')
  const [receivedMissyouHearts, setReceivedMissyouHearts] = useState(null)
  const [sentMissyouHearts, setSentMissyouHearts] = useState(null)
  const [missyouFx, setMissyouFx] = useState(0)
  // Which "Other hearts" prompt is expanded. null = all collapsed.
  const [openHeart, setOpenHeart] = useState(null)
  const toggleHeart = (id) => setOpenHeart((v) => (v === id ? null : id))
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [wheelAngle, setWheelAngle] = useState(0)
  const [soundOn, setSoundOn] = useState(true)
  const [wheelDragging, setWheelDragging] = useState(false)
  const [pageDragging, setPageDragging] = useState(false)
  const [pageDragX, setPageDragX] = useState(0)
  const [showInfo, setShowInfo] = useState(false)
  const [noticePopup, setNoticePopup] = useState(null)

  // Animation states
  const [lockKey, setLockKey] = useState(0)
  const [flight, setFlight] = useState(null)
  const [lastSent, setLastSent] = useState(null)

  const fresh = (k, i) => lastSent && lastSent.kind === k && lastSent.i === i

  const wheelPointer = useRef(null)
  const pagePointer = useRef(null)
  const ignoreWheelClick = useRef(false)

  useEffect(() => {
    Promise.all([
      getMyFeelings(),
      getCrushCompetitionCount(),
      getAttractiveReceivedCount(),
      getMyCrush(),
      getMyGoldenHeart(),
      getReceivedBlueHearts(),
      getReceivedMissyouHearts(),
      getSentMissyouHearts().catch(() => null),
    ])
      .then(([data, competition, attractiveReceived, currentCrush, goldenHeart, blueHearts, missyouHearts, sentMissyou]) => {
        const activeTarget = data?.target_username || currentCrush?.target_username || ''
        const activeType = data?.heart_type || 'pink'
        setFeeling({ ...data, target_username: activeTarget })
        setCompetitionCount(competition)
        setAttractiveReceivedCount(attractiveReceived)
        setHeartType(activeType)
        setWheelAngle(-Math.max(0, HEARTS.findIndex((heart) => heart.id === activeType)) * 90)
        setCrushStatus(currentCrush?.status || null)
        setTargetUsername(activeTarget)
        setTargetLabel(data?.target_label || '')
        setAttractiveTargets(data?.attractive_targets || [])
        setGoldenTarget(goldenHeart?.username || '')
        setReceivedBlueHearts(blueHearts)
        setReceivedMissyouHearts(missyouHearts ?? [])
        setSentMissyouHearts(sentMissyou ?? [])
      })
      .catch((err) => setError(err.message || 'Could not load your feelings.'))
      .finally(() => setLoading(false))
  }, [])

  const saveFeeling = async () => {
    if (heartType === 'pink' || heartType === 'messy') {
      Sfx.launch()
      const option = HEARTS.find((x) => x.id === heartType)
      setFlight({ key: Date.now(), o: { heart: option, glow: option.color } })

      if (targetUsername.trim()) {
        const notice = await getCrushHeartNotice(targetUsername.trim()).catch(() => null)
        if (notice) {
          setNoticePopup([
            {
              type: notice.type === 'black' ? 'black' : 'relationship',
              title: notice.title,
              body: notice.body,
            },
          ])
        }
      }
    }
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const sendsCrush = heartType === 'pink' || heartType === 'messy'
      const isRelationship = heartType === 'relationship'
      const savedUsername = sendsCrush || isRelationship ? targetUsername.trim().toLowerCase() : ''
      const savedLabel = isRelationship ? targetLabel : (targetUsername.includes(' ') ? targetUsername.trim() : '')
      await saveMyFeeling({ heartType, targetUsername: savedUsername, targetLabel: savedLabel })
      setFeeling((old) => ({ ...old, heart_type: heartType, target_username: savedUsername, target_label: savedLabel.trim() }))
      const currentCrush = await getMyCrush().catch(() => null)
      setCrushStatus(currentCrush?.status || null)
      if (heartType === 'black') {
        setNotice('Your heart is protected. No red hearts can reach you')
      } else {
        setNotice('Your heart is saved.')
      }
    } catch (err) {
      setError(err.message || 'Could not save your heart.')
    } finally {
      setSaving(false)
    }
  }

  const persistAttractiveTargets = async (nextTargets) => {
    setSaving(true)
    setError('')
    setNotice('')
    try {
      await saveAttractiveHearts(nextTargets.map((person) => person.username))
      const updated = await getMyFeelings()
      setAttractiveTargets(updated?.attractive_targets || nextTargets)
      setFeeling(updated)
      setNotice('Your attractive hearts are updated.')
    } catch (err) {
      setError(err.message || 'Could not update attractive hearts.')
    } finally {
      setSaving(false)
    }
  }

  const addAttractiveTarget = () => {
    const username = candidate.trim().replace(/^@/, '').toLowerCase()
    if (!username || attractiveTargets.some((person) => person.username === username) || attractiveTargets.length >= 2 || saving) return
    const nextTargets = [...attractiveTargets, { username }]
    setAttractiveTargets(nextTargets)
    setCandidate('')
    setLastSent({ kind: 'a', i: attractiveTargets.length, key: Date.now() })
    Sfx.sweet()
    persistAttractiveTargets(nextTargets)
  }

  const takeBackAttractive = (username) => {
    if (saving) return
    const nextTargets = attractiveTargets.filter((person) => person.username !== username)
    setAttractiveTargets(nextTargets)
    persistAttractiveTargets(nextTargets)
  }

  const saveGoldenHeart = async (username) => {
    if (saving) return

    setSaving(true)
    setError('')
    setNotice('')
    try {
      await saveMyGoldenHeart(username)
      setGoldenTarget(username)
      setNotice(username ? 'Your golden heart is sent.' : 'Your golden heart was taken back.')
      return true
    } catch (err) {
      setError(err.message || 'Could not save your golden heart.')
      return false
    } finally {
      setSaving(false)
    }
  }

  const sendBlueHeartToUser = async () => {
    const username = blueCandidate.trim().replace(/^@/, '').toLowerCase()
    const word = blueWord.trim()
    if (saving || !username || !word) return

    setSaving(true)
    setError('')
    setNotice('')
    try {
      await sendBlueHeart(username, word)
      setBlueCandidate('')
      setBlueWord('')
      setNotice(`Your blue heart with “${word}” was sent anonymously.`)
      return true
    } catch (err) {
      setError(err.message || 'Could not send your blue heart.')
      return false
    } finally {
      setSaving(false)
    }
  }

  const sendMissyouHeartToUser = async (usernameOverride) => {
    const username = (usernameOverride ?? missyouCandidate).trim().replace(/^@/, '').toLowerCase()
    if (saving || !username) return false

    setSaving(true)
    setError('')
    setNotice('')
    try {
      await sendMissyouHeart(username)
      if (!usernameOverride) setMissyouCandidate('')
      Sfx.sweet()
      setMissyouFx((k) => k + 1)
      getSentMissyouHearts().then(setSentMissyouHearts).catch(() => {})
      if (refreshProfile) refreshProfile().catch(() => {})
      setNotice(`Your miss-you heart was sent to @${username} anonymously (–5 coins). Send again anytime to remind them.`)
      return true
    } catch (err) {
      setError(err.message || 'Could not send your miss-you heart.')
      return false
    } finally {
      setSaving(false)
    }
  }

  const sendQuestionHeartToUser = async () => {
    const username = questionCandidate.trim().replace(/^@/, '').toLowerCase()
    const question = questionText.trim()
    if (saving || !username || !question) return false

    setSaving(true)
    setError('')
    setNotice('')
    try {
      await sendQuestionHeart(username, question)
      setQuestionCandidate('')
      setQuestionText('')
      Sfx.sweet()
      if (refreshProfile) refreshProfile().catch(() => {})
      setNotice(`Your question heart was sent to @${username} anonymously (–5 coins).`)
      return true
    } catch (err) {
      setError(err.message || 'Could not send your question heart.')
      return false
    } finally {
      setSaving(false)
    }
  }

  const selectHeart = (index) => {
    if (ignoreWheelClick.current) {
      ignoreWheelClick.current = false
      return
    }
    Sfx.tick()
    if (HEARTS[index].id === 'black' && heartType !== 'black') {
      setLockKey((k) => k + 1)
      Sfx.lock()
    }
    setWheelAngle(-index * 90)
    if (heartType !== HEARTS[index].id) {
      setTargetUsername('')
      setTargetLabel('')
    }
    setHeartType(HEARTS[index].id)
  }

  const handleWheelPointerDown = (event) => {
    event.stopPropagation()
    wheelPointer.current = { pointerId: event.pointerId, x: event.clientX, angle: wheelAngle, moved: false }
  }

  const handleWheelPointerMove = (event) => {
    const pointer = wheelPointer.current
    if (!pointer || pointer.pointerId !== event.pointerId) return
    const delta = event.clientX - pointer.x
    if (Math.abs(delta) > 5) pointer.moved = true
    if (pointer.moved) {
      if (!event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.setPointerCapture(event.pointerId)
      setWheelDragging(true)
      setWheelAngle(pointer.angle + delta * 0.8)
    }
  }

  const handleWheelPointerUp = (event) => {
    const pointer = wheelPointer.current
    if (!pointer || pointer.pointerId !== event.pointerId) return
    if (pointer.moved) {
      const snappedAngle = Math.round((pointer.angle + (event.clientX - pointer.x) * 0.8) / 90) * 90
      const index = ((-Math.round(snappedAngle / 90) % 4) + 4) % 4
      Sfx.tick()
      if (HEARTS[index].id === 'black' && heartType !== 'black') {
        setLockKey((k) => k + 1)
        Sfx.lock()
      }
      setWheelAngle(snappedAngle)
      if (heartType !== HEARTS[index].id) {
        setTargetUsername('')
        setTargetLabel('')
      }
      setHeartType(HEARTS[index].id)
      ignoreWheelClick.current = true
      window.setTimeout(() => { ignoreWheelClick.current = false }, 0)
    }
    wheelPointer.current = null
    setWheelDragging(false)
  }

  const handlePagePointerDown = (event) => {
    if (event.target.closest('button, input, textarea, a, .mf-wheel')) return
    pagePointer.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, startSlide: slide, dragging: false }
  }

  const handlePagePointerMove = (event) => {
    const pointer = pagePointer.current
    if (!pointer || pointer.pointerId !== event.pointerId) return
    const dx = event.clientX - pointer.x
    const dy = event.clientY - pointer.y
    if (!pointer.dragging) {
      if (Math.abs(dx) < 8 || Math.abs(dx) <= Math.abs(dy)) return
      pointer.dragging = true
      setPageDragging(true)
      event.currentTarget.setPointerCapture(event.pointerId)
    }
    let resistedX = dx
    if ((pointer.startSlide === 0 && dx > 0) || (pointer.startSlide === 2 && dx < 0)) {
      resistedX = Math.sign(dx) * 60 * (1 - Math.exp(-Math.abs(dx) / 60))
    }
    setPageDragX(resistedX)
  }

  const finishPageDrag = (event) => {
    const pointer = pagePointer.current
    if (!pointer || pointer.pointerId !== event.pointerId) return
    const dx = event.clientX - pointer.x
    if (pointer.dragging && Math.abs(dx) > 60) {
      setSlide(Math.max(0, Math.min(2, pointer.startSlide + (dx < 0 ? 1 : -1))))
    }
    pagePointer.current = null
    setPageDragX(0)
    setPageDragging(false)
  }

  const selectedHeartIndex = HEARTS.findIndex((heart) => heart.id === heartType)
  const toggleSound = () => {
    const next = !soundOn
    setSoundOn(next)
    Sfx.setOn(next)
    if (next) Sfx.tick()
  }

  const statusHeart = crushStatus === 'yellow'
    ? { color: '#f0b942', caption: 'Your crush isn’t on Crush Counter yet.' }
    : crushStatus === 'purple'
      ? { color: '#a56af5', caption: 'Your crush likes you back.' }
      : { color: '#ff5c93', caption: targetUsername ? 'Your crush heart is saved.' : 'Your heart status is saved.' }

  return (
    <main className="my-feelings">
      {noticePopup && (
        <HeartPopupOverlay customPopups={noticePopup} onFinishCustom={() => setNoticePopup(null)} />
      )}

      <header className="mf-header">
        <Link to="/dashboard" className="mf-home"><span aria-hidden="true">←</span> Home</Link>
        <h1>My feelings</h1>
        <div style={{ justifySelf: 'end', display: 'flex', alignItems: 'center', gap: '6px' }}>
          <button
            type="button"
            className="mf-sound-toggle"
            onClick={() => setShowInfo(true)}
            aria-label="Heart meanings info"
            title="Heart meanings info"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="10" />
              <path d="M12 16v-4m0-4h.01" strokeWidth="2.5" strokeLinecap="round" />
            </svg>
          </button>
          <button
            type="button"
            className="mf-sound-toggle"
            onClick={toggleSound}
            aria-label={soundOn ? 'Turn sound off' : 'Turn sound on'}
            title={soundOn ? 'Turn sound off' : 'Turn sound on'}
          >
            {soundOn ? (
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 9v6h4l5 4V5L8 9H4Z" />
                <path d="M16 9a5 5 0 0 1 0 6M18.5 6.5a9 9 0 0 1 0 11" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 9v6h4l5 4V5L8 9H4Z" />
                <path d="m17 9 5 6m0-6-5 6" />
              </svg>
            )}
          </button>
        </div>
      </header>

      <div
        className="mf-card-viewport"
        onPointerDown={handlePagePointerDown}
        onPointerMove={handlePagePointerMove}
        onPointerUp={finishPageDrag}
        onPointerCancel={finishPageDrag}
        style={{ touchAction: 'pan-y' }}
      >
        <div className="mf-track" style={{ transform: `translate3d(calc(${-slide * 33.333333}% + ${pageDragX}px), 0, 0)`, transition: pageDragging ? 'none' : 'transform 320ms cubic-bezier(.22,.8,.25,1)' }}>
          <section className="mf-slide" aria-label="How is your heart?">
            {loading ? <div className="mf-loading">Loading your heart…</div> : <>
              <h2>How is your heart?</h2>
              <div
                className={`mf-wheel ${wheelDragging ? 'is-dragging' : ''}`}
                onPointerDown={handleWheelPointerDown}
                onPointerMove={handleWheelPointerMove}
                onPointerUp={handleWheelPointerUp}
                onPointerCancel={handleWheelPointerUp}
                role="group"
                aria-label="Spin or tap a heart to choose your status"
              >
                <div className="mf-wheel-ring" />
                <div className="mf-wheel-center"><strong>{HEARTS[selectedHeartIndex]?.label}</strong><span>Spin or tap a heart</span></div>
                {HEARTS.map((heart, index) => {
                  const angle = index * 90 + wheelAngle
                  const radians = angle * Math.PI / 180
                  const t = (Math.cos(radians) + 1) / 2
                  const scale = 0.6 + t ** 4
                  const opacity = 0.4 + 0.6 * t ** 2
                  const glowA = (24 * t ** 6).toFixed(1)
                  const glowB = (38 * t ** 8).toFixed(1)
                  return (
                    <button
                      key={heart.id}
                      type="button"
                      className={`mf-wheel-heart ${heart.messy ? 'is-messy' : ''}`}
                      onClick={() => selectHeart(index)}
                      aria-label={heart.label}
                      aria-pressed={heartType === heart.id}
                      style={{
                        left: `calc(50% + ${Math.sin(radians) * 100}px)`,
                        top: `calc(50% - ${Math.cos(radians) * 100}px)`,
                        opacity,
                        transform: `translate(-50%, -50%) scale(${scale})${heart.messy ? ' rotate(-10deg)' : ''}`,
                        filter: `drop-shadow(0 0 ${glowA}px ${heart.color}) drop-shadow(0 0 ${glowB}px ${heart.color})`,
                        transition: wheelDragging ? 'none' : 'transform .3s ease, opacity .3s ease, filter .3s ease',
                      }}
                    >
                      {heart.id === 'messy' ? <HeartArtwork kind="messy" size={43} gid={`wheel-${index}`} /> : <HeartSvg heart={heart} className="mf-heart-icon" />}
                    </button>
                  )
                })}

                {/* 1) BLACK HEART LOCK ANIMATION */}
                {heartType === 'black' && lockKey > 0 && (
                  <div key={lockKey} className="lockfx">
                    <div className="aura" />
                    <div className="rip" />
                    <div className="rip r2" />
                    <div className="lkpos">
                      <div className="lk">
                        <svg className="thunk" width="40" height="46" viewBox="0 0 24 28" aria-hidden="true">
                          <path className="shk" d="M7 12V8a5 5 0 0 1 10 0v4" fill="none" stroke="#ddd8ff" strokeWidth="2.6" strokeLinecap="round" />
                          <rect x="4" y="12" width="16" height="13" rx="3" fill="#ddd8ff" />
                          <circle cx="12" cy="17.5" r="1.9" fill="#2c2c2a" />
                          <rect x="11.2" y="18" width="1.6" height="4" rx=".8" fill="#2c2c2a" />
                        </svg>
                      </div>
                    </div>
                  </div>
                )}

                {/* 2) CRUSH LAUNCH ANIMATION */}
                {flight && (
                  <div key={flight.key} className="fly">
                    <div className="ring2" style={{ borderColor: flight.o.glow, transform: 'translate(-50%,-50%)' }} />
                    <div className="fh" style={{ filter: `drop-shadow(0 0 16px ${flight.o.glow})` }}>
                      {flight.o.heart.messy ? (
                        <HeartArtwork kind="messy" size={80} gid="fl" />
                      ) : (
                        <HeartSvg heart={flight.o.heart} className="mf-heart-icon" style={{ width: 80, height: 80 }} />
                      )}
                    </div>
                    {[-50, -25, 0, 25, 50, 10].map((dx, i) => (
                      <span className="tr" key={i} style={{ left: `calc(50% + ${dx}px)`, '--dx': dx * 0.6 + 'px', animationDelay: 0.25 + i * 0.1 + 's' }}>
                        <HeartSvg heart={{ id: 'tr', fill: flight.o.glow }} className="mf-heart-icon" style={{ width: 12 + (i % 3) * 3, height: 12 + (i % 3) * 3 }} />
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {heartType === 'pink' || heartType === 'messy' ? (
                <UsernameSearchInput
                  value={targetUsername}
                  onChange={setTargetUsername}
                  excludeUsername={profile?.username}
                  placeholder="Crush username or full name"
                />
              ) : null}
              {heartType === 'relationship' ? (
                <UsernameSearchInput
                  value={targetLabel}
                  onChange={setTargetLabel}
                  excludeUsername={profile?.username}
                  placeholder="Partner’s username or name"
                />
              ) : null}

              <button type="button" onClick={saveFeeling} disabled={saving} className="mf-primary-button">
                {saving ? 'Saving…' : heartType === 'black' ? 'Lock my heart' : 'Save my heart'}
              </button>

              {feeling?.heart_type === heartType && (
                <div key={flight ? flight.key : 'status'} className="mf-status-row status popin" role="status">
                  {heartType === 'black' ? (
                    <div className="relative flex items-center justify-center shrink-0">
                      <HeartSvg heart={{ id: 'black', fill: '#17121c' }} className="mf-status-heart" />
                      <svg className="absolute -bottom-1 -right-1 w-3.5 h-3.5" viewBox="0 0 24 28" fill="none">
                        <path d="M7 12V8a5 5 0 0 1 10 0v4" stroke="#9d8cff" strokeWidth="3" strokeLinecap="round" />
                        <rect x="4" y="12" width="16" height="13" rx="3" fill="#9d8cff" />
                      </svg>
                    </div>
                  ) : heartType === 'messy' ? (
                    <HeartArtwork kind="messy" size={19} gid="status-messy" />
                  ) : (
                    <HeartSvg heart={{ id: 'status', fill: statusHeart.color }} className="mf-status-heart" />
                  )}
                  <span>
                    {heartType === 'black'
                      ? 'Your heart is locked. No red hearts can reach you'
                      : statusHeart.caption}
                    {crushStatus === 'purple' && <small>They see you as their crush too.</small>}
                  </span>
                </div>
              )}
            </>}
          </section>

          <section className="mf-slide mf-green-slide" aria-label="Green hearts">
            {loading ? <div className="mf-loading">Loading your hearts…</div> : <>
              <h2>Green hearts</h2>
              <div className="mf-big-green-heart"><HeartSvg heart={{ id: 'green', fill: '#639922' }} /><strong>{Number(competitionCount).toLocaleString()}</strong></div>
              <p>{feeling?.target_username ? `People who also have a crush on @${feeling.target_username}.` : 'Set your crush on the first page to see how many other people like that same person.'}</p>
            </>}
          </section>

          <section className="mf-slide mf-attractive-slide" aria-label="Other hearts">
            {loading ? <div className="mf-loading">Loading your hearts…</div> : <>
              <h2>Other hearts</h2>
              <p className="mf-coins-note">
                You have <strong>{profile?.coins ?? 0} coins</strong> · Miss-you & question hearts cost 5 coins per send ·{' '}
                <Link to="/received" className="text-heart-purple hover:underline">View inbox 💌</Link>
              </p>
              <section className="mf-heart-section" aria-label="Attractive hearts">
                <button type="button" className={`mf-picker-head${openHeart === 'attractive' ? ' is-open' : ''}`} onClick={() => toggleHeart('attractive')} aria-expanded={openHeart === 'attractive'}>
                  <HeartArtwork kind="attractive" size={30} gid="pick-attractive" />
                  <span className="mf-picker-text"><strong>Attractive</strong><small>They look good — no romance</small></span>
                  <span className="mf-picker-count">{attractiveTargets.length}/2</span>
                  <svg className="mf-picker-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true"><path d="M19 9l-7 7-7-7" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </button>
                <div className={`mf-picker-body${openHeart === 'attractive' ? ' is-open' : ''}`}>
                <div className="mf-picker-inner">
                <div className="mf-attractive-received">
                  <HeartArtwork kind="attractive" size={29} gid="attractive-received" />
                  <div><strong>{Number(attractiveReceivedCount).toLocaleString()}</strong><span>People find you attractive, without romantic feelings.</span></div>
                </div>

                {/* 3) ATTRACTIVE SLOTS */}
                <div className="mf-slots">
                  {[0, 1].map((slot) => {
                    const person = attractiveTargets[slot]
                    return (
                      <div key={slot} className={`mf-slot slot ${person ? 'is-used' : ''}`}>
                        {person ? (
                          <>
                            <span className={'beat2' + (fresh('a', slot) ? ' enterA' : '')}>
                              <HeartArtwork kind="attractive" size={32} className="mf-slot-heart" shine gid={`sa${slot}`} />
                            </span>
                            {fresh('a', slot) && <Burst kind="a" key={lastSent.key} />}
                            <Sparkles color="#ffb3cc" />
                            <strong>@{person.username}</strong>
                            <span>Sent</span>
                            <button type="button" className="mf-take-back" disabled={saving} onClick={() => takeBackAttractive(person.username)}>Take back</button>
                          </>
                        ) : (
                          <>
                            <HeartArtwork kind="attractive" size={29} className="mf-slot-heart" dim outline gid={`attractive-empty-${slot}`} />
                            <span>Empty heart</span>
                          </>
                        )}
                      </div>
                    )
                  })}
                </div>

                {attractiveTargets.length < 2 ? (
                  <form className="mf-send-form" onSubmit={(event) => { event.preventDefault(); addAttractiveTarget() }}>
                    <UsernameSearchInput
                      value={candidate}
                      onChange={setCandidate}
                      excludeUsername={profile?.username}
                      placeholder="Username"
                    />
                    <button type="submit" className="mf-primary-button" disabled={saving || !candidate.trim()}>Send attractive heart</button>
                  </form>
                ) : (
                  <p className="mf-full-message">Both hearts are used. Take one back to send it to someone else.</p>
                )}
                </div>
                </div>
              </section>

              {/* 3) GOLDEN SLOT */}
              <section className="mf-heart-section mf-golden-section" aria-label="Golden heart">
                <button type="button" className={`mf-picker-head${openHeart === 'golden' ? ' is-open' : ''}`} onClick={() => toggleHeart('golden')} aria-expanded={openHeart === 'golden'}>
                  <HeartArtwork kind="golden" size={30} gid="pick-golden" />
                  <span className="mf-picker-text"><strong>Golden</strong><small>Reserved for your best friend</small></span>
                  <span className="mf-picker-count">{goldenTarget ? '1/1' : '0/1'}</span>
                  <svg className="mf-picker-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true"><path d="M19 9l-7 7-7-7" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </button>
                <div className={`mf-picker-body${openHeart === 'golden' ? ' is-open' : ''}`}>
                <div className="mf-picker-inner">
                <div className={`mf-golden-slot slot ${goldenTarget ? 'is-used' : ''}`}>
                  {goldenTarget ? (
                    <>
                      <span className={'glowp' + (fresh('g', 0) ? ' enterG' : '')}>
                        <HeartArtwork kind="golden" size={64} gid="sg" shine />
                      </span>
                      {fresh('g', 0) && <Burst kind="g" key={lastSent.key} />}
                      <Sparkles color="#ffd35c" />
                      <strong>@{goldenTarget}</strong>
                      <span>Sent</span>
                      <button
                        type="button"
                        className="mf-take-back"
                        disabled={saving}
                        onClick={() => saveGoldenHeart(null)}
                      >
                        Take back
                      </button>
                    </>
                  ) : (
                    <>
                      <HeartArtwork kind="golden" size={38} gid="golden-slot" dim />
                      <span>Pick your best friend</span>
                    </>
                  )}
                </div>

                {!goldenTarget && (
                  <form
                    className="mf-send-form"
                    onSubmit={async (event) => {
                      event.preventDefault()
                      const name = goldenCandidate.trim().replace(/^@/, '').toLowerCase()
                      if (name && !saving) {
                        const saved = await saveGoldenHeart(name)
                        if (!saved) return
                        setGoldenCandidate('')
                        setLastSent({ kind: 'g', i: 0, key: Date.now() })
                        Sfx.golden()
                      }
                    }}
                  >
                    <UsernameSearchInput
                      value={goldenCandidate}
                      onChange={setGoldenCandidate}
                      excludeUsername={profile?.username}
                      placeholder="Username"
                    />
                    <button type="submit" className="mf-golden-button" disabled={saving || !goldenCandidate.trim()}>Send golden heart</button>
                  </form>
                )}
                </div>
                </div>
              </section>

              <section className="mf-heart-section mf-blue-section" aria-label="Blue hearts">
                <button type="button" className={`mf-picker-head${openHeart === 'blue' ? ' is-open' : ''}`} onClick={() => toggleHeart('blue')} aria-expanded={openHeart === 'blue'}>
                  <HeartArtwork kind="blue" size={30} gid="pick-blue" />
                  <span className="mf-picker-text"><strong>Blue</strong><small>One anonymous word about them</small></span>
                  <span className="mf-picker-count">{receivedBlueHearts.length} received</span>
                  <svg className="mf-picker-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true"><path d="M19 9l-7 7-7-7" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </button>
                <div className={`mf-picker-body${openHeart === 'blue' ? ' is-open' : ''}`}>
                <div className="mf-picker-inner">
                <form className="mf-send-form" onSubmit={(event) => { event.preventDefault(); sendBlueHeartToUser() }}>
                  <UsernameSearchInput
                    value={blueCandidate}
                    onChange={setBlueCandidate}
                    excludeUsername={profile?.username}
                    placeholder="Username"
                  />
                  <input
                    className="mf-input"
                    type="text"
                    value={blueWord}
                    onChange={(event) => setBlueWord(event.target.value)}
                    placeholder="One word to describe them"
                    maxLength={32}
                    autoComplete="off"
                  />
                  <button
                    type="submit"
                    className="mf-blue-button"
                    disabled={saving || !blueCandidate.trim() || !blueWord.trim()}
                  >
                    {saving ? 'Sending…' : 'Send blue heart'}
                  </button>
                </form>

                <div className="mf-blue-received">
                  <h4>You received ({receivedBlueHearts.length})</h4>
                  {receivedBlueHearts.length ? (
                    <ul>
                      {receivedBlueHearts.map((heart) => (
                        <li key={heart.id}>
                          <HeartArtwork kind="blue" size={23} gid={`received-${heart.id}`} />
                          <span>{heart.word}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mf-full-message">Anonymous blue-heart words for you will appear here.</p>
                  )}
                </div>
                </div>
                </div>
              </section>

              <section className="mf-heart-section mf-missyou-section" aria-label="Miss-you hearts">
                <button type="button" className={`mf-picker-head${openHeart === 'missyou' ? ' is-open' : ''}`} onClick={() => toggleHeart('missyou')} aria-expanded={openHeart === 'missyou'}>
                  <HeartArtwork kind="missyou" size={30} gid="pick-missyou" />
                  <span className="mf-picker-text"><strong>Miss-you</strong><small>Anonymous “I miss you” · 5 coins</small></span>
                  <span className="mf-picker-count">{sentMissyouHearts === null ? '…' : `${sentMissyouHearts.length} sent`}</span>
                  <svg className="mf-picker-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true"><path d="M19 9l-7 7-7-7" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </button>
                <div className={`mf-picker-body${openHeart === 'missyou' ? ' is-open' : ''}`}>
                <div className="mf-picker-inner" key={missyouFx}>
                {sentMissyouHearts !== null && sentMissyouHearts.length > 0 && (
                  <div className="mf-missyou-sent">
                    <h4>You miss ({sentMissyouHearts.length})</h4>
                    <ul>
                      {sentMissyouHearts.map((person) => (
                        <li key={person.target_username}>
                          {person.avatar_url ? (
                            <img src={person.avatar_url} alt="" className="mf-missyou-avatar" />
                          ) : (
                            <span className="mf-missyou-avatar mf-missyou-avatar-fallback" aria-hidden="true">
                              {(person.display_name || person.target_username)?.charAt(0)?.toUpperCase()}
                            </span>
                          )}
                          <span className="mf-missyou-sent-name">@{person.target_username}</span>
                          <span className="mf-missyou-sent-time">{timeAgo(person.updated_at)}</span>
                          <button
                            type="button"
                            className="mf-missyou-nudge"
                            disabled={saving}
                            onClick={() => sendMissyouHeartToUser(person.target_username)}
                          >
                            Nudge 🌙
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <form className="mf-send-form" onSubmit={(event) => { event.preventDefault(); sendMissyouHeartToUser() }}>
                  <UsernameSearchInput
                    value={missyouCandidate}
                    onChange={setMissyouCandidate}
                    excludeUsername={profile?.username}
                    placeholder="Username"
                  />
                  <button
                    type="submit"
                    className="mf-missyou-button"
                    disabled={saving || !missyouCandidate.trim()}
                  >
                    {saving ? 'Sending…' : 'Send miss-you heart · 5 🪙'}
                  </button>
                </form>

                <div className="mf-missyou-received">
                  <h4>You are missed ({receivedMissyouHearts === null ? '…' : receivedMissyouHearts.length})</h4>
                  {receivedMissyouHearts === null ? (
                    <ul aria-hidden="true">
                      {[0, 1].map((i) => (
                        <li key={i} className="mf-missyou-loading"><span /></li>
                      ))}
                    </ul>
                  ) : receivedMissyouHearts.length ? (
                    <ul>
                      {receivedMissyouHearts.map((heart) => (
                        <li key={heart.id}>
                          <HeartArtwork kind="missyou" size={23} gid={`missyou-${heart.id}`} />
                          <span>Someone · {timeAgo(heart.created_at)}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mf-full-message">Anonymous miss-you hearts for you will appear here.</p>
                  )}
                </div>
                </div>
                </div>
              </section>

              <section className="mf-heart-section mf-question-section" aria-label="Question hearts">
                <button type="button" className={`mf-picker-head${openHeart === 'question' ? ' is-open' : ''}`} onClick={() => toggleHeart('question')} aria-expanded={openHeart === 'question'}>
                  <HeartArtwork kind="question" size={30} gid="pick-question" />
                  <span className="mf-picker-text"><strong>Question</strong><small>Ask them anything, anonymously · 5 coins</small></span>
                  <svg className="mf-picker-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true"><path d="M19 9l-7 7-7-7" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </button>
                <div className={`mf-picker-body${openHeart === 'question' ? ' is-open' : ''}`}>
                <div className="mf-picker-inner">
                <form className="mf-send-form" onSubmit={(event) => { event.preventDefault(); sendQuestionHeartToUser() }}>
                  <UsernameSearchInput
                    value={questionCandidate}
                    onChange={setQuestionCandidate}
                    excludeUsername={profile?.username}
                    placeholder="Username"
                  />
                  <input
                    className="mf-input mf-question-input"
                    type="text"
                    value={questionText}
                    onChange={(event) => setQuestionText(event.target.value)}
                    placeholder="Your anonymous question"
                    maxLength={140}
                    autoComplete="off"
                  />
                  <button
                    type="submit"
                    className="mf-missyou-button"
                    disabled={saving || !questionCandidate.trim() || !questionText.trim()}
                  >
                    {saving ? 'Sending…' : 'Send question heart · 5 🪙'}
                  </button>
                </form>
                </div>
                </div>
              </section>
            </>}
          </section>
        </div>
      </div>

      {error && <p className="mf-feedback is-error" role="alert">{error}</p>}
      {notice && <p className="mf-feedback" role="status">{notice}</p>}
      <nav className="mf-pagination" aria-label="Slide pagination">
        {[0, 1, 2].map((index) => <button key={index} type="button" aria-label={`Go to slide ${index + 1}`} aria-current={slide === index ? 'step' : undefined} onClick={() => { setSlide(index); setPageDragX(0) }} className={slide === index ? 'is-active' : ''} />)}
      </nav>

      {/* HEART MEANINGS INFO POPUP MODAL */}
      {showInfo && (
        <div className="mf-popup-backdrop" onClick={() => setShowInfo(false)} role="dialog" aria-modal="true" aria-labelledby="heart-info-title">
          <div className="mf-heart-popup mf-info-popup" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between w-full border-b border-midnight-border pb-3">
              <h2 id="heart-info-title" className="text-base font-black text-ink flex items-center gap-2">
                <span>💖</span> Heart Meanings
              </h2>
              <button type="button" onClick={() => setShowInfo(false)} className="text-muted hover:text-ink text-xl font-bold p-1" aria-label="Close modal">
                ×
              </button>
            </div>

            <div className="w-full space-y-2.5 max-h-[60vh] overflow-y-auto text-left py-2 pr-1">
              <div className="p-3 rounded-xl bg-white/5 space-y-1">
                <div className="flex items-center gap-2 font-bold text-xs text-pink-400">
                  <span>💖</span> I Have a Crush
                </div>
                <p className="text-[11px] text-muted leading-relaxed">
                  Send a secret crush signal to someone. If they set you as their crush too, it's a mutual match!
                </p>
              </div>

              <div className="p-3 rounded-xl bg-white/5 space-y-1">
                <div className="flex items-center gap-2 font-bold text-xs text-purple-400">
                  <span>💜</span> Purple Heart (Mutual Match)
                </div>
                <p className="text-[11px] text-muted leading-relaxed">
                  Appears when your crush sets you as their crush too — you like each other!
                </p>
              </div>

              <div className="p-3 rounded-xl bg-white/5 space-y-1">
                <div className="flex items-center gap-2 font-bold text-xs text-yellow-400">
                  <span>💛</span> Yellow Heart (Crush Pending)
                </div>
                <p className="text-[11px] text-muted leading-relaxed">
                  Appears when your crush hasn't joined Crush Counter yet — invite them to check if it's mutual!
                </p>
              </div>

              <div className="p-3 rounded-xl bg-white/5 space-y-1">
                <div className="flex items-center gap-2 font-bold text-xs text-red-400">
                  <span>❤️‍🔥</span> In a Relationship
                </div>
                <p className="text-[11px] text-muted leading-relaxed">
                  Show that you are taken or in a committed relationship with your partner.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-white/5 space-y-1">
                <div className="flex items-center gap-2 font-bold text-xs text-purple-300">
                  <span>🖤🔒</span> Locked Heart (No Red Hearts)
                </div>
                <p className="text-[11px] text-muted leading-relaxed">
                  Protects your profile. Locks your heart so no red crush hearts can reach or target you.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-white/5 space-y-1">
                <div className="flex items-center gap-2 font-bold text-xs text-slate-300">
                  <span>🌀</span> Not Sure Yet (Messy Heart)
                </div>
                <p className="text-[11px] text-muted leading-relaxed">
                  For when your feelings are complicated or you are still figuring things out.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-white/5 space-y-1">
                <div className="flex items-center gap-2 font-bold text-xs text-green-400">
                  <span>💚</span> Green Hearts
                </div>
                <p className="text-[11px] text-muted leading-relaxed">
                  Shows how many other people also have a crush on the same person you chose.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-white/5 space-y-1">
                <div className="flex items-center gap-2 font-bold text-xs text-pink-300">
                  <span>💗</span> Attractive Hearts
                </div>
                <p className="text-[11px] text-muted leading-relaxed">
                  Express that you find someone attractive without romantic feelings. Send to up to 2 people.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-white/5 space-y-1">
                <div className="flex items-center gap-2 font-bold text-xs text-yellow-300">
                  <span>💛✨</span> Golden Heart
                </div>
                <p className="text-[11px] text-muted leading-relaxed">
                  A special heart reserved exclusively for your best friend.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-white/5 space-y-1">
                <div className="flex items-center gap-2 font-bold text-xs text-slate-400">
                  <span>🌙</span> Miss-You Heart
                </div>
                <p className="text-[11px] text-muted leading-relaxed">
                  An anonymous “I miss you” for someone you are thinking of. They get a moonlit popup, but never know it is you. Costs 5 coins per send.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-white/5 space-y-1">
                <div className="flex items-center gap-2 font-bold text-xs text-orange-300">
                  <span>❓</span> Question Heart
                </div>
                <p className="text-[11px] text-muted leading-relaxed">
                  Send someone an anonymous question (up to 140 characters). They can read it in their received inbox, but never know it is you. Costs 5 coins per send.
                </p>
              </div>
            </div>

            <button type="button" onClick={() => setShowInfo(false)} className="mf-primary-button !min-h-[38px] !py-2 text-xs">
              Got it!
            </button>
          </div>
        </div>
      )}
    </main>
  )
}
