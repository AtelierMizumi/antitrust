export const PEEL_SNAP_THRESHOLD = 0.58

/**
 * Converts pointer drag delta into normalized card peel progress [0, 1].
 * Any drag direction is accepted so dragging from corners feels natural on both
 * desktop mouse and mobile touch.
 */
export function peelProgressFromDrag(
  dx: number,
  dy: number,
  cardWidth: number,
  cardHeight: number,
): number {
  const minDim = Math.min(cardWidth, cardHeight)
  if (minDim <= 0) return 0
  const dist = Math.hypot(dx, dy)
  return Math.max(0, Math.min(1, dist / (minDim * 0.72)))
}

export function shouldSnapReveal(progress: number): boolean {
  return progress >= PEEL_SNAP_THRESHOLD
}
