import { classicBoard, classicDecks, classicMode, type Settings } from '@antitrust/content'
import { describe, expect, it } from 'vitest'
import {
  apply,
  type Command,
  createGame,
  type Game,
  IllegalMoveError,
  legalMoves,
  type Pending,
} from '../src'

const TILE = 3

/** Player 0 is about to decline `TILE`, which opens the floor to everyone. */
function opened(cash: number[], settings: Partial<Settings> = {}): Game {
  const { game } = createGame({
    board: classicBoard,
    decks: classicDecks,
    settings: { ...classicMode.settings, auction: true, auctionStyle: 'live', ...settings },
    players: cash.map((_, id) => ({ id, name: `P${id}` })),
    seed: 5,
  })
  const before = game.state.players.reduce((sum, p) => sum + p.cash, 0)
  const state = {
    ...game.state,
    players: game.state.players.map((p, i) => ({ ...p, cash: cash[i] ?? 0, pos: TILE })),
    bank: game.state.bank + before - cash.reduce((a, b) => a + b, 0),
    pending: [{ id: 90, kind: 'buy', player: 0, tile: TILE, price: 60 }] as Pending[],
  }
  return apply({ ...game, state }, { type: 'decline', player: 0 }).game
}

const floor = (game: Game) => {
  const p = game.state.pending.find((x) => x.kind === 'liveAuction')
  if (p?.kind !== 'liveAuction') throw new Error('no live auction')
  return p
}
const run = (game: Game, ...cmds: Command[]) => cmds.reduce((g, c) => apply(g, c).game, game)
const refused = (game: Game, cmd: Command) =>
  expect(() => apply(game, cmd)).toThrow(IllegalMoveError)

describe('live auctions', () => {
  it('opens at zero with everyone who can afford the smallest step', () => {
    expect(floor(opened([500, 1, 2, 300]))).toMatchObject({
      tile: TILE,
      eligible: [0, 2, 3],
      highBid: 0,
      leader: null,
      out: [],
    })
  })

  it('lets anyone outbid in any order, by steps of 2, 10 or 100', () => {
    const g = run(
      opened([500, 500, 500]),
      { type: 'bid', player: 2, amount: 2 },
      { type: 'bid', player: 0, amount: 12 },
      { type: 'bid', player: 2, amount: 112 },
    )
    expect(floor(g)).toMatchObject({ highBid: 112, leader: 2 })
    expect(legalMoves(g, 0)).toEqual([
      { type: 'bid', player: 0, amount: 114 },
      { type: 'bid', player: 0, amount: 122 },
      { type: 'bid', player: 0, amount: 212 },
      { type: 'pass', player: 0 },
    ])
  })

  it('honours the price a bidder saw: still valid if it beats the new high bid, else refused', () => {
    const g = run(opened([500, 500, 500]), { type: 'bid', player: 0, amount: 10 })
    const raced = run(g, { type: 'bid', player: 1, amount: 12 })
    expect(floor(run(raced, { type: 'bid', player: 2, amount: 20 }))).toMatchObject({ highBid: 20 })
    refused(raced, { type: 'bid', player: 2, amount: 12 })
    refused(raced, { type: 'bid', player: 2, amount: 13 })
  })

  it('refuses bids above cash, from the leader, from outsiders and from those who left', () => {
    const g = run(opened([50, 500, 500, 1]), { type: 'bid', player: 1, amount: 10 })
    refused(g, { type: 'bid', player: 0, amount: 52 })
    refused(g, { type: 'bid', player: 1, amount: 20 })
    refused(g, { type: 'bid', player: 3, amount: 12 })
    refused(g, { type: 'pass', player: 1 })
    refused(run(g, { type: 'pass', player: 0 }), { type: 'bid', player: 0, amount: 12 })
    expect(legalMoves(g, 1)).toEqual([])
  })

  it('sells to the leader when the hammer falls, and money is conserved', () => {
    const g = run(opened([500, 500, 500]), { type: 'bid', player: 2, amount: 100 })
    const { game, events } = apply(g, { type: 'hammer', player: 0, amount: 100 })
    expect(game.state.tiles[TILE]?.owner).toBe(2)
    expect(game.state.players[2]?.cash).toBe(400)
    expect(events).toContainEqual({ type: 'auctionWon', player: 2, tile: TILE, amount: 100 })
    expect(events.at(-1)?.type).not.toBe('auctionStarted')
    const total = game.state.players.reduce((sum, p) => sum + p.cash, 0)
    expect(total + game.state.pot + game.state.bank).toBe(0)
  })

  it('ignores a hammer aimed at an older price, so a last-second bid always counts', () => {
    const g = run(
      opened([500, 500, 500]),
      { type: 'bid', player: 2, amount: 100 },
      { type: 'bid', player: 1, amount: 102 },
    )
    refused(g, { type: 'hammer', player: 0, amount: 100 })
  })

  it('leaves the tile unowned when the hammer falls without a bid', () => {
    const { game, events } = apply(opened([500, 500]), { type: 'hammer', player: 0, amount: 0 })
    expect(game.state.tiles[TILE]?.owner).toBeNull()
    expect(events).toContainEqual({ type: 'auctionEnded', tile: TILE, winner: null })
  })

  it('closes early once nobody is left who could outbid the leader', () => {
    const passed = run(
      opened([500, 500, 500]),
      { type: 'bid', player: 1, amount: 10 },
      { type: 'pass', player: 0 },
      { type: 'pass', player: 2 },
    )
    expect(passed.state.tiles[TILE]?.owner).toBe(1)

    const priced = run(opened([500, 60, 60]), { type: 'bid', player: 0, amount: 100 })
    expect(priced.state.tiles[TILE]?.owner).toBe(0)
  })

  it('keeps sealed auctions as the default style', () => {
    const g = opened([500, 500], { auctionStyle: undefined as never })
    expect(g.state.pending[0]?.kind).toBe('auction')
  })
})
