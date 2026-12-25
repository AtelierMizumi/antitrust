import type { GameState } from './types'

function canonicalize(value: unknown): unknown {
  if (value === null || typeof value !== 'object') {
    return value
  }
  if (Array.isArray(value)) {
    return value.map(canonicalize)
  }
  const obj = value as Record<string, unknown>
  const sorted: Record<string, unknown> = {}
  for (const key of Object.keys(obj).sort()) {
    const entry = obj[key]
    if (entry !== undefined) {
      sorted[key] = canonicalize(entry)
    }
  }
  return sorted
}

/**
 * Stable 16-hex fingerprint of a GameState (two independent 32-bit FNV-1a lanes).
 * Pure, synchronous, and identical across JS runtimes.
 */
export function hashState(state: GameState): string {
  const input = JSON.stringify(canonicalize(state))
  let h1 = 0x811c9dc5
  let h2 = 0x9e3779b9
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i)
    h1 ^= c
    h1 = Math.imul(h1, 0x01000193) >>> 0
    h2 ^= c ^ (i & 0xff)
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`
}
