import * as THREE from 'three'
import type { CenterZones } from './boardLayout'
import {
  disposeTree,
  PaintBatch,
  seeded,
  UNIT_BLOB,
  UNIT_CYL,
  UNIT_GABLE,
  UNIT_HIP,
} from './meshKit'

export interface CityHandle {
  group: THREE.Group
  update: (elapsedSec: number, reducedMotion: boolean) => void
  /** 0 = daylight, 1 = every window lit. */
  setNight: (amount: number) => void
  dispose: () => void
}

const WALLS = [
  '#F2C14E',
  '#F4E3B5',
  '#E9A23B',
  '#B9D3B0',
  '#F7F0DD',
  '#9CC4C9',
  '#E8B7A0',
  '#D98E5F',
]
const ROOF = '#B5452C'
const LEAF = ['#3F8F4F', '#57A55A', '#2F7A48']

interface Ellipse {
  x: number
  z: number
  rx: number
  rz: number
}

interface Box {
  x: number
  z: number
  hw: number
  hd: number
}

/**
 * A toy city in the middle of the board. Heights follow the camera: nothing may hide the
 * far row of tiles, so buildings are only as tall as their distance from it allows.
 */
export function buildCityMiniature(boardId: string, zones: CenterZones): CityHandle {
  const group = new THREE.Group()
  const rand = seeded(boardId === 'saigon' ? 811 : boardId === 'mini-24' ? 240 : 1010)
  const { minX, maxX, minZ } = zones.city
  const maxZ = zones.city.maxZ - 0.62 // street sign strip
  const w = maxX - minX
  const d = maxZ - minZ
  const small = w < 6
  const paint = new PaintBatch()
  const windows = new PaintBatch()
  const maxHeight = (z: number) => Math.max(0.16, (z - minZ + 0.12) * 0.92)

  const waters: Ellipse[] = []
  const keepOut: Box[] = []
  const waterMat = new THREE.MeshStandardMaterial({
    color: '#2F9FA6',
    roughness: 0.12,
    metalness: 0.1,
  })
  const addWater = (e: Ellipse) => {
    waters.push(e)
    const m = new THREE.Mesh(new THREE.CircleGeometry(1, 56), waterMat)
    m.rotation.x = -Math.PI / 2
    m.scale.set(e.rx, e.rz, 1)
    m.position.set(e.x, 0.062, e.z)
    m.receiveShadow = true
    group.add(m)
    paint.add(UNIT_CYL, '#D9CDB0', [e.x, 0.045, e.z], [0, 0, 0], [e.rx * 2.12, 0.03, e.rz * 2.16])
  }
  const tree = (x: number, z: number, s: number) => {
    const h = Math.min(s, maxHeight(z))
    paint.add(UNIT_CYL, '#6B4A32', [x, 0.05 + h * 0.2, z], [0, 0, 0], [h * 0.14, h * 0.4, h * 0.14])
    const leaf = LEAF[Math.floor(rand() * LEAF.length)] ?? '#3F8F4F'
    paint.add(
      UNIT_BLOB,
      leaf,
      [x, 0.05 + h * 0.66, z],
      [0, rand() * 6, 0],
      [h * 0.8, h * 0.7, h * 0.8],
    )
    paint.add(
      UNIT_BLOB,
      '#6DB766',
      [x + h * 0.12, 0.05 + h * 0.86, z + h * 0.1],
      [0, rand() * 6, 0],
      [h * 0.45, h * 0.4, h * 0.45],
    )
  }

  // Lacquered ground plate with pale pavement.
  paint.box(
    '#CFC6B2',
    w,
    0.05,
    zones.city.maxZ - minZ,
    (minX + maxX) / 2,
    0,
    (minZ + zones.city.maxZ) / 2,
  )

  let boat: THREE.Mesh | null = null
  let boatPath: Ellipse | null = null

  if (boardId === 'saigon') {
    // The river bends down the right side.
    const rx = maxX - w * 0.13
    for (let i = 0; i <= 6; i += 1) {
      const z = minZ + 0.35 + ((d - 0.7) * i) / 6
      waters.push({ x: rx + Math.sin(i * 0.9) * 0.3, z, rx: 0.75, rz: 0.7 })
    }
    const shape = new THREE.Shape()
    const pts = Array.from({ length: 25 }, (_, i) => {
      const z = minZ + (d * i) / 24
      return { z, x: rx + Math.sin((i / 24) * 5.4) * 0.3 }
    })
    pts.forEach((p, i) => {
      if (i === 0) shape.moveTo(p.x - 0.62, -p.z)
      else shape.lineTo(p.x - 0.62, -p.z)
    })
    for (const p of [...pts].reverse()) shape.lineTo(Math.min(maxX, p.x + 0.62), -p.z)
    const river = new THREE.Mesh(new THREE.ShapeGeometry(shape), waterMat)
    river.rotation.x = -Math.PI / 2
    river.position.y = 0.058
    river.receiveShadow = true
    group.add(river)
    boatPath = { x: rx, z: (minZ + maxZ) / 2, rx: 0.12, rz: d * 0.34 }

    // Bến Thành market: long hall, hipped roof, clock tower facing the viewer.
    const mx = minX + w * 0.3
    const mz = maxZ - 0.75
    keepOut.push({ x: mx, z: mz, hw: 1.35, hd: 0.85 })
    paint.box('#F1DFA9', 2.2, 0.36, 1.05, mx, 0.05, mz)
    paint.add(UNIT_GABLE, ROOF, [mx, 0.41, mz], [0, 0, 0], [2.3, 0.3, 1.15])
    paint.box('#F7EBC4', 0.52, 0.92, 0.42, mx, 0.05, mz + 0.5)
    paint.add(UNIT_HIP, ROOF, [mx, 0.97, mz + 0.5], [0, 0, 0], [0.64, 0.26, 0.54])
    paint.add(UNIT_CYL, '#FFFFFF', [mx, 0.78, mz + 0.72], [Math.PI / 2, 0, 0], [0.26, 0.02, 0.26])
    paint.box('#0E1B33', 0.02, 0.1, 0.02, mx, 0.78, mz + 0.735)
    paint.box('#0E1B33', 0.08, 0.02, 0.02, mx + 0.03, 0.77, mz + 0.735)
    for (let i = 0; i < 7; i += 1) {
      if (i === 3) continue
      windows.box('#FFD88A', 0.17, 0.18, 0.02, mx - 0.93 + i * 0.31, 0.1, mz + 0.53)
    }

    // Bitexco-like lotus tower with helipad, and a stepped riverside giant.
    const bx = minX + w * 0.58
    const bz = maxZ - 1.5
    keepOut.push({ x: bx, z: bz, hw: 0.5, hd: 0.5 })
    const lotus = new THREE.CylinderGeometry(0.16, 0.36, 2.5, 22)
    paint.add(lotus, '#5D93B8', [bx, 1.3, bz], [0, 0, 0], [1, 1, 0.72])
    paint.add(UNIT_CYL, '#DDE7EE', [bx + 0.3, 1.78, bz], [0, 0, 0], [0.5, 0.05, 0.42])
    const gx = minX + w * 0.72
    const gz = maxZ - 0.55
    keepOut.push({ x: gx, z: gz, hw: 0.45, hd: 0.42 })
    ;[0.62, 0.5, 0.38, 0.24].forEach((s, i) => {
      const hh = 1.2 + i * 0.55
      paint.box(i % 2 ? '#7FB2CC' : '#9CC7DA', s, hh, s * 0.8, gx, 0.05, gz)
    })
    paint.box('#E6EEF2', 0.04, 3.3, 0.04, gx, 0.05, gz)
    for (let i = 0; i < 16; i += 1) {
      const y = 0.3 + i * 0.14
      windows.box('#FFE2A0', 0.44 - i * 0.012, 0.03, 0.02, bx, y, bz + 0.255 - i * 0.0075)
    }
    for (let i = 0; i < 9; i += 1)
      windows.box('#FFE2A0', 0.5, 0.035, 0.02, gx, 0.2 + i * 0.11, gz + 0.25)
  } else if (boardId === 'mini-24') {
    // Ô Quan Chưởng, the last old city gate.
    const gx = (minX + maxX) / 2
    const gz = maxZ - 0.35
    keepOut.push({ x: gx, z: gz, hw: 0.62, hd: 0.42 })
    for (const s of [-1, 1]) paint.box('#B9794F', 0.3, 0.42, 0.42, gx + s * 0.32, 0.05, gz)
    paint.box('#A96C45', 0.94, 0.16, 0.42, gx, 0.42, gz)
    paint.box('#F0DEB0', 0.48, 0.22, 0.28, gx, 0.58, gz)
    paint.add(UNIT_HIP, ROOF, [gx, 0.8, gz], [0, 0, 0], [0.72, 0.22, 0.5])
    windows.box('#FFD88A', 0.1, 0.12, 0.02, gx - 0.11, 0.62, gz + 0.145)
    windows.box('#FFD88A', 0.1, 0.12, 0.02, gx + 0.11, 0.62, gz + 0.145)
  } else {
    // Hoàn Kiếm lake, Turtle Tower, and the red Thê Húc bridge to Ngọc Sơn.
    const lake = { x: (minX + maxX) / 2 - 0.3, z: maxZ - d * 0.36, rx: w * 0.27, rz: d * 0.25 }
    addWater(lake)
    const tx = lake.x - lake.rx * 0.28
    const tz = lake.z + 0.1
    paint.add(UNIT_CYL, '#6FAE5E', [tx, 0.08, tz], [0, 0, 0], [0.95, 0.06, 0.7])
    paint.box('#E6DCC2', 0.56, 0.34, 0.38, tx, 0.1, tz)
    paint.box('#DCCFB0', 0.44, 0.26, 0.3, tx, 0.44, tz)
    paint.box('#E6DCC2', 0.28, 0.2, 0.2, tx, 0.7, tz)
    paint.add(UNIT_HIP, '#8C6B4F', [tx, 0.9, tz], [0, 0, 0], [0.4, 0.16, 0.3])
    for (const ox of [-0.17, 0, 0.17])
      windows.box('#FFD88A', 0.09, 0.18, 0.02, tx + ox, 0.14, tz + 0.195)
    for (const ox of [-0.1, 0.1])
      windows.box('#FFD88A', 0.08, 0.14, 0.02, tx + ox, 0.48, tz + 0.155)
    const ix = lake.x + lake.rx * 0.45
    const iz = lake.z - lake.rz * 0.3
    paint.add(UNIT_CYL, '#6FAE5E', [ix, 0.08, iz], [0, 0, 0], [1.05, 0.06, 0.75])
    paint.box('#EFD9A0', 0.5, 0.22, 0.32, ix, 0.1, iz)
    paint.add(UNIT_HIP, ROOF, [ix, 0.32, iz], [0, 0, 0], [0.7, 0.22, 0.5])
    tree(ix - 0.38, iz + 0.12, 0.42)
    tree(ix + 0.36, iz + 0.14, 0.46)
    const shoreX = lake.x + lake.rx * 1.02
    const spans = 10
    for (let i = 0; i < spans; i += 1) {
      const u = (i + 0.5) / spans
      const x = ix + 0.5 + (shoreX - ix - 0.5) * u
      const y = 0.1 + Math.sin(u * Math.PI) * 0.2
      const len = ((shoreX - ix - 0.5) / spans) * 1.15
      const tilt = Math.cos(u * Math.PI) * 0.5
      paint.add(new THREE.BoxGeometry(len, 0.04, 0.16), '#D7261E', [x, y, iz], [0, 0, tilt])
      for (const s of [-1, 1]) {
        paint.add(
          new THREE.BoxGeometry(len, 0.02, 0.02),
          '#F04A3C',
          [x, y + 0.1, iz + s * 0.08],
          [0, 0, tilt],
        )
        paint.box('#D7261E', 0.02, 0.1, 0.02, x, y, iz + s * 0.08)
      }
    }
    boatPath = { x: lake.x, z: lake.z + 0.05, rx: lake.rx * 0.78, rz: lake.rz * 0.72 }
    for (let i = 0; i < 26; i += 1) {
      const a = (i / 26) * Math.PI * 2
      tree(
        lake.x + Math.cos(a) * lake.rx * 1.14,
        lake.z + Math.sin(a) * lake.rz * 1.2,
        0.3 + rand() * 0.16,
      )
    }
  }

  const blocked = (x: number, z: number, pad: number) =>
    waters.some(
      (e) => ((x - e.x) / (e.rx * 1.12 + pad)) ** 2 + ((z - e.z) / (e.rz * 1.16 + pad)) ** 2 < 1,
    ) || keepOut.some((b) => Math.abs(x - b.x) < b.hw + pad && Math.abs(z - b.z) < b.hd + pad)

  // Tube-house blocks: two terraces back to back, a street between blocks.
  const houseD = small ? 0.34 : 0.44
  const street = small ? 0.2 : 0.32
  const pitch = houseD * 2 + street
  const streets: number[] = []
  const avenue = small ? Number.POSITIVE_INFINITY : 2.5
  for (let rowTop = minZ + 0.06; rowTop + houseD * 2 <= maxZ + 0.12; rowTop += pitch) {
    streets.push(rowTop + houseD * 2 + street / 2)
    for (const terrace of [0, 1]) {
      const z = rowTop + houseD * (terrace + 0.5)
      let x = minX + 0.08
      while (x < maxX - 0.2) {
        const hw = (small ? 0.19 : 0.23) + rand() * 0.14
        const cx = x + hw / 2
        x += hw + 0.012
        if (Math.abs(((cx - minX) % avenue) - avenue) < 0.14) continue
        if (blocked(cx, z, houseD / 2) || cx + hw / 2 > maxX - 0.04) continue
        const limit = maxHeight(z)
        const roll = rand()
        if (roll > 0.94 && limit > 0.3) {
          tree(cx, z, 0.36)
          continue
        }
        const tall = boardId === 'saigon' ? 1.25 : 0.9
        const h = Math.min(limit * 0.82, 0.24 + rand() * rand() * tall)
        const wall = WALLS[Math.floor(rand() * WALLS.length)] ?? '#F2C14E'
        paint.box(wall, hw, h, houseD * 0.94, cx, 0.05, z)
        const top = 0.05 + h
        if (rand() < 0.55) {
          paint.add(
            UNIT_GABLE,
            rand() < 0.75 ? ROOF : '#8F3B28',
            [cx, top, z],
            [0, 0, 0],
            [hw, 0.09, houseD],
          )
        } else {
          const detail = rand()
          paint.box('#E9E4D6', hw, 0.03, houseD * 0.96, cx, top, z)
          if (detail < 0.5)
            paint.add(
              UNIT_CYL,
              '#C9D3DA',
              [cx, top + 0.08, z - 0.06],
              [0, 0, Math.PI / 2],
              [0.07, 0.13, 0.07],
            )
          else if (detail < 0.75)
            paint.add(
              UNIT_BLOB,
              '#57A55A',
              [cx, top + 0.05, z + 0.05],
              [0, 0, 0],
              [0.12, 0.09, 0.12],
            )
        }
        // Front terrace faces the viewer: shutters, balconies and lit windows.
        if (terrace === 1) {
          const floors = Math.max(1, Math.floor(h / 0.17))
          for (let f = 0; f < floors; f += 1) {
            const y = 0.09 + f * (h / floors)
            windows.box(
              '#FFD27A',
              hw * 0.52,
              Math.min(0.09, (h / floors) * 0.6),
              0.012,
              cx,
              y,
              z + houseD * 0.475,
            )
            if (f > 0)
              paint.box('#FFFFFF', hw * 0.86, 0.016, 0.06, cx, y - 0.016, z + houseD * 0.49)
          }
          if (rand() < 0.5) {
            const awn =
              ['#D7261E', '#123C8C', '#1F7A4D', '#FFC21A'][Math.floor(rand() * 4)] ?? '#D7261E'
            paint.add(
              new THREE.BoxGeometry(hw * 0.94, 0.014, 0.11),
              awn,
              [cx, 0.2, z + houseD * 0.52],
              [0.45, 0, 0],
            )
          }
        }
      }
    }
  }

  const cityMesh = paint.build(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.02 }),
  )
  group.add(cityMesh)
  const windowMat = new THREE.MeshStandardMaterial({
    color: '#39465E',
    emissive: '#FFC766',
    emissiveIntensity: 0,
    roughness: 0.25,
  })
  const windowMesh = windows.build(windowMat)
  windowMesh.castShadow = false
  group.add(windowMesh)

  // Scooters run along the streets.
  const lanes = streets.filter((z) => z < maxZ + 0.05)
  const count = lanes.length === 0 ? 0 : small ? 8 : 26
  const scooterGeo = new THREE.BoxGeometry(0.11, 0.075, 0.04)
  const scooters = new THREE.InstancedMesh(
    scooterGeo,
    new THREE.MeshStandardMaterial({ roughness: 0.4 }),
    Math.max(1, count),
  )
  scooters.count = count
  scooters.castShadow = true
  const riders = Array.from({ length: count }, (_, i) => ({
    lane: lanes[i % Math.max(1, lanes.length)] ?? 0,
    dir: i % 2 === 0 ? 1 : -1,
    phase: rand() * w,
    speed: 0.35 + rand() * 0.4,
  }))
  const paints = ['#D7261E', '#FFC21A', '#F7F8F4', '#123C8C', '#1F7A4D']
  riders.forEach((_, i) => {
    scooters.setColorAt(i, new THREE.Color(paints[i % paints.length]))
  })
  group.add(scooters)
  const dummy = new THREE.Object3D()
  const placeScooters = (t: number) => {
    riders.forEach((r, i) => {
      const travelled = (r.phase + t * r.speed) % (w - 0.3)
      const x = r.dir > 0 ? minX + 0.15 + travelled : maxX - 0.15 - travelled
      const z = r.lane + r.dir * 0.055
      const hidden = blocked(x, z, 0.03)
      dummy.position.set(x, 0.09, z)
      dummy.scale.setScalar(hidden ? 0.0001 : 1)
      dummy.updateMatrix()
      scooters.setMatrixAt(i, dummy.matrix)
    })
    scooters.instanceMatrix.needsUpdate = true
  }

  if (boatPath) {
    const hull = new PaintBatch()
    hull.box('#FFFFFF', 0.24, 0.05, 0.1, 0, 0, 0)
    hull.box('#D7261E', 0.13, 0.05, 0.08, -0.02, 0.05, 0)
    boat = hull.build(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }))
    group.add(boat)
  }
  const placeBoat = (t: number) => {
    if (!boat || !boatPath) return
    const a = t * 0.14
    boat.position.set(
      boatPath.x + Math.cos(a) * boatPath.rx,
      0.07 + Math.sin(t * 1.7) * 0.006,
      boatPath.z + Math.sin(a) * boatPath.rz,
    )
    boat.rotation.y = Math.atan2(-Math.cos(a) * boatPath.rz, -Math.sin(a) * boatPath.rx)
  }
  placeScooters(0)
  placeBoat(0)

  return {
    group,
    update(t, reduced) {
      if (reduced) return
      placeScooters(t)
      placeBoat(t)
    },
    setNight(amount) {
      windowMat.emissiveIntensity = amount * 1.5
      windowMat.color.set(amount > 0.4 ? '#FFD890' : '#39465E')
      waterMat.color.set(amount > 0.6 ? '#1B5B70' : '#2F9FA6')
    },
    dispose() {
      scooters.dispose()
      disposeTree(group)
    },
  }
}
