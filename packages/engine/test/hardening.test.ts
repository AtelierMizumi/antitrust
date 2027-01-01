import { type Board, type Card, classicBoard, classicDecks, classicMode } from '@antitrust/content'
import { describe, expect, it } from 'vitest'
import { apply, createGame, type Game, legalMoves } from '../src'

function cloneGame(game: Game): Game {
  return JSON.parse(JSON.stringify(game)) as Game
}

function assertConserved(game: Game) {
  const cashSum = game.state.players.reduce((s, p) => s + p.cash, 0)
  expect(cashSum + game.state.pot + game.state.bank).toBe(0)
}

function drawSplitCardViaSmallBoard(
  cash0: number,
  customize?: (g: Game) => void,
): { game: Game; events: ReturnType<typeof apply>['events'] } {
  const board: Board = {
    id: 'split-test',
    name: { vi: 'Test', en: 'Test' },
    groups: { g1: { name: { vi: 'G1', en: 'G1' }, color: '#ff0000', type: 'property' } },
    tiles: [
      { kind: 'start', name: { vi: 'GO', en: 'GO' } },
      { kind: 'event', deck: 'luck', name: { vi: 'Luck', en: 'Luck' } },
      {
        kind: 'property',
        name: { vi: 'P1', en: 'P1' },
        group: 'g1',
        price: 200,
        houseCost: 40,
        rent: [10, 20, 40, 60, 80, 100],
      },
      { kind: 'event', deck: 'luck', name: { vi: 'Luck2', en: 'Luck2' } },
      {
        kind: 'property',
        name: { vi: 'P2', en: 'P2' },
        group: 'g1',
        price: 200,
        houseCost: 40,
        rent: [10, 20, 40, 60, 80, 100],
      },
      { kind: 'event', deck: 'luck', name: { vi: 'Luck3', en: 'Luck3' } },
      { kind: 'event', deck: 'luck', name: { vi: 'Luck4', en: 'Luck4' } },
      { kind: 'event', deck: 'luck', name: { vi: 'Luck5', en: 'Luck5' } },
      { kind: 'event', deck: 'luck', name: { vi: 'Luck6', en: 'Luck6' } },
      { kind: 'event', deck: 'luck', name: { vi: 'Luck7', en: 'Luck7' } },
      { kind: 'event', deck: 'luck', name: { vi: 'Luck8', en: 'Luck8' } },
      { kind: 'event', deck: 'luck', name: { vi: 'Luck9', en: 'Luck9' } },
      { kind: 'event', deck: 'luck', name: { vi: 'Luck10', en: 'Luck10' } },
    ],
  }
  const splitCard: Card = {
    id: 'split-50',
    deck: 'luck',
    name: { vi: 'Mời bàn', en: 'Treat' },
    text: { vi: 'Trả mỗi người $50', en: 'Pay each $50' },
    effects: [{ kind: 'each', amount: -50 }],
  }
  const base = createGame({
    modeId: 'classic',
    board,
    decks: [splitCard],
    settings: { ...classicMode.settings, startingCash: 1000 },
    players: [
      { id: 0, name: 'P0' },
      { id: 1, name: 'P1' },
      { id: 2, name: 'P2' },
      { id: 3, name: 'P3' },
    ],
    seed: 1,
  }).game

  const g = cloneGame(base)
  const p0 = g.state.players[0]
  if (p0) {
    const diff = cash0 - p0.cash
    p0.cash = cash0
    g.state.bank -= diff
  }
  customize?.(g)

  for (let seed = 1; seed < 50; seed++) {
    const candidate = createGame({
      modeId: 'classic',
      board,
      decks: [splitCard],
      settings: { ...classicMode.settings, startingCash: 1000 },
      players: [
        { id: 0, name: 'P0' },
        { id: 1, name: 'P1' },
        { id: 2, name: 'P2' },
        { id: 3, name: 'P3' },
      ],
      seed,
    }).game
    const copy = cloneGame(candidate)
    copy.state.tiles = JSON.parse(JSON.stringify(g.state.tiles)) as Game['state']['tiles']
    copy.state.players = JSON.parse(JSON.stringify(g.state.players)) as Game['state']['players']
    copy.state.bank = g.state.bank
    copy.state.pot = g.state.pot
    const step = apply(copy, { type: 'roll', player: 0 })
    if (step.events.some((e) => e.type === 'cardDrawn')) {
      return step
    }
  }
  throw new Error('could not find seed landing on luck tile')
}

