import * as THREE from 'three'

const geoCache = new Map<string, THREE.BufferGeometry>()

let houseBodyGeo: THREE.BoxGeometry | null = null
let houseRoofGeo: THREE.ConeGeometry | null = null
let hotelBodyGeo: THREE.BoxGeometry | null = null
let hotelRoofGeo: THREE.ConeGeometry | null = null

function cached<T extends THREE.BufferGeometry>(key: string, make: () => T): T {
  const existing = geoCache.get(key)
  if (existing) return existing as T
  const created = make()
  geoCache.set(key, created)
  return created
}

function makeExtrude(
  key: string,
  shape: THREE.Shape,
  depth: number,
  bevelSize = 0.018,
  bevelThickness = 0.018,
): THREE.ExtrudeGeometry {
  return cached(key, () => {
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelSegments: 2,
      steps: 1,
      bevelSize,
      bevelThickness,
    })
    geo.translate(0, 0, -depth / 2)
    geo.computeVertexNormals()
    return geo
  })
}

function addPart(
  group: THREE.Group,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  castShadow = true,
  receiveShadow = true,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.set(x, y, z)
  if (rx !== 0 || ry !== 0 || rz !== 0) mesh.rotation.set(rx, ry, rz)
  mesh.castShadow = castShadow
  mesh.receiveShadow = receiveShadow
  group.add(mesh)
  return mesh
}

function createStarShape(): THREE.Shape {
  const shape = new THREE.Shape()
  const outer = 0.23
  const inner = 0.1
  for (let i = 0; i < 10; i += 1) {
    const angle = (i * Math.PI) / 5 + Math.PI / 2
    const r = i % 2 === 0 ? outer : inner
    const x = Math.cos(angle) * r
    const y = Math.sin(angle) * r
    if (i === 0) shape.moveTo(x, y)
    else shape.lineTo(x, y)
  }
  shape.closePath()
  return shape
}

function createShieldShape(): THREE.Shape {
  const shape = new THREE.Shape()
  shape.moveTo(0, 0.24)
  shape.lineTo(0.18, 0.17)
  shape.lineTo(0.16, -0.02)
  shape.quadraticCurveTo(0.12, -0.17, 0, -0.25)
  shape.quadraticCurveTo(-0.12, -0.17, -0.16, -0.02)
  shape.lineTo(-0.18, 0.17)
  shape.closePath()
  return shape
}

function createKnightShape(): THREE.Shape {
  const s = new THREE.Shape()
  s.moveTo(-0.13, 0)
  s.lineTo(0.14, 0)
  s.lineTo(0.12, 0.14)
  s.quadraticCurveTo(0.14, 0.32, 0.03, 0.44)
  // Snout & head facing +X
  s.lineTo(0.06, 0.5) // ear tip
  s.lineTo(-0.01, 0.46)
  s.quadraticCurveTo(0.14, 0.42, 0.2, 0.3)
  s.lineTo(0.16, 0.24)
  s.lineTo(0.04, 0.27)
  s.quadraticCurveTo(-0.02, 0.2, -0.06, 0.14)
  // Rear mane curve
  s.quadraticCurveTo(-0.16, 0.28, -0.11, 0.46)
  s.lineTo(-0.04, 0.51)
  s.lineTo(-0.13, 0.48)
  s.quadraticCurveTo(-0.21, 0.24, -0.13, 0)
  s.closePath()
  return s
}

function createSailShape(): THREE.Shape {
  const s = new THREE.Shape()
  s.moveTo(0, 0)
  s.lineTo(0.22, 0)
  s.quadraticCurveTo(0.08, 0.24, 0, 0.42)
  s.closePath()
  return s
}

function createHullShape(): THREE.Shape {
  const s = new THREE.Shape()
  s.moveTo(-0.2, 0.11)
  s.lineTo(0.23, 0.12)
  s.lineTo(0.14, 0)
  s.lineTo(-0.15, 0)
  s.closePath()
  return s
}

function createWingShape(): THREE.Shape {
  const s = new THREE.Shape()
  s.moveTo(-0.18, 0)
  s.quadraticCurveTo(-0.02, 0.04, 0.2, 0.38)
  s.quadraticCurveTo(0.04, 0.32, -0.14, 0.16)
  s.closePath()
  return s
}

