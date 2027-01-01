import type { Tile } from '@antitrust/content'
import * as THREE from 'three'
import type { Lang } from '../i18n'
import { pickText } from '../i18n'
import type { BoardSide } from './boardLayout'

export const ENAMEL = {
  blue: '#123C8C',
  white: '#F7F8F4',
  red: '#D7261E',
  yellow: '#FFC21A',
  ink: '#0E1B33',
  green: '#1F7A4D',
} as const

const SIGN_FONT = '"Archivo Variable", "Archivo", "Arial Narrow", sans-serif'
/** Canvas pixels per world unit on tile faces. */
const TILE_PX = 300

/** The table is seen at an angle; letters are drawn taller so they read at natural proportions. */
const STRETCH = 1.34

/** Canvas text silently falls back unless the faces are loaded first. */
export async function loadSceneFonts(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return
  const sample = 'Phố Cổ Ầ ữ Ơ đ $ 0123'
  await Promise.allSettled([
    document.fonts.load(`800 40px ${SIGN_FONT}`, sample),
    document.fonts.load(`condensed 800 40px ${SIGN_FONT}`, sample),
  ])
}

function makeCanvas(w: number, h: number) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(w)
  canvas.height = Math.round(h)
  return { canvas, ctx: canvas.getContext('2d') }
}

function toTexture(canvas: HTMLCanvasElement, maxAnisotropy: number): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = Math.max(1, Math.min(16, maxAnisotropy))
  return tex
}

function font(size: number, condensed = true, weight = 800): string {
  return `${condensed ? 'condensed ' : ''}${weight} ${Math.round(size)}px ${SIGN_FONT}`
}

/** Largest size at which the words wrap into the box; words are never truncated. */
function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxW: number,
  maxH: number,
  maxSize: number,
): { lines: string[]; size: number } {
  const words = text.split(/\s+/).filter(Boolean)
  for (let size = maxSize; size >= 18; size -= 2) {
    ctx.font = font(size)
    const lines: string[] = []
    let line = ''
    let tooWide = false
    for (const word of words) {
      if (ctx.measureText(word).width > maxW) tooWide = true
      const next = line ? `${line} ${word}` : word
      if (ctx.measureText(next).width <= maxW) line = next
      else {
        lines.push(line)
        line = word
      }
    }
    if (line) lines.push(line)
    if (!tooWide && lines.length * size * 1.08 * STRETCH <= maxH) return { lines, size }
  }
  return { lines: [text], size: 18 }
}

function drawLines(
  ctx: CanvasRenderingContext2D,
  fitted: { lines: string[]; size: number },
  cx: number,
  top: number,
) {
  ctx.font = font(fitted.size)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.save()
  ctx.translate(cx, top)
  ctx.scale(1, STRETCH)
  fitted.lines.forEach((l, i) => {
    ctx.fillText(l, 0, fitted.size * (0.95 + i * 1.08))
  })
  ctx.restore()
}

