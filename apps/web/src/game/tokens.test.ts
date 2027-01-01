import { describe, expect, it } from 'vitest'
import { TOKEN_NAMES } from './board'
import {
  defaultAppearance,
  FEATURED_TOKENS,
  getTokenSpec,
  isValidHexColor,
  isValidTokenId,
  pickNextUnusedAppearance,
  TOKEN_SWATCHES,
} from './tokens'

const EMOJI_RE = /\p{Extended_Pictographic}/u
const HEX_RE = /^#[0-9A-Fa-f]{6}$/

describe('token catalog & appearance helpers', () => {
  it('defines 12 unique sculpted featured tokens with bilingual emoji-free labels', () => {
    const expectedIds = [
      'crown',
      'rocket',
      'rook',
      'gem',
      'ship',
      'lantern',
      'knight',
      'tower',
      'star',
      'shield',
      'train',
      'pawn',
    ]
    expect(FEATURED_TOKENS.map((t) => t.id)).toEqual(expectedIds)
    expect(new Set(FEATURED_TOKENS.map((t) => t.id)).size).toBe(12)

    for (const spec of FEATURED_TOKENS) {
      expect(TOKEN_NAMES).toContain(spec.id)
      expect(spec.name.vi.length).toBeGreaterThan(0)
      expect(spec.name.en.length).toBeGreaterThan(0)
      expect(spec.tagline.vi.length).toBeGreaterThan(0)
      expect(spec.tagline.en.length).toBeGreaterThan(0)
      expect(EMOJI_RE.test(spec.name.vi + spec.name.en + spec.tagline.vi + spec.tagline.en)).toBe(
        false,
      )
    }
  })

  it('defines 12 unique 6-digit hex tabletop swatches with bilingual names', () => {
    expect(TOKEN_SWATCHES).toHaveLength(12)
    expect(new Set(TOKEN_SWATCHES.map((s) => s.hex.toUpperCase())).size).toBe(12)
    for (const swatch of TOKEN_SWATCHES) {
      expect(swatch.hex).toMatch(HEX_RE)
      expect(swatch.name.vi.length).toBeGreaterThan(0)
      expect(swatch.name.en.length).toBeGreaterThan(0)
    }
  })

  it('validates token ids and hex colors accurately', () => {
    expect(isValidTokenId('ship')).toBe(true)
    expect(isValidTokenId('compass')).toBe(true) // legacy TOKEN_NAMES entry
    expect(isValidTokenId('unknown_shape')).toBe(false)
    expect(isValidTokenId('')).toBe(false)

    expect(isValidHexColor('#0F766E')).toBe(true)
    expect(isValidHexColor('#0f766e')).toBe(true)
    expect(isValidHexColor('#123')).toBe(false)
    expect(isValidHexColor('red')).toBe(false)
  })

  it('picks the first unused shape and color and wraps cleanly when all 12 are used', () => {
    const first = pickNextUnusedAppearance(new Set(), new Set(), 0)
    expect(first).toEqual({
      token: FEATURED_TOKENS[0]?.id,
      color: TOKEN_SWATCHES[0]?.hex,
    })

    const usedTokens = new Set(['crown', 'rocket'])
    const usedColors = new Set([TOKEN_SWATCHES[0]?.hex ?? '', TOKEN_SWATCHES[1]?.hex ?? ''])
    const next = pickNextUnusedAppearance(usedTokens, usedColors, 0)
    expect(next).toEqual({
      token: 'rook',
      color: TOKEN_SWATCHES[2]?.hex,
    })

    // Full saturation falls back deterministically by index
    const allTokens = new Set<string>(FEATURED_TOKENS.map((t) => t.id))
    const allColors = new Set<string>(TOKEN_SWATCHES.map((s) => s.hex))
    expect(pickNextUnusedAppearance(allTokens, allColors, 14)).toEqual(defaultAppearance(14))
  })

  it('looks up token spec for featured ids and returns undefined for unknown', () => {
    expect(getTokenSpec('train')?.id).toBe('train')
    expect(getTokenSpec('nonexistent')).toBeUndefined()
  })
})
