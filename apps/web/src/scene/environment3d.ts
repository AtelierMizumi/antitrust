import * as THREE from 'three'
import type { EnvironmentId } from '../game/environments'
import type { BoardLayout } from './boardLayout'
import {
  disposeTree,
  PaintBatch,
  seeded,
  UNIT_BLOB,
  UNIT_CYL,
  UNIT_GABLE,
  UNIT_HIP,
} from './meshKit'
import { createCementTileTexture, createWoodTexture } from './tileTextures'

export interface Environment3dHandle {
  group: THREE.Group
  update: (elapsedSec: number, reducedMotion: boolean) => void
  dispose: () => void
}

/** Lighting and grading per scene. The table stays readable; the mood comes from the key light. */
export interface SceneLook {
  background: string
  exposure: number
  envIntensity: number
  hemi: [sky: string, ground: string, intensity: number]
  sun: { color: string; intensity: number; pos: [number, number, number] }
  lamps: Array<{ color: string; intensity: number; pos: [number, number, number] }>
  /** 0..1, lights the miniature city windows. */
  night: number
  lacquer: string
  wood: [base: string, grain: string]
}

export const SCENE_LOOKS: Record<EnvironmentId, SceneLook> = {
  'park-day': {
    background: '#6FA565',
    exposure: 0.92,
    envIntensity: 0.36,
    hemi: ['#DCEBFA', '#7E9468', 0.75],
    sun: { color: '#FFF0D4', intensity: 2.5, pos: [-11, 22, -7] },
    lamps: [],
    night: 0,
    lacquer: '#9E1F1A',
    wood: ['#B98552', '#7C4F2A'],
  },
  'cafe-evening': {
    background: '#16202F',
    exposure: 1.08,
    envIntensity: 0.3,
    hemi: ['#6E86B5', '#4A2F22', 0.75],
    sun: { color: '#FFD9A0', intensity: 2.1, pos: [7, 20, 6] },
    lamps: [
      { color: '#FF9A3D', intensity: 90, pos: [-12, 6, -8] },
      { color: '#FFB45C', intensity: 80, pos: [12, 6, -7] },
      { color: '#FF6A3D', intensity: 46, pos: [-11, 5, 9] },
    ],
    night: 1,
    lacquer: '#7E1713',
    wood: ['#6B4128', '#3A2013'],
  },
  'rooftop-sunset': {
    background: '#E59A6B',
    exposure: 1.0,
    envIntensity: 0.42,
    hemi: ['#FFD3B0', '#7A5570', 0.85],
    sun: { color: '#FFB070', intensity: 3.3, pos: [-19, 12, -6] },
    lamps: [{ color: '#FFC46B', intensity: 40, pos: [11, 6, 8] }],
    night: 0.55,
    lacquer: '#8C1B18',
    wood: ['#9A6240', '#5E3320'],
  },
}

const FLOOR_Y = -3.1

function paintMaterial(roughness = 0.7): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness: 0.02 })
}

/** The stackable plastic stool found on every Vietnamese pavement. */
function addStool(b: PaintBatch, color: string, x: number, z: number, rot: number) {
  b.add(UNIT_CYL, color, [x, FLOOR_Y + 2.06, z], [0, rot, 0], [2.3, 0.16, 2.3])
  b.add(
    new THREE.TorusGeometry(1.12, 0.09, 8, 28),
    color,
    [x, FLOOR_Y + 2.1, z],
    [Math.PI / 2, 0, 0],
  )
  b.add(UNIT_CYL, '#1B2231', [x, FLOOR_Y + 2.15, z], [0, 0, 0], [0.34, 0.01, 0.34])
  for (let i = 0; i < 4; i += 1) {
    const a = rot + Math.PI / 4 + (i * Math.PI) / 2
    const sx = Math.cos(a)
    const sz = Math.sin(a)
    b.add(
      new THREE.CylinderGeometry(0.13, 0.17, 2.05, 8),
      color,
      [x + sx * 0.98, FLOOR_Y + 1.02, z + sz * 0.98],
      [sz * 0.1, 0, -sx * 0.1],
    )
  }
  b.add(
    new THREE.TorusGeometry(0.98, 0.06, 6, 24),
    color,
    [x, FLOOR_Y + 0.85, z],
    [Math.PI / 2, 0, 0],
  )
}

