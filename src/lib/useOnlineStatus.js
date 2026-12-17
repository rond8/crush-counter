import { useEffect, useState } from 'react'

const PROBE_TIMEOUT_MS = 3500
const OFFLINE_RECHECK_MS = 15000
const OFFLINE_DEBOUNCE_MS = 1500

function probeUrl() {
  const configured = import.meta.env.VITE_SUPABASE_URL
    ?.replace(/\/rest\/v1\/?$/i, '')
    .replace(/\/+$/, '')
  return configured ? `${configured}/auth/v1/health` : '/favicon.png'
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * One real request is worth a hundred navigator.onLine guesses. Android
 * WebViews routinely report `navigator.onLine === false` while the device
 * is perfectly connected (cold starts, network handoffs, custom schemes),
 * which used to bounce every route to the offline Games fallback.
 */
async function attemptProbe() {
  if (typeof navigator !== 'undefined' && navigator.onLine) return true
  if (typeof fetch !== 'function') return true

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS)
  try {
    await fetch(probeUrl(), {
      method: 'HEAD',
      mode: 'no-cors',
      cache: 'no-store',
      signal: controller.signal,
    })
    return true
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

async function canReachNetwork() {
  if (await attemptProbe()) return true
  // One failed probe can just be a network handoff — retry before we
  // declare the app offline and send the user to the Games Hall.
  await wait(650)
  return attemptProbe()
}

/* ------------------------------------------------------------------ *
 * Shared online state                                                *
 * The app shell and Games page both read this hook; one monitoring    *
 * loop and one probe keep every consumer in sync.                     *
 * ------------------------------------------------------------------ */

let onlineState = true
const listeners = new Set()
let monitoring = false
let probeId = 0
let recheckTimer = null

function publish(next) {
  if (onlineState === next) return
  onlineState = next
  listeners.forEach((listener) => listener(next))
}

async function verify() {
  const id = ++probeId
  const online = await canReachNetwork()
  if (id !== probeId) return

  publish(online)
  clearTimeout(recheckTimer)
  if (!online) {
    recheckTimer = setTimeout(verify, OFFLINE_RECHECK_MS)
  }
}

function handleOnline() {
  clearTimeout(recheckTimer)
  publish(true)
}

function handleOffline() {
  // Give the radio a moment to settle, then confirm with a request.
  clearTimeout(recheckTimer)
  recheckTimer = setTimeout(verify, OFFLINE_DEBOUNCE_MS)
}

function startMonitoring() {
  if (monitoring) return
  monitoring = true
  window.addEventListener('online', handleOnline)
  window.addEventListener('offline', handleOffline)
  verify()
}

function stopMonitoring() {
  if (!monitoring || listeners.size > 0) return
  monitoring = false
  clearTimeout(recheckTimer)
  probeId += 1
  window.removeEventListener('online', handleOnline)
  window.removeEventListener('offline', handleOffline)
}

export function useOnlineStatus() {
  // Start optimistic. If we start `false`, the router redirects to /games
  // before the first probe can correct a false mobile offline reading.
  const [isOnline, setIsOnline] = useState(onlineState)

  useEffect(() => {
    const listener = (next) => setIsOnline(next)
    listeners.add(listener)
    setIsOnline(onlineState)
    startMonitoring()

    return () => {
      listeners.delete(listener)
      stopMonitoring()
    }
  }, [])

  return isOnline
}
