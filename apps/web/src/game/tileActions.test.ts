import { classicMode } from '@antitrust/content'
import { describe, expect, it } from 'vitest'
import { buildFixtureGame } from './fixtures'
import { checkTileAction, houseRefund, unmortgageCost } from './tileActions'

const seats = [
  { kind: 'human', name: 'Bạn', difficulty: 'normal' },
  { kind: 'bot', name: 'Bot 1', difficulty: 'normal' },
  { kind: 'bot', name: 'Bot 2', difficulty: 'normal' },
  { kind: 'bot', name: 'Bot 3', difficulty: 'normal' },
] as const

describe('unmortgageCost', () => {
  it('is half the price plus 10% rounded up', () => {
    expect(unmortgageCost(350)).toBe(193)
    expect(unmortgageCost(100)).toBe(55)
    expect(unmortgageCost(200)).toBe(110)
  })
})

describe('houseRefund', () => {
  it('refunds half the house cost', () => {
    expect(houseRefund(150)).toBe(75)
    expect(houseRefund(50)).toBe(25)
  })
})

describe('checkTileAction', () => {
  const game = buildFixtureGame(seats, classicMode.settings)
  // p0 owns 26 (1 house), 27, 29 in the Dong Da group and a mortgaged 36.

  it('allows building on the tile with the fewest houses (even build)', () => {
    expect(checkTileAction(game, 0, 27, 'build')).toEqual({ ok: true, reasonKey: null })
    expect(checkTileAction(game, 0, 29, 'build')).toEqual({ ok: true, reasonKey: null })
  })

  it('blocks building above the even-build floor', () => {
    expect(checkTileAction(game, 0, 26, 'build')).toEqual({
      ok: false,
      reasonKey: 'manage.r_evenBuild',
    })
  })

  it('blocks building without the full group', () => {
    // p3 owns only #31 of the Thanh Xuan set.
    expect(checkTileAction(game, 3, 31, 'build').reasonKey).toBe('manage.r_fullSetNeeded')
  })

  it('blocks selling houses where there are none', () => {
    expect(checkTileAction(game, 0, 29, 'sellHouses').reasonKey).toBe('manage.r_noHouses')
  })

  it('allows selling from the tallest tile under even build', () => {
    // p1 owns #1 (2 houses) and #3 (1 house) in Old Quarter.
    expect(checkTileAction(game, 1, 1, 'sellHouses')).toEqual({ ok: true, reasonKey: null })
    expect(checkTileAction(game, 1, 3, 'sellHouses').reasonKey).toBe('manage.r_evenBuildMax')
  })

  it('blocks mortgaging a group that has houses', () => {
    expect(checkTileAction(game, 0, 27, 'mortgage').reasonKey).toBe('manage.r_hasHouses')
  })

  it('blocks mortgaging an already mortgaged tile', () => {
    expect(checkTileAction(game, 0, 37, 'mortgage').reasonKey).toBe('manage.r_mortgaged')
  })

  it('allows mortgaging a houseless street', () => {
    const mortgaged = structuredClone(game)
    mortgaged.state.tiles[26] = { owner: 0, mortgaged: false, houses: 0 }
    expect(checkTileAction(mortgaged, 0, 26, 'mortgage')).toEqual({ ok: true, reasonKey: null })
  })

  it('allows unmortgaging when the cash covers the fee', () => {
    expect(checkTileAction(game, 0, 37, 'unmortgage')).toEqual({ ok: true, reasonKey: null })
    expect(checkTileAction(game, 0, 26, 'unmortgage').reasonKey).toBe('manage.r_notMortgaged')
  })

  it('blocks unmortgaging without cash', () => {
    const poor = structuredClone(game)
    if (poor.state.players[0]) poor.state.players[0].cash = 10
    expect(checkTileAction(poor, 0, 37, 'unmortgage').reasonKey).toBe('manage.r_cantAfford')
  })

  it('blocks building without cash', () => {
    const poor = structuredClone(game)
    if (poor.state.players[0]) poor.state.players[0].cash = 0
    expect(checkTileAction(poor, 0, 27, 'build').reasonKey).toBe('manage.r_cantAfford')
  })
})
