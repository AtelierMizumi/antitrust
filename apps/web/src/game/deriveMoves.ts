import type { Command, Game, Pending, PlayerId } from '@antitrust/engine'

/**
 * Fallback for `legalMoves` while the engine ships: derives the player's
 * available commands straight from `state.pending`. Tile-targeted management
 * commands are intentionally omitted (the Manage modal derives them via
 * `tileActions`). When the real engine lands this stays as test scaffolding.
 */
export function deriveMoves(game: Game, player: PlayerId): Command[] {
  const pending = game.state.pending.find((p) => 'player' in p && p.player === player)
  if (!pending) {
    // Auctions name no single player; eligible bidders answer through the modal.
    return []
  }
  switch (pending.kind) {
    case 'roll':
      return [{ type: 'roll', player }]
    case 'jail': {
      const player_ = game.state.players[player]
      const moves: Command[] = [{ type: 'payJailFine', player }]
      if (player_ && player_.jailCards > 0) {
        moves.push({ type: 'useJailCard', player })
      }
      if (player_ && player_.jailAttempts < game.state.settings.maxJailTurns) {
        moves.push({ type: 'roll', player })
      }
      return moves
    }
    case 'buy':
      return [
        { type: 'buy', player },
        { type: 'decline', player },
      ]
    case 'buyout':
      return [
        { type: 'buyout', player },
        { type: 'declineBuyout', player },
      ]
    case 'debt':
      return [
        { type: 'payDebt', player },
        { type: 'bankrupt', player },
      ]
    case 'manage':
      return [{ type: 'endTurn', player }]
    case 'auction':
    case 'liveAuction':
      return []
    case 'trade':
      return pending.to === player
        ? [
            { type: 'acceptTrade', player, tradeId: pending.id },
            { type: 'rejectTrade', player, tradeId: pending.id },
          ]
        : pending.from === player
          ? [{ type: 'cancelTrade', player, tradeId: pending.id }]
          : []
  }
}

/** The pending decision that currently blocks the given player, if any. */
export function pendingFor(game: Game, player: PlayerId): Pending | null {
  return game.state.pending.find((p) => 'player' in p && p.player === player) ?? null
}

/** The open sealed-bid auction, if any. */
export function openAuction(game: Game): Extract<Pending, { kind: 'auction' }> | null {
  for (const p of game.state.pending) {
    if (p.kind === 'auction') return p
  }
  return null
}

/** The open player-to-player trade proposal, if any. */
export function openTrade(game: Game): Extract<Pending, { kind: 'trade' }> | null {
  for (const p of game.state.pending) {
    if (p.kind === 'trade') return p
  }
  return null
}

/**
 * Who has to act next for the engine to advance: the blocking player, or the
 * first eligible bidder who has not answered the open auction.
 */
export function nextActor(game: Game): PlayerId | null {
  const blocking = game.state.pending.find((p) => 'player' in p)
  if (blocking && 'player' in blocking) return blocking.player
  const auction = openAuction(game)
  if (auction) {
    for (const id of auction.eligible) {
      if (auction.responses[id] === undefined) return id
    }
  }
  return null
}
