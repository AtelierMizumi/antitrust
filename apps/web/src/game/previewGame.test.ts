import { BOARDS, classicMode } from '@antitrust/content'
import { describe, expect, it } from 'vitest'
import { previewGame } from './previewGame'
import type { Seat } from './types'

const SEATS: Seat[] = [
  { kind: 'human', name: 'A', difficulty: 'normal' },
  { kind: 'bot', name: 'B', difficulty: 'normal' },
]

describe('previewGame', () => {
  it('dresses every board with valid owners, houses and pawn positions', () => {
    for (const board of BOARDS) {
      const g = previewGame(SEATS, classicMode.settings, classicMode.id, board.id)
      expect(g.board.id).toBe(board.id)
      expect(g.state.tiles.some((s) => s.houses > 0)).toBe(true)
      for (const [i, s] of g.state.tiles.entries()) {
        if (s.owner !== null) expect(g.state.players[s.owner]).toBeDefined()
        if (s.houses > 0) expect(board.tiles[i]?.kind).toBe('property')
        expect(s.houses).toBeLessThanOrEqual(5)
      }
      for (const p of g.state.players) expect(p.pos).toBeLessThan(board.tiles.length)
    }
  })
})
