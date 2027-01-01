import { describe, expect, it } from 'vitest'
import { tileCenter, tilePos, tokenColor, tokenName, tokenOffset } from './board'

describe('tilePos', () => {
  it('places the four corners at 0/10/20/30', () => {
    expect(tilePos(0)).toMatchObject({ row: 11, col: 11, side: 'bottom', corner: true })
    expect(tilePos(10)).toMatchObject({ row: 11, col: 1, side: 'bottom', corner: true })
    expect(tilePos(20)).toMatchObject({ row: 1, col: 1, side: 'top', corner: true })
    expect(tilePos(30)).toMatchObject({ row: 1, col: 11, side: 'top', corner: true })
  })

  it('walks bottom right-to-left, left bottom-to-top', () => {
    expect(tilePos(1)).toMatchObject({ row: 11, col: 10, side: 'bottom' })
    expect(tilePos(9)).toMatchObject({ row: 11, col: 2, side: 'bottom' })
    expect(tilePos(11)).toMatchObject({ row: 10, col: 1, side: 'left' })
    expect(tilePos(19)).toMatchObject({ row: 2, col: 1, side: 'left' })
  })

  it('walks top left-to-right, right top-to-bottom', () => {
    expect(tilePos(21)).toMatchObject({ row: 1, col: 2, side: 'top' })
    expect(tilePos(29)).toMatchObject({ row: 1, col: 10, side: 'top' })
    expect(tilePos(31)).toMatchObject({ row: 2, col: 11, side: 'right' })
    expect(tilePos(39)).toMatchObject({ row: 10, col: 11, side: 'right' })
  })

  it('rejects out-of-range indexes', () => {
    expect(() => tilePos(40)).toThrow()
    expect(() => tilePos(-1)).toThrow()
  })

  it('generalizes to a 24-tile ring (7x7 perimeter)', () => {
    expect(tilePos(0, 24)).toMatchObject({ row: 7, col: 7, side: 'bottom', corner: true })
    expect(tilePos(6, 24)).toMatchObject({ row: 7, col: 1, side: 'bottom', corner: true })
    expect(tilePos(12, 24)).toMatchObject({ row: 1, col: 1, side: 'top', corner: true })
    expect(tilePos(18, 24)).toMatchObject({ row: 1, col: 7, side: 'top', corner: true })
    const coords = new Set(
      Array.from({ length: 24 }, (_, i) => `${tilePos(i, 24).row},${tilePos(i, 24).col}`),
    )
    expect(coords.size).toBe(24)
    expect(tileCenter(0, 24)).toEqual({ x: (6.5 / 7) * 100, y: (6.5 / 7) * 100 })
    expect(() => tilePos(24, 24)).toThrow()
  })
})

describe('token geometry', () => {
  it('centers tokens on their tile', () => {
    expect(tileCenter(0)).toEqual({ x: (10.5 / 11) * 100, y: (10.5 / 11) * 100 })
  })

  it('spreads stacked tokens and keeps up to 30 within the cell', () => {
    const step = (100 / 11) * 0.24
    expect(tokenOffset(0)).toEqual({ dx: -step, dy: -step })
    expect(tokenOffset(8)).toEqual({ dx: step, dy: step })
    const maxOffset = Math.max(...Array.from({ length: 30 }, (_, k) => Math.abs(tokenOffset(k).dx)))
    expect(maxOffset).toBeLessThan(100 / 11 / 2)
  })
})

describe('tokenColor', () => {
  it('assigns distinct colors by index and wraps for 30 players', () => {
    expect(tokenColor(0)).not.toBe(tokenColor(1))
    expect(tokenColor(30)).toBe(tokenColor(0))
  })
})

describe('tokenName', () => {
  it('matches engine token names and wraps for 30 players', () => {
    expect(tokenName(0)).toBe('crown')
    expect(tokenName(1)).toBe('anchor')
    expect(tokenName(30)).toBe(tokenName(0))
  })
})
