import { TOKEN_NAMES } from './board'

export type FeaturedTokenId =
  | 'crown'
  | 'rocket'
  | 'rook'
  | 'gem'
  | 'ship'
  | 'lantern'
  | 'knight'
  | 'tower'
  | 'star'
  | 'shield'
  | 'train'
  | 'pawn'

export interface FeaturedTokenSpec {
  id: FeaturedTokenId
  name: { vi: string; en: string }
  tagline: { vi: string; en: string }
}

export interface TokenSwatch {
  hex: string
  name: { vi: string; en: string }
}

export interface TokenAppearance {
  token: string
  color: string
}

const VALID_TOKEN_SET = new Set<string>(TOKEN_NAMES)
const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/

/** 12 sculpted tabletop figurines with unmistakable silhouettes in 2D and 3D. */
export const FEATURED_TOKENS: readonly FeaturedTokenSpec[] = [
  {
    id: 'crown',
    name: { vi: 'Vương miện', en: 'Crown' },
    tagline: { vi: 'Đỉnh cao quyền lực bàn cờ', en: 'Royal peak of the tabletop' },
  },
  {
    id: 'rocket',
    name: { vi: 'Tên lửa', en: 'Rocket' },
    tagline: { vi: 'Vút qua xuất phát thần tốc', en: 'Blast straight past GO' },
  },
  {
    id: 'rook',
    name: { vi: 'Xe thành', en: 'Fortress' },
    tagline: { vi: 'Pháo đài thu tô kiên cố', en: 'Walled rent-collecting bastion' },
  },
  {
    id: 'gem',
    name: { vi: 'Kim cương', en: 'Diamond' },
    tagline: { vi: 'Lấp lánh góc đại gia', en: 'Faceted centerpiece jewel' },
  },
  {
    id: 'ship',
    name: { vi: 'Thuyền buồm', en: 'Sailboat' },
    tagline: { vi: 'Lướt sóng quanh hồ lớn', en: 'Gliding across the harbor' },
  },
  {
    id: 'lantern',
    name: { vi: 'Đèn lồng', en: 'Lantern' },
    tagline: { vi: 'Hơi thở Phố Cổ ấm áp', en: 'Warm Old Quarter glow' },
  },
  {
    id: 'knight',
    name: { vi: 'Chiến mã', en: 'Knight' },
    tagline: { vi: 'Nước đi bất ngờ đầy táo bạo', en: 'Bold unexpected leaps' },
  },
  {
    id: 'tower',
    name: { vi: 'Tháp rùa', en: 'Spire' },
    tagline: { vi: 'Dấu ấn mái tầng cổ kính', en: 'Three-tier lakeside spire' },
  },
  {
    id: 'star',
    name: { vi: 'Ngôi sao', en: 'Star' },
    tagline: { vi: 'Tâm điểm mọi ván đấu', en: 'Spotlight of every match' },
  },
  {
    id: 'shield',
    name: { vi: 'Khiên hiệp sĩ', en: 'Shield' },
    tagline: { vi: 'Vững vàng trước bão thuê', en: 'Steady under heavy rent' },
  },
  {
    id: 'train',
    name: { vi: 'Đầu máy', en: 'Locomotive' },
    tagline: { vi: 'Băng băng nắm tuyến ga', en: 'Chugging across every rail' },
  },
  {
    id: 'pawn',
    name: { vi: 'Quân cổ điển', en: 'Classic Pawn' },
    tagline: { vi: 'Gỗ tiện chuẩn mực vượt thời gian', en: 'Timeless turned-wood piece' },
  },
]

/** 12 high-contrast enamel paint colors tuned for cream paper tiles and felt mats. */
export const TOKEN_SWATCHES: readonly TokenSwatch[] = [
  { hex: '#DC2626', name: { vi: 'Đỏ son', en: 'Vermilion' } },
  { hex: '#EA580C', name: { vi: 'Cam gốm', en: 'Terracotta' } },
  { hex: '#D97706', name: { vi: 'Vàng hổ phách', en: 'Amber' } },
  { hex: '#15803D', name: { vi: 'Xanh ngọc lục', en: 'Forest' } },
  { hex: '#0F766E', name: { vi: 'Xanh cổ vịt', en: 'Teal' } },
  { hex: '#0369A1', name: { vi: 'Xanh đại dương', en: 'Cerulean' } },
  { hex: '#2563EB', name: { vi: 'Xanh coban', en: 'Cobalt' } },
  { hex: '#4F46E5', name: { vi: 'Xanh chàm', en: 'Indigo' } },
  { hex: '#7E22CE', name: { vi: 'Tím mận', en: 'Plum' } },
  { hex: '#BE185D', name: { vi: 'Hồng ruby', en: 'Berry' } },
  { hex: '#854D0E', name: { vi: 'Nâu đồng', en: 'Bronze' } },
  { hex: '#334155', name: { vi: 'Xám đá phiến', en: 'Slate' } },
]

export function isValidTokenId(raw: string): boolean {
  return VALID_TOKEN_SET.has(raw)
}

export function isValidHexColor(raw: string): boolean {
  return HEX_COLOR_RE.test(raw)
}

export function getTokenSpec(token: string): FeaturedTokenSpec | undefined {
  return FEATURED_TOKENS.find((t) => t.id === token)
}

export function defaultAppearance(index: number): TokenAppearance {
  const safe = Math.max(0, index)
  const tok = FEATURED_TOKENS[safe % FEATURED_TOKENS.length] ?? FEATURED_TOKENS[0]
  const sw = TOKEN_SWATCHES[safe % TOKEN_SWATCHES.length] ?? TOKEN_SWATCHES[0]
  return {
    token: tok ? tok.id : 'pawn',
    color: sw ? sw.hex : '#334155',
  }
}

export function pickNextUnusedAppearance(
  usedTokens: ReadonlySet<string>,
  usedColors: ReadonlySet<string>,
  fallbackIndex: number,
): TokenAppearance {
  const normalizedUsedColors = new Set([...usedColors].map((c) => c.toUpperCase()))
  const unusedToken = FEATURED_TOKENS.find((t) => !usedTokens.has(t.id))
  const unusedSwatch = TOKEN_SWATCHES.find((s) => !normalizedUsedColors.has(s.hex.toUpperCase()))
  const fallback = defaultAppearance(fallbackIndex)
  return {
    token: unusedToken ? unusedToken.id : fallback.token,
    color: unusedSwatch ? unusedSwatch.hex : fallback.color,
  }
}
