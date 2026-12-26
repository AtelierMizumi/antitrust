import type { GameEvent } from '@antitrust/engine'
import { describe, expect, it } from 'vitest'
import { playSound, soundForEvents } from './sound'

describe('soundForEvents', () => {
  it('returns null when no audible events are present', () => {
    expect(soundForEvents([])).toBeNull()
    expect(soundForEvents([{ type: 'turnEnded', player: 0 }])).toBeNull()
    expect(soundForEvents([{ type: 'cash', player: 0, amount: -50, reason: 'tax' }])).toBeNull()
  })

  it('maps events using highest priority effect', () => {
    const mapCase = (events: GameEvent[]) => soundForEvents(events)
    expect(mapCase([{ type: 'diceRolled', player: 0, dice: [1, 2], doubles: false }])).toBe('dice')
    expect(mapCase([{ type: 'cash', player: 0, amount: 200, reason: 'salary' }])).toBe('cash')
    expect(
      mapCase([
        { type: 'diceRolled', player: 0, dice: [1, 2], doubles: false },
        { type: 'cardDrawn', player: 0, deck: 'luck', card: 'c1' },
      ]),
    ).toBe('card')
    expect(mapCase([{ type: 'rentPaid', from: 0, to: 1, tile: 3, amount: 40 }])).toBe('rent')
    expect(mapCase([{ type: 'bought', player: 0, tile: 1, price: 60, via: 'buy' }])).toBe('buy')
    expect(mapCase([{ type: 'auctionStarted', tile: 1, eligible: [0, 1] }])).toBe('gavel')
    expect(mapCase([{ type: 'auctionWon', player: 1, tile: 1, amount: 70 }])).toBe('gavel')
    expect(mapCase([{ type: 'jailed', player: 0, reason: 'tile' }])).toBe('jail')
    expect(mapCase([{ type: 'bankrupt', player: 0, creditor: 'bank' }])).toBe('bankrupt')
    expect(
      mapCase([
        { type: 'bankrupt', player: 1, creditor: 0 },
        { type: 'gameEnded', winner: 0, reason: 'lastStanding' },
      ]),
    ).toBe('win')
  })
})

describe('playSound', () => {
  it('safely no-ops when muted or when Web Audio is unavailable', () => {
    expect(() => playSound('dice', true)).not.toThrow()
    expect(() => playSound('buy', false)).not.toThrow()
  })
})
