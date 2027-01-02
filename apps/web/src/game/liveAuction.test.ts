import { classicMode } from '@antitrust/content'
import { apply, type Command, type Game, type Pending } from '@antitrust/engine'
import { describe, expect, it } from 'vitest'
import { renderEvent } from './eventText'
import { buildFixtureGame } from './fixtures'
import { auctionClockKey, hammerFor, openLiveAuction, planBotBid } from './liveAuction'
import { soundForEvents } from './sound'

const seats = [
  { kind: 'human', name: 'An', difficulty: 'normal' },
  { kind: 'bot', name: 'Bình', difficulty: 'normal' },
  { kind: 'bot', name: 'Chi', difficulty: 'normal' },
] as const

function floor(over: Partial<Extract<Pending, { kind: 'liveAuction' }>> = {}): Game {
  const game = buildFixtureGame(seats, { ...classicMode.settings, auctionStyle: 'live' })
  game.state.pending = [
    {
      id: 7,
      kind: 'liveAuction',
      tile: 39,
      eligible: [0, 1, 2],
      highBid: 0,
      leader: null,
      out: [],
      ...over,
    },
  ]
  return game
}
const run = (game: Game, cmd: Command) => apply(game, cmd).game

describe('live auction clock', () => {
  it('restarts on every bid, but not when someone gives up', () => {
    const open = floor()
    const bid = run(open, { type: 'bid', player: 0, amount: 10 })
    const passed = run(bid, { type: 'pass', player: 1 })
    expect(auctionClockKey(bid)).not.toBe(auctionClockKey(open))
    expect(auctionClockKey(passed)).toBe(auctionClockKey(bid))
  })

  it('restarts when a new host takes over, and is off outside an auction', () => {
    const open = floor()
    const migrated = { ...open, state: { ...open.state, epoch: open.state.epoch + 1 } }
    expect(auctionClockKey(migrated)).not.toBe(auctionClockKey(open))
    expect(auctionClockKey(buildFixtureGame(seats, classicMode.settings))).toBeNull()
  })

  it('drops the hammer on the price that was counted down', () => {
    const bid = run(floor(), { type: 'bid', player: 1, amount: 12 })
    const hammer = hammerFor(bid)
    expect(hammer).toMatchObject({ type: 'hammer', amount: 12 })
    if (hammer) expect(openLiveAuction(run(bid, hammer))).toBeNull()
  })
})

describe('bots on the floor', () => {
  const plan = (game: Game, random: () => number, seconds = 8) =>
    planBotBid(game, () => 'normal', seconds, random)

  it('act well before the countdown ends, at varying moments, even on the fastest clock', () => {
    const fast = plan(floor(), () => 0.99, 3)
    const slow = plan(floor(), () => 0)
    expect(fast?.delayMs).toBeLessThan(2200)
    expect(slow?.delayMs).toBeGreaterThanOrEqual(400)
    expect(plan(floor(), () => 0.9)?.delayMs).not.toBe(slow?.delayMs)
  })

  it('let any bot jump in, never the leader and never a human', () => {
    const who = (r: number) => plan(floor({ leader: 2, highBid: 10 }), () => r)?.command.player
    expect([who(0), who(0.5), who(0.99)]).toEqual([1, 1, 1])
    expect(plan(floor(), () => 0.99)?.command.player).toBe(2)
  })

  it('stay quiet when no bot has a move left', () => {
    expect(plan(floor({ leader: 1, highBid: 10, out: [2] }), () => 0)).toBeNull()
  })
})

describe('live auction feedback', () => {
  it('shows open prices and who gave up in the log', () => {
    for (const lang of ['vi', 'en'] as const) {
      const text = (amount: number | 'pass') =>
        renderEvent(floor(), { type: 'bid', player: 0, amount }, lang).text
      expect(text(137)).toMatch(/An.*137/)
      expect(text('pass')).toContain('An')
      expect(text('pass')).not.toBe(text(137))
    }
  })

  it('does not play the bid sound for someone leaving the floor', () => {
    const out = [{ type: 'bid', player: 1, amount: 'pass' }] as const
    expect(soundForEvents(out, 'live')).not.toBe('bid')
    expect(soundForEvents(out)).toBe('bid')
  })
})
