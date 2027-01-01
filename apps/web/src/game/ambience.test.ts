import { describe, expect, it } from 'vitest'
import { AIR, drift } from './ambience'
import { seeded } from './seeded'
import { renderClip } from './synth'

describe('ambience', () => {
  it('drifts within bounds and never settles into a period', () => {
    for (const layers of Object.values(AIR)) {
      for (const layer of layers) {
        const rand = seeded(7)
        const moves = Array.from({ length: 200 }, () => drift(layer, rand))
        for (const m of moves) {
          expect(m.level).toBeGreaterThanOrEqual(layer.level[0])
          expect(m.level).toBeLessThanOrEqual(layer.level[1])
          expect(m.hz).toBeGreaterThanOrEqual(layer.hz[0])
          expect(m.hz).toBeLessThanOrEqual(layer.hz[1])
          expect(m.seconds).toBeGreaterThanOrEqual(3)
        }
        expect(new Set(moves.map((m) => m.seconds.toFixed(2))).size).toBeGreaterThan(150)
      }
    }
  })

  it('loops its air without a click, a beat or a recognisable event', () => {
    const sr = 22050
    const d = renderClip({ kind: 'air' }, sr)
    expect(d.length / sr).toBeGreaterThan(20)
    expect(d.every(Number.isFinite)).toBe(true)

    const step = (i: number) => Math.abs((d[(i + 1) % d.length] ?? 0) - (d[i] ?? 0))
    let biggest = 0
    for (let i = 0; i < d.length - 1; i += 1) biggest = Math.max(biggest, step(i))
    expect(step(d.length - 1)).toBeLessThanOrEqual(biggest)

    // Loudness per half second stays level: nothing in the recording stands out on each pass.
    const win = sr / 2
    const loud: number[] = []
    for (let at = 0; at + win <= d.length; at += win) {
      let sum = 0
      for (let i = at; i < at + win; i += 1) sum += (d[i] ?? 0) ** 2
      loud.push(Math.sqrt(sum / win))
    }
    expect(Math.max(...loud) / Math.min(...loud)).toBeLessThan(1.6)
  })
})
