import {
  type Board,
  classicBoard,
  classicDecks,
  classicMode,
  getDecksForBoard,
  mini24Board,
  saigonBoard,
} from '@antitrust/content'
import { apply, createGame, type Game, hashState, type Pending } from '@antitrust/engine'
import { describe, expect, it } from 'vitest'
import {
  type BotDifficulty,
  botCommand,
  chooseTradeProposal,
  computeSafetyReserve,
  evaluateTileValue,
  expectedRentAhead,
} from '../src'
import { unmortgageCost } from '../src/economy'

function makeGame(
  playerCount = 3,
  options?: {
    seed?: number
    auction?: boolean
    board?: Board
  },
): Game {
  const players = Array.from({ length: playerCount }, (_, id) => ({
    id,
    name: `P${id}`,
    isBot: true,
  }))
  const board = options?.board ?? classicBoard
  const step = createGame({
    modeId: 'classic',
    board,
    decks: classicDecks,
    settings: {
      ...classicMode.settings,
      maxPlayers: Math.max(4, playerCount),
      auction: options?.auction ?? true,
    },
    players,
    seed: options?.seed ?? 42,
  })
  return step.game
}

function mustPlayer(game: Game, id: number) {
  const player = game.state.players[id]
  if (!player) throw new Error(`missing player ${id}`)
  return player
}

function mustTile(game: Game, idx: number) {
  const tile = game.state.tiles[idx]
  if (!tile) throw new Error(`missing tile ${idx}`)
  return tile
}

function setPending(game: Game, pending: Pending[]): Game {
  return {
    ...game,
    state: {
      ...game.state,
      pending,
    },
  }
}

function makeCustom16Board(): Board {
  const groupA = {
    name: { vi: 'Nhóm A', en: 'Group A' },
    color: '#22aa66',
    type: 'property' as const,
  }
  const groupB = {
    name: { vi: 'Nhóm B', en: 'Group B' },
    color: '#3366cc',
    type: 'property' as const,
  }
  const prop = (group: string, name: string, price: number, houseCost: number, rent: number[]) => ({
    kind: 'property' as const,
    group,
    name: { vi: name, en: name },
    price,
    houseCost,
    rent: [rent[0] ?? 0, rent[1] ?? 0, rent[2] ?? 0, rent[3] ?? 0, rent[4] ?? 0, rent[5] ?? 0] as [
      number,
      number,
      number,
      number,
      number,
      number,
    ],
  })
  return {
    id: 'custom-16',
    name: { vi: 'Mini 16', en: 'Mini 16' },
    groups: { a: groupA, b: groupB },
    tiles: [
      { kind: 'start', name: { vi: 'Start', en: 'Start' } },
      prop('a', 'A1', 100, 50, [10, 40, 120, 300, 450, 600]),
      prop('a', 'A2', 100, 50, [10, 40, 120, 300, 450, 600]),
      { kind: 'tax', name: { vi: 'Tax', en: 'Tax' }, amount: 100 },
      { kind: 'jail', name: { vi: 'Jail', en: 'Jail' } },
      prop('b', 'B1', 160, 100, [14, 70, 200, 550, 750, 950]),
      prop('b', 'B2', 160, 100, [14, 70, 200, 550, 750, 950]),
      { kind: 'parking', name: { vi: 'Park', en: 'Park' } },
      prop('a', 'A3', 120, 50, [12, 50, 150, 360, 520, 700]),
      { kind: 'event', name: { vi: 'Luck', en: 'Luck' }, deck: 'luck' },
      prop('b', 'B3', 180, 100, [16, 80, 220, 600, 800, 1000]),
      { kind: 'parking', name: { vi: 'Park 2', en: 'Park 2' } },
      { kind: 'goToJail', name: { vi: 'Go Jail', en: 'Go Jail' } },
      prop('a', 'A4', 120, 50, [12, 50, 150, 360, 520, 700]),
      prop('b', 'B4', 180, 100, [16, 80, 220, 600, 800, 1000]),
      { kind: 'tax', name: { vi: 'Luxury', en: 'Luxury' }, amount: 150 },
    ],
  }
}

