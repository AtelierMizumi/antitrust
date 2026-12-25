import { describe, expect, it } from 'vitest'
import { BoardSchema, DecksSchema } from '../src'
import { hanoiBoard } from '../src/boards/hanoi'
import { defaultDecks } from '../src/decks'

const corners = ['start', 'jail', 'parking', 'goToJail']

describe('default board', () => {
  it('is a valid 40-tile loop with corners in the right places', () => {
    const board = BoardSchema.parse(hanoiBoard)
    expect(board.tiles).toHaveLength(40)
    expect(board.tiles[0]?.kind).toBe('start')
    expect(board.tiles[10]?.kind).toBe('jail')
    expect(board.tiles[20]?.kind).toBe('parking')
    expect(board.tiles[30]?.kind).toBe('goToJail')
    expect(board.tiles.filter((t) => corners.includes(t.kind))).toHaveLength(4)
  })

  it('references only declared groups and gives every property group at least two streets', () => {
    const board = BoardSchema.parse(hanoiBoard)
    const groups = new Map<string, number>()
    for (const tile of board.tiles) {
      if (tile.kind === 'property' || tile.kind === 'rail' || tile.kind === 'utility') {
        expect(board.groups[tile.group]).toBeDefined()
        groups.set(tile.group, (groups.get(tile.group) ?? 0) + 1)
      }
    }
    expect(board.groups.rail?.type).toBe('rail')
    expect(groups.get('rail')).toBe(4)
    expect(groups.get('utility')).toBe(2)
    for (const [id, size] of groups) {
      if (id === 'utility') continue
      expect(size, `${id} has ${size} tiles`).toBeGreaterThanOrEqual(2)
    }
  })
})

describe('default decks', () => {
  it('has ten cards per deck with unique ids and effects that stay on the board', () => {
    const decks = DecksSchema.parse(defaultDecks)
    expect(decks.filter((c) => c.deck === 'luck')).toHaveLength(10)
    expect(decks.filter((c) => c.deck === 'market')).toHaveLength(10)
    expect(new Set(decks.map((c) => c.id)).size).toBe(decks.length)
    for (const card of decks) {
      for (const effect of card.effects) {
        if (effect.kind === 'moveTo') expect(effect.tile).toBeLessThan(40)
      }
    }
  })
})
