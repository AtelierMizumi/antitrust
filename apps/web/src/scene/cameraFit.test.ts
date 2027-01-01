import { describe, expect, it } from 'vitest'
import { buildBoardLayout } from './boardLayout'
import {
  CAMERA_FOV,
  fitBoard,
  POLAR_3D,
  POLAR_TOPDOWN,
  projectToSafe,
  safeViewport,
} from './cameraRig'

const corners = (halfW: number, halfD: number) =>
  [
    [-halfW, -halfD],
    [halfW, -halfD],
    [-halfW, halfD],
    [halfW, halfD],
  ] as const

describe('fitBoard', () => {
  it('keeps every board corner inside the safe viewport for all boards, aspects and tilts', () => {
    for (const tiles of [24, 40, 52]) {
      const layout = buildBoardLayout(tiles)
      for (const aspect of [0.55, 1, 1.45, 2.1]) {
        for (const polar of [POLAR_3D, POLAR_TOPDOWN]) {
          const fit = fitBoard(layout, aspect, polar)
          for (const [x, z] of corners(layout.boardHalfWidth, layout.boardHalfDepth)) {
            const p = projectToSafe(x, z, { ...fit, polar, aspect, fovDeg: CAMERA_FOV })
            expect(Math.abs(p.x)).toBeLessThanOrEqual(1.0001)
            expect(Math.abs(p.y)).toBeLessThanOrEqual(1.0001)
          }
        }
      }
    }
  })

  it('wastes no space: the board touches at least one pair of safe edges', () => {
    const layout = buildBoardLayout(40)
    for (const aspect of [0.55, 1.45]) {
      const fit = fitBoard(layout, aspect, POLAR_3D)
      const pts = corners(layout.boardHalfWidth, layout.boardHalfDepth).map(([x, z]) =>
        projectToSafe(x, z, { ...fit, polar: POLAR_3D, aspect, fovDeg: CAMERA_FOV }),
      )
      const reach = Math.max(...pts.flatMap((p) => [Math.abs(p.x), Math.abs(p.y)]))
      expect(reach).toBeGreaterThan(0.9)
    }
  })
})

describe('safeViewport', () => {
  it('subtracts HUD insets', () => {
    expect(safeViewport(1440, 900, { top: 60, right: 240, bottom: 100, left: 240 })).toEqual({
      x: 240,
      y: 60,
      width: 960,
      height: 740,
    })
  })

  it('never collapses when the HUD is larger than a tiny window', () => {
    const safe = safeViewport(320, 300, { top: 200, right: 200, bottom: 200, left: 200 })
    expect(safe.width).toBeGreaterThanOrEqual(128)
    expect(safe.height).toBeGreaterThanOrEqual(120)
    expect(safe.x + safe.width).toBeLessThanOrEqual(320)
    expect(safe.y + safe.height).toBeLessThanOrEqual(300)
  })
})
