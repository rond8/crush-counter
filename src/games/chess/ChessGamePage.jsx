import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Chess } from 'chess.js'
import { useAuth } from '../../context/AuthContext'
import { supabase } from '../../supabaseClient'
import { chooseMove } from '../../lib/chessEngine'
import {
  getGameLeaderboard,
  getGamePlayCount,
  recordGamePlay,
  recordGameScore,
} from '../../lib/gameLeaderboards'
import ChessPiece from './ChessPiece'
import './Chess.css'

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']
const LOBBY_CHANNEL = 'chess-lobby-v3'
const MATCH_EVENT = 'match'
const LOBBY_EVENT = 'chess-lobby'
const PIECE_LABEL = { p: 'Pawn', n: 'Knight', b: 'Bishop', r: 'Rook', q: 'Queen', k: 'King' }
const PIECE_VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }
const CAPTURE_ORDER = ['q', 'r', 'b', 'n', 'p']

const LEVELS = [
  { id: 'casual', label: 'Casual', blurb: 'A friendly house player who lets you breathe.' },
  { id: 'club', label: 'Club', blurb: 'Sharp enough to punish a loose piece.' },
  { id: 'master', label: 'Master', blurb: 'The house champion. Bring your whole game.' },
]

const EMPTY_ONLINE = { phase: 'idle', opponent: null, color: 'w', matchId: null }

let audioContext = null

function getAudioContext() {
  if (typeof window === 'undefined') return null
  const AudioContext = window.AudioContext || window.webkitAudioContext
  if (!AudioContext) return null
  if (!audioContext) audioContext = new AudioContext()
  if (audioContext.state === 'suspended') audioContext.resume().catch(() => {})
  return audioContext
}

function tone(frequency, start, duration, gain = 0.035, type = 'triangle') {
  const context = getAudioContext()
  if (!context) return
  const oscillator = context.createOscillator()
  const volume = context.createGain()
  oscillator.type = type
  oscillator.frequency.setValueAtTime(frequency, context.currentTime + start)
  volume.gain.setValueAtTime(0.0001, context.currentTime + start)
  volume.gain.exponentialRampToValueAtTime(gain, context.currentTime + start + 0.012)
  volume.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + start + duration)
  oscillator.connect(volume)
  volume.connect(context.destination)
  oscillator.start(context.currentTime + start)
  oscillator.stop(context.currentTime + start + duration + 0.02)
}

function playSound(kind, enabled = true) {
  if (!enabled) return
  try {
    if (kind === 'move') {
      tone(210, 0, 0.07, 0.025, 'triangle')
      tone(150, 0.02, 0.08, 0.015, 'sine')
    } else if (kind === 'capture') {
      tone(120, 0, 0.1, 0.04, 'square')
      tone(240, 0.02, 0.08, 0.02, 'triangle')
    } else if (kind === 'check') {
      tone(640, 0, 0.1, 0.024, 'sine')
      tone(860, 0.1, 0.15, 0.022, 'sine')
    } else if (kind === 'start') {
      tone(392, 0, 0.1, 0.02, 'sine')
      tone(523, 0.09, 0.14, 0.02, 'sine')
    } else if (kind === 'win') {
      [523, 659, 784, 1047].forEach((note, index) => tone(note, index * 0.09, 0.2, 0.026, 'triangle'))
    } else if (kind === 'lose') {
      [392, 330, 262].forEach((note, index) => tone(note, index * 0.12, 0.24, 0.024, 'sine'))
    } else if (kind === 'draw') {
      tone(440, 0, 0.16, 0.022, 'sine')
      tone(440, 0.18, 0.22, 0.018, 'sine')
    }
  } catch {
    // Sound is a garnish, never a blocker.
  }
}

function otherColor(color) {
  return color === 'w' ? 'b' : 'w'
}

/**
 * chess.js can rebuild a position from FEN, but that throws away the move
 * history. The log, undo, and repetition rules all depend on it, so clone
 * through PGN whenever there is something to replay.
 */
function cloneGame(game) {
  if (!game.history().length) return new Chess(game.fen())
  const next = new Chess()
  try {
    next.loadPgn(game.pgn())
    return next
  } catch {
    return new Chess(game.fen())
  }
}

function levelLabel(level) {
  return LEVELS.find((item) => item.id === level)?.label || 'Club'
}

function capturedPieces(game, color) {
  const captured = []
  for (const move of game.history({ verbose: true })) {
    if (move.color === color && move.captured) captured.push(move.captured)
  }
  return captured.sort((a, b) => CAPTURE_ORDER.indexOf(a) - CAPTURE_ORDER.indexOf(b))
}

function materialAdvantage(game, color) {
  let white = 0
  let black = 0
  for (const row of game.board()) {
    for (const piece of row) {
      if (!piece) continue
      if (piece.color === 'w') white += PIECE_VALUE[piece.type]
      else black += PIECE_VALUE[piece.type]
    }
  }
  return color === 'w' ? white - black : black - white
}

function checkSquare(game) {
  if (!game.isCheck()) return null
  for (const row of game.board()) {
    for (const piece of row) {
      if (piece && piece.type === 'k' && piece.color === game.turn()) return piece.square
    }
  }
  return null
}

function gameResult(game) {
  if (game.isCheckmate()) {
    return {
      kind: 'checkmate',
      winnerColor: otherColor(game.turn()),
      subtitle: `Checkmate in ${Math.ceil(game.history().length / 2)} moves.`,
    }
  }
  if (game.isStalemate()) return { kind: 'stalemate', winnerColor: null, subtitle: 'Stalemate — there are no legal moves left.' }
  if (game.isInsufficientMaterial()) return { kind: 'material', winnerColor: null, subtitle: 'Neither side has enough material to force a mate.' }
  if (game.isThreefoldRepetition()) return { kind: 'repetition', winnerColor: null, subtitle: 'The same position appeared three times.' }
  if (game.isDrawByFiftyMoves()) return { kind: 'fifty', winnerColor: null, subtitle: 'Fifty moves passed without a capture or pawn move.' }
  if (game.isDraw()) return { kind: 'draw', winnerColor: null, subtitle: 'The game ends in a draw.' }
  return null
}

function resultTitle(result, mode, myColor, white, black) {
  if (!result.winnerColor) return result.kind === 'stalemate' ? 'Stalemate' : 'Draw'
  if (mode === 'computer') return result.winnerColor === myColor ? 'You win' : 'The engine wins'
  if (mode === 'online') return result.winnerColor === myColor ? 'You win' : 'Your opponent wins'
  return `${result.winnerColor === 'w' ? white : black} wins`
}

function moveRows(game) {
  const history = game.history()
  const rows = []
  for (let index = 0; index < history.length; index += 2) {
    rows.push({
      number: index / 2 + 1,
      white: history[index],
      black: history[index + 1] || '',
      whiteLast: index === history.length - 1,
      blackLast: index + 1 === history.length - 1,
    })
  }
  return rows
}