function drawEmblem(
  ctx: CanvasRenderingContext2D,
  tile: Tile,
  cx: number,
  cy: number,
  size: number,
  fg: string,
  accent: string,
) {
  ctx.save()
  ctx.translate(cx, cy)
  const s = size / 100
  ctx.scale(s, s)
  ctx.lineWidth = 9
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = fg
  ctx.fillStyle = fg
  switch (tile.kind) {
    case 'start':
      ctx.beginPath()
      ctx.moveTo(46, -16)
      ctx.lineTo(-8, -16)
      ctx.lineTo(-8, -40)
      ctx.lineTo(-50, 0)
      ctx.lineTo(-8, 40)
      ctx.lineTo(-8, 16)
      ctx.lineTo(46, 16)
      ctx.closePath()
      ctx.fill()
      break
    case 'jail':
      ctx.strokeRect(-36, -40, 72, 80)
      for (const x of [-13, 13]) {
        ctx.beginPath()
        ctx.moveTo(x, -40)
        ctx.lineTo(x, 40)
        ctx.stroke()
      }
      ctx.fillStyle = accent
      ctx.beginPath()
      ctx.arc(0, 4, 11, 0, 7)
      ctx.fill()
      break
    case 'goToJail':
      ctx.beginPath()
      ctx.arc(0, 0, 42, 0, 7)
      ctx.stroke()
      ctx.beginPath()
      ctx.roundRect(-28, -9, 56, 18, 4)
      ctx.fill()
      break
    case 'parking':
      ctx.beginPath()
      ctx.ellipse(0, -14, 42, 28, 0, 0, 7)
      ctx.ellipse(-20, 2, 24, 18, 0, 0, 7)
      ctx.ellipse(22, 2, 24, 18, 0, 0, 7)
      ctx.fill()
      ctx.fillRect(-6, 8, 12, 36)
      break
    case 'rail':
      ctx.beginPath()
      ctx.roundRect(-32, -42, 64, 70, 16)
      ctx.fill()
      ctx.fillStyle = accent
      ctx.beginPath()
      ctx.roundRect(-22, -28, 44, 24, 5)
      ctx.fill()
      for (const x of [-16, 16]) {
        ctx.beginPath()
        ctx.arc(x, 13, 6, 0, 7)
        ctx.fill()
      }
      ctx.beginPath()
      ctx.moveTo(-20, 34)
      ctx.lineTo(-32, 46)
      ctx.moveTo(20, 34)
      ctx.lineTo(32, 46)
      ctx.stroke()
      break
    case 'utility':
      ctx.beginPath()
      ctx.moveTo(12, -48)
      ctx.lineTo(-30, 8)
      ctx.lineTo(-3, 8)
      ctx.lineTo(-12, 48)
      ctx.lineTo(30, -10)
      ctx.lineTo(4, -10)
      ctx.closePath()
      ctx.fill()
      break
    case 'tax':
      ctx.beginPath()
      ctx.arc(-20, -22, 14, 0, 7)
      ctx.moveTo(34, 22)
      ctx.arc(20, 22, 14, 0, 7)
      ctx.moveTo(28, -38)
      ctx.lineTo(-28, 38)
      ctx.stroke()
      break
    case 'event':
      if (tile.deck === 'luck') {
        // four-petal apricot blossom: Tet luck
        for (let i = 0; i < 5; i += 1) {
          ctx.save()
          ctx.rotate((i * Math.PI * 2) / 5)
          ctx.beginPath()
          ctx.ellipse(0, -25, 16, 21, 0, 0, 7)
          ctx.fill()
          ctx.restore()
        }
        ctx.fillStyle = accent
        ctx.beginPath()
        ctx.arc(0, 0, 11, 0, 7)
        ctx.fill()
      } else {
        // market awning
        ctx.fillRect(-36, -4, 8, 46)
        ctx.fillRect(28, -4, 8, 46)
        ctx.fillRect(-36, 20, 72, 9)
        for (let i = 0; i < 4; i += 1) {
          ctx.fillStyle = i % 2 === 0 ? fg : accent
          ctx.beginPath()
          ctx.roundRect(-44 + i * 22, -42, 22, 42, [0, 0, 11, 11])
          ctx.fill()
        }
      }
      break
    default:
      break
  }
  ctx.restore()
}

interface TileSkin {
  bg: string
  fg: string
  accent: string
}

