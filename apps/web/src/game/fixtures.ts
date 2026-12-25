import type { Settings } from '@antitrust/content'
import { classicBoard, classicDecks } from '@antitrust/content'
import type { Game, GameState, PlayerState, TileState } from '@antitrust/engine'
import { tokenColor } from './board'
import type { Seat } from './types'

/**
 * A mid-game fixture built from the REAL content and state types, used while
 * @antitrust/engine ships ('not implemented'). Once the engine lands this file
 * only serves as storybook-style demo data and for pure-helper unit tests.
 *
 * Scenario (default 4 seats):
 *  - p0 (human): full Đống Đà set (1 house on #26), a mortgaged street (#36),
 *    just rolled 3+4 and is deciding whether to buy Bà Triệu (#21).
 *  - p1: two Old Quarter streets with 2/1 houses.
 *  - p2: three metro lines + both utilities, one jail card, in jail.
 *  - p3: full Hoàn Kiếm set with a hotel on #6.
 */

const LUCK_DRAW_ORDER = [2, 7, 0, 4, 9, 1, 5, 3, 6, 8]
const MARKET_DRAW_ORDER = [12, 16, 10, 14, 18, 11, 15, 13, 17, 19]

const CASH_DELTA = [-300, -560, 60, 250]
const POSITIONS = [21, 5, 10, 34]
const LAPS = [3, 5, 2, 4]

export function emptyTileStates(count: number): TileState[] {
  return Array.from({ length: count }, () => ({ owner: null, mortgaged: false, houses: 0 }))
}

export function buildFixtureGame(seats: readonly Seat[], settings: Settings): Game {
  const board = classicBoard
  const players: PlayerState[] = seats.map((seat, id) => {
    const slot = id % 4
    const inJail = slot === 2 && id < 4
    return {
      id,
      name: seat.name,
      color: tokenColor(id),
      token: '',
      isBot: seat.kind === 'bot',
      cash: settings.startingCash + (CASH_DELTA[slot] ?? 0),
      pos: POSITIONS[slot] ?? 0,
      inJail,
      jailAttempts: inJail ? 2 : 0,
      jailCards: slot === 2 ? 1 : 0,
      doubles: 0,
      laps: LAPS[slot] ?? 0,
      status: 'active',
    }
  })

  const tiles = emptyTileStates(board.tiles.length)
  // Ownership decorations only for the first four seats.
  const assign = (tile: number, owner: number, houses = 0, mortgaged = false) => {
    const state = tiles[tile]
    if (state && players[owner]) {
      state.owner = owner
      state.houses = houses
      state.mortgaged = mortgaged
    }
  }
  if (players[0]) {
    assign(26, 0, 1)
    assign(27, 0)
    assign(29, 0)
    assign(37, 0, 0, true)
  }
  if (players[1]) {
    assign(1, 1, 2)
    assign(3, 1, 1)
  }
  if (players[2]) {
    assign(5, 2)
    assign(15, 2)
    assign(25, 2)
    assign(12, 2)
    assign(28, 2)
  }
  if (players[3]) {
    assign(6, 3, 5)
    assign(8, 3)
    assign(9, 3)
    assign(31, 3)
  }

  const cash = players.reduce((sum, p) => sum + p.cash, 0)
  const state: GameState = {
    v: 1,
    modeId: 'classic',
    boardId: board.id,
    settings,
    rng: [0x9e37_79b9, 0x243f_6a88, 0xb7e1_5162, 0x38b2_db4d],
    epoch: 0,
    players,
    tiles,
    turn: { player: 0, index: 12 },
    pending: [{ id: 101, kind: 'buy', player: 0, tile: 21, price: 220 }],
    resume: null,
    // Indexes into the full Decks list: luck cards are 0-9, market cards 10-19.
    decks: { luck: [...LUCK_DRAW_ORDER], market: [...MARKET_DRAW_ORDER] },
    pot: settings.freeParkingJackpot ? 320 : 0,
    bank: -cash,
    seq: 42,
    nextId: 102,
    winner: null,
    lastRoll: { player: 0, dice: [3, 4] },
  }

  return { board, decks: classicDecks, state }
}