function addPlant(b: PaintBatch, x: number, z: number, s: number, rand: () => number) {
  b.add(new THREE.CylinderGeometry(0.85 * s, 0.6 * s, 1.2 * s, 18), '#B5532F', [
    x,
    FLOOR_Y + 0.6 * s,
    z,
  ])
  b.add(new THREE.CylinderGeometry(0.95 * s, 0.95 * s, 0.18 * s, 18), '#C9683F', [
    x,
    FLOOR_Y + 1.2 * s,
    z,
  ])
  const greens = ['#2F7A48', '#3F8F4F', '#62AD5C']
  for (let i = 0; i < 13; i += 1) {
    const a = i * 2.4
    const lean = 0.35 + rand() * 0.7
    b.add(
      UNIT_BLOB,
      greens[i % 3] ?? '#3F8F4F',
      [x + Math.cos(a) * lean * s, FLOOR_Y + (1.6 + rand() * 1.0) * s, z + Math.sin(a) * lean * s],
      [lean * Math.sin(a), 0, -lean * Math.cos(a)],
      [0.34 * s, 1.5 * s, 0.34 * s],
    )
  }
}

function addIcedCoffee(group: THREE.Group, x: number, z: number) {
  const glass = new THREE.Group()
  glass.position.set(x, 0, z)
  const drink = new THREE.Mesh(
    new THREE.CylinderGeometry(0.4, 0.34, 0.82, 24),
    new THREE.MeshStandardMaterial({ color: '#7A4A26', roughness: 0.2 }),
  )
  drink.position.y = 0.44
  const milk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.345, 0.335, 0.18, 24),
    new THREE.MeshStandardMaterial({ color: '#F3E3C3', roughness: 0.4 }),
  )
  milk.position.y = 0.11
  const shell = new THREE.Mesh(
    new THREE.CylinderGeometry(0.46, 0.38, 1.14, 28, 1, true),
    new THREE.MeshPhysicalMaterial({
      color: '#FFFFFF',
      roughness: 0.05,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
    }),
  )
  shell.position.y = 0.57
  glass.add(drink, milk, shell)
  const iceMat = new THREE.MeshStandardMaterial({
    color: '#F4FAFF',
    roughness: 0.08,
    transparent: true,
    opacity: 0.72,
  })
  for (const [ix, iz, r] of [
    [-0.13, 0.05, 0.3],
    [0.14, -0.08, 0.9],
    [0.02, 0.17, 1.6],
  ] as const) {
    const ice = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, 0.22), iceMat)
    ice.position.set(ix, 0.87, iz)
    ice.rotation.set(r * 0.4, r, 0.2)
    glass.add(ice)
  }
  const straw = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.035, 1.5, 8),
    new THREE.MeshStandardMaterial({ color: '#D7261E', roughness: 0.4 }),
  )
  straw.position.set(0.16, 0.98, 0.06)
  straw.rotation.z = -0.26
  glass.add(straw)
  glass.traverse((o) => {
    if (o instanceof THREE.Mesh && o !== shell) o.castShadow = true
  })
  group.add(glass)
}

function addTable(group: THREE.Group, layout: BoardLayout, look: SceneLook, anisotropy: number) {
  const w = layout.boardHalfWidth * 2 + 5.2
  const d = layout.boardHalfDepth * 2 + 4
  const wood = createWoodTexture(look.wood[0], look.wood[1], anisotropy)
  wood.repeat.set(w / 5, d / 5)
  const mat = new THREE.MeshStandardMaterial({ map: wood, roughness: 0.42 })
  const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.44, d), mat)
  top.position.y = -0.24
  top.castShadow = true
  top.receiveShadow = true
  group.add(top)
  const legs = new PaintBatch()
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      legs.box(look.wood[1], 0.6, 2.7, 0.6, sx * (w / 2 - 0.7), FLOOR_Y, sz * (d / 2 - 0.7))
  group.add(legs.build(paintMaterial()))
  return { halfW: w / 2, halfD: d / 2 }
}