function tileSkin(tile: Tile): TileSkin {
  switch (tile.kind) {
    case 'start':
      return { bg: ENAMEL.red, fg: '#FFFFFF', accent: ENAMEL.yellow }
    case 'jail':
      return { bg: '#2A3550', fg: '#F2F4F8', accent: ENAMEL.yellow }
    case 'goToJail':
      return { bg: ENAMEL.blue, fg: '#FFFFFF', accent: ENAMEL.red }
    case 'parking':
      return { bg: ENAMEL.green, fg: '#F4FBEF', accent: ENAMEL.yellow }
    case 'event':
      return tile.deck === 'luck'
        ? { bg: ENAMEL.yellow, fg: '#A31510', accent: '#FFF3C4' }
        : { bg: '#0E7C86', fg: '#FFFFFF', accent: '#7FD6D3' }
    case 'rail':
      return { bg: '#DCE3EA', fg: ENAMEL.ink, accent: ENAMEL.yellow }
    case 'utility':
      return { bg: '#E4E9DC', fg: '#8A5A00', accent: ENAMEL.ink }
    case 'tax':
      return { bg: '#F6DDD8', fg: '#A31510', accent: ENAMEL.ink }
    default:
      return { bg: ENAMEL.white, fg: ENAMEL.ink, accent: ENAMEL.blue }
  }
}

export interface TileFaceInput {
  tile: Tile
  width: number
  depth: number
  side: BoardSide
  corner: boolean
  groupColor: string | null
  priceText: string | null
  lang: Lang
  mortgaged: boolean
  ownerColor: string | null
}

/**
 * Enamel tile face. Everything reads upright for the viewer on all four sides; only the
 * district strip (towards the centre) and owner band (towards the rail) follow the side.
 */
export function createTileTexture(input: TileFaceInput, maxAnisotropy: number) {
  const { tile, corner, side } = input
  const w = input.width * TILE_PX
  const h = input.depth * TILE_PX
  const { canvas, ctx } = makeCanvas(w, h)
  if (!ctx) return toTexture(canvas, maxAnisotropy)
  const skin = tileSkin(tile)
  ctx.fillStyle = skin.bg
  ctx.fillRect(0, 0, w, h)

  let top = 16
  let bottom = h - 16
  let left = 14
  let right = w - 14
  const strip = input.groupColor && tile.kind === 'property' ? 96 : 0
  const band = input.ownerColor ? 46 : 0
  const edge = (inward: boolean, size: number, color: string) => {
    ctx.fillStyle = color
    const at = inward
      ? { bottom: 'top', top: 'bottom', left: 'right', right: 'left' }[side]
      : { bottom: 'bottom', top: 'top', left: 'left', right: 'right' }[side]
    if (at === 'top') {
      ctx.fillRect(0, 0, w, size)
      top += size
    } else if (at === 'bottom') {
      ctx.fillRect(0, h - size, w, size)
      bottom -= size
    } else if (at === 'left') {
      ctx.fillRect(0, 0, size, h)
      left += size
    } else {
      ctx.fillRect(w - size, 0, size, h)
      right -= size
    }
  }
  if (strip && input.groupColor) edge(true, strip, input.groupColor)
  if (band && input.ownerColor) edge(false, band, input.ownerColor)

  const cx = (left + right) / 2
  const name = pickText(tile.name, input.lang)
  const priceH = input.priceText ? 76 : 0
  ctx.fillStyle = skin.fg

  if (tile.kind === 'property') {
    const box = bottom - top - priceH
    const fitted = fitText(ctx, name, right - left, box * 0.94, 74)
    const textH = fitted.lines.length * fitted.size * 1.08 * STRETCH
    drawLines(ctx, fitted, cx, top + (box - textH) / 2)
  } else {
    const textMax = corner ? 78 : 58
    const fitted = fitText(ctx, name, right - left, (bottom - top) * 0.44, textMax)
    const textH = fitted.lines.length * fitted.size * 1.08 * STRETCH
    const room = bottom - top - priceH - textH
    const emblem = Math.min(room * 0.9, (right - left) * 0.72)
    drawEmblem(ctx, tile, cx, top + room / 2, emblem, skin.fg, skin.accent)
    ctx.fillStyle = skin.fg
    drawLines(ctx, fitted, cx, top + room)
  }

  if (input.priceText) {
    ctx.font = font(58, true, 750)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    ctx.fillStyle = tile.kind === 'property' ? '#3B4A68' : skin.fg
    ctx.save()
    ctx.translate(cx, bottom - 8)
    ctx.scale(1, STRETCH)
    ctx.fillText(input.priceText, 0, 0)
    ctx.restore()
  }

  if (input.mortgaged) {
    ctx.fillStyle = 'rgba(38, 46, 66, 0.55)'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = 'rgba(247, 248, 244, 0.5)'
    ctx.lineWidth = 12
    for (let x = -h; x < w + h; x += 56) {
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x + h, h)
      ctx.stroke()
    }
  }
  // Fired enamel darkens slightly where it thins at the rim.
  ctx.strokeStyle = 'rgba(14, 27, 51, 0.16)'
  ctx.lineWidth = 10
  ctx.strokeRect(0, 0, w, h)
  return toTexture(canvas, maxAnisotropy)
}

