import { classicMode } from '@antitrust/content'
import type { GameEvent } from '@antitrust/engine'
import { describe, expect, it } from 'vitest'
import { renderEvent } from './eventText'
import { buildFixtureGame } from './fixtures'

const seats = [
  { kind: 'human', name: 'An', difficulty: 'normal' },
  { kind: 'bot', name: 'Bình', difficulty: 'normal' },
] as const

describe('renderEvent trade events', () => {
  const game = buildFixtureGame(seats, classicMode.settings)

  it('renders tradeProposed, tradeAccepted, tradeRejected, tradeCancelled, and trade cash in vi and en', () => {
    const events: GameEvent[] = [
      {
        type: 'tradeProposed',
        tradeId: 1,
        from: 0,
        to: 1,
        offer: { cash: 100, tiles: [], jailCards: 0 },
        request: { cash: 0, tiles: [1], jailCards: 0 },
      },
      {
        type: 'tradeAccepted',
        tradeId: 1,
        from: 0,
        to: 1,
        offer: { cash: 100, tiles: [], jailCards: 0 },
        request: { cash: 0, tiles: [1], jailCards: 0 },
      },
      { type: 'tradeRejected', tradeId: 1, from: 0, to: 1 },
      { type: 'tradeCancelled', tradeId: 1, from: 0, to: 1 },
      {
        type: 'tradeCountered',
        tradeId: 2,
        previousTradeId: 1,
        from: 1,
        to: 0,
        offer: { cash: 0, tiles: [1], jailCards: 0 },
        request: { cash: 150, tiles: [], jailCards: 0 },
      },
      { type: 'cash', player: 0, amount: -100, reason: 'trade' },
    ]

    for (const lang of ['vi', 'en'] as const) {
      for (const ev of events) {
        const entry = renderEvent(game, ev, lang)
        expect(entry.text.length).toBeGreaterThan(0)
        expect(entry.text).not.toContain('log.')
      }
      expect(renderEvent(game, events[0] as GameEvent, lang).icon).toBe('trade')
      expect(renderEvent(game, events[1] as GameEvent, lang).icon).toBe('trade')
    }
  })
})
