import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { disposeTree } from './meshKit'
import { StreetFx } from './streetFx'

// The effects paint small canvases; without a 2D context they skip the drawing and keep the rest.
beforeEach(() => {
  vi.stubGlobal('document', {
    createElement: () => ({ width: 0, height: 0, getContext: () => null }),
  })
})
afterEach(() => vi.unstubAllGlobals())

function table() {
  const scene = new THREE.Scene()
  const heard: Array<{ moment: string; x: number; z: number }> = []
  const fx = new StreetFx(scene, (moment, at) => heard.push({ moment, x: at.x, z: at.z }))
  const pawn = new THREE.Group()
  pawn.position.set(-8, 0.2, 8)
  const frame = (now: number, jailed: boolean) => {
    fx.setJailed(0, jailed, true, pawn.position)
    fx.update(now, () => pawn)
  }
  return { scene, heard, fx, pawn, frame }
}

describe('StreetFx jail cover', () => {
  it('is heard from the jail corner when it starts to fall', () => {
    const { heard, frame } = table()
    frame(0, false)
    frame(1, true)
    expect(heard[0]).toEqual({ moment: 'drop', x: -8, z: 8 })
  })

  it('is already down, without a sound, for a player who was in jail when the table opened', () => {
    const { heard, scene, frame, pawn } = table()
    frame(0, true)
    frame(0.1, true)
    expect(heard).toEqual([])
    const cage = scene.children.find((o) => o instanceof THREE.Group)
    expect(cage?.visible).toBe(true)
    expect(cage?.position.y).toBeCloseTo(pawn.position.y, 2)
  })

  it('disappears silently when the table is cleared', () => {
    const { heard, scene, fx, frame } = table()
    frame(0, false)
    frame(1, true)
    frame(3, true)
    heard.length = 0
    fx.clear()
    frame(4, false)
    expect(heard).toEqual([])
    expect(scene.children.some((o) => o instanceof THREE.Group)).toBe(false)
  })
})

describe('disposeTree', () => {
  it('frees every texture a material holds, not only its colour map', () => {
    const map = new THREE.Texture()
    const alphaMap = new THREE.Texture()
    const freed: string[] = []
    map.addEventListener('dispose', () => freed.push('map'))
    alphaMap.addEventListener('dispose', () => freed.push('alphaMap'))
    disposeTree(
      new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ map, alphaMap })),
    )
    expect(freed.sort()).toEqual(['alphaMap', 'map'])
  })
})
