export interface HopPathOptions {
  direct?: boolean
  /** The move passed Start, so a short way back is really the long way round. */
  forward?: boolean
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
  if (!options?.forward && backSteps > 0 && backSteps <= 3) {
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

/**
 * Duration in seconds of a single pawn hop arc.
 * Short dice rolls (1–12 tiles) hop briskly with readable beats; long card trips
 * (13–39 tiles) tighten per-tile timing so the full trip stays under ~1.4s.
 */
export function hopSegmentDurationSec(stepCount: number): number {
  if (stepCount <= 0) return 0
  if (stepCount <= 12) return Math.min(0.15, Math.max(0.085, 0.85 / stepCount))
  return Math.max(0.036, 1.35 / stepCount)
}

/**
 * Total wait time (ms) for a pawn hop animation plus a brief landing settle beat.
 */
export function computeMoveDurationMs(
  from: number,
  to: number,
  boardSize = 40,
  options?: HopPathOptions,
): number {
  const path = computeHopPath(from, to, boardSize, options)
  if (path.length === 0) return 0
  return Math.round(path.length * hopSegmentDurationSec(path.length) * 1000 + 200)
}
