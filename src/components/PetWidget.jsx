import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import PetSprite from './PetSprite'
import {
  getMyPets,
  getPetLevel,
  getPetMood,
  getPetState,
  getSpeciesInfo,
  hasClaimedPetYieldToday,
} from '../lib/pet'

const BARS = [
  { key: 'hunger', icon: '🍖', label: 'Hunger', color: 'bg-heart-yellow' },
  { key: 'happiness', icon: '💜', label: 'Happiness', color: 'bg-heart-purple' },
  { key: 'health', icon: '❤️', label: 'Health', color: 'bg-heart-green' },
]

/**
 * Compact pet card for the dashboard. The full experience (switcher,
 * habitat, levels, extra slots) lives at /pet.
 */
export default function PetWidget() {
  const [pets, setPets] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    getMyPets()
      .then((data) => {
        if (active) setPets(Array.isArray(data) ? data : [])
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  if (loading) {
    return (
      <div className="card flex items-center gap-4 p-4" aria-busy="true" aria-label="Loading your pets">
        <div className="h-20 w-20 shrink-0 rounded-2xl skeleton" />
        <div className="flex-1 space-y-2">
          <div className="h-3 w-24 rounded-full skeleton" />
          <div className="h-4 w-40 rounded-full skeleton" />
          <div className="h-2 w-full rounded-full skeleton" />
        </div>
      </div>
    )
  }

  const alivePets = pets.filter((item) => item.is_alive)
  const pet = alivePets[0] ?? null
  const others = Math.max(0, alivePets.length - 1)
  const hadPet = pets.length > 0

  if (!pet) {
    return (
      <Link
        to="/pet"
        className="card card-interactive group flex items-center gap-4 border-dashed border-heart-purple/35 p-4 hover:border-heart-purple/70 hover:bg-heart-purple/[0.04] sm:p-5"
      >
        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-heart-purple/15 text-3xl transition-transform duration-300 group-hover:scale-105">
          🥚
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-black text-ink">
            {hadPet ? 'A new companion awaits' : 'Adopt a companion'}
          </span>
          <span className="mt-0.5 block text-xs leading-relaxed text-muted">
            {hadPet
              ? 'Open the habitat to welcome a new little friend.'
              : 'Feed, play, level up, and collect a daily reward together.'}
          </span>
        </span>
        <span className="shrink-0 text-heart-purple transition group-hover:translate-x-1" aria-hidden="true">
          →
        </span>
      </Link>
    )
  }

  const info = getSpeciesInfo(pet.species)
  const mood = getPetMood(pet)
  const state = getPetState(pet)
  const level = getPetLevel(pet)
  const rewardReady = alivePets.some(
    (item) =>
      !hasClaimedPetYieldToday(item) &&
      (Number(item.hunger) || 0) > 0 &&
      (Number(item.happiness) || 0) > 0,
  )
  const isSick = state === 'sick'

  return (
    <Link
      to="/pet"
      className="card card-interactive group relative flex items-center gap-3.5 overflow-hidden border-heart-purple/25 p-4 hover:border-heart-purple/60 sm:gap-4 sm:p-5"
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-10 -top-14 h-32 w-32 rounded-full bg-heart-purple/15 opacity-80 blur-2xl transition-opacity duration-300 group-hover:opacity-100"
      />

      <span className="relative grid h-[74px] w-[74px] shrink-0 place-items-center overflow-hidden rounded-2xl border border-white/10 bg-[radial-gradient(circle_at_30%_20%,rgba(181,123,255,0.4),transparent_60%),linear-gradient(180deg,#2a1444,#150b26)] sm:h-20 sm:w-20">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-70 [background-image:radial-gradient(1.4px_1.4px_at_20%_24%,#fff,transparent),radial-gradient(1.2px_1.2px_at_68%_18%,rgba(255,238,200,0.8),transparent),radial-gradient(1.2px_1.2px_at_80%_62%,rgba(255,255,255,0.55),transparent)]"
        />
        <PetSprite
          species={pet.species}
          state={state}
          mood={mood.key}
          className="relative z-10 h-16 w-16 object-contain drop-shadow-[0_8px_12px_rgba(5,2,12,0.55)] transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:scale-105 sm:h-[70px] sm:w-[70px]"
        />
        {others > 0 && (
          <span className="absolute -bottom-1 -right-1 z-20 grid h-6 min-w-6 place-items-center rounded-full border-2 border-midnight-surface bg-heart-purple px-1 text-[9px] font-black text-midnight">
            +{others}
          </span>
        )}
      </span>

      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate font-black leading-tight text-ink">
            {pet.name}
            <span className="ml-1.5 font-normal" aria-hidden="true">{mood.emoji}</span>
          </span>
          {isSick && (
            <span className="shrink-0 rounded-full border border-heart-red/40 bg-heart-red/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-wide text-heart-red">
              Sick
            </span>
          )}
        </span>
        <span className="mt-0.5 block truncate text-[11px] text-muted">
          {info.name} · Lv. {level}
          {others > 0 ? ` · ${alivePets.length} companions` : ` · ${mood.label}`}
        </span>

        <span className="mt-2 flex items-center gap-1.5">
          {BARS.map((bar) => {
            const value = Math.max(0, Math.min(100, Math.round(Number(pet[bar.key]) || 0)))
            return (
              <span
                key={bar.key}
                className="h-1.5 flex-1 overflow-hidden rounded-full bg-midnight-border"
                title={`${bar.label}: ${value}%`}
                aria-label={`${bar.label} ${value}%`}
              >
                <span
                  className={`block h-full rounded-full ${bar.color} transition-all duration-500`}
                  style={{ width: `${value}%` }}
                />
              </span>
            )
          })}
        </span>
      </span>

      <span className="flex shrink-0 flex-col items-end gap-2">
        {rewardReady ? (
          <span className="rounded-full border border-heart-yellow/40 bg-heart-yellow/10 px-2 py-1 text-[9px] font-black uppercase tracking-wide text-heart-yellow">
            🎁 Ready
          </span>
        ) : (
          <span className="hidden text-[9px] font-bold uppercase tracking-wide text-muted sm:block">
            Habitat
          </span>
        )}
        <span className="text-heart-purple transition group-hover:translate-x-1" aria-hidden="true">→</span>
      </span>
    </Link>
  )
}
