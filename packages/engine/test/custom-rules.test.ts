import { classicBoard, classicDecks, classicMode, type Settings } from '@antitrust/content'
import { describe, expect, it } from 'vitest'
import { apply, createGame, type Game, hashState, IllegalMoveError, legalMoves } from '../src'
import { rollDice } from '../src/rng'

function cloneGame(game: Game): Game {
  return {
    board: game.board,
    decks: game.decks,
    state: JSON.parse(JSON.stringify(game.state)),
  }
}

function assertConserved(game: Game): void {
  const playerSum = game.state.players.reduce((acc, p) => acc + p.cash, 0)
  expect(playerSum + game.state.pot + game.state.bank).toBe(0)
}

function makeGame(playerCount: number, settingsOverride: Partial<Settings> = {}, seed = 42): Game {
  const players = Array.from({ length: playerCount }, (_, id) => ({ id, name: `P${id}` }))
  return createGame({
    modeId: 'custom',
    board: classicBoard,
    decks: classicDecks,
    settings: { ...classicMode.settings, maxPlayers: 30, ...settingsOverride },
    players,
    seed,
  }).game
}

function groupIndices(group: string): number[] {
  const out: number[] = []
  for (const [i, t] of classicBoard.tiles.entries()) {
    if ((t.kind === 'property' || t.kind === 'rail' || t.kind === 'utility') && t.group === group) {
      out.push(i)
    }
  }
  return out
}

function firstPropertyGroup(size: number): { group: string; tiles: number[] } {
  for (const [group, meta] of Object.entries(classicBoard.groups)) {
    if (meta.type !== 'property') continue
    const tiles = groupIndices(group)
    if (tiles.length === size) return { group, tiles }
  }
  throw new Error(`No property group of size ${size}`)
}

function findNextRoll(predicate: (dice: [number, number]) => boolean): number[] {
  for (let seed = 1; seed < 10_000; seed++) {
    const g = makeGame(2, {}, seed)
    const rngCopy = [...g.state.rng]
    const dice = rollDice(rngCopy)
    if (predicate(dice)) return [...g.state.rng]
  }
  throw new Error('Could not find RNG state matching predicate')
}

function findNonDoubleRng(): number[] {
  return findNextRoll(([a, b]) => a !== b)
}

function findSnakeEyesRng(): number[] {
  return findNextRoll(([a, b]) => a === 1 && b === 1)
}

function firstReachableProperty(): number {
  const idx = classicBoard.tiles.findIndex((t, i) => t.kind === 'property' && i >= 2 && i <= 12)
  if (idx < 0) throw new Error('No reachable property tile')
  return idx
}

