import { Chess } from 'chess.js'

/**
 * A compact chess engine for the Chess Club table.
 *
 * Negamax + alpha-beta, a material / piece-square evaluation, and a light
 * quiescence search for the top table. It intentionally uses chess.js's
 * internal move generator when available: the public SAN-based generator is
 * roughly 50x slower and makes a depth-3 search unusable on a phone.
 */

const PIECE_VALUE = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 }
const MATE = 100000

// Tables read from rank 8 (row 0) to rank 1 (row 7), from White's side.
const PAWN_TABLE = [
  0, 0, 0, 0, 0, 0, 0, 0,
  50, 50, 50, 50, 50, 50, 50, 50,
  10, 10, 20, 30, 30, 20, 10, 10,
  5, 5, 10, 25, 25, 10, 5, 5,
  0, 0, 0, 20, 20, 0, 0, 0,
  5, -5, -10, 0, 0, -10, -5, 5,
  5, 10, 10, -20, -20, 10, 10, 5,
  0, 0, 0, 0, 0, 0, 0, 0,
]

const KNIGHT_TABLE = [
  -50, -40, -30, -30, -30, -30, -40, -50,
  -40, -20, 0, 0, 0, 0, -20, -40,
  -30, 0, 10, 15, 15, 10, 0, -30,
  -30, 5, 15, 20, 20, 15, 5, -30,
  -30, 0, 15, 20, 20, 15, 0, -30,
  -30, 5, 10, 15, 15, 10, 5, -30,
  -40, -20, 0, 5, 5, 0, -20, -40,
  -50, -40, -30, -30, -30, -30, -40, -50,
]

const BISHOP_TABLE = [
  -20, -10, -10, -10, -10, -10, -10, -20,
  -10, 0, 0, 0, 0, 0, 0, -10,
  -10, 0, 5, 10, 10, 5, 0, -10,
  -10, 5, 5, 10, 10, 5, 5, -10,
  -10, 0, 10, 10, 10, 10, 0, -10,
  -10, 10, 10, 10, 10, 10, 10, -10,
  -10, 5, 0, 0, 0, 0, 5, -10,
  -20, -10, -10, -10, -10, -10, -10, -20,
]

const ROOK_TABLE = [
  0, 0, 0, 0, 0, 0, 0, 0,
  5, 10, 10, 10, 10, 10, 10, 5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  0, 0, 0, 5, 5, 0, 0, 0,
]

const QUEEN_TABLE = [
  -20, -10, -10, -5, -5, -10, -10, -20,
  -10, 0, 0, 0, 0, 0, 0, -10,
  -10, 0, 5, 5, 5, 5, 0, -10,
  -5, 0, 5, 5, 5, 5, 0, -5,
  0, 0, 5, 5, 5, 5, 0, -5,
  -10, 5, 5, 5, 5, 5, 0, -10,
  -10, 0, 5, 0, 0, 0, 0, -10,
  -20, -10, -10, -5, -5, -10, -10, -20,
]

const KING_TABLE = [
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -20, -30, -30, -40, -40, -30, -30, -20,
  -10, -20, -20, -20, -20, -20, -20, -10,
  20, 20, 0, 0, 0, 0, 20, 20,
  20, 30, 10, 0, 0, 10, 30, 20,
]

const TABLES = {
  p: PAWN_TABLE,
  n: KNIGHT_TABLE,
  b: BISHOP_TABLE,
  r: ROOK_TABLE,
  q: QUEEN_TABLE,
  k: KING_TABLE,
}

const INTERNAL = typeof Chess.prototype._moves === 'function' && typeof Chess.prototype._makeMove === 'function'

function squareName(index) {
  return 'abcdefgh'[index & 15] + (8 - (index >> 4))
}

function moveToPublic(move) {
  if (typeof move.from === 'string') {
    return {
      from: move.from,
      to: move.to,
      ...(move.promotion ? { promotion: move.promotion } : {}),
    }
  }
  return {
    from: squareName(move.from),
    to: squareName(move.to),
    ...(move.promotion ? { promotion: move.promotion } : {}),
  }
}

function legalMoves(game) {
  return INTERNAL ? game._moves({ legal: true }) : game.moves({ verbose: true })
}

function applyMove(game, move) {
  if (INTERNAL) game._makeMove(move)
  else game.move(move)
}

function undoMove(game) {
  if (INTERNAL) game._undoMove()
  else game.undo()
}

function moveOrderScore(move) {
  let score = 0
  if (move.captured) score += 10 * PIECE_VALUE[move.captured] - PIECE_VALUE[move.piece]
  if (move.promotion) score += 800 + PIECE_VALUE[move.promotion]
  return score
}

function orderMoves(moves) {
  return [...moves].sort((a, b) => moveOrderScore(b) - moveOrderScore(a))
}

