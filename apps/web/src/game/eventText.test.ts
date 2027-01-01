import { classicMode } from '@antitrust/content'
import type { GameEvent } from '@antitrust/engine'
import { describe, expect, it } from 'vitest'
import { auctionResponses, renderBidReveal, renderEvent } from './eventText'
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
      { type: 'cash', player: 0, amount: -240, reason: 'buyout' },
      { type: 'boughtOut', buyer: 0, seller: 1, tile: 3, price: 240 },
    ]

    for (const lang of ['vi', 'en'] as const) {
      for (const ev of events) {
        const entry = renderEvent(game, ev, lang)
        expect(entry.text.length).toBeGreaterThan(0)
        expect(entry.text).not.toContain('log.')
      }
      expect(renderEvent(game, events[0] as GameEvent, lang).icon).toBe('trade')
      expect(renderEvent(game, events[1] as GameEvent, lang).icon).toBe('trade')
      expect(
        renderEvent(game, { type: 'boughtOut', buyer: 0, seller: 1, tile: 3, price: 240 }, lang)
          .icon,
      ).toBe('gavel')
    }
  })
})

describe('sealed auction log', () => {
  const open = buildFixtureGame(seats, classicMode.settings)
  open.state.pending = [
    { id: 5, kind: 'auction', tile: 1, minBid: 1, eligible: [0, 1], responses: { 0: 137 } },
  ]

  it('says that someone answered without giving away the price or a pass', () => {
    for (const lang of ['vi', 'en'] as const) {
      const bid = renderEvent(open, { type: 'bid', player: 0, amount: 137 }, lang).text
      const pass = renderEvent(open, { type: 'bid', player: 0, amount: 'pass' }, lang).text
      expect(bid).toContain('An')
      expect(bid).not.toContain('137')
      expect(pass).toBe(bid)
    }
  })

  it('keeps every answer sealed while the auction is open', () => {
    expect(auctionResponses(open, [{ type: 'bid', player: 1, amount: 90 }])).toBeNull()
  })

  it('opens all answers together, earlier ones included, once the auction ends', () => {
    const reveal = auctionResponses(open, [
      { type: 'bid', player: 1, amount: 'pass' },
      { type: 'auctionWon', player: 0, tile: 1, amount: 137 },
      { type: 'auctionEnded', tile: 1, winner: 0 },
    ])
    expect(reveal).toEqual({
      tile: 1,
      responses: [
        { player: 0, amount: 137 },
        { player: 1, amount: 'pass' },
      ],
    })
    const text = reveal ? renderBidReveal(open, reveal, 'vi').text : ''
    expect(text).toMatch(/An .*137.*Bình bỏ qua/)
  })
})
