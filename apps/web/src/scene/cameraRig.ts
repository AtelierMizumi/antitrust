import type { BoardLayout } from './boardLayout'

export type CameraMode = '3d' | 'topdown'

/** Long lens: keeps the far row of tiles readable and gives the table a miniature look. */
export const CAMERA_FOV = 30
export const POLAR_3D = 0.74
export const POLAR_PORTRAIT = 0.46
export const POLAR_TOPDOWN = 0.08
export const MIN_POLAR = 0.08
export const MAX_POLAR = 1.18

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
  /** Extra look-at offset that centres the whole board in perspective; 0 while focused. */
  framingZ: number
  desiredFramingZ: number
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

export interface ViewInsets {
  top: number
  right: number
  bottom: number
  left: number
}

/** Screen rectangle left free by the HUD. The board is framed inside it. */
export function safeViewport(width: number, height: number, insets: ViewInsets) {
  const shrink = (size: number, a: number, b: number) => {
    const k = Math.min(1, (size * 0.6) / Math.max(1, a + b))
    return { start: a * k, size: size - (a + b) * k }
  }
  const h = shrink(width, insets.left, insets.right)
  const v = shrink(height, insets.top, insets.bottom)
  return { x: h.start, y: v.start, width: h.size, height: v.size }
}

export interface BoardFit {
  distance: number
  targetZ: number
}

interface SafeProjection extends BoardFit {
  polar: number
  aspect: number
  fovDeg: number
}

/** Projects a tabletop point to normalized (-1..1) safe-viewport coordinates. */
export function projectToSafe(x: number, z: number, view: SafeProjection) {
  const tan = Math.tan((view.fovDeg * Math.PI) / 360)
  const dz = z - view.targetZ
  const depth = view.distance - dz * Math.sin(view.polar)
  return {
    x: x / (depth * tan * view.aspect),
    y: (-dz * Math.cos(view.polar)) / (depth * tan),
  }
}

/** Closest camera that still shows the whole board, rails included. */
export function fitBoard(layout: BoardLayout, aspect: number, polar: number): BoardFit {
  const tan = Math.tan((CAMERA_FOV * Math.PI) / 360)
  const halfW = layout.boardHalfWidth + 0.45
  const halfD = layout.boardHalfDepth + 0.45
  const sin = Math.sin(polar)
  const cos = Math.cos(polar)
  const needed = (targetZ: number) => {
    let d = 0
    for (const z of [-halfD, halfD]) {
      const dz = z - targetZ
      d = Math.max(d, halfW / (tan * aspect) + dz * sin, (Math.abs(dz) * cos) / tan + dz * sin)
    }
    return d
  }
  // Every targetZ has a distance that just fits; take the one that leaves equal air above and below.
  let best: BoardFit = { distance: needed(0), targetZ: 0 }
  let bestOffset = Number.POSITIVE_INFINITY
  for (let i = 0; i <= 160; i += 1) {
    const targetZ = -halfD + (2 * halfD * i) / 160
    const distance = needed(targetZ)
    const view = { distance, targetZ, polar, aspect, fovDeg: CAMERA_FOV }
    const offset = Math.abs(projectToSafe(0, -halfD, view).y + projectToSafe(0, halfD, view).y)
    if (offset < bestOffset) {
      bestOffset = offset
      best = { distance, targetZ }
    }
  }
  return best
}

export function createCameraState(layout: BoardLayout, viewportAspect = 1.6): CameraState {
  const padX = layout.boardHalfWidth * 0.92
  const padZ = layout.boardHalfDepth * 0.92
  const fit = fitBoard(layout, Math.max(0.4, viewportAspect), POLAR_3D)

  return {
    mode: '3d',
    followMode: true,
    targetX: 0,
    targetZ: 0,
    desiredTargetX: 0,
    desiredTargetZ: 0,
    framingZ: fit.targetZ,
    desiredFramingZ: fit.targetZ,
    distance: fit.distance,
    desiredDistance: fit.distance,
    polarAngle: POLAR_3D,
    desiredPolarAngle: POLAR_3D,
    azimuth: 0,
    desiredAzimuth: 0,
    bounds: {
      minX: -padX,
      maxX: padX,
      minZ: -padZ,
      maxZ: padZ,
      minDistance: 9,
      maxDistance: fit.distance * 1.5,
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
  const scale = (state.distance * 0.56) / refSize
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
    desiredFramingZ: 0,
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
  const home = createCameraState(layout, viewportAspect)
  return {
    ...state,
    mode: '3d',
    followMode: true,
    bounds: home.bounds,
    desiredTargetX: 0,
    desiredTargetZ: 0,
    desiredFramingZ: home.desiredFramingZ,
    desiredDistance: home.desiredDistance,
    desiredPolarAngle: POLAR_3D,
    desiredAzimuth: 0,
  }
}

export function stepCamera(
  state: CameraState,
  dtSeconds: number,
  reducedMotion = false,
  rate = 9,
): CameraState {
  if (reducedMotion) {
    return {
      ...state,
      targetX: state.desiredTargetX,
      targetZ: state.desiredTargetZ,
      framingZ: state.desiredFramingZ,
      distance: state.desiredDistance,
      polarAngle: state.desiredPolarAngle,
      azimuth: state.desiredAzimuth,
    }
  }

  const dt = clamp(dtSeconds, 0, 0.1)
  const alpha = 1 - Math.exp(-rate * dt)
  const lerp = (a: number, b: number) => a + (b - a) * alpha

  return {
    ...state,
    targetX: lerp(state.targetX, state.desiredTargetX),
    targetZ: lerp(state.targetZ, state.desiredTargetZ),
    framingZ: lerp(state.framingZ, state.desiredFramingZ),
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
