import * as THREE from 'three'
import type { EnvironmentId } from '../game/environments'
import type { BoardLayout } from './boardLayout'

export interface Environment3dHandle {
  group: THREE.Group
  update: (elapsedSec: number, reducedMotion: boolean) => void
  dispose: () => void
}

function addTableBase(
  group: THREE.Group,
  layout: BoardLayout,
  woodTexture: THREE.Texture,
  roughness = 0.62,
): void {
  const tableMat = new THREE.MeshStandardMaterial({
    map: woodTexture,
    roughness,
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

function createPlanter(x: number, z: number, scale = 1): THREE.Group {
  const planter = new THREE.Group()
  planter.position.set(x, -1.0, z)
  planter.scale.setScalar(scale)

  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.68, 0.5, 0.82, 12),
    new THREE.MeshStandardMaterial({ color: '#B56241', roughness: 0.84 }),
  )
  pot.position.y = 0.41
  pot.castShadow = true
  planter.add(pot)

  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.76, 0.72, 0.14, 12),
    new THREE.MeshStandardMaterial({ color: '#C9734F', roughness: 0.82 }),
  )
  rim.position.y = 0.8
  planter.add(rim)

  const soil = new THREE.Mesh(
    new THREE.CylinderGeometry(0.64, 0.64, 0.06, 10),
    new THREE.MeshStandardMaterial({ color: '#4A3122', roughness: 0.96 }),
  )
  soil.position.y = 0.82
  planter.add(soil)

  const leafMatA = new THREE.MeshStandardMaterial({ color: '#4D7B54', roughness: 0.78 })
  const leafMatB = new THREE.MeshStandardMaterial({ color: '#6B9A68', roughness: 0.78 })
  for (const [lx, ly, lz, r, m] of [
    [0, 1.35, 0, 0.56, leafMatA],
    [-0.36, 1.18, 0.22, 0.4, leafMatB],
    [0.34, 1.2, -0.22, 0.38, leafMatB],
  ] as const) {
    const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), m)
    bush.position.set(lx, ly, lz)
    bush.castShadow = true
    planter.add(bush)
  }

  return planter
}

function buildParkDiorama(layout: BoardLayout, woodTexture: THREE.Texture): Environment3dHandle {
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

  const patio = new THREE.Mesh(
    new THREE.CylinderGeometry(layout.tableHalfWidth + 2.6, layout.tableHalfWidth + 3.1, 0.14, 32),
    new THREE.MeshStandardMaterial({ color: '#E8DFCF', roughness: 0.92 }),
  )
  patio.position.y = -1.0
  patio.receiveShadow = true
  group.add(patio)

  addTableBase(group, layout, woodTexture, 0.62)

  // Hoan Kiem Lake in the back-right quadrant
  const lakeX = layout.tableHalfWidth + 4.3
  const lakeZ = -layout.tableHalfDepth - 2.6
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

  // Miniature Tháp Rùa (Turtle Tower)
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

  const edge = Math.max(layout.tableHalfWidth, layout.tableHalfDepth) + 2.8
  const treeSpecs: Array<[number, number, number]> = [
    [-edge - 0.8, -edge + 1.2, 1.35],
    [-edge - 2.0, -edge + 5.8, 1.05],
    [-edge + 2.4, -edge - 0.8, 1.15],
    [-edge - 1.1, edge - 1.0, 1.25],
    [edge + 1.3, edge - 0.5, 1.3],
    [edge + 3.8, edge - 4.4, 1.05],
  ]
  for (const [tx, tz, sc] of treeSpecs) {
    const t = createTree(tx, tz, sc)
    trees.push(t)
    group.add(t)
  }

  return {
    group,
    update(elapsedSec, reducedMotion) {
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
      disposeGroup(group)
    },
  }
}

