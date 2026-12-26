import * as THREE from 'three'
import type { EnvironmentId } from '../game/environments'
import type { BoardLayout } from './boardLayout'

export interface ParkEnvironmentHandle {
  group: THREE.Group
  update: (elapsedSec: number, reducedMotion: boolean) => void
  dispose: () => void
}

function createTree(x: number, z: number, scale: number): THREE.Group {
  const tree = new THREE.Group()
  tree.position.set(x, -1.05, z)
  tree.scale.setScalar(scale)

  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.32, 1.8, 8),
    new THREE.MeshStandardMaterial({ color: '#7D5434', roughness: 0.88 }),
  )
  trunk.position.y = 0.9
  trunk.castShadow = true
  tree.add(trunk)

  const crown = new THREE.Group()
  crown.position.y = 2.0
  const foliageA = new THREE.MeshStandardMaterial({ color: '#6AA86D', roughness: 0.78 })
  const foliageB = new THREE.MeshStandardMaterial({ color: '#82BC7E', roughness: 0.78 })
  const foliageC = new THREE.MeshStandardMaterial({ color: '#9FD08F', roughness: 0.78 })

  const puffs: Array<[number, number, number, number, THREE.MeshStandardMaterial]> = [
    [0, 0.35, 0, 1.25, foliageA],
    [-0.78, 0.05, 0.35, 0.88, foliageB],
    [0.72, 0.1, -0.35, 0.85, foliageB],
    [0.15, 0.88, 0.3, 0.76, foliageC],
    [-0.35, 0.75, -0.45, 0.72, foliageA],
  ]
  for (const [px, py, pz, r, mat] of puffs) {
    const sphere = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), mat)
    sphere.position.set(px, py, pz)
    sphere.castShadow = true
    crown.add(sphere)
  }
  tree.add(crown)
  tree.userData.crown = crown
  return tree
}

/**
 * Stylized low-poly Hoan Kiem Park (Day) diorama framing the oak tabletop.
 */
