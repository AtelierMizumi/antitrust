import { Body, Box, ContactMaterial, Material, Plane, Vec3, World } from 'cannon-es'
import * as THREE from 'three'
import { throwDurationSec } from '../game/diceTiming'

export const DIE_SIZE = 0.72

/** Local outward normal of each printed face; opposite faces sum to 7. */
export const FACE_NORMALS: Record<number, [number, number, number]> = {
  3: [1, 0, 0],
  4: [-1, 0, 0],
  1: [0, 1, 0],
  6: [0, -1, 0],
  2: [0, 0, 1],
  5: [0, 0, -1],
}

export interface ThrowInput {
  values: [number, number]
  power: number
  seed: number
  halfW: number
  halfD: number
  /** Where the dice leave the hand, tray-local. Defaults to above the front edge. */
  from?: [{ x: number; y: number; z: number }, { x: number; y: number; z: number }]
  /** Flick direction on the tray plane. Defaults to away from the viewer. */
  direction?: { x: number; z: number }
}

export interface DiePose {
  position: THREE.Vector3
  quaternion: THREE.Quaternion
}

export interface ThrowSim {
  /** Playback seconds until both dice rest. */
  duration: number
  impacts: Array<{ time: number; strength: number }>
  frames: [DiePose[], DiePose[]]
}

const STEP = 1 / 120
const MAX_STEPS = 360
const MAX_ATTEMPTS = 14

function rng(seed: number): () => number {
  let s = seed >>> 0 || 0x9e3779b9
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface Attempt {
  frames: [DiePose[], DiePose[]]
  impacts: Array<{ time: number; strength: number }>
  steps: number
  flat: boolean
}

function upLocal(q: THREE.Quaternion): { axis: THREE.Vector3; alignment: number } {
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q.clone().invert())
  const abs = [Math.abs(up.x), Math.abs(up.y), Math.abs(up.z)]
  const i = abs.indexOf(Math.max(...abs))
  const axis = new THREE.Vector3()
  axis.setComponent(i, Math.sign(up.getComponent(i)))
  return { axis, alignment: abs[i] ?? 0 }
}

function attemptThrow(input: ThrowInput, rand: () => number): Attempt {
  const { halfW, halfD } = input
  const power = Math.max(0.15, Math.min(1, input.power))
  const world = new World({ gravity: new Vec3(0, -34, 0), allowSleep: true })
  const dieMat = new Material('die')
  const trayMat = new Material('tray')
  world.addContactMaterial(
    new ContactMaterial(dieMat, trayMat, { friction: 0.32, restitution: 0.42 }),
  )
  world.addContactMaterial(
    new ContactMaterial(dieMat, dieMat, { friction: 0.12, restitution: 0.5 }),
  )

  const addPlane = (pos: Vec3, axis: Vec3, angle: number) => {
    const body = new Body({ mass: 0, material: trayMat, shape: new Plane(), position: pos })
    body.quaternion.setFromAxisAngle(axis, angle)
    world.addBody(body)
  }
  addPlane(new Vec3(0, 0, 0), new Vec3(1, 0, 0), -Math.PI / 2)
  addPlane(new Vec3(-halfW, 0, 0), new Vec3(0, 1, 0), Math.PI / 2)
  addPlane(new Vec3(halfW, 0, 0), new Vec3(0, 1, 0), -Math.PI / 2)
  addPlane(new Vec3(0, 0, -halfD), new Vec3(0, 1, 0), 0)
  addPlane(new Vec3(0, 0, halfD), new Vec3(0, 1, 0), Math.PI)

  const dir = input.direction ?? { x: 0, z: -1 }
  const len = Math.hypot(dir.x, dir.z) || 1
  const speed = 4 + power * 7
  const limX = halfW - DIE_SIZE * 0.9
  const limZ = halfD - DIE_SIZE * 0.9

  const bodies = [0, 1].map((i) => {
    const side = i === 0 ? -1 : 1
    const origin = input.from?.[i as 0 | 1] ?? { x: side * 0.62, y: 1.5, z: limZ * 0.8 }
    const body = new Body({
      mass: 1,
      material: dieMat,
      shape: new Box(new Vec3(DIE_SIZE / 2, DIE_SIZE / 2, DIE_SIZE / 2)),
      position: new Vec3(
        Math.max(-limX, Math.min(limX, origin.x)),
        Math.max(0.9, origin.y),
        Math.max(-limZ, Math.min(limZ, origin.z)),
      ),
      linearDamping: 0.12,
      angularDamping: 0.16,
      allowSleep: true,
      sleepSpeedLimit: 0.25,
      sleepTimeLimit: 0.08,
    })
    body.velocity.set(
      (dir.x / len) * speed + (rand() - 0.5) * 3.2,
      1.5 + power * 3.5 + rand(),
      (dir.z / len) * speed + (rand() - 0.5) * 2.4,
    )
    const spin = 10 + power * 14
    body.angularVelocity.set((rand() - 0.5) * 2 * spin, (rand() - 0.5) * spin, side * spin * rand())
    body.quaternion.setFromEuler(rand() * 6.28, rand() * 6.28, rand() * 6.28)
    world.addBody(body)
    return body
  }) as [Body, Body]

  const impacts: Attempt['impacts'] = []
  let time = 0
  for (const body of bodies) {
    body.addEventListener(
      'collide',
      (e: { contact: { getImpactVelocityAlongNormal(): number } }) => {
        const v = Math.abs(e.contact.getImpactVelocityAlongNormal())
        const last = impacts[impacts.length - 1]
        if (v > 1.1 && (!last || time - last.time > 0.035)) {
          impacts.push({ time, strength: Math.min(1, v / 13) })
        }
      },
    )
  }

  const frames: [DiePose[], DiePose[]] = [[], []]
  let steps = 0
  for (; steps < MAX_STEPS; steps += 1) {
    bodies.forEach((b, i) => {
      frames[i as 0 | 1].push({
        position: new THREE.Vector3(b.position.x, b.position.y, b.position.z),
        quaternion: new THREE.Quaternion(
          b.quaternion.x,
          b.quaternion.y,
          b.quaternion.z,
          b.quaternion.w,
        ),
      })
    })
    if (bodies.every((b) => b.sleepState === Body.SLEEPING)) break
    world.step(STEP)
    time += STEP
  }

  const flat = bodies.every((b, i) => {
    const last = frames[i as 0 | 1].at(-1)
    return (
      last !== undefined &&
      upLocal(last.quaternion).alignment > 0.9995 &&
      Math.abs(b.position.y - DIE_SIZE / 2) < 0.03
    )
  })
  return { frames, impacts, steps, flat }
}

