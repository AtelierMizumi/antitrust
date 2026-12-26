import { describe, expect, it } from 'vitest'
import { createDiceThrow, DIE_SIZE, dieTargetRotation, sampleDiceThrow } from './dicePhysics'

describe('dieTargetRotation', () => {
  it('returns distinct Euler rotations for every face 1..6', () => {
    const seen = new Set<string>()
    for (let face = 1; face <= 6; face += 1) {
      const r = dieTargetRotation(face)
      seen.add(`${r.x.toFixed(3)},${r.y.toFixed(3)},${r.z.toFixed(3)}`)
    }
    expect(seen.size).toBe(6)
  })
})

describe('createDiceThrow / sampleDiceThrow', () => {
  it('stays above tray floor and inside tray bounds throughout the throw', () => {
    const trayHalfW = 2.6
    const trayHalfD = 1.6
    const throwState = createDiceThrow([3, 6], 0.85, 42, trayHalfW, trayHalfD)

    for (let step = 0; step <= 40; step += 1) {
      const t = step * 0.05
      const sample = sampleDiceThrow(throwState, t)
      for (const die of sample.dice) {
        expect(die.y).toBeGreaterThanOrEqual(DIE_SIZE / 2 - 1e-6)
        expect(Math.abs(die.x)).toBeLessThanOrEqual(trayHalfW)
        expect(Math.abs(die.z)).toBeLessThanOrEqual(trayHalfD)
      }
    }
  })

  it('settles onto exact target rotations without overlapping dice', () => {
    const throwState = createDiceThrow([2, 5], 0.6, 123, 2.6, 1.6)
    const end = sampleDiceThrow(throwState, 3)

    expect(end.settled).toBe(true)
    const [d0, d1] = end.dice
    expect(Math.hypot(d0.x - d1.x, d0.z - d1.z)).toBeGreaterThanOrEqual(DIE_SIZE * 1.4)

    const target0 = dieTargetRotation(2)
    const target1 = dieTargetRotation(5)
    expect(d0.rotX).toBeCloseTo(target0.x, 4)
    expect(d0.rotZ).toBeCloseTo(target0.z, 4)
    expect(d1.rotX).toBeCloseTo(target1.x, 4)
    expect(d1.rotZ).toBeCloseTo(target1.z, 4)
  })

  it('throws higher when power is increased', () => {
    const soft = createDiceThrow([4, 4], 0.2, 77, 2.6, 1.6)
    const hard = createDiceThrow([4, 4], 1.0, 77, 2.6, 1.6)

    const peak = (state: ReturnType<typeof createDiceThrow>) => {
      let maxY = 0
      for (let i = 0; i <= 30; i += 1) {
        const s = sampleDiceThrow(state, i * 0.04)
        maxY = Math.max(maxY, s.dice[0].y)
      }
      return maxY
    }

    expect(peak(hard)).toBeGreaterThan(peak(soft))
  })
})
