import { classicBoard, classicDecks, classicMode, quickMode } from '@antitrust/content'
import { describe, expect, it } from 'vitest'
import {
  apply,
  createGame,
  type Game,
  hashState,
  playerNetWorth,
  reseedAfterMigration,
} from '../src'

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function makeGame(
  playerCount: number,
  settingsOverride: Partial<typeof classicMode.settings> = {},
): Game {
  const players = Array.from({ length: playerCount }, (_, id) => ({
    id,
    name: `P${id}`,
  }))
  return createGame({
    modeId: 'quick',
    board: classicBoard,
    decks: classicDecks,
    settings: { ...classicMode.settings, maxPlayers: 30, ...settingsOverride },
    players,
    seed: 55,
  }).game
}

describe('quick match endings, net worth, and migration reseed', () => {
  it('computes exact integer playerNetWorth including unmortgaged tiles, mortgaged tiles, and houses', () => {
    const base = makeGame(2)
    const propIndices = classicBoard.tiles
      .map((t, i) => (t.kind === 'property' ? i : -1))
      .filter((i) => i >= 0)
    const pIdx0 = propIndices[0] as number
    const pIdx1 = propIndices[1] as number
    const tile0 = classicBoard.tiles[pIdx0]
    const tile1 = classicBoard.tiles[pIdx1]
    if (tile0?.kind !== 'property' || tile1?.kind !== 'property') {
      throw new Error('expected property tiles')
    }

    const st = clone(base.state)
    const p0 = st.players[0]
    if (!p0) throw new Error('missing p0')
    p0.cash = 700
    st.tiles[pIdx0] = { owner: 0, mortgaged: false, houses: 2 }
    st.tiles[pIdx1] = { owner: 0, mortgaged: true, houses: 0 }
    const game = { ...base, state: st }

    const expected = 700 + tile0.price + 2 * tile0.houseCost + Math.floor(tile1.price / 2)
    expect(playerNetWorth(game, 0)).toBe(expected)
    expect(playerNetWorth(game, 1)).toBe(st.players[1]?.cash ?? 0)
  })

  it('ends the match with reason turnLimit when turn.index reaches settings.turnLimit', () => {
    const base = makeGame(3, { ...quickMode.settings, turnLimit: 2, bankruptciesToEnd: 0 })
    const st = clone(base.state)
    st.turn = { player: 0, index: 1 }
    st.pending = [{ id: 10, kind: 'manage', player: 0 }]
    const p0 = st.players[0]
    const p1 = st.players[1]
    const p2 = st.players[2]
    if (!p0 || !p1 || !p2) throw new Error('missing players')
    // Make P1 richest by cash while keeping total cash sum conserved
    p0.cash = 1000
    p1.cash = 3200
    p2.cash = 1800
    const game = { ...base, state: st }

    const step = apply(game, { type: 'endTurn', player: 0 })
    expect(step.game.state.winner).toBe(1)
    expect(step.game.state.pending).toEqual([])
    expect(step.events).toContainEqual({
      type: 'gameEnded',
      winner: 1,
      reason: 'turnLimit',
    })
  })

  it('ends a 3-player match on the first bankruptcy when bankruptciesToEnd is 1', () => {
    const base = makeGame(3, { bankruptciesToEnd: 1, turnLimit: 0 })
    const st = clone(base.state)
    st.pending = [{ id: 20, kind: 'debt', player: 0, creditor: 2, amount: 500 }]
    const p0 = st.players[0]
    const p1 = st.players[1]
    const p2 = st.players[2]
    if (!p0 || !p1 || !p2) throw new Error('missing players')
    p0.cash = 100
    p1.cash = 1400
    p2.cash = 3000
    const game = { ...base, state: st }

    const step = apply(game, { type: 'bankrupt', player: 0 })
    expect(step.game.state.winner).toBe(2)
    expect(step.game.state.pending).toEqual([])
    expect(step.events).toContainEqual({
      type: 'gameEnded',
      winner: 2,
      reason: 'bankruptcyLimit',
    })
  })

  it('reseedAfterMigration bumps epoch and changes rng immutably without altering cash/tiles/seq', () => {
    const game = makeGame(2)
    const beforeHash = hashState(game.state)
    const beforeRng = [...game.state.rng]

    const migrated = reseedAfterMigration(game, 999_999)
    expect(hashState(game.state)).toBe(beforeHash)
    expect(migrated.state.epoch).toBe(game.state.epoch + 1)
    expect(migrated.state.rng).not.toEqual(beforeRng)
    expect(migrated.state.seq).toBe(game.state.seq)
    expect(migrated.state.players).toEqual(game.state.players)
    expect(migrated.state.tiles).toEqual(game.state.tiles)
    expect(migrated.state.pending).toEqual(game.state.pending)
  })
})
