export type BoardSide = 'bottom' | 'left' | 'top' | 'right'

export const TILE_W = 1.15
export const TILE_D = 1.65
export const TILE_H = 0.16
export const CORNER_SIZE = 1.65
const FRAME_PADDING = 0.9

export interface TileTransform {
  index: number
  x: number
  z: number
  /** Footprint width along world X axis. */
  width: number
  /** Footprint depth along world Z axis. */
  depth: number
  /** Rotation around Y so the tile's top texture faces inward toward board center. */
  rotationY: number
  side: BoardSide
  corner: boolean
}

export interface BoardLayout {
  tileCount: number
  tiles: TileTransform[]
  boardHalfWidth: number
  boardHalfDepth: number
  innerHalfWidth: number
  innerHalfDepth: number
  tableHalfWidth: number
  tableHalfDepth: number
}

/**
 * Builds a centered world-space perimeter board layout for any custom map with
 * `tileCount >= 8` tiles. Tile 0 starts at the bottom-right corner and runs
 * clockwise: bottom (right->left), left (bottom->top), top (left->right), right (top->bottom).
 */
export function buildBoardLayout(tileCount: number): BoardLayout {
  if (!Number.isInteger(tileCount) || tileCount < 8) {
    throw new Error(`custom board layout requires at least 8 tiles, got ${tileCount}`)
  }

  // Distribute non-corner tiles as evenly as possible across 4 sides.
  const nonCorners = tileCount - 4
  const basePerSide = Math.floor(nonCorners / 4)
  const remainder = nonCorners % 4
  const sideCounts: [number, number, number, number] = [
    basePerSide + (remainder > 0 ? 1 : 0), // bottom (excluding corner 0 and corner 10)
    basePerSide + (remainder > 1 ? 1 : 0), // left
    basePerSide + (remainder > 2 ? 1 : 0), // top
    basePerSide, // right
  ]

  const horizSlots = Math.max(sideCounts[0], sideCounts[2])
  const vertSlots = Math.max(sideCounts[1], sideCounts[3])

  const innerHalfWidth = (horizSlots * TILE_W) / 2
  const innerHalfDepth = (vertSlots * TILE_W) / 2
  const boardHalfWidth = innerHalfWidth + CORNER_SIZE
  const boardHalfDepth = innerHalfDepth + CORNER_SIZE
  const cornerX = innerHalfWidth + CORNER_SIZE / 2
  const cornerZ = innerHalfDepth + CORNER_SIZE / 2

  const tiles: TileTransform[] = []
  let index = 0

  const bottomStep = sideCounts[0] > 0 ? (innerHalfWidth * 2) / sideCounts[0] : TILE_W
  const leftStep = sideCounts[1] > 0 ? (innerHalfDepth * 2) / sideCounts[1] : TILE_W
  const topStep = sideCounts[2] > 0 ? (innerHalfWidth * 2) / sideCounts[2] : TILE_W
  const rightStep = sideCounts[3] > 0 ? (innerHalfDepth * 2) / sideCounts[3] : TILE_W

  // Corner 0: Bottom-right (Start)
  tiles.push({
    index: index++,
    x: cornerX,
    z: cornerZ,
    width: CORNER_SIZE,
    depth: CORNER_SIZE,
    rotationY: 0,
    side: 'bottom',
    corner: true,
  })

  // Bottom side: right -> left
  for (let i = 0; i < sideCounts[0]; i += 1) {
    tiles.push({
      index: index++,
      x: innerHalfWidth - bottomStep * (i + 0.5),
      z: cornerZ,
      width: bottomStep,
      depth: TILE_D,
      rotationY: 0,
      side: 'bottom',
      corner: false,
    })
  }

  // Corner 1: Bottom-left (Jail)
  tiles.push({
    index: index++,
    x: -cornerX,
    z: cornerZ,
    width: CORNER_SIZE,
    depth: CORNER_SIZE,
    rotationY: 0,
    side: 'left',
    corner: true,
  })

  // Left side: bottom -> top
  for (let i = 0; i < sideCounts[1]; i += 1) {
    tiles.push({
      index: index++,
      x: -cornerX,
      z: innerHalfDepth - leftStep * (i + 0.5),
      width: TILE_D,
      depth: leftStep,
      rotationY: -Math.PI / 2,
      side: 'left',
      corner: false,
    })
  }

  // Corner 2: Top-left (Free Parking)
  tiles.push({
    index: index++,
    x: -cornerX,
    z: -cornerZ,
    width: CORNER_SIZE,
    depth: CORNER_SIZE,
    rotationY: 0,
    side: 'top',
    corner: true,
  })

  // Top side: left -> right
  for (let i = 0; i < sideCounts[2]; i += 1) {
    tiles.push({
      index: index++,
      x: -innerHalfWidth + topStep * (i + 0.5),
      z: -cornerZ,
      width: topStep,
      depth: TILE_D,
      rotationY: Math.PI,
      side: 'top',
      corner: false,
    })
  }

  // Corner 3: Top-right (Go to Jail)
  tiles.push({
    index: index++,
    x: cornerX,
    z: -cornerZ,
    width: CORNER_SIZE,
    depth: CORNER_SIZE,
    rotationY: 0,
    side: 'right',
    corner: true,
  })

  // Right side: top -> bottom
  for (let i = 0; i < sideCounts[3]; i += 1) {
    tiles.push({
      index: index++,
      x: cornerX,
      z: -innerHalfDepth + rightStep * (i + 0.5),
      width: TILE_D,
      depth: rightStep,
      rotationY: Math.PI / 2,
      side: 'right',
      corner: false,
    })
  }

  return {
    tileCount,
    tiles,
    boardHalfWidth,
    boardHalfDepth,
    innerHalfWidth,
    innerHalfDepth,
    tableHalfWidth: boardHalfWidth + FRAME_PADDING,
    tableHalfDepth: boardHalfDepth + FRAME_PADDING,
  }
}

