import { useState } from 'react'
import { Link } from 'react-router-dom'
import Leaderboard from './hall/Leaderboard'
import MemoryGame from './heart-match'
import OnlineThinkSameGame from './think-same/OnlineThinkSameGame'
import BlockBlastGame from './block-blast'
import EmojiRiddleGame from './emoji-riddle'
import ReflexGame from './reflex'
import TicTacToeGame from './tic-tac-toe'
import { claimGameCoinReward } from '../lib/game'
import { useAuth } from '../context/AuthContext'

const GAMES = {
  'block-blast': {
    title: 'Block Blast',
    eyebrow: 'Arcade game',
    gameKey: 'block_blast',
    Component: BlockBlastGame,
  },
  'heart-match': {
    title: 'Heart Match',
    eyebrow: 'Arcade game',
    gameKey: 'heart_match',
    Component: MemoryGame,
  },
  'think-same': {
    title: "Let's Think the Same Thing",
    eyebrow: 'Arcade game',
    gameKey: 'think_same',
    Component: OnlineThinkSameGame,
  },
  'tic-tac-toe': {
    title: 'Heart Tic-Tac-Toe',
    eyebrow: 'Arcade game',
    gameKey: 'tic_tac_toe',
    Component: TicTacToeGame,
  },
  reflex: {
    title: 'Heart Reflex',
    eyebrow: 'Arcade game',
    gameKey: 'reflex',
    Component: ReflexGame,
  },
  'emoji-riddle': {
    title: 'Emoji Riddle',
    eyebrow: 'Arcade game',
    gameKey: 'emoji_riddle',
    Component: EmojiRiddleGame,
  },
}

export default function GamePage({ type }) {
  const { refreshProfile } = useAuth()
  const game = GAMES[type] || GAMES['heart-match']
  const [leaderboardVersion, setLeaderboardVersion] = useState(0)
  const [rewardNotice, setRewardNotice] = useState('')
  const GameComponent = game.Component

  const handleScore = async () => {
    setLeaderboardVersion((version) => version + 1)
    try {
      const reward = await claimGameCoinReward(game.gameKey)
      if (reward?.awarded) {
        setRewardNotice(`+${reward.awarded} coin${reward.awarded === 1 ? '' : 's'} earned`)
        await refreshProfile()
      } else if (reward?.daily_total >= 10) {
        setRewardNotice('Daily game coin limit reached')
      }
    } catch {
      // Rewards are optional; never interrupt a completed game if the RPC is
      // not deployed yet or the player is temporarily offline.
    }
  }

  return (
    <div className="max-w-3xl mx-auto px-6 py-10 space-y-5">
      <Link to="/games" className="text-xs font-bold text-heart-purple hover:underline">
        ← Back to Games
      </Link>
      <section>
        <p className="text-xs font-black uppercase tracking-widest text-muted">{game.eyebrow}</p>
        <h1 className="font-display text-3xl font-black text-ink mt-1">{game.title}</h1>
      </section>
      <GameComponent onScore={handleScore} />
      {rewardNotice && (
        <p className="rounded-xl border border-heart-yellow/25 bg-heart-yellow/10 px-3 py-2 text-center text-xs font-bold text-heart-yellow" role="status">
          {rewardNotice}
        </p>
      )}
      <Leaderboard
        gameKey={game.gameKey}
        title={`${game.title} leaderboard`}
        refreshToken={leaderboardVersion}
      />
    </div>
  )
}
