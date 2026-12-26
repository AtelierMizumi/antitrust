import type { BoardLayout } from './boardLayout'

export type CameraMode = '3d' | 'topdown'

export const POLAR_3D = 0.68
export const POLAR_TOPDOWN = 0.08
export const MIN_POLAR = 0.08
export const MAX_POLAR = 1.05

export interface CameraBounds {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  minDistance: number
  maxDistance: number
}

export interface CameraState {
  mode: CameraMode
  followMode: boolean
  targetX: number
  targetZ: number
  desiredTargetX: number
  desiredTargetZ: number
  distance: number
  desiredDistance: number
  polarAngle: number
  desiredPolarAngle: number
  azimuth: number
  desiredAzimuth: number
  bounds: CameraBounds
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

function initialDistance(layout: BoardLayout, viewportAspect: number): number {
  const safeAspect = Math.max(0.4, viewportAspect)
  const boardSpan = Math.max(layout.boardHalfWidth, layout.boardHalfDepth) * 2
  const base = boardSpan * 1.18
  return safeAspect < 1 ? base * Math.min(2.1, 1.08 / safeAspect) : base * 1.05
}

export function createCameraState(layout: BoardLayout, viewportAspect = 1.6): CameraState {
  const padX = layout.boardHalfWidth * 0.92
  const padZ = layout.boardHalfDepth * 0.92
  const maxDistance = Math.max(26, Math.max(layout.boardHalfWidth, layout.boardHalfDepth) * 4.2)
  const dist = clamp(initialDistance(layout, viewportAspect), 6.5, maxDistance)

  return {
    mode: '3d',
    followMode: true,
    targetX: 0,
    targetZ: 0,
    desiredTargetX: 0,
    desiredTargetZ: 0,
    distance: dist,
    desiredDistance: dist,
    polarAngle: POLAR_3D,
    desiredPolarAngle: POLAR_3D,
    azimuth: 0,
    desiredAzimuth: 0,
    bounds: {
      minX: -padX,
      maxX: padX,
      minZ: -padZ,
      maxZ: padZ,
      minDistance: 6.5,
      maxDistance,
    },
  }
}

export function panCamera(
  state: CameraState,
  deltaScreenX: number,
  deltaScreenY: number,
  viewportWidth: number,
  viewportHeight: number,
): CameraState {
  const refSize = Math.max(240, Math.min(viewportWidth, viewportHeight))
  const scale = (state.distance * 1.15) / refSize
  const dxLocal = -deltaScreenX * scale
  const dzLocal = -deltaScreenY * scale

  const cosA = Math.cos(state.azimuth)
  const sinA = Math.sin(state.azimuth)
  const worldDx = dxLocal * cosA + dzLocal * sinA
  const worldDz = -dxLocal * sinA + dzLocal * cosA

  return {
    ...state,
    followMode: false,
    desiredTargetX: clamp(state.desiredTargetX + worldDx, state.bounds.minX, state.bounds.maxX),
    desiredTargetZ: clamp(state.desiredTargetZ + worldDz, state.bounds.minZ, state.bounds.maxZ),
  }
}

export function zoomCamera(state: CameraState, scaleFactor: number): CameraState {
  return {
    ...state,
    desiredDistance: clamp(
      state.desiredDistance * scaleFactor,
      state.bounds.minDistance,
      state.bounds.maxDistance,
    ),
  }
}

export function orbitCamera(state: CameraState, deltaAzimuth: number, deltaPolar = 0): CameraState {
  const desiredPolarAngle = clamp(state.desiredPolarAngle + deltaPolar, MIN_POLAR, MAX_POLAR)
  return {
    ...state,
    mode: desiredPolarAngle <= POLAR_TOPDOWN + 0.08 ? 'topdown' : '3d',
    desiredAzimuth: state.desiredAzimuth + deltaAzimuth,
    desiredPolarAngle,
  }
}

export function setCameraMode(state: CameraState, mode: CameraMode): CameraState {
  return {
    ...state,
    mode,
    desiredPolarAngle: mode === 'topdown' ? POLAR_TOPDOWN : POLAR_3D,
  }
}

export function focusCameraOn(
  state: CameraState,
  x: number,
  z: number,
  distance?: number,
): CameraState {
  return {
    ...state,
    desiredTargetX: clamp(x, state.bounds.minX, state.bounds.maxX),
    desiredTargetZ: clamp(z, state.bounds.minZ, state.bounds.maxZ),
    desiredDistance:
      distance !== undefined
        ? clamp(distance, state.bounds.minDistance, state.bounds.maxDistance)
        : state.desiredDistance,
  }
}

export function resetCamera(
  state: CameraState,
  layout: BoardLayout,
  viewportAspect: number,
): CameraState {
  const dist = clamp(
    initialDistance(layout, viewportAspect),
    state.bounds.minDistance,
    state.bounds.maxDistance,
  )
  return {
    ...state,
    mode: '3d',
    followMode: true,
    desiredTargetX: 0,
    desiredTargetZ: 0,
    desiredDistance: dist,
    desiredPolarAngle: POLAR_3D,
    desiredAzimuth: 0,
  }
}

export function stepCamera(
  state: CameraState,
  dtSeconds: number,
  reducedMotion = false,
): CameraState {
  if (reducedMotion) {
    return {
      ...state,
      targetX: state.desiredTargetX,
      targetZ: state.desiredTargetZ,
      distance: state.desiredDistance,
      polarAngle: state.desiredPolarAngle,
      azimuth: state.desiredAzimuth,
    }
  }

  const dt = clamp(dtSeconds, 0, 0.1)
  const alpha = 1 - Math.exp(-9 * dt)
  const lerp = (a: number, b: number) => a + (b - a) * alpha

  return {
    ...state,
    targetX: lerp(state.targetX, state.desiredTargetX),
    targetZ: lerp(state.targetZ, state.desiredTargetZ),
    distance: lerp(state.distance, state.desiredDistance),
    polarAngle: lerp(state.polarAngle, state.desiredPolarAngle),
    azimuth: lerp(state.azimuth, state.desiredAzimuth),
  }
}

export function cameraWorldPosition(state: CameraState): { x: number; y: number; z: number } {
  const horiz = state.distance * Math.sin(state.polarAngle)
  const y = state.distance * Math.cos(state.polarAngle)
  return {
    x: state.targetX + horiz * Math.sin(state.azimuth),
    y,
    z: state.targetZ + horiz * Math.cos(state.azimuth),
  }
}
