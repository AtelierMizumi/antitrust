import type { PlayerId } from '@antitrust/engine'
import * as THREE from 'three'
import { dropBounce } from './boardFx'
import { disposeTree, PaintBatch, seeded } from './meshKit'

const PETALS = 420
const PETAL_COLORS = ['#F26D8F', '#F9B7C6', '#D7261E', '#FFC21A']
/** Seconds from the seal appearing to it hitting the paper; the buy sound is cut to match. */
export const STAMP_HIT = 0.42

/** The buyer's own pawn is the seal: hangs for a beat, then slams. Height at `t` seconds. */
export function slamPose(t: number): { y: number; turn: number } {
  const u = t / STAMP_HIT
  if (u <= 0 || u >= 1) return { y: 0, turn: 0 }
  const w = u ** 1.7
  return { y: 4 * 1.7 * w * (1 - w), turn: (1 - (1 - u) ** 3) * Math.PI * 2 }
}

interface Petal {
  born: number
  life: number
  from: THREE.Vector3
  velocity: THREE.Vector3
  seed: number
}

interface Act {
  obj: THREE.Object3D
  start: number
  duration: number
  /** `u` runs 0..1 over the act. */
  step: (u: number, t: number) => void
  dispose: boolean
}

interface Cage {
  mesh: THREE.Object3D
  start: number
  liftedAt: number | null
  thumped: boolean
}

function petalGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape()
  s.moveTo(0, -0.16)
  s.bezierCurveTo(0.15, -0.06, 0.13, 0.13, 0.03, 0.16)
  s.lineTo(0, 0.12)
  s.lineTo(-0.03, 0.16)
  s.bezierCurveTo(-0.13, 0.13, -0.15, -0.06, 0, -0.16)
  const geo = new THREE.ShapeGeometry(s, 5)
  const pos = geo.attributes.position
  // Cupped, so petals catch light as they turn.
  if (pos)
    for (let i = 0; i < pos.count; i += 1) pos.setZ(i, (pos.getX(i) ** 2 + pos.getY(i) ** 2) * 1.6)
  geo.computeVertexNormals()
  return geo
}

function weaveTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 64
  const g = c.getContext('2d')
  if (g) {
    g.strokeStyle = '#ffffff'
    g.lineWidth = 9
    for (let k = -64; k <= 128; k += 32) {
      g.beginPath()
      g.moveTo(k, 0)
      g.lineTo(k + 64, 64)
      g.moveTo(k + 64, 0)
      g.lineTo(k, 64)
      g.stroke()
    }
  }
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(20, 7)
  return tex
}

/** Lồng bàn: the rattan cover that keeps flies off dinner, here keeping a player in jail. */
function buildCage(): THREE.Object3D {
  const g = new THREE.Group()
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(0.72, 40, 14, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({
      color: '#E2A63C',
      alphaMap: weaveTexture(),
      alphaTest: 0.5,
      side: THREE.DoubleSide,
      roughness: 0.7,
    }),
  )
  dome.scale.y = 1.55
  dome.castShadow = true
  const trim = new THREE.MeshStandardMaterial({ color: '#D7261E', roughness: 0.5 })
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.73, 0.055, 10, 44), trim)
  rim.rotation.x = Math.PI / 2
  rim.position.y = 0.05
  rim.castShadow = true
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 10), trim)
  knob.position.y = 1.18
  g.add(dome, rim, knob)
  return g
}

/** Carved wooden seal with the buyer's colour on its grip. */
function buildSeal(color: string): THREE.Object3D {
  const batch = new PaintBatch()
  batch.box('#7A3B1E', 0.92, 0.34, 0.92, 0, 0.06, 0)
  batch.box('#C4161C', 0.86, 0.06, 0.86, 0, 0, 0)
  batch.add(new THREE.CylinderGeometry(0.17, 0.26, 0.55, 20), '#8F4A26', [0, 0.66, 0])
  batch.add(new THREE.SphereGeometry(0.27, 20, 14), color, [0, 1.02, 0])
  return batch.build(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42 }))
}

function buildInk(label: string): THREE.Mesh {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 256
  const g = c.getContext('2d')
  if (g) {
    g.strokeStyle = '#C4161C'
    g.fillStyle = '#C4161C'
    g.lineWidth = 15
    g.strokeRect(20, 20, 216, 216)
    g.lineWidth = 4
    g.strokeRect(38, 38, 180, 180)
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    let size = 92
    do {
      size -= 4
      g.font = `800 ${size}px "Archivo Variable", sans-serif`
    } while (size > 24 && g.measureText(label).width > 160)
    g.fillText(label, 128, 134)
    // Dry patches: a seal never inks evenly.
    const rand = seeded(41)
    g.globalCompositeOperation = 'destination-out'
    for (let i = 0; i < 150; i += 1) {
      g.globalAlpha = 0.35 + rand() * 0.5
      g.beginPath()
      g.arc(rand() * 256, rand() * 256, 1 + rand() * 4.5, 0, Math.PI * 2)
      g.fill()
    }
  }
  const map = new THREE.CanvasTexture(c)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.98, 0.98),
    new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false }),
  )
  mesh.rotation.x = -Math.PI / 2
  return mesh
}

