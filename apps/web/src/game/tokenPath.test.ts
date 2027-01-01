import { describe, expect, it } from 'vitest'
import { computeHopPath, computeMoveDurationMs, hopSegmentDurationSec } from './tokenPath'

describe('computeHopPath', () => {
  it('returns empty path when staying on the same tile', () => {
    expect(computeHopPath(5, 5)).toEqual([])
  })

  it('steps clockwise one tile at a time for forward moves', () => {
    expect(computeHopPath(0, 5)).toEqual([1, 2, 3, 4, 5])
  })

  it('wraps around the end of the board clockwise', () => {
    expect(computeHopPath(38, 2)).toEqual([39, 0, 1, 2])
  })

  it('steps backwards for short pull-back moves (up to 3 tiles)', () => {
    expect(computeHopPath(10, 7)).toEqual([9, 8, 7])
    expect(computeHopPath(1, 39)).toEqual([0, 39])
  })

  it('goes the long way round when the move is known to be forward', () => {
    const path = computeHopPath(3, 1, 24, { forward: true })
    expect(path).toHaveLength(22)
    expect(path.slice(-3)).toEqual([23, 0, 1])
  })

  it('jumps directly in one step when direct option is true', () => {
    expect(computeHopPath(30, 10, 40, { direct: true })).toEqual([10])
  })

  it('throws when from or to is out of range', () => {
    expect(() => computeHopPath(-1, 5)).toThrow()
    expect(() => computeHopPath(0, 40)).toThrow()
  })
})

describe('hop timing helpers', () => {
  it('keeps short rolls readable and caps long card trips briskly', () => {
    expect(hopSegmentDurationSec(0)).toBe(0)
    expect(hopSegmentDurationSec(4)).toBeCloseTo(0.15, 5)
    expect(hopSegmentDurationSec(10)).toBeCloseTo(0.085, 5)
    const longSeg = hopSegmentDurationSec(25)
    expect(longSeg).toBeGreaterThanOrEqual(0.036)
    expect(25 * longSeg).toBeLessThanOrEqual(1.4)
  })

  it('computes total move duration including settle beat', () => {
    expect(computeMoveDurationMs(5, 5)).toBe(0)
    const dur = computeMoveDurationMs(0, 7)
    expect(dur).toBeGreaterThan(600)
    expect(dur).toBeLessThan(1500)
    const directDur = computeMoveDurationMs(30, 10, 40, { direct: true })
    expect(directDur).toBeLessThan(500)
  })
})