describe('custom rules v2', () => {
  it('allowMortgage=false blocks mortgage commands and excludes mortgage value from liquidation', () => {
    const { tiles } = firstPropertyGroup(2)
    const t0 = tiles[0] as number
    const g = cloneGame(makeGame(2, { allowMortgage: false }))
    g.state.tiles[t0] = { owner: 0, mortgaged: false, houses: 0 }
    g.state.pending = [{ id: 10, kind: 'manage', player: 0 }]

    expect(legalMoves(g, 0).some((m) => m.type === 'mortgage')).toBe(false)
    expect(() => apply(g, { type: 'mortgage', player: 0, tile: t0 })).toThrow(IllegalMoveError)

    // When P0 owes more than cash (with no houses) and allowMortgage=false, tax triggers instant bankruptcy.
    const taxIdx = classicBoard.tiles.findIndex((t) => t.kind === 'tax')
    const taxTile = classicBoard.tiles[taxIdx]
    if (taxTile?.kind !== 'tax') throw new Error('expected tax tile')
    const gDebt = cloneGame(makeGame(2, { allowMortgage: false }))
    gDebt.state.tiles[t0] = { owner: 0, mortgaged: false, houses: 0 }
    const p0 = gDebt.state.players[0]
    if (!p0) throw new Error('missing p0')
    const diff = p0.cash - (taxTile.amount - 1)
    p0.cash -= diff
    gDebt.state.bank += diff
    gDebt.state.rng = findNextRoll(([a, b]) => a + b === taxIdx)
    const res = apply(gDebt, { type: 'roll', player: 0 })
    expect(res.game.state.players[0]?.status).toBe('bankrupt')
    assertConserved(res.game)

    // Non-active liquidation via card must not mortgage tiles when allowMortgage=false.
    const eachPosCardIdx = classicDecks.findIndex(
      (c) =>
        c.deck === 'luck' &&
        c.effects.length === 1 &&
        c.effects[0]?.kind === 'each' &&
        c.effects[0].amount > 0,
    )
    if (eachPosCardIdx >= 0) {
      const eventTileIdx = classicBoard.tiles.findIndex(
        (t) => t.kind === 'event' && t.deck === 'luck' && t.name.vi.length > 0,
      )
      const gCard = cloneGame(makeGame(2, { allowMortgage: false }))
      const p1 = gCard.state.players[1]
      if (!p1) throw new Error('missing p1')
      const drained = p1.cash
      p1.cash = 0
      gCard.state.bank += drained
      gCard.state.tiles[t0] = { owner: 1, mortgaged: false, houses: 0 }
      gCard.state.decks.luck = [eachPosCardIdx]
      gCard.state.rng = findNextRoll(([a, b]) => a + b === eventTileIdx)
      const step = apply(gCard, { type: 'roll', player: 0 })
      expect(step.game.state.tiles[t0]?.mortgaged).toBe(false)
      expect(step.game.state.players[1]?.status).toBe('bankrupt')
      assertConserved(step.game)
    }
  })

  it('mortgageFee=false charges exact floor(price / 2) to unmortgage', () => {
    // Find a buyable tile with odd mortgage price if possible, otherwise any property.
    const propIdx = classicBoard.tiles.findIndex((t) => t.kind === 'property')
    const prop = classicBoard.tiles[propIdx]
    if (prop?.kind !== 'property') throw new Error('missing property')

    const g = cloneGame(makeGame(2, { mortgageFee: false }))
    g.state.tiles[propIdx] = { owner: 0, mortgaged: true, houses: 0 }
    g.state.pending = [{ id: 10, kind: 'manage', player: 0 }]
    const beforeCash = g.state.players[0]?.cash ?? 0
    const step = apply(g, { type: 'unmortgage', player: 0, tile: propIdx })
    const expectedCost = Math.floor(prop.price / 2)
    expect(step.game.state.players[0]?.cash).toBe(beforeCash - expectedCost)
    expect(step.game.state.tiles[propIdx]?.mortgaged).toBe(false)
    assertConserved(step.game)
  })

  it('noRentInJail=true collects 0 rent while owner is in jail and resumes after release', () => {
    const tIdx = firstReachableProperty()
    const g = cloneGame(makeGame(2, { noRentInJail: true }))
    const p1 = g.state.players[1]
    if (!p1) throw new Error('missing p1')
    g.state.tiles[tIdx] = { owner: 1, mortgaged: false, houses: 2 }
    p1.inJail = true
    g.state.rng = findNextRoll(([a, b]) => a + b === tIdx)
    const p0Before = g.state.players[0]?.cash ?? 0
    const p1Before = p1.cash

    const stepJailed = apply(g, { type: 'roll', player: 0 })
    expect(stepJailed.events.some((e) => e.type === 'rentPaid')).toBe(false)
    expect(stepJailed.game.state.players[0]?.cash).toBe(p0Before)
    expect(stepJailed.game.state.players[1]?.cash).toBe(p1Before)
    assertConserved(stepJailed.game)

    // Once released from jail, rent resumes.
    const gFree = cloneGame(g)
    if (gFree.state.players[1]) gFree.state.players[1].inJail = false
    const stepFree = apply(gFree, { type: 'roll', player: 0 })
    expect(stepFree.events.some((e) => e.type === 'rentPaid')).toBe(true)
    assertConserved(stepFree.game)
  })

  it('allowTrading=false rejects proposeTrade with IllegalMoveError', () => {
    const t0 = classicBoard.tiles.findIndex((t) => t.kind === 'property')
    const g = cloneGame(makeGame(2, { allowTrading: false }))
    g.state.tiles[t0] = { owner: 0, mortgaged: false, houses: 0 }
    g.state.pending = [{ id: 10, kind: 'manage', player: 0 }]

    expect(() =>
      apply(g, {
        type: 'proposeTrade',
        player: 0,
        to: 1,
        offer: { cash: 0, tiles: [t0], jailCards: 0 },
        request: { cash: 100, tiles: [], jailCards: 0 },
      }),
    ).toThrow(IllegalMoveError)
  })

  it('randomizeTurnOrder=true stores permutation in turnOrder while keeping player ids stable', () => {
    const g1 = makeGame(4, { randomizeTurnOrder: true }, 1234)
    const g2 = makeGame(4, { randomizeTurnOrder: true }, 1234)
    expect(hashState(g1.state)).toBe(hashState(g2.state))

    const order = g1.state.turnOrder
    expect(order).toBeDefined()
    expect(order).toHaveLength(4)
    expect([...(order ?? [])].sort((a, b) => a - b)).toEqual([0, 1, 2, 3])
    expect(g1.state.players.map((p) => p.id)).toEqual([0, 1, 2, 3])
    expect(g1.state.turn.player).toBe(order?.[0])
    expect(g1.state.pending[0]).toMatchObject({ kind: 'roll', player: order?.[0] })

    // Verify turn wraps along turnOrder and skips bankrupt players.
    const g = cloneGame(g1)
    const second = order?.[1] as number
    const third = order?.[2] as number
    if (g.state.players[second]) g.state.players[second].status = 'bankrupt'
    g.state.pending = [{ id: 99, kind: 'manage', player: order?.[0] as number }]
    const step = apply(g, { type: 'endTurn', player: order?.[0] as number })
    expect(step.game.state.turn.player).toBe(third)
  })

  it('requireMonopolyToBuild=false lets players build single streets and scopes group checks to owned tiles', () => {
    const { tiles } = firstPropertyGroup(3)
    const a = tiles[0] as number
    const b = tiles[1] as number
    const c = tiles[2] as number

    const g = cloneGame(makeGame(2, { requireMonopolyToBuild: false, evenBuild: true }))
    // P0 owns a & b; P1 owns c (mortgaged). Even though c is mortgaged and has 0 houses,
    // P0 can build on a and b freely while keeping a & b even with each other.
    g.state.tiles[a] = { owner: 0, mortgaged: false, houses: 0 }
    g.state.tiles[b] = { owner: 0, mortgaged: false, houses: 0 }
    g.state.tiles[c] = { owner: 1, mortgaged: true, houses: 0 }
    g.state.pending = [{ id: 10, kind: 'manage', player: 0 }]

    const step1 = apply(g, { type: 'build', player: 0, tile: a })
    expect(step1.game.state.tiles[a]?.houses).toBe(1)
    // Cannot build 2nd house on a until b (owned by P0) has 1 house.
    expect(() => apply(step1.game, { type: 'build', player: 0, tile: a })).toThrow(IllegalMoveError)
    const step2 = apply(step1.game, { type: 'build', player: 0, tile: b })
    expect(step2.game.state.tiles[b]?.houses).toBe(1)
    // Now P0 can build 2nd house on a even though P1's tile c has 0 houses and is mortgaged.
    const step3 = apply(step2.game, { type: 'build', player: 0, tile: a })
    expect(step3.game.state.tiles[a]?.houses).toBe(2)

    // P1 can still mortgage & trade tile c because P1 owns no houses in that group.
    const gP1 = cloneGame(step3.game)
    gP1.state.tiles[c] = { owner: 1, mortgaged: false, houses: 0 }
    gP1.state.turn = { player: 1, index: 1 }
    gP1.state.pending = [{ id: 20, kind: 'manage', player: 1 }]
    const mStep = apply(gP1, { type: 'mortgage', player: 1, tile: c })
    expect(mStep.game.state.tiles[c]?.mortgaged).toBe(true)
    const tStep = apply(gP1, {
      type: 'proposeTrade',
      player: 1,
      to: 0,
      offer: { cash: 0, tiles: [c], jailCards: 0 },
      request: { cash: 50, tiles: [], jailCards: 0 },
    })
    expect(tStep.events.some((e) => e.type === 'tradeProposed')).toBe(true)
    assertConserved(step3.game)
  })

  it('startingProperties deals distinct random buyable tiles deterministically and caps cleanly', () => {
    const g1 = makeGame(3, { startingProperties: 2 }, 777)
    const g2 = makeGame(3, { startingProperties: 2 }, 777)
    expect(hashState(g1.state)).toBe(hashState(g2.state))
    assertConserved(g1)

    for (const p of g1.state.players) {
      const owned = g1.state.tiles.filter((t) => t.owner === p.id)
      expect(owned).toHaveLength(2)
    }
    expect(g1.state.winner).toBeNull()

    // Cap check: 28 buyable tiles / 20 players = 1 per player even when requesting 3.
    const gCap = makeGame(20, { startingProperties: 3 }, 999)
    for (const p of gCap.state.players) {
      const owned = gCap.state.tiles.filter((t) => t.owner === p.id)
      expect(owned).toHaveLength(1)
    }
    assertConserved(gCap)
  })

  it('monopolyWinCount ends match on buy, auction, trade, and bankrupt transfer (ignoring rails/utilities)', () => {
    const grpA = firstPropertyGroup(2)
    const grpB = firstPropertyGroup(3)
    const a0 = grpA.tiles[0] as number
    const a1 = grpA.tiles[1] as number
    const b0 = grpB.tiles[0] as number
    const b1 = grpB.tiles[1] as number
    const b2 = grpB.tiles[2] as number
    const rails = groupIndices('rail')
    const utils = groupIndices('utility')

    // Base: P0 owns grpA + rails + utils (should NOT win with monopolyWinCount=2)
    const base = cloneGame(makeGame(2, { monopolyWinCount: 2 }))
    base.state.tiles[a0] = { owner: 0, mortgaged: false, houses: 0 }
    base.state.tiles[a1] = { owner: 0, mortgaged: false, houses: 0 }
    for (const r of rails) base.state.tiles[r] = { owner: 0, mortgaged: false, houses: 0 }
    for (const u of utils) base.state.tiles[u] = { owner: 0, mortgaged: false, houses: 0 }
    base.state.tiles[b0] = { owner: 0, mortgaged: false, houses: 0 }
    base.state.tiles[b1] = { owner: 0, mortgaged: false, houses: 0 }

    // 1. Buy
    const gBuy = cloneGame(base)
    const b2Tile = classicBoard.tiles[b2]
    if (b2Tile?.kind !== 'property') throw new Error('expected property')
    gBuy.state.pending = [{ id: 10, kind: 'buy', player: 0, tile: b2, price: b2Tile.price }]
    const buyStep = apply(gBuy, { type: 'buy', player: 0 })
    expect(buyStep.game.state.winner).toBe(0)
    expect(buyStep.events).toContainEqual({
      type: 'gameEnded',
      winner: 0,
      reason: 'monopolyWin',
    })

    // 2. Auction
    const gAuc = cloneGame(base)
    gAuc.state.pending = [
      { id: 10, kind: 'auction', tile: b2, minBid: 1, eligible: [0, 1], responses: { 1: 'pass' } },
    ]
    const aucStep = apply(gAuc, { type: 'bid', player: 0, amount: 50 })
    expect(aucStep.game.state.winner).toBe(0)
    expect(aucStep.events).toContainEqual({
      type: 'gameEnded',
      winner: 0,
      reason: 'monopolyWin',
    })

    // 3. Trade
    const gTrade = cloneGame(base)
    gTrade.state.tiles[b2] = { owner: 1, mortgaged: false, houses: 0 }
    gTrade.state.pending = [
      {
        id: 10,
        kind: 'trade',
        player: 1,
        from: 0,
        to: 1,
        offer: { cash: 100, tiles: [], jailCards: 0 },
        request: { cash: 0, tiles: [b2], jailCards: 0 },
      },
    ]
    const tradeStep = apply(gTrade, { type: 'acceptTrade', player: 1, tradeId: 10 })
    expect(tradeStep.game.state.winner).toBe(0)
    expect(tradeStep.events).toContainEqual({
      type: 'gameEnded',
      winner: 0,
      reason: 'monopolyWin',
    })

    // 4. Bankrupt transfer (with 3 players so lastStanding does not fire first)
    const gBk = cloneGame(makeGame(3, { monopolyWinCount: 2 }))
    gBk.state.tiles[a0] = { owner: 0, mortgaged: false, houses: 0 }
    gBk.state.tiles[a1] = { owner: 0, mortgaged: false, houses: 0 }
    gBk.state.tiles[b0] = { owner: 0, mortgaged: false, houses: 0 }
    gBk.state.tiles[b1] = { owner: 0, mortgaged: false, houses: 0 }
    gBk.state.tiles[b2] = { owner: 1, mortgaged: false, houses: 0 }
    gBk.state.turn = { player: 1, index: 1 }
    gBk.state.pending = [{ id: 10, kind: 'debt', player: 1, creditor: 0, amount: 5000 }]
    const bkStep = apply(gBk, { type: 'bankrupt', player: 1 })
    expect(bkStep.game.state.winner).toBe(0)
    expect(bkStep.events).toContainEqual({
      type: 'gameEnded',
      winner: 0,
      reason: 'monopolyWin',
    })
  })

  it('bankruptcyAssets=bank transfers cash and jail cards to creditor but resets tiles to unowned', () => {
    const t0 = classicBoard.tiles.findIndex((t) => t.kind === 'property')
    const g = cloneGame(makeGame(3, { bankruptcyAssets: 'bank' }))
    const p0 = g.state.players[0]
    const p1 = g.state.players[1]
    if (!p0 || !p1) throw new Error('missing players')
    g.state.tiles[t0] = { owner: 1, mortgaged: true, houses: 0 }
    p1.jailCards = 2
    const p0Before = p0.cash
    const p1Before = p1.cash
    g.state.turn = { player: 1, index: 1 }
    g.state.pending = [{ id: 10, kind: 'debt', player: 1, creditor: 0, amount: 5000 }]

    const step = apply(g, { type: 'bankrupt', player: 1 })
    expect(step.game.state.players[0]?.cash).toBe(p0Before + p1Before)
    expect(step.game.state.players[0]?.jailCards).toBe(2)
    expect(step.game.state.tiles[t0]).toEqual({ owner: null, mortgaged: false, houses: 0 })
    assertConserved(step.game)
  })

  it('snakeEyesBonus awards bonus cash on 1+1 (normal and jail escape), but not on speeding to jail', () => {
    const snakeRng = findSnakeEyesRng()

    // Normal roll
    const g = cloneGame(makeGame(2, { snakeEyesBonus: 200 }))
    g.state.rng = [...snakeRng]
    const cashBefore = g.state.players[0]?.cash ?? 0
    const step = apply(g, { type: 'roll', player: 0 })
    expect(step.events).toContainEqual({ type: 'cash', player: 0, amount: 200, reason: 'bonus' })
    expect(step.game.state.players[0]?.cash).toBe(cashBefore + 200)
    assertConserved(step.game)

    // Jail escape roll with 1+1
    const gJail = cloneGame(makeGame(2, { snakeEyesBonus: 200 }))
    if (gJail.state.players[0]) {
      gJail.state.players[0].inJail = true
      gJail.state.players[0].pos = 10
    }
    gJail.state.pending = [{ id: 10, kind: 'jail', player: 0 }]
    gJail.state.rng = [...snakeRng]
    const jStep = apply(gJail, { type: 'roll', player: 0 })
    expect(jStep.events).toContainEqual({ type: 'cash', player: 0, amount: 200, reason: 'bonus' })
    assertConserved(jStep.game)

    // 3rd consecutive double with tripleDoublesToJail=true sends to jail without bonus
    const gSpeed = cloneGame(makeGame(2, { snakeEyesBonus: 200, tripleDoublesToJail: true }))
    if (gSpeed.state.players[0]) gSpeed.state.players[0].doubles = 2
    gSpeed.state.rng = [...snakeRng]
    const sStep = apply(gSpeed, { type: 'roll', player: 0 })
    expect(sStep.events.some((e) => e.type === 'jailed' && e.reason === 'doubles')).toBe(true)
    expect(sStep.events.some((e) => e.type === 'cash' && e.reason === 'bonus')).toBe(false)
    assertConserved(sStep.game)
  })

  it('firstLapNoBuy=true skips buy and auction when laps === 0', () => {
    const tIdx = firstReachableProperty()
    const g = cloneGame(makeGame(2, { firstLapNoBuy: true, auction: true }))
    g.state.rng = findNextRoll(([a, b]) => a !== b && a + b === tIdx)
    const step = apply(g, { type: 'roll', player: 0 })
    expect(step.game.state.pending[0]?.kind).toBe('manage')

    const gLap1 = cloneGame(makeGame(2, { firstLapNoBuy: true, auction: true }))
    if (gLap1.state.players[0]) gLap1.state.players[0].laps = 1
    gLap1.state.rng = findNextRoll(([a, b]) => a !== b && a + b === tIdx)
    const step1 = apply(gLap1, { type: 'roll', player: 0 })
    expect(step1.game.state.pending[0]?.kind).toBe('buy')
  })

  it('tripleDoublesToJail=false lets player keep moving on 3rd consecutive double', () => {
    const g = cloneGame(makeGame(2, { tripleDoublesToJail: false, snakeEyesBonus: 200 }))
    if (g.state.players[0]) g.state.players[0].doubles = 2
    g.state.rng = findSnakeEyesRng()
    const step = apply(g, { type: 'roll', player: 0 })
    expect(step.game.state.players[0]?.inJail).toBe(false)
    expect(step.game.state.players[0]?.doubles).toBe(3)
    expect(step.events).toContainEqual({ type: 'cash', player: 0, amount: 200, reason: 'bonus' })
    assertConserved(step.game)
  })

  it('maxJailTurns controls jailAttempts limit and forced release roll', () => {
    const nonDouble = findNonDoubleRng()

    // maxJailTurns=1 forces fine & move on first failed roll
    const g1 = cloneGame(makeGame(2, { maxJailTurns: 1 }))
    if (g1.state.players[0]) {
      g1.state.players[0].inJail = true
      g1.state.players[0].pos = 10
    }
    g1.state.pending = [{ id: 10, kind: 'jail', player: 0 }]
    g1.state.rng = [...nonDouble]
    const s1 = apply(g1, { type: 'roll', player: 0 })
    expect(s1.events).toContainEqual({ type: 'jailReleased', player: 0, reason: 'served' })
    expect(s1.game.state.players[0]?.inJail).toBe(false)
    assertConserved(s1.game)

    // maxJailTurns=5 still allows rolling at jailAttempts=3
    const g5 = cloneGame(makeGame(2, { maxJailTurns: 5 }))
    if (g5.state.players[0]) {
      g5.state.players[0].inJail = true
      g5.state.players[0].pos = 10
      g5.state.players[0].jailAttempts = 3
    }
    g5.state.pending = [{ id: 10, kind: 'jail', player: 0 }]
    expect(legalMoves(g5, 0).some((m) => m.type === 'roll')).toBe(true)
    g5.state.rng = [...nonDouble]
    const s5 = apply(g5, { type: 'roll', player: 0 })
    expect(s5.game.state.players[0]?.inJail).toBe(true)
    expect(s5.game.state.players[0]?.jailAttempts).toBe(4)
  })
})