describe('botCommand — basic invariants', () => {
  it('returns null when game has ended, player is bankrupt, or not acting', () => {
    const base = makeGame(3)
    expect(botCommand(base, 1, 'hard')).toBeNull()

    const ended: Game = { ...base, state: { ...base.state, winner: 0, pending: [] } }
    expect(botCommand(ended, 0, 'hard')).toBeNull()

    const bankruptPlayers = base.state.players.map((p) =>
      p.id === 0 ? { ...p, status: 'bankrupt' as const } : p,
    )
    const bankrupt: Game = { ...base, state: { ...base.state, players: bankruptPlayers } }
    expect(botCommand(bankrupt, 0, 'hard')).toBeNull()

    const auctioned = setPending(base, [
      {
        id: 10,
        kind: 'auction',
        tile: 1,
        minBid: 1,
        eligible: [0, 1],
        responses: { 0: 20 },
      },
    ])
    expect(botCommand(auctioned, 0, 'hard')).toBeNull()
    expect(botCommand(auctioned, 2, 'hard')).toBeNull()
  })

  it('rolls when pending is roll', () => {
    const game = makeGame(2)
    for (const diff of ['easy', 'normal', 'hard'] satisfies BotDifficulty[]) {
      expect(botCommand(game, 0, diff)).toEqual({ type: 'roll', player: 0 })
    }
  })

  it('is deterministic and never mutates input game state', () => {
    const game = makeGame(3, { seed: 123 })
    const buyGame = setPending(game, [{ id: 10, kind: 'buy', player: 0, tile: 16, price: 180 }])
    const before = hashState(buyGame.state)
    const cmd1 = botCommand(buyGame, 0, 'hard')
    const cmd2 = botCommand(buyGame, 0, 'hard')
    expect(cmd1).toEqual(cmd2)
    expect(hashState(buyGame.state)).toBe(before)
  })
})

describe('2d6 hazard and safety reserve', () => {
  it('computes strictly higher expectedRentAhead when opponent developed tiles lie 2-12 ahead', () => {
    const safe = makeGame(2)
    const risky = makeGame(2)
    // Player 0 is at pos 0; opponent (1) owns hoan-kiem with 3 houses on tiles 6, 8, 9
    for (const idx of [6, 8, 9]) {
      const tile = risky.state.tiles[idx]
      if (tile) {
        tile.owner = 1
        tile.houses = 3
      }
    }
    const safeExp = expectedRentAhead(safe, 0)
    const riskyExp = expectedRentAhead(risky, 0)
    expect(riskyExp).toBeGreaterThan(safeExp + 50)
  })

  it('works on custom board lengths (not hardcoded to 40 tiles)', () => {
    const custom = makeCustom16Board()
    const game = makeGame(2, { board: custom })
    // Player 0 at pos 14 wraps around 16-tile board onto tiles 0..10 (hitting A1=1, A2=2, Tax=3, B1=5, B2=6)
    mustPlayer(game, 0).pos = 14
    mustTile(game, 1).owner = 1
    mustTile(game, 1).houses = 3
    mustTile(game, 2).owner = 1
    mustTile(game, 2).houses = 3
    mustTile(game, 5).owner = 1
    mustTile(game, 5).houses = 2

    const threat = expectedRentAhead(game, 0)
    expect(threat).toBeGreaterThan(40)
    const reserveHard = computeSafetyReserve(game, 0, 'hard')
    const reserveEasy = computeSafetyReserve(game, 0, 'easy')
    expect(reserveHard).toBeGreaterThan(reserveEasy)
  })
})