export function createWoodTexture(baseHex: string, grainHex: string, maxAnisotropy: number) {
  const { canvas, ctx } = makeCanvas(512, 512)
  if (ctx) {
    ctx.fillStyle = baseHex
    ctx.fillRect(0, 0, 512, 512)
    ctx.strokeStyle = grainHex
    for (let y = 0; y < 512; y += 5) {
      ctx.globalAlpha = 0.05 + ((y * 17) % 11) * 0.014
      ctx.lineWidth = 1 + ((y * 7) % 4)
      const bend = Math.sin(y * 0.021) * 16
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.bezierCurveTo(170, y + bend, 340, y - bend, 512, y)
      ctx.stroke()
    }
    ctx.globalAlpha = 0.5
    for (let x = 0; x < 512; x += 128) {
      ctx.fillStyle = grainHex
      ctx.fillRect(0, x, 512, 2)
    }
    ctx.globalAlpha = 1
  }
  const tex = toTexture(canvas, maxAnisotropy)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  return tex
}

/** Blue enamel street sign naming the city, with the jackpot underneath when it is on. */
export function createNamePlateTexture(
  boardName: string,
  potLabel: string | null,
  maxAnisotropy: number,
) {
  const { canvas, ctx } = makeCanvas(1024, 256)
  if (ctx) {
    ctx.fillStyle = ENAMEL.blue
    ctx.fillRect(0, 0, 1024, 256)
    ctx.strokeStyle = ENAMEL.white
    ctx.lineWidth = 10
    ctx.beginPath()
    ctx.roundRect(20, 20, 984, 216, 26)
    ctx.stroke()
    ctx.fillStyle = ENAMEL.white
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    let size = potLabel ? 112 : 150
    const text = boardName.toUpperCase()
    do {
      ctx.font = font(size, false)
      size -= 6
    } while (ctx.measureText(text).width > 900 && size > 40)
    ctx.fillText(text, 512, potLabel ? 102 : 136)
    if (potLabel) {
      ctx.fillStyle = ENAMEL.yellow
      ctx.font = font(62, true)
      ctx.fillText(potLabel, 512, 192)
    }
  }
  return toTexture(canvas, maxAnisotropy)
}

/** Patterned encaustic cement tile (gạch bông), one repeat = one tile. */
export function createCementTileTexture(
  colors: { base: string; a: string; b: string },
  maxAnisotropy: number,
) {
  const { canvas, ctx } = makeCanvas(256, 256)
  if (ctx) {
    ctx.fillStyle = colors.base
    ctx.fillRect(0, 0, 256, 256)
    ctx.fillStyle = colors.a
    for (const [x, y] of [
      [0, 0],
      [256, 0],
      [0, 256],
      [256, 256],
    ] as const) {
      ctx.beginPath()
      ctx.arc(x, y, 84, 0, 7)
      ctx.fill()
    }
    ctx.fillStyle = colors.base
    for (const [x, y] of [
      [0, 0],
      [256, 0],
      [0, 256],
      [256, 256],
    ] as const) {
      ctx.beginPath()
      ctx.arc(x, y, 56, 0, 7)
      ctx.fill()
    }
    ctx.translate(128, 128)
    for (let i = 0; i < 8; i += 1) {
      ctx.rotate(Math.PI / 4)
      ctx.fillStyle = i % 2 ? colors.b : colors.a
      ctx.beginPath()
      ctx.ellipse(0, -48, 15, 42, 0, 0, 7)
      ctx.fill()
    }
    ctx.fillStyle = colors.base
    ctx.beginPath()
    ctx.arc(0, 0, 14, 0, 7)
    ctx.fill()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.strokeStyle = 'rgba(0,0,0,.28)'
    ctx.lineWidth = 3
    ctx.strokeRect(0, 0, 256, 256)
  }
  const tex = toTexture(canvas, maxAnisotropy)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  return tex
}

