import type { Settings } from '@antitrust/content'
import { classicMode } from '@antitrust/content'
import { describe, expect, it } from 'vitest'
import { getDeedInfo } from './deedInfo'
import { buildFixtureGame } from './fixtures'
import type { Seat } from './types'

const seats: Seat[] = [
  { kind: 'human', name: 'Bạn', difficulty: 'normal' },
  { kind: 'bot', name: 'Bot 1', difficulty: 'normal' },
  { kind: 'bot', name: 'Bot 2', difficulty: 'normal' },
  { kind: 'bot', name: 'Bot 3', difficulty: 'normal' },
]

const settings: Settings = { ...classicMode.settings }

describe('getDeedInfo', () => {
  it('returns null for out-of-range tile indexes', () => {
    const game = buildFixtureGame(seats, settings)
    expect(getDeedInfo(game, -1)).toBeNull()
    expect(getDeedInfo(game, 40)).toBeNull()
  })

  it('describes unowned, full-set, house, hotel, and mortgaged properties', () => {
    const game = buildFixtureGame(seats, settings)

    const unowned = getDeedInfo(game, 21)
    expect(unowned).toMatchObject({
      kind: 'property',
      tileIndex: 21,
      owner: null,
      mortgaged: false,
      activeRung: 'none',
    })

    // #8 belongs to Hoan Kiem full set owned by p3, 0 houses, doubleRentOnFullSet=true
    const fullSet = getDeedInfo(game, 8)
    expect(fullSet).toMatchObject({
      kind: 'property',
      ownsFullSet: true,
      doubleRentOnFullSet: true,
      activeRung: 'fullSet',
      rentLadder: { base: 6, fullSet: 12 },
    })

    // #1 owned by p1 with 2 houses (Old Quarter has 2 tiles #1 and #3, both owned by p1)
    const twoHouses = getDeedInfo(game, 1)
    expect(twoHouses).toMatchObject({
      kind: 'property',
      ownsFullSet: true,
      houses: 2,
      activeRung: 'h2',
    })

    // #6 owned by p3 with hotel (5 houses)
    const hotel = getDeedInfo(game, 6)
    expect(hotel).toMatchObject({
      kind: 'property',
      houses: 5,
      activeRung: 'hotel',
    })

    // #37 mortgaged by p0
    const mortgaged = getDeedInfo(game, 37)
    expect(mortgaged).toMatchObject({
      kind: 'property',
      mortgaged: true,
      activeRung: 'none',
    })
  })

  it('describes rails and utilities with active ownership counts', () => {
    const game = buildFixtureGame(seats, settings)

    const rail = getDeedInfo(game, 5)
    expect(rail).toMatchObject({
      kind: 'rail',
      ownedInGroup: 3,
      activeCount: 3,
      rentLadder: [25, 50, 100, 200],
    })

    const util = getDeedInfo(game, 12)
    expect(util).toMatchObject({
      kind: 'utility',
      ownedInGroup: 2,
      multipliers: [4, 10],
    })
  })

  it('describes non-buyable tiles cleanly', () => {
    const game = buildFixtureGame(seats, settings)
    expect(getDeedInfo(game, 0)).toMatchObject({
      kind: 'start',
      goSalary: settings.goSalary,
      landOnGoBonus: settings.landOnGoBonus,
    })
    expect(getDeedInfo(game, 4)).toMatchObject({ kind: 'tax' })
    expect(getDeedInfo(game, 10)).toMatchObject({ kind: 'jail', jailFine: settings.jailFine })
    expect(getDeedInfo(game, 20)).toMatchObject({
      kind: 'parking',
      freeParkingJackpot: false,
      pot: 0,
    })
    const jackpotGame = buildFixtureGame(seats, { ...settings, freeParkingJackpot: true })
    expect(getDeedInfo(jackpotGame, 20)).toMatchObject({
      kind: 'parking',
      freeParkingJackpot: true,
      pot: 320,
    })
    expect(getDeedInfo(game, 30)).toMatchObject({ kind: 'goToJail', jailFine: settings.jailFine })
    expect(getDeedInfo(game, 2)?.kind).toBe('event')
  })

  it('exposes rentBlockedByJail, allowMortgage, and mortgageFee-adjusted unmortgageCost', () => {
    const game = buildFixtureGame(seats, {
      ...settings,
      noRentInJail: true,
      allowMortgage: false,
      mortgageFee: false,
    })
    if (game.state.players[1]) game.state.players[1].inJail = true
    const deed = getDeedInfo(game, 1)
    expect(deed).toMatchObject({
      kind: 'property',
      rentBlockedByJail: true,
      allowMortgage: false,
      mortgageFee: false,
      activeRung: 'none',
      unmortgageCost: 30,
    })
  })

  it('exposes buyoutPrice for owned non-mortgaged non-hotel tiles when allowBuyout is true', () => {
    const game = buildFixtureGame(seats, { ...settings, allowBuyout: true })

    // #21 unowned
    expect(getDeedInfo(game, 21)).toMatchObject({
      kind: 'property',
      allowBuyout: true,
      buyoutPrice: null,
    })

    // #8 owned, 0 houses, price 100 -> 200
    expect(getDeedInfo(game, 8)).toMatchObject({
      kind: 'property',
      allowBuyout: true,
      buyoutPrice: 200,
    })

    // #1 owned, 2 houses, price 60, houseCost 50 -> 2 * (60 + 100) = 320
    expect(getDeedInfo(game, 1)).toMatchObject({
      kind: 'property',
      allowBuyout: true,
      buyoutPrice: 320,
    })

    // #6 owned, hotel (5 houses) -> protected (null)
    expect(getDeedInfo(game, 6)).toMatchObject({
      kind: 'property',
      allowBuyout: true,
      buyoutPrice: null,
    })

    // #37 mortgaged -> null
    expect(getDeedInfo(game, 37)).toMatchObject({
      kind: 'property',
      allowBuyout: true,
      buyoutPrice: null,
    })

    // #5 rail owned, price 200 -> 400
    expect(getDeedInfo(game, 5)).toMatchObject({
      kind: 'rail',
      allowBuyout: true,
      buyoutPrice: 400,
    })

    // #12 utility owned, price 150 -> 300
    expect(getDeedInfo(game, 12)).toMatchObject({
      kind: 'utility',
      allowBuyout: true,
      buyoutPrice: 300,
    })
  })
})