describe('property valuation and buy decisions', () => {
  it('values monopoly-completing tiles far above unrelated streets of the same price', () => {
    const game = makeGame(2)
    // ba-dinh group: 16 (180), 18 (180), 19 (200)
    // tay-ho group: 11 (140), 13 (140), 14 (160)
    // hai-ba-trung: 21 (220), 23 (220), 24 (240)
    // Player 0 already owns 16 & 18; tile 18 is unrelated if we compare 16 vs 11? Use exact same price:
    // hoan-kiem: 6 (100), 8 (100), 9 (120) vs compare ba-dinh 16/18 with hai-ba-trung?
    // Better: compare tile 18 (price 180) when owning 16+19 vs fresh game where player owns nothing.
    const freshVal = evaluateTileValue(game, 0, 18, 'hard')
    mustTile(game, 16).owner = 0
    mustTile(game, 19).owner = 0
    const completeVal = evaluateTileValue(game, 0, 18, 'hard')
    expect(completeVal).toBeGreaterThan(freshVal * 1.8)
  })

  it('values blocking an opponent monopoly and buys aggressively on hard', () => {
    const game = makeGame(2)
    // Opponent owns 16 & 19 in ba-dinh; tile 18 blocks their monopoly
    mustTile(game, 16).owner = 1
    mustTile(game, 19).owner = 1
    const baseGame = makeGame(2)
    const normalTileVal = evaluateTileValue(baseGame, 0, 18, 'hard')
    const blockVal = evaluateTileValue(game, 0, 18, 'hard')
    expect(blockVal).toBeGreaterThan(normalTileVal * 1.5)

    // With tight cash (220 cash, price 180 -> 40 left), hard still buys to block opponent's monopoly
    mustPlayer(game, 0).cash = 220
    const buyBlock = setPending(game, [{ id: 10, kind: 'buy', player: 0, tile: 18, price: 180 }])
    expect(botCommand(buyBlock, 0, 'hard')).toEqual({ type: 'buy', player: 0 })
  })

  it('scales rail value with count already owned', () => {
    const g0 = makeGame(2)
    const g1 = makeGame(2)
    mustTile(g1, 5).owner = 0
    const g2 = makeGame(2)
    mustTile(g2, 5).owner = 0
    mustTile(g2, 15).owner = 0

    const v0 = evaluateTileValue(g0, 0, 25, 'hard')
    const v1 = evaluateTileValue(g1, 0, 25, 'hard')
    const v2 = evaluateTileValue(g2, 0, 25, 'hard')
    expect(v1).toBeGreaterThan(v0)
    expect(v2).toBeGreaterThan(v1)
  })

  it('declines a non-critical tile when buying leaves cash dangerously low against opponent rents', () => {
    const game = makeGame(2)
    mustPlayer(game, 0).pos = 1
    mustPlayer(game, 0).cash = 190
    // Opponent has heavy houses right ahead on 6, 8, 9
    for (const idx of [6, 8, 9]) {
      mustTile(game, idx).owner = 1
      mustTile(game, idx).houses = 3
    }
    const buyGame = setPending(game, [{ id: 10, kind: 'buy', player: 0, tile: 16, price: 180 }])
    expect(botCommand(buyGame, 0, 'hard')).toEqual({ type: 'decline', player: 0 })
  })
})

describe('sealed-bid auctions', () => {
  it('wins cheaply at minBid when all other eligible players are out of cash or ineligible', () => {
    const game = makeGame(3)
    const auctionGame = setPending(game, [
      {
        id: 11,
        kind: 'auction',
        tile: 26, // price 260
        minBid: 1,
        eligible: [0],
        responses: {},
      },
    ])
    expect(botCommand(auctionGame, 0, 'hard')).toEqual({ type: 'bid', player: 0, amount: 1 })
  })

  it('caps bid at opponent cash + tie-break offset when player has higher PlayerId', () => {
    const game = makeGame(2)
    // Player 0 (lower id, wins ties) only has $40 cash; Player 1 has $800 cash.
    mustPlayer(game, 0).cash = 40
    mustPlayer(game, 1).cash = 800
    const auctionGame = setPending(game, [
      {
        id: 12,
        kind: 'auction',
        tile: 26, // Thái Hà price 260
        minBid: 1,
        eligible: [0, 1],
        responses: {},
      },
    ])
    const cmd = botCommand(auctionGame, 1, 'hard')
    expect(cmd).toEqual({ type: 'bid', player: 1, amount: 41 })
  })

  it('bids higher on hard than easy for a monopoly-completing auction', () => {
    const game = makeGame(2)
    mustTile(game, 16).owner = 0
    mustTile(game, 19).owner = 0
    mustPlayer(game, 0).cash = 1000
    mustPlayer(game, 1).cash = 1000
    const auctionGame = setPending(game, [
      {
        id: 13,
        kind: 'auction',
        tile: 18, // completes ba-dinh monopoly for P0
        minBid: 1,
        eligible: [0, 1],
        responses: {},
      },
    ])
    const easyCmd = botCommand(auctionGame, 0, 'easy')
    const hardCmd = botCommand(auctionGame, 0, 'hard')
    expect(easyCmd?.type).toBe('bid')
    expect(hardCmd?.type).toBe('bid')
    if (easyCmd?.type === 'bid' && hardCmd?.type === 'bid') {
      expect(hardCmd.amount).toBeGreaterThan(easyCmd.amount)
      expect(Number.isInteger(hardCmd.amount)).toBe(true)
      expect(hardCmd.amount).toBeGreaterThanOrEqual(1)
      expect(hardCmd.amount).toBeLessThanOrEqual(1000)
    }
  })

  it('passes when minBid exceeds cash or willingness', () => {
    const game = makeGame(2)
    mustPlayer(game, 0).cash = 50
    const auctionGame = setPending(game, [
      {
        id: 14,
        kind: 'auction',
        tile: 1,
        minBid: 80,
        eligible: [0, 1],
        responses: {},
      },
    ])
    expect(botCommand(auctionGame, 0, 'hard')).toEqual({ type: 'pass', player: 0 })
  })
})

