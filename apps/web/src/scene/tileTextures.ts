import type { Tile } from '@antitrust/content'
import * as THREE from 'three'
import type { Lang } from '../i18n'
import { pickText } from '../i18n'

function setupTexture(canvas: HTMLCanvasElement, maxAnisotropy: number): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = Math.max(1, Math.min(8, maxAnisotropy))
  tex.needsUpdate = true
  return tex
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let current = ''

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate
    } else {
      if (current) lines.push(current)
      current = word
      if (lines.length === maxLines - 1) break
    }
  }
  if (current && lines.length < maxLines) {
    let tail = current
    while (ctx.measureText(tail).width > maxWidth && tail.length > 2) {
      tail = `${tail.slice(0, -2)}…`
    }
    lines.push(tail)
  }
  return lines
}

function drawTileEmblem(
  ctx: CanvasRenderingContext2D,
  kind: Tile['kind'],
  deck: 'luck' | 'market' | undefined,
  cx: number,
  cy: number,
  size: number,
) {
  ctx.save()
  ctx.translate(cx, cy)
  ctx.lineWidth = Math.max(3, size * 0.085)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const r = size * 0.38

  switch (kind) {
    case 'start':
      ctx.strokeStyle = '#2B4A3E'
      ctx.fillStyle = '#FF7A3D'
      ctx.beginPath()
      ctx.moveTo(-r * 0.65, r * 0.75)
      ctx.lineTo(-r * 0.65, -r * 0.75)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(-r * 0.65, -r * 0.75)
      ctx.lineTo(r * 0.75, -r * 0.3)
      ctx.lineTo(-r * 0.65, r * 0.15)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      break
    case 'jail':
    case 'goToJail':
      ctx.strokeStyle = kind === 'goToJail' ? '#C22F2F' : '#8A4E08'
      ctx.strokeRect(-r * 0.7, -r * 0.6, r * 1.4, r * 1.2)
      for (const frac of [-0.35, 0, 0.35]) {
        ctx.beginPath()
        ctx.moveTo(r * frac, -r * 0.6)
        ctx.lineTo(r * frac, r * 0.6)
        ctx.stroke()
      }
      break
    case 'parking':
      ctx.fillStyle = '#DCEFD8'
      ctx.strokeStyle = '#2B4A3E'
      ctx.beginPath()
      ctx.roundRect(-r * 0.75, -r * 0.75, r * 1.5, r * 1.5, r * 0.25)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = '#2B4A3E'
      ctx.font = `800 ${Math.round(size * 0.56)}px "Nunito Variable", "Nunito", sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('P', 0, size * 0.02)
      break
    case 'rail':
      ctx.strokeStyle = '#1F2933'
      ctx.fillStyle = '#EDE2CE'
      ctx.beginPath()
      ctx.roundRect(-r * 0.6, -r * 0.7, r * 1.2, r * 1.15, r * 0.2)
      ctx.fill()
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(-r * 0.55, -r * 0.1)
      ctx.lineTo(r * 0.55, -r * 0.1)
      ctx.moveTo(-r * 0.4, r * 0.45)
      ctx.lineTo(-r * 0.6, r * 0.78)
      ctx.moveTo(r * 0.4, r * 0.45)
      ctx.lineTo(r * 0.6, r * 0.78)
      ctx.stroke()
      break
    case 'utility':
      ctx.fillStyle = '#F4C05A'
      ctx.strokeStyle = '#1F2933'
      ctx.beginPath()
      ctx.moveTo(r * 0.15, -r * 0.85)
      ctx.lineTo(-r * 0.55, r * 0.05)
      ctx.lineTo(r * 0.05, r * 0.05)
      ctx.lineTo(-r * 0.15, r * 0.85)
      ctx.lineTo(r * 0.55, -r * 0.1)
      ctx.lineTo(-r * 0.05, -r * 0.1)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      break
    case 'tax':
      ctx.fillStyle = '#FEE2E2'
      ctx.strokeStyle = '#C22F2F'
      ctx.beginPath()
      ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = '#C22F2F'
      ctx.font = `800 ${Math.round(size * 0.48)}px "Nunito Variable", "Nunito", sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('$', 0, size * 0.02)
      break
    case 'event': {
      const bg = deck === 'luck' ? '#FF7A3D' : '#2B4A3E'
      ctx.fillStyle = bg
      ctx.strokeStyle = '#1F2933'
      ctx.beginPath()
      ctx.roundRect(-r * 0.58, -r * 0.72, r * 1.16, r * 1.44, r * 0.2)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = '#F6EFE2'
      ctx.font = `800 ${Math.round(size * 0.48)}px "Nunito Variable", "Nunito", sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(deck === 'luck' ? '?' : '!', 0, size * 0.02)
      break
    }
    default:
      break
  }

  ctx.restore()
}

export function createTileTexture(
  tile: Tile,
  corner: boolean,
  groupColor: string | null,
  priceText: string | null,
  lang: Lang,
  mortgaged: boolean,
  ownerColor: string | null,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const width = corner ? 320 : 256
  const height = corner ? 320 : 368
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return setupTexture(canvas, maxAnisotropy)

  // Cream paper base
  ctx.fillStyle = corner ? '#EDE2CE' : '#F6EFE2'
  ctx.fillRect(0, 0, width, height)

  // Subtle paper vignette border
  ctx.strokeStyle = 'rgba(31, 41, 51, 0.35)'
  ctx.lineWidth = 8
  ctx.strokeRect(4, 4, width - 8, height - 8)

  // District header band for properties
  const bandH = groupColor ? 74 : 0
  if (groupColor) {
    ctx.fillStyle = groupColor
    ctx.fillRect(8, 8, width - 16, bandH)
    ctx.strokeStyle = '#1F2933'
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.moveTo(8, 8 + bandH)
    ctx.lineTo(width - 8, 8 + bandH)
    ctx.stroke()
  }

  // Tile name
  const name = pickText(tile.name, lang)
  const hasEmblem = tile.kind !== 'property'
  ctx.fillStyle = '#1F2933'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  ctx.font = corner
    ? '800 32px "Nunito Variable", "Nunito", "Plus Jakarta Sans Variable", sans-serif'
    : '800 28px "Nunito Variable", "Nunito", "Plus Jakarta Sans Variable", sans-serif'

  const textTop = corner ? 42 : groupColor ? bandH + 28 : 26
  const lines = wrapText(ctx, name, width - 34, 3)
  lines.forEach((line, idx) => {
    ctx.fillText(line, width / 2, textTop + idx * (corner ? 36 : 33))
  })

  if (hasEmblem) {
    const emblemY = corner ? 205 : 196
    drawTileEmblem(
      ctx,
      tile.kind,
      tile.kind === 'event' ? tile.deck : undefined,
      width / 2,
      emblemY,
      corner ? 128 : 108,
    )
  }

  if (priceText) {
    ctx.fillStyle = '#8A4E08'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'bottom'
    ctx.font = '800 30px "Plus Jakarta Sans Variable", "Nunito Variable", sans-serif'
    ctx.fillText(priceText, width / 2, height - 24)
  }

  // Owner ribbon along bottom edge
  if (ownerColor) {
    ctx.fillStyle = ownerColor
    ctx.fillRect(8, height - 18, width - 16, 12)
  }

  // Mortgaged diagonal red hatching
  if (mortgaged) {
    ctx.save()
    ctx.strokeStyle = 'rgba(194, 47, 47, 0.42)'
    ctx.lineWidth = 14
    for (let x = -height; x < width + height; x += 48) {
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x + height, height)
      ctx.stroke()
    }
    ctx.restore()
  }

  return setupTexture(canvas, maxAnisotropy)
}

export function createWoodTexture(baseHex: string, grainHex: string, maxAnisotropy: number) {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.fillStyle = baseHex
    ctx.fillRect(0, 0, 256, 256)
    ctx.strokeStyle = grainHex
    for (let y = 0; y < 256; y += 8) {
      ctx.globalAlpha = 0.08 + ((y * 17) % 10) * 0.012
      ctx.lineWidth = 1.5 + ((y * 7) % 3)
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.bezierCurveTo(85, y + ((y % 16) - 8) * 0.6, 170, y - ((y % 12) - 6) * 0.6, 256, y)
      ctx.stroke()
    }
    ctx.globalAlpha = 1
  }
  const tex = setupTexture(canvas, maxAnisotropy)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  return tex
}

export function createFeltCenterTexture(
  boardName: string,
  potLabel: string | null,
  maxAnisotropy: number,
  feltColors: readonly [string, string, string] = ['#3C6A57', '#2B4A3E', '#1F372E'],
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 1024
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const grad = ctx.createRadialGradient(460, 420, 80, 512, 512, 680)
    grad.addColorStop(0, feltColors[0])
    grad.addColorStop(0.55, feltColors[1])
    grad.addColorStop(1, feltColors[2])
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, 1024, 1024)

    // Subtle stitched border
    ctx.strokeStyle = 'rgba(246, 239, 226, 0.25)'
    ctx.lineWidth = 5
    ctx.setLineDash([18, 14])
    ctx.strokeRect(42, 42, 940, 940)
    ctx.setLineDash([])

    // Board title in top center
    ctx.fillStyle = '#F6EFE2'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = '800 84px "Nunito Variable", "Nunito", sans-serif'
    ctx.fillText(boardName, 512, 165)

    // Subtle brass divider under title
    ctx.strokeStyle = 'rgba(244, 192, 90, 0.65)'
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.moveTo(350, 224)
    ctx.lineTo(674, 224)
    ctx.stroke()

    if (potLabel) {
      ctx.fillStyle = '#F4C05A'
      ctx.strokeStyle = '#1F2933'
      ctx.lineWidth = 5
      ctx.beginPath()
      ctx.roundRect(352, 795, 320, 68, 34)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = '#1F2933'
      ctx.font = '800 34px "Plus Jakarta Sans Variable", "Nunito Variable", sans-serif'
      ctx.fillText(potLabel, 512, 830)
    }
  }
  return setupTexture(canvas, maxAnisotropy)
}

const DIE_PIPS: Record<number, ReadonlyArray<[number, number]>> = {
  1: [[128, 128]],
  2: [
    [68, 68],
    [188, 188],
  ],
  3: [
    [68, 68],
    [128, 128],
    [188, 188],
  ],
  4: [
    [68, 68],
    [188, 68],
    [68, 188],
    [188, 188],
  ],
  5: [
    [68, 68],
    [188, 68],
    [128, 128],
    [68, 188],
    [188, 188],
  ],
  6: [
    [68, 62],
    [188, 62],
    [68, 128],
    [188, 128],
    [68, 194],
    [188, 194],
  ],
}

function createDieFaceMaterial(value: number, maxAnisotropy: number): THREE.MeshStandardMaterial {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.fillStyle = '#FBF6EC'
    ctx.fillRect(0, 0, 256, 256)
    ctx.strokeStyle = '#DFC9A9'
    ctx.lineWidth = 14
    ctx.beginPath()
    ctx.roundRect(14, 14, 228, 228, 34)
    ctx.stroke()

    ctx.fillStyle = value === 1 ? '#C22F2F' : '#1F2933'
    for (const [cx, cy] of DIE_PIPS[value] ?? []) {
      ctx.beginPath()
      ctx.arc(cx, cy, 24, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  return new THREE.MeshStandardMaterial({
    map: setupTexture(canvas, maxAnisotropy),
    roughness: 0.35,
    metalness: 0.04,
  })
}

/** Matches dieTargetRotation face order: [+X: 3, -X: 4, +Y: 1, -Y: 6, +Z: 2, -Z: 5]. */
export function createDiceMaterials(maxAnisotropy: number): THREE.MeshStandardMaterial[] {
  return [3, 4, 1, 6, 2, 5].map((value) => createDieFaceMaterial(value, maxAnisotropy))
}

export function createCardDeckTexture(
  label: string,
  bgHex: string,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 384
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.fillStyle = bgHex
    ctx.fillRect(0, 0, 256, 384)
    ctx.strokeStyle = '#F6EFE2'
    ctx.lineWidth = 10
    ctx.beginPath()
    ctx.roundRect(18, 18, 220, 348, 20)
    ctx.stroke()

    ctx.fillStyle = '#F6EFE2'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = '800 32px "Nunito Variable", "Nunito", sans-serif'
    ctx.fillText(label, 128, 192)
  }
  return setupTexture(canvas, maxAnisotropy)
}

export function createPawnCapTexture(token: string, color: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.fillStyle = color
    ctx.fillRect(0, 0, 128, 128)
    ctx.strokeStyle = '#1F2933'
    ctx.lineWidth = 8
    ctx.beginPath()
    ctx.arc(64, 64, 58, 0, Math.PI * 2)
    ctx.stroke()

    ctx.fillStyle = '#FFFDF9'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = '800 54px "Nunito Variable", "Nunito", sans-serif'
    ctx.fillText(token.slice(0, 1).toUpperCase(), 64, 67)
  }
  return setupTexture(canvas, 4)
}