describe('buyout rule (allowBuyout)', () => {
  function firstRailIndex(): number {
    const idx = classicBoard.tiles.findIndex((t, i) => t.kind === 'rail' && i >= 2 && i <= 12)
    if (idx < 0) throw new Error('No reachable rail tile')
    return idx
  }

  function firstUtilityIndex(): number {
    const idx = classicBoard.tiles.findIndex((t, i) => t.kind === 'utility' && i >= 2 && i <= 12)
    if (idx < 0) throw new Error('No reachable utility tile')
    return idx
  }

  it('does not offer buyout when allowBuyout is false even with ample cash', () => {
    const tIdx = firstReachableProperty()
    const g = cloneGame(makeGame(2, { allowBuyout: false }))
    g.state.tiles[tIdx] = { owner: 1, mortgaged: false, houses: 0 }
    g.state.rng = findNextRoll(([a, b]) => a !== b && a + b === tIdx)
    const step = apply(g, { type: 'roll', player: 0 })
    expect(step.game.state.pending[0]?.kind).toBe('manage')
    assertConserved(step.game)
  })

  it('pays rent first then offers 2x buyout on street (0 and 2 houses), transfers ownership keeping houses, and preserves doubles', () => {
    const tIdx = firstReachableProperty()
    const tile = classicBoard.tiles[tIdx]
    if (tile?.kind !== 'property') throw new Error('expected property')

    // Case 1: 0 houses, non-double roll -> manage after buyout
    const g0 = cloneGame(makeGame(2, { allowBuyout: true, startingCash: 2000 }))
    g0.state.tiles[tIdx] = { owner: 1, mortgaged: false, houses: 0 }
    g0.state.rng = findNextRoll(([a, b]) => a !== b && a + b === tIdx)
    const landed0 = apply(g0, { type: 'roll', player: 0 })
    const pend0 = landed0.game.state.pending[0]
    expect(pend0).toMatchObject({
      kind: 'buyout',
      player: 0,
      owner: 1,
      tile: tIdx,
      price: tile.price * 2,
    })
    expect(landed0.events.some((e) => e.type === 'rentPaid')).toBe(true)
    expect(legalMoves(landed0.game, 0)).toEqual([
      { type: 'buyout', player: 0 },
      { type: 'declineBuyout', player: 0 },
    ])
    const cash0Before = landed0.game.state.players[0]?.cash ?? 0
    const cash1Before = landed0.game.state.players[1]?.cash ?? 0
    const bought0 = apply(landed0.game, { type: 'buyout', player: 0 })
    expect(bought0.game.state.tiles[tIdx]?.owner).toBe(0)
    expect(bought0.game.state.players[0]?.cash).toBe(cash0Before - tile.price * 2)
    expect(bought0.game.state.players[1]?.cash).toBe(cash1Before + tile.price * 2)
    expect(bought0.events).toContainEqual({
      type: 'cash',
      player: 0,
      amount: -(tile.price * 2),
      reason: 'buyout',
    })
    expect(bought0.events).toContainEqual({
      type: 'cash',
      player: 1,
      amount: tile.price * 2,
      reason: 'buyout',
    })
    expect(bought0.events).toContainEqual({
      type: 'boughtOut',
      buyer: 0,
      seller: 1,
      tile: tIdx,
      price: tile.price * 2,
    })
    expect(bought0.game.state.pending[0]?.kind).toBe('manage')
    assertConserved(bought0.game)

    // Case 2: 2 houses, double roll -> roll again after buyout, houses intact
    const evenTileIdx = classicBoard.tiles.findIndex(
      (t, i) => t.kind === 'property' && i >= 2 && i <= 12 && i % 2 === 0,
    )
    const evenTile = classicBoard.tiles[evenTileIdx]
    if (evenTile?.kind !== 'property') throw new Error('expected even property')
    const g2 = cloneGame(makeGame(2, { allowBuyout: true, startingCash: 3000 }))
    g2.state.tiles[evenTileIdx] = { owner: 1, mortgaged: false, houses: 2 }
    g2.state.rng = findNextRoll(([a, b]) => a === b && a + b === evenTileIdx)
    const landed2 = apply(g2, { type: 'roll', player: 0 })
    const expectedPrice2 = 2 * (evenTile.price + 2 * evenTile.houseCost)
    expect(landed2.game.state.pending[0]).toMatchObject({
      kind: 'buyout',
      player: 0,
      owner: 1,
      tile: evenTileIdx,
      price: expectedPrice2,
    })
    const bought2 = apply(landed2.game, { type: 'buyout', player: 0 })
    expect(bought2.game.state.tiles[evenTileIdx]).toMatchObject({ owner: 0, houses: 2 })
    expect(bought2.game.state.pending[0]?.kind).toBe('roll')
    assertConserved(bought2.game)
  })

  it('declineBuyout keeps seller as owner, never starts an auction, and respects doubles vs non-double', () => {
    const evenTileIdx = classicBoard.tiles.findIndex(
      (t, i) => t.kind === 'property' && i >= 2 && i <= 12 && i % 2 === 0,
    )
    const gDouble = cloneGame(makeGame(2, { allowBuyout: true, auction: true, startingCash: 2000 }))
    gDouble.state.tiles[evenTileIdx] = { owner: 1, mortgaged: false, houses: 0 }
    gDouble.state.rng = findNextRoll(([a, b]) => a === b && a + b === evenTileIdx)
    const landedDouble = apply(gDouble, { type: 'roll', player: 0 })
    const declinedDouble = apply(landedDouble.game, { type: 'declineBuyout', player: 0 })
    expect(declinedDouble.game.state.tiles[evenTileIdx]?.owner).toBe(1)
    expect(declinedDouble.events.some((e) => e.type === 'auctionStarted')).toBe(false)
    expect(declinedDouble.game.state.pending[0]?.kind).toBe('roll')

    const tIdx = firstReachableProperty()
    const gNon = cloneGame(makeGame(2, { allowBuyout: true, auction: true, startingCash: 2000 }))
    gNon.state.tiles[tIdx] = { owner: 1, mortgaged: false, houses: 0 }
    gNon.state.rng = findNextRoll(([a, b]) => a !== b && a + b === tIdx)
    const landedNon = apply(gNon, { type: 'roll', player: 0 })
    const declinedNon = apply(landedNon.game, { type: 'declineBuyout', player: 0 })
    expect(declinedNon.game.state.tiles[tIdx]?.owner).toBe(1)
    expect(declinedNon.events.some((e) => e.type === 'auctionStarted')).toBe(false)
    expect(declinedNon.game.state.pending[0]?.kind).toBe('manage')
  })

  it('protects hotels (5 houses) and mortgaged tiles from buyout', () => {
    const tIdx = firstReachableProperty()
    const gHotel = cloneGame(makeGame(2, { allowBuyout: true, startingCash: 5000 }))
    gHotel.state.tiles[tIdx] = { owner: 1, mortgaged: false, houses: 5 }
    gHotel.state.rng = findNextRoll(([a, b]) => a !== b && a + b === tIdx)
    const sHotel = apply(gHotel, { type: 'roll', player: 0 })
    expect(sHotel.game.state.pending[0]?.kind).toBe('manage')

    const gMort = cloneGame(makeGame(2, { allowBuyout: true, startingCash: 2000 }))
    gMort.state.tiles[tIdx] = { owner: 1, mortgaged: true, houses: 0 }
    gMort.state.rng = findNextRoll(([a, b]) => a !== b && a + b === tIdx)
    const sMort = apply(gMort, { type: 'roll', player: 0 })
    expect(sMort.game.state.pending[0]?.kind).toBe('manage')
  })

  it('skips buyout when post-rent cash is insufficient or enters debt when rent is unaffordable', () => {
    const tIdx = firstReachableProperty()
    const tile = classicBoard.tiles[tIdx]
    if (tile?.kind !== 'property') throw new Error('expected property')
    const baseRent = tile.rent[0]

    // Enough for rent, 1 short of 2x buyout price
    const gShort = cloneGame(makeGame(2, { allowBuyout: true, startingCash: 2000 }))
    gShort.state.tiles[tIdx] = { owner: 1, mortgaged: false, houses: 0 }
    const p0 = gShort.state.players[0]
    if (!p0) throw new Error('missing p0')
    const targetCash = baseRent + tile.price * 2 - 1
    const diff = p0.cash - targetCash
    p0.cash -= diff
    gShort.state.bank += diff
    gShort.state.rng = findNextRoll(([a, b]) => a !== b && a + b === tIdx)
    const sShort = apply(gShort, { type: 'roll', player: 0 })
    expect(sShort.game.state.pending[0]?.kind).toBe('manage')
    assertConserved(sShort.game)

    // Rent triggers debt (player has assets to liquidate)
    const { tiles: otherGroup } = firstPropertyGroup(3)
    const gDebt = cloneGame(makeGame(2, { allowBuyout: true, startingCash: 2000 }))
    gDebt.state.tiles[tIdx] = { owner: 1, mortgaged: false, houses: 2 }
    const houseRent = tile.rent[2]
    gDebt.state.tiles[otherGroup[0] as number] = { owner: 0, mortgaged: false, houses: 0 }
    gDebt.state.tiles[otherGroup[1] as number] = { owner: 0, mortgaged: false, houses: 0 }
    const d0 = gDebt.state.players[0]
    if (!d0) throw new Error('missing d0')
    const setDebtCash = Math.max(0, houseRent - 10)
    const diffDebt = d0.cash - setDebtCash
    d0.cash -= diffDebt
    gDebt.state.bank += diffDebt
    gDebt.state.rng = findNextRoll(([a, b]) => a !== b && a + b === tIdx)
    const sDebt = apply(gDebt, { type: 'roll', player: 0 })
    expect(sDebt.game.state.pending[0]?.kind).toBe('debt')
    assertConserved(sDebt.game)
  })

  it('offers 2x buyout on rails and utilities', () => {
    const railIdx = firstRailIndex()
    const rail = classicBoard.tiles[railIdx]
    if (rail?.kind !== 'rail') throw new Error('expected rail')
    const gRail = cloneGame(makeGame(2, { allowBuyout: true, startingCash: 2000 }))
    gRail.state.tiles[railIdx] = { owner: 1, mortgaged: false, houses: 0 }
    gRail.state.rng = findNextRoll(([a, b]) => a !== b && a + b === railIdx)
    const sRail = apply(gRail, { type: 'roll', player: 0 })
    expect(sRail.game.state.pending[0]).toMatchObject({
      kind: 'buyout',
      tile: railIdx,
      price: rail.price * 2,
    })

    const utilIdx = firstUtilityIndex()
    const util = classicBoard.tiles[utilIdx]
    if (util?.kind !== 'utility') throw new Error('expected utility')
    const gUtil = cloneGame(makeGame(2, { allowBuyout: true, startingCash: 2000 }))
    gUtil.state.tiles[utilIdx] = { owner: 1, mortgaged: false, houses: 0 }
    gUtil.state.rng = findNextRoll(([a, b]) => a + b === utilIdx)
    const sUtil = apply(gUtil, { type: 'roll', player: 0 })
    expect(sUtil.game.state.pending[0]).toMatchObject({
      kind: 'buyout',
      tile: utilIdx,
      price: util.price * 2,
    })
  })

  it('respects firstLapNoBuy and still offers buyout when noRentInJail waives rent', () => {
    const tIdx = firstReachableProperty()
    const gLap0 = cloneGame(
      makeGame(2, { allowBuyout: true, firstLapNoBuy: true, startingCash: 2000 }),
    )
    gLap0.state.tiles[tIdx] = { owner: 1, mortgaged: false, houses: 0 }
    gLap0.state.rng = findNextRoll(([a, b]) => a !== b && a + b === tIdx)
    const sLap0 = apply(gLap0, { type: 'roll', player: 0 })
    expect(sLap0.game.state.pending[0]?.kind).toBe('manage')

    const gLap1 = cloneGame(
      makeGame(2, { allowBuyout: true, firstLapNoBuy: true, startingCash: 2000 }),
    )
    if (gLap1.state.players[0]) gLap1.state.players[0].laps = 1
    gLap1.state.tiles[tIdx] = { owner: 1, mortgaged: false, houses: 0 }
    gLap1.state.rng = findNextRoll(([a, b]) => a !== b && a + b === tIdx)
    const sLap1 = apply(gLap1, { type: 'roll', player: 0 })
    expect(sLap1.game.state.pending[0]?.kind).toBe('buyout')

    const gJail = cloneGame(
      makeGame(2, { allowBuyout: true, noRentInJail: true, startingCash: 2000 }),
    )
    gJail.state.tiles[tIdx] = { owner: 1, mortgaged: false, houses: 0 }
    if (gJail.state.players[1]) gJail.state.players[1].inJail = true
    gJail.state.rng = findNextRoll(([a, b]) => a !== b && a + b === tIdx)
    const sJail = apply(gJail, { type: 'roll', player: 0 })
    expect(sJail.events.some((e) => e.type === 'rentPaid')).toBe(false)
    expect(sJail.game.state.pending[0]?.kind).toBe('buyout')
  })

  it('ends the match with monopolyWin when buyout completes monopolyWinCount', () => {
    const { tiles } = firstPropertyGroup(2)
    const t0 = tiles[0] as number
    const t1 = tiles[1] as number
    const g = cloneGame(makeGame(2, { allowBuyout: true, monopolyWinCount: 1, startingCash: 2000 }))
    g.state.tiles[t0] = { owner: 0, mortgaged: false, houses: 0 }
    g.state.tiles[t1] = { owner: 1, mortgaged: false, houses: 0 }
    g.state.rng = findNextRoll(([a, b]) => a !== b && a + b === t1)
    const landed = apply(g, { type: 'roll', player: 0 })
    expect(landed.game.state.pending[0]?.kind).toBe('buyout')
    const won = apply(landed.game, { type: 'buyout', player: 0 })
    expect(won.game.state.winner).toBe(0)
    expect(won.events).toContainEqual({
      type: 'gameEnded',
      winner: 0,
      reason: 'monopolyWin',
    })
    assertConserved(won.game)
  })

  it('throws IllegalMoveError for invalid buyout or declineBuyout commands', () => {
    const g = cloneGame(makeGame(2, { allowBuyout: true }))
    expect(() => apply(g, { type: 'buyout', player: 0 })).toThrow(IllegalMoveError)
    expect(() => apply(g, { type: 'declineBuyout', player: 0 })).toThrow(IllegalMoveError)
  })
})
