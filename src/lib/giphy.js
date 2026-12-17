const GIPHY_API_KEY = import.meta.env.VITE_GIPHY_API_KEY?.trim() || ''

export async function searchGiphyGifs(query, signal) {
  if (!GIPHY_API_KEY) {
    throw new Error('GIF search needs a GIPHY API key in VITE_GIPHY_API_KEY.')
  }

  const params = new URLSearchParams({
    api_key: GIPHY_API_KEY,
    q: query.trim() || 'trending',
    limit: '18',
    rating: 'pg',
    lang: 'en',
  })
  const response = await fetch(`https://api.giphy.com/v1/gifs/search?${params}`, { signal })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(payload.message || 'GIPHY could not load GIFs. Try again.')

  return (payload.data || []).map((gif) => ({
    id: gif.id,
    description: gif.title || 'GIF',
    pageUrl: gif.url,
    previewUrl: gif.images?.fixed_width_small?.url || gif.images?.preview_gif?.url,
    gifUrl: gif.images?.fixed_width?.url || gif.images?.downsized_medium?.url || gif.images?.original?.url,
    analyticsUrl: gif.analytics?.on_send?.url || gif.analytics?.onsent?.url,
  })).filter((gif) => gif.id && gif.previewUrl && gif.gifUrl)
}

export function registerGiphyGifSend(analyticsUrl) {
  if (!analyticsUrl) return
  fetch(analyticsUrl, { mode: 'no-cors', keepalive: true }).catch(() => {})
}
