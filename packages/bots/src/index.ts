import { type Command, type Game, legalMoves, type Pending, type PlayerId } from '@antitrust/engine'
import { computeSafetyReserve, expectedRentAhead } from './economy'
import type { BotDifficulty } from './types'
import {
  chooseAuctionBid,
  chooseBuyOrDecline,
  chooseDebtAction,
  chooseJailAction,
  chooseManageAction,
  chooseTradeResponse,
  evaluateTileValue,
} from './valuation'

export type { BotDifficulty }
export { chooseTradeResponse, computeSafetyReserve, evaluateTileValue, expectedRentAhead }

function findOpenAuction(
  game: Game,
  player: PlayerId,
): Extract<Pending, { kind: 'auction' }> | null {
  for (const pend of game.state.pending) {
    if (
      pend.kind === 'auction' &&
      pend.eligible.includes(player) &&
      pend.responses[player] === undefined
    ) {
      return pend
    }
  }
  return null
}

function findPlayerPending(game: Game, player: PlayerId): Pending | null {
  for (const pend of game.state.pending) {
    if ('player' in pend && pend.player === player) return pend
  }
  return null
}

function isLegalChoice(
  game: Game,
  player: PlayerId,
  cmd: Command,
  legal: readonly Command[],
): boolean {
  if (cmd.type === 'bid') {
    const auction = findOpenAuction(game, player)
    const p = game.state.players[player]
    if (!auction || !p) return false
    return Number.isInteger(cmd.amount) && cmd.amount >= auction.minBid && cmd.amount <= p.cash
  }

  return legal.some((m) => {
    if (m.type !== cmd.type || m.player !== cmd.player) return false
    if ('tile' in m && 'tile' in cmd) return m.tile === cmd.tile
    if ('tradeId' in m && 'tradeId' in cmd) return m.tradeId === cmd.tradeId
    return true
  })
}

/**
 * Pure deterministic bot policy returning the next legal command for `player`,
 * or `null` when `player` has no pending decision.
 */
export function botCommand(
  game: Game,
  player: PlayerId,
  difficulty: BotDifficulty = 'normal',
): Command | null {
  if (game.state.winner !== null) return null
  const p = game.state.players[player]
  if (p?.status !== 'active') return null

  const legal = legalMoves(game, player)
  if (legal.length === 0) return null

  const auction = findOpenAuction(game, player)
  let choice: Command | null = null

  if (auction) {
    choice = chooseAuctionBid(game, player, auction, difficulty)
  } else {
    const pend = findPlayerPending(game, player)
    if (!pend) return null

    switch (pend.kind) {
      case 'roll':
        choice = { type: 'roll', player }
        break
      case 'jail':
        choice = chooseJailAction(game, player, legal, difficulty)
        break
      case 'buy':
        choice = chooseBuyOrDecline(game, player, pend.tile, pend.price, difficulty)
        break
      case 'manage':
        choice = chooseManageAction(game, player, legal, difficulty)
        break
      case 'debt':
        choice = chooseDebtAction(game, player, pend.amount, legal, difficulty)
        break
      case 'trade':
        choice = chooseTradeResponse(game, player, pend, difficulty)
        break
      case 'auction':
        choice = null
        break
    }
  }

  if (choice && isLegalChoice(game, player, choice, legal)) {
    return choice
  }

  return legal[0] ?? null
}
