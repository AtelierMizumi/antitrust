import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export { seeded } from '../game/seeded'

/** Collects painted primitives and bakes them into one vertex-coloured mesh (one draw call). */
export class PaintBatch {
  private parts: THREE.BufferGeometry[] = []
  private color = new THREE.Color()
  private matrix = new THREE.Matrix4()
  private quat = new THREE.Quaternion()
  private euler = new THREE.Euler()

  add(
    source: THREE.BufferGeometry,
    color: string,
    pos: readonly [number, number, number],
    rot: readonly [number, number, number] = [0, 0, 0],
    scale: readonly [number, number, number] = [1, 1, 1],
  ): this {
    const geo = source.index ? source.toNonIndexed() : source.clone()
    this.quat.setFromEuler(this.euler.set(rot[0], rot[1], rot[2]))
    this.matrix.compose(new THREE.Vector3(...pos), this.quat, new THREE.Vector3(...scale))
    geo.applyMatrix4(this.matrix)
    geo.deleteAttribute('uv')
    this.color.set(color)
    const n = geo.attributes.position?.count ?? 0
    const colors = new Float32Array(n * 3)
    for (let i = 0; i < n; i += 1) colors.set([this.color.r, this.color.g, this.color.b], i * 3)
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    this.parts.push(geo)
    return this
  }

  box(
    color: string,
    w: number,
    h: number,
    d: number,
    x: number,
    baseY: number,
    z: number,
    rotY = 0,
  ): this {
    return this.add(UNIT_BOX, color, [x, baseY + h / 2, z], [0, rotY, 0], [w, h, d])
  }

  build(material: THREE.Material): THREE.Mesh {
    const merged = this.parts.length > 0 ? mergeGeometries(this.parts) : new THREE.BufferGeometry()
    for (const p of this.parts) p.dispose()
    this.parts = []
    const mesh = new THREE.Mesh(merged, material)
    mesh.castShadow = true
    mesh.receiveShadow = true
    return mesh
  }
}

export const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1)
export const UNIT_CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 20)
export const UNIT_BLOB = new THREE.IcosahedronGeometry(0.5, 1)
/** Gabled roof: unit footprint, ridge along X, base at y=0, peak at y=1. */
export const UNIT_GABLE = (() => {
  const shape = new THREE.Shape()
  shape.moveTo(-0.5, 0)
  shape.lineTo(0.5, 0)
  shape.lineTo(0, 1)
  shape.closePath()
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false })
  geo.translate(0, 0, -0.5)
  geo.rotateY(Math.PI / 2)
  return geo
})()
/** Hipped roof / spire: unit square base at y=0, apex at y=1. */
export const UNIT_HIP = (() => {
  const geo = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4)
  geo.rotateY(Math.PI / 4)
  geo.translate(0, 0.5, 0)
  return geo
})()

export function disposeTree(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh || o instanceof THREE.Sprite || o instanceof THREE.LineSegments))
      return
    if (!(o instanceof THREE.Sprite)) o.geometry.dispose()
    const mats = Array.isArray(o.material) ? o.material : [o.material]
    for (const m of mats) {
      for (const slot of Object.values(m)) if (slot instanceof THREE.Texture) slot.dispose()
      m.dispose()
    }
  })
}
