import type { Game, PlayerId, TileIndex } from '@antitrust/engine'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import type { EnvironmentId } from '../game/environments'
import { formatMoney } from '../game/money'
import { playImpact, playSound, playStep } from '../game/sound'
import { computeHopPath, hopSegmentDurationSec } from '../game/tokenPath'
import type { Lang } from '../i18n'
import { pickText, t } from '../i18n'
import { cashFlights, dropBounce, hopPose, TileSprings } from './boardFx'
import {
  type BoardLayout,
  buildBoardLayout,
  type CenterZones,
  centerZones,
  houseWorldPositions,
  TILE_H,
  TRAY_HALF_D,
  TRAY_HALF_W,
  TRAY_WALL,
  tokenWorldOffset,
} from './boardLayout'
import {
  CAMERA_FOV,
  type CameraMode,
  type CameraState,
  cameraWorldPosition,
  createCameraState,
  fitBoard,
  focusCameraOn,
  orbitCamera,
  POLAR_PORTRAIT,
  POLAR_TOPDOWN,
  panCamera,
  resetCamera,
  safeViewport,
  setCameraMode,
  stepCamera,
  type ViewInsets,
  zoomCamera,
} from './cameraRig'
import { buildCityMiniature, type CityHandle } from './cityMiniature'
import { DIE_SIZE, FACE_NORMALS, sampleThrow, simulateThrow, type ThrowSim } from './diceSim'
import { buildEnvironment3d, type Environment3dHandle, SCENE_LOOKS } from './environment3d'
import { disposeTree } from './meshKit'
import { createHotelMesh, createHouseMesh, createPawnMesh } from './pawnMeshes'
import {
  FrameGovernor,
  isSoftwareRenderer,
  QUALITY_LEVELS,
  type QualityLevel,
  rendererName,
} from './renderQuality'
import { STAMP_HIT, StreetFx, slamPose } from './streetFx'
import {
  createCardDeckTexture,
  createMoneyTexture,
  createNamePlateTexture,
  createPipTexture,
  createTileTexture,
  ENAMEL,
  loadSceneFonts,
} from './tileTextures'

export interface TabletopCameraSnapshot {
  mode: CameraMode
  followMode: boolean
}

export interface MoveAnimInput {
  player: PlayerId
  from: TileIndex
  to: TileIndex
  direct: boolean
  /** The engine paid salary on this move. */
  salary: boolean
  /** The move passed Start going forwards. */
  forward: boolean
  seq: number
}

export interface DiceRollInput {
  values: [number, number]
  power: number
  seq: number
}

/** `attract`: slow cinematic orbit behind the lobby. `play`: the table belongs to the player. */
export type TabletopStage = 'attract' | 'play'

export interface TabletopCallbacks {
  onSelectTile: (tileIndex: TileIndex) => void
  /** The player let go of the dice; power is 0..1. */
  onDiceThrow: (power: number) => void
  onCameraStateChange: (snapshot: TabletopCameraSnapshot) => void
  onWebGLUnavailable: () => void
  /** The browser draws on the CPU, or even the plainest 3D picture stays slow. */
  onSlowGraphics: (reason: 'software' | 'slow') => void
}

interface HopAnim {
  player: PlayerId
  path: TileIndex[]
  fromPos: TileIndex
  startSec: number
  segmentDuration: number
  lastSegment: number
  long: boolean
  salary: boolean
}

interface DropAnim {
  obj: THREE.Object3D
  tile: TileIndex
  startSec: number
  duration: number
  height: number
  landed: boolean
}

interface Coin {
  startSec: number
  duration: number
  from: THREE.Vector3
  to: THREE.Vector3
  arc: number
  spin: number
  done: boolean
}

interface FloatingLabel {
  sprite: THREE.Sprite
  startSec: number
  origin: THREE.Vector3
  scale: number
  /** World units the label floats up over its life. */
  rise: number
}

interface HeldDice {
  pointerId: number
  target: THREE.Vector3
  velocity: THREE.Vector3
  lastMs: number
  travelled: number
}

const PAWN_SCALE = 1.42
const PIECE_SCALE = 1.25
const TRAY_FLOOR = 0.1
const REST_X = 0.62
const MAX_COINS = 60
/** Shaders compile during the first seconds, which says nothing about the frame rate. */
const WARM_UP_MS = 3000
const NO_INSETS: ViewInsets = { top: 0, right: 0, bottom: 0, left: 0 }

function isInputFocused(): boolean {
  const el = document.activeElement
  if (!el) return false
  return (
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || (el as HTMLElement).isContentEditable
  )
}

function faceUp(value: number): THREE.Quaternion {
  return new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(...(FACE_NORMALS[value] ?? [0, 1, 0])),
    new THREE.Vector3(0, 1, 0),
  )
}

/** Initials for the seal: two letters at most, the way a signature stamp is cut. */
function sealText(name: string): string {
  const words = name.trim().split(/\s+/)
  const initials = words.map((w) => w[0] ?? '').join('')
  return (words.length > 1 ? initials.slice(0, 2) : (words[0] ?? '').slice(0, 3)).toUpperCase()
}

export class TabletopEngine {
  private readonly container: HTMLElement
  private readonly callbacks: TabletopCallbacks
  private renderer: THREE.WebGLRenderer | null = null
  private readonly scene = new THREE.Scene()
  private readonly camera: THREE.PerspectiveCamera
  private readonly layout: BoardLayout
  private readonly zones: CenterZones
  private cameraState: CameraState
  private cameraRate = 9
  private lastSnapshot: TabletopCameraSnapshot
  private stage: TabletopStage
  private insets: ViewInsets
  private returnHomeAt: number | null = null
  private focusTile: TileIndex | null = null

  private envHandle: Environment3dHandle | null = null
  private city: CityHandle | null = null
  private readonly lights = new THREE.Group()
  private frameMat: THREE.MeshPhysicalMaterial | null = null
  private resizeObserver: ResizeObserver | null = null
  private rafId: number | null = null
  private readonly clockStart = performance.now()
  private lastFrameMs = performance.now()
  private now = 0
  private disposed = false
  private readonly motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
  private maxAnisotropy = 4

  private readonly tileBodies: THREE.Mesh[] = []
  private readonly tileFaces: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>[] = []
  private tileKeys: string[] = []
  private readonly flash: number[] = []
  private readonly springs: TileSprings
  private plate: THREE.Mesh | null = null
  private plateKey = ''
  private deckKey = ''
  private readonly decks: THREE.Mesh[] = []
  private hover: THREE.Mesh | null = null
  private hoveredTile: TileIndex | null = null

  private readonly pieces = new Map<TileIndex, { houses: number; group: THREE.Group }>()
  private drops: DropAnim[] = []
  private readonly pawns = new Map<PlayerId, THREE.Group>()
  private readonly displayPos = new Map<PlayerId, TileIndex>()
  private hop: HopAnim | null = null
  private landing: { player: PlayerId; startSec: number } | null = null
  private ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial> | null = null
  private dust: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial> | null = null
  private dustStart = -10

  private readonly tray = new THREE.Group()
  private trayHit: THREE.Mesh | null = null
  private trayGlow: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> | null = null
  private readonly dice: THREE.Group[] = []
  private throwSim: ThrowSim | null = null
  private throwStart = 0
  private rollTotal = 0
  private impactsPlayed = 0
  private held: HeldDice | null = null
  private flick: {
    from: [THREE.Vector3, THREE.Vector3]
    dir: { x: number; z: number }
    at: number
  } | null = null
  private rollReady = false
  private chargePower = 0
  private wasCharging = false
  private lastMoveSeq = -1
  private lastRollSeq = -1

  private coins: Coin[] = []
  private coinMesh: THREE.InstancedMesh | null = null
  private labels: FloatingLabel[] = []
  private readonly fx = new StreetFx(this.scene, (moment, at) => {
    if (moment === 'drop') playSound('jail', this.muted, this.pan(at.x))
    else if (moment === 'lift') playSound('free', this.muted, this.pan(at.x))
    else {
      playImpact('cage', 0.5, this.muted, this.pan(at.x))
      this.springs.kick(
        this.game.board.tiles.findIndex((x) => x.kind === 'jail'),
        -4,
      )
    }
  })
  private slam: { player: PlayerId; startSec: number } | null = null
  private petalRain = -1
  private petalBeat = -1

  private game: Game
  private lang: Lang
  private environment: EnvironmentId
  private muted = false

  private readonly pointers = new Map<number, { x: number; y: number; button: number }>()
  private pointerDown: { x: number; y: number; button: number } | null = null
  private pointerMoved = false
  private pinch: number | null = null
  private readonly keys = new Set<string>()
  private readonly raycaster = new THREE.Raycaster()
  private readonly ndc = new THREE.Vector2()
  private readonly dummy = new THREE.Object3D()
  private cleanupListeners: () => void = () => {}