/**
 * Compact stacking offsets keeping up to 30 player pawns inside a single tile.
 */
export function tokenWorldOffset(
  stackIndex: number,
  tile: TileTransform,
  totalOnTile?: number,
): { dx: number; dz: number } {
  const maxX = Math.max(0, tile.width / 2 - 0.19)
  const maxZ = Math.max(0, tile.depth / 2 - 0.19)

  // Center small groups cleanly so solo pawns sit dead-center and 4 pawns form a roomy 2×2 cluster.
  if (totalOnTile !== undefined && totalOnTile <= 4) {
    if (totalOnTile <= 1) return { dx: 0, dz: 0 }
    const spreadX = Math.min(maxX, tile.corner ? 0.42 : tile.width * 0.28)
    const spreadZ = Math.min(maxZ, tile.corner ? 0.42 : tile.depth * 0.24)
    if (totalOnTile === 2) {
      return { dx: stackIndex === 0 ? -spreadX : spreadX, dz: 0 }
    }
    const slots: Array<[number, number]> = [
      [-spreadX, -spreadZ],
      [spreadX, -spreadZ],
      [-spreadX, spreadZ],
      [spreadX, spreadZ],
    ]
    const pair = slots[stackIndex % 4] ?? [0, 0]
    return {
      dx: Math.max(-maxX, Math.min(maxX, pair[0])),
      dz: Math.max(-maxZ, Math.min(maxZ, pair[1])),
    }
  }

  const cols = tile.width >= tile.depth ? 5 : 3
  const rows = tile.width >= tile.depth ? 3 : 5
  const clamped = Math.max(0, stackIndex % (cols * rows * 2))
  const layer = Math.floor(clamped / (cols * rows))
  const slot = clamped % (cols * rows)
  const col = slot % cols
  const row = Math.floor(slot / cols)

  const usableW = tile.width * 0.72
  const usableD = tile.depth * 0.62
  const stepX = cols > 1 ? usableW / (cols - 1) : 0
  const stepZ = rows > 1 ? usableD / (rows - 1) : 0
  const rawX = (col - (cols - 1) / 2) * stepX + layer * 0.08
  const rawZ = (row - (rows - 1) / 2) * stepZ + layer * 0.08

  return {
    dx: Math.max(-maxX, Math.min(maxX, rawX)),
    dz: Math.max(-maxZ, Math.min(maxZ, rawZ)),
  }
}

