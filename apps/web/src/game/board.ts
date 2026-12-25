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

export function tilePos(i: number): TilePos {
  if (i < 0 || i > 39) throw new Error(`tile index out of range: ${i}`)
  if (i <= 10) {
    return { row: 11, col: 11 - i, side: 'bottom', corner: i === 0 || i === 10 }
  }
  if (i <= 19) {
    return { row: 11 - (i - 10), col: 1, side: 'left', corner: i === 10 }
  }
  if (i <= 30) {
    return { row: 1, col: i - 20 + 1, side: 'top', corner: i === 20 || i === 30 }
  }
  return { row: i - 30 + 1, col: 11, side: 'right', corner: i === 30 }
}

/** Center of a tile as percentages of the board square, for the token layer. */
export function tileCenter(i: number): { x: number; y: number } {
  const { row, col } = tilePos(i)
  return { x: ((col - 0.5) / 11) * 100, y: ((row - 0.5) / 11) * 100 }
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

/** 30 distinguishable token colors on the dark background. */
export const TOKEN_COLORS: readonly string[] = [
  '#ef4444',
  '#f59e0b',
  '#facc15',
  '#22c55e',
  '#10b981',
  '#06b6d4',
  '#3b82f6',
  '#6366f1',
  '#a855f7',
  '#ec4899',
  '#f97316',
  '#14b8a6',
  '#f87171',
  '#fb923c',
  '#fde047',
  '#86efac',
  '#34d399',
  '#22d3ee',
  '#60a5fa',
  '#818cf8',
  '#c084fc',
  '#f472b6',
  '#fb7185',
  '#2dd4bf',
  '#a3e635',
  '#e879f9',
  '#93c5fd',
  '#fca5a5',
  '#d3f36b',
  '#f0abfc',
]

export function tokenColor(playerId: number): string {
  return TOKEN_COLORS[playerId % TOKEN_COLORS.length] ?? '#94a3b8'
}
