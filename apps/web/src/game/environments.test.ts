import { describe, expect, it } from 'vitest'
import {
  DEFAULT_ENVIRONMENT,
  ENVIRONMENTS,
  getEnvironment,
  isEnvironmentAvailable,
} from './environments'

describe('environments', () => {
  it('defaults to park-day (Hoan Kiem Park Day)', () => {
    expect(DEFAULT_ENVIRONMENT).toBe('park-day')
  })

  it('lists all three planned environments with only park-day available in Phase 1', () => {
    expect(ENVIRONMENTS.map((e) => e.id)).toEqual(['park-day', 'cafe-evening', 'rooftop-sunset'])
    expect(isEnvironmentAvailable('park-day')).toBe(true)
    expect(isEnvironmentAvailable('cafe-evening')).toBe(false)
    expect(isEnvironmentAvailable('rooftop-sunset')).toBe(false)
  })

  it('returns the matching spec from getEnvironment', () => {
    expect(getEnvironment('park-day')).toMatchObject({
      id: 'park-day',
      available: true,
      labelKey: 'env.parkDay',
      themeColor: '#DCEFD8',
    })
    expect(getEnvironment('cafe-evening')).toMatchObject({
      id: 'cafe-evening',
      available: false,
      labelKey: 'env.cafeEvening',
    })
    expect(getEnvironment('rooftop-sunset')).toMatchObject({
      id: 'rooftop-sunset',
      available: false,
      labelKey: 'env.rooftopSunset',
    })
  })
})
