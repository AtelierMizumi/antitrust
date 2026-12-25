import type { Settings } from '@antitrust/content'
import { classicBoard, classicDecks, classicMode } from '@antitrust/content'
import type { Command, Game, PlayerId, Step } from '@antitrust/engine'
import { apply, createGame, legalMoves } from '@antitrust/engine'
import { pendingFor } from './deriveMoves'
import { listManagedTiles } from './tileActions'
import type { BotDifficulty, Seat } from './types'

/**
 * Thin adapter between the UI and @antitrust/engine + @antitrust/bots.
 * The real engine runs directly; bots fall back to `demoBotMove` until
 * @antitrust/bots exports `botCommand`.
 */

export interface StartResult {
  game: Game
  demo: boolean
}

export function startLocalGame(
  seats: readonly Seat[],
  settings: Settings,
  seed: number,
): StartResult {
  const players = seats.map((seat, id) => ({
    id,
    name: seat.name,
    isBot: seat.kind === 'bot',
  }))
  const step = createGame({
    modeId: classicMode.id,
    board: classicBoard,
    decks: classicDecks,
    settings,
    players,
    seed,
  })
  return { game: step.game, demo: false }
}

export function applyCommand(game: Game, command: Command): Step {
  return apply(game, command)
}

export function movesFor(game: Game, player: PlayerId): Command[] {
  return legalMoves(game, player)
}

interface BotsModule {
  botCommand?: (game: Game, player: PlayerId, difficulty?: BotDifficulty) => Command | null
}

export async function botMove(
  game: Game,
  player: PlayerId,
  difficulty: BotDifficulty,
): Promise<Command | null> {
  try {
    const mod = (await import('@antitrust/bots')) as BotsModule
    if (typeof mod.botCommand === 'function') {
      return mod.botCommand(game, player, difficulty)
    }
  } catch {
    // bots not implemented yet — fall through to the demo policy.
  }
  return demoBotMove(game, player)
}

const BOT_BUY_RESERVE = 100
const BOT_BUILD_RESERVE = 200

/** Simple bot policy so bot seats play cleanly until @antitrust/bots ships. */
function demoBotMove(game: Game, player: PlayerId): Command | null {
  const p = game.state.players[player]
  if (p?.status !== 'active') return null

  for (const pend of game.state.pending) {
    if (
      pend.kind === 'auction' &&
      pend.eligible.includes(player) &&
      pend.responses[player] === undefined
    ) {
      return p.cash >= pend.minBid * 3
        ? { type: 'bid', player, amount: pend.minBid }
        : { type: 'pass', player }
    }
  }

  const pend = pendingFor(game, player)
  if (!pend) return null
  switch (pend.kind) {
    case 'roll':
      return { type: 'roll', player }
    case 'jail':
      if (p.jailCards > 0) return { type: 'useJailCard', player }
      if (p.jailAttempts < 3) return { type: 'roll', player }
      if (p.cash >= game.state.settings.jailFine) return { type: 'payJailFine', player }
      return null
    case 'buy':
      return p.cash >= pend.price + BOT_BUY_RESERVE
        ? { type: 'buy', player }
        : { type: 'decline', player }
    case 'debt': {
      if (p.cash >= pend.amount) return { type: 'payDebt', player }
      // Try selling a house or mortgaging one tile to cover the debt.
      for (const { tileIndex, checks } of listManagedTiles(game, player)) {
        if (checks.sellHouses.ok) return { type: 'sellHouses', player, tile: tileIndex }
      }
      for (const { tileIndex, checks } of listManagedTiles(game, player)) {
        if (checks.mortgage.ok) return { type: 'mortgage', player, tile: tileIndex }
      }
      return { type: 'bankrupt', player }
    }
    case 'manage': {
      for (const { tileIndex, checks } of listManagedTiles(game, player)) {
        const tile = game.board.tiles[tileIndex]
        const houseCost = tile?.kind === 'property' ? tile.houseCost : Number.POSITIVE_INFINITY
        if (checks.build.ok && p.cash - houseCost >= BOT_BUILD_RESERVE) {
          return { type: 'build', player, tile: tileIndex }
        }
      }
      return { type: 'endTurn', player }
    }
    case 'auction':
      return null
  }
}
