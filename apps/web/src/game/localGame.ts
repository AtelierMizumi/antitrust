import { botCommand } from '@antitrust/bots'
import type { Settings } from '@antitrust/content'
import { classicBoard, classicMode, getBoardById, getDecksForBoard } from '@antitrust/content'
import type { Command, Game, PlayerId, Step } from '@antitrust/engine'
import { apply, createGame, legalMoves } from '@antitrust/engine'
import type { BotDifficulty, Seat } from './types'

/**
 * Thin adapter between the UI and @antitrust/engine + @antitrust/bots.
 */

export interface StartResult {
  game: Game
  demo: boolean
}

export function startLocalGame(
  seats: readonly Seat[],
  settings: Settings,
  seed: number,
  modeId: string = classicMode.id,
  boardId: string = classicBoard.id,
): StartResult {
  const board = getBoardById(boardId)
  const decks = getDecksForBoard(board.id)
  const players = seats.map((seat, id) => ({
    id,
    name: seat.name,
    isBot: seat.kind === 'bot',
    ...(seat.token ? { token: seat.token } : {}),
    ...(seat.color ? { color: seat.color } : {}),
  }))
  const step = createGame({
    modeId,
    board,
    decks,
    settings: {
      ...settings,
      maxPlayers: Math.min(30, Math.max(settings.maxPlayers, players.length)),
    },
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

export function botMove(game: Game, player: PlayerId, difficulty: BotDifficulty): Command | null {
  return botCommand(game, player, difficulty)
}
