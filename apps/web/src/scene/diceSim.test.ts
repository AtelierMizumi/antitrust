import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { diceSettleDurationMs } from '../game/choreography'
import { DIE_SIZE, FACE_NORMALS, sampleThrow, simulateThrow } from './diceSim'

const TRAY = { halfW: 2.45, halfD: 1.45 }

function topFace(q: THREE.Quaternion): number {
  let best = 0
  let bestY = -2
  for (const [value, n] of Object.entries(FACE_NORMALS)) {
    const y = new THREE.Vector3(...n).applyQuaternion(q).y
    if (y > bestY) {
      bestY = y
      best = Number(value)
    }
  }
  expect(bestY).toBeGreaterThan(0.999)
  return best
}

describe('simulateThrow', () => {
  it('always lands on the authoritative engine values, flat on the floor', () => {
    for (let a = 1; a <= 6; a += 1) {
      for (let b = 1; b <= 6; b += 1) {
        const sim = simulateThrow({ values: [a, b], power: 0.6, seed: a * 31 + b, ...TRAY })
        const end = sampleThrow(sim, 10)
        expect(end.settled).toBe(true)
        expect(topFace(end.dice[0].quaternion)).toBe(a)
        expect(topFace(end.dice[1].quaternion)).toBe(b)
        for (const d of end.dice) expect(d.position.y).toBeCloseTo(DIE_SIZE / 2, 1)
      }
    }
  })

  it('keeps dice inside the tray, above the floor and never intersecting at rest', () => {
    for (let seed = 1; seed <= 24; seed += 1) {
      const sim = simulateThrow({ values: [3, 6], power: (seed % 10) / 10, seed, ...TRAY })
      for (let t = 0; t < 2.5; t += 0.04) {
        for (const d of sampleThrow(sim, t).dice) {
          expect(Math.abs(d.position.x)).toBeLessThanOrEqual(TRAY.halfW)
          expect(Math.abs(d.position.z)).toBeLessThanOrEqual(TRAY.halfD)
          expect(d.position.y).toBeGreaterThan(DIE_SIZE * 0.42)
        }
      }
      const [d0, d1] = sampleThrow(sim, 10).dice
      expect(d0.position.distanceTo(d1.position)).toBeGreaterThanOrEqual(DIE_SIZE * 0.97)
    }
  })

  it('is deterministic per seed so every P2P peer watches the same throw', () => {
    const input = { values: [2, 5] as [number, number], power: 0.8, seed: 99, ...TRAY }
    const a = sampleThrow(simulateThrow(input), 0.5).dice[0].position
    const b = sampleThrow(simulateThrow(input), 0.5).dice[0].position
    expect(a.toArray()).toEqual(b.toArray())
  })

  it('comes to rest before the choreography lets the pawn move', () => {
    for (const power of [0.15, 0.6, 1]) {
      const sim = simulateThrow({ values: [4, 4], power, seed: 7, ...TRAY })
      expect(sim.duration * 1000).toBeLessThanOrEqual(diceSettleDurationMs(power))
    }
  })

  it('records impacts inside the throw so sound can match contact', () => {
    const sim = simulateThrow({ values: [1, 2], power: 0.8, seed: 5, ...TRAY })
    expect(sim.impacts.length).toBeGreaterThan(2)
    for (const i of sim.impacts) {
      expect(i.time).toBeLessThanOrEqual(sim.duration)
      expect(i.strength).toBeGreaterThan(0)
      expect(i.strength).toBeLessThanOrEqual(1)
    }
  })
})
