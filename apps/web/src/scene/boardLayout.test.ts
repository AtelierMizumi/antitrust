import { describe, expect, it } from 'vitest'
import { buildBoardLayout, houseWorldPositions, tokenWorldOffset } from './boardLayout'

describe('buildBoardLayout', () => {
  it('places the 40-tile corners symmetrically at the 4 quadrants', () => {
    const layout = buildBoardLayout(40)
    expect(layout.tiles).toHaveLength(40)

    const c0 = layout.tiles[0]
    const c10 = layout.tiles[10]
    const c20 = layout.tiles[20]
    const c30 = layout.tiles[30]

    expect(c0).toMatchObject({ index: 0, side: 'bottom', corner: true })
    expect(c10).toMatchObject({ index: 10, side: 'left', corner: true })
    expect(c20).toMatchObject({ index: 20, side: 'top', corner: true })
    expect(c30).toMatchObject({ index: 30, side: 'right', corner: true })

    // Tile 0 bottom-right (+x, +z), 10 bottom-left (-x, +z), 20 top-left (-x, -z), 30 top-right (+x, -z)
    expect(c0?.x).toBeGreaterThan(0)
    expect(c0?.z).toBeGreaterThan(0)
    expect(c10?.x).toBeLessThan(0)
    expect(c10?.z).toBeGreaterThan(0)
    expect(c20?.x).toBeLessThan(0)
    expect(c20?.z).toBeLessThan(0)
    expect(c30?.x).toBeGreaterThan(0)
    expect(c30?.z).toBeLessThan(0)

    expect(c0?.x).toBeCloseTo(-(c10?.x ?? 0), 5)
    expect(c0?.z).toBeCloseTo(-(c30?.z ?? 0), 5)
  })

  it('scales cleanly for custom maps with more or fewer tiles (e.g. 24 and 52)', () => {
    const small = buildBoardLayout(24)
    const classic = buildBoardLayout(40)
    const large = buildBoardLayout(52)

    expect(small.tiles).toHaveLength(24)
    expect(large.tiles).toHaveLength(52)
    expect(small.boardHalfWidth).toBeLessThan(classic.boardHalfWidth)
    expect(large.boardHalfWidth).toBeGreaterThan(classic.boardHalfWidth)
    expect(large.tableHalfWidth).toBeGreaterThan(large.boardHalfWidth)
  })

  it('rejects board sizes under 8 tiles', () => {
    expect(() => buildBoardLayout(7)).toThrow()
  })
})

describe('tokenWorldOffset', () => {
  it('keeps up to 30 stacked tokens strictly inside the tile footprint', () => {
    const layout = buildBoardLayout(40)
    const street = layout.tiles[1]
    const corner = layout.tiles[0]
    if (!street || !corner) throw new Error('missing tiles')

    for (let i = 0; i < 30; i += 1) {
      const oStreet = tokenWorldOffset(i, street)
      expect(Math.abs(oStreet.dx)).toBeLessThanOrEqual(street.width / 2)
      expect(Math.abs(oStreet.dz)).toBeLessThanOrEqual(street.depth / 2)

      const oCorner = tokenWorldOffset(i, corner)
      expect(Math.abs(oCorner.dx)).toBeLessThanOrEqual(corner.width / 2)
      expect(Math.abs(oCorner.dz)).toBeLessThanOrEqual(corner.depth / 2)
    }
  })
})

describe('houseWorldPositions', () => {
  it('returns 0 for empty, 1..4 houses, or 1 centered hotel for 5', () => {
    const layout = buildBoardLayout(40)
    const tile = layout.tiles[6]
    if (!tile) throw new Error('missing tile')

    expect(houseWorldPositions(0, tile)).toEqual([])
    expect(houseWorldPositions(3, tile)).toHaveLength(3)
    expect(houseWorldPositions(3, tile).every((p) => !p.isHotel)).toBe(true)

    const hotel = houseWorldPositions(5, tile)
    expect(hotel).toHaveLength(1)
    expect(hotel[0]?.isHotel).toBe(true)
  })
})