/**
 * World-space positions for 3D houses (1..4) or a centered hotel (5) sitting
 * along the inner color band of a street tile.
 */
export function houseWorldPositions(
  houses: number,
  tile: TileTransform,
): Array<{ x: number; z: number; isHotel: boolean }> {
  if (houses <= 0 || tile.corner) return []

  const edgeOffset = TILE_D * 0.36
  if (houses >= 5) {
    if (tile.side === 'bottom') return [{ x: tile.x, z: tile.z - edgeOffset, isHotel: true }]
    if (tile.side === 'top') return [{ x: tile.x, z: tile.z + edgeOffset, isHotel: true }]
    if (tile.side === 'left') return [{ x: tile.x + edgeOffset, z: tile.z, isHotel: true }]
    return [{ x: tile.x - edgeOffset, z: tile.z, isHotel: true }]
  }

  const count = Math.min(houses, 4)
  const span =
    Math.min(tile.side === 'bottom' || tile.side === 'top' ? tile.width : tile.depth, TILE_W) * 0.72
  const positions: Array<{ x: number; z: number; isHotel: boolean }> = []
  for (let i = 0; i < count; i += 1) {
    const along = count === 1 ? 0 : (i / (count - 1) - 0.5) * span
    if (tile.side === 'bottom') {
      positions.push({ x: tile.x + along, z: tile.z - edgeOffset, isHotel: false })
    } else if (tile.side === 'top') {
      positions.push({ x: tile.x + along, z: tile.z + edgeOffset, isHotel: false })
    } else if (tile.side === 'left') {
      positions.push({ x: tile.x + edgeOffset, z: tile.z + along, isHotel: false })
    } else {
      positions.push({ x: tile.x - edgeOffset, z: tile.z + along, isHotel: false })
    }
  }
  return positions
}

export interface CenterRect {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

export const TRAY_HALF_W = 2.45
export const TRAY_HALF_D = 1.45
export const TRAY_WALL = 0.2

export interface CenterZones {
  tray: CenterRect & { x: number; z: number }
  decks: Array<{ x: number; z: number; scale: number; rect: CenterRect }>
  city: CenterRect
}

/** Splits the middle of the board: city behind, dice tray in front, card decks beside them. */
export function centerZones(layout: BoardLayout): CenterZones {
  const { innerHalfWidth: w, innerHalfDepth: d } = layout
  const outerW = TRAY_HALF_W + TRAY_WALL
  const outerD = TRAY_HALF_D + TRAY_WALL
  const roomy = w - outerW > 1.5
  const trayZ = d - outerD - (roomy ? 0.45 : 0.08)
  const tray = {
    x: 0,
    z: trayZ,
    minX: -outerW,
    maxX: outerW,
    minZ: trayZ - outerD,
    maxZ: trayZ + outerD,
  }
  const scale = roomy ? 1 : 0.56
  const halfX = 0.72 * scale
  const halfZ = 0.98 * scale
  const deckX = roomy ? (outerW + w) / 2 : w - halfX - 0.08
  const deckZ = roomy ? trayZ : tray.minZ - halfZ - 0.1
  const decks = [-deckX, deckX].map((x) => ({
    x,
    z: deckZ,
    scale,
    rect: { minX: x - halfX, maxX: x + halfX, minZ: deckZ - halfZ, maxZ: deckZ + halfZ },
  }))
  const cityHalfW = roomy ? w - 0.1 : deckX - halfX - 0.05
  return {
    tray,
    decks,
    city: { minX: -cityHalfW, maxX: cityHalfW, minZ: -d + 0.1, maxZ: tray.minZ - 0.1 },
  }
}
