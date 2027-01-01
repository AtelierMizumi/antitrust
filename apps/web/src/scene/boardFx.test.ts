import { describe, expect, it } from 'vitest'
import { cashFlights, dropBounce, hopPose, TileSprings } from './boardFx'
import { STAMP_HIT, slamPose } from './streetFx'

describe('hopPose', () => {
  it('starts and ends on the tile and peaks in between', () => {
    expect(hopPose(0, false).y).toBeCloseTo(0)
    expect(hopPose(1, false).y).toBeCloseTo(0)
    expect(hopPose(0.5, false).y).toBeGreaterThan(0.4)
  })
  it('crouches on contact and stretches in flight, keeping volume', () => {
    expect(hopPose(0, false).squash).toBeLessThan(0.95)
    expect(hopPose(0.45, false).squash).toBeGreaterThan(1)
  })
  it('travels monotonically from 0 to 1', () => {
    let prev = 0
    for (let u = 0; u <= 1; u += 0.05) {
      const { travel } = hopPose(u, false)
      expect(travel).toBeGreaterThanOrEqual(prev)
      prev = travel
    }
    expect(hopPose(1, false).travel).toBeCloseTo(1)
  })
})

describe('TileSprings', () => {
  it('dips under a landing and comes back to rest', () => {
    const s = new TileSprings(4)
    s.kick(2, -2)
    let lowest = 0
    for (let i = 0; i < 20; i += 1) {
      s.step(1 / 60)
      lowest = Math.min(lowest, s.offset(2))
    }
    expect(lowest).toBeLessThan(-0.03)
    expect(s.offset(1)).toBe(0)
    for (let i = 0; i < 240; i += 1) s.step(1 / 60)
    expect(s.offset(2)).toBe(0)
  })
  it('stays stable when a frame is dropped', () => {
    const s = new TileSprings(1)
    s.kick(0, 3)
    for (let i = 0; i < 60; i += 1) s.step(0.08)
    expect(Math.abs(s.offset(0))).toBeLessThan(0.01)
  })
})

describe('dropBounce', () => {
  it('falls from full height and settles at zero', () => {
    expect(dropBounce(0)).toBeCloseTo(1)
    expect(dropBounce(1)).toBeCloseTo(0)
    expect(dropBounce(2)).toBe(0)
  })
})

describe('cashFlights', () => {
  it('sends rent from payer to owner', () => {
    expect(cashFlights([100, 100, 50], [60, 140, 50])).toEqual([{ from: 0, to: 1, amount: 40 }])
  })
  it('routes unmatched money through the bank', () => {
    expect(cashFlights([100, 100], [300, 100])).toEqual([{ from: 'bank', to: 0, amount: 200 }])
    expect(cashFlights([100, 100], [40, 100])).toEqual([{ from: 0, to: 'bank', amount: 60 }])
  })
  it('splits a card payment across several players', () => {
    const f = cashFlights([100, 100, 100], [80, 110, 110])
    expect(f).toEqual([
      { from: 0, to: 1, amount: 10 },
      { from: 0, to: 2, amount: 10 },
    ])
  })
})

describe('slamPose', () => {
  it('starts and ends on the tile, peaks late, and lands facing the way it left', () => {
    expect(slamPose(0)).toEqual({ y: 0, turn: 0 })
    expect(slamPose(STAMP_HIT)).toEqual({ y: 0, turn: 0 })
    const ys = Array.from({ length: 50 }, (_, i) => slamPose((i / 50) * STAMP_HIT).y)
    expect(ys.indexOf(Math.max(...ys))).toBeGreaterThan(27)
    expect(slamPose(STAMP_HIT * 0.999).turn).toBeCloseTo(Math.PI * 2, 2)
  })
})
