import type { LobbyEmoteKind, WarmupScore } from '@antitrust/net'
import type { Lang } from '../i18n'

export const MAX_WARMUP_SCORES = 30

export interface DiceRollOutcome {
  total: number
  isDoubles: boolean
  isBoxcars: boolean
  isSnakeEyes: boolean
  isNewRecord: boolean
  streak: number
}

export interface RecordRollResult {
  scores: WarmupScore[]
  outcome: DiceRollOutcome
}

export function rollWarmupDice(rng: () => number = Math.random): [number, number] {
  const die = () => Math.min(6, Math.max(1, Math.floor(rng() * 6) + 1))
  return [die(), die()]
}

function compareScores(a: WarmupScore, b: WarmupScore): number {
  if (b.bestTotal !== a.bestTotal) return b.bestTotal - a.bestTotal
  if (b.doublesCount !== a.doublesCount) return b.doublesCount - a.doublesCount
  const sumA = a.lastDice[0] + a.lastDice[1]
  const sumB = b.lastDice[0] + b.lastDice[1]
  if (sumB !== sumA) return sumB - sumA
  if (a.rolls !== b.rolls) return a.rolls - b.rolls
  return a.name.localeCompare(b.name)
}

export function recordDiceRoll(
  scores: readonly WarmupScore[],
  actorKey: string,
  name: string,
  dice: readonly [number, number],
): RecordRollResult {
  const d1 = Math.min(6, Math.max(1, Math.round(dice[0])))
  const d2 = Math.min(6, Math.max(1, Math.round(dice[1])))
  const total = d1 + d2
  const isDoubles = d1 === d2
  const isBoxcars = total === 12
  const isSnakeEyes = total === 2
  const isHot = total >= 8 || isDoubles

  const existing = scores.find((s) => s.actorKey === actorKey)
  const isNewRecord = existing ? total > existing.bestTotal : true
  const streak = isHot ? (existing?.streak ?? 0) + 1 : 0

  const nextEntry: WarmupScore = existing
    ? {
        actorKey,
        name: name.trim() || existing.name,
        bestTotal: Math.max(existing.bestTotal, total),
        lastDice: [d1, d2],
        rolls: existing.rolls + 1,
        doublesCount: existing.doublesCount + (isDoubles ? 1 : 0),
        streak,
      }
    : {
        actorKey,
        name: name.trim() || actorKey,
        bestTotal: total,
        lastDice: [d1, d2],
        rolls: 1,
        doublesCount: isDoubles ? 1 : 0,
        streak,
      }

  const nextScores = [...scores.filter((s) => s.actorKey !== actorKey), nextEntry]
    .sort(compareScores)
    .slice(0, MAX_WARMUP_SCORES)

  return {
    scores: nextScores,
    outcome: {
      total,
      isDoubles,
      isBoxcars,
      isSnakeEyes,
      isNewRecord,
      streak,
    },
  }
}

const BOT_CHAT_REPLIES: Record<Lang, readonly string[]> = {
  vi: [
    'Sẵn sàng rồi, chia bàn thôi!',
    'Hôm nay tay mình ấm lắm đó.',
    'Ai lắc trước lấy hên đi nào!',
    'Nhường bạn đất rẻ, còn phố đẹp để mình nhé.',
    'Đợi chút mình pha ly cà phê rồi vô liền.',
    'Lắc ra đôi 6 xem ai phá nổi kỷ lục nào!',
  ],
  en: [
    'Ready whenever you are, let us roll!',
    'My dice hand feels lucky today.',
    'Someone roll the opener for good luck!',
    'You take the cheap lots, I will take the boardwalk.',
    'Grabbing a quick coffee, then I am all in.',
    'Let us see who can beat a double six!',
  ],
}

const BOT_CHAT_CONTEXT_REPLIES: Record<
  Lang,
  {
    dice: readonly string[]
    start: readonly string[]
    ready: readonly string[]
  }
