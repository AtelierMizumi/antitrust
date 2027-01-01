/**
 * Board geometry helpers for the 11x11 CSS-grid ring: tiles 0-10 form the
 * bottom edge (right to left), 11-20 the left edge, 21-30 the top edge and
 * 31-39 the right edge. Corners sit at 0, 10, 20, 30.
 */

export type Side = 'bottom' | 'left' | 'top' | 'right'

export interface TilePos {
  /** 1-based CSS grid row (1 = top). */
  row: number
  /** 1-based CSS grid column (1 = left). */
  col: number
  side: Side
  corner: boolean
}

export function boardGridSize(tileCount = 40): number {
  if (!Number.isInteger(tileCount) || tileCount < 8 || tileCount % 4 !== 0) {
    throw new Error(`unsupported board tile count: ${tileCount}`)
  }
  return tileCount / 4 + 1
}

export function tilePos(i: number, tileCount = 40): TilePos {
  const n = boardGridSize(tileCount)
  const sideLen = n - 1
  if (i < 0 || i >= tileCount) throw new Error(`tile index out of range: ${i}`)
  if (i <= sideLen) {
    return { row: n, col: n - i, side: 'bottom', corner: i === 0 || i === sideLen }
  }
  if (i < sideLen * 2) {
    return { row: n - (i - sideLen), col: 1, side: 'left', corner: false }
  }
  if (i <= sideLen * 3) {
    return {
      row: 1,
      col: i - sideLen * 2 + 1,
      side: 'top',
      corner: i === sideLen * 2 || i === sideLen * 3,
    }
  }
  return { row: i - sideLen * 3 + 1, col: n, side: 'right', corner: false }
}

/** Center of a tile as percentages of the board square, for the token layer. */
export function tileCenter(i: number, tileCount = 40): { x: number; y: number } {
  const n = boardGridSize(tileCount)
  const { row, col } = tilePos(i, tileCount)
  return { x: ((col - 0.5) / n) * 100, y: ((row - 0.5) / n) * 100 }
}

const CELL = 100 / 11

/**
 * Stacking offsets (percent of the board) for the k-th token standing on one
 * tile: a loose 3-per-row cluster so up to 30 tokens stay inside the cell.
 */
export function tokenOffset(k: number): { dx: number; dy: number } {
  const step = CELL * 0.24
  const col = (k % 3) - 1
  const row = Math.floor(k / 3) - 1
  return { dx: col * step, dy: row * step }
}

/** 30 distinguishable token colors that read crisply on cream paper tiles. */
export const TOKEN_COLORS: readonly string[] = [
  '#dc2626',
  '#d97706',
  '#ca8a04',
  '#15803d',
  '#0f766e',
  '#0369a1',
  '#2563eb',
  '#4f46e5',
  '#7e22ce',
  '#be185d',
  '#ea580c',
  '#0d9488',
  '#e11d48',
  '#b45309',
  '#65a30d',
  '#16a34a',
  '#059669',
  '#0284c7',
  '#3b82f6',
  '#6366f1',
  '#9333ea',
  '#db2777',
  '#c2410c',
  '#0891b2',
  '#4d7c0f',
  '#a21caf',
  '#1d4ed8',
  '#9f1239',
  '#166534',
  '#86198f',
]

/** Mirrors the 30 token identifiers defined in @antitrust/engine. */
export const TOKEN_NAMES: readonly string[] = [
  'crown',
  'anchor',
  'rocket',
  'shield',
  'compass',
  'lantern',
  'bell',
  'gem',
  'key',
  'leaf',
  'wave',
  'bolt',
  'flame',
  'star',
  'moon',
  'sun',
  'hex',
  'prism',
  'pawn',
  'rook',
  'knight',
  'bishop',
  'dice',
  'coin',
  'wheel',
  'tower',
  'bridge',
  'train',
  'ship',
  'wing',
]

export function tokenColor(playerId: number): string {
  return TOKEN_COLORS[playerId % TOKEN_COLORS.length] ?? '#475569'
}

export function tokenName(playerId: number): string {
  return TOKEN_NAMES[playerId % TOKEN_NAMES.length] ?? 'pawn'
}
