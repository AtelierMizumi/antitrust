export type EnvironmentId = 'park-day' | 'cafe-evening' | 'rooftop-sunset'

export interface EnvironmentSpec {
  id: EnvironmentId
  available: boolean
  labelKey: string
  subtitleKey: string
  themeColor: string
  accentHex: string
}

export interface EnvironmentTheme {
  skyHex: string
  fogHex: string
  fogNear: number
  fogFar: number
  woodBase: string
  woodGrain: string
  feltColors: readonly [string, string, string]
  lightKey: string
  lightKeyIntensity: number
  lightKeyPos: readonly [number, number, number]
  lightHemiSky: string
  lightHemiGround: string
  lightHemiIntensity: number
  lightFill: string
  lightFillIntensity: number
}

export const DEFAULT_ENVIRONMENT: EnvironmentId = 'park-day'
const STORAGE_KEY = 'antitrust.environment'

export const ENVIRONMENTS: readonly EnvironmentSpec[] = [
  {
    id: 'park-day',
    available: true,
    labelKey: 'env.parkDay',
    subtitleKey: 'env.parkDayDesc',
    themeColor: '#DCEFD8',
    accentHex: '#2B4A3E',
  },
  {
    id: 'cafe-evening',
    available: true,
    labelKey: 'env.cafeEvening',
    subtitleKey: 'env.cafeEveningDesc',
    themeColor: '#2B2118',
    accentHex: '#F4C05A',
  },
  {
    id: 'rooftop-sunset',
    available: true,
    labelKey: 'env.rooftopSunset',
    subtitleKey: 'env.rooftopSunsetDesc',
    themeColor: '#5B3559',
    accentHex: '#FF9B62',
  },
]

export const ENVIRONMENT_THEMES: Record<EnvironmentId, EnvironmentTheme> = {
  'park-day': {
    skyHex: '#DCEFD8',
    fogHex: '#DCEFD8',
    fogNear: 32,
    fogFar: 68,
    woodBase: '#C89B6E',
    woodGrain: '#7D512C',
    feltColors: ['#3C6A57', '#2B4A3E', '#1F372E'],
    lightKey: '#FFF5E0',
    lightKeyIntensity: 1.3,
    lightKeyPos: [14, 24, 12],
    lightHemiSky: '#FFFDF7',
    lightHemiGround: '#9CC49A',
    lightHemiIntensity: 1.2,
    lightFill: '#CBE8E2',
    lightFillIntensity: 0.4,
  },
  'cafe-evening': {
    skyHex: '#231812',
    fogHex: '#231812',
    fogNear: 28,
    fogFar: 62,
    woodBase: '#6A4228',
    woodGrain: '#3C2214',
    feltColors: ['#365246', '#243B32', '#172822'],
    lightKey: '#FFD6A1',
    lightKeyIntensity: 1.22,
    lightKeyPos: [10, 21, 10],
    lightHemiSky: '#FFDEC0',
    lightHemiGround: '#4A2E1C',
    lightHemiIntensity: 0.92,
    lightFill: '#98B4D4',
    lightFillIntensity: 0.36,
  },
  'rooftop-sunset': {
    skyHex: '#462B4D',
    fogHex: '#7A465C',
    fogNear: 30,
    fogFar: 66,
    woodBase: '#A96C4A',
    woodGrain: '#6D3E25',
    feltColors: ['#365363', '#263C47', '#192933'],
    lightKey: '#FFB87C',
    lightKeyIntensity: 1.38,
    lightKeyPos: [18, 13, -10],
    lightHemiSky: '#FFD4BA',
    lightHemiGround: '#4D324E',
    lightHemiIntensity: 1.0,
    lightFill: '#99A9E0',
    lightFillIntensity: 0.45,
  },
}

export function getEnvironment(id: EnvironmentId): EnvironmentSpec {
  return ENVIRONMENTS.find((env) => env.id === id) ?? (ENVIRONMENTS[0] as EnvironmentSpec)
}

export function getEnvironmentTheme(id: EnvironmentId): EnvironmentTheme {
  return ENVIRONMENT_THEMES[id] ?? ENVIRONMENT_THEMES[DEFAULT_ENVIRONMENT]
}

export function isEnvironmentAvailable(id: EnvironmentId): boolean {
  return getEnvironment(id).available
}

function isEnvironmentId(value: string): value is EnvironmentId {
  return ENVIRONMENTS.some((env) => env.id === value)
}

export function loadSavedEnvironment(): EnvironmentId {
  try {
    const storage = globalThis.localStorage
    if (!storage) return DEFAULT_ENVIRONMENT
    const raw = storage.getItem(STORAGE_KEY)
    if (raw && isEnvironmentId(raw)) return raw
    return DEFAULT_ENVIRONMENT
  } catch {
    return DEFAULT_ENVIRONMENT
  }
}

export function saveEnvironment(id: EnvironmentId): void {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, id)
  } catch {
    // Storage may be unavailable in private browsing or restricted contexts.
  }
}