function buildEnvelope(): THREE.Object3D {
  const batch = new PaintBatch()
  batch.box('#D7261E', 0.62, 0.92, 0.07, 0, 0, 0)
  batch.add(
    new THREE.CylinderGeometry(0.17, 0.17, 0.1, 24),
    '#FFC21A',
    [0, 0.44, 0],
    [Math.PI / 2, 0, 0],
  )
  batch.box('#FFC21A', 0.62, 0.05, 0.085, 0, 0.72, 0)
  return batch.build(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }))
}

/** Effects that belong to this table only. The engine says what happened; this stages it. */
export class StreetFx {
  private now = 0
  private petals: Petal[] = []
  private readonly petalMesh: THREE.InstancedMesh
  private acts: Act[] = []
  private readonly cages = new Map<PlayerId, Cage>()
  /** Players seen since the table was cleared; whoever is first seen in jail is already covered. */
  private readonly seen = new Set<PlayerId>()
  private readonly dummy = new THREE.Object3D()
  private seedCount = 0

  constructor(
    private readonly scene: THREE.Scene,
    private readonly onCage: (moment: 'drop' | 'thump' | 'lift', at: THREE.Vector3) => void,
  ) {
    this.petalMesh = new THREE.InstancedMesh(
      petalGeometry(),
      new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.6 }),
      PETALS,
    )
    this.petalMesh.frustumCulled = false
    this.petalMesh.count = 0
    const c = new THREE.Color()
    for (let i = 0; i < PETALS; i += 1)
      this.petalMesh.setColorAt(i, c.set(PETAL_COLORS[i % PETAL_COLORS.length] ?? '#F26D8F'))
    scene.add(this.petalMesh)
  }

  private act(obj: THREE.Object3D, duration: number, step: Act['step'], delay = 0, dispose = true) {
    obj.visible = false
    if (dispose) this.scene.add(obj)
    this.acts.push({ obj, start: this.now + delay, duration, step, dispose })
  }

  /** Petals thrown up from a point; they ride the air down rather than fall like paper squares. */
  burst(at: THREE.Vector3, count: number, power: number, spread = 1, delay = 0) {
    for (let i = 0; i < count && this.petals.length < PETALS; i += 1) {
      this.seedCount += 1
      const rand = seeded(this.seedCount * 7907)
      const a = rand() * Math.PI * 2
      const r = Math.sqrt(rand()) * spread
      this.petals.push({
        born: this.now + delay + rand() * 0.12 * power,
        life: 1.5 + power * 0.9 + rand() * 1.2,
        from: at.clone().add(new THREE.Vector3(Math.cos(a) * r * 0.2, 0, Math.sin(a) * r * 0.2)),
        velocity: new THREE.Vector3(
          Math.cos(a) * r * 2.6,
          (1.6 + rand() * 1.6) * power,
          Math.sin(a) * r * 2.6,
        ),
        seed: rand() * 100,
      })
    }
  }

  /** Red ink on the deed, pressed by a wooden seal when no pawn is there to do it. */
  stamp(at: THREE.Vector3, color: string, label: string, turn: number, withSeal: boolean) {
    if (withSeal) this.dropSeal(at, color, turn)
    this.ink(at, label, turn)
  }

  private dropSeal(at: THREE.Vector3, color: string, turn: number) {
    const seal = buildSeal(color)
    seal.position.copy(at)
    this.act(seal, 1.05, (_u, t) => {
      const fall = Math.min(1, t / STAMP_HIT)
      const lift = Math.max(0, t - STAMP_HIT - 0.2) / 0.55
      const press = t > STAMP_HIT && lift === 0 ? 0.9 : 1
      seal.position.y = at.y + 2.9 * (1 - fall ** 3) + lift * lift * 3.4
      seal.rotation.y = turn + (1 - fall) * 0.7
      seal.scale
        .set(1, press, 1)
        .multiplyScalar(Math.min(1, t * 9) * Math.max(0.001, 1 - lift ** 3))
    })
  }

  private ink(at: THREE.Vector3, label: string, turn: number) {
    const ink = buildInk(label)
    ink.position.copy(at).setY(at.y + 0.02)
    ink.rotation.z = turn - 0.1
    this.act(
      ink,
      2.6,
      (u) => {
        ;(ink.material as THREE.MeshBasicMaterial).opacity = Math.min(1, (1 - u) * 3)
      },
      STAMP_HIT,
    )
  }

  /** Passing Start: a lì xì envelope leaps up, turns once and sheds petals. */
  envelope(at: THREE.Vector3) {
    const env = buildEnvelope()
    this.act(env, 1.15, (u) => {
      const up = 1 - (1 - Math.min(1, u * 1.7)) ** 3
      env.position.set(at.x, at.y + 0.3 + up * 1.7, at.z)
      env.rotation.y = (1 - up) * 7
      const s = Math.min(1, u * 7) * (u > 0.8 ? (1 - u) * 5 : 1)
      env.scale.setScalar(Math.max(0.001, s * 1.25))
    })
    this.burst(at, 16, 1, 0.7)
  }

  /** A ruined pawn keels over and sinks out of the game. */
  topple(pawn: THREE.Object3D) {
    const y = pawn.position.y
    this.act(
      pawn,
      1.5,
      (u) => {
        const fall = Math.min(1, u / 0.5)
        pawn.rotation.z = -(1 - dropBounce(fall)) * 1.45
        pawn.position.y = y + Math.sin(fall * Math.PI) * 0.12 - Math.max(0, u - 0.62) * 3.2
        pawn.visible = u < 0.99
      },
      0,
      false,
    )
  }

  setJailed(id: PlayerId, jailed: boolean, animate: boolean, at: THREE.Vector3) {
    const news = this.seen.has(id)
    this.seen.add(id)
    const cage = this.cages.get(id)
    if (jailed && (!cage || cage.liftedAt !== null)) {
      if (cage) this.drop(id, cage)
      const mesh = buildCage()
      mesh.visible = false
      this.scene.add(mesh)
      const falls = animate && news
      const start = falls ? this.now : Number.NEGATIVE_INFINITY
      this.cages.set(id, { mesh, start, liftedAt: null, thumped: !falls })
      if (news) this.onCage('drop', at)
    } else if (!jailed && cage && cage.liftedAt === null) {
      cage.liftedAt = animate ? this.now : this.now - 10
      this.onCage('lift', at)
    }
  }

  private drop(id: PlayerId, cage: Cage) {
    this.scene.remove(cage.mesh)
    disposeTree(cage.mesh)
    this.cages.delete(id)
  }

  update(now: number, pawnOf: (id: PlayerId) => THREE.Object3D | undefined) {
    this.now = now
    this.acts = this.acts.filter((a) => {
      const t = now - a.start
      if (t < 0) return true
      if (t >= a.duration) {
        a.step(1, a.duration)
        if (a.dispose) {
          this.scene.remove(a.obj)
          disposeTree(a.obj)
        } else a.obj.visible = false
        return false
      }
      a.obj.visible = true
      a.step(t / a.duration, t)
      return true
    })

    for (const [id, cage] of this.cages) {
      const pawn = pawnOf(id)
      if (!pawn?.visible) {
        this.drop(id, cage)
        continue
      }
      const u = (now - cage.start) / 0.62
      cage.mesh.visible = u >= 0
      cage.mesh.position.copy(pawn.position)
      cage.mesh.position.y += dropBounce(u) * 3.4
      cage.mesh.rotation.z = dropBounce(Math.min(1, u * 0.8)) * 0.5
      if (!cage.thumped && u >= 0.364) {
        cage.thumped = true
        this.onCage('thump', pawn.position)
      }
      if (cage.liftedAt !== null) {
        const v = (now - cage.liftedAt) / 0.7
        if (v >= 1) {
          this.drop(id, cage)
          continue
        }
        cage.mesh.position.y += v * v * 4.5
        cage.mesh.position.x += v * v * 1.6
        cage.mesh.rotation.z = -v * 1.3
        cage.mesh.scale.setScalar(1 - v ** 4)
      }
    }

    this.petals = this.petals.filter((p) => now - p.born < p.life)
    let n = 0
    for (const p of this.petals) {
      const t = now - p.born
      if (t < 0) continue
      // Drag eats the throw quickly, then the petal sways at terminal speed.
      const thrown = (1 - Math.exp(-3.2 * t)) / 3.2
      const sway = Math.min(1, t) * 0.28
      this.dummy.position.set(
        p.from.x + p.velocity.x * thrown + Math.sin(t * 2.7 + p.seed) * sway,
        Math.max(0.16, p.from.y + p.velocity.y * 2.4 * thrown - 0.85 * t * Math.min(1, t)),
        p.from.z + p.velocity.z * thrown + Math.cos(t * 2.2 + p.seed * 1.7) * sway,
      )
      this.dummy.rotation.set(
        Math.sin(t * 2.7 + p.seed) * 1.1 - 1.2,
        p.seed + t * 1.4,
        Math.cos(t * 2.2 + p.seed) * 0.9,
      )
      this.dummy.scale.setScalar(Math.max(0.001, Math.min(1, t * 9, (p.life - t) * 2.5)) * 0.92)
      this.dummy.updateMatrix()
      this.petalMesh.setMatrixAt(n, this.dummy.matrix)
      n += 1
    }
    this.petalMesh.count = n
    if (n > 0) this.petalMesh.instanceMatrix.needsUpdate = true
  }

  /** A new match starts with a clean table. */
  clear() {
    for (const a of this.acts) {
      if (!a.dispose) continue
      this.scene.remove(a.obj)
      disposeTree(a.obj)
    }
    this.acts = []
    for (const [id, cage] of this.cages) this.drop(id, cage)
    this.seen.clear()
    this.petals = []
    this.petalMesh.count = 0
  }
}
