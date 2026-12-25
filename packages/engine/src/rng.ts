/**
 * Deterministic xoshiro128** PRNG. Zero I/O, zero globals, JSON-safe state.
 */

function rotl(x: number, k: number): number {
  return ((x << k) | (x >>> (32 - k))) >>> 0
}

function splitMix32(state: { value: number }): number {
  state.value = (state.value + 0x9e3779b9) >>> 0
  let z = state.value
  z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0
  z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0
  return (z ^ (z >>> 16)) >>> 0
}

export function seedRng(seed: number): [number, number, number, number] {
  const s = { value: seed >>> 0 }
  const out: [number, number, number, number] = [
    splitMix32(s),
    splitMix32(s),
    splitMix32(s),
    splitMix32(s),
  ]
  if ((out[0] | out[1] | out[2] | out[3]) === 0) {
    out[0] = 0x6d2b79f5
  }
  return out
}

export function nextU32(rng: number[]): number {
  const s0 = (rng[0] ?? 0) >>> 0
  const s1 = (rng[1] ?? 0) >>> 0
  let s2 = (rng[2] ?? 0) >>> 0
  let s3 = (rng[3] ?? 0) >>> 0

  const result = Math.imul(rotl(Math.imul(s1, 5) >>> 0, 7), 9) >>> 0
  const t = (s1 << 9) >>> 0

  s2 ^= s0
  s3 ^= s1
  const n1 = (s1 ^ s2) >>> 0
  const n0 = (s0 ^ s3) >>> 0
  s2 = (s2 ^ t) >>> 0
  s3 = rotl(s3, 11)

  rng[0] = n0
  rng[1] = n1
  rng[2] = s2 >>> 0
  rng[3] = s3 >>> 0

  return result
}

export function nextInt(rng: number[], maxExclusive: number): number {
  if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) {
    throw new RangeError(`maxExclusive must be a positive integer, got ${maxExclusive}`)
  }
  const max = maxExclusive >>> 0
  const limit = Math.floor(0x1_0000_0000 / max) * max
  while (true) {
    const r = nextU32(rng)
    if (r < limit) return r % max
  }
}

export function rollDice(rng: number[]): [number, number] {
  return [nextInt(rng, 6) + 1, nextInt(rng, 6) + 1]
}

export function shuffleInPlace<T>(items: T[], rng: number[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = nextInt(rng, i + 1)
    const tmp = items[i]
    items[i] = items[j] as T
    items[j] = tmp as T
  }
  return items
}