function buildCafeDiorama(layout: BoardLayout, woodTexture: THREE.Texture): Environment3dHandle {
  const group = new THREE.Group()
  const lanterns: THREE.Group[] = []
  const steamPuffs: THREE.Mesh[] = []

  // Dark courtyard ground
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(46, 48),
    new THREE.MeshStandardMaterial({ color: '#2B1D16', roughness: 0.94, metalness: 0.02 }),
  )
  ground.rotation.x = -Math.PI / 2
  ground.position.y = -1.06
  ground.receiveShadow = true
  group.add(ground)

  // Warm terracotta octagonal courtyard patio under the walnut table
  const patio = new THREE.Mesh(
    new THREE.CylinderGeometry(layout.tableHalfWidth + 3.0, layout.tableHalfWidth + 3.4, 0.14, 8),
    new THREE.MeshStandardMaterial({ color: '#7D4834', roughness: 0.86 }),
  )
  patio.position.y = -1.0
  patio.rotation.y = Math.PI / 8
  patio.receiveShadow = true
  group.add(patio)

  addTableBase(group, layout, woodTexture, 0.48)

  // 4 corner dark-timber lantern posts with hanging glowing silk lanterns
  const postMat = new THREE.MeshStandardMaterial({ color: '#2A1910', roughness: 0.65 })
  const lanternPalette = ['#D9533D', '#F4B254', '#E37B3E', '#F6E3B8']
  const px = layout.tableHalfWidth + 1.45
  const pz = layout.tableHalfDepth + 1.35
  const postCoords: Array<[number, number]> = [
    [-px, -pz],
    [px, -pz],
    [-px, pz],
    [px, pz],
  ]

  postCoords.forEach(([lx, lz], idx) => {
    const post = new THREE.Group()
    post.position.set(lx, -1.0, lz)

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 4.2, 8), postMat)
    pole.position.y = 2.1
    pole.castShadow = true
    post.add(pole)

    const dirX = lx < 0 ? 1 : -1
    const dirZ = lz < 0 ? 1 : -1
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.1, 0.1), postMat)
    arm.position.set(dirX * 0.52, 4.08, dirZ * 0.2)
    arm.rotation.y = dirX * dirZ * -0.25
    post.add(arm)

    const hang = new THREE.Group()
    hang.position.set(dirX * 0.94, 4.05, dirZ * 0.36)
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 6), postMat)
    cord.position.y = -0.25
    hang.add(cord)

    const color = lanternPalette[idx % lanternPalette.length] ?? '#F4B254'
    const shadeMat = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.95,
      roughness: 0.45,
    })
    const shade = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12), shadeMat)
    shade.scale.set(1, 1.28, 1)
    shade.position.y = -0.95
    hang.add(shade)

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.1, 10), postMat)
    cap.position.y = -0.45
    hang.add(cap)
    const baseCap = cap.clone()
    baseCap.position.y = -1.45
    hang.add(baseCap)

    const tassel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.06, 0.36, 6),
      new THREE.MeshStandardMaterial({
        color: '#E0A854',
        emissive: '#8A4E08',
        emissiveIntensity: 0.3,
      }),
    )
    tassel.position.y = -1.66
    hang.add(tassel)

    post.add(hang)
    lanterns.push(hang)
    group.add(post)
  })

  // Stylized Hanoi Old Quarter colonial facade backdrop along north edge
  const wallZ = -layout.tableHalfDepth - 4.8
  const facadeMat = new THREE.MeshStandardMaterial({ color: '#A57546', roughness: 0.88 })
  const eaveMat = new THREE.MeshStandardMaterial({ color: '#4E2C1B', roughness: 0.78 })
  const windowGlowMat = new THREE.MeshStandardMaterial({
    color: '#FFE0A3',
    emissive: '#FFAA48',
    emissiveIntensity: 0.8,
    roughness: 0.3,
  })
  const shutterMat = new THREE.MeshStandardMaterial({ color: '#2F4D3F', roughness: 0.75 })

  const buildingW = layout.tableHalfWidth * 2 + 12
  const wall = new THREE.Mesh(new THREE.BoxGeometry(buildingW, 7.2, 1.2), facadeMat)
  wall.position.set(0, 2.5, wallZ)
  wall.receiveShadow = true
  group.add(wall)

  const eave = new THREE.Mesh(new THREE.BoxGeometry(buildingW + 1.2, 0.55, 2.1), eaveMat)
  eave.position.set(0, 6.2, wallZ + 0.35)
  group.add(eave)

  const winCount = 5
  const winSpan = buildingW - 6
  for (let i = 0; i < winCount; i += 1) {
    const wx = -winSpan / 2 + (winSpan / (winCount - 1)) * i
    const pane = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.1, 0.12), windowGlowMat)
    pane.position.set(wx, 2.6, wallZ + 0.62)
    group.add(pane)

    const leftShutter = new THREE.Mesh(new THREE.BoxGeometry(0.45, 2.15, 0.18), shutterMat)
    leftShutter.position.set(wx - 0.98, 2.6, wallZ + 0.65)
    const rightShutter = leftShutter.clone()
    rightShutter.position.x = wx + 0.98
    group.add(leftShutter, rightShutter)
  }

  // Miniature ceramic phin coffee cup resting on the outer corner of the table
  const cupGroup = new THREE.Group()
  cupGroup.position.set(layout.boardHalfWidth + 1.05, 0.0, layout.boardHalfDepth - 1.2)
  const ceramicMat = new THREE.MeshStandardMaterial({ color: '#F0E5D1', roughness: 0.32 })
  const saucer = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.48, 0.08, 16), ceramicMat)
  saucer.position.y = 0.0
  cupGroup.add(saucer)
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.32, 0.56, 16), ceramicMat)
  cup.position.y = 0.3
  cup.castShadow = true
  cupGroup.add(cup)
  const coffee = new THREE.Mesh(
    new THREE.CylinderGeometry(0.36, 0.36, 0.05, 16),
    new THREE.MeshStandardMaterial({ color: '#331D12', roughness: 0.2 }),
  )
  coffee.position.y = 0.56
  cupGroup.add(coffee)
  const phin = new THREE.Mesh(
    new THREE.CylinderGeometry(0.34, 0.34, 0.22, 16),
    new THREE.MeshStandardMaterial({ color: '#C5C9CC', metalness: 0.72, roughness: 0.28 }),
  )
  phin.position.y = 0.7
  cupGroup.add(phin)

  for (let i = 0; i < 3; i += 1) {
    const puff = new THREE.Mesh(
      new THREE.SphereGeometry(0.16 + i * 0.04, 10, 8),
      new THREE.MeshBasicMaterial({
        color: '#F6E8D4',
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      }),
    )
    puff.position.set((i - 1) * 0.1, 0.95 + i * 0.38, 0)
    cupGroup.add(puff)
    steamPuffs.push(puff)
  }
  group.add(cupGroup)

  // Courtyard terracotta planters
  group.add(createPlanter(-px - 1.6, 0, 1.1))
  group.add(createPlanter(px + 1.6, 0, 1.05))
  group.add(createPlanter(-px - 0.5, pz + 1.8, 0.95))

  return {
    group,
    update(elapsedSec, reducedMotion) {
      if (reducedMotion) return
      lanterns.forEach((l, idx) => {
        l.rotation.z = Math.sin(elapsedSec * 1.1 + idx * 1.4) * 0.08
        l.rotation.x = Math.cos(elapsedSec * 0.85 + idx) * 0.04
      })
      steamPuffs.forEach((puff, idx) => {
        const cycle = (elapsedSec * 0.48 + idx * 0.33) % 1
        puff.position.y = 0.92 + cycle * 1.35
        puff.position.x = Math.sin(elapsedSec * 1.6 + idx * 2.1) * 0.14
        const s = 0.75 + cycle * 0.9
        puff.scale.setScalar(s)
        const mat = puff.material as THREE.MeshBasicMaterial
        mat.opacity = Math.sin(cycle * Math.PI) * 0.32
      })
    },
    dispose() {
      disposeGroup(group)
    },
  }
}

