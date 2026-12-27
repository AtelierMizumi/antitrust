import type { Game, PlayerId, TileIndex } from '@antitrust/engine'
import * as THREE from 'three'
import { type EnvironmentId, getEnvironmentTheme } from '../game/environments'
import { formatMoney } from '../game/money'
import { playSound } from '../game/sound'
import { computeHopPath, hopSegmentDurationSec } from '../game/tokenPath'
import type { Lang } from '../i18n'
import { pickText, t } from '../i18n'
import {
  type BoardLayout,
  buildBoardLayout,
  houseWorldPositions,
  TILE_H,
  tokenWorldOffset,
} from './boardLayout'
import {
  type CameraMode,
  type CameraState,
  cameraWorldPosition,
  createCameraState,
  focusCameraOn,
  orbitCamera,
  panCamera,
  resetCamera,
  setCameraMode,
  stepCamera,
  zoomCamera,
} from './cameraRig'
import {
  createDiceThrow,
  DIE_SIZE,
  type DiceThrowState,
  dieTargetRotation,
  sampleDiceThrow,
} from './dicePhysics'
import { buildEnvironment3d, type Environment3dHandle } from './environment3d'
import { createHotelMesh, createHouseMesh, createPawnMesh } from './pawnMeshes'
import {
  createCardDeckTexture,
  createDiceMaterials,
  createFeltCenterTexture,
  createTileTexture,
  createWoodTexture,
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
  seq: number
}

export interface DiceRollInput {
  values: [number, number]
  power: number
  seq: number
}

export interface TabletopCallbacks {
  onSelectTile: (tileIndex: TileIndex) => void
  onDiceTrayClick: () => void
  onCameraStateChange: (snapshot: TabletopCameraSnapshot) => void
  onWebGLUnavailable: () => void
}

interface HopAnim {
  player: PlayerId
  path: TileIndex[]
  fromPos: TileIndex
  segmentStartSec: number
  segmentDuration: number
  lastHopIndex: number
}

const TRAY_HALF_W = 2.45
const TRAY_HALF_D = 1.45

function isInputFocused(): boolean {
  const el = document.activeElement
  if (!el) return false
  const tag = el.tagName
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    (el as HTMLElement).isContentEditable
  )
}

export class TabletopEngine {
  private readonly container: HTMLElement
  private readonly callbacks: TabletopCallbacks
  private renderer: THREE.WebGLRenderer | null = null
  private scene: THREE.Scene
  private camera: THREE.PerspectiveCamera
  private layout: BoardLayout
  private cameraState: CameraState
  private lastSnapshot: TabletopCameraSnapshot
  private envHandle: Environment3dHandle | null = null
  private lightsGroup = new THREE.Group()
  private railMat: THREE.MeshStandardMaterial | null = null
  private trayWoodMat: THREE.MeshStandardMaterial | null = null
  private turnRingMesh: THREE.Mesh | null = null
  private resizeObserver: ResizeObserver | null = null
  private rafId: number | null = null
  private clockStart = performance.now()
  private lastFrameMs = performance.now()
  private disposed = false

  private maxAnisotropy = 4
  private woodTex: THREE.CanvasTexture | null = null
  private feltMesh: THREE.Mesh | null = null
  private feltTex: THREE.CanvasTexture | null = null
  private feltCacheKey = ''

  private tileMeshes: THREE.Mesh[] = []
  private tileCacheKeys: string[] = []
  private hoverRing: THREE.Mesh | null = null
  private hoveredTile: TileIndex | null = null

  private housesGroup = new THREE.Group()
  private housesCacheKey = ''
  private pawns = new Map<PlayerId, THREE.Group>()
  private displayPos = new Map<PlayerId, TileIndex>()
  private activeHop: HopAnim | null = null

  private diceTrayGroup = new THREE.Group()
  private diceTrayHitMesh: THREE.Mesh | null = null
  private dieMeshes: [THREE.Mesh, THREE.Mesh] | null = null
  private diceThrow: DiceThrowState | null = null
  private diceThrowStartSec = 0
  private diceBouncesPlayed = new Set<number>()
  private rollChargePower = 0
  private lastMoveSeq = -1
  private lastRollSeq = -1

  private game: Game
  private lang: Lang
  private environment: EnvironmentId
  private muted = false

  private activePointers = new Map<number, { x: number; y: number; button: number }>()
  private pointerDownPos: { x: number; y: number; time: number; button: number } | null = null
  private pointerMoved = false
  private prevPinchDist: number | null = null
  private pressedKeys = new Set<string>()
  private raycaster = new THREE.Raycaster()
  private ndc = new THREE.Vector2()

