import { Capacitor } from '@capacitor/core'
import { Geolocation } from '@capacitor/geolocation'
import { supabase } from '../supabaseClient'

/**
 * Admirer-proximity alerts: runs only while the Radar page is switched on.
 * The radar pings rounded GPS once a minute; the server reports when an
 * device sends rounded coordinates every minute; the server tells us when
 * an admirer inside the radius has fresh coordinates, and queues FCM
 * pushes to the people we are near (their app rings via push if closed).
 */

export async function setProximityAlerts(enabled) {
  const { error } = await supabase.rpc('set_proximity_alerts', { p_enabled: enabled })
  if (error) throw error

  // Wipe the cached position so a re-enable asks again with fresh coords.
  try { localStorage.removeItem('crushcounter:proximity-last-ping') } catch {}
}

export async function checkLocationPermission() {
  if (!Capacitor.isNativePlatform()) {
    if (!navigator.geolocation) return 'denied'
    return 'prompt'
  }
  const status = await Geolocation.checkPermissions()
  return status.location === 'granted' ? 'granted' : 'prompt'
}

export async function requestLocationPermission() {
  if (!Capacitor.isNativePlatform()) {
    if (!navigator.geolocation) return 'denied'
    return 'prompt'
  }
  const status = await Geolocation.requestPermissions()
  return status.location
}

async function getCurrentCoords() {
  const position = await Geolocation.getCurrentPosition({
    enableHighAccuracy: true,
    timeout: 15000,
    maximumAge: 30_000,
  })
  return {
    lat: position.coords.latitude,
    lng: position.coords.longitude,
  }
}

/**
 * One ping. Returns null when position could not be read (permission or
 * hardware); otherwise { admirersNearby }.
 */
export async function pingMyLocation() {
  if (!Capacitor.isNativePlatform() && !navigator.geolocation) return null

  let coords
  try {
    coords = await getCurrentCoords()
  } catch {
    return null
  }
  if (!coords || Number.isNaN(coords.lat) || Number.isNaN(coords.lng)) return null

  const { data, error } = await supabase.rpc('update_my_location', {
    p_lat: coords.lat,
    p_lng: coords.lng,
  })
  if (error) throw error

  const row = Array.isArray(data) ? data[0] : data
  return {
    admirersNearby: Number(row?.admirers_nearby ?? 0),
  }
}
