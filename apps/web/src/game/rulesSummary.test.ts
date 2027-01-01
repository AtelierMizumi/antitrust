import { classicMode, hardcoreMode, houseRulesMode, quickMode } from '@antitrust/content'
import { describe, expect, it } from 'vitest'
import { countAdvancedOverrides, countCustomizedRules, detectMatchingModeId } from './rulesSummary'

describe('rulesSummary', () => {
  it('matches all four built-in presets while ignoring maxPlayers', () => {
    expect(detectMatchingModeId({ ...classicMode.settings, maxPlayers: 12 })).toBe('classic')
    expect(detectMatchingModeId({ ...quickMode.settings, maxPlayers: 8 })).toBe('quick')
    expect(detectMatchingModeId({ ...houseRulesMode.settings, maxPlayers: 6 })).toBe('house-rules')
    expect(detectMatchingModeId({ ...hardcoreMode.settings, maxPlayers: 10 })).toBe('hardcore')
    expect(
      detectMatchingModeId({
        ...classicMode.settings,
        snakeEyesBonus: 150,
      }),
    ).toBe('custom')
  })

  it('counts customized fields relative to classicMode.settings', () => {
    expect(countCustomizedRules(classicMode.settings)).toBe(0)
    expect(countCustomizedRules({ ...classicMode.settings, maxPlayers: 12 })).toBe(0)
    expect(
      countCustomizedRules({
        ...classicMode.settings,
        allowMortgage: false,
        noRentInJail: true,
        snakeEyesBonus: 200,
      }),
    ).toBe(3)
    expect(
      detectMatchingModeId({
        ...classicMode.settings,
        allowBuyout: true,
      }),
    ).toBe('custom')
    expect(
      countCustomizedRules({
        ...classicMode.settings,
        allowBuyout: true,
      }),
    ).toBe(1)
  })

  it('counts advanced overrides independently of core toggles', () => {
    expect(countAdvancedOverrides(classicMode.settings)).toBe(0)
    expect(
      countAdvancedOverrides({
        ...classicMode.settings,
        freeParkingJackpot: true,
        noRentInJail: true,
        allowBuyout: true,
      }),
    ).toBe(0)
    expect(
      countAdvancedOverrides({
        ...classicMode.settings,
        startingProperties: 2,
        monopolyWinCount: 3,
        bankruptcyAssets: 'bank',
        snakeEyesBonus: 200,
        firstLapNoBuy: true,
        tripleDoublesToJail: false,
        maxJailTurns: 2,
        requireMonopolyToBuild: false,
      }),
    ).toBe(8)
  })
})
