import { classicMode } from '@antitrust/content'
import { describe, expect, it } from 'vitest'
import { deriveMoves, nextActor, openAuction, pendingFor } from './deriveMoves'
import { buildFixtureGame } from './fixtures'

const seats = [
  { kind: 'human', name: 'Bạn', difficulty: 'normal' },
  { kind: 'bot', name: 'Bot 1', difficulty: 'normal' },
  { kind: 'bot', name: 'Bot 2', difficulty: 'normal' },
  { kind: 'bot', name: 'Bot 3', difficulty: 'normal' },
] as const

describe('deriveMoves', () => {
  it('offers buy/decline for a pending buy', () => {
    const game = buildFixtureGame(seats, classicMode.settings)
    expect(deriveMoves(game, 0)).toEqual([
      { type: 'buy', player: 0 },
      { type: 'decline', player: 0 },
    ])
  })

  it('returns nothing for players without a pending decision', () => {
    const game = buildFixtureGame(seats, classicMode.settings)
    expect(deriveMoves(game, 1)).toEqual([])
  })

  it('offers jail options: fine, card (if owned), roll (until 3 attempts)', () => {
    const game = buildFixtureGame(seats, classicMode.settings)
    const state = structuredClone(game.state)
    state.pending = [{ id: 1, kind: 'jail', player: 2 }]
    const jailed = { ...game, state }
    expect(deriveMoves(jailed, 2)).toEqual([
      { type: 'payJailFine', player: 2 },
      { type: 'useJailCard', player: 2 },
      { type: 'roll', player: 2 },
    ])

    const noCard = structuredClone(game)
    noCard.state.pending = [{ id: 1, kind: 'jail', player: 2 }]
    if (noCard.state.players[2]) {
      noCard.state.players[2].jailCards = 0
      noCard.state.players[2].jailAttempts = 3
    }
    expect(deriveMoves(noCard, 2)).toEqual([{ type: 'payJailFine', player: 2 }])
  })

  it('offers payDebt/bankrupt for a pending debt and endTurn for manage', () => {
    const game = buildFixtureGame(seats, classicMode.settings)
    const debt = structuredClone(game)
    debt.state.pending = [{ id: 1, kind: 'debt', player: 0, creditor: 'bank', amount: 500 }]
    expect(deriveMoves(debt, 0)).toEqual([
      { type: 'payDebt', player: 0 },
      { type: 'bankrupt', player: 0 },
    ])

    const manage = structuredClone(game)
    manage.state.pending = [{ id: 1, kind: 'manage', player: 0 }]
    expect(deriveMoves(manage, 0)).toEqual([{ type: 'endTurn', player: 0 }])

    const buyout = structuredClone(game)
    buyout.state.pending = [{ id: 2, kind: 'buyout', player: 0, owner: 1, tile: 3, price: 120 }]
    expect(deriveMoves(buyout, 0)).toEqual([
      { type: 'buyout', player: 0 },
      { type: 'declineBuyout', player: 0 },
    ])
  })
})

describe('pending helpers', () => {
  it('pendingFor finds the blocking decision', () => {
    const game = buildFixtureGame(seats, classicMode.settings)
    expect(pendingFor(game, 0)?.kind).toBe('buy')
    expect(pendingFor(game, 3)).toBeNull()
  })

  it('openAuction and nextActor track auction answers', () => {
    const game = buildFixtureGame(seats, classicMode.settings)
    const state = structuredClone(game.state)
    state.pending = [
      {
        id: 1,
        kind: 'auction',
        tile: 21,
        minBid: 20,
        eligible: [1, 0, 2],
        responses: { 0: 'pass' },
      },
    ]
    const auction = { ...game, state }
    expect(openAuction(auction)?.minBid).toBe(20)
    // First eligible player without an answer (1 before 2 in ascending order).
    expect(nextActor(auction)).toBe(1)
    const pending0 = state.pending[0]
    if (pending0?.kind === 'auction') {
      pending0.responses = { 0: 'pass', 1: 50 }
      expect(nextActor(auction)).toBe(2)
      pending0.responses = { 0: 'pass', 1: 50, 2: 20 }
      expect(nextActor(auction)).toBeNull()
    } else {
      throw new Error('expected auction pending')
    }
  })

  it('nextActor prefers the blocking player', () => {
    const game = buildFixtureGame(seats, classicMode.settings)
    expect(nextActor(game)).toBe(0)
  })
})
