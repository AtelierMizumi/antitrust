import { classicBoard, classicDecks, classicMode } from '@antitrust/content'
import { apply, createGame, type Game, hashState, type Pending } from '@antitrust/engine'
import { describe, expect, it } from 'vitest'
import { type BotDifficulty, botCommand } from '../src'

const LEVELS: BotDifficulty[] = ['easy', 'normal', 'hard']

function table(seed: number): Game {
  return createGame({
    board: classicBoard,
    decks: classicDecks,
    settings: { ...classicMode.settings, auction: true, auctionStyle: 'live' },
    players: LEVELS.map((name, id) => ({ id, name, isBot: true })),
    seed,
  }).game
}

const onFloor = (game: Game, over: Partial<Extract<Pending, { kind: 'liveAuction' }>>): Game => ({
  ...game,
  state: {
    ...game.state,
    pending: [
      {
        id: 50,
        kind: 'liveAuction',
        tile: 39,
        eligible: [0, 1, 2],
        highBid: 0,
        leader: null,
        out: [],
        ...over,
      },
    ],
  },
})

describe('bots on the live auction floor', () => {
  it('raise by a button step while the tile is cheap, and walk away when it is dear', () => {
    for (const [id, level] of LEVELS.entries()) {
      const open = botCommand(onFloor(table(3), {}), id, level)
      expect(open?.type === 'bid' && [2, 10, 100].includes(open.amount)).toBe(true)
      expect(botCommand(onFloor(table(3), { highBid: 1400, leader: null }), id, level)).toEqual({
        type: 'pass',
        player: id,
      })
    }
  })

  it('settle a price in a handful of raises instead of creeping up by 2', () => {
    for (const tile of [1, 9, 39]) {
      let game = onFloor(table(3), { tile })
      let raises = 0
      for (let i = 0; i < 300; i += 1) {
        const floor = game.state.pending.find((p) => p.kind === 'liveAuction')
        const cmd = [i % 3, (i + 1) % 3, (i + 2) % 3]
          .map((id) => botCommand(game, id, 'normal'))
          .find((c) => c !== null)
        if (!floor || !cmd) break
        if (cmd.type === 'bid') raises += 1
        game = apply(game, cmd).game
      }
      expect(raises).toBeGreaterThan(1)
      expect(raises).toBeLessThanOrEqual(14)
    }
  })

  it('never bid against themselves', () => {
    expect(botCommand(onFloor(table(3), { highBid: 10, leader: 1 }), 1, 'normal')).toBeNull()
  })

  it.each([1, 2, 3, 4, 5, 6])('play full matches without getting stuck (seed %i)', (seed) => {
    let game = table(seed)
    let liveBids = 0
    for (let step = 0; step < 1500 && game.state.winner === null; step += 1) {
      const floor = game.state.pending.find((p) => p.kind === 'liveAuction')
      const blocking = game.state.pending.find((p) => 'player' in p)
      const order = floor ? [step % 3, (step + 1) % 3, (step + 2) % 3] : []
      const actors = blocking && 'player' in blocking ? [blocking.player] : order
      const cmd =
        actors.map((id) => botCommand(game, id, LEVELS[id])).find((c) => c !== null) ??
        (floor ? { type: 'hammer' as const, player: 0, amount: floor.highBid } : null)
      expect(cmd).not.toBeNull()
      if (!cmd) return
      if (floor && cmd.type === 'bid') liveBids += 1
      game = apply(game, cmd).game
      const cash = game.state.players.reduce((sum, p) => sum + p.cash, 0)
      expect(cash + game.state.pot + game.state.bank).toBe(0)
      expect(game.state.players.every((p) => p.cash >= 0)).toBe(true)
    }
    expect(liveBids).toBeGreaterThan(0)
    expect(hashState(game.state)).toBeTypeOf('string')
  })
})
