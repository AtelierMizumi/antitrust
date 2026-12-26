export type EnvironmentId = 'park-day' | 'cafe-evening' | 'rooftop-sunset'

export interface EnvironmentSpec {
  id: EnvironmentId
  available: boolean
  labelKey: string
  subtitleKey: string
  themeColor: string
}

export const DEFAULT_ENVIRONMENT: EnvironmentId = 'park-day'

export const ENVIRONMENTS: readonly EnvironmentSpec[] = [
  {
    id: 'park-day',
    available: true,
    labelKey: 'env.parkDay',
    subtitleKey: 'env.parkDayDesc',
    themeColor: '#DCEFD8',
  },
  {
    id: 'cafe-evening',
    available: false,
    labelKey: 'env.cafeEvening',
    subtitleKey: 'env.cafeEveningDesc',
    themeColor: '#2B2118',
  },
  {
    id: 'rooftop-sunset',
    available: false,
    labelKey: 'env.rooftopSunset',
    subtitleKey: 'env.rooftopSunsetDesc',
    themeColor: '#3B2848',
  },
]

export function getEnvironment(id: EnvironmentId): EnvironmentSpec {
  return ENVIRONMENTS.find((env) => env.id === id) ?? (ENVIRONMENTS[0] as EnvironmentSpec)
}

export function isEnvironmentAvailable(id: EnvironmentId): boolean {
  return getEnvironment(id).available
}
