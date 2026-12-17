const CLIENT_ID = import.meta.env.VITE_SPOTIFY_CLIENT_ID || ''
const TOKEN_KEY = 'crushcounter_spotify_token'
const REFRESH_KEY = 'crushcounter_spotify_refresh'
const EXPIRY_KEY = 'crushcounter_spotify_expiry'
const VERIFIER_KEY = 'crushcounter_spotify_pkce_verifier'
const STATE_KEY = 'crushcounter_spotify_oauth_state'
const SEARCH_CACHE_MS = 5 * 60 * 1000
const searchCache = new Map()

function redirectUri() {
  return import.meta.env.VITE_SPOTIFY_REDIRECT_URI || `${window.location.origin}/music`
}

function saveToken(payload) {
  sessionStorage.setItem(TOKEN_KEY, payload.access_token)
  sessionStorage.setItem(EXPIRY_KEY, String(Date.now() + Number(payload.expires_in || 3600) * 1000))
  if (payload.refresh_token) sessionStorage.setItem(REFRESH_KEY, payload.refresh_token)
}

function base64Url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function createPkcePair() {
  const verifierBytes = crypto.getRandomValues(new Uint8Array(64))
  const verifier = base64Url(verifierBytes)
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  return { verifier, challenge: base64Url(new Uint8Array(digest)) }
}

export function isSpotifyConfigured() {
  return Boolean(CLIENT_ID)
}

export async function connectSpotify() {
  if (!CLIENT_ID) throw new Error('Set VITE_SPOTIFY_CLIENT_ID before connecting Spotify.')
  const { verifier, challenge } = await createPkcePair()
  const state = base64Url(crypto.getRandomValues(new Uint8Array(24)))
  sessionStorage.setItem(VERIFIER_KEY, verifier)
  sessionStorage.setItem(STATE_KEY, state)
  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    response_type: 'code',
    redirect_uri: redirectUri(),
    code_challenge_method: 'S256',
    code_challenge: challenge,
    state,
  })
  window.location.assign(`https://accounts.spotify.com/authorize?${params}`)
}

export async function completeSpotifyAuthorization() {
  const url = new URL(window.location.href)
  const code = url.searchParams.get('code')
  const oauthError = url.searchParams.get('error')
  if (!code && !oauthError) return false
  const cleanUrl = `${url.pathname}${url.hash}`
  window.history.replaceState({}, document.title, cleanUrl)
  if (oauthError) throw new Error(oauthError === 'access_denied' ? 'Spotify connection was cancelled.' : 'Spotify could not authorize this app.')
  if (!CLIENT_ID) throw new Error('Set VITE_SPOTIFY_CLIENT_ID before connecting Spotify.')

  const expectedState = sessionStorage.getItem(STATE_KEY)
  const verifier = sessionStorage.getItem(VERIFIER_KEY)
  sessionStorage.removeItem(STATE_KEY)
  sessionStorage.removeItem(VERIFIER_KEY)
  if (!expectedState || url.searchParams.get('state') !== expectedState || !verifier) {
    throw new Error('Spotify sign-in could not be verified. Please connect again.')
  }

  const response = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: CLIENT_ID,
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri(),
      code_verifier: verifier,
    }),
  })
  const payload = await response.json()
  if (!response.ok) throw new Error(payload.error_description || 'Spotify sign-in failed.')
  saveToken(payload)
  return true
}

export async function getSpotifyAccessToken() {
  if (!CLIENT_ID) return null
  const token = sessionStorage.getItem(TOKEN_KEY)
  const expiresAt = Number(sessionStorage.getItem(EXPIRY_KEY) || 0)
  if (token && expiresAt > Date.now() + 60_000) return token

  const refreshToken = sessionStorage.getItem(REFRESH_KEY)
  if (!refreshToken) return null
  const response = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: CLIENT_ID,
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    }),
  })
  const payload = await response.json()
  if (!response.ok) {
    sessionStorage.removeItem(TOKEN_KEY)
    sessionStorage.removeItem(REFRESH_KEY)
    sessionStorage.removeItem(EXPIRY_KEY)
    throw new Error(payload.error_description || 'Spotify session expired. Connect again.')
  }
  saveToken(payload)
  return payload.access_token
}

export function disconnectSpotify() {
  sessionStorage.removeItem(TOKEN_KEY)
  sessionStorage.removeItem(REFRESH_KEY)
  sessionStorage.removeItem(EXPIRY_KEY)
  searchCache.clear()
}

export async function searchSpotifyTracks(query, offset = 0, signal) {
  const cleanQuery = query.trim()
  if (!cleanQuery) return { tracks: [], total: 0 }
  const cacheKey = `${cleanQuery.toLowerCase()}|${offset}`
  const cached = searchCache.get(cacheKey)
  if (cached && Date.now() - cached.savedAt < SEARCH_CACHE_MS) return cached.value
  const token = await getSpotifyAccessToken()
  if (!token) throw new Error('Connect your Spotify account to search the catalog.')

  const params = new URLSearchParams({ q: cleanQuery, type: 'track', limit: '10', offset: String(offset) })
  const response = await fetch(`https://api.spotify.com/v1/search?${params}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal,
  })
  const payload = await response.json()
  if (!response.ok) throw new Error(payload.error?.message || 'Spotify search failed. Please try again.')
  const result = payload.tracks
  const value = {
    tracks: (result?.items || []).filter((track) => track.id).map((track) => ({
      id: track.id,
      title: track.name,
      artist: track.artists?.map((artist) => artist.name).join(', ') || 'Unknown artist',
      album: track.album?.name || '',
      image: track.album?.images?.[1]?.url || track.album?.images?.[0]?.url || '',
      spotifyUrl: track.external_urls?.spotify || `https://open.spotify.com/track/${track.id}`,
      embedUrl: `https://open.spotify.com/embed/track/${track.id}?utm_source=crushcounter&theme=0`,
      durationMs: track.duration_ms,
    })),
    total: result?.total || 0,
  }
  searchCache.set(cacheKey, { value, savedAt: Date.now() })
  return value
}
