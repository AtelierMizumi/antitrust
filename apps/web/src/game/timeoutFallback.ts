import { botCommand } from '@antitrust/bots'
import type { Command, Game, PlayerId } from '@antitrust/engine'
import { legalMoves } from '@antitrust/engine'

/**
 * Picks a safe, deterministic command when a player's turn timer expires so
 * online rooms never stall on an AFK player.
 */
export function timeoutCommandFor(game: Game, player: PlayerId): Command | null {
  if (game.state.winner !== null) return null
  const p = game.state.players[player]
  if (p?.status !== 'active') return null

  const legal = legalMoves(game, player)
  if (legal.length === 0) return null

  for (const pend of game.state.pending) {
    if (pend.kind === 'auction' && pend.eligible.includes(player)) {
      if (pend.responses[player] === undefined) {
        return { type: 'pass', player }
      }
    }
    if (pend.kind === 'trade') {
      if (pend.to === player) return { type: 'rejectTrade', player, tradeId: pend.id }
      if (pend.from === player) return { type: 'cancelTrade', player, tradeId: pend.id }
    }
  }

  const pend = game.state.pending.find((entry) => 'player' in entry && entry.player === player)
  if (!pend) return legal[0] ?? null

  switch (pend.kind) {
    case 'roll':
      return { type: 'roll', player }
    case 'jail': {
      const hasRoll = legal.find((m) => m.type === 'roll')
      if (hasRoll) return hasRoll
      const hasCard = legal.find((m) => m.type === 'useJailCard')
      if (hasCard) return hasCard
      const hasFine = legal.find((m) => m.type === 'payJailFine')
      return hasFine ?? legal[0] ?? null
    }
    case 'buy':
      return { type: 'decline', player }
    case 'buyout':
      return { type: 'declineBuyout', player }
    case 'manage':
      return { type: 'endTurn', player }
    case 'debt':
      return botCommand(game, player, 'normal') ?? legal[0] ?? null
    case 'trade':
      return pend.to === player
        ? { type: 'rejectTrade', player, tradeId: pend.id }
        : { type: 'cancelTrade', player, tradeId: pend.id }
    case 'auction':
    case 'liveAuction':
      return { type: 'pass', player }
  }
}