> = {
  vi: {
    dice: ['Để mình thử vận may liền!', 'Xí ngầu này có vẻ hợp phong thủy đấy.'],
    start: ['Bấm Bắt đầu thôi, máu lửa rồi!', 'Khai cuộc đi bạn ơi!'],
    ready: ['Mình cũng sẵn sàng từ nãy rồi!', 'Đủ quân rồi, vô trận thôi.'],
  },
  en: {
    dice: ['Let me try my luck right now!', 'These dice look lucky today.'],
    start: ['Hit Start, I am warmed up!', 'Let us kick this match off!'],
    ready: ['Already locked in and ready!', 'Full table vibes — let us play.'],
  },
}

export function pickBotChatReply(
  lang: Lang,
  userMessage: string,
  rng: () => number = Math.random,
): string {
  const lower = userMessage.toLowerCase()
  const contextual = BOT_CHAT_CONTEXT_REPLIES[lang]
  let pool: readonly string[] = BOT_CHAT_REPLIES[lang]
  if (
    lower.includes('xí ngầu') ||
    lower.includes('lắc') ||
    lower.includes('dice') ||
    lower.includes('roll')
  ) {
    pool = contextual.dice
  } else if (lower.includes('bắt đầu') || lower.includes('mở ván') || lower.includes('start')) {
    pool = contextual.start
  } else if (lower.includes('sẵn sàng') || lower.includes('ready')) {
    pool = contextual.ready
  }
  const idx = Math.min(pool.length - 1, Math.max(0, Math.floor(rng() * pool.length)))
  return pool[idx] ?? pool[0] ?? 'GG!'
}

const BOT_INTERACT_REPLIES: Record<
  Lang,
  Record<LobbyEmoteKind, readonly { emote: LobbyEmoteKind; text: string }[]>
> = {
  vi: {
    cheers: [
      { emote: 'cheers', text: 'Cụng ly lại nè, chúc bạn may mắn!' },
      { emote: 'applause', text: 'Uống miếng trà đá rồi vô bàn nha.' },
    ],
    poke: [
      { emote: 'poke', text: 'Ném lại nè! Đừng hòng chọc mình.' },
      { emote: 'wave', text: 'Mình còn tỉnh mà, chuẩn bị tinh thần đi!' },
    ],
    wave: [
      { emote: 'wave', text: 'Chào bạn nha, chơi vui vẻ!' },
      { emote: 'cheers', text: 'Chào cả bàn, hôm nay quyết thắng lớn!' },
    ],
    applause: [
      { emote: 'applause', text: 'Cảm ơn nhiều, cùng bùng nổ nào!' },
      { emote: 'cheers', text: 'Quá đỉnh luôn!' },
    ],
  },
  en: {
    cheers: [
      { emote: 'cheers', text: 'Cheers back! Good luck at the table.' },
      { emote: 'applause', text: 'Sip and shuffle, let us do this!' },
    ],
    poke: [
      { emote: 'poke', text: 'Tossing one right back at you!' },
      { emote: 'wave', text: 'Hey, I am paying attention!' },
    ],
    wave: [
      { emote: 'wave', text: 'Hey there, ready for a fun game!' },
      { emote: 'cheers', text: 'Hello everyone, best of luck!' },
    ],
    applause: [
      { emote: 'applause', text: 'Thanks! Let us bring the energy.' },
      { emote: 'cheers', text: 'Right back at you!' },
    ],
  },
}

export function pickBotInteractReply(
  lang: Lang,
  incoming: LobbyEmoteKind,
  rng: () => number = Math.random,
): { emote: LobbyEmoteKind; text: string } {
  const pool = BOT_INTERACT_REPLIES[lang][incoming]
  const idx = Math.min(pool.length - 1, Math.max(0, Math.floor(rng() * pool.length)))
  return pool[idx] ?? { emote: 'wave', text: 'GG!' }
}
