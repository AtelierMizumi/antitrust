import type { WarmupScore } from '@antitrust/net'
import { describe, expect, it } from 'vitest'
import {
  pickBotChatReply,
  pickBotInteractReply,
  recordDiceRoll,
  rollWarmupDice,
} from './lobbyLounge'

const EMOJI_RE = /\p{Extended_Pictographic}/u

describe('lobbyLounge pure helpers', () => {
  it('rolls two dice in [1, 6] using injected deterministic RNG', () => {
    expect(rollWarmupDice(() => 0)).toEqual([1, 1])
    expect(rollWarmupDice(() => 0.9999)).toEqual([6, 6])
    const seq = [0.2, 0.7]
    let i = 0
    expect(rollWarmupDice(() => seq[i++] ?? 0)).toEqual([2, 5])
  })

  it('records dice rolls immutably, tracks streaks, doubles, and sorts leaderboard', () => {
    const initial: WarmupScore[] = []
    const r1 = recordDiceRoll(initial, 'p1', 'Lan', [2, 3])
    expect(initial).toHaveLength(0)
    expect(r1.outcome).toEqual({
      total: 5,
      isDoubles: false,
      isBoxcars: false,
      isSnakeEyes: false,
      isNewRecord: true,
      streak: 0,
    })
    expect(r1.scores).toEqual([
      {
        actorKey: 'p1',
        name: 'Lan',
        bestTotal: 5,
        lastDice: [2, 3],
        rolls: 1,
        doublesCount: 0,
        streak: 0,
      },
    ])

    // Hot roll (>= 8) increments streak and sets new record
    const r2 = recordDiceRoll(r1.scores, 'p1', 'Lan', [4, 5])
    expect(r2.outcome.total).toBe(9)
    expect(r2.outcome.isNewRecord).toBe(true)
    expect(r2.outcome.streak).toBe(1)

    // Doubles below 8 still increment streak and doublesCount
    const r3 = recordDiceRoll(r2.scores, 'p1', 'Lan', [3, 3])
    expect(r3.outcome.isDoubles).toBe(true)
    expect(r3.outcome.isNewRecord).toBe(false)
    expect(r3.outcome.streak).toBe(2)
    expect(r3.scores[0]?.doublesCount).toBe(1)
    expect(r3.scores[0]?.bestTotal).toBe(9)

    // Cold roll resets streak
    const r4 = recordDiceRoll(r3.scores, 'p1', 'Lan', [1, 2])
    expect(r4.outcome.streak).toBe(0)
    expect(r4.scores[0]?.streak).toBe(0)

    // Boxcars from p2 tops the leaderboard
    const r5 = recordDiceRoll(r4.scores, 'p2', 'Minh', [6, 6])
    expect(r5.outcome.isBoxcars).toBe(true)
    expect(r5.outcome.isDoubles).toBe(true)
    expect(r5.outcome.isNewRecord).toBe(true)
    expect(r5.scores[0]?.actorKey).toBe('p2')
    expect(r5.scores[1]?.actorKey).toBe('p1')

    // Snake eyes flag
    const r6 = recordDiceRoll(r5.scores, 'p3', 'An', [1, 1])
    expect(r6.outcome.isSnakeEyes).toBe(true)
    expect(r6.outcome.isDoubles).toBe(true)
    expect(r6.outcome.streak).toBe(1)
  })

  it('caps leaderboard length at 30 players', () => {
    let scores: WarmupScore[] = []
    for (let i = 0; i < 35; i += 1) {
      scores = recordDiceRoll(scores, `p${i}`, `Player ${i}`, [
        (i % 6) + 1,
        ((i + 2) % 6) + 1,
      ]).scores
    }
    expect(scores.length).toBeLessThanOrEqual(30)
  })

  it('breaks ties by doublesCount, then lastSum, then fewer rolls', () => {
    let scores: WarmupScore[] = []
    // a: best 10, 0 doubles, last 10, 1 roll
    scores = recordDiceRoll(scores, 'a', 'A', [4, 6]).scores
    // b: best 10, 1 double, last 10, 1 roll -> should beat a
    scores = recordDiceRoll(scores, 'b', 'B', [5, 5]).scores
    // c: best 10, 0 doubles, last 10, 2 rolls -> below a
    scores = recordDiceRoll(scores, 'c', 'C', [1, 2]).scores
    scores = recordDiceRoll(scores, 'c', 'C', [4, 6]).scores
    expect(scores.map((s) => s.actorKey)).toEqual(['b', 'a', 'c'])
  })

  it('returns localized, emoji-free bot replies for chat and interactions', () => {
    const validEmotes = ['cheers', 'poke', 'wave', 'applause']
    for (const lang of ['vi', 'en'] as const) {
      for (const sample of [0, 0.4, 0.85]) {
        const reply = pickBotChatReply(lang, 'hello', () => sample)
        expect(reply.length).toBeGreaterThan(0)
        expect(EMOJI_RE.test(reply)).toBe(false)
      }
      for (const emote of validEmotes as Array<'cheers' | 'poke' | 'wave' | 'applause'>) {
        const back = pickBotInteractReply(lang, emote, () => 0.3)
        expect(validEmotes).toContain(back.emote)
        expect(back.text.length).toBeGreaterThan(0)
        expect(EMOJI_RE.test(back.text)).toBe(false)
      }
    }
  })
})