describe('manage phase', () => {
  it('unmortgages a mortgaged tile inside a completed color group before ending turn', () => {
    const game = makeGame(2)
    mustPlayer(game, 0).cash = 600
    // Complete old-quarter: tiles 1 and 3, with tile 1 mortgaged (unmortgage cost = ceil(60*11/20) = 33)
    mustTile(game, 1).owner = 0
    mustTile(game, 1).mortgaged = true
    mustTile(game, 3).owner = 0
    const manageGame = setPending(game, [{ id: 20, kind: 'manage', player: 0 }])
    expect(botCommand(manageGame, 0, 'hard')).toEqual({ type: 'unmortgage', player: 0, tile: 1 })
  })

  it('builds on the highest marginal rent-per-dollar ROI property while respecting evenBuild', () => {
    const game = makeGame(2)
    mustPlayer(game, 0).cash = 1200
    // Player 0 owns old-quarter (1, 3: houseCost 50) and ba-dinh (16, 18, 19: houseCost 100)
    // On ba-dinh: 16 has 2 houses, 18 has 2 houses, 19 has 2 houses -> 3rd house jumps rent by +350/+350/+380 per $100 (3.5-3.8x)
    // On old-quarter: 1 has 0 houses (+8/50 = 0.16x), 3 has 0 houses (+16/50 = 0.32x)
    mustTile(game, 1).owner = 0
    mustTile(game, 3).owner = 0
    mustTile(game, 16).owner = 0
    mustTile(game, 16).houses = 2
    mustTile(game, 18).owner = 0
    mustTile(game, 18).houses = 2
    mustTile(game, 19).owner = 0
    mustTile(game, 19).houses = 2

    const manageGame = setPending(game, [{ id: 21, kind: 'manage', player: 0 }])
    const cmd = botCommand(manageGame, 0, 'hard')
    expect(cmd?.type).toBe('build')
    if (cmd?.type === 'build') {
      expect([16, 18, 19]).toContain(cmd.tile)
      // Verify engine accepts it
      expect(() => apply(manageGame, cmd)).not.toThrow()
    }
  })

  it('never mortgages or sells houses during manage and ends turn when broke', () => {
    const game = makeGame(2)
    mustPlayer(game, 0).cash = 30
    mustTile(game, 1).owner = 0
    mustTile(game, 3).owner = 0
    mustTile(game, 1).houses = 1
    mustTile(game, 5).owner = 0
    const manageGame = setPending(game, [{ id: 22, kind: 'manage', player: 0 }])
    expect(botCommand(manageGame, 0, 'hard')).toEqual({ type: 'endTurn', player: 0 })
  })
})

