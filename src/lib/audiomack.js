/**
 * Audiomack & Public Music Streaming Helper
 */

const POPULAR_AUDIOMACK_TRACKS = [
  {
    id: 'burna-boy-city-boys',
    title: 'City Boys',
    artist: 'Burna Boy',
    genre: 'Afrobeats',
    image: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500',
    audioUrl: '',
    embedUrl: 'https://audiomack.com/embed/burna-boy/song/city-boys?background=1&theme=dark',
    audiomackUrl: 'https://audiomack.com/burna-boy/song/city-boys',
  },
  {
    id: 'asake-lonely-at-the-top',
    title: 'Lonely At The Top',
    artist: 'Asake',
    genre: 'Afrobeats',
    image: 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=500',
    audioUrl: '',
    embedUrl: 'https://audiomack.com/embed/asake/song/lonely-at-the-top?background=1&theme=dark',
    audiomackUrl: 'https://audiomack.com/asake/song/lonely-at-the-top',
  },
  {
    id: 'rema-calm-down',
    title: 'Calm Down',
    artist: 'Rema',
    genre: 'Afro-Pop',
    image: 'https://images.unsplash.com/photo-1493225457124-a3eb161ffa5f?w=500',
    audioUrl: '',
    embedUrl: 'https://audiomack.com/embed/rema-2/song/calm-down?background=1&theme=dark',
    audiomackUrl: 'https://audiomack.com/rema-2/song/calm-down',
  },
  {
    id: 'wizkid-essence',
    title: 'Essence (feat. Tems)',
    artist: 'Wizkid',
    genre: 'Afrobeats',
    image: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=500',
    audioUrl: '',
    embedUrl: 'https://audiomack.com/embed/wizkid/song/essence?background=1&theme=dark',
    audiomackUrl: 'https://audiomack.com/wizkid/song/essence',
  },
  {
    id: 'tems-me-and-u',
    title: 'Me & U',
    artist: 'Tems',
    genre: 'R&B',
    image: 'https://images.unsplash.com/photo-1511379938547-c1f69419868d?w=500',
    audioUrl: '',
    embedUrl: 'https://audiomack.com/embed/tems/song/me-u?background=1&theme=dark',
    audiomackUrl: 'https://audiomack.com/tems/song/me-u',
  },
  {
    id: 'ayrastarr-rush',
    title: 'Rush',
    artist: 'Ayra Starr',
    genre: 'Afrobeats',
    image: 'https://images.unsplash.com/photo-1459749411175-04bf5292ceea?w=500',
    audioUrl: '',
    embedUrl: 'https://audiomack.com/embed/ayrastarr/song/rush?background=1&theme=dark',
    audiomackUrl: 'https://audiomack.com/ayrastarr/song/rush',
  },
  {
    id: 'omah-lay-holy-ghost',
    title: 'Holy Ghost',
    artist: 'Omah Lay',
    genre: 'Afro-Fusion',
    image: 'https://images.unsplash.com/photo-1501386761578-eac5c94b800a?w=500',
    audioUrl: '',
    embedUrl: 'https://audiomack.com/embed/omah-lay/song/holy-ghost?background=1&theme=dark',
    audiomackUrl: 'https://audiomack.com/omah-lay/song/holy-ghost',
  },
  {
    id: 'gunna-fukumean',
    title: 'fukumean',
    artist: 'Gunna',
    genre: 'Hip-Hop',
    image: 'https://images.unsplash.com/photo-1508700115892-45ecd05ae2ad?w=500',
    audioUrl: '',
    embedUrl: 'https://audiomack.com/embed/gunna/song/fukumean?background=1&theme=dark',
    audiomackUrl: 'https://audiomack.com/gunna/song/fukumean',
  },
  {
    id: 'davido-unavailable',
    title: 'Unavailable (feat. Musa Keys)',
    artist: 'Davido',
    genre: 'Amapiano',
    image: 'https://images.unsplash.com/photo-1487180144351-b8472da7d491?w=500',
    audioUrl: '',
    embedUrl: 'https://audiomack.com/embed/davido/song/unavailable?background=1&theme=dark',
    audiomackUrl: 'https://audiomack.com/davido/song/unavailable',
  },
  {
    id: 'bnxn-gwagwalada',
    title: 'Gwagwalada',
    artist: 'BNXN fka Buju',
    genre: 'Afrobeats',
    image: 'https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?w=500',
    audioUrl: '',
    embedUrl: 'https://audiomack.com/embed/bnxn/song/gwagwalada?background=1&theme=dark',
    audiomackUrl: 'https://audiomack.com/bnxn/song/gwagwalada',
  },
]

export function getPopularTracks() {
  return POPULAR_AUDIOMACK_TRACKS
}

/**
 * Searches public music database and maps to audio stream & Audiomack links
 */
export async function searchAudiomack(query) {
  if (!query || !query.trim()) {
    return POPULAR_AUDIOMACK_TRACKS
  }

  const cleanQuery = query.trim()

  try {
    const response = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(cleanQuery)}&media=music&entity=song&limit=25`
    )
    if (response.ok) {
      const data = await response.json()
      if (Array.isArray(data.results) && data.results.length > 0) {
        return data.results.map(formatTrack)
      }
    }
  } catch (err) {
    console.warn('Music search fetch warning:', err)
  }

  // Fallback filtering on local database
  const q = cleanQuery.toLowerCase()
  const matchedLocal = POPULAR_AUDIOMACK_TRACKS.filter(
    (t) =>
      t.title.toLowerCase().includes(q) ||
      t.artist.toLowerCase().includes(q) ||
      t.genre.toLowerCase().includes(q)
  )

  if (matchedLocal.length > 0) {
    return matchedLocal
  }

  return []
}

function formatTrack(item) {
  const artist = item.artistName || 'Artist'
  const title = item.trackName || 'Track'
  const image = item.artworkUrl100
    ? item.artworkUrl100.replace('100x100bb', '500x500bb')
    : 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500'

  const artistSlug = artist.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  const titleSlug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-')

  const searchParam = encodeURIComponent(`${artist} ${title}`)

  return {
    id: `track-${item.trackId || Math.random()}`,
    title,
    artist,
    genre: item.primaryGenreName || 'Music',
    image,
    // iTunes only provides short previews. Use Audiomack's full player instead.
    audioUrl: '',
    embedUrl: `https://audiomack.com/embed/${artistSlug}/song/${titleSlug}?background=1&theme=dark`,
    audiomackUrl: `https://audiomack.com/search?q=${searchParam}`,
  }
}