  constructor(options: {
    container: HTMLElement
    game: Game
    lang: Lang
    environment: EnvironmentId
    muted: boolean
    callbacks: TabletopCallbacks
  }) {
    this.container = options.container
    this.game = options.game
    this.lang = options.lang
    this.environment = options.environment
    this.muted = options.muted
    this.callbacks = options.callbacks

    const theme = getEnvironmentTheme(this.environment)
    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color(theme.skyHex)
    this.scene.fog = new THREE.Fog(theme.fogHex, theme.fogNear, theme.fogFar)
    this.scene.add(this.lightsGroup)

    this.layout = buildBoardLayout(this.game.board.tiles.length)
    const width = Math.max(1, options.container.clientWidth)
    const height = Math.max(1, options.container.clientHeight)
    const aspect = width / height

    this.camera = new THREE.PerspectiveCamera(42, aspect, 0.2, 120)
    this.cameraState = createCameraState(this.layout, aspect)
    this.lastSnapshot = { mode: this.cameraState.mode, followMode: this.cameraState.followMode }

    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
      })
    } catch {
      this.callbacks.onWebGLUnavailable()
      return
    }

    const renderer = this.renderer
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setSize(width, height)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    renderer.domElement.style.display = 'block'
    renderer.domElement.style.width = '100%'
    renderer.domElement.style.height = '100%'
    renderer.domElement.style.touchAction = 'none'
    renderer.domElement.style.cursor = 'grab'
    options.container.appendChild(renderer.domElement)

    this.maxAnisotropy = renderer.capabilities.getMaxAnisotropy()
    this.rebuildLights(this.environment)
    this.buildSceneContent()
    this.syncGame(this.game, this.lang, this.muted)
    this.applyCameraTransform()
    this.bindEvents()
    this.emitCameraSnapshot(true)

    // Re-render tile textures once bundled web fonts finish loading so Vietnamese diacritics shine.
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (this.disposed) return
        this.tileCacheKeys = this.tileCacheKeys.map(() => '')
        this.feltCacheKey = ''
        this.syncTiles()
        this.syncFeltCenter()
      })
    }

    this.lastFrameMs = performance.now()
    this.rafId = requestAnimationFrame(this.tick)
  }

  private isReducedMotion(): boolean {
    return (
      typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    )
  }

  private rebuildLights(env: EnvironmentId) {
    while (this.lightsGroup.children.length > 0) {
      const child = this.lightsGroup.children.pop()
      if (child && 'dispose' in child && typeof child.dispose === 'function') {
        ;(child as { dispose: () => void }).dispose()
      }
    }

    const theme = getEnvironmentTheme(env)
    const hemi = new THREE.HemisphereLight(
      theme.lightHemiSky,
      theme.lightHemiGround,
      theme.lightHemiIntensity,
    )
    this.lightsGroup.add(hemi)

    const sun = new THREE.DirectionalLight(theme.lightKey, theme.lightKeyIntensity)
    const span = Math.max(this.layout.boardHalfWidth, this.layout.boardHalfDepth) + 6
    sun.position.set(theme.lightKeyPos[0], theme.lightKeyPos[1], theme.lightKeyPos[2])
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    sun.shadow.camera.near = 4
    sun.shadow.camera.far = 64
    sun.shadow.camera.left = -span
    sun.shadow.camera.right = span
    sun.shadow.camera.top = span
    sun.shadow.camera.bottom = -span
    sun.shadow.bias = -0.0005
    this.lightsGroup.add(sun)

    const fill = new THREE.DirectionalLight(theme.lightFill, theme.lightFillIntensity)
    fill.position.set(-16, 12, -10)
    this.lightsGroup.add(fill)

    if (env === 'cafe-evening') {
      const warmA = new THREE.PointLight('#FFB35A', 1.8, 24, 1.4)
      warmA.position.set(-this.layout.tableHalfWidth - 1.2, 3.2, -this.layout.tableHalfDepth - 1.0)
      const warmB = new THREE.PointLight('#FFA54C', 1.8, 24, 1.4)
      warmB.position.set(this.layout.tableHalfWidth + 1.2, 3.2, this.layout.tableHalfDepth + 1.0)
      this.lightsGroup.add(warmA, warmB)
    } else if (env === 'rooftop-sunset') {
      const duskGlow = new THREE.PointLight('#FFC97A', 1.5, 28, 1.4)
      duskGlow.position.set(0, 3.8, -this.layout.tableHalfDepth - 2.0)
      const sideGlow = new THREE.PointLight('#FF9D6B', 1.2, 22, 1.5)
      sideGlow.position.set(this.layout.tableHalfWidth + 1.4, 3.1, this.layout.tableHalfDepth)
      this.lightsGroup.add(duskGlow, sideGlow)
    }
  }

  private buildSceneContent() {
    const theme = getEnvironmentTheme(this.environment)
    this.woodTex = createWoodTexture(theme.woodBase, theme.woodGrain, this.maxAnisotropy)
    this.envHandle = buildEnvironment3d(this.layout, this.environment, this.woodTex)
    this.scene.add(this.envHandle.group)

    // Classic Felt center surface
    const feltGeo = new THREE.PlaneGeometry(
      this.layout.innerHalfWidth * 2,
      this.layout.innerHalfDepth * 2,
    )
    const feltMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      roughness: 0.9,
      metalness: 0.02,
    })
    this.feltMesh = new THREE.Mesh(feltGeo, feltMat)
    this.feltMesh.rotation.x = -Math.PI / 2
    this.feltMesh.position.y = 0.01
    this.feltMesh.receiveShadow = true
    this.scene.add(this.feltMesh)

    // Raised carved oak perimeter rail around the board
    this.railMat = new THREE.MeshStandardMaterial({
      map: this.woodTex,
      roughness: 0.55,
      metalness: 0.05,
    })
    const railMat = this.railMat
    const railW = 0.42
    const railH = 0.34
    const bw = this.layout.boardHalfWidth
    const bd = this.layout.boardHalfDepth
    const horizRail = new THREE.BoxGeometry(bw * 2 + railW * 2, railH, railW)
    const vertRail = new THREE.BoxGeometry(railW, railH, bd * 2)

    const north = new THREE.Mesh(horizRail, railMat)
    north.position.set(0, railH / 2 - 0.04, -bd - railW / 2)
    north.castShadow = true
    north.receiveShadow = true
    const south = north.clone()
    south.position.z = bd + railW / 2
    const west = new THREE.Mesh(vertRail, railMat)
    west.position.set(-bw - railW / 2, railH / 2 - 0.04, 0)
    west.castShadow = true
    west.receiveShadow = true
    const east = west.clone()
    east.position.x = bw + railW / 2
    this.scene.add(north, south, west, east)

    // Tile meshes
    this.tileMeshes = []
    this.tileCacheKeys = []
    const sideMat = new THREE.MeshStandardMaterial({ color: '#E3D4B8', roughness: 0.78 })
    for (const tr of this.layout.tiles) {
      const geo = new THREE.BoxGeometry(tr.width - 0.04, TILE_H, tr.depth - 0.04)
      const topMat = new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.72 })
      const materials = [sideMat, sideMat, topMat, sideMat, sideMat, sideMat]
      const mesh = new THREE.Mesh(geo, materials)
      mesh.position.set(tr.x, TILE_H / 2 - 0.01, tr.z)
      mesh.receiveShadow = true
      mesh.castShadow = false
      mesh.userData.tileIndex = tr.index
      this.tileMeshes.push(mesh)
      this.tileCacheKeys.push('')
      this.scene.add(mesh)
    }

    // Subtle coral selection/hover highlight ring
    this.hoverRing = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        color: '#FF7A3D',
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
      }),
    )
    this.hoverRing.rotation.x = -Math.PI / 2
    this.hoverRing.position.y = TILE_H + 0.008
    this.hoverRing.visible = false
    this.scene.add(this.hoverRing)

    // Physical card stacks resting on the Classic Felt mat
    this.buildCardStacks()

    // Carved wooden center dice tray + 2 physical dice
    this.buildDiceTray()

    // Active-turn pulsing halo ring beneath the current turn player's pawn
    this.turnRingMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.46, 28),
      new THREE.MeshBasicMaterial({
        color: '#FF7A3D',
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    )
    this.turnRingMesh.rotation.x = -Math.PI / 2
    this.turnRingMesh.position.y = TILE_H + 0.022
    this.turnRingMesh.visible = false
    this.scene.add(this.turnRingMesh)

    // Houses container
    this.scene.add(this.housesGroup)
  }

  private buildCardStacks() {
    const stackGeo = new THREE.BoxGeometry(1.2, 0.22, 1.7)
    const sideMat = new THREE.MeshStandardMaterial({ color: '#F6EFE2', roughness: 0.7 })

    // Place card stacks cleanly in the outer corners of the felt mat, well clear of the dice tray.
    const offsetX = Math.max(3.45, this.layout.innerHalfWidth * 0.67)
    const offsetZ = Math.max(3.05, this.layout.innerHalfDepth * 0.59)

    const luckTop = new THREE.MeshStandardMaterial({
      map: createCardDeckTexture('?', '#FF7A3D', this.maxAnisotropy),
      roughness: 0.48,
    })
    const luckStack = new THREE.Mesh(stackGeo, [
      sideMat,
      sideMat,
      luckTop,
      sideMat,
      sideMat,
      sideMat,
    ])
    luckStack.position.set(-offsetX, 0.12, -offsetZ)
    luckStack.rotation.y = -0.24
    luckStack.castShadow = true
    luckStack.receiveShadow = true
    this.scene.add(luckStack)

    const marketTop = new THREE.MeshStandardMaterial({
      map: createCardDeckTexture('!', '#2B4A3E', this.maxAnisotropy),
      roughness: 0.48,
    })
    const marketStack = new THREE.Mesh(stackGeo, [
      sideMat,
      sideMat,
      marketTop,
      sideMat,
      sideMat,
      sideMat,
    ])
    marketStack.position.set(offsetX, 0.12, offsetZ)
    marketStack.rotation.y = 0.22
    marketStack.castShadow = true
    marketStack.receiveShadow = true
    this.scene.add(marketStack)
  }

  private buildDiceTray() {
    this.diceTrayGroup = new THREE.Group()
    this.diceTrayGroup.position.set(0, 0.02, 0.15)

    this.trayWoodMat = new THREE.MeshStandardMaterial({
      map: this.woodTex,
      roughness: 0.48,
      metalness: 0.05,
    })
    const trayWoodMat = this.trayWoodMat
    const cushionMat = new THREE.MeshStandardMaterial({
      color: '#1C332A',
      roughness: 0.96,
    })

    const base = new THREE.Mesh(
      new THREE.BoxGeometry(TRAY_HALF_W * 2, 0.1, TRAY_HALF_D * 2),
      cushionMat,
    )
    base.position.y = 0.05
    base.receiveShadow = true
    this.diceTrayGroup.add(base)

    const wallThick = 0.22
    const wallH = 0.34
    const hWallGeo = new THREE.BoxGeometry(TRAY_HALF_W * 2 + wallThick * 2, wallH, wallThick)
    const vWallGeo = new THREE.BoxGeometry(wallThick, wallH, TRAY_HALF_D * 2)

    const n = new THREE.Mesh(hWallGeo, trayWoodMat)
    n.position.set(0, wallH / 2, -TRAY_HALF_D - wallThick / 2)
    n.castShadow = true
    n.receiveShadow = true
    const s = n.clone()
    s.position.z = TRAY_HALF_D + wallThick / 2
    const w = new THREE.Mesh(vWallGeo, trayWoodMat)
    w.position.set(-TRAY_HALF_W - wallThick / 2, wallH / 2, 0)
    w.castShadow = true
    w.receiveShadow = true
    const e = w.clone()
    e.position.x = TRAY_HALF_W + wallThick / 2
    this.diceTrayGroup.add(n, s, w, e)

    // Invisible click target covering the dice tray opening
    this.diceTrayHitMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(TRAY_HALF_W * 2, TRAY_HALF_D * 2),
      new THREE.MeshBasicMaterial({ visible: false }),
    )
    this.diceTrayHitMesh.rotation.x = -Math.PI / 2
    this.diceTrayHitMesh.position.y = 0.25
    this.diceTrayGroup.add(this.diceTrayHitMesh)

    const dieGeo = new THREE.BoxGeometry(DIE_SIZE, DIE_SIZE, DIE_SIZE)
    const dieMats = createDiceMaterials(this.maxAnisotropy)
    const d0 = new THREE.Mesh(dieGeo, dieMats)
    const d1 = new THREE.Mesh(dieGeo, dieMats)
    d0.castShadow = true
    d1.castShadow = true
    d0.receiveShadow = true
    d1.receiveShadow = true

    const r0 = dieTargetRotation(2)
    const r1 = dieTargetRotation(5)
    d0.position.set(-0.72, 0.1 + DIE_SIZE / 2, 0)
    d0.rotation.set(r0.x, -0.18, r0.z)
    d1.position.set(0.72, 0.1 + DIE_SIZE / 2, 0)
    d1.rotation.set(r1.x, 0.22, r1.z)

    this.diceTrayGroup.add(d0, d1)
    this.dieMeshes = [d0, d1]
    this.scene.add(this.diceTrayGroup)
  }

  public setEnvironment(env: EnvironmentId) {
    if (!this.renderer || this.environment === env) return
    this.environment = env
    const theme = getEnvironmentTheme(env)

    if (this.envHandle) {
      this.scene.remove(this.envHandle.group)
      this.envHandle.dispose()
      this.envHandle = null
    }

    const oldWood = this.woodTex
    const nextWood = createWoodTexture(theme.woodBase, theme.woodGrain, this.maxAnisotropy)
    this.woodTex = nextWood
    if (this.railMat) {
      this.railMat.map = nextWood
      this.railMat.needsUpdate = true
    }
    if (this.trayWoodMat) {
      this.trayWoodMat.map = nextWood
      this.trayWoodMat.needsUpdate = true
    }
    oldWood?.dispose()

    this.scene.background = new THREE.Color(theme.skyHex)
    this.scene.fog = new THREE.Fog(theme.fogHex, theme.fogNear, theme.fogFar)
    this.rebuildLights(env)

    this.envHandle = buildEnvironment3d(this.layout, env, nextWood)
    this.scene.add(this.envHandle.group)

    this.feltCacheKey = ''
    this.syncFeltCenter()
  }

  public syncGame(game: Game, lang: Lang, muted: boolean) {
    this.muted = muted
    const langChanged = this.lang !== lang
    this.game = game
    this.lang = lang
    if (langChanged) {
      this.tileCacheKeys = this.tileCacheKeys.map(() => '')
      this.feltCacheKey = ''
    }
    this.syncFeltCenter()
    this.syncTiles()
    this.syncHouses()
    this.syncPawns()
  }

  public syncMoveAnimation(lastMoved: MoveAnimInput | null) {
    if (!lastMoved || lastMoved.seq === this.lastMoveSeq) return
    this.lastMoveSeq = lastMoved.seq

    if (this.isReducedMotion()) {
      this.activeHop = null
      this.displayPos.set(lastMoved.player, lastMoved.to)
      this.positionPawnsStatic()
      if (this.cameraState.followMode) {
        const tr = this.layout.tiles[lastMoved.to]
        if (tr) this.cameraState = focusCameraOn(this.cameraState, tr.x, tr.z)
      }
      return
    }

    const path = computeHopPath(lastMoved.from, lastMoved.to, this.game.board.tiles.length, {
      direct: lastMoved.direct,
    })
    if (path.length === 0) return

    const segDur = hopSegmentDurationSec(path.length)
    this.activeHop = {
      player: lastMoved.player,
      path,
      fromPos: lastMoved.from,
      segmentStartSec: (performance.now() - this.clockStart) / 1000,
      segmentDuration: segDur,
      lastHopIndex: -1,
    }
    this.displayPos.set(lastMoved.player, lastMoved.from)
  }

  public syncDiceRoll(roll: DiceRollInput | null) {
    if (!roll || roll.seq === this.lastRollSeq) return
    this.lastRollSeq = roll.seq

    if (this.isReducedMotion() && this.dieMeshes) {
      this.diceThrow = null
      const r0 = dieTargetRotation(roll.values[0])
      const r1 = dieTargetRotation(roll.values[1])
      this.dieMeshes[0].position.set(-0.72, 0.1 + DIE_SIZE / 2, 0)
      this.dieMeshes[0].rotation.set(r0.x, -0.15, r0.z)
      this.dieMeshes[1].position.set(0.72, 0.1 + DIE_SIZE / 2, 0)
      this.dieMeshes[1].rotation.set(r1.x, 0.18, r1.z)
      return
    }

    this.diceThrow = createDiceThrow(
      roll.values,
      roll.power,
      roll.seq * 977 + roll.values[0] * 31 + roll.values[1],
      TRAY_HALF_W,
      TRAY_HALF_D,
    )
    this.diceThrowStartSec = (performance.now() - this.clockStart) / 1000
    this.diceBouncesPlayed.clear()

    if (this.cameraState.followMode) {
      this.cameraState = focusCameraOn(this.cameraState, 0, 0.15)
    }
  }

  public setRollCharge(power: number) {
    this.rollChargePower = Math.max(0, Math.min(1, power))
  }

  public toggleFollow() {
    const nextFollow = !this.cameraState.followMode
    this.cameraState = { ...this.cameraState, followMode: nextFollow }
    if (nextFollow) {
      const turnPlayer = this.game.state.players[this.game.state.turn.player]
      const tr = turnPlayer ? this.layout.tiles[turnPlayer.pos] : undefined
      this.cameraState = tr
        ? focusCameraOn(this.cameraState, tr.x * 0.55, tr.z * 0.55)
        : focusCameraOn(this.cameraState, 0, 0)
    }
    this.emitCameraSnapshot()
  }

  public toggleMode() {
    const nextMode: CameraMode = this.cameraState.mode === '3d' ? 'topdown' : '3d'
    this.cameraState = setCameraMode(this.cameraState, nextMode)
    this.emitCameraSnapshot()
  }

  public zoomBy(factor: number) {
    this.cameraState = zoomCamera(this.cameraState, factor)
  }

  public resetView() {
    const aspect =
      Math.max(1, this.container.clientWidth) / Math.max(1, this.container.clientHeight)
    this.cameraState = resetCamera(this.cameraState, this.layout, aspect)
    this.emitCameraSnapshot()
  }

  private syncFeltCenter() {
    if (!this.feltMesh) return
    const boardName = pickText(this.game.board.name, this.lang)
    const potLabel = this.game.state.settings.freeParkingJackpot
      ? t(this.lang, 'board.pot', { amount: formatMoney(this.game.state.pot, this.lang) })
      : null
    const theme = getEnvironmentTheme(this.environment)
    const key = `${this.environment}|${boardName}|${potLabel ?? ''}`
    if (key === this.feltCacheKey) return
    this.feltCacheKey = key

    const tex = createFeltCenterTexture(boardName, potLabel, this.maxAnisotropy, theme.feltColors)
    const mat = this.feltMesh.material as THREE.MeshStandardMaterial
    if (this.feltTex) this.feltTex.dispose()
    this.feltTex = tex
    mat.map = tex
    mat.needsUpdate = true
  }

  private syncTiles() {
    for (let i = 0; i < this.layout.tiles.length; i += 1) {
      const tr = this.layout.tiles[i]
      const tile = this.game.board.tiles[i]
      const st = this.game.state.tiles[i]
      const mesh = this.tileMeshes[i]
      if (!tr || !tile || !st || !mesh) continue

      const owner = st.owner !== null ? this.game.state.players[st.owner] : null
      const groupColor =
        'group' in tile ? (this.game.board.groups[tile.group]?.color ?? '#64748b') : null
      const price = 'price' in tile ? tile.price : tile.kind === 'tax' ? tile.amount : null
      const priceText = price !== null ? formatMoney(price, this.lang) : null

      const cacheKey = `${this.lang}|${owner?.color ?? ''}|${st.mortgaged ? 1 : 0}|${priceText ?? ''}`
      if (this.tileCacheKeys[i] === cacheKey) continue
      this.tileCacheKeys[i] = cacheKey

      const tex = createTileTexture(
        tile,
        tr.corner,
        groupColor,
        priceText,
        this.lang,
        st.mortgaged,
        owner?.color ?? null,
        this.maxAnisotropy,
      )
      tex.center.set(0.5, 0.5)
      tex.rotation = tr.rotationY

      const materials = mesh.material as THREE.MeshStandardMaterial[]
      const topMat = materials[2]
      if (topMat) {
        if (topMat.map) topMat.map.dispose()
        topMat.map = tex
        topMat.needsUpdate = true
      }
    }
  }

  private syncHouses() {
    const key = this.game.state.tiles.map((s) => s.houses).join(',')
    if (key === this.housesCacheKey) return
    this.housesCacheKey = key

    while (this.housesGroup.children.length > 0) {
      const child = this.housesGroup.children.pop()
      if (!child) continue
      child.traverse((o) => {
        if (o instanceof THREE.Mesh && o.material instanceof THREE.Material) o.material.dispose()
      })
    }

    for (let i = 0; i < this.layout.tiles.length; i += 1) {
      const tr = this.layout.tiles[i]
      const st = this.game.state.tiles[i]
      if (!tr || !st || st.houses <= 0) continue
      const spots = houseWorldPositions(st.houses, tr)
      for (const spot of spots) {
        const piece = spot.isHotel ? createHotelMesh() : createHouseMesh()
        piece.position.set(spot.x, TILE_H, spot.z)
        piece.rotation.y = tr.rotationY
        this.housesGroup.add(piece)
      }
    }
  }

  private syncPawns() {
    const activeIds = new Set<PlayerId>()
    for (const p of this.game.state.players) {
      if (p.status === 'bankrupt') {
        const existing = this.pawns.get(p.id)
        if (existing) existing.visible = false
        continue
      }
      activeIds.add(p.id)
      let mesh = this.pawns.get(p.id)
      const desiredSignature = `${p.token}|${p.color}`
      if (mesh && mesh.userData.signature !== desiredSignature) {
        this.scene.remove(mesh)
        const mats = mesh.userData.materials as THREE.Material[] | undefined
        if (Array.isArray(mats)) {
          for (const m of mats) m.dispose()
        }
        const capTex = mesh.userData.capTexture as THREE.Texture | undefined
        capTex?.dispose()
        mesh = undefined
      }
      if (!mesh) {
        mesh = createPawnMesh(p.token, p.color)
        this.pawns.set(p.id, mesh)
        this.displayPos.set(p.id, p.pos)
        this.scene.add(mesh)
      }
      mesh.visible = true
      if (!this.activeHop || this.activeHop.player !== p.id) {
        this.displayPos.set(p.id, p.pos)
      }
    }

    for (const [id, mesh] of this.pawns) {
      if (!activeIds.has(id)) mesh.visible = false
    }
    this.positionPawnsStatic()
  }

  private positionPawnsStatic() {
    const buckets = new Map<TileIndex, PlayerId[]>()
    for (const p of this.game.state.players) {
      if (p.status === 'bankrupt') continue
      const pos = this.displayPos.get(p.id) ?? p.pos
      const list = buckets.get(pos) ?? []
      list.push(p.id)
      buckets.set(pos, list)
    }

    for (const [tileIdx, ids] of buckets) {
      const tr = this.layout.tiles[tileIdx]
      if (!tr) continue
      ids.forEach((id, stackIdx) => {
        if (this.activeHop && this.activeHop.player === id) return
        const mesh = this.pawns.get(id)
        if (!mesh) return
        const offset = tokenWorldOffset(stackIdx, tr, ids.length)
        mesh.position.set(tr.x + offset.dx, TILE_H, tr.z + offset.dz)
        mesh.rotation.y = tr.rotationY
      })
    }
  }

  private updateHover(clientX: number, clientY: number) {
    if (!this.renderer || !this.hoverRing) return
    const rect = this.renderer.domElement.getBoundingClientRect()
    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1
    this.raycaster.setFromCamera(this.ndc, this.camera)
    const hits = this.raycaster.intersectObjects(this.tileMeshes, false)
    const first = hits[0]
    if (first && typeof first.object.userData.tileIndex === 'number') {
      const idx = first.object.userData.tileIndex as TileIndex
      const tr = this.layout.tiles[idx]
      if (tr) {
        this.hoveredTile = idx
        this.hoverRing.position.set(tr.x, TILE_H + 0.012, tr.z)
        this.hoverRing.scale.set(tr.width - 0.05, tr.depth - 0.05, 1)
        this.hoverRing.visible = true
        this.renderer.domElement.style.cursor = 'pointer'
        return
      }
    }
    this.hoveredTile = null
    this.hoverRing.visible = false
    if (this.activePointers.size === 0) {
      this.renderer.domElement.style.cursor = 'grab'
    }
  }

  private handleClick(clientX: number, clientY: number) {
    if (!this.renderer) return
    const rect = this.renderer.domElement.getBoundingClientRect()
    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1
    this.raycaster.setFromCamera(this.ndc, this.camera)

    if (this.diceTrayHitMesh) {
      const trayHits = this.raycaster.intersectObject(this.diceTrayHitMesh, false)
      if (trayHits.length > 0) {
        this.callbacks.onDiceTrayClick()
        return
      }
    }

    const hits = this.raycaster.intersectObjects(this.tileMeshes, false)
    const first = hits[0]
    if (first && typeof first.object.userData.tileIndex === 'number') {
      this.callbacks.onSelectTile(first.object.userData.tileIndex as TileIndex)
    }
  }

  private bindEvents() {
    if (!this.renderer) return
    const el = this.renderer.domElement

    const onPointerDown = (e: PointerEvent) => {
      el.setPointerCapture(e.pointerId)
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, button: e.button })
      if (this.activePointers.size === 1) {
        this.pointerDownPos = {
          x: e.clientX,
          y: e.clientY,
          time: performance.now(),
          button: e.button,
        }
        this.pointerMoved = false
        el.style.cursor = 'grabbing'
      } else if (this.activePointers.size === 2) {
        const pts = [...this.activePointers.values()]
        const a = pts[0]
        const b = pts[1]
        if (a && b) this.prevPinchDist = Math.hypot(a.x - b.x, a.y - b.y)
      }
    }

    const onPointerMove = (e: PointerEvent) => {
      const prev = this.activePointers.get(e.pointerId)
      if (!prev) {
        this.updateHover(e.clientX, e.clientY)
        return
      }

      const dx = e.clientX - prev.x
      const dy = e.clientY - prev.y
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, button: prev.button })

      if (this.activePointers.size === 2) {
        const pts = [...this.activePointers.values()]
        const a = pts[0]
        const b = pts[1]
        if (a && b) {
          const dist = Math.hypot(a.x - b.x, a.y - b.y)
          if (this.prevPinchDist !== null && dist > 10) {
            this.cameraState = zoomCamera(this.cameraState, this.prevPinchDist / dist)
          }
          this.prevPinchDist = dist
        }
        this.pointerMoved = true
        return
      }

      if (this.pointerDownPos) {
        const totalMove = Math.hypot(
          e.clientX - this.pointerDownPos.x,
          e.clientY - this.pointerDownPos.y,
        )
        if (totalMove > 6) this.pointerMoved = true
      }

      if (this.pointerMoved) {
        if (prev.button === 2 || e.shiftKey) {
          this.cameraState = orbitCamera(this.cameraState, -dx * 0.007, -dy * 0.005)
          this.emitCameraSnapshot()
        } else {
          this.cameraState = panCamera(
            this.cameraState,
            dx,
            dy,
            this.container.clientWidth,
            this.container.clientHeight,
          )
          this.emitCameraSnapshot()
        }
      }
    }

    const onPointerUp = (e: PointerEvent) => {
      this.activePointers.delete(e.pointerId)
      if (this.activePointers.size < 2) this.prevPinchDist = null
      if (this.activePointers.size === 0) {
        el.style.cursor = this.hoveredTile !== null ? 'pointer' : 'grab'
        if (this.pointerDownPos && !this.pointerMoved && this.pointerDownPos.button === 0) {
          this.handleClick(e.clientX, e.clientY)
        }
        this.pointerDownPos = null
      }
    }

    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const factor = e.deltaY > 0 ? 1.12 : 0.89
      this.cameraState = zoomCamera(this.cameraState, factor)
    }

    const onContextMenu = (e: MouseEvent) => e.preventDefault()

    const onKeyDown = (e: KeyboardEvent) => {
      if (isInputFocused()) return
      const key = e.key.toLowerCase()
      if (key === ' ') {
        e.preventDefault()
        this.cameraState = { ...this.cameraState, followMode: true }
        const turnPlayer = this.game.state.players[this.game.state.turn.player]
        const tr = turnPlayer ? this.layout.tiles[turnPlayer.pos] : undefined
        this.cameraState = tr
          ? focusCameraOn(this.cameraState, tr.x * 0.6, tr.z * 0.6)
          : focusCameraOn(this.cameraState, 0, 0)
        this.emitCameraSnapshot()
        return
      }
      if (key === 'v') {
        this.toggleMode()
        return
      }
      if (key === 'r') {
        this.resetView()
        return
      }
      if (key === '+' || key === '=') {
        this.zoomBy(0.86)
        return
      }
      if (key === '-') {
        this.zoomBy(1.16)
        return
      }
      this.pressedKeys.add(key)
    }

    const onKeyUp = (e: KeyboardEvent) => {
      this.pressedKeys.delete(e.key.toLowerCase())
    }

    el.addEventListener('pointerdown', onPointerDown)
    el.addEventListener('pointermove', onPointerMove)
    el.addEventListener('pointerup', onPointerUp)
    el.addEventListener('pointercancel', onPointerUp)
    el.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('contextmenu', onContextMenu)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)

    this.resizeObserver = new ResizeObserver(() => {
      if (!this.renderer || this.disposed) return
      const w = Math.max(1, this.container.clientWidth)
      const h = Math.max(1, this.container.clientHeight)
      this.camera.aspect = w / h
      this.camera.updateProjectionMatrix()
      this.renderer.setSize(w, h)
    })
    this.resizeObserver.observe(this.container)

    this.cleanupListeners = () => {
      el.removeEventListener('pointerdown', onPointerDown)
      el.removeEventListener('pointermove', onPointerMove)
      el.removeEventListener('pointerup', onPointerUp)
      el.removeEventListener('pointercancel', onPointerUp)
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('contextmenu', onContextMenu)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
  }

  private cleanupListeners: () => void = () => {}

  private emitCameraSnapshot(force = false) {
    if (
      force ||
      this.lastSnapshot.mode !== this.cameraState.mode ||
      this.lastSnapshot.followMode !== this.cameraState.followMode
    ) {
      this.lastSnapshot = {
        mode: this.cameraState.mode,
        followMode: this.cameraState.followMode,
      }
      this.callbacks.onCameraStateChange(this.lastSnapshot)
    }
  }

  private applyCameraTransform() {
    const pos = cameraWorldPosition(this.cameraState)
    this.camera.position.set(pos.x, pos.y, pos.z)
    this.camera.lookAt(this.cameraState.targetX, 0, this.cameraState.targetZ)
  }

  private tick = (nowMs: number) => {
    if (this.disposed || !this.renderer) return
    const dt = Math.min(0.08, Math.max(0, (nowMs - this.lastFrameMs) / 1000))
    this.lastFrameMs = nowMs
    const elapsedSec = (nowMs - this.clockStart) / 1000
    const reduced = this.isReducedMotion()

    // Keyboard smooth panning
    const panSpeed = 520 * dt
    let kx = 0
    let ky = 0
    if (this.pressedKeys.has('a') || this.pressedKeys.has('arrowleft')) kx += panSpeed
    if (this.pressedKeys.has('d') || this.pressedKeys.has('arrowright')) kx -= panSpeed
    if (this.pressedKeys.has('w') || this.pressedKeys.has('arrowup')) ky += panSpeed
    if (this.pressedKeys.has('s') || this.pressedKeys.has('arrowdown')) ky -= panSpeed
    if (kx !== 0 || ky !== 0) {
      this.cameraState = panCamera(
        this.cameraState,
        kx,
        ky,
        this.container.clientWidth,
        this.container.clientHeight,
      )
      this.emitCameraSnapshot()
    }

    // Update pawn hop arc animation
    if (this.activeHop) {
      const hop = this.activeHop
      const elapsedHop = elapsedSec - hop.segmentStartSec
      const segIdx = Math.floor(elapsedHop / hop.segmentDuration)
      if (segIdx >= hop.path.length) {
        const finalTile = hop.path[hop.path.length - 1]
        if (finalTile !== undefined) this.displayPos.set(hop.player, finalTile)
        this.activeHop = null
        this.positionPawnsStatic()
      } else {
        const fromTileIdx = segIdx === 0 ? hop.fromPos : (hop.path[segIdx - 1] ?? hop.fromPos)
        const toTileIdx = hop.path[segIdx] ?? fromTileIdx
        const fromTr = this.layout.tiles[fromTileIdx]
        const toTr = this.layout.tiles[toTileIdx]
        const mesh = this.pawns.get(hop.player)
        if (fromTr && toTr && mesh) {
          const u = (elapsedHop - segIdx * hop.segmentDuration) / hop.segmentDuration
          const x = fromTr.x + (toTr.x - fromTr.x) * u
          const z = fromTr.z + (toTr.z - fromTr.z) * u
          const arcY = TILE_H + Math.sin(u * Math.PI) * 0.85
          mesh.position.set(x, arcY, z)
          if (segIdx !== hop.lastHopIndex) {
            hop.lastHopIndex = segIdx
            if (segIdx === 0 || segIdx % 2 === 0) playSound('hop', this.muted)
          }
          if (this.cameraState.followMode) {
            this.cameraState = focusCameraOn(this.cameraState, x * 0.72, z * 0.72)
          }
        }
      }
    }

    // Update 3D dice rattle charge or bounce trajectory
    if (this.dieMeshes) {
      if (this.rollChargePower > 0) {
        const lift = 0.35 + this.rollChargePower * 0.75
        const jitter = 0.14 + this.rollChargePower * 0.25
        this.dieMeshes.forEach((die, idx) => {
          die.position.set(
            (idx === 0 ? -0.72 : 0.72) + Math.sin(elapsedSec * (32 + idx * 7)) * jitter,
            0.1 + DIE_SIZE / 2 + lift + Math.cos(elapsedSec * 40 + idx) * 0.12,
            Math.cos(elapsedSec * (28 + idx * 5)) * jitter,
          )
          die.rotation.x += dt * (8 + this.rollChargePower * 16)
          die.rotation.z += dt * (6 + this.rollChargePower * 14)
        })
      } else if (this.diceThrow) {
        const dtThrow = elapsedSec - this.diceThrowStartSec
        const sample = sampleDiceThrow(this.diceThrow, dtThrow)
        this.dieMeshes.forEach((die, idx) => {
          const s = sample.dice[idx]
          if (!s) return
          die.position.set(s.x, 0.1 + s.y, s.z)
          die.rotation.set(s.rotX, s.rotY, s.rotZ)
        })
        this.diceThrow.bounceTimes.forEach((bt, idx) => {
          if (dtThrow >= bt && !this.diceBouncesPlayed.has(idx)) {
            this.diceBouncesPlayed.add(idx)
            playSound('click', this.muted)
          }
        })
        if (sample.settled) {
          this.diceThrow = null
        }
      }
    }

    // Pulse active-turn halo ring beneath the current turn player's pawn
    if (this.turnRingMesh) {
      const turnPlayer = this.game.state.players[this.game.state.turn.player]
      const pawn =
        turnPlayer && turnPlayer.status === 'active' && this.game.state.winner === null
          ? this.pawns.get(turnPlayer.id)
          : undefined
      if (pawn?.visible) {
        this.turnRingMesh.visible = true
        this.turnRingMesh.position.set(pawn.position.x, TILE_H + 0.022, pawn.position.z)
        const s = reduced ? 1 : 0.96 + Math.sin(elapsedSec * 4.2) * 0.12
        this.turnRingMesh.scale.setScalar(s)
        const mat = this.turnRingMesh.material as THREE.MeshBasicMaterial
        mat.opacity = reduced ? 0.72 : 0.55 + Math.sin(elapsedSec * 4.2) * 0.28
      } else {
        this.turnRingMesh.visible = false
      }
    }

    this.envHandle?.update(elapsedSec, reduced)
    this.cameraState = stepCamera(this.cameraState, dt, reduced)
    this.applyCameraTransform()
    this.renderer.render(this.scene, this.camera)
    this.rafId = requestAnimationFrame(this.tick)
  }

  public dispose() {
    this.disposed = true
    if (this.rafId !== null) cancelAnimationFrame(this.rafId)
    this.resizeObserver?.disconnect()
    this.cleanupListeners()
    this.envHandle?.dispose()
    this.woodTex?.dispose()
    this.feltTex?.dispose()
    this.railMat?.dispose()
    this.trayWoodMat?.dispose()
    if (this.turnRingMesh) {
      this.turnRingMesh.geometry.dispose()
      if (this.turnRingMesh.material instanceof THREE.Material) this.turnRingMesh.material.dispose()
    }
    while (this.lightsGroup.children.length > 0) {
      const child = this.lightsGroup.children.pop()
      if (child && 'dispose' in child && typeof child.dispose === 'function') {
        ;(child as { dispose: () => void }).dispose()
      }
    }

    for (const mesh of this.tileMeshes) {
      mesh.geometry.dispose()
      if (Array.isArray(mesh.material)) {
        for (const m of mesh.material) {
          if (m instanceof THREE.MeshStandardMaterial && m.map) m.map.dispose()
          m.dispose()
        }
      }
    }
    for (const mesh of this.pawns.values()) {
      const capTex = mesh.userData.capTexture as THREE.Texture | undefined
      capTex?.dispose()
      const mats = mesh.userData.materials as THREE.Material[] | undefined
      if (Array.isArray(mats)) {
        for (const m of mats) m.dispose()
      }
    }
    if (this.renderer) {
      this.renderer.dispose()
      this.renderer.domElement.remove()
      this.renderer = null
    }
  }
}
