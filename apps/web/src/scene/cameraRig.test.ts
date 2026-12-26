import { describe, expect, it } from 'vitest'
import { buildBoardLayout } from './boardLayout'
import {
  cameraWorldPosition,
  createCameraState,
  focusCameraOn,
  MAX_POLAR,
  MIN_POLAR,
  orbitCamera,
  POLAR_3D,
  POLAR_TOPDOWN,
  panCamera,
  resetCamera,
  setCameraMode,
  stepCamera,
  zoomCamera,
} from './cameraRig'

describe('cameraRig', () => {
  const layout = buildBoardLayout(40)

  it('starts in 3D follow mode and zooms out farther on portrait aspect ratios', () => {
    const desktop = createCameraState(layout, 16 / 10)
    const mobile = createCameraState(layout, 375 / 812)

    expect(desktop.mode).toBe('3d')
    expect(desktop.followMode).toBe(true)
    expect(desktop.desiredPolarAngle).toBeCloseTo(POLAR_3D, 4)
    expect(mobile.desiredDistance).toBeGreaterThan(desktop.desiredDistance)
  })

  it('clamps pan inside bounds and disables followMode on manual drag', () => {
    const start = createCameraState(layout, 1.6)
    const panned = panCamera(start, 50_000, -50_000, 1280, 800)

    expect(panned.followMode).toBe(false)
    expect(panned.desiredTargetX).toBeGreaterThanOrEqual(start.bounds.minX)
    expect(panned.desiredTargetX).toBeLessThanOrEqual(start.bounds.maxX)
    expect(panned.desiredTargetZ).toBeGreaterThanOrEqual(start.bounds.minZ)
    expect(panned.desiredTargetZ).toBeLessThanOrEqual(start.bounds.maxZ)
  })

  it('clamps zoom distance and orbit polar angle within safe ranges', () => {
    const start = createCameraState(layout, 1.6)
    expect(zoomCamera(start, 0.01).desiredDistance).toBe(start.bounds.minDistance)
    expect(zoomCamera(start, 100).desiredDistance).toBe(start.bounds.maxDistance)
    expect(orbitCamera(start, 0.5, -10).desiredPolarAngle).toBe(MIN_POLAR)
    expect(orbitCamera(start, 0.5, 10).desiredPolarAngle).toBe(MAX_POLAR)
  })

  it('switches between 3D and topdown modes smoothly and snaps under reduced motion', () => {
    const start = createCameraState(layout, 1.6)
    const topdown = setCameraMode(start, 'topdown')
    expect(topdown.mode).toBe('topdown')
    expect(topdown.desiredPolarAngle).toBeCloseTo(POLAR_TOPDOWN, 4)

    const mid = stepCamera(topdown, 0.08, false)
    expect(mid.polarAngle).toBeLessThan(start.polarAngle)
    expect(mid.polarAngle).toBeGreaterThan(POLAR_TOPDOWN)

    const snapped = stepCamera(topdown, 0.016, true)
    expect(snapped.polarAngle).toBe(POLAR_TOPDOWN)
  })

  it('preserves spherical camera distance from target and supports focus/reset', () => {
    const focused = focusCameraOn(createCameraState(layout, 1.6), 4, -3, 12)
    const settled = stepCamera(focused, 0.016, true)
    const pos = cameraWorldPosition(settled)
    const dist = Math.hypot(pos.x - settled.targetX, pos.y, pos.z - settled.targetZ)
    expect(dist).toBeCloseTo(12, 4)

    const reset = resetCamera(settled, layout, 1.6)
    expect(reset.followMode).toBe(true)
    expect(reset.mode).toBe('3d')
    expect(reset.desiredTargetX).toBe(0)
    expect(reset.desiredTargetZ).toBe(0)
    expect(reset.desiredAzimuth).toBe(0)
  })
})