const DIE_PIPS: Record<number, ReadonlyArray<[number, number]>> = {
  1: [[0, 0]],
  2: [
    [-1, -1],
    [1, 1],
  ],
  3: [
    [-1, -1],
    [0, 0],
    [1, 1],
  ],
  4: [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ],
  5: [
    [-1, -1],
    [1, -1],
    [0, 0],
    [-1, 1],
    [1, 1],
  ],
  6: [
    [-1, -1],
    [1, -1],
    [-1, 0],
    [1, 0],
    [-1, 1],
    [1, 1],
  ],
}

/** Transparent pip decal. Red 1 and 4 follow the dice sold across East Asia. */
export function createPipTexture(value: number, maxAnisotropy: number): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 256)
  if (ctx) {
    const red = value === 1 || value === 4
    const r = value === 1 ? 44 : 25
    for (const [x, y] of DIE_PIPS[value] ?? []) {
      const px = 128 + x * 64
      const py = 128 + y * 64
      const grad = ctx.createRadialGradient(px - r * 0.2, py - r * 0.35, r * 0.1, px, py, r)
      grad.addColorStop(0, red ? '#8E120D' : '#050B18')
      grad.addColorStop(1, red ? ENAMEL.red : '#1C2B4B')
      ctx.fillStyle = grad
      ctx.beginPath()
      ctx.arc(px, py, r, 0, 7)
      ctx.fill()
    }
  }
  return toTexture(canvas, maxAnisotropy)
}

export function createCardDeckTexture(
  label: string,
  deck: 'luck' | 'market',
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(360, 490)
  if (ctx) {
    const tile = { kind: 'event', deck, name: { vi: label, en: label } } as Tile
    const skin = tileSkin(tile)
    ctx.fillStyle = skin.bg
    ctx.fillRect(0, 0, 360, 490)
    ctx.strokeStyle = skin.fg
    ctx.lineWidth = 8
    ctx.beginPath()
    ctx.roundRect(20, 20, 320, 450, 26)
    ctx.stroke()
    drawEmblem(ctx, tile, 180, 200, 210, skin.fg, skin.accent)
    ctx.fillStyle = skin.fg
    drawLines(ctx, fitText(ctx, label, 280, 100, 64), 180, 352)
  }
  return toTexture(canvas, maxAnisotropy)
}

/** Floating "+$200" or dice-total label. */
export function createMoneyTexture(text: string, color: string): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(512, 160)
  if (ctx) {
    ctx.font = font(104, false)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineJoin = 'round'
    ctx.lineWidth = 26
    ctx.strokeStyle = ENAMEL.ink
    ctx.strokeText(text, 256, 84, 480)
    ctx.fillStyle = color
    ctx.fillText(text, 256, 84, 480)
  }
  return toTexture(canvas, 4)
}

export function createPawnCapTexture(token: string, color: string): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(128, 128)
  if (ctx) {
    ctx.fillStyle = color
    ctx.fillRect(0, 0, 128, 128)
    ctx.fillStyle = '#FFFFFF'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = font(64, false)
    ctx.fillText(token.slice(0, 1).toUpperCase(), 64, 68)
  }
  return toTexture(canvas, 4)
}
