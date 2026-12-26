import type { GameEvent } from '@antitrust/engine'
import { describe, expect, it } from 'vitest'
import { extractCashDeltas } from './cashDeltas'

describe('extractCashDeltas', () => {
  it('aggregates net non-zero cash deltas per player in order and ignores zero sums', () => {
    const events: GameEvent[] = [
      { type: 'cash', player: 0, amount: -200, reason: 'rent' },
      { type: 'cash', player: 1, amount: 200, reason: 'rent' },
      { type: 'cash', player: 0, amount: 200, reason: 'salary' },
      { type: 'cash', player: 2, amount: -50, reason: 'tax' },
    ]

    expect(extractCashDeltas(events, 10)).toEqual([
      { id: 'd-10', player: 1, amount: 200 },
      { id: 'd-11', player: 2, amount: -50 },
    ])
  })
})
