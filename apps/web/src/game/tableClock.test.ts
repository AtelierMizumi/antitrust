import { classicBoard, classicDecks, classicMode } from '@antitrust/content'
import type { Game, Pending } from '@antitrust/engine'
import { createGame } from '@antitrust/engine'
import { describe, expect, it } from 'vitest'
import {
  AFK_LIMIT_MS,
  canExtend,
  EXTENSION_MS,
  EXTENSIONS_PER_MATCH,
  extendClock,
  GIFTS_PER_TURN,
  isExpired,
  noteTimeout,
  OVERDUE_GRACE_MS,
  REPLY_LIMIT_MS,
  RETURN_MIN_MS,
  syncClock,
  type TableClock,
  tickClock,
  topUpReturned,
} from './tableClock'

const LIMIT = 60_000

function table(pending: Pending[], patch: Partial<Game['state']> = {}, bots: number[] = []): Game {
  const { game } = createGame({
    modeId: 'classic',
    board: classicBoard,
    decks: classicDecks,
    settings: { ...classicMode.settings, turnTimerSeconds: LIMIT / 1000 },
    players: [0, 1, 2].map((id) => ({ id, name: `P${id}`, isBot: bots.includes(id) })),
    seed: 1,
  })
  return { ...game, state: { ...game.state, pending, ...patch } }
}
const roll = (id: number, player = 0): Pending => ({ id, kind: 'roll', player })
const manage = (id: number, player = 0): Pending => ({ id, kind: 'manage', player })
const none = { cash: 0, tiles: [], jailCards: 0 }
const trade = (id: number): Pending => ({
  id,
  kind: 'trade',
  player: 1,
  from: 0,
  to: 1,
  offer: none,
  request: none,
})
const live: Pending = {
  id: 9,
  kind: 'liveAuction',
  tile: 1,
  eligible: [0, 1],
  highBid: 0,
  leader: null,
  out: [],
}
const armed = (clock: TableClock | null, game: Game): TableClock => {
  const next = syncClock(clock, game)
  if (!next) throw new Error('no clock')
  return next
}

