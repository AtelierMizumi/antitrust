import type { GameEvent } from '@antitrust/engine'
import { describe, expect, it } from 'vitest'
import { extractReactions, pickHeadlineIndex } from './reactions'

describe('extractReactions', () => {
  it('ignores small rent payments under 50', () => {
    const events: GameEvent[] = [{ type: 'rentPaid', from: 1, to: 2, tile: 3, amount: 49 }]
    expect(extractReactions(events, 1)).toEqual([])
  })

  it('emits ouch for medium rent (50..99) and both ouch+celebrate for large rent (>=100)', () => {
    const med: GameEvent[] = [{ type: 'rentPaid', from: 1, to: 2, tile: 3, amount: 60 }]
    expect(extractReactions(med, 10)).toEqual([{ id: 'r-10', player: 1, kind: 'ouch', amount: 60 }])

    const large: GameEvent[] = [{ type: 'rentPaid', from: 0, to: 3, tile: 6, amount: 120 }]
    expect(extractReactions(large, 20)).toEqual([
      { id: 'r-20', player: 0, kind: 'ouch', amount: 120 },
      { id: 'r-21', player: 3, kind: 'celebrate', amount: 120 },
    ])
  })

  it('emits reactions for jail, release, bankrupt, jackpot, auction win, and game end', () => {
    const events: GameEvent[] = [
      { type: 'jailed', player: 1, reason: 'tile' },
      { type: 'jailReleased', player: 2, reason: 'doubles' },
      { type: 'bankrupt', player: 3, creditor: 'bank' },
      { type: 'cash', player: 0, amount: 320, reason: 'jackpot' },
      { type: 'auctionWon', player: 2, tile: 21, amount: 250 },
      { type: 'gameEnded', winner: 0, reason: 'lastStanding' },
    ]
    expect(extractReactions(events, 1)).toEqual([
      { id: 'r-1', player: 1, kind: 'jail' },
      { id: 'r-2', player: 2, kind: 'free' },
      { id: 'r-3', player: 3, kind: 'bankrupt' },
      { id: 'r-4', player: 0, kind: 'jackpot', amount: 320 },
      { id: 'r-5', player: 2, kind: 'celebrate', amount: 250 },
      { id: 'r-6', player: 0, kind: 'crown' },
    ])
  })
})

describe('pickHeadlineIndex', () => {
  it('returns -1 for empty event list', () => {
    expect(pickHeadlineIndex([])).toBe(-1)
  })

  it('prioritizes dramatic events over routine dice rolls and turn endings', () => {
    const events: GameEvent[] = [
      { type: 'diceRolled', player: 0, dice: [3, 4], doubles: false },
      { type: 'moved', player: 0, from: 0, to: 7, passedGo: false },
      { type: 'rentPaid', from: 0, to: 1, tile: 7, amount: 80 },
      { type: 'turnEnded', player: 0 },
    ]
    expect(pickHeadlineIndex(events)).toBe(2)
  })

  it('ranks gameEnded/bankrupt above rentPaid and skips silent auctionEnded', () => {
    const events: GameEvent[] = [
      { type: 'rentPaid', from: 1, to: 0, tile: 6, amount: 550 },
      { type: 'bankrupt', player: 1, creditor: 0 },
      { type: 'auctionEnded', tile: 21, winner: 0 },
    ]
    expect(pickHeadlineIndex(events)).toBe(1)

    expect(pickHeadlineIndex([{ type: 'auctionEnded', tile: 21, winner: 0 }])).toBe(-1)
    expect(pickHeadlineIndex([{ type: 'auctionEnded', tile: 21, winner: null }])).toBe(0)
  })

  it('emits celebrate for both sides on tradeAccepted and ranks trade events above routine moves', () => {
    const accepted: GameEvent[] = [
      {
        type: 'tradeAccepted',
        tradeId: 7,
        from: 0,
        to: 2,
        offer: { cash: 100, tiles: [], jailCards: 0 },
        request: { cash: 0, tiles: [1], jailCards: 0 },
      },
    ]
    expect(extractReactions(accepted, 30)).toEqual([
      { id: 'r-30', player: 0, kind: 'celebrate' },
      { id: 'r-31', player: 2, kind: 'celebrate' },
    ])

    const mixed: GameEvent[] = [
      { type: 'diceRolled', player: 0, dice: [2, 3], doubles: false },
      {
        type: 'tradeProposed',
        tradeId: 8,
        from: 0,
        to: 1,
        offer: { cash: 50, tiles: [], jailCards: 0 },
        request: { cash: 0, tiles: [], jailCards: 1 },
      },
    ]
    expect(pickHeadlineIndex(mixed)).toBe(1)
  })

  it('emits celebrate/ouch on boughtOut and ranks it at headline priority 3', () => {
    const evs: GameEvent[] = [
      { type: 'diceRolled', player: 0, dice: [1, 2], doubles: false },
      { type: 'boughtOut', buyer: 0, seller: 1, tile: 3, price: 240 },
    ]
    expect(extractReactions(evs, 40)).toEqual([
      { id: 'r-40', player: 0, kind: 'celebrate', amount: 240 },
      { id: 'r-41', player: 1, kind: 'ouch', amount: 240 },
    ])
    expect(pickHeadlineIndex(evs)).toBe(1)
  })
})
