import * as THREE from 'three'
import { createPawnCapTexture } from './tileTextures'

let baseGeo: THREE.CylinderGeometry | null = null
let neckGeo: THREE.CylinderGeometry | null = null
let headGeo: THREE.SphereGeometry | null = null
let capGeo: THREE.CylinderGeometry | null = null
let ringGeo: THREE.TorusGeometry | null = null

let houseBodyGeo: THREE.BoxGeometry | null = null
let houseRoofGeo: THREE.ConeGeometry | null = null
let hotelBodyGeo: THREE.BoxGeometry | null = null
let hotelRoofGeo: THREE.ConeGeometry | null = null

function ensurePawnGeometries() {
  if (!baseGeo) baseGeo = new THREE.CylinderGeometry(0.16, 0.24, 0.14, 18)
  if (!neckGeo) neckGeo = new THREE.CylinderGeometry(0.09, 0.15, 0.34, 16)
  if (!headGeo) headGeo = new THREE.SphereGeometry(0.16, 18, 14)
  if (!capGeo) capGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.03, 18)
  if (!ringGeo) ringGeo = new THREE.TorusGeometry(0.22, 0.028, 10, 20)
  return { baseGeo, neckGeo, headGeo, capGeo, ringGeo }
}

export function createPawnMesh(token: string, color: string): THREE.Group {
  const geo = ensurePawnGeometries()
  const group = new THREE.Group()

  const bodyMat = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.32,
    metalness: 0.08,
  })
  const trimMat = new THREE.MeshStandardMaterial({
    color: '#1F2933',
    roughness: 0.55,
    metalness: 0.12,
  })
  const capTex = createPawnCapTexture(token, color)
  const capMat = new THREE.MeshStandardMaterial({
    map: capTex,
    roughness: 0.35,
    metalness: 0.05,
  })

  const base = new THREE.Mesh(geo.baseGeo, bodyMat)
  base.position.y = 0.07
  base.castShadow = true
  base.receiveShadow = true
  group.add(base)

  const ring = new THREE.Mesh(geo.ringGeo, trimMat)
  ring.rotation.x = Math.PI / 2
  ring.position.y = 0.03
  group.add(ring)

  const neck = new THREE.Mesh(geo.neckGeo, bodyMat)
  neck.position.y = 0.28
  neck.castShadow = true
  group.add(neck)

  const head = new THREE.Mesh(geo.headGeo, bodyMat)
  head.position.y = 0.5
  head.castShadow = true
  group.add(head)

  const cap = new THREE.Mesh(geo.capGeo, capMat)
  cap.position.y = 0.65
  group.add(cap)

  group.userData.capTexture = capTex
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