export default function ChessGamePage() {
  const { profile } = useAuth()
  const myName = profile?.display_name || profile?.username || 'You'
  const myId = profile?.id || ''
  const myAvatar = profile?.avatar_url || ''

  const [screen, setScreen] = useState('lobby')
  const [mode, setMode] = useState('computer')
  const [level, setLevel] = useState('club')
  const [computerSide, setComputerSide] = useState('w')
  const [game, setGame] = useState(() => new Chess(START_FEN))
  const [selected, setSelected] = useState(null)
  const [lastMove, setLastMove] = useState(null)
  const [orientation, setOrientation] = useState('w')
  const [thinking, setThinking] = useState(false)
  const [result, setResult] = useState(null)
  const [promotion, setPromotion] = useState(null)
  const [modal, setModal] = useState(null)
  const [soundOn, setSoundOn] = useState(() => {
    try {
      return localStorage.getItem('crush-counter:chess-sound') !== 'off'
    } catch {
      return true
    }
  })
  const [localWhite, setLocalWhite] = useState('')
  const [localBlack, setLocalBlack] = useState('')
  const [whiteName, setWhiteName] = useState('White')
  const [blackName, setBlackName] = useState('Black')
  const [online, setOnlineState] = useState(EMPTY_ONLINE)
  const [lobbyError, setLobbyError] = useState('')

  const gameRef = useRef(game)
  const resultRef = useRef(result)
  const promotionRef = useRef(promotion)
  const modeRef = useRef(mode)
  const levelRef = useRef(level)
  const screenRef = useRef(screen)
  const myColorRef = useRef('w')
  const myRoleRef = useRef('host')
  const whiteNameRef = useRef(whiteName)
  const blackNameRef = useRef(blackName)
  const myIdRef = useRef(myId)
  const myNameRef = useRef(myName)
  const myAvatarRef = useRef(myAvatar)
  const soundRef = useRef(soundOn)
  const onlineRef = useRef(online)
  const mountedRef = useRef(false)
  const recordPlayedRef = useRef(false)
  const lobbyChannelRef = useRef(null)
  const matchChannelRef = useRef(null)
  const matchIdRef = useRef(null)
  const opponentRef = useRef(null)
  const inviteRef = useRef(null)
  const invitedPartnersRef = useRef(new Map())
  const startedMatchRef = useRef(null)
  const moveListRef = useRef(null)

  gameRef.current = game
  resultRef.current = result
  promotionRef.current = promotion
  modeRef.current = mode
  levelRef.current = level
  screenRef.current = screen
  whiteNameRef.current = whiteName
  blackNameRef.current = blackName
  myIdRef.current = myId
  myNameRef.current = myName
  myAvatarRef.current = myAvatar
  soundRef.current = soundOn

  const setOnline = useCallback((next) => {
    const value = typeof next === 'function' ? next(onlineRef.current) : next
    onlineRef.current = value
    if (mountedRef.current) setOnlineState(value)
  }, [])

  const setPlayerNames = useCallback((white, black) => {
    whiteNameRef.current = white
    blackNameRef.current = black
    setWhiteName(white)
    setBlackName(black)
  }, [])

  function sound(kind) {
    playSound(kind, soundRef.current)
  }

  useEffect(() => {
    mountedRef.current = true
    if (!recordPlayedRef.current) {
      recordPlayedRef.current = true
      recordGamePlay('chess')
    }
    return () => {
      mountedRef.current = false
      if (inviteRef.current?.timer) clearTimeout(inviteRef.current.timer)
      const match = matchChannelRef.current
      const matchId = matchIdRef.current
      if (match && matchId && startedMatchRef.current === matchId) {
        match.send({
          type: 'broadcast',
          event: MATCH_EVENT,
          payload: { type: 'leave', matchId, userId: myIdRef.current },
        }).catch(() => {})
      }
      void stopChannel(lobbyChannelRef.current)
      void stopChannel(match)
      lobbyChannelRef.current = null
      matchChannelRef.current = null
    }
  }, [])

  useEffect(() => {
    if (moveListRef.current) moveListRef.current.scrollTop = moveListRef.current.scrollHeight
  }, [game])

  // Entering a new board or returning to the lobby should start at the top
  // instead of leaving the focused button halfway down the new layout.
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [screen])

  // The house engine plays whichever color the player did not take.
  useEffect(() => {
    if (screen !== 'playing' || mode !== 'computer' || resultRef.current) return undefined
    const engineColor = otherColor(myColorRef.current)
    if (game.turn() !== engineColor) {
      setThinking(false)
      return undefined
    }

    let cancelled = false
    setThinking(true)
    const timer = window.setTimeout(() => {
      if (cancelled || resultRef.current) {
        setThinking(false)
        return
      }
      const current = gameRef.current
      if (current.turn() !== engineColor || modeRef.current !== 'computer') {
        setThinking(false)
        return
      }

      const move = chooseMove(current.fen(), levelRef.current)
      if (!move || cancelled) {
        setThinking(false)
        return
      }

      const next = cloneGame(current)
      let made = null
      try {
        made = next.move(move)
      } catch {
        setThinking(false)
        return
      }
      if (cancelled) return

      setThinking(false)
      gameRef.current = next
      setGame(next)
      setSelected(null)
      setLastMove({ from: made.from, to: made.to })
      sound(made.captured ? 'capture' : 'move')
      if (next.isGameOver()) finishGame(next)
      else if (next.isCheck()) sound('check')
    }, 320)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, mode, screen])

  async function stopChannel(channel) {
    if (!channel) return
    try {
      await channel.untrack()
    } catch {
      // The channel may already be closed.
    }
    try {
      await supabase.removeChannel(channel)
    } catch {
      try {
        await channel.unsubscribe()
      } catch {
        // Nothing left to clean up.
      }
    }
  }

  async function stopLobbyChannel() {
    const channel = lobbyChannelRef.current
    lobbyChannelRef.current = null
    await stopChannel(channel)
  }

  async function cleanupOnline({ notify = false } = {}) {
    const match = matchChannelRef.current
    const matchId = matchIdRef.current
    if (notify && match && matchId && startedMatchRef.current === matchId) {
      try {
        await match.send({
          type: 'broadcast',
          event: MATCH_EVENT,
          payload: { type: 'leave', matchId, userId: myIdRef.current },
        })
      } catch {
        // Leaving should never trap the player on the page.
      }
    }

    if (inviteRef.current?.timer) clearTimeout(inviteRef.current.timer)
    inviteRef.current = null
    const lobby = lobbyChannelRef.current
    lobbyChannelRef.current = null
    matchChannelRef.current = null
    matchIdRef.current = null
    opponentRef.current = null
    startedMatchRef.current = null
    await Promise.all([stopChannel(lobby), stopChannel(match)])
    setOnline(EMPTY_ONLINE)
  }

  async function findOpponent() {
    if (!myIdRef.current) {
      setLobbyError('Sign in to take a seat at the online table.')
      return
    }

    await cleanupOnline({ notify: true })
    invitedPartnersRef.current.clear()
    setLobbyError('')
    setOnline({ phase: 'searching', opponent: null, color: 'w', matchId: null })

    const channel = supabase.channel(LOBBY_CHANNEL, { config: { presence: { key: myIdRef.current } } })
    lobbyChannelRef.current = channel

    channel
      .on('presence', { event: 'sync' }, () => {
        tryMatch(channel)
      })
      .on('broadcast', { event: LOBBY_EVENT }, ({ payload }) => {
        handleLobbyEvent(payload)
      })

    try {
      const status = await channel.subscribe(async (subscriptionStatus) => {
        if (subscriptionStatus === 'SUBSCRIBED') {
          await channel.track({
            user_id: myIdRef.current,
            username: profile?.username || myNameRef.current,
            display_name: myNameRef.current,
            avatar_url: myAvatarRef.current,
            status: 'searching',
            joined_at: Date.now(),
          })
        }
      })
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        setLobbyError('Could not reach the chess lobby. Try again in a moment.')
        await cleanupOnline()
      }
    } catch {
      setLobbyError('Could not reach the chess lobby. Try again in a moment.')
      await cleanupOnline()
    }
  }

  function tryMatch(channel) {
    if (onlineRef.current.phase !== 'searching' || matchIdRef.current) return
    if (lobbyChannelRef.current !== channel) return

    const byId = new Map()
    for (const player of Object.values(channel.presenceState()).flat()) {
      if (player?.status === 'searching' && player.user_id) byId.set(player.user_id, player)
    }
    byId.set(myIdRef.current, { user_id: myIdRef.current, username: profile?.username || myNameRef.current })

    const sorted = [...byId.values()].sort((a, b) => a.user_id.localeCompare(b.user_id))
    const index = sorted.findIndex((player) => player.user_id === myIdRef.current)
    if (index < 0) return
    const partner = sorted[index % 2 === 0 ? index + 1 : index - 1]
    if (!partner || partner.user_id === myIdRef.current) return
    if (partner && partner.user_id !== myIdRef.current && myIdRef.current.localeCompare(partner.user_id) < 0) {
      void invitePartner(channel, partner)
    }
  }

  async function invitePartner(channel, partner) {
    if (matchIdRef.current) return
    const lastInvite = invitedPartnersRef.current.get(partner.user_id)
    if (lastInvite && Date.now() - lastInvite < 9000) return
    invitedPartnersRef.current.set(partner.user_id, Date.now())

    const matchId = `${myIdRef.current}-${partner.user_id}-${Date.now().toString(36)}`
    matchIdRef.current = matchId
    opponentRef.current = partner
    myColorRef.current = 'w'
    myRoleRef.current = 'host'
    setOnline({ phase: 'starting', opponent: partner, color: 'w', matchId })

    const matchChannel = supabase.channel(`chess-match:${matchId}`, { config: { presence: { key: myIdRef.current } } })
    matchChannel.on('broadcast', { event: MATCH_EVENT }, ({ payload }) => {
      handleMatchEvent(payload, { matchId, isHost: true })
    })
    matchChannelRef.current = matchChannel

    try {
      const status = await matchChannel.subscribe(async (subscriptionStatus) => {
        if (subscriptionStatus === 'SUBSCRIBED') {
          await matchChannel.track({ user_id: myIdRef.current, role: 'host' })
        }
      })
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        setLobbyError('Could not open a private table. Searching again…')
        setOnline({ phase: 'searching', opponent: null, color: 'w', matchId: null })
        matchIdRef.current = null
        matchChannelRef.current = null
        await stopChannel(matchChannel)
        return
      }

      inviteRef.current = {
        matchId,
        partner,
        timer: window.setTimeout(() => handleInviteTimeout(matchId), 7000),
      }

      await channel.send({
        type: 'broadcast',
        event: LOBBY_EVENT,
        payload: {
          type: 'invite',
          matchId,
          hostId: myIdRef.current,
          guestId: partner.user_id,
          hostName: myNameRef.current,
          hostUsername: profile?.username || myNameRef.current,
          hostAvatar: myAvatarRef.current,
          guestName: partner.display_name || partner.username || 'Guest',
          guestAvatar: partner.avatar_url || '',
        },
      })
    } catch {
      handleInviteTimeout(matchId)
    }
  }

  function handleInviteTimeout(matchId) {
    if (matchIdRef.current !== matchId) return
    const invite = inviteRef.current
    if (invite?.timer) clearTimeout(invite.timer)
    inviteRef.current = null
    matchIdRef.current = null
    startedMatchRef.current = null
    opponentRef.current = null
    const channel = matchChannelRef.current
    matchChannelRef.current = null
    void stopChannel(channel)
    if (mountedRef.current) {
      setLobbyError('No answer from that table. Looking for another opponent…')
      setOnline({ phase: 'searching', opponent: null, color: 'w', matchId: null })
      const lobby = lobbyChannelRef.current
      if (lobby) {
        lobby.track({
          user_id: myIdRef.current,
          username: profile?.username || myNameRef.current,
          display_name: myNameRef.current,
          avatar_url: myAvatarRef.current,
          status: 'searching',
          joined_at: Date.now(),
        }).catch(() => {})
      }
    }
  }

  function handleLobbyEvent(payload) {
    if (!payload) return

    if (payload.type === 'invite') {
      if (payload.guestId !== myIdRef.current) return
      if (onlineRef.current.phase !== 'searching' || matchIdRef.current) return
      void acceptInvite(payload)
      return
    }

    if (payload.type === 'accept') {
      const invite = inviteRef.current
      if (!invite || payload.matchId !== invite.matchId) return
      if (payload.guestId !== invite.partner.user_id) return
      void startHostedMatch(invite)
    }
  }

  async function acceptInvite(payload) {
    if (matchIdRef.current || onlineRef.current.phase !== 'searching') return

    const matchId = payload.matchId
    matchIdRef.current = matchId
    myColorRef.current = 'b'
    myRoleRef.current = 'guest'
    const host = {
      user_id: payload.hostId,
      username: payload.hostUsername,
      display_name: payload.hostName,
      avatar_url: payload.hostAvatar,
    }
    opponentRef.current = host
    setOnline({ phase: 'starting', opponent: host, color: 'b', matchId })

    const matchChannel = supabase.channel(`chess-match:${matchId}`, { config: { presence: { key: myIdRef.current } } })
    matchChannel.on('broadcast', { event: MATCH_EVENT }, ({ payload: eventPayload }) => {
      handleMatchEvent(eventPayload, { matchId, isHost: false })
    })
    matchChannelRef.current = matchChannel

    try {
      const status = await matchChannel.subscribe(async (subscriptionStatus) => {
        if (subscriptionStatus === 'SUBSCRIBED') {
          await matchChannel.track({ user_id: myIdRef.current, role: 'guest' })
        }
      })
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') throw new Error('match channel failed')

      const lobby = lobbyChannelRef.current
      if (lobby) {
        await lobby.send({
          type: 'broadcast',
          event: LOBBY_EVENT,
          payload: { type: 'accept', matchId, guestId: myIdRef.current, guestName: myNameRef.current },
        })
      }
      if (!mountedRef.current) return
      startOnlineGame({ color: 'b', opponent: host, matchId, role: 'guest' })
      await stopLobbyChannel()
    } catch {
      setLobbyError('The private table could not be opened. Looking again…')
      setOnline({ phase: 'searching', opponent: null, color: 'w', matchId: null })
      matchIdRef.current = null
      matchChannelRef.current = null
      await stopChannel(matchChannel)
    }
  }

  async function startHostedMatch(invite) {
    if (matchIdRef.current !== invite.matchId) return
    if (invite.timer) clearTimeout(invite.timer)
    inviteRef.current = null
    await stopLobbyChannel()

    const guest = invite.partner
    const guestName = guest.display_name || guest.username || 'Guest'
    if (!mountedRef.current) return
    startOnlineGame({ color: 'w', opponent: guest, matchId: invite.matchId, role: 'host' })
    sendMatch({
      type: 'start',
      matchId: invite.matchId,
      hostName: myNameRef.current,
      guestName,
      hostAvatar: myAvatarRef.current,
      guestAvatar: guest.avatar_url || '',
    })
  }

  function startOnlineGame({ color, opponent, matchId, role }) {
    if (startedMatchRef.current === matchId) return
    startedMatchRef.current = matchId
    myColorRef.current = color
    myRoleRef.current = role
    const opponentName = opponent.display_name || opponent.username || 'Opponent'
    if (color === 'w') setPlayerNames(myNameRef.current, opponentName)
    else setPlayerNames(opponentName, myNameRef.current)

    beginGame({ mode: 'online', color })
    setOnline({ phase: 'playing', opponent, color, matchId })
    sound('start')
  }

  function sendMatch(payload) {
    const channel = matchChannelRef.current
    const matchId = matchIdRef.current
    if (!channel || !matchId) return
    channel.send({ type: 'broadcast', event: MATCH_EVENT, payload: { ...payload, matchId } }).catch(() => {})
  }

  function handleMatchEvent(payload, meta) {
    if (!payload || payload.matchId !== meta.matchId) return
    if (matchIdRef.current !== meta.matchId) return
    const myRole = meta.isHost ? 'host' : 'guest'

    if (payload.type === 'start') {
      if (meta.isHost) return
      const opponent = opponentRef.current
      if (opponent && startedMatchRef.current !== meta.matchId) {
        startOnlineGame({ color: 'b', opponent, matchId: meta.matchId, role: 'guest' })
      }
      return
    }

    if (payload.type === 'move') {
      if (payload.by === myRole) return
      if (startedMatchRef.current !== meta.matchId) return
      receiveOnlineMove(payload)
      return
    }

    if (payload.type === 'resign') {
      if (payload.userId === myIdRef.current || startedMatchRef.current !== meta.matchId) return
      finishGame(gameRef.current, {
        kind: 'resign',
        winnerColor: myColorRef.current,
        subtitle: 'Your opponent resigned the match.',
      })
      return
    }

    if (payload.type === 'leave') {
      if (payload.userId === myIdRef.current || startedMatchRef.current !== meta.matchId) return
      finishGame(gameRef.current, {
        kind: 'walkover',
        winnerColor: myColorRef.current,
        subtitle: 'Your opponent left the table.',
      })
    }
  }

  function receiveOnlineMove(payload) {
    if (resultRef.current || startedMatchRef.current !== matchIdRef.current) return
    const current = gameRef.current
    if (current.turn() === myColorRef.current) return

    const next = cloneGame(current)
    let made = null
    try {
      made = next.move({ from: payload.from, to: payload.to, promotion: payload.promotion })
    } catch {
      if (payload.pgn) {
        const recovered = new Chess()
        try {
          recovered.loadPgn(payload.pgn)
          const last = recovered.history({ verbose: true }).slice(-1)[0]
          gameRef.current = recovered
          setGame(recovered)
          setSelected(null)
          setLastMove({ from: payload.from, to: payload.to })
          sound(last?.captured ? 'capture' : 'move')
          if (recovered.isGameOver()) finishGame(recovered)
          else if (recovered.isCheck()) sound('check')
          return
        } catch {
          return
        }
      }
      if (payload.fen) {
        try {
          next.load(payload.fen)
          made = { from: payload.from, to: payload.to, captured: undefined }
        } catch {
          return
        }
      } else {
        return
      }
    }
    if (!made) return

    gameRef.current = next
    setGame(next)
    setSelected(null)
    setLastMove({ from: payload.from, to: payload.to })
    sound(made.captured ? 'capture' : 'move')
    if (next.isGameOver()) finishGame(next)
    else if (next.isCheck()) sound('check')
  }

  async function leaveOnlineMatch({ notify = true } = {}) {
    if (notify) {
      const match = matchChannelRef.current
      const matchId = matchIdRef.current
      if (match && matchId && startedMatchRef.current === matchId) {
        try {
          await match.send({
            type: 'broadcast',
            event: MATCH_EVENT,
            payload: { type: 'leave', matchId, userId: myIdRef.current },
          })
        } catch {
          // The opponent will notice through the board going quiet.
        }
      }
    }
    await cleanupOnline()
    startedMatchRef.current = null
    setModal(null)
    setResult(null)
    resultRef.current = null
    setSelected(null)
    setLastMove(null)
    setThinking(false)
    setPromotion(null)
    promotionRef.current = null
    const fresh = new Chess(START_FEN)
    gameRef.current = fresh
    setGame(fresh)
    screenRef.current = 'lobby'
    setScreen('lobby')
  }

  async function cancelSearch() {
    await cleanupOnline()
    setLobbyError('')
  }

  function beginGame({ mode: nextMode, color = 'w' }) {
    const fresh = new Chess(START_FEN)
    gameRef.current = fresh
    setGame(fresh)
    setSelected(null)
    setLastMove(null)
    setPromotion(null)
    promotionRef.current = null
    setThinking(false)
    setResult(null)
    resultRef.current = null
    setModal(null)
    modeRef.current = nextMode
    setMode(nextMode)
    myColorRef.current = color
    setOrientation(color)
    screenRef.current = 'playing'
    setScreen('playing')
  }

  function startComputerGame(nextLevel = levelRef.current, side = computerSide) {
    const chosen = LEVELS.some((item) => item.id === nextLevel) ? nextLevel : 'club'
    const chosenSide = side === 'b' ? 'b' : 'w'
    const engineName = `Engine · ${levelLabel(chosen)}`
    levelRef.current = chosen
    setLevel(chosen)
    setComputerSide(chosenSide)
    if (chosenSide === 'w') setPlayerNames(myNameRef.current, engineName)
    else setPlayerNames(engineName, myNameRef.current)
    beginGame({ mode: 'computer', color: chosenSide })
    sound('start')
  }

  function startLocalGame() {
    const white = localWhite.trim() || myNameRef.current
    const black = localBlack.trim() || 'Player 2'
    setPlayerNames(white, black)
    beginGame({ mode: 'local', color: 'w' })
    sound('start')
  }

  function restartCurrentMatch() {
    if (modeRef.current === 'online') return
    if (modeRef.current === 'computer') {
      startComputerGame(levelRef.current, computerSide)
      return
    }
    beginGame({ mode: 'local', color: 'w' })
    sound('start')
  }

  function canMove() {
    if (screenRef.current !== 'playing' || resultRef.current || promotionRef.current) return false
    const current = gameRef.current
    if (modeRef.current === 'computer' || modeRef.current === 'online') {
      return current.turn() === myColorRef.current
    }
    return true
  }

  function handleSquareClick(square) {
    if (!canMove()) return
    const current = gameRef.current
    const piece = current.get(square)

    if (selected) {
      if (piece && piece.color === current.turn()) {
        setSelected(square === selected ? null : square)
        return
      }
      const target = current.moves({ square: selected, verbose: true }).find((move) => move.to === square)
      if (target) {
        if (target.promotion) {
          const pending = { from: selected, to: square, color: current.turn() }
          promotionRef.current = pending
          setPromotion(pending)
          setSelected(null)
          return
        }
        makeMove({ from: selected, to: square })
        return
      }
      setSelected(null)
      return
    }

    if (piece && piece.color === current.turn()) setSelected(square)
  }

  function makeMove(move) {
    if (!canMove()) return
    const current = gameRef.current
    const next = cloneGame(current)
    let made = null
    try {
      made = next.move(move)
    } catch {
      return
    }

    gameRef.current = next
    setGame(next)
    setSelected(null)
    setPromotion(null)
    promotionRef.current = null
    setLastMove({ from: made.from, to: made.to })
    sound(made.captured ? 'capture' : 'move')

    if (modeRef.current === 'online' && made.color === myColorRef.current) {
      sendMatch({
        type: 'move',
        by: myRoleRef.current,
        from: made.from,
        to: made.to,
        promotion: made.promotion,
        fen: next.fen(),
        pgn: next.pgn(),
      })
    }

    if (next.isGameOver()) finishGame(next)
    else if (next.isCheck()) sound('check')
  }

  function choosePromotion(type) {
    const pending = promotionRef.current
    if (!pending) return
    promotionRef.current = null
    setPromotion(null)
    makeMove({ from: pending.from, to: pending.to, promotion: type })
  }

  function finishGame(completedGame, override = null) {
    if (resultRef.current) return
    const parsed = override || gameResult(completedGame)
    if (!parsed) return

    const white = whiteNameRef.current || 'White'
    const black = blackNameRef.current || 'Black'
    const modeNow = modeRef.current
    const myColor = myColorRef.current
    const title = resultTitle(parsed, modeNow, myColor, white, black)
    const snapshot = {
      ...parsed,
      title,
      white,
      black,
      moved: Math.ceil(completedGame.history().length / 2),
      myColor,
      mode: modeNow,
      tone: !parsed.winnerColor
        ? 'draw'
        : modeNow === 'local'
          ? 'win'
          : parsed.winnerColor === myColor
            ? 'win'
            : 'loss',
    }

    resultRef.current = snapshot
    setResult(snapshot)
    setThinking(false)
    setSelected(null)
    setPromotion(null)
    promotionRef.current = null
    setModal({ type: 'result' })

    // Only decisive games earn a line on the ladder, and the house engine
    // never takes a seat on the players' board.
    const engineWon = modeNow === 'computer' && parsed.winnerColor !== myColor
    if (parsed.winnerColor && !engineWon) {
      const winnerName = parsed.winnerColor === 'w' ? white : black
      recordGameScore('chess', winnerName, 1)
    }

    if (modeNow === 'local') sound(parsed.winnerColor ? 'win' : 'draw')
    else sound(!parsed.winnerColor ? 'draw' : parsed.winnerColor === myColor ? 'win' : 'lose')
  }

  function undoTurn() {
    if (modeRef.current === 'online' || thinking || promotionRef.current || resultRef.current) return
    const current = gameRef.current
    if (!current.history().length) return

    const plies = modeRef.current === 'computer' && current.turn() === myColorRef.current ? 2 : 1
    if (modeRef.current === 'computer' && current.turn() === myColorRef.current && current.history().length < 2) return
    const next = cloneGame(current)
    for (let index = 0; index < Math.min(plies, next.history().length); index += 1) next.undo()
    const previous = next.history({ verbose: true }).slice(-1)[0]

    gameRef.current = next
    setGame(next)
    setSelected(null)
    setLastMove(previous ? { from: previous.from, to: previous.to } : null)
    setThinking(false)
    setResult(null)
    resultRef.current = null
    setModal(null)
    sound('move')
  }

  function askResign() {
    if (resultRef.current) return
    setModal({ type: 'confirm', action: 'resign' })
  }

  function confirmResign() {
    setModal(null)
    const current = gameRef.current
    if (resultRef.current) return
    const modeNow = modeRef.current
    const loserColor = modeNow === 'local' ? current.turn() : myColorRef.current
    const winnerColor = otherColor(loserColor)
    if (modeNow === 'online') sendMatch({ type: 'resign', userId: myIdRef.current })
    const loserName = loserColor === 'w' ? whiteNameRef.current : blackNameRef.current
    finishGame(current, {
      kind: 'resign',
      winnerColor,
      subtitle: modeNow === 'online' ? 'You resigned the match.' : `${loserName} resigned.`,
    })
  }

  function confirmRestart() {
    setModal(null)
    restartCurrentMatch()
  }

  async function confirmLeave() {
    setModal(null)
    await leaveOnlineMatch({ notify: true })
  }

  async function backToLobby() {
    if (modeRef.current === 'online') {
      await leaveOnlineMatch({ notify: true })
      return
    }
    screenRef.current = 'lobby'
    setScreen('lobby')
    setModal(null)
    setResult(null)
    resultRef.current = null
    setSelected(null)
    setThinking(false)
  }

  async function handleRematch() {
    setModal(null)
    if (modeRef.current === 'online') {
      await leaveOnlineMatch({ notify: true })
      await findOpponent()
      return
    }
    restartCurrentMatch()
  }

  function flipBoard() {
    setOrientation((current) => (current === 'w' ? 'b' : 'w'))
  }

  function toggleSound() {
    const next = !soundOn
    setSoundOn(next)
    soundRef.current = next
    try {
      localStorage.setItem('crush-counter:chess-sound', next ? 'on' : 'off')
    } catch {
      // A missing preference is harmless.
    }
    if (next) sound('move')
  }

  function playerFor(color) {
    const isComputer = mode === 'computer'
    const isLocal = mode === 'local'
    const isMine = isLocal ? color === 'w' : color === myColorRef.current
    const opponent = online.opponent
    const opponentName = opponent?.display_name || opponent?.username || 'Opponent'

    if (isComputer) {
      if (isMine) {
        return {
          name: myName,
          subtitle: `You · ${color === 'w' ? 'White' : 'Black'}`,
          avatar: myAvatar,
          isMe: true,
        }
      }
      return {
        name: `Engine · ${levelLabel(level)}`,
        subtitle: `House engine · ${color === 'w' ? 'White' : 'Black'}`,
        avatar: '',
        isMe: false,
      }
    }

    if (isLocal) {
      return {
        name: color === 'w' ? whiteName : blackName,
        subtitle: color === 'w' ? 'White pieces' : 'Black pieces',
        avatar: '',
        isMe: false,
      }
    }

    return {
      name: color === 'w' ? whiteName : blackName,
      subtitle: `${color === 'w' ? 'White' : 'Black'} · ${isMine ? 'You' : 'Opponent'}`,
      avatar: isMine ? myAvatar : opponent?.avatar_url || '',
      isMe: isMine,
    }
  }

  const plays = getGamePlayCount('chess')
  const leaderboard = getGameLeaderboard('chess')
  const ladderByName = new Map()
  for (const entry of leaderboard) {
    if (entry.score <= 0) continue
    const current = ladderByName.get(entry.playerName) || { playerName: entry.playerName, wins: 0 }
    current.wins += 1
    ladderByName.set(entry.playerName, current)
  }
  const ladder = [...ladderByName.values()].sort((a, b) => b.wins - a.wins).slice(0, 5)
  const ladderWins = leaderboard.reduce((total, entry) => total + (entry.score > 0 ? 1 : 0), 0)
  const rows = moveRows(game)
  const history = game.history()
  const inCheck = game.isCheck()
  const checkedKing = checkSquare(game)
  const interactive = canMove()
  const displayFiles = orientation === 'w' ? FILES : [...FILES].reverse()
  const displayRanks = orientation === 'w' ? [8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8]
  const topColor = orientation === 'w' ? 'b' : 'w'
  const bottomColor = orientation
  const topPlayer = playerFor(topColor)
  const bottomPlayer = playerFor(bottomColor)
  const topCaptured = useMemo(() => capturedPieces(game, topColor), [game, topColor])
  const bottomCaptured = useMemo(() => capturedPieces(game, bottomColor), [game, bottomColor])
  const topMaterial = useMemo(() => materialAdvantage(game, topColor), [game, topColor])
  const bottomMaterial = useMemo(() => materialAdvantage(game, bottomColor), [game, bottomColor])
  const targets = useMemo(() => {
    const map = new Map()
    if (!selected) return map
    for (const move of game.moves({ square: selected, verbose: true })) {
      if (!map.has(move.to)) map.set(move.to, move)
    }
    return map
  }, [game, selected])

  let headline = ''
  let detail = ''
  let statusTone = 'live'
  if (result) {
    headline = result.title
    detail = result.subtitle
    statusTone = result.tone
  } else if (thinking) {
    headline = 'The engine is thinking'
    detail = 'Weighing the position. Give it a heartbeat.'
    statusTone = 'thinking'
  } else if (mode === 'online') {
    const mine = game.turn() === myColorRef.current
    const opponentName = online.opponent?.display_name || online.opponent?.username || 'Opponent'
    headline = mine ? 'Your move' : `${opponentName} is thinking`
    detail = inCheck
      ? mine
        ? 'You are in check — find the king a safe square.'
        : 'Their king is under pressure.'
      : mine
        ? 'Choose a piece, then a destination.'
        : 'The board will update the moment they move.'
    if (inCheck) statusTone = 'check'
    if (online.phase === 'starting') {
      headline = 'Setting the table'
      detail = 'A private board is opening for you both.'
      statusTone = 'thinking'
    }
  } else if (mode === 'computer') {
    const mine = game.turn() === myColorRef.current
    headline = mine ? 'Your move' : 'The engine is thinking'
    detail = mine
      ? inCheck
        ? 'You are in check — defend the king.'
        : 'The house is waiting on your move.'
      : 'Your opponent is choosing a reply.'
    if (inCheck) statusTone = 'check'
  } else {
    const side = game.turn() === 'w' ? 'White' : 'Black'
    headline = `${side} to move`
    detail = inCheck ? `${side} is in check.` : 'Pass the board when your move is done.'
    if (inCheck) statusTone = 'check'
  }

  const modeLabelText = mode === 'computer'
    ? `Engine · ${levelLabel(level)}`
    : mode === 'local'
      ? 'Local duel'
      : 'Online duel'

  const newGameLabel = mode === 'online' ? 'Leave table' : 'Restart'
  const confirmCopy = modal?.type === 'confirm'
    ? modal.action === 'resign'
      ? {
          title: 'Resign this match?',
          body: 'The game ends immediately and counts as a loss on the club ladder.',
          confirm: 'Resign',
          onConfirm: confirmResign,
        }
      : modal.action === 'leave'
        ? {
            title: 'Leave the table?',
            body: 'Your opponent will be told you left. This game will end here.',
            confirm: 'Leave',
            onConfirm: confirmLeave,
          }
        : {
            title: 'Start the board over?',
            body: 'The moves on this board will be cleared. Your ladder result stays.',
            confirm: 'Restart',
            onConfirm: confirmRestart,
          }
    : null

  return (
    <div className={`chess-room ${screen === 'playing' ? 'chess-room--game' : ''}`}>
      <div className="chess-atmosphere" aria-hidden="true">
        <span className="chess-glow chess-glow--one" />
        <span className="chess-glow chess-glow--two" />
        <span className="chess-glow chess-glow--three" />
        <span className="chess-grain" />
      </div>

      <div className="chess-inner">
        {screen === 'lobby' ? (
          <>
            <header className="chess-hero">
              <Link to="/games" className="chess-back">
                <span aria-hidden="true">←</span> Games hall
              </Link>

              <div className="chess-hero-grid">
                <div className="chess-hero-copy">
                  <p className="chess-eyebrow">
                    <span className="chess-eyebrow-dot" aria-hidden="true" />
                    Chess Club · The grand table
                  </p>
                  <h1 className="chess-title">
                    Play the <em>long game.</em>
                  </h1>
                  <p className="chess-lede">
                    A quiet board, a worthy rival, and no clock rushing the thought. Take on the
                    house engine, pass the board to a friend, or meet someone new across the
                    midnight lobby.
                  </p>
                  <div className="chess-hero-badges">
                    <span><b>{plays}</b> runs logged</span>
                    <span><b>{ladderWins}</b> ladder wins</span>
                    <span><b>3</b> ways to play</span>
                  </div>
                </div>

                <div className="chess-hero-art" aria-hidden="true">
                  <span className="chess-hero-ring chess-hero-ring--one" />
                  <span className="chess-hero-ring chess-hero-ring--two" />
                  <span className="chess-hero-medallion">
                    <ChessPiece type="n" color="w" />
                  </span>
                  <span className="chess-hero-float chess-hero-float--one"><ChessPiece type="q" color="b" /></span>
                  <span className="chess-hero-float chess-hero-float--two"><ChessPiece type="p" color="w" /></span>
                  <span className="chess-hero-plaque">Done in 64 squares</span>
                </div>
              </div>
            </header>

            <div className="chess-lobby-grid">
              <section className="chess-modes" aria-label="Choose a chess table">
                <article className="chess-mode chess-mode--engine" style={{ '--card-index': 0 }}>
                  <div className="chess-mode-head">
                    <span className="chess-mode-index">01</span>
                    <span className="chess-mode-label">Solo table</span>
                  </div>
                  <span className="chess-mode-art"><ChessPiece type="n" color="w" /></span>
                  <h2>Challenge the engine</h2>
                  <p>Three levels of house opponent, from a gentle sparring partner to the club champion.</p>
                  <div className="chess-levels" role="group" aria-label="Engine difficulty">
                    {LEVELS.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          levelRef.current = item.id
                          setLevel(item.id)
                        }}
                        className={level === item.id ? 'is-active' : ''}
                        aria-pressed={level === item.id}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                  <p className="chess-mode-note">{LEVELS.find((item) => item.id === level)?.blurb}</p>
                  <div className="chess-sides" role="group" aria-label="Choose your side">
                    <span>Play as</span>
                    {[{ id: 'w', label: 'White' }, { id: 'b', label: 'Black' }].map((side) => (
                      <button
                        key={side.id}
                        type="button"
                        onClick={() => setComputerSide(side.id)}
                        className={computerSide === side.id ? 'is-active' : ''}
                        aria-pressed={computerSide === side.id}
                      >
                        <span className={`chess-side-pip chess-side-pip--${side.id}`} aria-hidden="true" />
                        {side.label}
                      </button>
                    ))}
                  </div>
                  <button type="button" className="chess-cta" onClick={() => startComputerGame(levelRef.current, computerSide)}>
                    Take the {computerSide === 'b' ? 'black' : 'white'} pieces <ArrowIcon />
                  </button>
                </article>

                <article className="chess-mode chess-mode--local" style={{ '--card-index': 1 }}>
                  <div className="chess-mode-head">
                    <span className="chess-mode-index">02</span>
                    <span className="chess-mode-label">Shared table</span>
                  </div>
                  <span className="chess-mode-art"><UsersIcon /></span>
                  <h2>Pass &amp; play</h2>
                  <p>One device, two minds. Set both names and hand the board back and forth.</p>
                  <div className="chess-name-row">
                    <label>
                      <span>White</span>
                      <input
                        value={localWhite}
                        onChange={(event) => setLocalWhite(event.target.value)}
                        placeholder={myName}
                        maxLength={18}
                      />
                    </label>
                    <label>
                      <span>Black</span>
                      <input
                        value={localBlack}
                        onChange={(event) => setLocalBlack(event.target.value)}
                        placeholder="Player 2"
                        maxLength={18}
                      />
                    </label>
                  </div>
                  <button type="button" className="chess-cta" onClick={startLocalGame}>
                    Set the board <ArrowIcon />
                  </button>
                </article>

                <article className={`chess-mode chess-mode--online ${online.phase !== 'idle' ? 'is-live' : ''}`} style={{ '--card-index': 2 }}>
                  <div className="chess-mode-head">
                    <span className="chess-mode-index">03</span>
                    <span className="chess-mode-label">
                      <span className={`chess-live-dot ${online.phase !== 'idle' ? 'is-live' : ''}`} aria-hidden="true" />
                      Live table
                    </span>
                  </div>
                  <span className="chess-mode-art"><GlobeIcon /></span>
                  <h2>Online duel</h2>
                  <p>Meet another player in the lobby. The lower seat takes White; the board stays casual and unhurried.</p>

                  {online.phase === 'idle' && (
                    <button type="button" className="chess-cta" onClick={() => void findOpponent()}>
                      Find an opponent <ArrowIcon />
                    </button>
                  )}

                  {(online.phase === 'searching' || online.phase === 'starting') && (
                    <div className="chess-radar">
                      <span className="chess-radar-disc" aria-hidden="true">
                        <span />
                        <span />
                        <span />
                        <i />
                      </span>
                      <div>
                        <b>{online.phase === 'searching' ? 'Scanning the lobby…' : 'Setting the table'}</b>
                        <p>
                          {online.phase === 'searching'
                            ? 'Keep this page open while another player finds the board.'
                            : `Matched with @${online.opponent?.username || online.opponent?.display_name || 'opponent'}. Shuffling the pieces…`}
                        </p>
                      </div>
                      {online.phase === 'searching' && (
                        <button type="button" className="chess-ghost chess-ghost--small" onClick={() => void cancelSearch()}>
                          Leave queue
                        </button>
                      )}
                    </div>
                  )}

                  {lobbyError && <p className="chess-error" role="status">{lobbyError}</p>}
                </article>
              </section>

              <aside className="chess-rail">
                <section className="chess-rail-card">
                  <div className="chess-rail-head">
                    <h3>Club ladder</h3>
                    <span>Local ledger</span>
                  </div>
                  {ladder.length ? (
                    <ol className="chess-ladder">
                      {ladder.map((entry, index) => (
                        <li key={entry.playerName}>
                          <span className={`chess-ladder-rank ${index === 0 ? 'is-first' : ''}`}>{index + 1}</span>
                          <span className="chess-ladder-name">{entry.playerName}</span>
                          <span className="chess-ladder-tag">
                            {entry.wins}
                            <small>{entry.wins === 1 ? 'win' : 'wins'}</small>
                          </span>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="chess-empty">
                      The ledger is empty. Finish a match and the first name gets inked in.
                    </p>
                  )}
                </section>

                <section className="chess-rail-card chess-rail-card--rules">
                  <div className="chess-rail-head">
                    <h3>House rules</h3>
                    <span>Casual</span>
                  </div>
                  <ul className="chess-rules">
                    <li><span>01</span>Tap a piece, then a lit square. Dots are moves, rings are captures.</li>
                    <li><span>02</span>Checkmate wins. Stalemate, repetition, and bare kings are draws.</li>
                    <li><span>03</span>Online seats are decided by table order — lower seat is White.</li>
                    <li><span>04</span>The ladder remembers winners on this device.</li>
                  </ul>
                </section>
              </aside>
            </div>
          </>
        ) : (
          <>
            <header className="chess-game-head">
              <button type="button" className="chess-back" onClick={() => void backToLobby()}>
                <span aria-hidden="true">←</span> Lobby
              </button>
              <div className="chess-match-label">
                <span className={`chess-live-dot ${mode === 'online' ? 'is-live' : ''}`} aria-hidden="true" />
                <span>{modeLabelText}</span>
                {mode === 'online' && matchIdRef.current && (
                  <span className="chess-room-code">Room {matchIdRef.current.slice(-4).toUpperCase()}</span>
                )}
              </div>
              <button
                type="button"
                className="chess-icon-btn"
                onClick={toggleSound}
                aria-label={soundOn ? 'Mute chess sounds' : 'Enable chess sounds'}
                title={soundOn ? 'Mute sounds' : 'Enable sounds'}
              >
                {soundOn ? <VolumeIcon /> : <MuteIcon />}
              </button>
            </header>

            <div className="chess-game-grid">
              <section className="chess-stage" aria-label="Chess board">
                <PlayerStrip
                  player={topPlayer}
                  color={topColor}
                  active={!result && game.turn() === topColor}
                  captured={topCaptured}
                  material={topMaterial}
                />

                <div className="chess-board-shell">
                  <div
                    className={`chess-board chess-board--${orientation === 'w' ? 'white' : 'black'}`}
                    aria-label={`Chess board. ${game.turn() === 'w' ? 'White' : 'Black'} to move.`}
                  >
                    {displayRanks.flatMap((rank, rankIndex) =>
                      displayFiles.map((file, fileIndex) => {
                        const square = `${file}${rank}`
                        const piece = game.get(square)
                        const fileIndexFromA = FILES.indexOf(file)
                        const isLight = (fileIndexFromA + rank) % 2 === 0
                        const target = targets.get(square)
                        const isCapture = Boolean(target?.captured)
                        const canPick = interactive && piece?.color === game.turn()
                        const classes = [
                          'chess-square',
                          isLight ? 'is-light' : 'is-dark',
                          selected === square ? 'is-selected' : '',
                          lastMove && (lastMove.from === square || lastMove.to === square) ? 'is-last' : '',
                          checkedKing === square ? 'is-check' : '',
                          target ? 'is-target' : '',
                          isCapture ? 'is-capture' : '',
                          canPick ? 'is-pickable' : '',
                        ].filter(Boolean).join(' ')

                        return (
                          <button
                            key={square}
                            type="button"
                            className={classes}
                            onClick={() => handleSquareClick(square)}
                            aria-label={`${square}${piece ? `, ${piece.color === 'w' ? 'white' : 'black'} ${PIECE_LABEL[piece.type]}` : ''}${target ? ', legal move' : ''}`}
                          >
                            {rankIndex === 7 && <span className="chess-coord chess-coord--file">{file}</span>}
                            {fileIndex === 0 && <span className="chess-coord chess-coord--rank">{rank}</span>}
                            {target && !isCapture && <span className="chess-dot" aria-hidden="true" />}
                            {isCapture && <span className="chess-capture-ring" aria-hidden="true" />}
                            {piece && (
                              <ChessPiece
                                type={piece.type}
                                color={piece.color}
                                className={`chess-square-piece ${lastMove?.to === square ? 'is-arriving' : ''}`}
                              />
                            )}
                          </button>
                        )
                      }),
                    )}
                  </div>

                  {promotion && (
                    <div className="chess-promotion" role="dialog" aria-label="Choose a promotion piece">
                      <p>Promote the pawn</p>
                      <div className="chess-promotion-row">
                        {['q', 'r', 'b', 'n'].map((type) => (
                          <button key={type} type="button" onClick={() => choosePromotion(type)}>
                            <ChessPiece type={type} color={promotion.color} />
                            <span>{PIECE_LABEL[type]}</span>
                          </button>
                        ))}
                      </div>
                      <button type="button" className="chess-promotion-cancel" onClick={() => { promotionRef.current = null; setPromotion(null) }}>
                        Cancel
                      </button>
                    </div>
                  )}
                </div>

                <PlayerStrip
                  player={bottomPlayer}
                  color={bottomColor}
                  active={!result && game.turn() === bottomColor}
                  captured={bottomCaptured}
                  material={bottomMaterial}
                />
              </section>

              <aside className="chess-panel">
                <section className={`chess-panel-card chess-status-card chess-status-card--${statusTone}`}>
                  <span className="chess-status-emblem" aria-hidden="true">
                    {result ? <ChessPiece type="k" color={result.tone === 'loss' ? 'b' : 'w'} /> : inCheck ? <FlagIcon /> : <CrownIcon />}
                  </span>
                  <div className="chess-status-copy">
                    <p className="chess-kicker">
                      {result ? 'Match complete' : thinking ? 'Engine turn' : `Move ${Math.max(1, Math.ceil(history.length / 2))}`}
                    </p>
                    <h2 aria-live="polite">{headline}</h2>
                    <p>{detail}</p>
                  </div>
                  {inCheck && !result && <span className="chess-status-tag">Check</span>}
                  {result && <button type="button" className="chess-status-tag chess-status-tag--button" onClick={() => setModal({ type: 'result' })}>Result</button>}
                </section>

                <section className="chess-panel-card chess-moves-card">
                  <div className="chess-panel-head">
                    <h3>Move log</h3>
                    <span>{history.length} plies</span>
                  </div>
                  <div className="chess-move-list" ref={moveListRef}>
                    {rows.length ? (
                      rows.map((row) => (
                        <div className="chess-move-row" key={row.number}>
                          <span className="chess-move-number">{row.number}.</span>
                          <span className={`chess-move ${row.whiteLast ? 'is-last' : ''}`}>{row.white}</span>
                          <span className={`chess-move ${row.blackLast ? 'is-last' : ''}`}>{row.black || '·'}</span>
                        </div>
                      ))
                    ) : (
                      <p className="chess-empty chess-empty--moves">The board is waiting for the first move.</p>
                    )}
                  </div>
                </section>

                <section className="chess-panel-card chess-actions-card">
                  <div className="chess-actions">
                    {mode !== 'online' && (
                      <button
                        type="button"
                        onClick={undoTurn}
                        disabled={!history.length || thinking || Boolean(result)}
                        title="Undo the last move"
                      >
                        <UndoIcon />
                        <span>Undo</span>
                      </button>
                    )}
                    <button type="button" onClick={flipBoard} title="Flip the board">
                      <FlipIcon />
                      <span>Flip</span>
                    </button>
                    <button type="button" onClick={askResign} disabled={Boolean(result)} title="Resign the match">
                      <FlagIcon />
                      <span>Resign</span>
                    </button>
                    {mode === 'online' ? (
                      <button type="button" onClick={() => setModal({ type: 'confirm', action: 'leave' })} title="Leave the table">
                        <LeaveIcon />
                        <span>Leave</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => (history.length ? setModal({ type: 'confirm', action: 'restart' }) : restartCurrentMatch())}
                        title="Start a new game"
                      >
                        <RefreshIcon />
                        <span>{newGameLabel}</span>
                      </button>
                    )}
                  </div>
                  <p className="chess-hint">
                    {mode === 'online'
                      ? 'Moves are relayed live through your private room. If the board falls out of sync, the next move repairs it.'
                      : 'Tap a piece, then a lit square. Capture rings mark enemy pieces in reach.'}
                  </p>
                </section>

                <section className="chess-panel-card chess-mini-ladder">
                  <div className="chess-panel-head">
                    <h3>Club ladder</h3>
                    <span>Top 3</span>
                  </div>
                  {ladder.length ? (
                    <ol className="chess-ladder chess-ladder--compact">
                      {ladder.slice(0, 3).map((entry, index) => (
                        <li key={entry.playerName}>
                          <span className={`chess-ladder-rank ${index === 0 ? 'is-first' : ''}`}>{index + 1}</span>
                          <span className="chess-ladder-name">{entry.playerName}</span>
                          <span className="chess-ladder-tag">
                            {entry.wins}
                            <small>{entry.wins === 1 ? 'win' : 'wins'}</small>
                          </span>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="chess-empty">No results yet. The first finished match gets the top line.</p>
                  )}
                </section>
              </aside>
            </div>
          </>
        )}
      </div>

      {modal?.type === 'result' && result && (
        <div className="chess-modal-backdrop" role="presentation" onClick={() => setModal(null)}>
          <div className={`chess-modal chess-modal--${result.tone}`} role="dialog" aria-modal="true" aria-labelledby="chess-result-title" onClick={(event) => event.stopPropagation()}>
            <span className="chess-result-emblem" aria-hidden="true">
              <ChessPiece type="k" color={result.tone === 'loss' ? 'b' : 'w'} />
            </span>
            <p className="chess-modal-kicker">{result.kind === 'checkmate' ? 'Checkmate' : result.kind === 'resign' ? 'Resignation' : result.kind === 'walkover' ? 'Table closed' : 'Game over'}</p>
            <h2 id="chess-result-title">{result.title}</h2>
            <p className="chess-modal-sub">{result.subtitle}</p>
            <dl className="chess-result-stats">
              <div><dt>Moves</dt><dd>{result.moved}</dd></div>
              <div><dt>White</dt><dd>{result.white}</dd></div>
              <div><dt>Black</dt><dd>{result.black}</dd></div>
            </dl>
            <div className="chess-modal-actions">
              <button type="button" className="chess-cta" onClick={() => void handleRematch()}>
                {mode === 'online' ? 'Find new opponent' : 'Rematch'} <ArrowIcon />
              </button>
              <button type="button" className="chess-ghost" onClick={() => setModal(null)}>Review board</button>
              <button type="button" className="chess-text-btn" onClick={() => void backToLobby()}>Back to lobby</button>
            </div>
          </div>
        </div>
      )}

      {confirmCopy && (
        <div className="chess-modal-backdrop" role="presentation" onClick={() => setModal(null)}>
          <div className="chess-modal chess-modal--confirm" role="dialog" aria-modal="true" aria-labelledby="chess-confirm-title" onClick={(event) => event.stopPropagation()}>
            <span className="chess-modal-icon" aria-hidden="true"><FlagIcon /></span>
            <h2 id="chess-confirm-title">{confirmCopy.title}</h2>
            <p className="chess-modal-sub">{confirmCopy.body}</p>
            <div className="chess-modal-actions">
              <button type="button" className="chess-danger" onClick={() => void confirmCopy.onConfirm()}>{confirmCopy.confirm}</button>
              <button type="button" className="chess-ghost" onClick={() => setModal(null)}>Stay</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function PlayerStrip({ player, color, active, captured, material }) {
  const initial = player.name.trim().charAt(0).toUpperCase() || '?'
  return (
    <div className={`chess-player chess-player--${color} ${active ? 'is-active' : ''}`}>
      <span className="chess-avatar">
        {player.avatar ? <img src={player.avatar} alt="" loading="lazy" /> : <span>{player.name.startsWith('Engine') ? 'AI' : initial}</span>}
        <i className={`chess-avatar-turn ${active ? 'is-on' : ''}`} aria-hidden="true" />
      </span>
      <div className="chess-player-copy">
        <b>
          {player.name}
          {player.isMe && <span className="chess-you">You</span>}
        </b>
        <span>{player.subtitle}</span>
      </div>
      <div className="chess-player-side">
        <span className="chess-captured" aria-label={captured.length ? `${captured.length} pieces captured` : 'No pieces captured'}>
          {captured.map((type, index) => (
            <ChessPiece key={`${type}-${index}`} type={type} color={otherColor(color)} />
          ))}
        </span>
        {material > 0 && <span className="chess-material">+{material}</span>}
        <span className={`chess-turn-label ${active ? 'is-on' : ''}`}>{active ? 'To move' : ''}</span>
      </div>
    </div>
  )
}

function ArrowIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 12h15m-5.5-5.5L19 12l-5.5 5.5" />
    </svg>
  )
}

function UsersIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  )
}

function GlobeIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18" />
    </svg>
  )
}

function CrownIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5L3 8Z" />
      <path d="M5 19h14" />
    </svg>
  )
}

function FlagIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 21V4m0 0h12l-2 4 2 4H5" />
    </svg>
  )
}

function UndoIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 7 4 12l5 5" />
      <path d="M4 12h10a5 5 0 0 1 5 5v1" />
    </svg>
  )
}

function FlipIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 8h13l-3-3M20 16H7l3 3" />
    </svg>
  )
}

function LeaveIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10 17l5-5-5-5M15 12H3" />
      <path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4" />
    </svg>
  )
}

function RefreshIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 11a8 8 0 1 0-2.3 6.7M20 5v6h-6" />
    </svg>
  )
}

function VolumeIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M11 5 6 9H3v6h3l5 4V5Z" />
      <path d="M15 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12" />
    </svg>
  )
}

function MuteIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M11 5 6 9H3v6h3l5 4V5Z" />
      <path d="m16 9 5 6M21 9l-5 6" />
    </svg>
  )
}
