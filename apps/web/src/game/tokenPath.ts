export interface HopPathOptions {
  direct?: boolean
}

/**
 * Computes the tile-by-tile path for pawn hop animations.
 * Short backward steps (1..3 tiles, e.g. "go back 3 spaces" cards) walk
 * counter-clockwise instead of circling the entire board.
 */
export function computeHopPath(
  from: number,
  to: number,
  boardSize = 40,
  options?: HopPathOptions,
): number[] {
  if (from < 0 || from >= boardSize || to < 0 || to >= boardSize) {
    throw new Error(`hop tile index out of range: from=${from}, to=${to}, size=${boardSize}`)
  }
  if (from === to) return []
  if (options?.direct) return [to]

  const backSteps = (from - to + boardSize) % boardSize
  if (backSteps > 0 && backSteps <= 3) {
    const path: number[] = []
    for (let step = 1; step <= backSteps; step += 1) {
      path.push((from - step + boardSize) % boardSize)
    }
    return path
  }

  const forwardSteps = (to - from + boardSize) % boardSize
  const path: number[] = []
  for (let step = 1; step <= forwardSteps; step += 1) {
    path.push((from + step) % boardSize)
  }
  return path
}