function addBasePlinth(
  group: THREE.Group,
  inkMat: THREE.Material,
  brassMat: THREE.Material,
  radius = 0.185,
): number {
  const plinth = cached(
    `plinth:${radius}`,
    () => new THREE.CylinderGeometry(radius * 0.9, radius, 0.075, 20),
  )
  const ring = cached(`ring:${radius}`, () => new THREE.TorusGeometry(radius * 0.88, 0.022, 8, 22))
  addPart(group, plinth, inkMat, 0, 0.0375, 0)
  addPart(group, ring, brassMat, 0, 0.075, 0, Math.PI / 2)
  return 0.085
}

export function createPawnMesh(token: string, color: string): THREE.Group {
  const group = new THREE.Group()

  const bodyMat = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.28,
    metalness: 0.08,
  })
  const inkMat = new THREE.MeshStandardMaterial({
    color: '#1F2933',
    roughness: 0.58,
    metalness: 0.12,
  })
  const ivoryMat = new THREE.MeshStandardMaterial({
    color: '#F6EFE2',
    roughness: 0.36,
    metalness: 0.04,
  })
  const brassMat = new THREE.MeshStandardMaterial({
    color: '#F4C05A',
    roughness: 0.28,
    metalness: 0.52,
  })
  const gemMat = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.14,
    metalness: 0.22,
  })

  const mats: THREE.Material[] = [bodyMat, inkMat, ivoryMat, brassMat, gemMat]
  const y0 = addBasePlinth(group, inkMat, brassMat)

  switch (token) {
    case 'crown': {
      const band = cached('crown:band', () => new THREE.CylinderGeometry(0.18, 0.14, 0.13, 18))
      const dome = cached('crown:dome', () => new THREE.SphereGeometry(0.135, 16, 12))
      const spire = cached('crown:spire', () => new THREE.ConeGeometry(0.048, 0.18, 8))
      const tip = cached('crown:tip', () => new THREE.SphereGeometry(0.028, 10, 8))
      addPart(group, band, bodyMat, 0, y0 + 0.065, 0)
      addPart(group, dome, ivoryMat, 0, y0 + 0.12, 0)
      for (let i = 0; i < 5; i += 1) {
        const a = (i / 5) * Math.PI * 2
        const px = Math.cos(a) * 0.135
        const pz = Math.sin(a) * 0.135
        addPart(group, spire, bodyMat, px, y0 + 0.21, pz)
        addPart(group, tip, brassMat, px * 1.03, y0 + 0.305, pz * 1.03)
      }
      addPart(group, tip, brassMat, 0, y0 + 0.27, 0)
      break
    }

    case 'rocket': {
      const body = cached('rocket:body', () => new THREE.CylinderGeometry(0.095, 0.12, 0.34, 16))
      const nose = cached('rocket:nose', () => new THREE.ConeGeometry(0.095, 0.2, 16))
      const fin = cached('rocket:fin', () => new THREE.BoxGeometry(0.03, 0.16, 0.11))
      const port = cached('rocket:port', () => new THREE.CylinderGeometry(0.042, 0.042, 0.025, 12))
      addPart(group, body, bodyMat, 0, y0 + 0.2, 0)
      addPart(group, nose, ivoryMat, 0, y0 + 0.47, 0)
      addPart(group, port, brassMat, 0, y0 + 0.27, 0.1, Math.PI / 2)
      for (let i = 0; i < 3; i += 1) {
        const a = (i / 3) * Math.PI * 2 + Math.PI / 6
        addPart(
          group,
          fin,
          bodyMat,
          Math.cos(a) * 0.125,
          y0 + 0.09,
          Math.sin(a) * 0.125,
          0,
          -a + Math.PI / 2,
        )
      }
      break
    }

    case 'rook': {
      const shaft = cached('rook:shaft', () => new THREE.CylinderGeometry(0.125, 0.16, 0.32, 16))
      const collar = cached('rook:collar', () => new THREE.CylinderGeometry(0.175, 0.15, 0.09, 16))
      const merlon = cached('rook:merlon', () => new THREE.BoxGeometry(0.075, 0.1, 0.075))
      const door = cached('rook:door', () => new THREE.BoxGeometry(0.07, 0.13, 0.04))
      addPart(group, shaft, bodyMat, 0, y0 + 0.16, 0)
      addPart(group, collar, bodyMat, 0, y0 + 0.35, 0)
      addPart(group, door, inkMat, 0, y0 + 0.065, 0.145)
      for (let i = 0; i < 4; i += 1) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4
        addPart(group, merlon, ivoryMat, Math.cos(a) * 0.125, y0 + 0.44, Math.sin(a) * 0.125, 0, -a)
      }
      break
    }

    case 'gem': {
      const mount = cached('gem:mount', () => new THREE.CylinderGeometry(0.11, 0.15, 0.08, 8))
      const jewel = cached('gem:jewel', () => new THREE.OctahedronGeometry(0.19, 0))
      const crown = cached('gem:crown', () => new THREE.TorusGeometry(0.115, 0.02, 8, 8))
      const gemMesh = addPart(group, jewel, gemMat, 0, y0 + 0.33, 0, 0, Math.PI / 8)
      gemMesh.scale.set(0.95, 1.32, 0.95)
      addPart(group, mount, brassMat, 0, y0 + 0.04, 0)
      addPart(group, crown, brassMat, 0, y0 + 0.16, 0, Math.PI / 2)
      break
    }

    case 'ship': {
      const hull = makeExtrude('ship:hull', createHullShape(), 0.17, 0.015, 0.015)
      const mast = cached('ship:mast', () => new THREE.CylinderGeometry(0.018, 0.024, 0.48, 8))
      const sail = makeExtrude('ship:sail', createSailShape(), 0.025, 0.008, 0.008)
      const pennant = cached('ship:flag', () => new THREE.BoxGeometry(0.1, 0.045, 0.018))
      addPart(group, hull, bodyMat, 0, y0 + 0.01, 0)
      addPart(group, mast, inkMat, -0.02, y0 + 0.32, 0)
      addPart(group, sail, ivoryMat, -0.01, y0 + 0.15, 0, 0, 0.12)
      addPart(group, pennant, brassMat, 0.04, y0 + 0.56, 0)
      break
    }

    case 'lantern': {
      const globe = cached('lantern:globe', () => new THREE.SphereGeometry(0.155, 16, 12))
      const cap = cached('lantern:cap', () => new THREE.CylinderGeometry(0.095, 0.115, 0.055, 14))
      const rib = cached('lantern:rib', () => new THREE.TorusGeometry(0.166, 0.013, 6, 18))
      const bail = cached('lantern:bail', () => new THREE.TorusGeometry(0.052, 0.014, 8, 12))
      const gMesh = addPart(group, globe, bodyMat, 0, y0 + 0.24, 0)
      gMesh.scale.set(1.02, 1.06, 1.02)
      addPart(group, cap, inkMat, 0, y0 + 0.055, 0)
      addPart(group, cap, inkMat, 0, y0 + 0.425, 0)
      addPart(group, rib, brassMat, 0, y0 + 0.24, 0, Math.PI / 2)
      addPart(group, rib, brassMat, 0, y0 + 0.24, 0, 0, 0)
      addPart(group, rib, brassMat, 0, y0 + 0.24, 0, 0, Math.PI / 2)
      addPart(group, bail, brassMat, 0, y0 + 0.495, 0)
      break
    }

    case 'knight': {
      const neck = makeExtrude('knight:body', createKnightShape(), 0.11, 0.016, 0.016)
      const collar = cached('knight:collar', () => new THREE.CylinderGeometry(0.14, 0.16, 0.05, 14))
      const eye = cached('knight:eye', () => new THREE.SphereGeometry(0.02, 8, 8))
      addPart(group, collar, ivoryMat, 0, y0 + 0.025, 0)
      addPart(group, neck, bodyMat, 0, y0 + 0.04, 0)
      addPart(group, eye, ivoryMat, 0.09, y0 + 0.36, 0.068)
      addPart(group, eye, ivoryMat, 0.09, y0 + 0.36, -0.068)
      break
    }

    case 'tower': {
      const t1 = cached('tower:t1', () => new THREE.BoxGeometry(0.22, 0.16, 0.22))
      const r1 = cached('tower:r1', () => new THREE.ConeGeometry(0.22, 0.11, 4))
      const t2 = cached('tower:t2', () => new THREE.BoxGeometry(0.15, 0.13, 0.15))
      const r2 = cached('tower:r2', () => new THREE.ConeGeometry(0.16, 0.1, 4))
      const spire = cached('tower:spire', () => new THREE.ConeGeometry(0.032, 0.13, 8))
      addPart(group, t1, ivoryMat, 0, y0 + 0.08, 0)
      addPart(group, r1, bodyMat, 0, y0 + 0.21, 0, 0, Math.PI / 4)
      addPart(group, t2, ivoryMat, 0, y0 + 0.31, 0)
      addPart(group, r2, bodyMat, 0, y0 + 0.42, 0, 0, Math.PI / 4)
      addPart(group, spire, brassMat, 0, y0 + 0.52, 0)
      break
    }

    case 'star': {
      const stem = cached('star:stem', () => new THREE.CylinderGeometry(0.04, 0.06, 0.16, 10))
      const star = makeExtrude('star:head', createStarShape(), 0.08, 0.016, 0.016)
      addPart(group, stem, brassMat, 0, y0 + 0.08, 0)
      addPart(group, star, bodyMat, 0, y0 + 0.34, 0)
      break
    }

    case 'shield': {
      const stem = cached('shield:stem', () => new THREE.CylinderGeometry(0.045, 0.07, 0.1, 10))
      const shield = makeExtrude('shield:plate', createShieldShape(), 0.07, 0.016, 0.016)
      const boss = cached('shield:boss', () => new THREE.SphereGeometry(0.075, 12, 10))
      addPart(group, stem, inkMat, 0, y0 + 0.05, 0)
      addPart(group, shield, bodyMat, 0, y0 + 0.31, 0)
      addPart(group, boss, ivoryMat, 0, y0 + 0.33, 0.035)
      addPart(group, boss, brassMat, 0, y0 + 0.33, -0.035)
      break
    }

    case 'train': {
      const chassis = cached('train:chassis', () => new THREE.BoxGeometry(0.18, 0.06, 0.36))
      const boiler = cached('train:boiler', () => new THREE.CylinderGeometry(0.08, 0.08, 0.2, 14))
      const cab = cached('train:cab', () => new THREE.BoxGeometry(0.17, 0.18, 0.14))
      const roof = cached('train:roof', () => new THREE.BoxGeometry(0.19, 0.035, 0.17))
      const stack = cached('train:stack', () => new THREE.CylinderGeometry(0.036, 0.025, 0.12, 10))
      const wheel = cached('train:wheel', () => new THREE.CylinderGeometry(0.052, 0.052, 0.035, 12))
      addPart(group, chassis, inkMat, 0, y0 + 0.08, 0)
      addPart(group, boiler, bodyMat, 0, y0 + 0.18, 0.07, Math.PI / 2)
      addPart(group, cab, bodyMat, 0, y0 + 0.2, -0.1)
      addPart(group, roof, ivoryMat, 0, y0 + 0.305, -0.1)
      addPart(group, stack, brassMat, 0, y0 + 0.3, 0.12)
      for (const wz of [-0.1, 0.09]) {
        for (const wx of [-0.1, 0.1]) {
          addPart(group, wheel, brassMat, wx, y0 + 0.055, wz, 0, 0, Math.PI / 2)
        }
      }
      break
    }

    case 'pawn': {
      const waist = cached('pawn:waist', () => new THREE.CylinderGeometry(0.072, 0.15, 0.3, 18))
      const collar = cached('pawn:collar', () => new THREE.TorusGeometry(0.092, 0.022, 8, 18))
      const head = cached('pawn:head', () => new THREE.SphereGeometry(0.125, 18, 14))
      const finial = cached('pawn:finial', () => new THREE.SphereGeometry(0.036, 10, 8))
      addPart(group, waist, bodyMat, 0, y0 + 0.15, 0)
      addPart(group, collar, brassMat, 0, y0 + 0.3, 0, Math.PI / 2)
      addPart(group, head, bodyMat, 0, y0 + 0.42, 0)
      addPart(group, finial, ivoryMat, 0, y0 + 0.555, 0)
      break
    }

    case 'hex':
    case 'prism': {
      const sides = token === 'hex' ? 6 : 3
      const obelisk = cached(
        `geo:obelisk:${sides}`,
        () => new THREE.CylinderGeometry(0.06, 0.16, 0.42, sides),
      )
      const cap = cached(`geo:cap:${sides}`, () => new THREE.ConeGeometry(0.07, 0.12, sides))
      addPart(group, obelisk, bodyMat, 0, y0 + 0.21, 0)
      addPart(group, cap, brassMat, 0, y0 + 0.48, 0)
      break
    }

    case 'dice': {
      const cube = cached('dice:cube', () => new THREE.BoxGeometry(0.24, 0.24, 0.24))
      const pip = cached('dice:pip', () => new THREE.SphereGeometry(0.024, 8, 8))
      addPart(group, cube, ivoryMat, 0, y0 + 0.24, 0, 0.42, 0.65, 0.32)
      addPart(group, pip, bodyMat, 0, y0 + 0.38, 0)
      break
    }

    case 'coin':
    case 'wheel': {
      const disc = cached('coin:disc', () => new THREE.CylinderGeometry(0.18, 0.18, 0.06, 20))
      const rim = cached('coin:rim', () => new THREE.TorusGeometry(0.18, 0.024, 8, 20))
      addPart(group, disc, token === 'coin' ? brassMat : bodyMat, 0, y0 + 0.24, 0, Math.PI / 2)
      addPart(group, rim, token === 'coin' ? bodyMat : ivoryMat, 0, y0 + 0.24, 0)
      break
    }

    case 'bell': {
      const cone = cached('bell:cone', () => new THREE.CylinderGeometry(0.07, 0.17, 0.32, 16))
      const knob = cached('bell:knob', () => new THREE.SphereGeometry(0.045, 10, 8))
      addPart(group, cone, brassMat, 0, y0 + 0.18, 0)
      addPart(group, knob, bodyMat, 0, y0 + 0.38, 0)
      break
    }

    case 'wing': {
      const wing = makeExtrude('wing:blade', createWingShape(), 0.045, 0.012, 0.012)
      const pillar = cached('wing:pillar', () => new THREE.CylinderGeometry(0.035, 0.055, 0.2, 8))
      addPart(group, pillar, brassMat, -0.04, y0 + 0.1, 0)
      addPart(group, wing, bodyMat, -0.02, y0 + 0.08, 0)
      break
    }

    default: {
      // Remaining legacy tokens get a clean faceted bishop-style pillar + accent orb.
      const pillar = cached(
        'legacy:pillar',
        () => new THREE.CylinderGeometry(0.08, 0.145, 0.32, 10),
      )
      const collar = cached('legacy:collar', () => new THREE.TorusGeometry(0.1, 0.02, 8, 12))
      const orb = cached('legacy:orb', () => new THREE.OctahedronGeometry(0.11, 0))
      addPart(group, pillar, bodyMat, 0, y0 + 0.16, 0)
      addPart(group, collar, brassMat, 0, y0 + 0.33, 0, Math.PI / 2)
      addPart(group, orb, ivoryMat, 0, y0 + 0.44, 0)
      break
    }
  }

  group.userData.signature = `${token}|${color}`
  group.userData.materials = mats
  return group
}