/**
 * Real rigid-body throw, recorded up front. The engine RNG stays authoritative:
 * physics decides the path, then each die is re-labelled so the face that
 * physically ends on top is the one the engine rolled.
 */
export function simulateThrow(input: ThrowInput): ThrowSim {
  const rand = rng(input.seed)
  const target = throwDurationSec(input.power)
  let best: Attempt | null = null
  let bestScore = Number.POSITIVE_INFINITY
  for (let i = 0; i < MAX_ATTEMPTS; i += 1) {
    const attempt = attemptThrow(input, rand)
    const score =
      Math.abs(attempt.steps * STEP - target) +
      (attempt.flat ? 0 : 50) +
      (attempt.steps >= MAX_STEPS ? 20 : 0)
    if (score < bestScore) {
      best = attempt
      bestScore = score
    }
    if (attempt.flat && score < 0.2) break
  }
  const chosen = best as Attempt

  chosen.frames.forEach((frames, i) => {
    const last = frames.at(-1)
    if (!last) return
    const { axis } = upLocal(last.quaternion)
    const normal = FACE_NORMALS[input.values[i as 0 | 1]] ?? [0, 1, 0]
    const relabel = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(...normal), axis)
    // Remove the last fraction of a degree of tilt so the die sits truly flat.
    const worldUp = axis.clone().applyQuaternion(last.quaternion)
    const level = new THREE.Quaternion().setFromUnitVectors(worldUp, new THREE.Vector3(0, 1, 0))
    const identity = new THREE.Quaternion()
    const blend = Math.min(18, frames.length)
    frames.forEach((f, idx) => {
      const k = Math.max(0, (idx - (frames.length - blend)) / Math.max(1, blend - 1))
      f.quaternion.premultiply(identity.clone().slerp(level, k)).multiply(relabel)
      f.position.y += (DIE_SIZE / 2 - last.position.y) * k
    })
  })

  const recorded = Math.max(STEP, chosen.steps * STEP)
  const scale = target / recorded
  return {
    duration: target,
    impacts: chosen.impacts.map((i) => ({ time: i.time * scale, strength: i.strength })),
    frames: chosen.frames,
  }
}

export function sampleThrow(
  sim: ThrowSim,
  elapsedSec: number,
): { dice: [DiePose, DiePose]; settled: boolean } {
  const u = Math.max(0, Math.min(1, elapsedSec / sim.duration))
  const pick = (frames: DiePose[]): DiePose => {
    const f = u * (frames.length - 1)
    const i = Math.floor(f)
    const a = frames[i] as DiePose
    const b = frames[Math.min(frames.length - 1, i + 1)] as DiePose
    return {
      position: a.position.clone().lerp(b.position, f - i),
      quaternion: a.quaternion.clone().slerp(b.quaternion, f - i),
    }
  }
  return { dice: [pick(sim.frames[0]), pick(sim.frames[1])], settled: u >= 1 }
}
