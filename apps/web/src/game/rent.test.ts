import type { Settings } from '@antitrust/content'
import { classicMode } from '@antitrust/content'
import { describe, expect, it } from 'vitest'
import { buildFixtureGame } from './fixtures'
import { rentDue } from './rent'
import type { Seat } from './types'

const seats: Seat[] = [
  { kind: 'human', name: 'Bạn', difficulty: 'normal' },
  { kind: 'bot', name: 'Bot 1', difficulty: 'normal' },
  { kind: 'bot', name: 'Bot 2', difficulty: 'normal' },
  { kind: 'bot', name: 'Bot 3', difficulty: 'normal' },
]

const settings: Settings = { ...classicMode.settings }

describe('rentDue', () => {
  it('doubles base rent on a full colour set with no houses', () => {
    // #8 Hang Ga belongs to the Hoan Kiem set fully owned by p3.
    const game = buildFixtureGame(seats, settings)
    expect(rentDue(game, 8, 7)).toBe(12)
  })

  it('respects the doubleRentOnFullSet=false setting', () => {
    const game = buildFixtureGame(seats, { ...settings, doubleRentOnFullSet: false })
    expect(rentDue(game, 8, 7)).toBe(6)
  })

  it('uses the ladder rung for the house count', () => {
    const game = buildFixtureGame(seats, settings)
    // #1 Hang Ma owned by p1 with 2 houses -> 30.
    expect(rentDue(game, 1, 7)).toBe(30)
    // #6 Hang Bong owned by p3 with a hotel (5) -> 550.
    expect(rentDue(game, 6, 7)).toBe(550)
  })

  it('ignores the full-set double once houses exist', () => {
    const game = buildFixtureGame(seats, settings)
    // #3 Hang Dao, p1, 1 house: rung 20 even though the set is incomplete.
    expect(rentDue(game, 3, 7)).toBe(20)
  })

  it('charges the rail rung matching owned rails', () => {
    const game = buildFixtureGame(seats, settings)
    // p2 owns rails 5, 15, 25 -> third rung 100.
    expect(rentDue(game, 5, 7)).toBe(100)
  })

  it('charges 4x dice with one utility and 10x with both', () => {
    const game = buildFixtureGame(seats, settings)
    // p2 owns both utilities (12, 28) -> 10x.
    expect(rentDue(game, 12, 7)).toBe(70)
    const oneUtility = structuredClone(game)
    oneUtility.state.tiles[28] = { owner: null, mortgaged: false, houses: 0 }
    expect(rentDue(oneUtility, 12, 7)).toBe(28)
  })

  it('collects nothing from mortgaged or unowned tiles', () => {
    const game = buildFixtureGame(seats, settings)
    expect(rentDue(game, 37, 7)).toBe(0) // mortgaged, owned by p0
    expect(rentDue(game, 21, 7)).toBe(0) // unowned
  })

  it('collects nothing from non-rentable tiles', () => {
    const game = buildFixtureGame(seats, settings)
    expect(rentDue(game, 0, 7)).toBe(0)
    expect(rentDue(game, 10, 7)).toBe(0)
    expect(rentDue(game, 4, 7)).toBe(0)
  })

  it('collects 0 rent when noRentInJail=true and owner is in jail', () => {
    const game = buildFixtureGame(seats, { ...settings, noRentInJail: true })
    if (game.state.players[1]) game.state.players[1].inJail = true
    expect(rentDue(game, 1, 7)).toBe(0)
    if (game.state.players[1]) game.state.players[1].inJail = false
    expect(rentDue(game, 1, 7)).toBe(30)
  })
})
