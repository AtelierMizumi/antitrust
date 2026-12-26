export const DIE_SIZE = 0.72
const DIE_HALF = DIE_SIZE / 2

export interface DieTrajectory {
  startX: number
  startZ: number
  endX: number
  endZ: number
  peakHeight: number
  spinX: number
  spinY: number
  spinZ: number
  targetRotX: number
  targetRotY: number
  targetRotZ: number
  duration: number
}

export interface DiceThrowState {
  dice: [DieTrajectory, DieTrajectory]
  bounceTimes: number[]
  maxDuration: number
}

export interface DieSample {
  x: number
  y: number
  z: number
  rotX: number
  rotY: number
  rotZ: number
}

/**
 * Matches BoxGeometry face order: [+X: 3, -X: 4, +Y: 1, -Y: 6, +Z: 2, -Z: 5]
 * so every opposite face pair sums to 7 and the requested value faces straight up (+Y).
 */
export function dieTargetRotation(value: number): { x: number; y: number; z: number } {
  switch (value) {
    case 1:
      return { x: 0, y: 0, z: 0 }
    case 6:
      return { x: Math.PI, y: 0, z: 0 }
    case 2:
      return { x: -Math.PI / 2, y: 0, z: 0 }
    case 5:
      return { x: Math.PI / 2, y: 0, z: 0 }
    case 3:
      return { x: 0, y: 0, z: Math.PI / 2 }
    case 4:
      return { x: 0, y: 0, z: -Math.PI / 2 }
    default:
      return { x: 0, y: 0, z: 0 }
  }
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0 || 0x9e3779b9
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

export function createDiceThrow(
  values: [number, number],
  power: number,
  seed: number,
  trayHalfW = 2.6,
  trayHalfD = 1.6,
): DiceThrowState {
  const rand = seededRand(seed)
  const clampedPower = clamp(power, 0.15, 1)
  const safeX = Math.max(0.5, trayHalfW - DIE_SIZE * 0.65)
  const safeZ = Math.max(0.35, trayHalfD - DIE_SIZE * 0.65)

  // Guarantee non-overlapping resting positions inside the tray.
  const end0X = clamp(-0.72 + (rand() - 0.5) * 0.45, -safeX, -0.42)
  const end0Z = clamp((rand() - 0.5) * safeZ * 0.9, -safeZ, safeZ)
  let end1X = clamp(0.72 + (rand() - 0.5) * 0.45, 0.42, safeX)
  const end1Z = clamp((rand() - 0.5) * safeZ * 0.9, -safeZ, safeZ)

  const minSep = DIE_SIZE * 1.48
  if (Math.hypot(end1X - end0X, end1Z - end0Z) < minSep) {
    end1X = clamp(end0X + minSep, -safeX, safeX)
  }

  const build = (value: number, endX: number, endZ: number, idx: number): DieTrajectory => {
    const target = dieTargetRotation(value)
    const turns = 2 + Math.floor(clampedPower * 2)
    const startX = clamp((idx === 0 ? -1 : 1) * (trayHalfW * 0.72), -safeX, safeX)
    const startZ = clamp((rand() - 0.5) * safeZ * 0.8 + (idx === 0 ? 0.3 : -0.3), -safeZ, safeZ)
    return {
      startX,
      startZ,
      endX,
      endZ,
      peakHeight: 1.05 + clampedPower * 1.95 + rand() * 0.25,
      spinX: Math.PI * 2 * (turns + (idx === 0 ? 0 : 1)),
      spinY: (rand() - 0.5) * Math.PI * 2 * (1 + clampedPower),
      spinZ: Math.PI * 2 * (turns - 1) * (idx === 0 ? 1 : -1),
      targetRotX: target.x,
      targetRotY: (rand() - 0.5) * 0.55,
      targetRotZ: target.z,
      duration: 0.95 + clampedPower * 0.45 + idx * 0.08,
    }
  }

  const d0 = build(values[0], end0X, end0Z, 0)
  const d1 = build(values[1], end1X, end1Z, 1)
  const maxDuration = Math.max(d0.duration, d1.duration)
  return {
    dice: [d0, d1],
    bounceTimes: [maxDuration * 0.36, maxDuration * 0.68, maxDuration * 0.88],
    maxDuration,
  }
}

function bounceHeight(progress: number, peak: number): number {
  if (progress >= 1) return DIE_HALF
  // Three decaying parabolic arcs matching classic tray bounces.
  if (progress < 0.42) {
    const u = progress / 0.42
    return DIE_HALF + 4 * u * (1 - u) * peak
  }
  if (progress < 0.76) {
    const u = (progress - 0.42) / 0.34
    return DIE_HALF + 4 * u * (1 - u) * (peak * 0.38)
  }
  const u = (progress - 0.76) / 0.24
  return DIE_HALF + 4 * u * (1 - u) * (peak * 0.14)
}

function sampleOne(d: DieTrajectory, elapsedSec: number): DieSample {
  const t = clamp(elapsedSec / d.duration, 0, 1)
  const easeOut = 1 - (1 - t) ** 3
  const rotEase = 1 - (1 - t) ** 4

  return {
    x: d.startX + (d.endX - d.startX) * easeOut,
    y: bounceHeight(t, d.peakHeight),
    z: d.startZ + (d.endZ - d.startZ) * easeOut,
    rotX: d.targetRotX + d.spinX * (1 - rotEase),
    rotY: d.targetRotY + d.spinY * (1 - rotEase),
    rotZ: d.targetRotZ + d.spinZ * (1 - rotEase),
  }
}

export function sampleDiceThrow(
  state: DiceThrowState,
  elapsedSec: number,
): { dice: [DieSample, DieSample]; settled: boolean } {
  return {
    dice: [sampleOne(state.dice[0], elapsedSec), sampleOne(state.dice[1], elapsedSec)],
    settled: elapsedSec >= state.maxDuration,
  }
}
