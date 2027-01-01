import { describe, expect, it } from 'vitest'
import { MODES, renderEffect, SOUND_EFFECTS, STEP_RANGE, stepDegree, stepFrequency } from './synth'

const SR = 22050
const peak = (d: Float32Array) => d.reduce((m, v) => Math.max(m, Math.abs(v)), 0)

describe('renderEffect', () => {
  it.each(SOUND_EFFECTS)('%s is audible, never clips and ends in silence', (fx) => {
    const d = renderEffect(fx, 'bac', SR)
    expect(d.every(Number.isFinite)).toBe(true)
    expect(peak(d)).toBeGreaterThan(0.05)
    expect(peak(d)).toBeLessThanOrEqual(1)
    expect(peak(d.slice(-20))).toBeLessThan(0.01)
    expect(Math.abs(d[0] ?? 1)).toBeLessThan(0.05)
  })

  it('is deterministic, and no two effects are the same sound', () => {
    const prints = SOUND_EFFECTS.map((fx) => {
      const d = renderEffect(fx, 'bac', SR)
      expect(renderEffect(fx, 'bac', SR)).toEqual(d)
      return Array.from(d.slice(0, 3000)).join()
    })
    expect(new Set(prints).size).toBe(SOUND_EFFECTS.length)
  })
})

describe('the board as an instrument', () => {
  it.each([24, 40])('gives all %i tiles a note in range, without big leaps', (n) => {
    for (let i = 0; i < n; i += 1) {
      const d = stepDegree(i, n)
      expect(d).toBeGreaterThanOrEqual(0)
      expect(d).toBeLessThan(STEP_RANGE)
      expect(Math.abs(d - stepDegree((i + 1) % n, n))).toBeLessThanOrEqual(4)
    }
  })

  it('rises an octave every five degrees, and each scene mode is its own scale', () => {
    for (const mode of MODES)
      expect(stepFrequency(5, mode) / stepFrequency(0, mode)).toBeCloseTo(2, 5)
    const scales = MODES.map((m) =>
      [0, 1, 2, 3, 4].map((d) => stepFrequency(d, m).toFixed(1)).join(),
    )
    expect(new Set(scales).size).toBe(MODES.length)
  })
})