export function createHouseMesh(): THREE.Group {
  if (!houseBodyGeo) houseBodyGeo = new THREE.BoxGeometry(0.18, 0.14, 0.18)
  if (!houseRoofGeo) houseRoofGeo = new THREE.ConeGeometry(0.16, 0.12, 4)

  const group = new THREE.Group()
  const body = new THREE.Mesh(
    houseBodyGeo,
    new THREE.MeshStandardMaterial({ color: '#1A8A45', roughness: 0.48 }),
  )
  body.position.y = 0.07
  body.castShadow = true
  body.receiveShadow = true
  group.add(body)

  const roof = new THREE.Mesh(
    houseRoofGeo,
    new THREE.MeshStandardMaterial({ color: '#14532D', roughness: 0.55 }),
  )
  roof.position.y = 0.19
  roof.rotation.y = Math.PI / 4
  roof.castShadow = true
  group.add(roof)

  return group
}

export function createHotelMesh(): THREE.Group {
  if (!hotelBodyGeo) hotelBodyGeo = new THREE.BoxGeometry(0.32, 0.28, 0.22)
  if (!hotelRoofGeo) hotelRoofGeo = new THREE.ConeGeometry(0.24, 0.16, 4)

  const group = new THREE.Group()
  const body = new THREE.Mesh(
    hotelBodyGeo,
    new THREE.MeshStandardMaterial({ color: '#C22F2F', roughness: 0.42 }),
  )
  body.position.y = 0.14
  body.castShadow = true
  body.receiveShadow = true
  group.add(body)

  const roof = new THREE.Mesh(
    hotelRoofGeo,
    new THREE.MeshStandardMaterial({ color: '#8F1D1D', roughness: 0.5 }),
  )
  roof.position.y = 0.35
  roof.rotation.y = Math.PI / 4
  roof.scale.set(1.15, 1, 0.85)
  roof.castShadow = true
  group.add(roof)

  return group
}