describe('table clock', () => {
  it('is off when the rules set no limit', () => {
    const g = table([roll(1)])
    g.state.settings = { ...g.state.settings, turnTimerSeconds: 0 }
    expect(syncClock(null, g)).toBeNull()
  })

  it('gives one budget for the whole turn: building, mortgaging and deciding do not refill it', () => {
    let c = armed(null, table([roll(1)]))
    c = tickClock(c, 20_000, false)
    c = armed(c, table([manage(2)], { seq: 5 }))
    c = tickClock(c, 10_000, false)
    c = armed(c, table([manage(3)], { seq: 9 }))
    expect(c).toMatchObject({ player: 0, left: 30_000 })
  })

  it('refills for the next turn and for the extra roll after doubles', () => {
    const c = tickClock(armed(null, table([roll(1)])), 20_000, false)
    expect(armed(c, table([roll(4)], { seq: 3 })).left).toBe(LIMIT)
    const next = table([roll(4, 1)], { turn: { player: 1, index: 1 } })
    expect(armed(c, next)).toMatchObject({ player: 1, left: LIMIT })
  })

  it('holds the turn budget while someone else answers a trade', () => {
    let c = tickClock(armed(null, table([roll(1)])), 20_000, false)
    c = armed(c, table([trade(5), manage(2)], { seq: 2 }))
    expect(c).toMatchObject({ kind: 'reply', player: 1, left: REPLY_LIMIT_MS })
    c = tickClock(c, 50_000, false)
    c = armed(c, table([manage(2)], { seq: 3 }))
    expect(c).toMatchObject({ kind: 'turn', player: 0, left: 40_000 })
  })

  it('holds the turn budget during a live auction and while a bot decides', () => {
    let c = tickClock(armed(null, table([roll(1)])), 20_000, false)
    c = tickClock(armed(c, table([live], { seq: 2 })), 30_000, false)
    expect(c.kind).toBe('hold')
    expect(isExpired(c)).toBe(false)
    c = armed(c, table([manage(3)], { seq: 3 }))
    expect(c.left).toBe(40_000)
    expect(armed(null, table([roll(1)], {}, [0])).kind).toBe('hold')
  })

  it('times a sealed auction for everybody at once', () => {
    const sealed = (responses: Record<number, 'pass'>): Pending => ({
      id: 7,
      kind: 'auction',
      tile: 1,
      minBid: 1,
      eligible: [0, 1, 2],
      responses,
    })
    let c = tickClock(armed(null, table([sealed({})])), 20_000, false)
    c = armed(c, table([sealed({ 0: 'pass' })], { seq: 2 }))
    expect(c).toMatchObject({ kind: 'auction', player: null, left: REPLY_LIMIT_MS - 20_000 })
  })

  it('stands still while paused', () => {
    const c = armed(null, table([roll(1)]))
    expect(tickClock(c, 5_000, true).left).toBe(LIMIT)
  })

  it('leaves a moment for a late move, then expires again after every automatic step', () => {
    let c = tickClock(armed(null, table([roll(1)])), LIMIT + 5_000, false)
    expect(c.left).toBe(0)
    expect(isExpired(c)).toBe(false)
    c = tickClock(c, OVERDUE_GRACE_MS, false)
    expect(isExpired(c)).toBe(true)
    c = armed(c, table([manage(2)], { seq: 2 }))
    expect(isExpired(c)).toBe(false)
    c = tickClock(c, OVERDUE_GRACE_MS, false)
    expect(isExpired(c)).toBe(true)
  })

  it('lets a player add time to their own turn a few times per match', () => {
    let c = armed(null, table([roll(1)]))
    for (let i = 0; i < EXTENSIONS_PER_MATCH; i += 1) c = extendClock(c, 0)
    expect(c.left).toBe(LIMIT + EXTENSIONS_PER_MATCH * EXTENSION_MS)
    expect(canExtend(c, 0)).toBe(false)
    expect(extendClock(c, 0)).toBe(c)
    const later = armed(c, table([roll(8)], { turn: { player: 0, index: 3 } }))
    expect(canExtend(later, 0)).toBe(false)
  })

  it('lets others give time to the player on the clock, a limited number per turn', () => {
    let c = armed(null, table([roll(1)]))
    for (let i = 0; i < GIFTS_PER_TURN; i += 1) c = extendClock(c, 1)
    expect(c.left).toBe(LIMIT + GIFTS_PER_TURN * EXTENSION_MS)
    expect(canExtend(c, 2)).toBe(false)
    expect(canExtend(c, 0)).toBe(true)
    const later = armed(c, table([roll(8, 1)], { turn: { player: 1, index: 1 } }))
    expect(canExtend(later, 2)).toBe(true)
  })

  it('has nobody to give time to during an auction or a bot move', () => {
    expect(canExtend(armed(null, table([live])), 1)).toBe(false)
  })

  it('shortens the turns of someone who let two in a row run out, until they move again', () => {
    const turn = (index: number, id: number) => table([roll(id)], { turn: { player: 0, index } })
    let c = noteTimeout(noteTimeout(armed(null, turn(0, 1))))
    c = armed(c, turn(3, 10))
    expect(c.left).toBe(LIMIT)
    c = armed(noteTimeout(c), turn(6, 20))
    expect(c.left).toBe(AFK_LIMIT_MS)
    c = armed(c, table([manage(21)], { turn: { player: 0, index: 6 }, seq: 50 }))
    expect(armed(c, turn(9, 30)).left).toBe(LIMIT)
  })

  it('tops up a returning player once per turn, so dropping out gains nothing', () => {
    let c = tickClock(armed(null, table([roll(1)])), 58_000, false)
    expect(topUpReturned(c, 1)).toBe(c)
    c = topUpReturned(c, 0)
    expect(c.left).toBe(RETURN_MIN_MS)
    c = tickClock(c, 10_000, false)
    expect(topUpReturned(c, 0).left).toBe(5_000)
  })

  it('carries on from a copy sent over the network, as a new host does', () => {
    let c = extendClock(tickClock(armed(null, table([roll(1)])), 20_000, false), 0)
    c = JSON.parse(JSON.stringify(c))
    const moved = table([roll(1)], { epoch: 1 })
    const next = armed(c, moved)
    expect(next.left).toBe(70_000)
    expect(next.used[0]).toBe(1)
  })
})