describe('engine gameplay hardening', () => {
  it('splits card "each" negative payment debt among active opponents when player must liquidate first', () => {
    const { game: afterCard } = drawSplitCardViaSmallBoard(80, (g) => {
      g.state.tiles[2] = { owner: 0, mortgaged: false, houses: 0 }
    })
    assertConserved(afterCard)

    const debt = afterCard.state.pending[0]
    expect(debt?.kind).toBe('debt')
    if (debt?.kind !== 'debt') throw new Error('expected debt pending')
    expect(debt.amount).toBe(150)
    expect(debt.creditor).toBe('bank')
    expect(debt.splitTo).toEqual([1, 2, 3])

    // Mortgage tile 2 (+$100 -> $180 cash), then payDebt -> P1, P2, P3 each receive +$50!
    const afterMort = apply(afterCard, { type: 'mortgage', player: 0, tile: 2 }).game
    expect(afterMort.state.players[0]?.cash).toBe(180)
    const afterPay = apply(afterMort, { type: 'payDebt', player: 0 }).game

    assertConserved(afterPay)
    expect(afterPay.state.players[0]?.cash).toBe(30)
    expect(afterPay.state.players[1]?.cash).toBe(1050)
    expect(afterPay.state.players[2]?.cash).toBe(1050)
    expect(afterPay.state.players[3]?.cash).toBe(1050)
  })

  it('splits remaining liquidation cash fairly across opponents on card "each" bankruptcy (remainder to bank)', () => {
    const { game: afterBk } = drawSplitCardViaSmallBoard(50, (g) => {
      // P0 has $50 cash + 1 house ($20 refund) + already mortgaged tile 2 = $70 max liquidation < $150!
      g.state.tiles[2] = { owner: 0, mortgaged: true, houses: 1 }
    })

    assertConserved(afterBk)
    expect(afterBk.state.players[0]?.status).toBe('bankrupt')
    expect(afterBk.state.players[0]?.cash).toBe(0)
    // 70 split among 3 opponents = $23 each, remainder $1 to bank.
    expect(afterBk.state.players[1]?.cash).toBe(1023)
    expect(afterBk.state.players[2]?.cash).toBe(1023)
    expect(afterBk.state.players[3]?.cash).toBe(1023)
    expect(afterBk.state.tiles[2]?.owner).toBeNull()
  })

  it('distributes cash to splitTo opponents on voluntary bankrupt command', () => {
    const { game: afterCard } = drawSplitCardViaSmallBoard(80, (g) => {
      g.state.tiles[2] = { owner: 0, mortgaged: false, houses: 0 }
    })
    // Voluntary bankruptcy instead of mortgaging: P0 has $80 cash, split 3 ways = $26 each, $2 remainder to bank.
    const afterBk = apply(afterCard, { type: 'bankrupt', player: 0 }).game
    assertConserved(afterBk)
    expect(afterBk.state.players[0]?.status).toBe('bankrupt')
    expect(afterBk.state.players[1]?.cash).toBe(1026)
    expect(afterBk.state.players[2]?.cash).toBe(1026)
    expect(afterBk.state.players[3]?.cash).toBe(1026)
    expect(afterBk.state.tiles[2]?.owner).toBeNull()
  })

  it('allows mortgaging and selling houses during the buy step while keeping build/unmortgage illegal', () => {
    const base = createGame({
      modeId: 'classic',
      board: classicBoard,
      decks: classicDecks,
      settings: classicMode.settings,
      players: [
        { id: 0, name: 'P0' },
        { id: 1, name: 'P1' },
      ],
      seed: 10,
    }).game

    const g = cloneGame(base)
    const propToBuy = classicBoard.tiles.findIndex((t) => t.kind === 'property')
    const propOwned = classicBoard.tiles.findIndex(
      (t, i) => t.kind === 'property' && i !== propToBuy,
    )
    const propMortgaged = classicBoard.tiles.findIndex(
      (t, i) => t.kind === 'property' && i !== propToBuy && i !== propOwned,
    )
    const buyTile = classicBoard.tiles[propToBuy]
    const ownTile = classicBoard.tiles[propOwned]
    if (buyTile?.kind !== 'property' || ownTile?.kind !== 'property') {
      throw new Error('expected property tiles')
    }

    const shortCash = buyTile.price - 20
    const diff = shortCash - (g.state.players[0]?.cash ?? 0)
    if (g.state.players[0]) g.state.players[0].cash = shortCash
    g.state.bank -= diff

    g.state.tiles[propOwned] = { owner: 0, mortgaged: false, houses: 0 }
    g.state.tiles[propMortgaged] = { owner: 0, mortgaged: true, houses: 0 }
    g.state.pending = [{ id: 5, kind: 'buy', player: 0, tile: propToBuy, price: buyTile.price }]

    const movesBefore = legalMoves(g, 0)
    expect(movesBefore.some((m) => m.type === 'buy')).toBe(false)
    expect(movesBefore.some((m) => m.type === 'mortgage' && m.tile === propOwned)).toBe(true)
    expect(movesBefore.some((m) => m.type === 'unmortgage')).toBe(false)
    expect(movesBefore.some((m) => m.type === 'build')).toBe(false)

    expect(() => apply(g, { type: 'unmortgage', player: 0, tile: propMortgaged })).toThrow()
    expect(() => apply(g, { type: 'build', player: 0, tile: propOwned })).toThrow()

    const afterMort = apply(g, { type: 'mortgage', player: 0, tile: propOwned }).game
    assertConserved(afterMort)
    expect(afterMort.state.pending[0]?.kind).toBe('buy')

    const movesAfter = legalMoves(afterMort, 0)
    expect(movesAfter.some((m) => m.type === 'buy')).toBe(true)

    const afterBuy = apply(afterMort, { type: 'buy', player: 0 }).game
    assertConserved(afterBuy)
    expect(afterBuy.state.tiles[propToBuy]?.owner).toBe(0)
  })

  it('tracks turnTrades across proposeTrade/counterTrade and resets on advanceTurn', () => {
    const base = createGame({
      modeId: 'classic',
      board: classicBoard,
      decks: classicDecks,
      settings: classicMode.settings,
      players: [
        { id: 0, name: 'P0' },
        { id: 1, name: 'P1' },
      ],
      seed: 22,
    }).game
    expect(base.state.turnTrades).toBe(0)

    const tileA = classicBoard.tiles.findIndex((t) => t.kind === 'property')
    const g = cloneGame(base)
    g.state.pending = [{ id: 10, kind: 'manage', player: 0 }]
    g.state.tiles[tileA] = { owner: 0, mortgaged: false, houses: 0 }

    const s1 = apply(g, {
      type: 'proposeTrade',
      player: 0,
      to: 1,
      offer: { cash: 0, tiles: [tileA], jailCards: 0 },
      request: { cash: 100, tiles: [], jailCards: 0 },
    })
    expect(s1.game.state.turnTrades).toBe(1)
    const t1 = s1.game.state.pending[0]
    if (t1?.kind !== 'trade') throw new Error('expected trade')

    const s2 = apply(s1.game, {
      type: 'counterTrade',
      player: 1,
      tradeId: t1.id,
      offer: { cash: 80, tiles: [], jailCards: 0 },
      request: { cash: 0, tiles: [tileA], jailCards: 0 },
    })
    expect(s2.game.state.turnTrades).toBe(2)
    const t2 = s2.game.state.pending[0]
    if (t2?.kind !== 'trade') throw new Error('expected countered trade')

    const s3 = apply(s2.game, { type: 'rejectTrade', player: 0, tradeId: t2.id })
    expect(s3.game.state.turnTrades).toBe(2)

    const s4 = apply(s3.game, { type: 'endTurn', player: 0 })
    expect(s4.game.state.turnTrades).toBe(0)
  })
})