  constructor(options: {
    container: HTMLElement
    game: Game
    lang: Lang
    environment: EnvironmentId
    muted: boolean
    stage: TabletopStage
    insets?: ViewInsets
    /** Keep the 3D table even when the browser has no hardware acceleration. */
    allowSoftware?: boolean
    callbacks: TabletopCallbacks
  }) {
    this.container = options.container
    this.game = options.game
    this.lang = options.lang
    this.environment = options.environment
    this.muted = options.muted
    this.stage = options.stage
    this.insets = options.insets ?? NO_INSETS
    this.callbacks = options.callbacks
    this.layout = buildBoardLayout(this.game.board.tiles.length)
    this.zones = centerZones(this.layout)
    this.springs = new TileSprings(this.layout.tiles.length)
    // Nothing on the felt should replay for a board that was already rolling when we mounted.
    this.camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, 1, 220)
    this.cameraState = createCameraState(this.layout, this.safeAspect())
    this.lastSnapshot = { mode: '3d', followMode: true }

    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
      })
    } catch {
      this.callbacks.onWebGLUnavailable()
      return
    }
    if (isSoftwareRenderer(rendererName(this.renderer.getContext()))) {
      this.callbacks.onSlowGraphics('software')
      if (!options.allowSoftware) {
        this.renderer.dispose()
        this.renderer = null
        return
      }
      this.governor.level = QUALITY_LEVELS.length - 1
      this.reportedSlow = true
    }
    const renderer = this.renderer
    this.applyQuality()
    renderer.toneMapping = THREE.NeutralToneMapping
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap
    const el = renderer.domElement
    Object.assign(el.style, {
      display: 'block',
      width: '100%',
      height: '100%',
      touchAction: 'none',
    })
    this.container.appendChild(el)
    this.maxAnisotropy = renderer.capabilities.getMaxAnisotropy()

    const pmrem = new THREE.PMREMGenerator(renderer)
    const room = new RoomEnvironment()
    this.scene.environment = pmrem.fromScene(room, 0.04).texture
    room.dispose()
    pmrem.dispose()

    this.scene.add(this.lights)
    this.buildBoard()
    this.applyLook()
    this.syncGame(this.game, this.lang, this.muted)
    this.applyInsets()
    this.goStage(true)
    this.bindEvents()
    this.emitSnapshot(true)

    void loadSceneFonts().then(() => {
      if (this.disposed) return
      this.tileKeys = this.tileKeys.map(() => '')
      this.plateKey = ''
      this.deckKey = ''
      this.syncTiles()
      this.syncCenter()
    })
    this.rafId = requestAnimationFrame(this.tick)
  }

  private applyQuality() {
    const { resolution } = this.quality
    this.renderer?.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2) * resolution)
  }

  private get quality(): QualityLevel {
    return QUALITY_LEVELS[this.governor.level] ?? { resolution: 1, shadowEvery: 1 }
  }

  /** Integrated GPUs cannot always fill the screen in time, so the picture adapts to them. */
  private watchFrameRate(ms: number, frameMs: number) {
    this.firstFrameMs ??= ms
    if (ms - this.firstFrameMs < WARM_UP_MS || document.hidden) return
    if (this.governor.frame(frameMs)) this.applyQuality()
    if (this.governor.exhausted && !this.reportedSlow) {
      this.reportedSlow = true
      this.callbacks.onSlowGraphics('slow')
    }
  }

  private get reduced(): boolean {
    return this.motionQuery.matches
  }

  // ---------------------------------------------------------------- framing

  private viewSize(): { w: number; h: number } {
    return {
      w: Math.max(1, this.container.clientWidth),
      h: Math.max(1, this.container.clientHeight),
    }
  }

  private safeAspect(): number {
    const { w, h } = this.viewSize()
    const safe = safeViewport(w, h, this.insets)
    return Math.max(0.3, safe.width / safe.height)
  }

  /** Treats the HUD-free rectangle as the picture and renders past its edges. */
  private applyInsets() {
    const { w, h } = this.viewSize()
    const safe = safeViewport(w, h, this.insets)
    this.camera.setViewOffset(safe.width, safe.height, -safe.x, -safe.y, w, h)
    this.camera.updateProjectionMatrix()
    this.renderer?.setSize(w, h)
  }

  public setInsets(insets: ViewInsets) {
    const same = (Object.keys(insets) as Array<keyof ViewInsets>).every(
      (k) => Math.abs(insets[k] - this.insets[k]) < 2,
    )
    if (same) return
    this.insets = insets
    this.applyInsets()
    this.home()
  }

  private closeUp(k: number): number {
    return Math.min(this.cameraState.bounds.maxDistance, this.fitDistance() * k, 26 * k * 1.5)
  }

  private fitDistance(): number {
    return fitBoard(this.layout, this.safeAspect(), this.cameraState.desiredPolarAngle).distance
  }

  /** Overview framing for the current stage and view mode. */
  private home() {
    this.returnHomeAt = null
    const aspect = this.safeAspect()
    const { mode, followMode } = this.cameraState
    this.cameraState = resetCamera(this.cameraState, this.layout, aspect)
    if (this.stage === 'attract') {
      this.cameraState = {
        ...this.cameraState,
        desiredPolarAngle: 0.98,
        desiredDistance: this.cameraState.desiredDistance * 0.86,
        desiredFramingZ: 0.4,
      }
      return
    }
    this.cameraState = { ...setCameraMode(this.cameraState, mode), followMode }
    // Tall screens look down more steeply so the board fills the height it is given.
    const polar = mode === 'topdown' ? POLAR_TOPDOWN : aspect < 0.85 ? POLAR_PORTRAIT : null
    if (polar !== null) {
      const fit = fitBoard(this.layout, aspect, polar)
      this.cameraState = {
        ...this.cameraState,
        desiredPolarAngle: polar,
        desiredDistance: fit.distance,
        desiredFramingZ: fit.targetZ,
      }
    }
  }

  /** Everything still moving on the table belongs to the match that is ending. */
  private clearAction() {
    this.fx.clear()
    this.hop = null
    this.throwSim = null
    this.slam = null
    this.landing = null
    this.petalRain = -1
    this.petalBeat = -1
    this.coins = []
    this.drops = []
    this.dustStart = -10
    for (const l of this.labels) {
      this.scene.remove(l.sprite)
      l.sprite.material.map?.dispose()
      l.sprite.material.dispose()
    }
    this.labels = []
    for (const mesh of this.pawns.values()) {
      mesh.rotation.set(0, 0, 0)
      mesh.scale.setScalar(PAWN_SCALE)
    }
  }

  private goStage(instant: boolean) {
    this.home()
    if (instant || this.reduced) this.cameraState = stepCamera(this.cameraState, 1, true)
  }

  public setStage(stage: TabletopStage) {
    if (stage === this.stage) return
    this.stage = stage
    this.hoveredTile = null
    if (this.hover) this.hover.visible = false
    this.clearAction()
    if (stage === 'play') {
      playSound('start', this.muted)
      // One camera move carries the player from the lobby to their seat.
      this.cameraRate = 2.6
      const az = this.cameraState.azimuth
      const wrapped = Math.atan2(Math.sin(az), Math.cos(az))
      this.cameraState = { ...this.cameraState, azimuth: wrapped, desiredAzimuth: wrapped }
      if (!this.reduced) {
        this.layout.tiles.forEach((_, i) => {
          this.springs.kick(i, 4.2, 0.35 + i * 0.022)
        })
        this.pawnsEnter(0.55)
      }
    } else {
      this.cameraRate = 2.2
    }
    this.goStage(false)
  }

  // ---------------------------------------------------------------- scene building

  private buildBoard() {
    const { boardHalfWidth: bw, boardHalfDepth: bd } = this.layout
    this.frameMat = new THREE.MeshPhysicalMaterial({
      color: '#9E1F1A',
      roughness: 0.32,
      clearcoat: 1,
      clearcoatRoughness: 0.14,
    })
    const rail = 0.4
    const bed = new THREE.Mesh(
      new RoundedBoxGeometry(bw * 2 + rail * 2, 0.3, bd * 2 + rail * 2, 4, 0.12),
      this.frameMat,
    )
    bed.position.y = -0.155
    bed.receiveShadow = true
    bed.castShadow = true
    this.scene.add(bed)
    const wallH = new RoundedBoxGeometry(bw * 2 + rail * 2, 0.36, rail - 0.04, 4, 0.1)
    const wallV = new RoundedBoxGeometry(rail - 0.04, 0.36, bd * 2 + rail * 2, 4, 0.1)
    for (const s of [-1, 1]) {
      const h = new THREE.Mesh(wallH, this.frameMat)
      h.position.set(0, 0.06, s * (bd + rail / 2 + 0.02))
      const v = new THREE.Mesh(wallV, this.frameMat)
      v.position.set(s * (bw + rail / 2 + 0.02), 0.06, 0)
      for (const m of [h, v]) {
        m.castShadow = true
        m.receiveShadow = true
        this.scene.add(m)
      }
    }

    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: '#EEF0EA',
      roughness: 0.35,
      clearcoat: 0.6,
      clearcoatRoughness: 0.25,
    })
    const bodyGeos = new Map<string, RoundedBoxGeometry>()
    for (const tr of this.layout.tiles) {
      const key = `${tr.width.toFixed(3)}x${tr.depth.toFixed(3)}`
      let geo = bodyGeos.get(key)
      if (!geo) {
        geo = new RoundedBoxGeometry(tr.width - 0.045, TILE_H, tr.depth - 0.045, 3, 0.045)
        bodyGeos.set(key, geo)
      }
      const body = new THREE.Mesh(geo, bodyMat)
      body.position.set(tr.x, TILE_H / 2, tr.z)
      body.receiveShadow = true
      body.castShadow = true
      body.userData.tileIndex = tr.index
      const face = new THREE.Mesh(
        new THREE.PlaneGeometry(tr.width - 0.12, tr.depth - 0.12),
        new THREE.MeshStandardMaterial({
          roughness: 0.34,
          emissive: '#FFFFFF',
          emissiveIntensity: 0,
        }),
      )
      face.rotation.x = -Math.PI / 2
      face.position.y = TILE_H / 2 + 0.003
      face.receiveShadow = true
      body.add(face)
      this.tileBodies.push(body)
      this.tileFaces.push(face)
      this.tileKeys.push('')
      this.flash.push(0)
      this.scene.add(body)
    }

    this.hover = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        color: ENAMEL.yellow,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      }),
    )
    this.hover.rotation.x = -Math.PI / 2
    this.hover.visible = false
    this.scene.add(this.hover)

    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.34, 0.43, 48),
      new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }),
    )
    this.dust = new THREE.Mesh(
      new THREE.RingGeometry(0.72, 1, 48),
      new THREE.MeshBasicMaterial({ color: '#FFFFFF', transparent: true, depthWrite: false }),
    )
    for (const m of [this.ring, this.dust]) {
      m.rotation.x = -Math.PI / 2
      m.visible = false
      this.scene.add(m)
    }

    this.city = buildCityMiniature(this.game.board.id, this.zones)
    this.scene.add(this.city.group)
    this.buildCenterProps()
    this.buildTray()

    this.coinMesh = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.15, 0.15, 0.045, 20),
      new THREE.MeshStandardMaterial({ color: '#FFC21A', metalness: 0.55, roughness: 0.3 }),
      MAX_COINS,
    )
    this.coinMesh.count = 0
    this.coinMesh.castShadow = true
    this.coinMesh.frustumCulled = false
    this.scene.add(this.coinMesh)
  }

  private buildCenterProps() {
    const { city, tray, decks } = this.zones
    const plateW = Math.min(3.6, (city.maxX - city.minX) * 0.62)
    const plateH = plateW / 4
    const plate = new THREE.Mesh(
      new RoundedBoxGeometry(plateW, 0.05, plateH, 3, 0.02),
      new THREE.MeshPhysicalMaterial({ color: ENAMEL.blue, roughness: 0.3, clearcoat: 1 }),
    )
    const lean = 0.72
    plate.rotation.x = lean
    plate.position.set(tray.x, 0.3 + Math.sin(lean) * (plateH / 2), city.maxZ - (plateH / 2) * 0.72)
    plate.castShadow = true
    const label = new THREE.Mesh(
      new THREE.PlaneGeometry(plateW * 0.985, plateH * 0.95),
      new THREE.MeshStandardMaterial({ roughness: 0.3 }),
    )
    label.rotation.x = -Math.PI / 2
    label.position.y = 0.028
    plate.add(label)
    this.plate = label
    this.scene.add(plate)

    for (const d of decks) {
      const w = 1.2 * d.scale
      const depth = 1.63 * d.scale
      const stack = new THREE.Group()
      for (let i = 0; i < 9; i += 1) {
        const card = new THREE.Mesh(
          new THREE.BoxGeometry(w, 0.022, depth),
          new THREE.MeshStandardMaterial({ color: '#F7F8F4', roughness: 0.6 }),
        )
        card.position.set(Math.sin(i * 2.1) * 0.012, 0.012 + i * 0.026, Math.cos(i * 1.7) * 0.012)
        card.rotation.y = Math.sin(i * 3.3) * 0.02
        card.castShadow = true
        card.receiveShadow = true
        stack.add(card)
      }
      const face = new THREE.Mesh(
        new THREE.PlaneGeometry(w * 0.97, depth * 0.97),
        new THREE.MeshStandardMaterial({ roughness: 0.45 }),
      )
      face.rotation.x = -Math.PI / 2
      face.position.y = 0.236
      face.receiveShadow = true
      stack.add(face)
      stack.position.set(d.x, 0, d.z)
      stack.rotation.y = d.x < 0 ? 0.07 : -0.05
      this.decks.push(face)
      this.scene.add(stack)
    }
  }

  private buildTray() {
    const { tray } = this.zones
    this.tray.position.set(tray.x, 0, tray.z)
    const lacquer = new THREE.MeshPhysicalMaterial({
      color: '#151A26',
      roughness: 0.3,
      clearcoat: 1,
      clearcoatRoughness: 0.12,
    })
    const felt = new THREE.Mesh(
      new THREE.BoxGeometry(TRAY_HALF_W * 2, TRAY_FLOOR, TRAY_HALF_D * 2),
      new THREE.MeshStandardMaterial({ color: '#A81E18', roughness: 0.95 }),
    )
    felt.position.y = TRAY_FLOOR / 2
    felt.receiveShadow = true
    this.tray.add(felt)
    const wallH = 0.42
    const hGeo = new RoundedBoxGeometry(TRAY_HALF_W * 2 + TRAY_WALL * 2, wallH, TRAY_WALL, 3, 0.07)
    const vGeo = new RoundedBoxGeometry(TRAY_WALL, wallH, TRAY_HALF_D * 2 + TRAY_WALL * 2, 3, 0.07)
    for (const s of [-1, 1]) {
      const h = new THREE.Mesh(hGeo, lacquer)
      h.position.set(0, wallH / 2, s * (TRAY_HALF_D + TRAY_WALL / 2))
      const v = new THREE.Mesh(vGeo, lacquer)
      v.position.set(s * (TRAY_HALF_W + TRAY_WALL / 2), wallH / 2, 0)
      for (const m of [h, v]) {
        m.castShadow = true
        m.receiveShadow = true
        this.tray.add(m)
      }
    }
    this.trayGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(TRAY_HALF_W * 2, TRAY_HALF_D * 2),
      new THREE.MeshBasicMaterial({
        color: ENAMEL.yellow,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    )
    this.trayGlow.rotation.x = -Math.PI / 2
    this.trayGlow.position.y = TRAY_FLOOR + 0.004
    this.tray.add(this.trayGlow)
    this.trayHit = new THREE.Mesh(
      new THREE.BoxGeometry(TRAY_HALF_W * 2 + 0.3, 1, TRAY_HALF_D * 2 + 0.3),
      new THREE.MeshBasicMaterial(),
    )
    this.trayHit.position.y = 0.4
    this.trayHit.visible = false
    this.tray.add(this.trayHit)

    const dieGeo = new RoundedBoxGeometry(DIE_SIZE, DIE_SIZE, DIE_SIZE, 5, 0.12)
    const dieMat = new THREE.MeshPhysicalMaterial({
      color: '#FBFAF4',
      roughness: 0.22,
      clearcoat: 0.8,
      clearcoatRoughness: 0.15,
    })
    const pipGeo = new THREE.PlaneGeometry(DIE_SIZE * 0.86, DIE_SIZE * 0.86)
    const pipMats = new Map<number, THREE.MeshStandardMaterial>()
    for (const value of [1, 2, 3, 4, 5, 6]) {
      pipMats.set(
        value,
        new THREE.MeshStandardMaterial({
          map: createPipTexture(value, this.maxAnisotropy),
          transparent: true,
          roughness: 0.3,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        }),
      )
    }
    for (let i = 0; i < 2; i += 1) {
      const die = new THREE.Group()
      const body = new THREE.Mesh(dieGeo, dieMat)
      body.castShadow = true
      body.receiveShadow = true
      die.add(body)
      for (const [value, n] of Object.entries(FACE_NORMALS)) {
        const normal = new THREE.Vector3(...n)
        const pip = new THREE.Mesh(pipGeo, pipMats.get(Number(value)))
        pip.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal)
        pip.position.copy(normal).multiplyScalar(DIE_SIZE / 2 + 0.002)
        die.add(pip)
      }
      this.dice.push(die)
      this.tray.add(die)
    }
    this.restDice([5, 2])
    this.scene.add(this.tray)
  }

  private restDice(values: [number, number]) {
    this.dice.forEach((die, i) => {
      die.position.set(i === 0 ? -REST_X : REST_X, TRAY_FLOOR + DIE_SIZE / 2, 0)
      die.quaternion
        .setFromAxisAngle(new THREE.Vector3(0, 1, 0), i === 0 ? -0.22 : 0.28)
        .multiply(faceUp(values[i] ?? 1))
    })
  }

  private applyLook() {
    const look = SCENE_LOOKS[this.environment]
    if (this.envHandle) {
      this.scene.remove(this.envHandle.group)
      this.envHandle.dispose()
    }
    this.envHandle = buildEnvironment3d(this.layout, this.environment, this.maxAnisotropy)
    this.scene.add(this.envHandle.group)
    this.scene.background = new THREE.Color(look.background)
    this.scene.fog = new THREE.Fog(look.background, 62, 130)
    this.scene.environmentIntensity = look.envIntensity
    if (this.renderer) this.renderer.toneMappingExposure = look.exposure
    this.frameMat?.color.set(look.lacquer)
    this.city?.setNight(look.night)

    for (const l of [...this.lights.children]) {
      this.lights.remove(l)
      if (l instanceof THREE.Light) l.dispose()
    }
    this.lights.add(new THREE.HemisphereLight(...look.hemi))
    const sun = new THREE.DirectionalLight(look.sun.color, look.sun.intensity)
    sun.position.set(...look.sun.pos)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    const span = this.layout.boardHalfWidth + 6
    Object.assign(sun.shadow.camera, {
      left: -span,
      right: span,
      top: span,
      bottom: -span,
      near: 1,
      far: 70,
    })
    sun.shadow.bias = -0.0004
    sun.shadow.normalBias = 0.025
    sun.shadow.radius = 3
    this.lights.add(sun)
    for (const lamp of look.lamps) {
      const p = new THREE.PointLight(lamp.color, lamp.intensity, 40, 2)
      p.position.set(...lamp.pos)
      this.lights.add(p)
    }
  }

  public setEnvironment(env: EnvironmentId) {
    if (!this.renderer || this.environment === env) return
    this.environment = env
    this.applyLook()
  }

  // ---------------------------------------------------------------- game sync

  public syncGame(game: Game, lang: Lang, muted: boolean) {
    if (!this.renderer) return
    this.muted = muted
    const prev = this.game
    const langChanged = this.lang !== lang
    this.game = game
    this.lang = lang
    if (langChanged) this.tileKeys = this.tileKeys.map(() => '')
    const sameMatch =
      this.stage === 'play' &&
      prev !== game &&
      prev.state.players.length === game.state.players.length &&
      game.state.seq >= prev.state.seq

    // A rematch keeps the stage, so the old match has to be swept off the table here.
    const rematch =
      this.stage === 'play' && prev.state.winner !== null && prev !== game && game.state.seq === 0
    if (rematch) this.clearAction()

    if (sameMatch) this.animateMoney(prev, game)
    this.syncCenter()
    this.syncTiles(sameMatch ? prev : null)
    this.syncPieces(sameMatch)
    this.syncPawns(sameMatch)
    if (rematch) {
      playSound('start', this.muted)
      if (!this.reduced) this.pawnsEnter(0.1)
      this.home()
    }
    if (sameMatch && prev.state.winner === null && game.state.winner !== null) this.celebrate()
  }

  private animateMoney(prev: Game, next: Game) {
    const before = prev.state.players.map((p) => p.cash)
    const after = next.state.players.map((p) => p.cash)
    const flights = cashFlights(before, after)
    if (flights.length === 0) return
    const bank = new THREE.Vector3(0, 0.5, this.zones.city.maxZ - 0.3)
    const spot = (id: number | 'bank') => {
      if (id === 'bank') return bank.clone()
      const pawn = this.pawns.get(id as PlayerId)
      return pawn ? pawn.position.clone().setY(0.55) : bank.clone()
    }
    after.forEach((cash, i) => {
      const delta = cash - (before[i] ?? cash)
      if (delta === 0) return
      const text = `${delta > 0 ? '+' : '−'}${formatMoney(Math.abs(delta), this.lang)}`
      this.floatLabel(text, delta > 0 ? '#7CF0A4' : '#FF9A8F', spot(i))
    })
    if (this.reduced) return
    for (const f of flights) {
      const n = Math.min(14, 3 + Math.round(Math.sqrt(f.amount) / 2.4))
      const from = spot(f.from)
      const to = spot(f.to)
      for (let i = 0; i < n && this.coins.length < MAX_COINS; i += 1) {
        const jitter = () => (((i * 7919) % 13) / 13 - 0.5) * 0.5
        this.coins.push({
          startSec: this.now + i * 0.045,
          duration: 0.5 + from.distanceTo(to) * 0.022,
          from: from.clone().add(new THREE.Vector3(jitter(), 0, -jitter())),
          to: to.clone().add(new THREE.Vector3(-jitter() * 0.5, 0, jitter() * 0.5)),
          arc: 1.3 + from.distanceTo(to) * 0.16 + jitter(),
          spin: 9 + i,
          done: false,
        })
      }
    }
  }

  private floatLabel(text: string, color: string, origin: THREE.Vector3, scale = 1, rise = 1.1) {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createMoneyTexture(text, color),
        transparent: true,
        depthTest: false,
        toneMapped: false,
      }),
    )
    sprite.renderOrder = 10
    sprite.position.copy(origin)
    this.scene.add(sprite)
    this.labels.push({ sprite, startSec: this.now, origin, scale, rise })
  }

  private celebrate() {
    if (this.reduced) return
    this.petalRain = this.now
    this.layout.tiles.forEach((_, i) => {
      this.springs.kick(i, 4, i * 0.02)
    })
    this.home()
  }

  private syncCenter() {
    if (!this.plate) return
    const name = pickText(this.game.board.name, this.lang)
    const pot = this.game.state.settings.freeParkingJackpot
      ? t(this.lang, 'board.pot', { amount: formatMoney(this.game.state.pot, this.lang) })
      : null
    const key = `${name}|${pot ?? ''}`
    if (key !== this.plateKey) {
      this.plateKey = key
      const mat = this.plate.material as THREE.MeshStandardMaterial
      mat.map?.dispose()
      mat.map = createNamePlateTexture(name, pot, this.maxAnisotropy)
      mat.needsUpdate = true
    }
    if (this.deckKey !== this.lang) {
      this.deckKey = this.lang
      this.decks.forEach((face, i) => {
        const deck = i === 0 ? 'luck' : 'market'
        const tile = this.game.board.tiles.find((x) => x.kind === 'event' && x.deck === deck)
        const mat = face.material as THREE.MeshStandardMaterial
        mat.map?.dispose()
        mat.map = createCardDeckTexture(
          tile ? pickText(tile.name, this.lang) : '',
          deck,
          this.maxAnisotropy,
        )
        mat.needsUpdate = true
      })
    }
  }

  private syncTiles(prev: Game | null = null) {
    const streets = new Map<string, PlayerId>()
    this.layout.tiles.forEach((tr, i) => {
      const tile = this.game.board.tiles[i]
      const st = this.game.state.tiles[i]
      const face = this.tileFaces[i]
      if (!tile || !st || !face) return
      const owner = st.owner !== null ? this.game.state.players[st.owner] : null
      const price = 'price' in tile ? tile.price : tile.kind === 'tax' ? tile.amount : null
      const key = `${this.lang}|${owner?.color ?? ''}|${st.mortgaged ? 1 : 0}`
      if (this.tileKeys[i] === key) return
      this.tileKeys[i] = key
      face.material.map?.dispose()
      face.material.map = createTileTexture(
        {
          tile,
          width: tr.width,
          depth: tr.depth,
          side: tr.side,
          corner: tr.corner,
          groupColor:
            'group' in tile ? (this.game.board.groups[tile.group]?.color ?? '#64748b') : null,
          priceText: price !== null ? formatMoney(price, this.lang) : null,
          lang: this.lang,
          mortgaged: st.mortgaged,
          ownerColor: owner?.color ?? null,
        },
        this.maxAnisotropy,
      )
      face.material.needsUpdate = true
      if (prev && prev.state.tiles[i]?.owner !== st.owner && owner) {
        face.material.emissive.set(owner.color)
        this.flash[i] = 1
        if (!this.reduced) {
          this.springs.kick(i, -7, STAMP_HIT)
          const here = [...this.displayPos].filter(([, pos]) => pos === i).map(([id]) => id)
          if (here.includes(owner.id)) this.slam = { player: owner.id, startSec: this.now }
          const turn = { bottom: 0, left: -1, top: 2, right: 1 }[tr.side] * (Math.PI / 2)
          this.fx.stamp(
            this.inkSpot(tr),
            owner.color,
            sealText(owner.name),
            turn,
            here.length === 0,
          )
        }
        if ('group' in tile) streets.set(tile.group, owner.id)
      }
    })
    for (const [group, owner] of streets) this.maybeOwnStreet(group, owner)
  }

  /** Completing a colour group sends a wave and a shower of petals down that street. */
  private maybeOwnStreet(group: string, owner: PlayerId) {
    const street = this.game.board.tiles.flatMap((x, i) =>
      'group' in x && x.group === group ? [i] : [],
    )
    if (street.length < 2 || street.some((i) => this.game.state.tiles[i]?.owner !== owner)) return
    playSound('set', this.muted)
    if (this.reduced) return
    street.forEach((i, k) => {
      this.springs.kick(i, 9, STAMP_HIT + 0.55 + k * 0.12)
      const at = this.tileSpot(i)
      if (at) this.fx.burst(at, 20, 1.4, 0.9, STAMP_HIT + 0.55 + k * 0.12)
    })
  }

  private syncPieces(animate: boolean) {
    this.layout.tiles.forEach((tr, i) => {
      const houses = this.game.state.tiles[i]?.houses ?? 0
      const had = this.pieces.get(i)
      if ((had?.houses ?? 0) === houses) return
      if (had) {
        this.scene.remove(had.group)
        this.drops = this.drops.filter((d) => d.tile !== i)
        this.pieces.delete(i)
      }
      if (houses <= 0) return
      const group = new THREE.Group()
      const spots = houseWorldPositions(houses, tr)
      const fresh = houses >= 5 ? 0 : (had?.houses ?? 0)
      spots.forEach((spot, k) => {
        const piece = spot.isHotel ? createHotelMesh() : createHouseMesh()
        piece.scale.setScalar(PIECE_SCALE)
        piece.position.set(spot.x, TILE_H, spot.z)
        piece.rotation.y = tr.side === 'left' || tr.side === 'right' ? Math.PI / 2 : 0
        group.add(piece)
        if (animate && !this.reduced && k >= fresh) {
          this.drops.push({
            obj: piece,
            tile: i,
            startSec: this.now + (k - fresh) * 0.09,
            duration: 0.62,
            height: 3.2,
            landed: false,
          })
        }
      })
      this.pieces.set(i, { houses, group })
      this.scene.add(group)
    })
  }

  private syncPawns(animate = false) {
    for (const p of this.game.state.players) {
      let mesh = this.pawns.get(p.id)
      if (p.status === 'bankrupt') {
        if (mesh && mesh.userData.out !== true) {
          mesh.userData.out = true
          if (animate && !this.reduced) this.fx.topple(mesh)
          else mesh.visible = false
        }
        continue
      }
      if (mesh && mesh.userData.signature !== `${p.token}|${p.color}`) {
        this.scene.remove(mesh)
        for (const m of (mesh.userData.materials as THREE.Material[] | undefined) ?? []) m.dispose()
        mesh = undefined
      }
      if (!mesh) {
        mesh = createPawnMesh(p.token, p.color)
        mesh.scale.setScalar(PAWN_SCALE)
        this.pawns.set(p.id, mesh)
        this.scene.add(mesh)
      }
      if (mesh.userData.out === true) {
        mesh.userData.out = false
        mesh.rotation.set(0, 0, 0)
      }
      mesh.visible = true
      if (this.hop?.player !== p.id) this.displayPos.set(p.id, p.pos)
    }
    const ids = new Set(this.game.state.players.map((p) => p.id))
    for (const [id, mesh] of this.pawns) if (!ids.has(id)) mesh.visible = false
  }

  private pawnsEnter(delay: number) {
    this.game.state.players.forEach((p, i) => {
      const mesh = this.pawns.get(p.id)
      if (!mesh) return
      this.drops.push({
        obj: mesh,
        tile: this.displayPos.get(p.id) ?? p.pos,
        startSec: this.now + delay + i * 0.11,
        duration: 0.75,
        height: 5,
        landed: false,
      })
    })
  }

  /** Resting pose of every pawn, including the dip of the tile it stands on. */
  private placePawns() {
    const buckets = new Map<TileIndex, PlayerId[]>()
    for (const p of this.game.state.players) {
      if (p.status === 'bankrupt') continue
      const pos = this.displayPos.get(p.id) ?? p.pos
      buckets.set(pos, [...(buckets.get(pos) ?? []), p.id])
    }
    const settle = 1 - Math.exp(-14 * this.frameDt)
    for (const [tile, ids] of buckets) {
      const tr = this.layout.tiles[tile]
      if (!tr) continue
      ids.forEach((id, k) => {
        if (this.hop?.player === id) return
        const mesh = this.pawns.get(id)
        if (!mesh) return
        const o = tokenWorldOffset(k, tr, ids.length)
        const x = tr.x + o.dx
        const z = tr.z + o.dz
        const far = Math.abs(mesh.position.x - x) + Math.abs(mesh.position.z - z) > 1.6
        const a = far || this.reduced ? 1 : settle
        mesh.position.x += (x - mesh.position.x) * a
        mesh.position.z += (z - mesh.position.z) * a
        mesh.position.y = TILE_H + this.springs.offset(tile)
        if (this.slam?.player === id) {
          const since = this.now - this.slam.startSec
          const pose = slamPose(since)
          mesh.position.y += pose.y
          mesh.rotation.y = pose.turn
          if (since >= STAMP_HIT) {
            this.slam = null
            this.landing = { player: id, startSec: this.now }
          }
        }
      })
    }
  }

  // ---------------------------------------------------------------- staged animation inputs

  public syncMoveAnimation(move: MoveAnimInput | null) {
    if (!move || move.seq === this.lastMoveSeq || !this.renderer) return
    this.lastMoveSeq = move.seq
    const target = this.layout.tiles[move.to]
    if (this.reduced) {
      this.hop = null
      this.displayPos.set(move.player, move.to)
      playStep(move.to, this.layout.tiles.length, 1, this.muted)
      if (move.salary) playSound('salary', this.muted)
      this.greet(move.to)
      if (this.cameraState.followMode && target)
        this.cameraState = focusCameraOn(this.cameraState, target.x * 0.8, target.z * 0.8)
      return
    }
    const path = computeHopPath(move.from, move.to, this.game.board.tiles.length, {
      direct: move.direct,
      forward: move.forward,
    })
    if (path.length === 0) {
      if (move.salary) this.paySalary()
      return
    }
    this.hop = {
      player: move.player,
      path,
      fromPos: move.from,
      startSec: this.now,
      segmentDuration: hopSegmentDurationSec(path.length),
      lastSegment: 0,
      long: move.direct,
      salary: move.salary,
    }
    this.displayPos.set(move.player, move.from)
    this.springs.kick(move.from, 1.6)
    this.returnHomeAt = null
  }

  public syncDiceRoll(roll: DiceRollInput | null) {
    if (!roll || roll.seq === this.lastRollSeq || !this.renderer) return
    this.lastRollSeq = roll.seq
    const flick = this.flick && this.now - this.flick.at < 2 ? this.flick : null
    this.flick = null
    this.held = null
    if (this.reduced) {
      this.throwSim = null
      this.restDice(roll.values)
      playSound('dice', this.muted)
      return
    }
    // Dice leave from wherever the hand (or the charge shake) left them.
    const origin = (die: THREE.Group | undefined, x: number) =>
      die && (flick || this.wasCharging)
        ? { x: die.position.x, y: die.position.y - TRAY_FLOOR, z: die.position.z }
        : { x, y: 1.4, z: TRAY_HALF_D * 0.7 }
    this.throwSim = simulateThrow({
      values: roll.values,
      power: roll.power,
      seed: roll.seq * 977 + roll.values[0] * 31 + roll.values[1],
      halfW: TRAY_HALF_W,
      halfD: TRAY_HALF_D,
      from: [origin(this.dice[0], -REST_X), origin(this.dice[1], REST_X)],
      ...(flick ? { direction: flick.dir } : {}),
    })
    this.wasCharging = false
    this.throwStart = this.now
    this.rollTotal = roll.values[0] + roll.values[1]
    this.impactsPlayed = 0
    if (this.cameraState.followMode && this.stage === 'play') {
      this.cameraRate = 6
      this.returnHomeAt = null
      this.cameraState = focusCameraOn(
        this.cameraState,
        this.zones.tray.x,
        this.zones.tray.z - 0.3,
        this.closeUp(0.55),
      )
    }
  }

  public setRollCharge(power: number) {
    const next = Math.max(0, Math.min(1, power))
    if (next > 0) this.wasCharging = true
    this.chargePower = next
  }

  public setRollReady(ready: boolean) {
    this.rollReady = ready
    if (!ready) this.held = null
  }

  /** Keeps the camera on a tile while the player decides about it. */
  public setFocusTile(tile: TileIndex | null) {
    if (tile === this.focusTile) return
    this.focusTile = tile
    if (!this.cameraState.followMode || this.stage !== 'play') return
    const tr = tile !== null ? this.layout.tiles[tile] : undefined
    if (tr) {
      this.returnHomeAt = null
      this.cameraRate = 4.5
      this.cameraState = focusCameraOn(
        this.cameraState,
        tr.x * 0.86,
        tr.z * 0.74,
        this.closeUp(0.52),
      )
    } else if (!this.hop && !this.throwSim) {
      this.returnHomeAt = this.now + 0.7
    }
  }

  // ---------------------------------------------------------------- view controls

  public toggleFollow() {
    this.cameraState = { ...this.cameraState, followMode: !this.cameraState.followMode }
    if (this.cameraState.followMode) this.home()
    this.emitSnapshot()
  }

  public toggleMode() {
    const mode: CameraMode = this.cameraState.mode === '3d' ? 'topdown' : '3d'
    this.cameraState = { ...this.cameraState, mode }
    this.cameraRate = 5
    this.home()
    this.emitSnapshot()
  }

  public zoomBy(factor: number) {
    this.cameraRate = 9
    this.cameraState = zoomCamera(this.cameraState, factor)
  }

  public resetView() {
    this.cameraState = { ...this.cameraState, mode: '3d', followMode: true }
    this.cameraRate = 5
    this.home()
    this.emitSnapshot()
  }

  private emitSnapshot(force = false) {
    const { mode, followMode } = this.cameraState
    if (!force && this.lastSnapshot.mode === mode && this.lastSnapshot.followMode === followMode)
      return
    this.lastSnapshot = { mode, followMode }
    this.callbacks.onCameraStateChange(this.lastSnapshot)
  }

  // ---------------------------------------------------------------- input

  private aim(clientX: number, clientY: number) {
    if (!this.renderer) return
    const r = this.renderer.domElement.getBoundingClientRect()
    this.ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1)
    this.raycaster.setFromCamera(this.ndc, this.camera)
  }

  private hitsTray(): boolean {
    return this.trayHit !== null && this.raycaster.intersectObject(this.trayHit, false).length > 0
  }

  private tileUnderRay(): TileIndex | null {
    const first = this.raycaster.intersectObjects(this.tileBodies, false)[0]
    const idx = first?.object.userData.tileIndex
    return typeof idx === 'number' ? idx : null
  }

  private handPoint(): THREE.Vector3 | null {
    const out = new THREE.Vector3()
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.5)
    if (!this.raycaster.ray.intersectPlane(plane, out)) return null
    return out.sub(this.tray.position)
  }

  private updateHover(x: number, y: number) {
    if (!this.renderer || this.stage !== 'play') return
    this.aim(x, y)
    const onTray = this.hitsTray()
    this.hoveredTile = onTray ? null : this.tileUnderRay()
    this.renderer.domElement.style.cursor = onTray
      ? this.rollReady
        ? 'grab'
        : 'default'
      : this.hoveredTile !== null
        ? 'pointer'
        : 'default'
  }

  private releaseDice() {
    const held = this.held
    if (!held) return
    this.held = null
    const tapped = held.travelled < 0.25
    const speed = Math.hypot(held.velocity.x, held.velocity.z)
    const power = tapped ? 0.6 : Math.max(0.2, Math.min(1, 0.22 + speed / 16))
    const [a, b] = this.dice
    if (a && b) {
      this.flick = {
        from: [a.position.clone(), b.position.clone()],
        dir: tapped || speed < 0.6 ? { x: 0, z: -1 } : { x: held.velocity.x, z: held.velocity.z },
        at: this.now,
      }
    }
    this.callbacks.onDiceThrow(power)
  }

  private bindEvents() {
    if (!this.renderer) return
    const el = this.renderer.domElement
    const down = (e: PointerEvent) => {
      if (this.stage !== 'play') return
      el.setPointerCapture(e.pointerId)
      if (e.button === 0 && this.rollReady && this.pointers.size === 0 && !this.throwSim) {
        this.aim(e.clientX, e.clientY)
        const p = this.hitsTray() ? this.handPoint() : null
        if (p) {
          this.held = {
            pointerId: e.pointerId,
            target: p,
            velocity: new THREE.Vector3(),
            lastMs: performance.now(),
            travelled: 0,
          }
          el.style.cursor = 'grabbing'
          playImpact('dice', 0.25, this.muted)
          return
        }
      }
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, button: e.button })
      if (this.pointers.size === 1) {
        this.pointerDown = { x: e.clientX, y: e.clientY, button: e.button }
        this.pointerMoved = false
      }
    }
    const move = (e: PointerEvent) => {
      if (this.held?.pointerId === e.pointerId) {
        this.aim(e.clientX, e.clientY)
        const p = this.handPoint()
        if (!p) return
        const nowMs = performance.now()
        const dt = Math.max(0.004, (nowMs - this.held.lastMs) / 1000)
        const v = p.clone().sub(this.held.target).divideScalar(dt)
        this.held.travelled += p.distanceTo(this.held.target)
        this.held.velocity.lerp(v, Math.min(1, dt * 22))
        this.held.target.copy(p)
        this.held.lastMs = nowMs
        return
      }
      const prev = this.pointers.get(e.pointerId)
      if (!prev) {
        if (e.pointerType === 'mouse') this.updateHover(e.clientX, e.clientY)
        return
      }
      const dx = e.clientX - prev.x
      const dy = e.clientY - prev.y
      this.pointers.set(e.pointerId, { ...prev, x: e.clientX, y: e.clientY })
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()]
        if (a && b) {
          const dist = Math.hypot(a.x - b.x, a.y - b.y)
          if (this.pinch !== null && dist > 10) this.zoomBy(this.pinch / dist)
          this.pinch = dist
        }
        this.pointerMoved = true
        return
      }
      if (
        this.pointerDown &&
        Math.hypot(e.clientX - this.pointerDown.x, e.clientY - this.pointerDown.y) > 6
      )
        this.pointerMoved = true
      if (!this.pointerMoved) return
      el.style.cursor = 'grabbing'
      this.cameraRate = 14
      this.returnHomeAt = null
      const { w, h } = this.viewSize()
      this.cameraState =
        prev.button === 2 || e.shiftKey
          ? orbitCamera(this.cameraState, -dx * 0.007, -dy * 0.005)
          : panCamera(this.cameraState, dx, dy, w, h)
      this.emitSnapshot()
    }
    const up = (e: PointerEvent) => {
      if (this.held?.pointerId === e.pointerId) {
        // A paused hand is a drop, not a flick.
        if (performance.now() - this.held.lastMs > 90) this.held.velocity.set(0, 0, 0)
        if (e.type === 'pointercancel') this.held = null
        else this.releaseDice()
        el.style.cursor = 'default'
        return
      }
      this.pointers.delete(e.pointerId)
      if (this.pointers.size < 2) this.pinch = null
      if (this.pointers.size > 0) return
      if (this.pointerDown && !this.pointerMoved && this.pointerDown.button === 0) {
        this.aim(e.clientX, e.clientY)
        if (!this.hitsTray()) {
          const idx = this.tileUnderRay()
          if (idx !== null) {
            this.springs.kick(idx, -1.2)
            this.callbacks.onSelectTile(idx)
          }
        }
      }
      this.pointerDown = null
      el.style.cursor = 'default'
    }
    const leave = () => {
      this.hoveredTile = null
    }
    const wheel = (e: WheelEvent) => {
      if (this.stage !== 'play') return
      e.preventDefault()
      this.returnHomeAt = null
      this.zoomBy(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.0022))
    }
    const menu = (e: MouseEvent) => e.preventDefault()
    const keydown = (e: KeyboardEvent) => {
      if (this.stage !== 'play' || isInputFocused() || e.ctrlKey || e.metaKey || e.altKey) return
      const key = e.key.toLowerCase()
      if (key === 'v') this.toggleMode()
      else if (key === 'r' || key === 'c') this.resetView()
      else if (key === '+' || key === '=') this.zoomBy(0.86)
      else if (key === '-') this.zoomBy(1.16)
      else this.keys.add(key)
    }
    const keyup = (e: KeyboardEvent) => this.keys.delete(e.key.toLowerCase())
    const blur = () => this.keys.clear()

    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    el.addEventListener('pointerleave', leave)
    el.addEventListener('wheel', wheel, { passive: false })
    el.addEventListener('contextmenu', menu)
    window.addEventListener('keydown', keydown)
    window.addEventListener('keyup', keyup)
    window.addEventListener('blur', blur)
    this.resizeObserver = new ResizeObserver(() => {
      if (this.disposed) return
      this.applyInsets()
      if (this.cameraState.followMode) this.home()
    })
    this.resizeObserver.observe(this.container)
    this.cleanupListeners = () => {
      window.removeEventListener('keydown', keydown)
      window.removeEventListener('keyup', keyup)
      window.removeEventListener('blur', blur)
    }
  }

  // ---------------------------------------------------------------- frame

  private frameDt = 0
  private frameCount = 0
  private firstFrameMs: number | null = null
  private reportedSlow = false
  private readonly governor = new FrameGovernor()

  private tick = (ms: number) => {
    if (this.disposed || !this.renderer) return
    const dt = Math.min(0.08, Math.max(0, (ms - this.lastFrameMs) / 1000))
    this.watchFrameRate(ms, ms - this.lastFrameMs)
    this.lastFrameMs = ms
    this.frameDt = dt
    this.now = (ms - this.clockStart) / 1000
    const reduced = this.reduced

    this.panWithKeys(dt)
    this.springs.step(dt)
    this.updateTiles(dt)
    this.placePawns()
    this.updateHop()
    this.updateLanding()
    this.updateDrops()
    this.updateDice(dt)
    this.updateRing()
    this.updateCoins()
    this.updateLabels()
    this.updateCelebration()
    // The cover waits for the pawn: a flight to jail ends before anything lands on it.
    for (const p of this.game.state.players)
      if (this.hop?.player !== p.id && p.status === 'active') {
        const at = this.pawns.get(p.id)?.position
        if (at) this.fx.setJailed(p.id, p.inJail && this.stage === 'play', !this.reduced, at)
      }
    this.fx.update(this.now, (id) => this.pawns.get(id))
    this.city?.update(this.now, reduced)
    this.envHandle?.update(this.now, reduced)
    this.updateCamera(dt)
    const { shadowEvery } = this.quality
    this.frameCount += 1
    this.renderer.shadowMap.autoUpdate = shadowEvery === 1
    if (this.frameCount % shadowEvery === 0) this.renderer.shadowMap.needsUpdate = true
    this.renderer.render(this.scene, this.camera)
    this.rafId = requestAnimationFrame(this.tick)
  }

  private panWithKeys(dt: number) {
    const on = (...k: string[]) => (k.some((x) => this.keys.has(x)) ? 1 : 0)
    const kx = on('a', 'arrowleft') - on('d', 'arrowright')
    const ky = on('w', 'arrowup') - on('s', 'arrowdown')
    if (kx === 0 && ky === 0) return
    const { w, h } = this.viewSize()
    this.returnHomeAt = null
    this.cameraState = panCamera(this.cameraState, kx * 620 * dt, ky * 620 * dt, w, h)
    this.emitSnapshot()
  }

  private updateTiles(dt: number) {
    this.tileBodies.forEach((body, i) => {
      const y = this.springs.offset(i)
      body.position.y = TILE_H / 2 + y
      const piece = this.pieces.get(i)
      if (piece) piece.group.position.y = y
      const f = this.flash[i] ?? 0
      if (f > 0) {
        const next = Math.max(0, f - dt * 1.1)
        this.flash[i] = next
        const mat = this.tileFaces[i]?.material
        if (mat) mat.emissiveIntensity = next * next * 0.75
      }
    })
    const tr = this.hoveredTile !== null ? this.layout.tiles[this.hoveredTile] : undefined
    if (this.hover) {
      this.hover.visible = tr !== undefined
      if (tr) {
        this.hover.position.set(tr.x, TILE_H + 0.008 + this.springs.offset(tr.index), tr.z)
        this.hover.scale.set(tr.width - 0.08, tr.depth - 0.08, 1)
      }
    }
  }

  private paySalary() {
    const at = this.tileSpot(0)
    if (at) this.fx.envelope(at)
    playSound('salary', this.muted, this.pan(at?.x ?? 0))
  }

  private updateHop() {
    const hop = this.hop
    if (!hop) return
    const mesh = this.pawns.get(hop.player)
    const elapsed = this.now - hop.startSec
    const seg = Math.floor(elapsed / hop.segmentDuration)
    for (let s = hop.lastSegment; s < Math.min(seg, hop.path.length); s += 1) {
      const tile = hop.path[s]
      if (tile === undefined) continue
      const last = s === hop.path.length - 1
      this.springs.kick(tile, last ? -3.4 : -1.5)
      const pan = this.pan(this.layout.tiles[tile]?.x ?? 0)
      playImpact('pawn', last ? 0.7 : 0.25, this.muted, pan)
      playStep(tile, this.layout.tiles.length, last ? 1 : 0.4, this.muted, pan)
      if (tile === 0 && hop.salary) this.paySalary()
    }
    hop.lastSegment = Math.max(hop.lastSegment, seg)

    if (seg >= hop.path.length) {
      const last = hop.path.at(-1) ?? hop.fromPos
      const tr = this.layout.tiles[last]
      this.displayPos.set(hop.player, last)
      this.landing = { player: hop.player, startSec: this.now }
      this.greet(last)
      this.hop = null
      if (tr && this.dust) {
        this.dustStart = this.now
        this.dust.position.set(tr.x, TILE_H + 0.02, tr.z)
      }
      if (tr && this.cameraState.followMode) {
        this.cameraRate = 4.5
        this.cameraState = focusCameraOn(
          this.cameraState,
          tr.x * 0.86,
          tr.z * 0.86,
          this.closeUp(0.52),
        )
        this.returnHomeAt = this.now + 1.5
      }
      return
    }
    const a = this.layout.tiles[seg === 0 ? hop.fromPos : (hop.path[seg - 1] ?? hop.fromPos)]
    const b = this.layout.tiles[hop.path[seg] ?? hop.fromPos]
    if (!mesh || !a || !b) return
    const pose = hopPose(elapsed / hop.segmentDuration - seg, hop.long)
    const x = a.x + (b.x - a.x) * pose.travel
    const z = a.z + (b.z - a.z) * pose.travel
    mesh.position.set(x, TILE_H + pose.y, z)
    const wide = 1 / Math.sqrt(pose.squash)
    mesh.scale.set(PAWN_SCALE * wide, PAWN_SCALE * pose.squash, PAWN_SCALE * wide)
    const lean = Math.sin(pose.travel * Math.PI) * 0.22
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1
    mesh.rotation.set(((b.z - a.z) / len) * lean, 0, (-(b.x - a.x) / len) * lean)
    if (this.cameraState.followMode) {
      this.cameraRate = 5
      this.cameraState = focusCameraOn(this.cameraState, x * 0.84, z * 0.72, this.closeUp(0.6))
    }
  }

  private updateLanding() {
    if (this.landing) {
      const mesh = this.pawns.get(this.landing.player)
      const u = (this.now - this.landing.startSec) / 0.5
      if (!mesh || u >= 1 || this.hop) {
        if (mesh && !this.hop) {
          mesh.scale.setScalar(PAWN_SCALE)
          mesh.rotation.set(0, 0, 0)
        }
        this.landing = null
      } else {
        const s = 1 - Math.exp(-u * 5) * Math.cos(u * 17) * 0.3
        const wide = 1 / Math.sqrt(s)
        mesh.scale.set(PAWN_SCALE * wide, PAWN_SCALE * s, PAWN_SCALE * wide)
        mesh.rotation.set(0, 0, 0)
      }
    }
    if (this.dust) {
      const u = (this.now - this.dustStart) / 0.55
      this.dust.visible = u < 1 && !this.reduced
      if (this.dust.visible) {
        this.dust.scale.setScalar(0.3 + (1 - (1 - u) ** 3) * 0.95)
        this.dust.material.opacity = (1 - u) * 0.6
      }
    }
  }

  private updateDrops() {
    if (this.drops.length === 0) return
    for (const d of this.drops) {
      const u = (this.now - d.startSec) / d.duration
      const isPawn = d.obj.parent === this.scene
      const base = isPawn ? TILE_H + this.springs.offset(d.tile) : TILE_H
      d.obj.visible = u >= 0
      d.obj.position.y = base + dropBounce(u) * d.height
      if (!d.landed && u >= 0.364) {
        d.landed = true
        this.springs.kick(d.tile, -2.4)
        playImpact('house', isPawn ? 0.4 : 0.8, this.muted)
      }
    }
    this.drops = this.drops.filter((d) => this.now - d.startSec < d.duration)
  }

  private updateDice(dt: number) {
    const [a, b] = this.dice
    if (!a || !b) return
    const floorY = TRAY_FLOOR + DIE_SIZE / 2
    if (this.held) {
      const follow = 1 - Math.exp(-18 * dt)
      const speed = Math.hypot(this.held.velocity.x, this.held.velocity.z)
      this.dice.forEach((die, i) => {
        const side = i === 0 ? -0.46 : 0.46
        const tx = this.held ? this.held.target.x + side : side
        const tz = this.held ? this.held.target.z + (i === 0 ? 0.06 : -0.06) : 0
        die.position.x += (Math.max(-4, Math.min(4, tx)) - die.position.x) * follow
        die.position.z += (Math.max(-4, Math.min(3, tz)) - die.position.z) * follow
        die.position.y +=
          (1.5 + Math.sin(this.now * 23 + i * 2) * Math.min(0.14, speed * 0.012) - die.position.y) *
          follow
        die.rotateX((0.9 + speed * 0.5) * dt * (i === 0 ? 1 : -1))
        die.rotateZ((0.7 + speed * 0.4) * dt)
      })
      // The hand slows down when the pointer stops reporting movement.
      this.held.velocity.multiplyScalar(Math.exp(-3 * dt))
      return
    }
    if (this.chargePower > 0) {
      const p = this.chargePower
      this.dice.forEach((die, i) => {
        const k = 1 - Math.exp(-20 * dt)
        const tx = (i === 0 ? -0.5 : 0.5) + Math.sin(this.now * (27 + i * 5)) * (0.06 + p * 0.16)
        const tz = 0.7 + Math.cos(this.now * (24 + i * 4)) * (0.05 + p * 0.14)
        die.position.x += (tx - die.position.x) * k
        die.position.z += (tz - die.position.z) * k
        die.position.y += (floorY + 0.55 + p * 0.75 - die.position.y) * k
        die.rotateX(dt * (4 + p * 18))
        die.rotateZ(dt * (3 + p * 13))
      })
      return
    }
    if (this.throwSim) {
      const tt = this.now - this.throwStart
      const s = sampleThrow(this.throwSim, tt)
      this.dice.forEach((die, i) => {
        const d = s.dice[i as 0 | 1]
        die.position.set(d.position.x, TRAY_FLOOR + d.position.y, d.position.z)
        die.quaternion.copy(d.quaternion)
      })
      while (this.impactsPlayed < this.throwSim.impacts.length) {
        const hit = this.throwSim.impacts[this.impactsPlayed]
        if (!hit || hit.time > tt) break
        this.impactsPlayed += 1
        playImpact(
          'dice',
          hit.strength,
          this.muted,
          this.pan(this.dice[this.impactsPlayed % 2]?.position.x ?? 0),
        )
      }
      if (s.settled) {
        this.throwSim = null
        // Front half of the tray: clear of the city sign behind it.
        const spot = this.tray.position.clone()
        spot.z += 0.9
        this.floatLabel(String(this.rollTotal), '#FFC21A', spot, 3, 0.25)
      }
      return
    }
    // Released but never rolled (rejected command, lost peer): set them back down.
    if (a.position.y > floorY + 0.02 && (!this.flick || this.now - this.flick.at > 1.5)) {
      this.flick = null
      this.wasCharging = false
      this.restDice([5, 2])
    }
  }

  private updateRing() {
    const beat = 0.5 + Math.sin(this.now * 3.6) * 0.5
    if (this.trayGlow) {
      const target = this.rollReady && !this.held && !this.throwSim ? 0.1 + beat * 0.16 : 0
      this.trayGlow.material.opacity += (target - this.trayGlow.material.opacity) * 0.15
    }
    if (!this.ring) return
    const p = this.game.state.players[this.game.state.turn.player]
    const pawn = p && p.status === 'active' ? this.pawns.get(p.id) : undefined
    const show = this.stage === 'play' && this.game.state.winner === null && pawn?.visible === true
    this.ring.visible = show
    if (!show || !pawn || !p) return
    const tile = this.displayPos.get(p.id) ?? p.pos
    this.ring.material.color.set(p.color)
    this.ring.position.set(
      pawn.position.x,
      TILE_H + 0.012 + this.springs.offset(tile),
      pawn.position.z,
    )
    this.ring.scale.setScalar(this.reduced ? 1.05 : 1 + beat * 0.16)
    this.ring.material.opacity = this.reduced ? 0.9 : 1 - beat * 0.45
  }

  private updateCoins() {
    if (!this.coinMesh) return
    let n = 0
    let clinked = false
    for (const c of this.coins) {
      const u = (this.now - c.startSec) / c.duration
      if (u < 0) continue
      if (u >= 1) {
        if (!c.done) {
          c.done = true
          if (!clinked) playImpact('coin', 0.5, this.muted, this.pan(c.to.x))
          clinked = true
        }
        continue
      }
      const e = u * u * (3 - 2 * u)
      this.dummy.position.lerpVectors(c.from, c.to, e)
      this.dummy.position.y += 4 * c.arc * u * (1 - u)
      this.dummy.rotation.set(u * c.spin, c.spin, u * c.spin * 0.6)
      this.dummy.scale.setScalar(Math.min(1, u * 8, (1 - u) * 8))
      this.dummy.updateMatrix()
      this.coinMesh.setMatrixAt(n, this.dummy.matrix)
      n += 1
    }
    this.coinMesh.count = n
    if (n > 0) this.coinMesh.instanceMatrix.needsUpdate = true
    this.coins = this.coins.filter((c) => this.now - c.startSec < c.duration)
  }

  private updateLabels() {
    if (this.labels.length === 0) return
    const size = this.cameraState.distance * 0.085
    this.labels = this.labels.filter((l) => {
      const u = (this.now - l.startSec) / 1.7
      if (u >= 1) {
        this.scene.remove(l.sprite)
        l.sprite.material.map?.dispose()
        l.sprite.material.dispose()
        return false
      }
      const rise = this.reduced ? 1 : 1 - (1 - Math.min(1, u * 1.6)) ** 3
      l.sprite.position.set(l.origin.x, l.origin.y + 0.7 + rise * l.rise, l.origin.z)
      const pop = this.reduced ? 1 : Math.min(1, u * 9) * (1 + Math.max(0, 0.18 - u) * 1.2)
      const s = size * pop * l.scale
      l.sprite.scale.set(s, s * 0.3125, 1)
      l.sprite.material.opacity = u > 0.72 ? (1 - u) / 0.28 : 1
      return true
    })
  }

  /** Winner's shower: one burst from every side of the board in turn, then a last one in the middle. */
  private updateCelebration() {
    if (this.petalRain < 0) return
    const beat = Math.floor((this.now - this.petalRain) / 0.28)
    if (beat <= this.petalBeat) return
    this.petalBeat = beat
    const corners = this.layout.tiles.filter((x) => x.corner)
    const c = corners[beat % Math.max(1, corners.length)]
    if (beat < 8 && c) this.fx.burst(new THREE.Vector3(c.x, 0.5, c.z), 20, 1.9, 2.2)
    else {
      this.fx.burst(new THREE.Vector3(0, 0.8, 0), 200, 2.6, 4.2)
      this.petalRain = -1
      this.petalBeat = -1
    }
  }

  /** Stereo position of something on the table. */
  private pan(x: number): number {
    return (x / this.layout.boardHalfWidth) * 0.6
  }

  /** Beside the pawn on the end of the tile the camera can see past it. */
  private inkSpot(tr: BoardLayout['tiles'][number]): THREE.Vector3 {
    const at = new THREE.Vector3(tr.x, TILE_H + 0.02, tr.z)
    if (tr.side === 'left') at.x += 0.5
    else if (tr.side === 'right') at.x -= 0.5
    else at.z += 0.5
    return at
  }

  private tileSpot(tile: TileIndex): THREE.Vector3 | null {
    const tr = this.layout.tiles[tile]
    return tr ? new THREE.Vector3(tr.x, TILE_H + 0.02, tr.z) : null
  }

  /** What the tile itself says when somebody stops on it. */
  private greet(tile: TileIndex) {
    const def = this.game.board.tiles[tile]
    const at = this.tileSpot(tile)
    if (!def || !at) return
    if (def.kind === 'rail') playSound('rail', this.muted, this.pan(at.x))
    else if (def.kind === 'utility') playSound('power', this.muted, this.pan(at.x))
    else if (def.kind === 'event' && !this.reduced) this.fx.burst(at, 14, 0.9, 0.7)
  }

  private updateCamera(dt: number) {
    if (this.stage === 'attract' && !this.reduced) {
      this.cameraState = {
        ...this.cameraState,
        desiredAzimuth: Math.sin(this.now * 0.09) * 0.5,
      }
    }
    if (
      this.returnHomeAt !== null &&
      this.now >= this.returnHomeAt &&
      this.focusTile === null &&
      !this.hop &&
      !this.throwSim
    ) {
      this.returnHomeAt = null
      if (this.cameraState.followMode) {
        this.cameraRate = 3.6
        this.home()
      }
    }
    this.cameraState = stepCamera(this.cameraState, dt, this.reduced, this.cameraRate)
    const s = this.cameraState
    const pos = cameraWorldPosition(s)
    this.camera.position.set(pos.x, pos.y, pos.z + s.framingZ)
    this.camera.lookAt(s.targetX, 0, s.targetZ + s.framingZ)
  }

  public dispose() {
    this.disposed = true
    if (this.rafId !== null) cancelAnimationFrame(this.rafId)
    this.resizeObserver?.disconnect()
    this.cleanupListeners()
    this.envHandle?.dispose()
    this.city?.dispose()
    this.coinMesh?.dispose()
    // Pawn and house geometries are module-level caches shared with the next mount.
    for (const mesh of this.pawns.values()) this.scene.remove(mesh)
    for (const { group } of this.pieces.values()) this.scene.remove(group)
    for (const mesh of this.pawns.values())
      for (const m of (mesh.userData.materials as THREE.Material[] | undefined) ?? []) m.dispose()
    disposeTree(this.scene)
    this.scene.environment?.dispose()
    if (this.renderer) {
      this.renderer.dispose()
      this.renderer.domElement.remove()
      this.renderer = null
    }
  }
}
