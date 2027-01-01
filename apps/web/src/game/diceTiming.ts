/** How long a throw should read on screen; the recorded physics is time-scaled to it. */
export function throwDurationSec(power: number): number {
  return 1.15 + Math.max(0.15, Math.min(1, power)) * 0.35
}
