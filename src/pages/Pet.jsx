import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import PetSprite from '../components/PetSprite'
import PetMiniGame from '../components/PetMiniGame'
import { ITEM_INFO } from '../lib/items'
import { showRewardedAd } from '../lib/ads'
import { timeAgo } from '../lib/time'
import {
  PET_TRADES_UNAVAILABLE,
  cancelPetTrade,
  getMyPetTrades,
  respondPetTrade,
  sendPetTrade,
} from '../lib/petTrades'
import {
  PET_MAX_SLOTS,
  SPECIES_YIELD_INFO,
  abandonPet,
  adoptPet,
  buyPetSlot,
  claimPetYield,
  feedPet,
  getMyPets,
  getPetKey,
  getPetLevel,
  getPetLevelProgress,
  getPetMood,
  getPetState,
  getSpeciesInfo,
  hasClaimedPetYieldToday,
  healPet,
  nextPetSlotCost,
  playWithPet,
  rerollPetSpecies,
  revivePet,
  rollRandomSpecies,
  stealFameWithWolf,
  todayStr,
} from '../lib/pet'
import feedBunny from '../assets/pets/feed-bunny.png'
import feedCat from '../assets/pets/feed-cat.png'
import feedChick from '../assets/pets/feed-chick.png'
import feedDog from '../assets/pets/feed-dog.png'
import feedDragon from '../assets/pets/feed-dragon.png'
import feedWolf from '../assets/pets/feed-wolf.png'
import './Pet.css'

// Each strip is three tight-cropped poses side by side. `ratio` is the cell
// aspect (cellWidth / cellHeight) and `body` is the pet's body height as a
// share of the cell, which lets the cut-in match the habitat sprite's size.
const FEED_STRIPS = {
  cat: { src: feedCat, ratio: 1.6471, body: 0.914 },
  dog: { src: feedDog, ratio: 2.2712, body: 0.949 },
  chick: { src: feedChick, ratio: 2.32, body: 0.95 },
  dragon: { src: feedDragon, ratio: 2.484, body: 0.968 },
  bunny: { src: feedBunny, ratio: 2.4876, body: 0.955 },
  wolf: { src: feedWolf, ratio: 2.3349, body: 0.972 },
}
const DEFAULT_FEED_STRIP = FEED_STRIPS.cat

const FEED_FX_MS = 2600

const FEED_COST = 5
const PLAY_COST = 5
const HEAL_COST = 15
const REROLL_COST = 10
const ADOPT_COST = 10

const MOTES = [
  { left: '9%', size: '5px', duration: '9s', delay: '0s', drift: '26px', color: 'rgba(255, 214, 245, 0.85)' },
  { left: '22%', size: '3px', duration: '11s', delay: '-3s', drift: '-16px', color: 'rgba(255, 226, 154, 0.8)' },
  { left: '38%', size: '4px', duration: '8s', delay: '-5s', drift: '20px', color: 'rgba(205, 169, 255, 0.85)' },
  { left: '54%', size: '3px', duration: '12s', delay: '-2s', drift: '-22px', color: 'rgba(255, 214, 245, 0.65)' },
  { left: '67%', size: '6px', duration: '10s', delay: '-7s', drift: '14px', color: 'rgba(255, 226, 154, 0.7)' },
  { left: '81%', size: '4px', duration: '9.5s', delay: '-4s', drift: '-18px', color: 'rgba(205, 169, 255, 0.7)' },
  { left: '92%', size: '3px', duration: '13s', delay: '-6s', drift: '24px', color: 'rgba(255, 214, 245, 0.55)' },
]

function clampStat(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return 0
  return Math.max(0, Math.min(100, Math.round(n)))
}

function describeYield(result) {
  if (!result) return 'Collected!'
  if (result.reward_kind === 'coins') return `🪙 +${result.amount} coins added to your wallet!`
  if (result.reward_kind === 'fame') return `🌟 +${result.amount} fame added to your profile!`
  if (result.reward_kind === 'item') {
    const name = ITEM_INFO[result.item_type]?.name ?? result.item_type
    return `🎁 A ${name} appeared in your inventory!`
  }
  return 'Collected!'
}

function StatTile({ icon, label, value, color }) {
  const safe = clampStat(value)
  return (
    <div className={`pet-stat${safe < 20 ? ' is-low' : ''}`} style={{ '--stat-color': color }}>
      <div className="pet-stat-top">
        <span className="pet-stat-icon" aria-hidden="true">{icon}</span>
        <span>{label}</span>
        <span className="pet-stat-value">
          {safe}
          <small>%</small>
        </span>
      </div>
      <div
        className="pet-stat-track"
        role="progressbar"
        aria-label={label}
        aria-valuenow={safe}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <span className="pet-stat-fill" style={{ width: `${safe}%` }} />
      </div>
    </div>
  )
}

function Habitat({ pet, feedFx }) {
  const state = getPetState(pet)
  const mood = getPetMood(pet)
  const info = getSpeciesInfo(pet.species)
  const alertMood = mood.key === 'sick' || mood.key === 'low'
  const showHearts = state === 'normal' && mood.key !== 'low'

  return (
    <div className={`pet-habitat${state === 'sick' ? ' is-sick' : ''}`}>
      <div className="pet-habitat-scene" aria-hidden="true" />

      {MOTES.map((mote, index) => (
        <span
          key={index}
          className="pet-mote"
          aria-hidden="true"
          style={{
            left: mote.left,
            '--mote-size': mote.size,
            '--mote-duration': mote.duration,
            '--mote-delay': mote.delay,
            '--mote-drift': mote.drift,
            '--mote-color': mote.color,
          }}
        />
      ))}

      <div className="pet-habitat-vignette" aria-hidden="true" />

      <span className="pet-scene-chip pet-scene-chip--species">
        <span aria-hidden="true">{info.emoji}</span>
        {info.name}
      </span>
      <span className={`pet-scene-chip pet-scene-chip--mood${alertMood ? ' is-alert' : ''}`}>
        <span aria-hidden="true">{mood.emoji}</span>
        {mood.label}
      </span>

      {showHearts && (
        <>
          <span className="pet-heart pet-heart--one" aria-hidden="true">♥</span>
          <span className="pet-heart pet-heart--two" aria-hidden="true">♥</span>
          <span className="pet-heart pet-heart--three" aria-hidden="true">♥</span>
        </>
      )}

      {feedFx ? (
        <div
          className="pet-feed-fx"
          key={feedFx.key}
          aria-hidden="true"
          style={{
            '--feed-ar': (FEED_STRIPS[feedFx.species] ?? DEFAULT_FEED_STRIP).ratio,
            '--feed-body': (FEED_STRIPS[feedFx.species] ?? DEFAULT_FEED_STRIP).body,
          }}
        >
          <div
            className="pet-feed-strip"
            style={{
              backgroundImage: `url(${(FEED_STRIPS[feedFx.species] ?? DEFAULT_FEED_STRIP).src})`,
            }}
          />
        </div>
      ) : (
        <PetSprite
          species={pet.species}
          state={state}
          mood={mood.key}
          alt={`${pet.name}, your ${info.name.toLowerCase()}`}
          className={`pet-habitat-sprite${mood.key === 'thriving' ? ' is-happy' : ''}`}
        />
      )}
    </div>
  )
}