describe('debt liquidation', () => {
  it('pays debt immediately when cash covers it', () => {
    const game = makeGame(2)
    mustPlayer(game, 0).cash = 200
    const debtGame = setPending(game, [
      { id: 30, kind: 'debt', player: 0, creditor: 1, amount: 150 },
    ])
    expect(botCommand(debtGame, 0, 'hard')).toEqual({ type: 'payDebt', player: 0 })
  })

  it('mortgages a dead property before selling houses on a developed monopoly on normal/hard', () => {
    const game = makeGame(2)
    mustPlayer(game, 0).cash = 50
    // Developed monopoly on ba-dinh
    for (const idx of [16, 18, 19]) {
      mustTile(game, idx).owner = 0
      mustTile(game, idx).houses = 2
    }
    // Dead standalone property on tile 1 (opponent owns 3)
    mustTile(game, 1).owner = 0
    mustTile(game, 3).owner = 1

    const debtGame = setPending(game, [
      { id: 31, kind: 'debt', player: 0, creditor: 1, amount: 80 },
    ])
    expect(botCommand(debtGame, 0, 'normal')).toEqual({ type: 'mortgage', player: 0, tile: 1 })
    expect(botCommand(debtGame, 0, 'hard')).toEqual({ type: 'mortgage', player: 0, tile: 1 })
  })

  it('sells houses from the lower marginal rent-loss group first when forced to sell', () => {
    const game = makeGame(2)
    mustPlayer(game, 0).cash = 0
    // old-quarter (1, 3: houseCost 50, refund 25): at 3 houses -> 2 houses loses 60 (1->30: 2.4 loss/$) or 120 (4.8)
    // ba-dinh (16, 18, 19: houseCost 100, refund 50): at 3 houses -> 2 houses loses 350/50 = 7.0 loss/$
    mustTile(game, 1).owner = 0
    mustTile(game, 1).houses = 3
    mustTile(game, 3).owner = 0
    mustTile(game, 3).houses = 3
    mustTile(game, 16).owner = 0
    mustTile(game, 16).houses = 3
    mustTile(game, 18).owner = 0
    mustTile(game, 18).houses = 3
    mustTile(game, 19).owner = 0
    mustTile(game, 19).houses = 3

    const debtGame = setPending(game, [
      { id: 32, kind: 'debt', player: 0, creditor: 1, amount: 25 },
    ])
    const cmd = botCommand(debtGame, 0, 'hard')
    expect(cmd?.type).toBe('sellHouses')
    if (cmd?.type === 'sellHouses') {
      expect([1, 3]).toContain(cmd.tile)
    }
  })

  it('declares bankruptcy when short on cash and nothing can be liquidated', () => {
    const game = makeGame(2)
    mustPlayer(game, 0).cash = 10
    const debtGame = setPending(game, [
      { id: 33, kind: 'debt', player: 0, creditor: 'bank', amount: 100 },
    ])
    expect(botCommand(debtGame, 0, 'hard')).toEqual({ type: 'bankrupt', player: 0 })
  })
})

describe('jail strategy', () => {
  it('leaves jail immediately in early game using card or fine', () => {
    const cardGame = makeGame(2)
    mustPlayer(cardGame, 0).inJail = true
    mustPlayer(cardGame, 0).pos = 10
    mustPlayer(cardGame, 0).jailCards = 1
    const withCard = setPending(cardGame, [{ id: 40, kind: 'jail', player: 0 }])
    expect(botCommand(withCard, 0, 'hard')).toEqual({ type: 'useJailCard', player: 0 })

    const fineGame = makeGame(2)
    mustPlayer(fineGame, 0).inJail = true
    mustPlayer(fineGame, 0).pos = 10
    mustPlayer(fineGame, 0).cash = 800
    const withFine = setPending(fineGame, [{ id: 41, kind: 'jail', player: 0 }])
    expect(botCommand(withFine, 0, 'hard')).toEqual({ type: 'payJailFine', player: 0 })
  })

  it('shelters in jail during late game when opponents have developed monopolies', () => {
    const game = makeGame(2)
    mustPlayer(game, 0).inJail = true
    mustPlayer(game, 0).pos = 10
    mustPlayer(game, 0).cash = 800
    mustPlayer(game, 0).jailAttempts = 0
    // Mark most tiles owned and give opponent developed monopolies
    for (const [idx, tile] of game.board.tiles.entries()) {
      if (tile.kind === 'property' || tile.kind === 'rail' || tile.kind === 'utility') {
        mustTile(game, idx).owner = 1
        if (idx === 16 || idx === 18 || idx === 19) {
          mustTile(game, idx).houses = 4
        }
      }
    }
    const jail0 = setPending(game, [{ id: 42, kind: 'jail', player: 0 }])
    expect(botCommand(jail0, 0, 'hard')).toEqual({ type: 'roll', player: 0 })

    mustPlayer(game, 0).jailAttempts = 1
    const jail1 = setPending(game, [{ id: 43, kind: 'jail', player: 0 }])
    expect(botCommand(jail1, 0, 'hard')).toEqual({ type: 'roll', player: 0 })

    // On attempt 2 with a jail card, uses card to dodge forced fine
    mustPlayer(game, 0).jailAttempts = 2
    mustPlayer(game, 0).jailCards = 1
    const jail2 = setPending(game, [{ id: 44, kind: 'jail', player: 0 }])
    expect(botCommand(jail2, 0, 'hard')).toEqual({ type: 'useJailCard', player: 0 })
  })
})