function floor(
  group: THREE.Group,
  material: THREE.Material,
  size: number,
  y = FLOOR_Y,
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), material)
  m.rotation.x = -Math.PI / 2
  m.position.y = y
  m.receiveShadow = true
  group.add(m)
  return m
}

interface Sway {
  obj: THREE.Object3D
  phase: number
  amp: number
}

function addTree(
  group: THREE.Group,
  sways: Sway[],
  x: number,
  z: number,
  s: number,
  rand: () => number,
) {
  const trunk = new PaintBatch()
  trunk.add(new THREE.CylinderGeometry(0.34, 0.62, 6, 10), '#6B4A32', [0, 3, 0], [0, 0, 0.05])
  trunk.add(new THREE.CylinderGeometry(0.16, 0.28, 3, 8), '#6B4A32', [1, 5.4, 0.2], [0, 0, -0.8])
  const t = trunk.build(paintMaterial(0.9))
  t.position.set(x, FLOOR_Y, z)
  t.scale.setScalar(s)
  group.add(t)
  const crown = new PaintBatch()
  const greens = ['#2F7A48', '#3F8F4F', '#57A55A', '#7DBE5E']
  for (let i = 0; i < 24; i += 1) {
    const a = i * 2.39
    const r = Math.sqrt(i / 24) * 2.9
    const size = 1.5 + rand() * 1.1
    crown.add(
      UNIT_BLOB,
      greens[Math.floor(rand() * 4)] ?? '#3F8F4F',
      [Math.cos(a) * r, 1.6 - r * 0.38 + rand() * 0.9, Math.sin(a) * r],
      [rand() * 3, rand() * 3, 0],
      [size, size * 0.72, size],
    )
  }
  const c = crown.build(paintMaterial(0.8))
  c.position.set(x, FLOOR_Y + 6.2 * s, z)
  c.scale.setScalar(s)
  group.add(c)
  sways.push({ obj: c, phase: x * 0.7 + z, amp: 0.018 })
}

function addStringLights(
  group: THREE.Group,
  from: THREE.Vector3,
  to: THREE.Vector3,
  colors: string[],
  size: number,
) {
  const n = 11
  const cord: THREE.Vector3[] = []
  const bulbs: THREE.Mesh[] = []
  for (let i = 0; i <= n; i += 1) {
    const u = i / n
    const p = from.clone().lerp(to, u)
    p.y -= Math.sin(u * Math.PI) * 1.1
    cord.push(p)
    if (i === 0 || i === n) continue
    const color = colors[i % colors.length] ?? '#FFC766'
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(size, 14, 10),
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 1.3,
        roughness: 0.5,
      }),
    )
    bulb.position.copy(p).add(new THREE.Vector3(0, -size, 0))
    bulb.scale.y = 1.15
    group.add(bulb)
    bulbs.push(bulb)
  }
  const line = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cord), 40, 0.03, 5),
    new THREE.MeshStandardMaterial({ color: '#1B2231', roughness: 0.8 }),
  )
  group.add(line)
  return bulbs
}