function LevelMeter({ pet }) {
  const progress = getPetLevelProgress(pet)
  return (
    <div className="pet-level" title={`${progress.remaining} XP to level ${progress.level + 1}`}>
      <div className="pet-level-row">
        <span>Level {progress.level}</span>
        <span>{progress.earned}/{progress.needed} XP</span>
      </div>
      <div
        className="pet-xp-track"
        role="progressbar"
        aria-label={`Level ${progress.level} progress`}
        aria-valuenow={progress.percent}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <span className="pet-xp-fill" style={{ width: `${progress.percent}%` }} />
      </div>
    </div>
  )
}

function CareGuide() {
  return (
    <section className="pet-guide" aria-label="How to care for your pet">
      <article className="pet-guide-card">
        <span aria-hidden="true">🍖</span>
        <div>
          <h4>Keep them fed</h4>
          <p>Hunger fades over time. A full belly unlocks the daily reward.</p>
        </div>
      </article>
      <article className="pet-guide-card">
        <span aria-hidden="true">🎾</span>
        <div>
          <h4>Make time to play</h4>
          <p>Win the heart-catching mini-game to lift their happiness.</p>
        </div>
      </article>
      <article className="pet-guide-card">
        <span aria-hidden="true">💫</span>
        <div>
          <h4>Level up together</h4>
          <p>Feeding, playing and healing all earn XP toward the next level.</p>
        </div>
      </article>
    </section>
  )
}

