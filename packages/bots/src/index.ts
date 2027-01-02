import {
  type Command,
  type Game,
  legalMoves,
  type Pending,
  type PlayerId,
  type TradeBundle,
  tradableTiles,
} from '@antitrust/engine'
import { computeSafetyReserve, expectedRentAhead } from './economy'
import type { BotDifficulty } from './types'
import {
  chooseAuctionBid,
  chooseBuyOrDecline,
  chooseBuyoutOrDecline,
  chooseDebtAction,
  chooseJailAction,
  chooseLiveBid,
  chooseManageAction,
  chooseTradeProposal,
  chooseTradeResponse,
  evaluateTileValue,
} from './valuation'

export type { BotDifficulty }
export {
  chooseTradeProposal,
  chooseTradeResponse,
  computeSafetyReserve,
  evaluateTileValue,
  expectedRentAhead,
}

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

function isValidBundle(game: Game, ownerId: PlayerId, bundle: TradeBundle): boolean {
  const owner = game.state.players[ownerId]
  if (owner?.status !== 'active') return false
  if (!Number.isInteger(bundle.cash) || bundle.cash < 0 || bundle.cash > owner.cash) return false
  if (
    !Number.isInteger(bundle.jailCards) ||
    bundle.jailCards < 0 ||
    bundle.jailCards > owner.jailCards
  ) {
    return false
  }
  const tradable = new Set(tradableTiles(game, ownerId))
  const seen = new Set<number>()
  for (const tile of bundle.tiles) {
    if (seen.has(tile) || !tradable.has(tile)) return false
    seen.add(tile)
  }
  return true
}

function isNonEmptyBundlePair(offer: TradeBundle, request: TradeBundle): boolean {
  return (
    offer.cash > 0 ||
    offer.jailCards > 0 ||
    offer.tiles.length > 0 ||
    request.cash > 0 ||
    request.jailCards > 0 ||
    request.tiles.length > 0
  )
}

function isLegalChoice(
  game: Game,
  player: PlayerId,
  cmd: Command,
  legal: readonly Command[],
): boolean {
  if (cmd.type === 'bid' && game.state.pending.some((p) => p.kind === 'liveAuction')) {
    return legal.some((m) => m.type === 'bid' && m.amount === cmd.amount)
  }

  if (cmd.type === 'bid') {
    const auction = findOpenAuction(game, player)
    const p = game.state.players[player]
    if (!auction || !p) return false
    return Number.isInteger(cmd.amount) && cmd.amount >= auction.minBid && cmd.amount <= p.cash
  }

  if (cmd.type === 'proposeTrade') {
    if (!game.state.settings.allowTrading) return false
    const pend = findPlayerPending(game, player)
    if (pend?.kind !== 'manage' || cmd.to === player) return false
    if (!isNonEmptyBundlePair(cmd.offer, cmd.request)) return false
    return isValidBundle(game, player, cmd.offer) && isValidBundle(game, cmd.to, cmd.request)
  }

  if (cmd.type === 'counterTrade') {
    const pend = findPlayerPending(game, player)
    if (pend?.kind !== 'trade' || pend.id !== cmd.tradeId || pend.to !== player) return false
    if (!isNonEmptyBundlePair(cmd.offer, cmd.request)) return false
    return isValidBundle(game, player, cmd.offer) && isValidBundle(game, pend.from, cmd.request)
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

  const floor = game.state.pending.find((p) => p.kind === 'liveAuction')

  if (floor) {
    choice = chooseLiveBid(game, player, floor, difficulty)
  } else if (auction) {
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
      case 'buyout':
        choice = chooseBuyoutOrDecline(game, player, pend.owner, pend.tile, pend.price, difficulty)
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
      case 'liveAuction':
        choice = null
        break
    }
  }

  if (choice && isLegalChoice(game, player, choice, legal)) {
    return choice
  }

  return legal[0] ?? null
}