export function buildParkEnvironment(
  layout: BoardLayout,
  _environment: EnvironmentId,
  woodTexture: THREE.Texture,
): ParkEnvironmentHandle {
  const group = new THREE.Group()
  const ripples: THREE.Mesh[] = []
  const trees: THREE.Group[] = []

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(46, 48),
    new THREE.MeshStandardMaterial({ color: '#CFE8CA', roughness: 0.96, metalness: 0 }),
  )
  ground.rotation.x = -Math.PI / 2
  ground.position.y = -1.06
  ground.receiveShadow = true
  group.add(ground)

  // Warm stone clearing patio directly under the oak park table
  const patio = new THREE.Mesh(
    new THREE.CylinderGeometry(layout.tableHalfWidth + 2.6, layout.tableHalfWidth + 3.1, 0.14, 32),
    new THREE.MeshStandardMaterial({ color: '#E8DFCF', roughness: 0.92 }),
  )
  patio.position.y = -1.0
  patio.receiveShadow = true
  group.add(patio)

  // Carved oak park table base + 4 sturdy legs beneath the board
  const tableMat = new THREE.MeshStandardMaterial({
    map: woodTexture,
    roughness: 0.62,
    metalness: 0.04,
  })
  const tableSlab = new THREE.Mesh(
    new THREE.BoxGeometry(layout.tableHalfWidth * 2, 0.42, layout.tableHalfDepth * 2),
    tableMat,
  )
  tableSlab.position.y = -0.25
  tableSlab.castShadow = true
  tableSlab.receiveShadow = true
  group.add(tableSlab)

  const legGeo = new THREE.BoxGeometry(0.55, 0.72, 0.55)
  const legX = layout.tableHalfWidth - 0.95
  const legZ = layout.tableHalfDepth - 0.95
  for (const [lx, lz] of [
    [-legX, -legZ],
    [legX, -legZ],
    [-legX, legZ],
    [legX, legZ],
  ] as const) {
    const leg = new THREE.Mesh(legGeo, tableMat)
    leg.position.set(lx, -0.78, lz)
    leg.castShadow = true
    group.add(leg)
  }

  // Hoan Kiem Lake in the north-east (back-right) quadrant
  const lakeX = layout.tableHalfWidth + 5.8
  const lakeZ = -layout.tableHalfDepth - 4.4
  const lake = new THREE.Mesh(
    new THREE.CircleGeometry(9.6, 36),
    new THREE.MeshStandardMaterial({
      color: '#76B9AD',
      roughness: 0.25,
      metalness: 0.08,
    }),
  )
  lake.rotation.x = -Math.PI / 2
  lake.scale.set(1.25, 0.85, 1)
  lake.position.set(lakeX, -0.99, lakeZ)
  lake.receiveShadow = true
  group.add(lake)

  // Gentle lake ripple rings
  for (let i = 0; i < 3; i += 1) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.75 + i * 0.85, 1.9 + i * 0.85, 32),
      new THREE.MeshBasicMaterial({
        color: '#EBF8F5',
        transparent: true,
        opacity: 0.42 - i * 0.08,
        side: THREE.DoubleSide,
      }),
    )
    ring.rotation.x = -Math.PI / 2
    ring.position.set(lakeX - 0.6, -0.96, lakeZ + 0.4)
    group.add(ring)
    ripples.push(ring)
  }

  // Stylized miniature Tháp Rùa (Turtle Tower) on its grassy islet
  const tower = new THREE.Group()
  tower.position.set(lakeX - 0.6, -0.98, lakeZ + 0.4)
  const islet = new THREE.Mesh(
    new THREE.CylinderGeometry(1.65, 1.95, 0.24, 16),
    new THREE.MeshStandardMaterial({ color: '#9AC396', roughness: 0.9 }),
  )
  islet.position.y = 0.1
  tower.add(islet)

  const stoneMat = new THREE.MeshStandardMaterial({ color: '#EAE0CD', roughness: 0.82 })
  const roofMat = new THREE.MeshStandardMaterial({ color: '#8E7D67', roughness: 0.85 })
  const tier1 = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.72, 0.95), stoneMat)
  tier1.position.y = 0.56
  tier1.castShadow = true
  tower.add(tier1)
  const tier2 = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.56, 0.72), stoneMat)
  tier2.position.y = 1.18
  tier2.castShadow = true
  tower.add(tier2)
  const tier3 = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.42, 0.52), stoneMat)
  tier3.position.y = 1.65
  tower.add(tier3)
  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.6, 0.44, 4), roofMat)
  roof.position.y = 2.04
  roof.rotation.y = Math.PI / 4
  tower.add(roof)
  group.add(tower)

  // Curved red Cau The Huc bridge accent
  const bridge = new THREE.Mesh(
    new THREE.TorusGeometry(2.6, 0.18, 8, 24, Math.PI * 0.68),
    new THREE.MeshStandardMaterial({ color: '#C8533D', roughness: 0.6 }),
  )
  bridge.position.set(lakeX + 4.4, -1.65, lakeZ + 2.8)
  bridge.rotation.z = Math.PI * 0.16
  bridge.rotation.y = 0.35
  group.add(bridge)

  // Stylized park trees around the perimeter
  const edge = Math.max(layout.tableHalfWidth, layout.tableHalfDepth) + 4.4
  const treeSpecs: Array<[number, number, number]> = [
    [-edge - 1.2, -edge + 1.5, 1.35],
    [-edge - 2.6, -edge + 6.4, 1.05],
    [-edge + 2.8, -edge - 1.4, 1.15],
    [-edge - 1.5, edge - 1.0, 1.25],
    [edge + 1.8, edge - 0.5, 1.3],
    [edge + 4.8, edge - 4.8, 1.05],
  ]
  for (const [tx, tz, sc] of treeSpecs) {
    const t = createTree(tx, tz, sc)
    trees.push(t)
    group.add(t)
  }

  return {
    group,
    update(elapsedSec: number, reducedMotion: boolean) {
      if (reducedMotion) return
      trees.forEach((tree, idx) => {
        const crown = tree.userData.crown as THREE.Group | undefined
        if (!crown) return
        crown.rotation.z = Math.sin(elapsedSec * 0.8 + idx * 1.3) * 0.045
        crown.rotation.x = Math.cos(elapsedSec * 0.65 + idx * 0.9) * 0.03
      })
      ripples.forEach((ring, idx) => {
        const pulse = (elapsedSec * 0.25 + idx * 0.33) % 1
        const s = 0.82 + pulse * 0.48
        ring.scale.set(s * 1.18, s * 0.85, 1)
        const mat = ring.material as THREE.MeshBasicMaterial
        mat.opacity = Math.max(0, (1 - pulse) * 0.45)
      })
    },
    dispose() {
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose()
          if (Array.isArray(obj.material)) {
            for (const m of obj.material) m.dispose()
          } else {
            obj.material.dispose()
          }
        }
      })
    },
  }
}
