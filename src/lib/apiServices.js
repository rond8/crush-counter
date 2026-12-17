// OMDb free keys allow up to 1,000 requests per day.
const OMDB_API_URL = 'https://www.omdbapi.com/'
const OMDB_API_KEY = import.meta.env.VITE_OMDB_API_KEY || ''

const MOVIE_PICK_TITLES = [
  'Dune Part Two',
  'Deadpool Wolverine',
  'Inside Out 2',
  'Wicked',
  'Gladiator II',
  'Alien Romulus',
  'Oppenheimer',
  'Furiosa',
  'Moana 2',
  'Twisters',
  'Barbie',
  'Kung Fu Panda 4',
  'The Batman',
]

const FALLBACK_LATEST_MOVIES = [
  {
    id: 'tt1160419',
    title: 'Dune: Part Two',
    releaseDate: '2024',
    genre: 'Action, Adventure, Drama',
    poster: 'https://images.unsplash.com/photo-1534447677768-be436bb09401?w=500',
    storeUrl: 'https://www.imdb.com/title/tt1160419/',
  },
  {
    id: 'tt6263850',
    title: 'Deadpool & Wolverine',
    releaseDate: '2024',
    genre: 'Action, Comedy, Sci-Fi',
    poster: 'https://images.unsplash.com/photo-1563089145-599997674d42?w=500',
    storeUrl: 'https://www.imdb.com/title/tt6263850/',
  },
  {
    id: 'tt15239678',
    title: 'Inside Out 2',
    releaseDate: '2024',
    genre: 'Animation, Adventure, Comedy',
    poster: 'https://images.unsplash.com/photo-1536440136628-849c177e76a1?w=500',
    storeUrl: 'https://www.imdb.com/title/tt15239678/',
  },
  {
    id: 'tt15398776',
    title: 'Oppenheimer',
    releaseDate: '2023',
    genre: 'Biography, Drama, History',
    poster: 'https://images.unsplash.com/photo-1440404653325-ab127d49abc1?w=500',
    storeUrl: 'https://www.imdb.com/title/tt15398776/',
  },
  {
    id: 'tt1517268',
    title: 'Barbie',
    releaseDate: '2023',
    genre: 'Adventure, Comedy, Fantasy',
    poster: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=500',
    storeUrl: 'https://www.imdb.com/title/tt1517268/',
  },
  {
    id: 'tt9218128',
    title: 'Gladiator II',
    releaseDate: '2024',
    genre: 'Action, Adventure, Drama',
    poster: 'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?w=500',
    storeUrl: 'https://www.imdb.com/title/tt9218128/',
  },
]

/**
 * Fetch a curated set of the latest top movies from OMDb.
 */
export async function getMoviePicks() {
  if (!OMDB_API_KEY) {
    return FALLBACK_LATEST_MOVIES
  }

  try {
    const results = await Promise.allSettled(
      MOVIE_PICK_TITLES.map((title) => searchOmdbMovies(title))
    )

    const uniqueMovies = new Map()

    results.forEach((result) => {
      if (result.status === 'fulfilled' && Array.isArray(result.value) && result.value.length > 0) {
        // Pick only the top primary match per search query to avoid duplicate spin-offs
        const topMatch = result.value[0]
        if (topMatch && topMatch.id) {
          uniqueMovies.set(topMatch.id, topMatch)
        }
      }
    })

    if (uniqueMovies.size === 0) {
      return FALLBACK_LATEST_MOVIES
    }

    // Sort by release year descending (newest movies first)
    return [...uniqueMovies.values()].sort((a, b) => {
      const yearA = parseInt(a.releaseDate, 10) || 0
      const yearB = parseInt(b.releaseDate, 10) || 0
      return yearB - yearA
    })
  } catch {
    return FALLBACK_LATEST_MOVIES
  }
}

/**
 * Search OMDb for movies matching a user query.
 */
export async function searchMovies(query) {
  if (!query.trim()) return []
  return searchOmdbMovies(query)
}

