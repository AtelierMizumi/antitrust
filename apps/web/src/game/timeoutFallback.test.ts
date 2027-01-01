import { classicMode } from '@antitrust/content'
import { describe, expect, it } from 'vitest'
import { buildFixtureGame } from './fixtures'
import { timeoutCommandFor } from './timeoutFallback'

const seats = [
  { kind: 'human', name: 'An', difficulty: 'normal' },
  { kind: 'bot', name: 'Bình', difficulty: 'normal' },
] as const

describe('timeoutCommandFor', () => {
  it('picks safe non-destructive fallback commands for roll, jail, buy, manage, auction, trade, and debt', () => {
    const base = buildFixtureGame(seats, classicMode.settings)

    // roll
    const gRoll = structuredClone(base)
    gRoll.state.pending = [{ id: 1, kind: 'roll', player: 0 }]
    expect(timeoutCommandFor(gRoll, 0)).toEqual({ type: 'roll', player: 0 })

    // jail (with attempts remaining)
    const gJail = structuredClone(base)
    gJail.state.pending = [{ id: 2, kind: 'jail', player: 0 }]
    if (gJail.state.players[0]) gJail.state.players[0].jailAttempts = 1
    expect(timeoutCommandFor(gJail, 0)).toEqual({ type: 'roll', player: 0 })

    // buy -> decline (never spends cash forcibly)
    const gBuy = structuredClone(base)
    gBuy.state.pending = [{ id: 3, kind: 'buy', player: 0, tile: 1, price: 60 }]
    expect(timeoutCommandFor(gBuy, 0)).toEqual({ type: 'decline', player: 0 })

    // manage -> endTurn
    const gManage = structuredClone(base)
    gManage.state.pending = [{ id: 4, kind: 'manage', player: 0 }]
    expect(timeoutCommandFor(gManage, 0)).toEqual({ type: 'endTurn', player: 0 })

    // auction -> pass
    const gAuc = structuredClone(base)
    gAuc.state.pending = [
      { id: 5, kind: 'auction', tile: 1, minBid: 1, eligible: [0, 1], responses: {} },
    ]
    expect(timeoutCommandFor(gAuc, 0)).toEqual({ type: 'pass', player: 0 })

    // trade -> rejectTrade for recipient, cancelTrade for proposer
    const gTrade = structuredClone(base)
    gTrade.state.pending = [
      {
        id: 6,
        kind: 'trade',
        player: 1,
        from: 0,
        to: 1,
        offer: { cash: 50, tiles: [], jailCards: 0 },
        request: { cash: 0, tiles: [], jailCards: 0 },
      },
    ]
    expect(timeoutCommandFor(gTrade, 1)).toEqual({ type: 'rejectTrade', player: 1, tradeId: 6 })
    expect(timeoutCommandFor(gTrade, 0)).toEqual({ type: 'cancelTrade', player: 0, tradeId: 6 })

    // debt -> delegates to smart bot liquidation/payment
    const gDebt = structuredClone(base)
    gDebt.state.pending = [{ id: 7, kind: 'debt', player: 0, creditor: 'bank', amount: 100 }]
    if (gDebt.state.players[0]) gDebt.state.players[0].cash = 500
    expect(timeoutCommandFor(gDebt, 0)).toEqual({ type: 'payDebt', player: 0 })

    // buyout -> declineBuyout (never forces spending cash)
    const gBuyout = structuredClone(base)
    gBuyout.state.pending = [{ id: 8, kind: 'buyout', player: 0, owner: 1, tile: 3, price: 240 }]
    expect(timeoutCommandFor(gBuyout, 0)).toEqual({ type: 'declineBuyout', player: 0 })
  })
})
