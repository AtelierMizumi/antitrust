import { describe, expect, it } from 'vitest'
import { buildBoardLayout, type CenterRect, centerZones } from './boardLayout'

const overlaps = (a: CenterRect, b: CenterRect) =>
  a.minX < b.maxX && b.minX < a.maxX && a.minZ < b.maxZ && b.minZ < a.maxZ

describe('centerZones', () => {
  it('packs dice tray, card decks and city inside the ring without overlaps', () => {
    for (const tiles of [24, 40, 52]) {
      const layout = buildBoardLayout(tiles)
      const z = centerZones(layout)
      const rects = [z.tray, z.city, ...z.decks.map((d) => d.rect)]
      for (const r of rects) {
        expect(r.minX).toBeGreaterThanOrEqual(-layout.innerHalfWidth - 1e-6)
        expect(r.maxX).toBeLessThanOrEqual(layout.innerHalfWidth + 1e-6)
        expect(r.minZ).toBeGreaterThanOrEqual(-layout.innerHalfDepth - 1e-6)
        expect(r.maxZ).toBeLessThanOrEqual(layout.innerHalfDepth + 1e-6)
      }
      for (let i = 0; i < rects.length; i += 1) {
        for (let j = i + 1; j < rects.length; j += 1) {
          expect(overlaps(rects[i] as CenterRect, rects[j] as CenterRect)).toBe(false)
        }
      }
      expect(z.city.maxZ - z.city.minZ).toBeGreaterThan(1.2)
    }
  })
})