describe('custom rules adaptation', () => {
  it('increases safety reserve and avoids mortgage when allowMortgage=false', () => {
    const base = makeGame(2)
    const noMort = makeGame(2)
    noMort.state.settings.allowMortgage = false
    expect(computeSafetyReserve(noMort, 0, 'hard')).toBeGreaterThan(
      computeSafetyReserve(base, 0, 'hard'),
    )
  })

  it('ignores jailed owners in expectedRentAhead and exits jail early when noRentInJail=true', () => {
    const game = makeGame(2)
    game.state.settings.noRentInJail = true
    for (const idx of [6, 8, 9]) {
      mustTile(game, idx).owner = 1
      mustTile(game, idx).houses = 3
    }
    const threatFree = expectedRentAhead(game, 0)
    mustPlayer(game, 1).inJail = true
    const threatJailed = expectedRentAhead(game, 0)
    expect(threatJailed).toBeLessThan(threatFree)

    // Bot holding a developed group leaves jail early instead of sheltering when noRentInJail=true
    const jailGame = makeGame(2)
    jailGame.state.settings.noRentInJail = true
    mustPlayer(jailGame, 0).inJail = true
    mustPlayer(jailGame, 0).pos = 10
    mustPlayer(jailGame, 0).cash = 800
    for (const [idx, tile] of jailGame.board.tiles.entries()) {
      if (tile.kind === 'property' || tile.kind === 'rail' || tile.kind === 'utility') {
        mustTile(jailGame, idx).owner = 1
        if (idx === 16 || idx === 18 || idx === 19) mustTile(jailGame, idx).houses = 4
      }
    }
    for (const idx of [6, 8, 9]) {
      mustTile(jailGame, idx).owner = 0
      mustTile(jailGame, idx).houses = 2
    }
    const jailPending = setPending(jailGame, [{ id: 50, kind: 'jail', player: 0 }])
    expect(botCommand(jailPending, 0, 'hard')).toEqual({ type: 'payJailFine', player: 0 })
  })

  it('disables trade proposals when allowTrading=false and uses mortgageFee flag', () => {
    const game = makeGame(2)
    game.state.settings.allowTrading = false
    mustTile(game, 16).owner = 0
    mustTile(game, 19).owner = 0
    mustTile(game, 18).owner = 1
    const manageGame = setPending(game, [{ id: 51, kind: 'manage', player: 0 }])
    expect(chooseTradeProposal(manageGame, 0, 'hard')).toBeNull()

    expect(unmortgageCost(101, false)).toBe(50)
    expect(unmortgageCost(101, true)).toBe(56)
  })

  it('runs a full 3-bot match cleanly under extreme custom rules with exact conservation', () => {
    let game = createGame({
      modeId: 'extreme',
      board: classicBoard,
      decks: classicDecks,
      settings: {
        ...classicMode.settings,
        maxPlayers: 3,
        allowMortgage: false,
        mortgageFee: false,
        noRentInJail: true,
        allowTrading: false,
        randomizeTurnOrder: true,
        requireMonopolyToBuild: false,
        startingProperties: 2,
        monopolyWinCount: 2,
        bankruptcyAssets: 'bank',
        snakeEyesBonus: 200,
        firstLapNoBuy: true,
        tripleDoublesToJail: false,
        maxJailTurns: 1,
        turnLimit: 120,
      },
      players: [
        { id: 0, name: 'B0', isBot: true },
        { id: 1, name: 'B1', isBot: true },
        { id: 2, name: 'B2', isBot: true },
      ],
      seed: 2026,
    }).game

    for (let step = 0; step < 500 && game.state.winner === null; step++) {
      const auction = game.state.pending.find((p) => p.kind === 'auction')
      const actor = auction
        ? auction.eligible.find((id) => auction.responses[id] === undefined)
        : game.state.pending.find((p) => 'player' in p)?.player
      const pid = actor ?? game.state.turn.player
      const cmd = botCommand(game, pid, 'hard')
      expect(cmd).not.toBeNull()
      if (!cmd) break
      game = apply(game, cmd).game
      const sum = game.state.players.reduce((a, p) => a + p.cash, 0)
      expect(sum + game.state.pot + game.state.bank).toBe(0)
    }
    expect(game.state.winner).not.toBeNull()
  })

  it('completes full 3-bot matches on saigonBoard and mini24Board with exact conservation', () => {
    for (const board of [saigonBoard, mini24Board]) {
      let game = createGame({
        modeId: 'quick',
        board,
        decks: getDecksForBoard(board.id),
        settings: { ...classicMode.settings, maxPlayers: 3, turnLimit: 80 },
        players: [
          { id: 0, name: 'B0', isBot: true },
          { id: 1, name: 'B1', isBot: true },
          { id: 2, name: 'B2', isBot: true },
        ],
        seed: 909,
      }).game

      for (let step = 0; step < 500 && game.state.winner === null; step++) {
        const auction = game.state.pending.find((p) => p.kind === 'auction')
        const actor = auction
          ? auction.eligible.find((id) => auction.responses[id] === undefined)
          : game.state.pending.find((p) => 'player' in p)?.player
        const pid = actor ?? game.state.turn.player
        const cmd = botCommand(game, pid, 'normal')
        expect(cmd).not.toBeNull()
        if (!cmd) break
        game = apply(game, cmd).game
        const sum = game.state.players.reduce((a, p) => a + p.cash, 0)
        expect(sum + game.state.pot + game.state.bank).toBe(0)
      }
      expect(game.state.winner).not.toBeNull()
    }
  })

  it('handles buyout decisions strategically and finishes a full 3-bot allowBuyout match', () => {
    // Completes own monopoly with healthy cash -> buyout
    const ownGame = makeGame(2)
    ownGame.state.settings.allowBuyout = true
    mustTile(ownGame, 16).owner = 0
    mustTile(ownGame, 19).owner = 0
    mustTile(ownGame, 18).owner = 1
    mustPlayer(ownGame, 0).cash = 1200
    const ownPending = setPending(ownGame, [
      { id: 80, kind: 'buyout', player: 0, owner: 1, tile: 18, price: 360 },
    ])
    expect(botCommand(ownPending, 0, 'hard')).toEqual({ type: 'buyout', player: 0 })

    // Breaks opponent monopoly with healthy cash -> buyout
    const breakGame = makeGame(2)
    breakGame.state.settings.allowBuyout = true
    mustTile(breakGame, 16).owner = 1
    mustTile(breakGame, 18).owner = 1
    mustTile(breakGame, 19).owner = 1
    mustPlayer(breakGame, 0).cash = 1500
    const breakPending = setPending(breakGame, [
      { id: 81, kind: 'buyout', player: 0, owner: 1, tile: 18, price: 360 },
    ])
    expect(botCommand(breakPending, 0, 'hard')).toEqual({ type: 'buyout', player: 0 })

    // Low cash on non-critical tile -> declineBuyout
    const lowGame = makeGame(2)
    lowGame.state.settings.allowBuyout = true
    mustTile(lowGame, 1).owner = 1
    mustPlayer(lowGame, 0).cash = 130
    const lowPending = setPending(lowGame, [
      { id: 82, kind: 'buyout', player: 0, owner: 1, tile: 1, price: 120 },
    ])
    expect(botCommand(lowPending, 0, 'normal')).toEqual({ type: 'declineBuyout', player: 0 })

    // Full 3-bot simulation with allowBuyout enabled
    let sim = createGame({
      modeId: 'buyout-sim',
      board: classicBoard,
      decks: classicDecks,
      settings: {
        ...classicMode.settings,
        maxPlayers: 3,
        startingCash: 2200,
        allowBuyout: true,
        turnLimit: 80,
      },
      players: [
        { id: 0, name: 'B0', isBot: true },
        { id: 1, name: 'B1', isBot: true },
        { id: 2, name: 'B2', isBot: true },
      ],
      seed: 31415,
    }).game

    for (let step = 0; step < 500 && sim.state.winner === null; step++) {
      const auction = sim.state.pending.find((p) => p.kind === 'auction')
      const actor = auction
        ? auction.eligible.find((id) => auction.responses[id] === undefined)
        : sim.state.pending.find((p) => 'player' in p)?.player
      const pid = actor ?? sim.state.turn.player
      const cmd = botCommand(sim, pid, 'hard')
      expect(cmd).not.toBeNull()
      if (!cmd) break
      sim = apply(sim, cmd).game
      const sum = sim.state.players.reduce((a, p) => a + p.cash, 0)
      expect(sum + sim.state.pot + sim.state.bank).toBe(0)
    }
    expect(sim.state.winner).not.toBeNull()
  })
})
