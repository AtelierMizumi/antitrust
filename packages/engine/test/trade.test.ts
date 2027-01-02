import { classicBoard, classicDecks, classicMode } from '@antitrust/content'
import { describe, expect, it } from 'vitest'
import {
  apply,
  createGame,
  type Game,
  hashState,
  IllegalMoveError,
  legalMoves,
  type TradeBundle,
  tradableTiles,
} from '../src'

function findPropertyIndices(groupIndex = 0): number[] {
  const groups = Object.keys(classicBoard.groups)
  const group = groups[groupIndex]
  if (!group) throw new Error('missing property group')
  return classicBoard.tiles
    .map((t, i) => (t.kind === 'property' && t.group === group ? i : -1))
    .filter((i) => i >= 0)
}

function findRailIndex(): number {
  const idx = classicBoard.tiles.findIndex((t) => t.kind === 'rail')
  if (idx < 0) throw new Error('missing rail')
  return idx
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function setupManageGame(playerCount = 3): Game {
  const players = Array.from({ length: playerCount }, (_, id) => ({
    id,
    name: `P${id}`,
  }))
  const init = createGame({
    modeId: 'classic',
    board: classicBoard,
    decks: classicDecks,
    settings: { ...classicMode.settings, maxPlayers: 30 },
    players,
    seed: 42,
  })
  const state = clone(init.game.state)
  state.pending = [{ id: 99, kind: 'manage', player: 0 }]
  state.turn = { player: 0, index: 1 }
  return { ...init.game, state }
}

const EMPTY_BUNDLE: TradeBundle = { cash: 0, tiles: [], jailCards: 0 }

function assertConserved(game: Game) {
  const sumCash = game.state.players.reduce((a, p) => a + p.cash, 0)
  expect(sumCash + game.state.pot + game.state.bank).toBe(0)
}

describe('player-to-player trading', () => {
  it('swaps cash, tiles, jail cards, preserves mortgaged state and money conservation on accept', () => {
    const groupA = findPropertyIndices(0)
    const groupB = findPropertyIndices(1)
    const tileA0 = groupA[0] as number
    const tileB0 = groupB[0] as number
    const rail = findRailIndex()

    const base = setupManageGame(3)
    const st = clone(base.state)
    const p0 = st.players[0]
    const p1 = st.players[1]
    if (!p0 || !p1) throw new Error('missing players')
    p0.jailCards = 1
    p1.jailCards = 2
    st.tiles[tileA0] = { owner: 0, mortgaged: true, houses: 0 }
    st.tiles[tileB0] = { owner: 1, mortgaged: false, houses: 0 }
    st.tiles[rail] = { owner: 1, mortgaged: false, houses: 0 }
    const game: Game = { ...base, state: st }

    const beforeHash = hashState(game.state)
    const startP0Cash = p0.cash
    const startP1Cash = p1.cash

    const proposed = apply(game, {
      type: 'proposeTrade',
      player: 0,
      to: 1,
      offer: { cash: 150, tiles: [tileA0], jailCards: 1 },
      request: { cash: 50, tiles: [tileB0, rail], jailCards: 1 },
    })

    // Immutability
    expect(hashState(game.state)).toBe(beforeHash)
    assertConserved(proposed.game)

    const pend = proposed.game.state.pending[0]
    expect(pend?.kind).toBe('trade')
    if (pend?.kind !== 'trade') throw new Error('expected trade pending')
    expect(pend.player).toBe(1)
    expect(pend.from).toBe(0)
    expect(pend.to).toBe(1)
    expect(proposed.events.some((e) => e.type === 'tradeProposed')).toBe(true)

    // legalMoves during pending trade
    expect(legalMoves(proposed.game, 1)).toEqual([
      { type: 'acceptTrade', player: 1, tradeId: pend.id },
      { type: 'rejectTrade', player: 1, tradeId: pend.id },
    ])
    expect(legalMoves(proposed.game, 0)).toEqual([
      { type: 'cancelTrade', player: 0, tradeId: pend.id },
    ])
    expect(legalMoves(proposed.game, 2)).toEqual([])

    const preAcceptHash = hashState(proposed.game.state)
    const accepted = apply(proposed.game, {
      type: 'acceptTrade',
      player: 1,
      tradeId: pend.id,
    })

    expect(hashState(proposed.game.state)).toBe(preAcceptHash)
    assertConserved(accepted.game)

    expect(accepted.game.state.players[0]?.cash).toBe(startP0Cash - 100)
    expect(accepted.game.state.players[1]?.cash).toBe(startP1Cash + 100)
    expect(accepted.game.state.players[0]?.jailCards).toBe(1)
    expect(accepted.game.state.players[1]?.jailCards).toBe(2)

    expect(accepted.game.state.tiles[tileA0]?.owner).toBe(1)
    expect(accepted.game.state.tiles[tileA0]?.mortgaged).toBe(true)
    expect(accepted.game.state.tiles[tileB0]?.owner).toBe(0)
    expect(accepted.game.state.tiles[rail]?.owner).toBe(0)

    expect(accepted.game.state.pending[0]?.kind).toBe('manage')
    if (accepted.game.state.pending[0]?.kind === 'manage') {
      expect(accepted.game.state.pending[0].player).toBe(0)
    }

    expect(accepted.events.some((e) => e.type === 'tradeAccepted')).toBe(true)
    expect(accepted.events.filter((e) => e.type === 'cash' && e.reason === 'trade')).toHaveLength(2)
  })

  it('rejectTrade leaves assets untouched and returns proposer to manage', () => {
    const tileA0 = findPropertyIndices(0)[0] as number
    const base = setupManageGame(2)
    const st = clone(base.state)
    st.tiles[tileA0] = { owner: 0, mortgaged: false, houses: 0 }
    const game: Game = { ...base, state: st }

    const proposed = apply(game, {
      type: 'proposeTrade',
      player: 0,
      to: 1,
      offer: { cash: 0, tiles: [tileA0], jailCards: 0 },
      request: { cash: 200, tiles: [], jailCards: 0 },
    })
    const pend = proposed.game.state.pending[0]
    if (pend?.kind !== 'trade') throw new Error('expected trade')

    const rejected = apply(proposed.game, {
      type: 'rejectTrade',
      player: 1,
      tradeId: pend.id,
    })
    assertConserved(rejected.game)
    expect(rejected.game.state.tiles[tileA0]?.owner).toBe(0)
    expect(rejected.game.state.players[0]?.cash).toBe(game.state.players[0]?.cash)
    expect(rejected.game.state.pending[0]?.kind).toBe('manage')
    if (rejected.game.state.pending[0]?.kind === 'manage') {
      expect(rejected.game.state.pending[0].player).toBe(0)
    }
    expect(rejected.events.some((e) => e.type === 'tradeRejected')).toBe(true)
  })

  it('cancelTrade leaves assets untouched and returns proposer to manage', () => {
    const tileB0 = findPropertyIndices(1)[0] as number
    const base = setupManageGame(2)
    const st = clone(base.state)
    st.tiles[tileB0] = { owner: 1, mortgaged: false, houses: 0 }
    const game: Game = { ...base, state: st }

    const proposed = apply(game, {
      type: 'proposeTrade',
      player: 0,
      to: 1,
      offer: { cash: 100, tiles: [], jailCards: 0 },
      request: { cash: 0, tiles: [tileB0], jailCards: 0 },
    })
    const pend = proposed.game.state.pending[0]
    if (pend?.kind !== 'trade') throw new Error('expected trade')

    const cancelled = apply(proposed.game, {
      type: 'cancelTrade',
      player: 0,
      tradeId: pend.id,
    })
    assertConserved(cancelled.game)
    expect(cancelled.game.state.tiles[tileB0]?.owner).toBe(1)
    expect(cancelled.game.state.pending[0]?.kind).toBe('manage')
    expect(cancelled.events.some((e) => e.type === 'tradeCancelled')).toBe(true)
  })

  it('tradableTiles excludes unowned, non-buyable, and house-bearing groups while including mortgaged house-free tiles', () => {
    const groupA = findPropertyIndices(0)
    const groupB = findPropertyIndices(1)
    const rail = findRailIndex()
    const base = setupManageGame(2)
    const st = clone(base.state)

    // Own whole groupA, with 1 house on first tile -> ENTIRE groupA blocked from trading
    for (const idx of groupA) {
      st.tiles[idx] = { owner: 0, mortgaged: false, houses: 0 }
    }
    const firstA = groupA[0] as number
    st.tiles[firstA] = { owner: 0, mortgaged: false, houses: 1 }

    // Own one mortgaged tile in groupB (no houses) + one rail -> both tradable
    const b0 = groupB[0] as number
    st.tiles[b0] = { owner: 0, mortgaged: true, houses: 0 }
    st.tiles[rail] = { owner: 0, mortgaged: false, houses: 0 }

    const game: Game = { ...base, state: st }
    const list = tradableTiles(game, 0)
    expect(list).toEqual([b0, rail].sort((a, b) => a - b))
  })

  it('rejects all illegal trade proposals and responses with IllegalMoveError', () => {
    const groupA = findPropertyIndices(0)
    const a0 = groupA[0] as number
    const a1 = groupA[1] as number
    const rail = findRailIndex()
    const base = setupManageGame(3)
    const st = clone(base.state)
    const p2 = st.players[2]
    if (!p2) throw new Error('missing p2')
    p2.status = 'bankrupt'
    st.tiles[a0] = { owner: 0, mortgaged: false, houses: 0 }
    st.tiles[a1] = { owner: 0, mortgaged: false, houses: 1 }
    st.tiles[rail] = { owner: 1, mortgaged: false, houses: 0 }
    const game: Game = { ...base, state: st }

    // Outside manage
    const rollSt = clone(game.state)
    rollSt.pending = [{ id: 1, kind: 'roll', player: 0 }]
    expect(() =>
      apply(
        { ...game, state: rollSt },
        {
          type: 'proposeTrade',
          player: 0,
          to: 1,
          offer: { cash: 10, tiles: [], jailCards: 0 },
          request: EMPTY_BUNDLE,
        },
      ),
    ).toThrow(IllegalMoveError)

    // Self-trade
    expect(() =>
      apply(game, {
        type: 'proposeTrade',
        player: 0,
        to: 0,
        offer: { cash: 10, tiles: [], jailCards: 0 },
        request: EMPTY_BUNDLE,
      }),
    ).toThrow(IllegalMoveError)

    // Bankrupt target
    expect(() =>
      apply(game, {
        type: 'proposeTrade',
        player: 0,
        to: 2,
        offer: { cash: 10, tiles: [], jailCards: 0 },
        request: EMPTY_BUNDLE,
      }),
    ).toThrow(IllegalMoveError)

    // Both empty
    expect(() =>
      apply(game, {
        type: 'proposeTrade',
        player: 0,
        to: 1,
        offer: EMPTY_BUNDLE,
        request: EMPTY_BUNDLE,
      }),
    ).toThrow(IllegalMoveError)

    // Negative / non-integer / excess cash or jailCards
    expect(() =>
      apply(game, {
        type: 'proposeTrade',
        player: 0,
        to: 1,
        offer: { cash: -5, tiles: [], jailCards: 0 },
        request: EMPTY_BUNDLE,
      }),
    ).toThrow(IllegalMoveError)
    expect(() =>
      apply(game, {
        type: 'proposeTrade',
        player: 0,
        to: 1,
        offer: { cash: 10.5, tiles: [], jailCards: 0 },
        request: EMPTY_BUNDLE,
      }),
    ).toThrow(IllegalMoveError)
    expect(() =>
      apply(game, {
        type: 'proposeTrade',
        player: 0,
        to: 1,
        offer: { cash: 999999, tiles: [], jailCards: 0 },
        request: EMPTY_BUNDLE,
      }),
    ).toThrow(IllegalMoveError)
    expect(() =>
      apply(game, {
        type: 'proposeTrade',
        player: 0,
        to: 1,
        offer: { cash: 0, tiles: [], jailCards: 1 },
        request: EMPTY_BUNDLE,
      }),
    ).toThrow(IllegalMoveError)

    // Unowned tile & duplicate tile index
    expect(() =>
      apply(game, {
        type: 'proposeTrade',
        player: 0,
        to: 1,
        offer: { cash: 0, tiles: [rail], jailCards: 0 },
        request: EMPTY_BUNDLE,
      }),
    ).toThrow(IllegalMoveError)
    expect(() =>
      apply(game, {
        type: 'proposeTrade',
        player: 0,
        to: 1,
        offer: EMPTY_BUNDLE,
        request: { cash: 0, tiles: [rail, rail], jailCards: 0 },
      }),
    ).toThrow(IllegalMoveError)

    // Tile in group with houses (even if THIS tile has 0 houses)
    expect(() =>
      apply(game, {
        type: 'proposeTrade',
        player: 0,
        to: 1,
        offer: { cash: 0, tiles: [a0], jailCards: 0 },
        request: EMPTY_BUNDLE,
      }),
    ).toThrow(IllegalMoveError)

    // Wrong actor / wrong tradeId on pending trade
    const proposed = apply(game, {
      type: 'proposeTrade',
      player: 0,
      to: 1,
      offer: { cash: 50, tiles: [], jailCards: 0 },
      request: { cash: 0, tiles: [rail], jailCards: 0 },
    })
    const pend = proposed.game.state.pending[0]
    if (pend?.kind !== 'trade') throw new Error('expected trade')

    expect(() =>
      apply(proposed.game, { type: 'acceptTrade', player: 0, tradeId: pend.id }),
    ).toThrow(IllegalMoveError)
    expect(() =>
      apply(proposed.game, { type: 'rejectTrade', player: 0, tradeId: pend.id }),
    ).toThrow(IllegalMoveError)
    expect(() =>
      apply(proposed.game, { type: 'cancelTrade', player: 1, tradeId: pend.id }),
    ).toThrow(IllegalMoveError)
    expect(() =>
      apply(proposed.game, { type: 'acceptTrade', player: 1, tradeId: pend.id + 10 }),
    ).toThrow(IllegalMoveError)
  })

  it('supports counterTrade flipping from/to and returns turn owner to manage on resolution', () => {
    const tileA0 = findPropertyIndices(0)[0] as number
    const tileB0 = findPropertyIndices(1)[0] as number
    const base = setupManageGame(3)
    const st = clone(base.state)
    st.tiles[tileA0] = { owner: 0, mortgaged: false, houses: 0 }
    st.tiles[tileB0] = { owner: 1, mortgaged: false, houses: 0 }
    const game: Game = { ...base, state: st }
    const startP0Cash = st.players[0]?.cash ?? 0
    const startP1Cash = st.players[1]?.cash ?? 0

    // P0 proposes tileA0 for tileB0
    const proposed = apply(game, {
      type: 'proposeTrade',
      player: 0,
      to: 1,
      offer: { cash: 0, tiles: [tileA0], jailCards: 0 },
      request: { cash: 0, tiles: [tileB0], jailCards: 0 },
    })
    const trade1 = proposed.game.state.pending[0]
    if (trade1?.kind !== 'trade') throw new Error('expected trade')

    // Non-recipient cannot counter; empty counter fails; wrong tradeId fails
    expect(() =>
      apply(proposed.game, {
        type: 'counterTrade',
        player: 0,
        tradeId: trade1.id,
        offer: { cash: 50, tiles: [], jailCards: 0 },
        request: EMPTY_BUNDLE,
      }),
    ).toThrow(IllegalMoveError)
    expect(() =>
      apply(proposed.game, {
        type: 'counterTrade',
        player: 1,
        tradeId: trade1.id,
        offer: EMPTY_BUNDLE,
        request: EMPTY_BUNDLE,
      }),
    ).toThrow(IllegalMoveError)
    expect(() =>
      apply(proposed.game, {
        type: 'counterTrade',
        player: 1,
        tradeId: trade1.id + 5,
        offer: { cash: 50, tiles: [], jailCards: 0 },
        request: EMPTY_BUNDLE,
      }),
    ).toThrow(IllegalMoveError)

    // P1 counters: offers tileB0, requests tileA0 + $120 cash
    const countered = apply(proposed.game, {
      type: 'counterTrade',
      player: 1,
      tradeId: trade1.id,
      offer: { cash: 0, tiles: [tileB0], jailCards: 0 },
      request: { cash: 120, tiles: [tileA0], jailCards: 0 },
    })
    const trade2 = countered.game.state.pending[0]
    if (trade2?.kind !== 'trade') throw new Error('expected countered trade')
    expect(trade2.id).not.toBe(trade1.id)
    expect(trade2.from).toBe(1)
    expect(trade2.to).toBe(0)
    expect(trade2.player).toBe(0)
    expect(countered.events).toContainEqual({
      type: 'tradeCountered',
      tradeId: trade2.id,
      previousTradeId: trade1.id,
      from: 1,
      to: 0,
      offer: { cash: 0, tiles: [tileB0], jailCards: 0 },
      request: { cash: 120, tiles: [tileA0], jailCards: 0 },
    })

    // P0 accepts the counter -> swaps assets AND returns manage to P0 (state.turn.player = 0)
    const accepted = apply(countered.game, {
      type: 'acceptTrade',
      player: 0,
      tradeId: trade2.id,
    })
    assertConserved(accepted.game)
    expect(accepted.game.state.tiles[tileA0]?.owner).toBe(1)
    expect(accepted.game.state.tiles[tileB0]?.owner).toBe(0)
    expect(accepted.game.state.players[0]?.cash).toBe(startP0Cash - 120)
    expect(accepted.game.state.players[1]?.cash).toBe(startP1Cash + 120)
    expect(accepted.game.state.pending[0]?.kind).toBe('manage')
    if (accepted.game.state.pending[0]?.kind === 'manage') {
      expect(accepted.game.state.pending[0].player).toBe(0)
    }
  })

  it('remembers which tiles were refused, once per turn, without touching the input state', () => {
    const start = setupManageGame()
    const tile = findRailIndex()
    start.state.tiles[tile] = { owner: 1, mortgaged: false, houses: 0 }
    const ask = (game: Game) =>
      apply(game, {
        type: 'proposeTrade',
        player: 0,
        to: 1,
        offer: { ...EMPTY_BUNDLE, cash: 50 },
        request: { ...EMPTY_BUNDLE, tiles: [tile] },
      }).game
    const reject = (game: Game) => {
      const tradeId = game.state.pending[0]?.id ?? -1
      return apply(game, { type: 'rejectTrade', player: 1, tradeId }).game
    }

    const once = reject(ask(start))
    const twice = reject(ask(once))
    expect(start.state.refusedTrades).toBeUndefined()
    expect(once.state.refusedTrades).toEqual([{ from: 0, to: 1, tile, turn: 1, times: 1 }])
    expect(twice.state.refusedTrades).toEqual(once.state.refusedTrades)

    const nextTurn = clone(twice)
    nextTurn.state.turn.index = 4
    expect(reject(ask(nextTurn)).state.refusedTrades).toEqual([
      { from: 0, to: 1, tile, turn: 4, times: 2 },
    ])
  })
})
