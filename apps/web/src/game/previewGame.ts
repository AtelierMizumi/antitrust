import type { Settings } from '@antitrust/content'
import type { Game } from '@antitrust/engine'
import { startLocalGame } from './localGame'
import type { Seat } from './types'

/**
 * A display-only table for the lobby backdrop: the chosen seats and board, dressed as a match
 * in progress. It is never handed to the rules engine.
 */
export function previewGame(
  seats: readonly Seat[],
  settings: Settings,
  modeId: string,
  boardId: string,
): Game {
  const { game } = startLocalGame(seats.slice(0, 8), settings, 7, modeId, boardId)
  const count = game.state.players.length
  const size = game.board.tiles.length
  let lot = 0
  return {
    ...game,
    state: {
      ...game.state,
      players: game.state.players.map((p, i) => ({ ...p, pos: (3 + i * 7) % size })),
      tiles: game.state.tiles.map((st, i) => {
        const tile = game.board.tiles[i]
        if (!tile || !('price' in tile)) return st
        lot += 1
        if (lot % 3 === 0) return st
        const houses = tile.kind === 'property' && lot % 4 === 1 ? 1 + (lot % 5) : 0
        return { ...st, owner: lot % count, houses }
      }),
    },
  }
}
