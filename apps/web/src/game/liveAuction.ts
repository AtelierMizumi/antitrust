import type { BotDifficulty } from '@antitrust/bots'
import type { Command, Game, Pending, PlayerId } from '@antitrust/engine'
import { botMove } from './localGame'

export type LiveAuction = Extract<Pending, { kind: 'liveAuction' }>

/** Extra wait before the hammer, so a bid sent in the last moment can still cross the network. */
export const HAMMER_GRACE_MS = 700

export function openLiveAuction(game: Game): LiveAuction | null {
  for (const p of game.state.pending) {
    if (p.kind === 'liveAuction') return p
  }
  return null
}

/** One countdown per key: every bid and every new host starts a fresh one; giving up does not. */
export function auctionClockKey(game: Game): string | null {
  const auction = openLiveAuction(game)
  return auction ? `${game.state.epoch}:${auction.id}:${auction.highBid}` : null
}

export function hammerFor(game: Game): Command | null {
  const auction = openLiveAuction(game)
  return auction && { type: 'hammer', player: game.state.turn.player, amount: auction.highBid }
}

/** The next bot to speak up, and when. Called again after every change on the floor. */
export function planBotBid(
  game: Game,
  difficultyOf: (player: PlayerId) => BotDifficulty,
  seconds: number,
  random: () => number = Math.random,
): { command: Command; delayMs: number } | null {
  const auction = openLiveAuction(game)
  if (!auction) return null
  const moves = auction.eligible.flatMap((id) => {
    if (!game.state.players[id]?.isBot) return []
    return botMove(game, id, difficultyOf(id)) ?? []
  })
  const command = moves[Math.min(moves.length - 1, Math.floor(random() * moves.length))]
  if (!command) return null
  // With only bots left on the floor there is nobody to give thinking time to.
  const contested = auction.eligible.some(
    (id) => !game.state.players[id]?.isBot && !auction.out.includes(id),
  )
  const longest = Math.min(contested ? 2600 : 1000, seconds * 600)
  return { command, delayMs: Math.round(450 + random() * (longest - 450)) }
}
