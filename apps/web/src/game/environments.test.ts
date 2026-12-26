import { afterEach, describe, expect, it } from 'vitest'
import {
  DEFAULT_ENVIRONMENT,
  ENVIRONMENTS,
  getEnvironmentTheme,
  loadSavedEnvironment,
  saveEnvironment,
} from './environments'

const HEX = /^#[0-9a-fA-F]{6}$/

function makeMemoryStorage() {
  const map = new Map<string, string>()
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v)
    },
    removeItem: (k: string) => {
      map.delete(k)
    },
    clear: () => {
      map.clear()
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    get length() {
      return map.size
    },
  }
}

describe('environments', () => {
  const originalStorage = globalThis.localStorage

  afterEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: originalStorage,
      configurable: true,
    })
  })

  it('marks all three living environments as available', () => {
    expect(ENVIRONMENTS.map((e) => e.id)).toEqual(['park-day', 'cafe-evening', 'rooftop-sunset'])
    for (const env of ENVIRONMENTS) {
      expect(env.available).toBe(true)
    }
  })

  it('provides distinct valid hex theme tokens for every environment', () => {
    const skies = new Set<string>()
    const woods = new Set<string>()

    for (const env of ENVIRONMENTS) {
      const theme = getEnvironmentTheme(env.id)
      expect(theme.skyHex).toMatch(HEX)
      expect(theme.fogHex).toMatch(HEX)
      expect(theme.woodBase).toMatch(HEX)
      expect(theme.woodGrain).toMatch(HEX)
      expect(theme.lightKey).toMatch(HEX)
      expect(theme.lightHemiSky).toMatch(HEX)
      expect(theme.lightHemiGround).toMatch(HEX)
      expect(theme.feltColors).toHaveLength(3)
      for (const c of theme.feltColors) expect(c).toMatch(HEX)
      skies.add(theme.skyHex)
      woods.add(theme.woodBase)
    }

    expect(skies.size).toBe(3)
    expect(woods.size).toBe(3)
  })

  it('persists and loads saved environment safely with fallback on invalid values', () => {
    const storage = makeMemoryStorage()
    Object.defineProperty(globalThis, 'localStorage', {
      value: storage,
      configurable: true,
    })

    expect(loadSavedEnvironment()).toBe(DEFAULT_ENVIRONMENT)
    saveEnvironment('cafe-evening')
    expect(loadSavedEnvironment()).toBe('cafe-evening')
    saveEnvironment('rooftop-sunset')
    expect(loadSavedEnvironment()).toBe('rooftop-sunset')

    storage.setItem('antitrust.environment', 'non-existent')
    expect(loadSavedEnvironment()).toBe(DEFAULT_ENVIRONMENT)
  })
})