/** Fetch the full OMDb record for a selected search result. */
export async function getMovieDetails(imdbId) {
  if (!OMDB_API_KEY) {
    throw new Error('Add your free OMDb API key as VITE_OMDB_API_KEY in .env, then restart the app.')
  }
  const params = new URLSearchParams({ apikey: OMDB_API_KEY, i: imdbId, plot: 'short' })
  const response = await fetch(`${OMDB_API_URL}?${params}`)
  if (!response.ok) throw new Error(`OMDb request failed (${response.status}).`)
  const data = await response.json()
  if (data.Response === 'False') throw new Error(data.Error || 'OMDb could not load movie details.')
  return {
    ...mapMovieResult(data),
    plot: data.Plot === 'N/A' ? '' : data.Plot,
    rated: data.Rated === 'N/A' ? '' : data.Rated,
    released: data.Released === 'N/A' ? '' : data.Released,
    runtime: data.Runtime === 'N/A' ? '' : data.Runtime,
    genre: data.Genre === 'N/A' ? 'Movie' : data.Genre,
    director: data.Director === 'N/A' ? '' : data.Director,
    actors: data.Actors === 'N/A' ? '' : data.Actors,
    imdbRating: data.imdbRating === 'N/A' ? '' : data.imdbRating,
    ratings: Array.isArray(data.Ratings) ? data.Ratings : [],
  }
}

async function searchOmdbMovies(query) {
  if (!OMDB_API_KEY) {
    throw new Error('Add your free OMDb API key as VITE_OMDB_API_KEY in .env, then restart the app.')
  }
  const params = new URLSearchParams({ apikey: OMDB_API_KEY, s: query, type: 'movie', page: '1' })
  const response = await fetch(`${OMDB_API_URL}?${params}`)
  if (!response.ok) throw new Error(`OMDb request failed (${response.status}).`)
  const data = await response.json()
  if (data.Response === 'False') {
    if (/not found/i.test(data.Error || '')) return []
    throw new Error(data.Error || 'OMDb could not load movies.')
  }
  return (data.Search || []).map(mapMovieResult)
}

function mapMovieResult(movie) {
  const poster = movie.Poster && movie.Poster !== 'N/A' ? movie.Poster : ''
  return {
    id: movie.imdbID,
    title: movie.Title,
    overview: '',
    poster,
    genre: 'Movie',
    releaseDate: movie.Year,
    storeUrl: `https://www.imdb.com/title/${movie.imdbID}/`,
  }
}

// Collection of pre-curated high-engagement conversation icebreakers and prompts
const ICEBREAKERS = [
  "If we could teleport anywhere in the world right now for a 1-hour date, where are we going? ✈️",
  "What is your ultimate comfort movie or series that you can recite line-by-line? 🍿",
  "Are you a morning coffee planner or a midnight random drive talker? ☕🌃",
  "What's a completely harmless conspiracy theory that you fully believe in? 👽",
  "If your current crush or vibe had a theme song, what would it be? 🎵",
  "What's the most adventurous or spontaneous thing you've ever done on a whim? 🌊",
  "Would you rather go to a high-end fancy restaurant or eat street food in pajamas? 🍕",
  "What is your absolute biggest green flag in a person's profile? 💚",
  "If you had 100 free coins in an app right now, would you spin the wheel or gift someone fame? 🪙"
]

/**
 * Returns a random conversational icebreaker to help users start chat threads
 */
export function getRandomIcebreaker() {
  const index = Math.floor(Math.random() * ICEBREAKERS.length)
  return ICEBREAKERS[index]
}

/**
 * Dynamically builds a contextual movie-night invitation pitch or question
 */
export function generateMovieIcebreaker(movieTitle) {
  const pitches = [
    `Hey! I was thinking about watching "${movieTitle}" this week. Have you seen it yet, or should we watch it together? 🎬`,
    `Scale of 1-10, how much do you love movies like "${movieTitle}"? Let's chat over some virtual popcorn! 🍿`,
    `If we were character archetypes in a movie like "${movieTitle}", would we be rivals, best friends, or the main couple? 😉`
  ]
  return pitches[Math.floor(Math.random() * pitches.length)]
}
