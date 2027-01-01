import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { TOKEN_NAMES } from '../game/board'
import { FEATURED_TOKENS } from '../game/tokens'
import { createPawnMesh } from './pawnMeshes'

function geometryFingerprint(group: THREE.Group): string {
  const parts: string[] = []
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      const geo = obj.geometry
      const posCount = geo.attributes.position?.count ?? 0
      parts.push(
        `${geo.type}:${posCount}:${obj.position.x.toFixed(2)},${obj.position.y.toFixed(2)},${obj.position.z.toFixed(2)}`,
      )
    }
  })
  return parts.sort().join('|')
}

describe('createPawnMesh sculpted 3D figurines', () => {
  it('builds every featured and legacy token in pure Node with signature metadata', () => {
    for (const token of TOKEN_NAMES) {
      const mesh = createPawnMesh(token, '#2563EB')
      expect(mesh).toBeInstanceOf(THREE.Group)
      expect(mesh.userData.signature).toBe(`${token}|#2563EB`)
      expect(Array.isArray(mesh.userData.materials)).toBe(true)

      let meshCount = 0
      mesh.traverse((o) => {
        if (o instanceof THREE.Mesh) meshCount += 1
      })
      expect(meshCount).toBeGreaterThanOrEqual(3)
    }
  })

  it('produces 12 structurally distinct 3D silhouettes for the featured catalog', () => {
    const fingerprints = new Set<string>()
    for (const spec of FEATURED_TOKENS) {
      const mesh = createPawnMesh(spec.id, '#DC2626')
      fingerprints.add(geometryFingerprint(mesh))
    }
    expect(fingerprints.size).toBe(FEATURED_TOKENS.length)
  })
})
