import { describe, expect, it } from 'vitest'
import { PEEL_SNAP_THRESHOLD, peelProgressFromDrag, shouldSnapReveal } from './cardPeel'

describe('cardPeel', () => {
  it('returns 0 for zero drag or degenerate card dimensions', () => {
    expect(peelProgressFromDrag(0, 0, 280, 380)).toBe(0)
    expect(peelProgressFromDrag(100, 100, 0, 380)).toBe(0)
  })

  it('scales drag distance smoothly into [0, 1] and clamps large drags', () => {
    const partial = peelProgressFromDrag(-90, -60, 280, 380)
    expect(partial).toBeGreaterThan(0)
    expect(partial).toBeLessThan(1)

    expect(peelProgressFromDrag(-400, -400, 280, 380)).toBe(1)
  })

  it('snaps open at or above PEEL_SNAP_THRESHOLD', () => {
    expect(shouldSnapReveal(PEEL_SNAP_THRESHOLD - 0.01)).toBe(false)
    expect(shouldSnapReveal(PEEL_SNAP_THRESHOLD)).toBe(true)
    expect(shouldSnapReveal(1)).toBe(true)
  })
})
