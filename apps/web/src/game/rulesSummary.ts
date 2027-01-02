import type { Settings } from '@antitrust/content'
import { classicMode, MODES } from '@antitrust/content'

const COMPARED_KEYS: readonly (keyof Settings)[] = [
  'startingCash',
  'goSalary',
  'landOnGoBonus',
  'freeParkingJackpot',
  'doubleRentOnFullSet',
  'evenBuild',
  'auction',
  'auctionStyle',
  'auctionSeconds',
  'jailFine',
  'turnLimit',
  'bankruptciesToEnd',
  'turnTimerSeconds',
  'allowMortgage',
  'mortgageFee',
  'noRentInJail',
  'allowTrading',
  'allowBuyout',
  'randomizeTurnOrder',
  'requireMonopolyToBuild',
  'startingProperties',
  'monopolyWinCount',
  'bankruptcyAssets',
  'snakeEyesBonus',
  'firstLapNoBuy',
  'tripleDoublesToJail',
  'maxJailTurns',
]

const ADVANCED_KEYS: readonly (keyof Settings)[] = [
  'startingProperties',
  'monopolyWinCount',
  'bankruptcyAssets',
  'snakeEyesBonus',
  'maxJailTurns',
  'requireMonopolyToBuild',
  'firstLapNoBuy',
  'tripleDoublesToJail',
]

export function settingsMatchPreset(a: Settings, b: Settings): boolean {
  return COMPARED_KEYS.every((key) => a[key] === b[key])
}

/**
 * Returns the matching built-in preset id (ignoring `maxPlayers`), or `'custom'`
 * when any gameplay setting diverges from every preset.
 */
export function detectMatchingModeId(settings: Settings): string | 'custom' {
  for (const preset of MODES) {
    if (settingsMatchPreset(settings, preset.settings)) {
      return preset.id
    }
  }
  return 'custom'
}

/** Counts how many rule fields differ from `classicMode.settings` (ignoring `maxPlayers`). */
export function countCustomizedRules(settings: Settings): number {
  let count = 0
  for (const key of COMPARED_KEYS) {
    if (settings[key] !== classicMode.settings[key]) count += 1
  }
  return count
}

/** Counts active overrides inside the collapsible Advanced variants section. */
export function countAdvancedOverrides(settings: Settings): number {
  let count = 0
  for (const key of ADVANCED_KEYS) {
    if (settings[key] !== classicMode.settings[key]) count += 1
  }
  return count
}