/** Static evaluation from White's point of view (centipawns). */
export function evaluate(game) {
  if (INTERNAL && game._board) {
    const board = game._board
    let score = 0
    let whiteBishops = 0
    let blackBishops = 0

    for (let index = 0; index <= 119; index += 1) {
      if (index & 0x88) {
        index += 7
        continue
      }
      const piece = board[index]
      if (!piece) continue
      const row = index >> 4
      const col = index & 15
      const tableRow = piece.color === 'w' ? row : 7 - row
      const value = PIECE_VALUE[piece.type] + TABLES[piece.type][tableRow * 8 + col]
      score += piece.color === 'w' ? value : -value
      if (piece.type === 'b') {
        if (piece.color === 'w') whiteBishops += 1
        else blackBishops += 1
      }
    }

    if (whiteBishops >= 2) score += 28
    if (blackBishops >= 2) score -= 28
    return score
  }

  const board = game.board()
  let score = 0
  for (let row = 0; row < 8; row += 1) {
    for (let col = 0; col < 8; col += 1) {
      const piece = board[row][col]
      if (!piece) continue
      const tableRow = piece.color === 'w' ? row : 7 - row
      const value = PIECE_VALUE[piece.type] + TABLES[piece.type][tableRow * 8 + col]
      score += piece.color === 'w' ? value : -value
    }
  }
  return score
}

function makeContext(level) {
  return {
    nodes: 0,
    limit: level === 'master' ? 70000 : 22000,
    quiescenceDepth: level === 'master' ? 1 : 0,
    aborted: false,
  }
}

function quiescence(game, alpha, beta, depth, context) {
  const side = game.turn() === 'w' ? 1 : -1
  const standPat = evaluate(game) * side
  if (depth <= 0) return standPat
  if (standPat >= beta) return beta
  let best = standPat
  if (best > alpha) alpha = best

  const moves = orderMoves(legalMoves(game).filter((move) => move.captured || move.promotion))
  for (const move of moves) {
    context.nodes += 1
    if (context.nodes > context.limit) {
      context.aborted = true
      return best
    }
    applyMove(game, move)
    const score = -quiescence(game, -beta, -alpha, depth - 1, context)
    undoMove(game)
    if (score >= beta) return beta
    if (score > best) {
      best = score
      if (score > alpha) alpha = score
    }
    if (context.aborted) return best
  }
  return best
}

function negamax(game, depth, alpha, beta, ply, context) {
  const moves = legalMoves(game)
  if (!moves.length) return game.isCheck() ? -MATE + ply : 0

  if (depth <= 0) {
    if (context.quiescenceDepth <= 0) return evaluate(game) * (game.turn() === 'w' ? 1 : -1)
    return quiescence(game, alpha, beta, context.quiescenceDepth, context)
  }

  context.nodes += 1
  if (context.nodes > context.limit) {
    context.aborted = true
    return 0
  }

  let best = -Infinity
  for (const move of orderMoves(moves)) {
    applyMove(game, move)
    const score = -negamax(game, depth - 1, -beta, -alpha, ply + 1, context)
    undoMove(game)
    if (context.aborted) return best === -Infinity ? 0 : best
    if (score > best) best = score
    if (score > alpha) alpha = score
    if (alpha >= beta) break
  }
  return best
}

function pickCasualMove(game, moves) {
  if (Math.random() < 0.15) return moves[Math.floor(Math.random() * moves.length)]

  const scored = orderMoves(moves).map((move, index) => {
    applyMove(game, move)
    let value = -evaluate(game)
    undoMove(game)
    value += Math.random() * 60
    return { move, value, index }
  })
  scored.sort((a, b) => b.value - a.value)
  const shortlist = scored.slice(0, Math.max(1, Math.min(4, scored.length)))
  return shortlist[Math.floor(Math.random() * shortlist.length)].move
}

/**
 * Pick a move for the engine.
 * @param {string} fen position to search
 * @param {'casual'|'club'|'master'} level table difficulty
 * @returns {{from: string, to: string, promotion?: string}|null}
 */
export function chooseMove(fen, level = 'club') {
  const game = new Chess(fen)
  const moves = legalMoves(game)
  if (!moves.length) return null

  if (level === 'casual') return moveToPublic(pickCasualMove(game, moves))

  const depth = level === 'master' ? 3 : 2
  const context = makeContext(level)
  const ordered = orderMoves(moves)
  const results = []
  let alpha = -Infinity
  const beta = Infinity

  for (const move of ordered) {
    applyMove(game, move)
    const score = -negamax(game, depth - 1, -beta, -alpha, 1, context)
    undoMove(game)
    if (context.aborted) break
    results.push({ move, score })
    if (score > alpha) alpha = score
  }

  if (!results.length) return moveToPublic(ordered[0])

  // A pinch of opening variety: keep every move that is effectively as good
  // as the best one, so the club does not replay the same first move forever.
  const bestScore = Math.max(...results.map((result) => result.score))
  const margin = level === 'master' ? 8 : 22
  const shortlist = results.filter((result) => result.score >= bestScore - margin)
  return moveToPublic(shortlist[Math.floor(Math.random() * shortlist.length)].move)
}
