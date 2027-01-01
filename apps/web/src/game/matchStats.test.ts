import { classicMode } from '@antitrust/content'
import { describe, expect, it } from 'vitest'
import { buildFixtureGame } from './fixtures'
import { createMatchStats, deriveMatchAwards, recordMatchEvents } from './matchStats'
import type { Seat } from './types'

const seats: Seat[] = [
  { kind: 'human', name: 'An', difficulty: 'normal' },
  { kind: 'bot', name: 'Binh', difficulty: 'normal' },
  { kind: 'bot', name: 'Chi', difficulty: 'normal' },
]

describe('matchStats', () => {
  it('initializes zeroed stats and immutably accumulates authoritative events', () => {
    const initial = createMatchStats([0, 1, 2])
    const updated = recordMatchEvents(initial, [
      { type: 'turnStarted', player: 0, index: 0 },
      { type: 'diceRolled', player: 0, dice: [1, 1], doubles: true },
      { type: 'cash', player: 0, amount: 200, reason: 'bonus' },
      { type: 'bought', player: 0, tile: 1, price: 60, via: 'buy' },
      { type: 'auctionWon', player: 1, tile: 3, amount: 70 },
      { type: 'bought', player: 1, tile: 3, price: 70, via: 'auction' },
      { type: 'built', player: 1, tile: 3, houses: 1 },
      { type: 'built', player: 1, tile: 3, houses: 2 },
      { type: 'rentPaid', from: 0, to: 1, tile: 3, amount: 60 },
      { type: 'rentPaid', from: 2, to: 1, tile: 3, amount: 180 },
      {
        type: 'tradeAccepted',
        tradeId: 10,
        from: 0,
        to: 2,
        offer: { cash: 100, tiles: [], jailCards: 0 },
        request: { cash: 0, tiles: [5], jailCards: 0 },
      },
      { type: 'jailed', player: 2, reason: 'tile' },
      { type: 'cash', player: 0, amount: 300, reason: 'jackpot' },
    ])

    // Input must remain unmutated
    expect(initial.totalTurns).toBe(0)
    expect(initial.players[1]?.rentCollected).toBe(0)

    expect(updated.totalTurns).toBe(1)
    expect(updated.totalRentVolume).toBe(240)
    expect(updated.totalTrades).toBe(1)
    expect(updated.totalAuctions).toBe(1)

    expect(updated.players[0]).toMatchObject({
      doublesRolled: 1,
      snakeEyesCount: 1,
      propertiesBought: 1,
      rentPaid: 60,
      tradesCompleted: 1,
      jackpotsWon: 1,
    })
    expect(updated.players[1]).toMatchObject({
      auctionsWon: 1,
      propertiesBought: 1,
      housesBuilt: 2,
      rentCollected: 240,
      highestSingleRentCollected: 180,
    })
    expect(updated.players[2]).toMatchObject({
      rentPaid: 180,
      tradesCompleted: 1,
      jailVisits: 1,
    })
  })

  it('derives awards picking leaders with lowest-id tie break and omitting zero awards', () => {
    const game = buildFixtureGame(seats, classicMode.settings)
    const empty = createMatchStats([0, 1, 2])
    expect(deriveMatchAwards(game, empty)).toEqual([])

    const withJail = recordMatchEvents(empty, [
      { type: 'rentPaid', from: 2, to: 1, tile: 3, amount: 150 },
      { type: 'built', player: 1, tile: 3, houses: 1 },
      { type: 'built', player: 1, tile: 3, houses: 2 },
      { type: 'built', player: 1, tile: 3, houses: 3 },
      {
        type: 'tradeAccepted',
        tradeId: 1,
        from: 0,
        to: 2,
        offer: { cash: 50, tiles: [], jailCards: 0 },
        request: { cash: 0, tiles: [1], jailCards: 0 },
      },
      { type: 'jailed', player: 2, reason: 'tile' },
    ])
    const awards = deriveMatchAwards(game, withJail)
    expect(awards).toEqual([
      { kind: 'rentMogul', playerId: 1, value: 150 },
      { kind: 'masterBuilder', playerId: 1, value: 3 },
      { kind: 'dealMaker', playerId: 0, value: 1 },
      { kind: 'jailbird', playerId: 2, value: 1 },
    ])

    // Falls back to luckyRoller when no one visited jail and doubles were rolled
    const noJail = recordMatchEvents(empty, [
      { type: 'diceRolled', player: 2, dice: [4, 4], doubles: true },
      { type: 'diceRolled', player: 2, dice: [5, 5], doubles: true },
    ])
    expect(deriveMatchAwards(game, noJail)).toEqual([
      { kind: 'luckyRoller', playerId: 2, value: 2 },
    ])

    // Tracks boughtOut and awards buyoutShark when > 0
    const withBuyout = recordMatchEvents(empty, [
      { type: 'boughtOut', buyer: 2, seller: 1, tile: 3, price: 240 },
      { type: 'boughtOut', buyer: 2, seller: 0, tile: 5, price: 400 },
    ])
    expect(withBuyout.totalBuyouts).toBe(2)
    expect(withBuyout.players[2]?.buyoutsCompleted).toBe(2)
    expect(deriveMatchAwards(game, withBuyout)).toEqual([
      { kind: 'buyoutShark', playerId: 2, value: 2 },
    ])
  })
})