function buildRooftopDiorama(layout: BoardLayout, woodTexture: THREE.Texture): Environment3dHandle {
  const group = new THREE.Group()
  const bulbs: THREE.Mesh[] = []
  const clouds: THREE.Group[] = []

  // Rooftop tiled deck
  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(layout.tableHalfWidth * 2 + 12, 0.25, layout.tableHalfDepth * 2 + 11),
    new THREE.MeshStandardMaterial({ color: '#5D4858', roughness: 0.9 }),
  )
  deck.position.y = -1.12
  deck.receiveShadow = true
  group.add(deck)

  // Sandstone parapet low wall around the back and sides
  const parapetMat = new THREE.MeshStandardMaterial({ color: '#8A676A', roughness: 0.86 })
  const wallX = layout.tableHalfWidth + 3.8
  const wallZ = layout.tableHalfDepth + 3.6
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(wallX * 2 + 0.6, 1.35, 0.55), parapetMat)
  backWall.position.set(0, -0.35, -wallZ)
  group.add(backWall)
  const sideWallGeo = new THREE.BoxGeometry(0.55, 1.35, wallZ * 2)
  const leftWall = new THREE.Mesh(sideWallGeo, parapetMat)
  leftWall.position.set(-wallX, -0.35, 0)
  const rightWall = leftWall.clone()
  rightWall.position.x = wallX
  group.add(leftWall, rightWall)

  addTableBase(group, layout, woodTexture, 0.56)

  // Sunset sun disc glowing behind the distant Red River horizon
  const sunDisc = new THREE.Mesh(
    new THREE.CircleGeometry(6.8, 32),
    new THREE.MeshBasicMaterial({ color: '#FFCB88', transparent: true, opacity: 0.92 }),
  )
  sunDisc.position.set(0, 4.8, -wallZ - 17)
  group.add(sunDisc)

  // Distant Red River shimmer band
  const river = new THREE.Mesh(
    new THREE.PlaneGeometry(76, 14),
    new THREE.MeshStandardMaterial({
      color: '#6C4259',
      emissive: '#A85852',
      emissiveIntensity: 0.25,
      roughness: 0.28,
      metalness: 0.18,
    }),
  )
  river.rotation.x = -Math.PI / 2
  river.position.set(0, -3.5, -wallZ - 9)
  group.add(river)

  // Distant Long Biên bridge steel arches
  const bridgeMat = new THREE.MeshStandardMaterial({ color: '#311E33', roughness: 0.72 })
  const spanDeck = new THREE.Mesh(new THREE.BoxGeometry(58, 0.35, 0.7), bridgeMat)
  spanDeck.position.set(0, -2.0, -wallZ - 11)
  group.add(spanDeck)
  for (let i = -3; i <= 3; i += 1) {
    const arch = new THREE.Mesh(new THREE.TorusGeometry(3.8, 0.16, 6, 18, Math.PI), bridgeMat)
    arch.position.set(i * 7.6, -2.0, -wallZ - 11)
    group.add(arch)
  }

  // Flanking twilight city skyline silhouettes with tiny lit amber windows
  const towerMat = new THREE.MeshStandardMaterial({ color: '#2F1D36', roughness: 0.85 })
  const winMat = new THREE.MeshBasicMaterial({ color: '#FFD480' })
  const skylineSpecs: Array<[number, number, number, number]> = [
    [-21, -wallZ - 13, 3.6, 8.5],
    [-16.5, -wallZ - 14, 3.2, 11.4],
    [-12.2, -wallZ - 13.5, 2.8, 7.2],
    [12.4, -wallZ - 13.5, 3.1, 8.2],
    [16.8, -wallZ - 14.5, 3.8, 12.2],
    [21.6, -wallZ - 13, 3.4, 7.6],
  ]
  for (const [bx, bz, bw, bh] of skylineSpecs) {
    const bldg = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 2.4), towerMat)
    bldg.position.set(bx, bh / 2 - 4, bz)
    group.add(bldg)

    for (let r = 0; r < 3; r += 1) {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.48), winMat)
      w.position.set(bx + (r - 1) * 0.72, bh - 4.8 - r * 1.15, bz + 1.24)
      group.add(w)
    }
  }

  // 4 slender rooftop iron poles + catenary Edison string lights
  const poleMat = new THREE.MeshStandardMaterial({ color: '#241826', roughness: 0.6 })
  const px = layout.tableHalfWidth + 1.55
  const pz = layout.tableHalfDepth + 1.45
  const corners: Array<[number, number]> = [
    [-px, -pz],
    [px, -pz],
    [px, pz],
    [-px, pz],
  ]
  for (const [cx, cz] of corners) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 4.2, 8), poleMat)
    pole.position.set(cx, 1.1, cz)
    group.add(pole)
  }

  const bulbGeo = new THREE.SphereGeometry(0.16, 10, 8)
  const stringPairs: Array<[number, number]> = [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 0],
  ]
  for (const [aIdx, bIdx] of stringPairs) {
    const a = corners[aIdx]
    const b = corners[bIdx]
    if (!a || !b) continue
    const start = new THREE.Vector3(a[0], 3.15, a[1])
    const mid = new THREE.Vector3((a[0] + b[0]) / 2, 2.85, (a[1] + b[1]) / 2)
    const end = new THREE.Vector3(b[0], 3.15, b[1])
    const curve = new THREE.QuadraticBezierCurve3(start, mid, end)

    const wireGeo = new THREE.TubeGeometry(curve, 18, 0.025, 6, false)
    group.add(new THREE.Mesh(wireGeo, poleMat))

    for (let i = 1; i <= 5; i += 1) {
      const pt = curve.getPoint(i / 6)
      const bulbMat = new THREE.MeshBasicMaterial({ color: '#FFE7AD' })
      const bulb = new THREE.Mesh(bulbGeo, bulbMat)
      bulb.position.set(pt.x, pt.y - 0.14, pt.z)
      group.add(bulb)
      bulbs.push(bulb)
    }
  }

  // Slow drifting stylized sunset clouds
  const cloudMat = new THREE.MeshBasicMaterial({
    color: '#FFD0B4',
    transparent: true,
    opacity: 0.42,
  })
  for (const [cx, cy, cz, sc] of [
    [-11, 8.2, -wallZ - 14, 1.15],
    [9, 9.4, -wallZ - 15, 1.35],
    [1, 10.6, -wallZ - 16, 0.95],
  ] as const) {
    const cloud = new THREE.Group()
    cloud.position.set(cx, cy, cz)
    cloud.scale.setScalar(sc)
    for (const [dx, dy, r] of [
      [-1.1, 0, 0.9],
      [0, 0.35, 1.15],
      [1.25, -0.05, 0.85],
    ] as const) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), cloudMat)
      puff.scale.set(1.3, 0.62, 0.7)
      puff.position.set(dx, dy, 0)
      cloud.add(puff)
    }
    group.add(cloud)
    clouds.push(cloud)
  }

  // Rooftop planters
  group.add(createPlanter(-px - 1.1, -pz + 1.2, 1.0))
  group.add(createPlanter(px + 1.1, -pz + 1.2, 1.0))
  group.add(createPlanter(-px - 1.1, pz - 1.2, 0.95))
  group.add(createPlanter(px + 1.1, pz - 1.2, 0.95))

  return {
    group,
    update(elapsedSec, reducedMotion) {
      if (reducedMotion) return
      bulbs.forEach((bulb, idx) => {
        const s = 0.92 + Math.sin(elapsedSec * 2.2 + idx * 0.9) * 0.14
        bulb.scale.setScalar(s)
      })
      clouds.forEach((cloud, idx) => {
        const base = idx === 0 ? -11 : idx === 1 ? 9 : 1
        cloud.position.x = base + Math.sin(elapsedSec * 0.16 + idx * 2.1) * 2.4
      })
    },
    dispose() {
      disposeGroup(group)
    },
  }
}

function disposeGroup(group: THREE.Group): void {
  const geometries = new Set<THREE.BufferGeometry>()
  const materials = new Set<THREE.Material>()

  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      geometries.add(obj.geometry)
      if (Array.isArray(obj.material)) {
        for (const m of obj.material) materials.add(m)
      } else {
        materials.add(obj.material)
      }
    }
  })

  for (const g of geometries) g.dispose()
  for (const m of materials) m.dispose()
}

export function buildEnvironment3d(
  layout: BoardLayout,
  environment: EnvironmentId,
  woodTexture: THREE.Texture,
): Environment3dHandle {
  switch (environment) {
    case 'cafe-evening':
      return buildCafeDiorama(layout, woodTexture)
    case 'rooftop-sunset':
      return buildRooftopDiorama(layout, woodTexture)
    default:
      return buildParkDiorama(layout, woodTexture)
  }
}
