import { supabase } from '../supabaseClient'

const STORAGE_KEY = 'crush-counter:game-leaderboards'

// Score direction per game. Most games are "higher is better"; timers are
// "lower is better" and need a different sort order.
const LOWER_IS_BETTER = new Set(['heart_match', 'reflex'])

// Play counts are written to Supabase in the background. Keeping the local
// tally means the Games Hall still has honest numbers if the database is
// unreachable or the matching migration has not been applied yet.
let playSyncQueue = Promise.resolve()
let playSyncWarningShown = false

function readBoards() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')
  } catch {
    return {}
  }
}

function compareScores(gameKey, a, b) {
  return LOWER_IS_BETTER.has(gameKey) ? a.score - b.score : b.score - a.score
}

export function getGameLeaderboard(gameKey) {
  const boards = readBoards()
  const entries = boards[gameKey] || []
  return [...entries].sort((a, b) => compareScores(gameKey, a, b)).slice(0, 10)
}

export function recordGameScore(gameKey, playerName, score) {
  const cleanName = playerName.trim().slice(0, 24)
  if (!cleanName) return

  const boards = readBoards()
  boards[gameKey] = [...(boards[gameKey] || []), {
    id: `${Date.now()}-${Math.random()}`,
    playerName: cleanName,
    score,
    playedAt: new Date().toISOString(),
  }]
    .sort((a, b) => compareScores(gameKey, a, b))
    .slice(0, 20)

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(boards))
  } catch {
    // Scores are optional and should never block a completed game.
  }
}

export function getGamePlayCount(gameKey) {
  return readBoards().plays?.[gameKey] || 0
}

export function recordGamePlay(gameKey) {
  const boards = readBoards()
  boards.plays = { ...(boards.plays || {}), [gameKey]: (boards.plays?.[gameKey] || 0) + 1 }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(boards))
  } catch {
    // Play counts are optional and should never block a game.
  }

  // Fire-and-forget: a missing table/RPC must never interrupt gameplay.
  playSyncQueue = playSyncQueue
    .then(async () => {
      const { error } = await supabase.rpc('record_game_play', { p_game_key: gameKey })
      if (error && !playSyncWarningShown) {
        playSyncWarningShown = true
        console.warn('Play counts are only local until the game stats migration is applied:', error.message)
      }
    })
    .catch(() => {
      // Network failures are retried naturally on the next play.
    })
}

export async function fetchGamePlayCounts() {
  const { data, error } = await supabase.rpc('get_game_play_counts')
  if (error) throw error
  if (!data || typeof data !== 'object' || Array.isArray(data)) return {}

  return Object.fromEntries(
    Object.entries(data).map(([gameKey, value]) => [gameKey, Number(value) || 0]),
  )
}

export function getLocalGamePlayCounts(gameKeys) {
  const plays = readBoards().plays || {}
  return Object.fromEntries(gameKeys.map((gameKey) => [gameKey, Number(plays[gameKey]) || 0]))
}

export function formatGameScore(gameKey, score) {
  if (gameKey === 'heart_match') return `${score}s`
  if (gameKey === 'reflex') return `${score} ms`
  if (gameKey === 'tic_tac_toe') return `${score} win${score === 1 ? '' : 's'}`
  if (gameKey === 'emoji_riddle') return `${score}/10`
  if (gameKey === 'block_blast') return `${score} pts`
  if (gameKey === 'think_same') return `${score} matched`
  if (gameKey === 'chess') return `${score} win${score === 1 ? '' : 's'}`
  return String(score)
}

export function getGameQualification(gameKey, score) {
  if (gameKey === 'heart_match') {
    if (score <= 20) return 'Lightning'
    if (score <= 40) return 'Speedrunner'
    return 'Finisher'
  }
  if (gameKey === 'reflex') {
    if (score <= 250) return 'Lightning'
    if (score <= 350) return 'Quickdraw'
    if (score <= 500) return 'Warmed up'
    return 'Keep practicing'
  }
  if (gameKey === 'tic_tac_toe') {
    if (score >= 3) return 'Grandmaster'
    if (score >= 2) return 'Tactician'
    if (score >= 1) return 'First win'
    return 'Try again'
  }
  if (gameKey === 'emoji_riddle') {
    if (score >= 10) return 'Riddle master'
    if (score >= 8) return 'Wordsmith'
    if (score >= 5) return 'Getting warm'
    return 'Warm-up'
  }
  if (gameKey === 'block_blast') {
    if (score >= 5000) return 'Block legend'
    if (score >= 2500) return 'Grid architect'
    if (score >= 1000) return 'Line clearer'
    if (score >= 300) return 'Builder'
    return 'Warming up'
  }
  if (gameKey === 'think_same') {
    if (score >= 5) return 'Mindreader'
    if (score >= 3) return 'Synced'
    return 'Warm-up'
  }
  return score > 0 ? 'Match winner' : 'Draw'
}