export default function Pet() {
  const { profile, refreshProfile } = useAuth()

  const [pets, setPets] = useState([])
  const [selectedKey, setSelectedKey] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  const [acting, setActing] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const [showAdoptPanel, setShowAdoptPanel] = useState(false)
  const [revealedSpecies, setRevealedSpecies] = useState(null)
  const [adoptName, setAdoptName] = useState('')
  const [adoptError, setAdoptError] = useState('')
  const [adopting, setAdopting] = useState(false)
  const [rerolling, setRerolling] = useState(false)

  const [confirmingAbandon, setConfirmingAbandon] = useState(false)
  const [abandoning, setAbandoning] = useState(false)

  const [claimingYield, setClaimingYield] = useState(false)
  const [yieldError, setYieldError] = useState('')
  const [yieldMessage, setYieldMessage] = useState('')

  const [playingMiniGame, setPlayingMiniGame] = useState(false)

  const [buyingSlot, setBuyingSlot] = useState(false)
  const [slotError, setSlotError] = useState('')

  const [feedFx, setFeedFx] = useState(null)
  const feedFxTimer = useRef(null)

  const [reviving, setReviving] = useState(false)
  const [reviveError, setReviveError] = useState('')

  const [wolfTarget, setWolfTarget] = useState('')
  const [wolfBusy, setWolfBusy] = useState(false)
  const [wolfError, setWolfError] = useState('')
  const [wolfNotice, setWolfNotice] = useState('')

  const [trades, setTrades] = useState([])
  const [tradesReady, setTradesReady] = useState(null)
  const [tradesError, setTradesError] = useState('')
  const [showTradePanel, setShowTradePanel] = useState(false)
  const [tradeUsername, setTradeUsername] = useState('')
  const [tradeNote, setTradeNote] = useState('')
  const [tradeFormError, setTradeFormError] = useState('')
  const [sendingTrade, setSendingTrade] = useState(false)
  const [busyTradeId, setBusyTradeId] = useState(null)
  const [tradeNotice, setTradeNotice] = useState('')

  const refresh = useCallback(async () => {
    const data = await getMyPets()
    const list = Array.isArray(data) ? data : []
    setLoadError('')
    setPets(list)
    setSelectedKey((current) => {
      const alive = list.filter((item) => item.is_alive)
      if (!alive.length) return null
      const keys = alive.map(getPetKey)
      return keys.includes(current) ? current : keys[0]
    })
  }, [])

  const refreshTrades = useCallback(async () => {
    try {
      const data = await getMyPetTrades()
      setTrades(data)
      setTradesReady(true)
      setTradesError('')
    } catch (err) {
      if (err?.code === PET_TRADES_UNAVAILABLE) {
        setTrades([])
        setTradesReady(false)
        setTradesError('')
        return
      }
      setTradesReady(true)
      setTradesError(err.message || 'Could not load trade offers.')
    }
  }, [])

  const playFeedFx = useCallback((species) => {
    if (feedFxTimer.current) clearTimeout(feedFxTimer.current)
    setFeedFx({ species, key: Date.now() })
    feedFxTimer.current = setTimeout(() => {
      setFeedFx(null)
      feedFxTimer.current = null
    }, FEED_FX_MS)
  }, [])

  useEffect(() => {
    let active = true
    refresh()
      .catch((err) => {
        if (active) setLoadError(err.message || 'Could not load your companions.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    refreshTrades()
    return () => {
      active = false
    }
  }, [refresh, refreshTrades])

  useEffect(() => {
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        refresh().catch(() => {})
        refreshTrades()
      }
    }, 60 * 1000)
    return () => clearInterval(interval)
  }, [refresh, refreshTrades])

  useEffect(() => () => {
    if (feedFxTimer.current) clearTimeout(feedFxTimer.current)
  }, [])

  useEffect(() => {
    if (!tradeNotice) return undefined
    const timer = setTimeout(() => setTradeNotice(''), 5000)
    return () => clearTimeout(timer)
  }, [tradeNotice])

  useEffect(() => {
    if (!success) return undefined
    const timer = setTimeout(() => setSuccess(''), 4500)
    return () => clearTimeout(timer)
  }, [success])

  useEffect(() => {
    setError('')
    setYieldError('')
    setYieldMessage('')
    setConfirmingAbandon(false)
  }, [selectedKey])

  useEffect(() => {
    if (!showAdoptPanel) return undefined
    const previousOverflow = document.body.style.overflow
    const handleKeyDown = (event) => {
      if (event.key !== 'Escape' || adopting || rerolling) return
      setShowAdoptPanel(false)
      setRevealedSpecies(null)
      setAdoptName('')
      setAdoptError('')
    }
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [showAdoptPanel, adopting, rerolling])

  useEffect(() => {
    if (!showTradePanel) return undefined
    const previousOverflow = document.body.style.overflow
    const handleKeyDown = (event) => {
      if (event.key !== 'Escape' || sendingTrade) return
      setShowTradePanel(false)
      setTradeFormError('')
    }
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [showTradePanel, sendingTrade])

  const retryLoad = () => {
    setLoadError('')
    setLoading(true)
    refresh()
      .catch((err) => setLoadError(err.message || 'Could not load your companions.'))
      .finally(() => setLoading(false))
  }

  const alivePets = useMemo(() => pets.filter((item) => item.is_alive), [pets])
  const deadPet = useMemo(() => pets.find((item) => !item.is_alive) ?? null, [pets])
  const pet = useMemo(() => {
    const found = alivePets.find((item) => getPetKey(item) === selectedKey)
    return found ?? alivePets[0] ?? null
  }, [alivePets, selectedKey])

  const coins = profile?.coins ?? 0
  const petSlots = Math.min(PET_MAX_SLOTS, Math.max(1, Number(profile?.pet_slots) || 1))
  const nextSlotCost = nextPetSlotCost(petSlots)
  const canAddPet = alivePets.length < petSlots
  const selectedPetKey = getPetKey(pet)

  const pendingIncoming = useMemo(
    () => trades.filter((trade) => trade.status === 'pending' && trade.direction === 'incoming'),
    [trades]
  )
  const pendingOutgoing = useMemo(
    () => trades.filter((trade) => trade.status === 'pending' && trade.direction === 'outgoing'),
    [trades]
  )
  const tradeHistory = useMemo(
    () => trades.filter((trade) => trade.status !== 'pending').slice(0, 6),
    [trades]
  )

  const mood = useMemo(() => getPetMood(pet), [pet])
  const speciesInfo = useMemo(() => getSpeciesInfo(pet?.species), [pet?.species])
  const levelProgress = useMemo(() => getPetLevelProgress(pet), [pet])
  const hasPet = Boolean(pet)
  const claimedToday = hasClaimedPetYieldToday(pet)
  const canCollectToday =
    !claimedToday && clampStat(pet?.hunger) > 0 && clampStat(pet?.happiness) > 0
  const yieldInfo = SPECIES_YIELD_INFO[pet?.species]
  const feedDisabled = acting || coins < FEED_COST || clampStat(pet?.hunger) >= 100
  const healDisabled = acting || coins < HEAL_COST || !pet?.is_sick
  const playDisabled = acting || coins < PLAY_COST || clampStat(pet?.hunger) < 10
  const wolfHuntedToday = pet?.species === 'wolf' && pet?.last_fame_steal_date === todayStr()

  const runAction = async (fn, successMsg) => {
    setError('')
    setSuccess('')
    setActing(true)
    try {
      await fn()
      setSuccess(successMsg)
      await Promise.all([refresh(), refreshProfile()])
    } catch (err) {
      setError(err.message || 'Could not do that right now.')
      if ((err.message || '').toLowerCase().includes('passed away')) {
        await refresh().catch(() => {})
      }
    } finally {
      setActing(false)
    }
  }

  const handleReveal = () => {
    setAdoptError('')
    setRevealedSpecies(rollRandomSpecies())
  }

  const handleReroll = async () => {
    setAdoptError('')
    setRerolling(true)
    try {
      const species = await rerollPetSpecies()
      setRevealedSpecies(species)
      await refreshProfile()
    } catch (err) {
      setAdoptError(err.message || 'Could not reroll right now.')
    } finally {
      setRerolling(false)
    }
  }

  const handleAdopt = async (event) => {
    event.preventDefault()
    setAdoptError('')
    if (!adoptName.trim() || !revealedSpecies) return
    const name = adoptName.trim()
    setAdopting(true)
    try {
      const newPet = await adoptPet(name, revealedSpecies)
      setAdoptName('')
      setRevealedSpecies(null)
      setShowAdoptPanel(false)
      setError('')
      setSuccess(`${name} has moved in. Welcome home!`)
      await Promise.all([refresh(), refreshProfile()])
      if (newPet) setSelectedKey(getPetKey(newPet))
    } catch (err) {
      setAdoptError(err.message || 'Could not adopt a companion.')
    } finally {
      setAdopting(false)
    }
  }

  const openAdoption = () => {
    if (!canAddPet) {
      setSlotError('Your habitat is full. Expand it or release a companion first.')
      return
    }
    setSlotError('')
    setAdoptError('')
    setRevealedSpecies(null)
    setAdoptName('')
    setShowAdoptPanel(true)
  }

  const closeAdoption = () => {
    if (adopting || rerolling) return
    setShowAdoptPanel(false)
    setRevealedSpecies(null)
    setAdoptName('')
    setAdoptError('')
  }

  const handleAbandon = async () => {
    if (!pet) return
    const petId = getPetKey(pet)
    const petName = pet.name
    setError('')
    setSuccess('')
    setAbandoning(true)
    try {
      await abandonPet(petId)
      setConfirmingAbandon(false)
      setRevealedSpecies(null)
      setAdoptName('')
      setSuccess(`${petName} has been released.`)
      await Promise.all([refresh(), refreshProfile()])
    } catch (err) {
      setError(err.message || 'Could not abandon your pet.')
    } finally {
      setAbandoning(false)
    }
  }

  const handleWolfHunt = async (event) => {
    event.preventDefault()
    if (!pet) return
    const username = wolfTarget.trim().replace(/^@+/, '').toLowerCase()
    if (!username) {
      setWolfError('Enter the username of the rival you want to hunt.')
      return
    }
    setWolfError('')
    setWolfNotice('')
    setWolfBusy(true)
    try {
      const result = await stealFameWithWolf(getPetKey(pet), username)
      setWolfTarget('')
      setWolfNotice(
        `🐺 ${pet.name} stole ${result?.stolen ?? 0} fame from @${result?.target_username ?? username}. You now have ${result?.my_fame ?? 0} fame.`
      )
      await Promise.all([refresh(), refreshProfile()])
    } catch (err) {
      setWolfError(err.message || 'The hunt did not go as planned.')
    } finally {
      setWolfBusy(false)
    }
  }

  const handleRevive = async () => {
    if (!deadPet) return
    setReviveError('')
    setError('')
    setSuccess('')
    setReviving(true)
    try {
      await showRewardedAd()
      const revived = await revivePet(getPetKey(deadPet))
      setSuccess(`${revived?.name ?? deadPet.name} is awake again. Take it slow with them today.`)
      setRevealedSpecies(null)
      await Promise.all([refresh(), refreshProfile()])
      if (revived) setSelectedKey(getPetKey(revived))
    } catch (err) {
      setReviveError(err.message || 'Could not revive your companion right now.')
    } finally {
      setReviving(false)
    }
  }

  const handleClaimYield = async () => {
    if (!pet) return
    setYieldError('')
    setYieldMessage('')
    setClaimingYield(true)
    try {
      const result = await claimPetYield(getPetKey(pet))
      setYieldMessage(describeYield(result))
      await Promise.all([refresh(), refreshProfile()])
    } catch (err) {
      const message = err.message || 'Could not collect right now.'
      setYieldError(message)
      if (message.toLowerCase().includes('passed away')) {
        await refresh().catch(() => {})
      }
    } finally {
      setClaimingYield(false)
    }
  }

  const handleBuySlot = async () => {
    setSlotError('')
    setSuccess('')
    setBuyingSlot(true)
    try {
      const result = await buyPetSlot()
      setSuccess(
        result?.pet_slots
          ? `Habitat expanded — you can now care for ${result.pet_slots} companions.`
          : 'Habitat expanded.'
      )
      await refreshProfile()
    } catch (err) {
      setSlotError(err.message || 'Could not expand the habitat right now.')
    } finally {
      setBuyingSlot(false)
    }
  }

  const openTradePanel = () => {
    if (!pet) return
    setTradeFormError('')
    setTradeUsername('')
    setTradeNote('')
    setTradeNotice('')
    setShowTradePanel(true)
  }

  const closeTradePanel = () => {
    if (sendingTrade) return
    setShowTradePanel(false)
    setTradeFormError('')
  }

  const handleSendTrade = async (event) => {
    event.preventDefault()
    if (!pet) return
    const username = tradeUsername.trim().replace(/^@+/, '').toLowerCase()
    if (!username) {
      setTradeFormError('Enter the username of the person you want to trade with.')
      return
    }
    setTradeFormError('')
    setSendingTrade(true)
    try {
      const result = await sendPetTrade(selectedPetKey, username, tradeNote.trim())
      setShowTradePanel(false)
      setTradeUsername('')
      setTradeNote('')
      setTradeNotice(
        `Offer sent to @${result?.recipient_username ?? username}. ${pet.name} stays with you until they accept.`
      )
      await refreshTrades()
    } catch (err) {
      setTradeFormError(err.message || 'Could not send that trade offer.')
    } finally {
      setSendingTrade(false)
    }
  }

  const handleRespondTrade = async (trade, accept) => {
    setTradesError('')
    setTradeNotice('')
    setBusyTradeId(trade.trade_id)
    try {
      const result = await respondPetTrade(trade.trade_id, accept)
      if (result?.status === 'accepted') {
        setTradeNotice(`${trade.pet_name} has moved into your habitat. Welcome home!`)
        await Promise.all([refresh(), refreshProfile()])
      } else {
        setTradeNotice(`Declined the offer for ${trade.pet_name}.`)
      }
      await refreshTrades()
    } catch (err) {
      setTradesError(err.message || 'Could not answer that offer.')
    } finally {
      setBusyTradeId(null)
    }
  }

  const handleCancelTrade = async (trade) => {
    setTradesError('')
    setTradeNotice('')
    setBusyTradeId(trade.trade_id)
    try {
      await cancelPetTrade(trade.trade_id)
      setTradeNotice(`Offer to @${trade.recipient_username} cancelled. ${trade.pet_name} is staying with you.`)
      await refreshTrades()
    } catch (err) {
      setTradesError(err.message || 'Could not cancel that offer.')
    } finally {
      setBusyTradeId(null)
    }
  }

  const revealedInfo = revealedSpecies ? getSpeciesInfo(revealedSpecies) : null
  const canAffordAdopt = !profile?.has_adopted_pet || coins >= ADOPT_COST
  const canAffordReroll = coins >= REROLL_COST
  const isMemorial = !hasPet && Boolean(deadPet) && !revealedSpecies

  const renderAdoption = () => (
    <section className={`pet-adopt${isMemorial ? ' is-memorial' : ''}`}>
      <div className="pet-adopt-stage">
        <span className="pet-adopt-spark" aria-hidden="true" />
        <span className="pet-adopt-spark" aria-hidden="true" />
        <span className="pet-adopt-spark" aria-hidden="true" />
        <span className="pet-adopt-spark" aria-hidden="true" />
        <span className="pet-adopt-spark" aria-hidden="true" />

        {revealedSpecies ? (
          <PetSprite
            species={revealedSpecies}
            state="normal"
            mood="thriving"
            alt={`A ${revealedInfo.name}`}
            className="pet-adopt-spotlight"
          />
        ) : isMemorial ? (
          <div className="pet-memorial">
            <PetSprite
              species={deadPet.species}
              state="dead"
              alt={deadPet.name}
              className="pet-sprite-memorial w-32 h-32 sm:w-40 sm:h-40"
            />
            <span className="pet-memorial-candle" aria-hidden="true">🕯️</span>
          </div>
        ) : (
          <button
            type="button"
            className="pet-egg"
            onClick={handleReveal}
            aria-label="Reveal your mystery pet"
          />
        )}

        {!revealedSpecies && !isMemorial && (
          <p className="pet-egg-hint">Tap the egg to meet your companion</p>
        )}
      </div>

      <div className="pet-adopt-copy">
        {revealedSpecies ? (
          <>
            <p className="pet-adopt-kicker">It&apos;s a match</p>
            <h2 className="pet-adopt-title">Say hello to your {revealedInfo.name.toLowerCase()}</h2>
            <span className="pet-species-tag">
              <span aria-hidden="true">{revealedInfo.emoji}</span>
              {revealedInfo.trait}
            </span>
            <p className="pet-adopt-text">
              {revealedInfo.tagline}{' '}
              {SPECIES_YIELD_INFO[revealedSpecies]?.icon}{' '}
              {SPECIES_YIELD_INFO[revealedSpecies]?.label} once it settles in.
            </p>

            <form onSubmit={handleAdopt} className="pet-adopt-form">
              <div className="pet-name-field">
                <label htmlFor="pet-name">Give them a name</label>
                <input
                  id="pet-name"
                  type="text"
                  maxLength={20}
                  placeholder="e.g. Mochi"
                  value={adoptName}
                  onChange={(event) => setAdoptName(event.target.value)}
                  autoFocus
                />
              </div>

              {adoptError && <p className="pet-error-text">{adoptError}</p>}

              <div className="pet-adopt-actions">
                <button
                  type="button"
                  onClick={handleReroll}
                  disabled={adopting || rerolling || !canAffordReroll}
                  className="pet-reroll"
                >
                  <span>{rerolling ? 'Rolling…' : '🎲 Reroll'}</span>
                  <small>{REROLL_COST} 🪙</small>
                </button>
                <button
                  type="submit"
                  className="pet-adopt-btn"
                  disabled={adopting || rerolling || !adoptName.trim() || !canAffordAdopt}
                >
                  {adopting ? 'Moving in…' : 'Confirm adoption'}
                </button>
              </div>
              <p className="pet-adopt-note">
                {profile?.has_adopted_pet
                  ? canAffordAdopt
                    ? `Adoption fee: ${ADOPT_COST} coins · slot ${alivePets.length + 1} of ${petSlots}`
                    : `You need ${ADOPT_COST} coins to adopt again.`
                  : `Your first adoption is free · slot ${alivePets.length + 1} of ${petSlots}`}
              </p>
            </form>
          </>
        ) : (
          <>
            <p className="pet-adopt-kicker">
              {isMemorial ? 'A fresh start' : 'Adoption day'}
            </p>
            <h2 className="pet-adopt-title">
              {isMemorial
                ? `Goodbye, ${deadPet.name}`
                : hasPet
                  ? 'A new friend is waiting'
                  : 'Something tiny is waiting to meet you'}
            </h2>
            <p className="pet-adopt-text">
              {isMemorial
                ? `${deadPet.name} slipped away, but a candle still burns for them. Watch a short ad to bring them back, or welcome a new friend into the habitat.`
                : 'Every companion starts as a mystery. Reveal yours, give them a name, then keep them fed, happy, and healthy.'}
            </p>

            {isMemorial && (
              <div className="pet-revive">
                <button
                  type="button"
                  className="pet-adopt-btn pet-revive-btn"
                  onClick={handleRevive}
                  disabled={reviving}
                >
                  <span aria-hidden="true">🎬</span>{' '}
                  {reviving ? 'Waking them up…' : `Watch an ad to bring ${deadPet.name} back`}
                </button>
                <p className="pet-adopt-note">
                  One revival per day · returns with a little health and a clean bill of health.
                </p>
                {reviveError && <p className="pet-error-text">{reviveError}</p>}
              </div>
            )}

            <ul className="pet-perks">
              <li className="pet-perk">
                <span aria-hidden="true">🎁</span>
                <p><b>Daily rewards.</b> Happy pets bring coins, fame, or rare items.</p>
              </li>
              <li className="pet-perk">
                <span aria-hidden="true">🎾</span>
                <p><b>Play together.</b> A heart-catching mini-game boosts happiness.</p>
              </li>
              <li className="pet-perk">
                <span aria-hidden="true">⭐</span>
                <p><b>Level up.</b> Every act of care earns XP and grows your bond.</p>
              </li>
            </ul>

            <button type="button" className="pet-adopt-btn" onClick={handleReveal}>
              {isMemorial ? 'Meet a new companion' : 'Reveal your mystery pet'} <span aria-hidden="true">✨</span>
            </button>
            <p className="pet-adopt-note">
              Six species to discover · slot {alivePets.length + 1} of {petSlots}
            </p>
          </>
        )}
      </div>
    </section>
  )

  const memorialFull = alivePets.length >= petSlots

  const renderMemorial = () => (
    <section className="pet-panel pet-memorial-card" aria-label={`${deadPet.name} memorial`}>
      <span className="pet-memorial-card-art" aria-hidden="true">
        <PetSprite species={deadPet.species} state="dead" alt="" className="h-14 w-14" />
        <span className="pet-memorial-candle">🕯️</span>
      </span>

      <div className="pet-memorial-card-copy">
        <h3>{deadPet.name} is at rest</h3>
        <p>Watch a short ad to bring them back, or let them go when you welcome someone new.</p>
        {memorialFull && (
          <p className="pet-memorial-note">
            Your habitat is full — free a slot before bringing them back.
          </p>
        )}
        {reviveError && <p className="pet-error-text">{reviveError}</p>}
      </div>

      <button
        type="button"
        className="pet-revive-btn"
        onClick={handleRevive}
        disabled={reviving || memorialFull}
      >
        <span aria-hidden="true">🎬</span>{' '}
        {reviving ? 'Waking them up…' : 'Watch ad to revive'}
      </button>
    </section>
  )

  const renderTrades = () => (
    <section className="pet-panel pet-trades" aria-label="Pet trades">
      <div className="pet-panel-head pet-trades-head">
        <div>
          <h3>Trades</h3>
          <p>
            {pendingIncoming.length > 0
              ? `${pendingIncoming.length} offer${pendingIncoming.length === 1 ? '' : 's'} waiting`
              : pet
                ? 'Trade companions with friends'
                : 'Companions offered to you'}
          </p>
        </div>
        {pet && (
          <button type="button" className="pet-trades-open" onClick={openTradePanel}>
            <span aria-hidden="true">🤝</span> Offer {pet.name}
          </button>
        )}
      </div>

      {tradesError && (
        <p className="pet-trade-alert is-error" role="alert">{tradesError}</p>
      )}
      {tradeNotice && (
        <p className="pet-trade-alert is-success" role="status">{tradeNotice}</p>
      )}

      {tradesReady === false ? (
        <p className="pet-trade-empty">
          Trading is being set up. Apply the latest database migration to unlock pet trades.
        </p>
      ) : (
        <>
          {pendingIncoming.length > 0 && (
            <>
              <p className="pet-trade-label">Offers for you</p>
              <ul className="pet-trade-list">
                {pendingIncoming.map((trade) => {
                  const itemInfo = getSpeciesInfo(trade.species)
                  const busy = busyTradeId === trade.trade_id
                  return (
                    <li className="pet-trade-card" key={trade.trade_id}>
                      <span className="pet-trade-avatar" aria-hidden="true">
                        <PetSprite species={trade.species} state="normal" mood="content" className="h-9 w-9" />
                      </span>
                      <div className="pet-trade-copy">
                        <b>{trade.pet_name}</b>
                        <small>
                          {itemInfo.name} · Lv. {trade.pet_level ?? 1} · from @{trade.sender_username}
                        </small>
                        {trade.message && <p className="pet-trade-quote">“{trade.message}”</p>}
                        {!trade.can_accept && trade.blocked_reason && (
                          <p className="pet-trade-blocked">{trade.blocked_reason}</p>
                        )}
                        <div className="pet-trade-actions">
                          <button
                            type="button"
                            className="pet-trade-accept"
                            onClick={() => handleRespondTrade(trade, true)}
                            disabled={busy || !trade.can_accept}
                          >
                            {busy ? 'Working…' : 'Accept'}
                          </button>
                          <button
                            type="button"
                            className="pet-trade-decline"
                            onClick={() => handleRespondTrade(trade, false)}
                            disabled={busy}
                          >
                            Decline
                          </button>
                        </div>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </>
          )}

          {pendingOutgoing.length > 0 && (
            <>
              <p className="pet-trade-label">Offers you sent</p>
              <ul className="pet-trade-list">
                {pendingOutgoing.map((trade) => {
                  const busy = busyTradeId === trade.trade_id
                  return (
                    <li className="pet-trade-card is-outgoing" key={trade.trade_id}>
                      <span className="pet-trade-avatar" aria-hidden="true">
                        <PetSprite species={trade.species} state="normal" mood="content" className="h-9 w-9" />
                      </span>
                      <div className="pet-trade-copy">
                        <b>{trade.pet_name} → @{trade.recipient_username}</b>
                        <small>Waiting for them to accept</small>
                        <div className="pet-trade-actions">
                          <button
                            type="button"
                            className="pet-trade-cancel"
                            onClick={() => handleCancelTrade(trade)}
                            disabled={busy}
                          >
                            {busy ? 'Cancelling…' : 'Cancel offer'}
                          </button>
                        </div>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </>
          )}

          {pendingIncoming.length === 0 && pendingOutgoing.length === 0 && (
            <p className="pet-trade-empty">
              {pet
                ? `No open offers. Offer ${pet.name} to a friend by username and they can accept from this page.`
                : 'No open offers yet. When someone offers you a companion, it will appear here.'}
            </p>
          )}

          {tradeHistory.length > 0 && (
            <ul className="pet-trade-history" aria-label="Recent trade history">
              {tradeHistory.map((trade) => (
                <li key={trade.trade_id}>
                  <span>
                    {trade.status === 'accepted' ? '✅' : trade.status === 'declined' ? '↩️' : '✕'}{' '}
                    {trade.pet_name}
                  </span>
                  <small>
                    {trade.status === 'accepted'
                      ? trade.direction === 'outgoing'
                        ? `now with @${trade.recipient_username}`
                        : 'now with you'
                      : trade.direction === 'outgoing'
                        ? `@${trade.recipient_username} ${trade.status}`
                        : `@${trade.sender_username} ${trade.status}`}
                  </small>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  )

  return (
    <main className="pet-page">

      <header className="pet-head">
        <div className="pet-head-copy">
          <Link to="/dashboard" className="pet-back">
            <span aria-hidden="true">←</span> Home
          </Link>
          <p className="pet-kicker">Companion habitat</p>
          <h1 className="pet-title">Pet Corner</h1>
          <p className="pet-subtitle">
            {hasPet
              ? alivePets.length > 1
                ? `Your habitat is home to ${alivePets.length} companions. Feed, play, and keep every bond growing.`
                : `A quiet little corner of the world for ${pet.name}. Feed, play, and keep the bond growing.`
              : 'Adopt a tiny companion, take care of it, and it will bring you a little something every day. You can care for up to three.'}
          </p>
        </div>

        <div className="pet-head-side">
          <div className="pet-capacity" aria-label={`${alivePets.length} of ${petSlots} habitat slots used`}>
            <span className="pet-capacity-icon" aria-hidden="true">🏡</span>
            <span>
              <b>{alivePets.length}/{petSlots}</b>
              <small>slots used</small>
            </span>
          </div>
          <div className="pet-wallet" aria-label={`${coins} coins`}>
            <span className="pet-wallet-icon" aria-hidden="true">🪙</span>
            <span>
              <b>{coins.toLocaleString()}</b>
              <small>coins</small>
            </span>
          </div>
        </div>
      </header>

      {loadError && pets.length > 0 && (
        <div className="pet-panel" style={{ padding: 16, marginBottom: 16 }}>
          <p className="pet-error-text">{loadError}</p>
        </div>
      )}

      {loading ? (
        <div className="pet-loading" aria-busy="true" aria-label="Loading your pets">
          <div className="pet-skeleton-scene skeleton" />
          <div className="pet-skeleton-block skeleton" />
        </div>
      ) : loadError && pets.length === 0 ? (
        <section className="pet-panel pet-load-error">
          <span className="pet-load-error-icon" aria-hidden="true">🌙</span>
          <h2>Couldn&apos;t reach the habitat</h2>
          <p>{loadError}</p>
          <button type="button" className="pet-adopt-btn" onClick={retryLoad}>
            Try again
          </button>
        </section>
      ) : !hasPet ? (
        <>
          {renderAdoption()}

          {success && (
            <p className="pet-feedback is-success" style={{ marginTop: 14 }} role="status">
              <span aria-hidden="true">✓</span> {success}
            </p>
          )}

          <div className="pet-trades-standalone">{renderTrades()}</div>

          <CareGuide />
        </>
      ) : (
        <>
          {(alivePets.length > 1 || canAddPet) && (
            <nav className="pet-switcher" aria-label="Your companions">
              {alivePets.map((item) => {
                const key = getPetKey(item)
                const itemInfo = getSpeciesInfo(item.species)
                const itemMood = getPetMood(item)
                const active = key === selectedPetKey
                return (
                  <button
                    key={key}
                    type="button"
                    className={`pet-switch${active ? ' is-active' : ''}`}
                    onClick={() => setSelectedKey(key)}
                    aria-pressed={active}
                    aria-label={`${item.name}, ${itemInfo.name}, level ${getPetLevel(item)}`}
                  >
                    <span className="pet-switch-avatar">
                      <PetSprite species={item.species} state={getPetState(item)} mood={itemMood.key} className="h-10 w-10" />
                    </span>
                    <span className="pet-switch-copy">
                      <b>{item.name}</b>
                      <small>Lv. {getPetLevel(item)} · {itemMood.label}</small>
                    </span>
                    {!hasClaimedPetYieldToday(item) &&
                      clampStat(item.hunger) > 0 &&
                      clampStat(item.happiness) > 0 && (
                        <span className="pet-switch-gift" aria-hidden="true">🎁</span>
                      )}
                  </button>
                )
              })}

              {canAddPet && (
                <button
                  type="button"
                  className="pet-switch pet-switch--add"
                  onClick={openAdoption}
                  aria-label={`Add a companion, slot ${alivePets.length + 1} of ${petSlots}`}
                >
                  <span className="pet-switch-plus" aria-hidden="true">＋</span>
                  <span className="pet-switch-copy">
                    <b>Add pet</b>
                    <small>{alivePets.length}/{petSlots} slots</small>
                  </span>
                </button>
              )}
            </nav>
          )}

          {deadPet && renderMemorial()}

          <div className="pet-grid">
            <div className="pet-column">
              <section className="pet-habitat-card" aria-label={`${pet.name}'s habitat`}>
                <Habitat pet={pet} feedFx={feedFx} />

                <div className="pet-hero">
                  <div className="pet-hero-main">
                    <div className="pet-hero-name">
                      <h2>{pet.name}</h2>
                      <span className="pet-level-badge">Lv. {levelProgress.level}</span>
                      <span className="pet-mood-badge">
                        <span aria-hidden="true">{mood.emoji}</span>
                        {mood.label}
                      </span>
                    </div>
                    <p className="pet-hero-meta">
                      {speciesInfo.name} · {pet.last_fed_at ? `last fed ${timeAgo(pet.last_fed_at)}` : 'never fed yet'}
                    </p>
                    <LevelMeter pet={pet} />
                  </div>
                  <div className="pet-hero-side">
                    {canCollectToday && (
                      <span className="pet-ready-pill">
                        <span aria-hidden="true">🎁</span> Reward ready
                      </span>
                    )}
                  </div>
                </div>

                <div className="pet-vitals">
                  <StatTile icon="🍖" label="Hunger" value={pet.hunger} color="var(--color-heart-yellow)" />
                  <StatTile icon="💜" label="Happiness" value={pet.happiness} color="var(--color-heart-purple)" />
                  <StatTile icon="❤️" label="Health" value={pet.health} color="var(--color-heart-green)" />
                </div>
              </section>

              <section className="pet-panel" aria-label="Care actions">
                <div className="pet-panel-head">
                  <div>
                    <h3>Care</h3>
                    <p>Every action earns XP</p>
                  </div>
                  <span className="pet-panel-xp">+{levelProgress.remaining} XP to Lv. {levelProgress.level + 1}</span>
                </div>

                <div className="pet-action-grid">
                  <button
                    type="button"
                    className="pet-action pet-action--feed"
                    onClick={() => runAction(async () => {
                      await feedPet(selectedPetKey)
                      playFeedFx(pet.species)
                    }, `🍖 ${pet.name} is happily eating. +8 XP`)}
                    disabled={feedDisabled}
                    title={clampStat(pet.hunger) >= 100 ? 'Already full' : 'Restore hunger · +8 XP'}
                  >
                    <span className="pet-action-icon" aria-hidden="true">🍖</span>
                    <span className="pet-action-label">{clampStat(pet.hunger) >= 100 ? 'Full' : 'Feed'}</span>
                    <span className="pet-action-cost"><b>{FEED_COST}</b> 🪙 · +8 XP</span>
                  </button>

                  <button
                    type="button"
                    className="pet-action pet-action--play"
                    onClick={() => setPlayingMiniGame(true)}
                    disabled={playDisabled}
                    title={playDisabled ? 'Too hungry to play — feed first' : 'Play the mini-game · +10 XP'}
                  >
                    <span className="pet-action-icon" aria-hidden="true">🎾</span>
                    <span className="pet-action-label">Play</span>
                    <span className="pet-action-cost"><b>{PLAY_COST}</b> 🪙 · +10 XP</span>
                  </button>

                  <button
                    type="button"
                    className="pet-action pet-action--heal"
                    onClick={() => runAction(() => healPet(selectedPetKey), `💊 ${pet.name} is feeling much better. +12 XP`)}
                    disabled={healDisabled}
                    title={!pet.is_sick ? 'Not sick right now' : 'Cure sickness and restore health · +12 XP'}
                  >
                    <span className="pet-action-icon" aria-hidden="true">💊</span>
                    <span className="pet-action-label">{pet.is_sick ? 'Heal' : 'Healthy'}</span>
                    <span className="pet-action-cost"><b>{HEAL_COST}</b> 🪙 · +12 XP</span>
                  </button>
                </div>

                {error && (
                  <p className="pet-feedback is-error" role="alert">
                    <span aria-hidden="true">!</span> {error}
                  </p>
                )}
                {success && (
                  <p className="pet-feedback is-success" role="status">
                    <span aria-hidden="true">✓</span> {success}
                  </p>
                )}
              </section>
            </div>

            <div className="pet-column">
              <section className="pet-yield" aria-label="Daily yield">
                <div className="pet-yield-head">
                  <span className="pet-yield-icon" aria-hidden="true">{yieldInfo?.icon ?? '🎁'}</span>
                  <div>
                    <h3>Daily yield</h3>
                    <p>{yieldInfo?.label ?? 'A reward every day'}</p>
                  </div>
                </div>

                <div className={`pet-yield-status${claimedToday ? '' : ' is-ready'}`}>
                  <span>{claimedToday ? 'Already collected today' : 'Ready to collect'}</span>
                  <b>{claimedToday ? '✓' : 'NEW'}</b>
                </div>

                {yieldMessage && <p className="pet-yield-result">{yieldMessage}</p>}
                {yieldError && <p className="pet-yield-note is-warning">{yieldError}</p>}

                <button
                  type="button"
                  className="pet-claim"
                  onClick={handleClaimYield}
                  disabled={claimingYield || claimedToday}
                >
                  {claimingYield ? 'Collecting…' : claimedToday ? 'Come back tomorrow' : 'Collect reward'}
                </button>

                {(clampStat(pet.hunger) === 0 || clampStat(pet.happiness) === 0) && !claimedToday && (
                  <p className="pet-yield-note is-warning">
                    Too neglected to produce today. Feed and play with {pet.name} first.
                  </p>
                )}
                {!claimedToday && clampStat(pet.hunger) > 0 && clampStat(pet.happiness) > 0 && (
                  <p className="pet-yield-note">
                    One collection per pet, per day · +6 XP
                  </p>
                )}
              </section>

              {petSlots < PET_MAX_SLOTS ? (
                <section className="pet-expand" aria-label="Expand habitat">
                  <div className="pet-expand-head">
                    <span className="pet-expand-icon" aria-hidden="true">🏡</span>
                    <div>
                      <h3>Expand the habitat</h3>
                      <p>{alivePets.length}/{petSlots} slots used · max {PET_MAX_SLOTS}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="pet-expand-btn"
                    onClick={handleBuySlot}
                    disabled={buyingSlot || coins < nextSlotCost}
                  >
                    {buyingSlot ? 'Expanding…' : `Add a slot · ${nextSlotCost} 🪙`}
                  </button>
                  {coins < nextSlotCost && (
                    <p className="pet-expand-note">You need {nextSlotCost - coins} more coins.</p>
                  )}
                  {slotError && <p className="pet-expand-error">{slotError}</p>}
                </section>
              ) : (
                <p className="pet-capacity-note">
                  <span aria-hidden="true">🏡</span> Full habitat · {alivePets.length}/{PET_MAX_SLOTS} slots used
                </p>
              )}

              <section className="pet-dossier" aria-label="Companion details">
                <div className="pet-dossier-top">
                  <span className="pet-dossier-emblem" aria-hidden="true">{speciesInfo.emoji}</span>
                  <div>
                    <h3>{speciesInfo.name}</h3>
                    <p>{speciesInfo.tagline}</p>
                  </div>
                </div>

                <dl className="pet-facts">
                  <div className="pet-fact">
                    <dt>Level</dt>
                    <dd>Lv. {levelProgress.level} · {levelProgress.remaining} XP to next</dd>
                  </div>
                  <div className="pet-fact">
                    <dt>Species trait</dt>
                    <dd>{speciesInfo.trait}</dd>
                  </div>
                  <div className="pet-fact">
                    <dt>Mood</dt>
                    <dd>{mood.emoji} {mood.label}</dd>
                  </div>
                  <div className="pet-fact">
                    <dt>Last fed</dt>
                    <dd>{pet.last_fed_at ? timeAgo(pet.last_fed_at) : 'Not yet'}</dd>
                  </div>
                  <div className="pet-fact">
                    <dt>Daily gift</dt>
                    <dd>{yieldInfo?.label ?? 'A little surprise'}</dd>
                  </div>
                </dl>

                <div className="pet-care-tips">
                  <p className="pet-care-tip">
                    <span aria-hidden="true">💡</span>
                    <span><b>Sick?</b> Health falls while they&apos;re unwell — heal early.</span>
                  </p>
                  <p className="pet-care-tip">
                    <span aria-hidden="true">⭐</span>
                    <span><b>Level up.</b> Each level slows hunger, happiness and health decay.</span>
                  </p>
                </div>

                <Link to="/inventory" className="pet-inventory-link">
                  Use treats from your inventory <span aria-hidden="true">→</span>
                </Link>
              </section>

              {pet.species === 'wolf' && (
                <section className="pet-panel pet-wolf" aria-label="Wolf fame hunt">
                  <div className="pet-wolf-head">
                    <span className="pet-wolf-icon" aria-hidden="true">🐺</span>
                    <div>
                      <h3>Fame hunt</h3>
                      <p>
                        {wolfHuntedToday
                          ? 'Hunted today — back at midnight'
                          : `Send ${pet.name} after a rival's fame`}
                      </p>
                    </div>
                  </div>

                  {wolfNotice && <p className="pet-wolf-result" role="status">{wolfNotice}</p>}

                  <form className="pet-wolf-form" onSubmit={handleWolfHunt}>
                    <label htmlFor="wolf-target">Rival&apos;s username</label>
                    <div className="pet-wolf-row">
                      <input
                        id="wolf-target"
                        type="text"
                        maxLength={40}
                        placeholder="e.g. mochi"
                        value={wolfTarget}
                        onChange={(event) => setWolfTarget(event.target.value)}
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        disabled={wolfBusy || wolfHuntedToday}
                      />
                      <button
                        type="submit"
                        className="pet-wolf-btn"
                        disabled={wolfBusy || wolfHuntedToday || !wolfTarget.trim()}
                      >
                        {wolfBusy ? 'Hunting…' : wolfHuntedToday ? 'Done' : 'Hunt'}
                      </button>
                    </div>
                    {wolfError && <p className="pet-wolf-error">{wolfError}</p>}
                    <p className="pet-wolf-note">
                      Steals a little fame once per day · your wolf must be fed, happy and well.
                      They get a notification.
                    </p>
                  </form>
                </section>
              )}

              {renderTrades()}

              {confirmingAbandon ? (
                <div className="pet-danger-box" role="alertdialog" aria-label="Confirm abandoning your pet">
                  <p>
                    Give up {pet.name} for good? This cannot be undone — they will not come back.
                  </p>
                  <div className="pet-danger-actions">
                    <button
                      type="button"
                      className="pet-danger-confirm"
                      onClick={handleAbandon}
                      disabled={abandoning}
                    >
                      {abandoning ? 'Saying goodbye…' : 'Yes, abandon'}
                    </button>
                    <button
                      type="button"
                      className="pet-danger-cancel"
                      onClick={() => setConfirmingAbandon(false)}
                      disabled={abandoning}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="pet-danger">
                  <button
                    type="button"
                    className="pet-danger-link"
                    onClick={() => setConfirmingAbandon(true)}
                  >
                    Abandon {pet.name}
                  </button>
                </div>
              )}
            </div>
          </div>

          <CareGuide />

          {playingMiniGame && (
            <PetMiniGame
              onWin={() => {
                setPlayingMiniGame(false)
                runAction(() => playWithPet(selectedPetKey), `🎾 Playtime with ${pet.name} was a success! +10 XP`)
              }}
              onClose={() => setPlayingMiniGame(false)}
            />
          )}

          {showAdoptPanel && (
            <div
              className="pet-adopt-overlay modal-backdrop"
              role="dialog"
              aria-modal="true"
              aria-label="Adopt another companion"
              onClick={closeAdoption}
            >
              <div
                className="pet-adopt-overlay-panel modal-panel"
                onClick={(event) => event.stopPropagation()}
              >
                <button
                  type="button"
                  className="pet-adopt-close"
                  onClick={closeAdoption}
                  aria-label="Close adoption"
                  disabled={adopting || rerolling}
                >
                  ×
                </button>
                {renderAdoption()}
              </div>
            </div>
          )}
          {showTradePanel && pet && (
            <div
              className="pet-adopt-overlay modal-backdrop"
              role="dialog"
              aria-modal="true"
              aria-label={`Offer ${pet.name} for trade`}
              onClick={closeTradePanel}
            >
              <div
                className="pet-adopt-overlay-panel modal-panel pet-trade-panel"
                onClick={(event) => event.stopPropagation()}
              >
                <button
                  type="button"
                  className="pet-adopt-close"
                  onClick={closeTradePanel}
                  aria-label="Close trade offer"
                  disabled={sendingTrade}
                >
                  ×
                </button>

                <div className="pet-trade-modal">
                  <p className="pet-adopt-kicker">Companion trade</p>
                  <h2 className="pet-adopt-title">Offer {pet.name}</h2>
                  <p className="pet-trade-modal-text">
                    Send {pet.name} to another player by username. They can accept or decline,
                    and you can cancel at any time while the offer is pending.
                  </p>

                  <div className="pet-trade-preview">
                    <PetSprite
                      species={pet.species}
                      state="normal"
                      mood="content"
                      className="pet-trade-preview-sprite h-20 w-20"
                    />
                    <dl>
                      <div>
                        <dt>Species</dt>
                        <dd>{speciesInfo.emoji} {speciesInfo.name}</dd>
                      </div>
                      <div>
                        <dt>Level</dt>
                        <dd>Lv. {levelProgress.level}</dd>
                      </div>
                      <div>
                        <dt>Daily gift</dt>
                        <dd>{yieldInfo?.label ?? 'A little surprise'}</dd>
                      </div>
                    </dl>
                  </div>

                  <form className="pet-trade-form" onSubmit={handleSendTrade}>
                    <label htmlFor="trade-username">Their username</label>
                    <input
                      id="trade-username"
                      type="text"
                      maxLength={40}
                      placeholder="e.g. mochi"
                      value={tradeUsername}
                      onChange={(event) => setTradeUsername(event.target.value)}
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      autoFocus
                    />

                    <label htmlFor="trade-note">
                      Note <span>optional</span>
                    </label>
                    <textarea
                      id="trade-note"
                      maxLength={160}
                      rows={3}
                      placeholder={`Tell them why ${pet.name} would be happy with them…`}
                      value={tradeNote}
                      onChange={(event) => setTradeNote(event.target.value)}
                    />
                    <p className="pet-trade-count">{tradeNote.length}/160</p>

                    {tradeFormError && <p className="pet-error-text">{tradeFormError}</p>}

                    <button
                      type="submit"
                      className="pet-adopt-btn"
                      disabled={sendingTrade || tradesReady === false || !tradeUsername.trim()}
                    >
                      {sendingTrade ? 'Sending offer…' : 'Send trade offer'}
                    </button>
                    <p className="pet-adopt-note">
                      {tradesReady === false
                        ? 'Trading is not available yet. Apply the latest database migration to enable it.'
                        : 'They need a free habitat slot to accept. The pet stays with you until they do.'}
                    </p>
                  </form>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </main>
  )
}