export function buildEnvironment3d(
  layout: BoardLayout,
  env: EnvironmentId,
  anisotropy: number,
): Environment3dHandle {
  const look = SCENE_LOOKS[env]
  const group = new THREE.Group()
  const sways: Sway[] = []
  const rand = seeded(env.length * 97)
  const table = addTable(group, layout, look, anisotropy)
  const { halfW, halfD } = table
  const props = new PaintBatch()
  const bulbs: THREE.Mesh[] = []
  let drifting: THREE.InstancedMesh | null = null

  if (env === 'park-day') {
    floor(group, new THREE.MeshStandardMaterial({ color: '#5C9650', roughness: 1 }), 160)
    const paving = createCementTileTexture(
      { base: '#C9C0AC', a: '#BBB09A', b: '#A99D86' },
      anisotropy,
    )
    paving.repeat.set(16, 10)
    const path = new THREE.Mesh(
      new THREE.PlaneGeometry(46, 28),
      new THREE.MeshStandardMaterial({ map: paving, roughness: 0.95 }),
    )
    path.rotation.x = -Math.PI / 2
    path.position.set(0, FLOOR_Y + 0.02, 3)
    path.receiveShadow = true
    group.add(path)
    for (const [x, z, w, d] of [
      [0, -11.1, 46.6, 0.4],
      [0, 17.1, 46.6, 0.4],
    ] as const)
      props.box('#F1ECDF', w, 0.3, d, x, FLOOR_Y, z)

    const lake = new THREE.Mesh(
      new THREE.CircleGeometry(1, 128),
      new THREE.MeshStandardMaterial({ color: '#2F8E8A', roughness: 0.1, metalness: 0.15 }),
    )
    lake.rotation.x = -Math.PI / 2
    lake.scale.set(30, 9, 1)
    lake.position.set(6, FLOOR_Y + 0.04, -21)
    group.add(lake)
    // Turtle Tower on its islet, full size this time.
    const tx = 9
    const tz = -19
    props.add(UNIT_CYL, '#6FAE5E', [tx, FLOOR_Y + 0.2, tz], [0, 0, 0], [8, 0.4, 5])
    props.box('#E6DCC2', 4, 2, 2.6, tx, FLOOR_Y + 0.4, tz)
    props.box('#DCCFB0', 3, 1.5, 2, tx, FLOOR_Y + 2.4, tz)
    props.box('#E6DCC2', 1.9, 1.2, 1.4, tx, FLOOR_Y + 3.9, tz)
    props.add(UNIT_HIP, '#8C6B4F', [tx, FLOOR_Y + 5.1, tz], [0, 0, 0], [2.6, 1, 2])
    for (const o of [-1.2, 0, 1.2])
      props.box('#5B4A38', 0.6, 1.2, 0.05, tx + o, FLOOR_Y + 0.7, tz + 1.31)

    addTree(group, sways, -halfW - 5, -halfD - 2.5, 1.05, rand)
    addTree(group, sways, halfW + 7, -halfD + 1, 0.95, rand)
    addTree(group, sways, -halfW - 8, halfD - 3, 0.9, rand)
    addTree(group, sways, -halfW + 3, -halfD - 9, 0.85, rand)
    for (let i = 0; i < 26; i += 1) {
      const x = -24 + rand() * 48
      props.add(
        UNIT_BLOB,
        i % 3 ? '#5FA154' : '#4C8F4A',
        [x, FLOOR_Y + 0.4, -12.4 - rand() * 1.4],
        [0, rand() * 3, 0],
        [1.6, 1.1, 1.3],
      )
      if (i % 2)
        props.add(
          UNIT_BLOB,
          i % 4 === 1 ? '#FFC21A' : '#E85D9E',
          [x, FLOOR_Y + 0.95, -12 - rand()],
          [0, 0, 0],
          [0.3, 0.24, 0.3],
        )
    }
    addStool(props, '#D7261E', -halfW - 2.4, 2.2, 0.3)
    addStool(props, '#1F5FBF', halfW + 2.5, -1.4, 0.9)
    addStool(props, '#1F5FBF', -3.4, halfD + 2.6, 0.2)
    addStool(props, '#D7261E', 4.6, halfD + 2.5, 0.7)
    addIcedCoffee(group, -halfW + 1.15, -layout.boardHalfDepth + 1)

    // Leaves drift across the table now and then.
    drifting = new THREE.InstancedMesh(
      new THREE.CircleGeometry(0.13, 5),
      new THREE.MeshStandardMaterial({ color: '#E8B93C', side: THREE.DoubleSide, roughness: 0.8 }),
      14,
    )
    drifting.castShadow = true
    group.add(drifting)
  } else if (env === 'cafe-evening') {
    const cement = createCementTileTexture(
      { base: '#C9B48E', a: '#2C4A6E', b: '#8E3B2B' },
      anisotropy,
    )
    cement.repeat.set(36, 36)
    floor(group, new THREE.MeshStandardMaterial({ map: cement, roughness: 0.55 }), 76)
    // Shopfront of a tube house at the back.
    const wz = -halfD - 6.5
    props.box('#C98E2E', 60, 12, 1, 0, FLOOR_Y, wz)
    props.box('#7E1713', 60, 1, 1.1, 0, FLOOR_Y, wz + 0.06)
    for (let i = -3; i <= 3; i += 1) {
      const x = i * 6.2
      props.box('#234B3A', 3.6, 6.4, 0.3, x, FLOOR_Y + 0.6, wz + 0.5)
      for (let s = 0; s < 9; s += 1)
        props.box('#2F6450', 1.4, 0.16, 0.1, x - 0.86, FLOOR_Y + 1.2 + s * 0.6, wz + 0.7)
      for (let s = 0; s < 9; s += 1)
        props.box('#2F6450', 1.4, 0.16, 0.1, x + 0.86, FLOOR_Y + 1.2 + s * 0.6, wz + 0.7)
    }
    addStool(props, '#D7261E', -halfW - 2.3, -1.6, 0.3)
    addStool(props, '#D7261E', halfW + 2.3, 2, 0.9)
    addStool(props, '#1F5FBF', halfW + 2.6, -3.4, 0.1)
    addStool(props, '#1F5FBF', -4, halfD + 2.5, 0.2)
    addStool(props, '#D7261E', 3.4, halfD + 2.6, 0.6)
    addPlant(props, -halfW - 4, -halfD - 3, 1.7, rand)
    addPlant(props, halfW + 4, -halfD - 3, 1.5, rand)
    addPlant(props, -halfW - 5.5, halfD - 1, 1.3, rand)
    addIcedCoffee(group, -halfW + 1.15, -layout.boardHalfDepth + 1)
    addIcedCoffee(group, halfW - 1.15, layout.boardHalfDepth - 1.4)
    const silk = ['#FF7A3D', '#FFC21A', '#F2553F', '#FFE3A1']
    const a = new THREE.Vector3(-halfW - 7, 4.6, -halfD - 4)
    const b = new THREE.Vector3(halfW + 7, 4.6, -halfD - 4)
    bulbs.push(...addStringLights(group, a, b, silk, 0.42))
  } else {
    const deck = createCementTileTexture(
      { base: '#B5654A', a: '#A4573E', b: '#C47A58' },
      anisotropy,
    )
    deck.repeat.set(9, 7)
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(halfW * 2 + 13, 0.5, halfD * 2 + 12),
      new THREE.MeshStandardMaterial({ map: deck, roughness: 0.85 }),
    )
    roof.position.y = FLOOR_Y - 0.25
    roof.receiveShadow = true
    group.add(roof)
    const ex = halfW + 6.3
    const ez = halfD + 5.8
    props.box('#E8D8BE', ex * 2 + 0.6, 1.7, 0.5, 0, FLOOR_Y, -ez)
    props.box('#F4E9D4', ex * 2 + 0.9, 0.2, 0.8, 0, FLOOR_Y + 1.7, -ez)
    for (const s of [-1, 1]) {
      props.box('#E8D8BE', 0.5, 1.7, ez * 2, s * ex, FLOOR_Y, 0)
      props.box('#F4E9D4', 0.8, 0.2, ez * 2, s * ex, FLOOR_Y + 1.7, 0)
    }
    // The old town below: a sea of tiled roofs.
    const town = new PaintBatch()
    const walls = ['#E9B765', '#EBD9B4', '#C98E5A', '#B9C7B0', '#D9A08A']
    for (let gx = -13; gx <= 13; gx += 1) {
      for (let gz = -11; gz <= 5; gz += 1) {
        const x = gx * 3.5 + rand() * 0.8
        const z = gz * 4.2
        if (Math.abs(x) < ex + 2 && Math.abs(z) < ez + 2.4) continue
        const h = 5 + rand() * 5
        town.box(walls[Math.floor(rand() * 5)] ?? '#E9B765', 3, h, 3.7, x, FLOOR_Y - 13, z)
        if (rand() < 0.7)
          town.add(
            UNIT_GABLE,
            rand() < 0.7 ? '#B5452C' : '#8F3B28',
            [x, FLOOR_Y - 13 + h, z],
            [0, 0, 0],
            [3.1, 1.1, 3.9],
          )
        else
          town.add(
            UNIT_CYL,
            '#D5DCE2',
            [x, FLOOR_Y - 12.3 + h, z],
            [0, 0, Math.PI / 2],
            [1.1, 1.9, 1.1],
          )
      }
    }
    group.add(town.build(paintMaterial(0.85)))
    floor(
      group,
      new THREE.MeshStandardMaterial({ color: '#8C5B58', roughness: 1 }),
      200,
      FLOOR_Y - 13,
    )
    // Stainless water tank, a fixture of every Hanoi rooftop.
    const steel = new THREE.MeshStandardMaterial({
      color: '#DDE3E8',
      metalness: 0.85,
      roughness: 0.28,
    })
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 4, 28), steel)
    tank.rotation.z = Math.PI / 2
    tank.position.set(halfW + 3, FLOOR_Y + 2.9, -halfD - 3)
    tank.castShadow = true
    group.add(tank)
    for (const s of [-1.3, 1.3])
      props.box('#4B5563', 0.25, 1.6, 2.2, halfW + 3 + s, FLOOR_Y, -halfD - 3)
    addPlant(props, -halfW - 4.4, -halfD - 3.6, 1.5, rand)
    addPlant(props, -halfW - 1.6, -halfD - 4, 1.15, rand)
    addPlant(props, halfW + 4.4, 1.6, 1.3, rand)
    addStool(props, '#D7261E', -halfW - 2.4, 1.5, 0.3)
    addStool(props, '#1F5FBF', halfW + 2.3, -1.2, 0.8)
    addStool(props, '#D7261E', -2.6, halfD + 2.5, 0.2)
    addIcedCoffee(group, -halfW + 1.15, -layout.boardHalfDepth + 1)
    const warm = ['#FFD88A', '#FFC766']
    for (const s of [-1, 1])
      props.add(UNIT_CYL, '#33261F', [s * ex, FLOOR_Y + 4, -ez], [0, 0, 0], [0.2, 8, 0.2])
    bulbs.push(
      ...addStringLights(
        group,
        new THREE.Vector3(-ex, FLOOR_Y + 7.8, -ez),
        new THREE.Vector3(ex, FLOOR_Y + 7.8, -ez),
        warm,
        0.2,
      ),
    )
  }

  group.add(props.build(paintMaterial(0.5)))
  const dummy = new THREE.Object3D()
  const placeLeaves = (t: number) => {
    if (!drifting) return
    for (let i = 0; i < drifting.count; i += 1) {
      const cycle = (t * 0.07 + i * 0.193) % 1
      const x = -16 + ((i * 7.3) % 22) + cycle * 10
      const z = -11 + ((i * 5.1) % 18) + Math.sin(t * 0.9 + i) * 0.7
      dummy.position.set(x, 8 - cycle * 11.2, z)
      dummy.rotation.set(t * 1.3 + i, t * 0.8 + i * 2, Math.sin(t * 1.6 + i))
      dummy.updateMatrix()
      drifting.setMatrixAt(i, dummy.matrix)
    }
    drifting.instanceMatrix.needsUpdate = true
  }
  if (drifting) drifting.visible = false

  return {
    group,
    update(t, reduced) {
      if (drifting) drifting.visible = !reduced
      if (reduced) return
      for (const s of sways) {
        s.obj.rotation.z = Math.sin(t * 0.7 + s.phase) * s.amp
        s.obj.rotation.x = Math.cos(t * 0.55 + s.phase) * s.amp
      }
      bulbs.forEach((b, i) => {
        b.rotation.z = Math.sin(t * 1.1 + i * 0.6) * 0.06
      })
      placeLeaves(t)
    },
    dispose() {
      drifting?.dispose()
      disposeTree(group)
    },
  }
}
