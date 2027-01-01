import { classicBoard, classicDecks, classicMode } from '@antitrust/content'
import { apply, createGame, type Game, hashState } from '@antitrust/engine'
import { describe, expect, it } from 'vitest'
import { type BotDifficulty, botCommand } from '../src'

const MAX_STEPS = 1500
const MAX_TURN_NON_ENDING_ACTIONS = 40

function nextPendingActor(game: Game): number | null {
  for (const p of game.state.pending) {
    if ('player' in p) return p.player
  }
  for (const p of game.state.pending) {
    if (p.kind === 'auction') {
      return p.eligible.find((id) => p.responses[id] === undefined) ?? null
    }
  }
  return null
}

function netWorth(game: Game, playerId: number): number {
  const player = game.state.players[playerId]
  if (!player || player.status === 'bankrupt') return 0
  let total = player.cash
  for (const [idx, tile] of game.board.tiles.entries()) {
    const st = game.state.tiles[idx]
    if (!st || st.owner !== playerId) continue
    if (tile.kind === 'property' || tile.kind === 'rail' || tile.kind === 'utility') {
      total += st.mortgaged ? Math.floor(tile.price / 2) : tile.price
      if (tile.kind === 'property') {
        total += st.houses * Math.floor(tile.houseCost / 2)
      }
    }
  }
  return total
}

function runSimulation(
  seed: number,
  difficulties: BotDifficulty[],
  auction: boolean,
  maxSteps = MAX_STEPS,
): Game {
  const players = difficulties.map((diff, id) => ({
    id,
    name: `${diff}-${id}`,
    isBot: true,
  }))
  let game = createGame({
    modeId: 'classic',
    board: classicBoard,
    decks: classicDecks,
    settings: { ...classicMode.settings, maxPlayers: Math.max(4, difficulties.length), auction },
    players,
    seed,
  }).game

  let lastTurnIndex = game.state.turn.index
  let actionsInTurn = 0

  for (let step = 0; step < maxSteps; step++) {
    if (game.state.winner !== null) break
    const actor = nextPendingActor(game)
    expect(actor).not.toBeNull()
    if (actor === null) break

    const difficulty = difficulties[actor] ?? 'normal'
    const cmd = botCommand(game, actor, difficulty)
    expect(cmd).not.toBeNull()
    if (!cmd) break

    const result = apply(game, cmd)
    game = result.game

    const cashSum = game.state.players.reduce((sum, p) => sum + p.cash, 0)
    expect(cashSum + game.state.pot + game.state.bank).toBe(0)

    if (game.state.turn.index !== lastTurnIndex) {
      lastTurnIndex = game.state.turn.index
      actionsInTurn = 0
    } else if (
      cmd.type === 'build' ||
      cmd.type === 'unmortgage' ||
      cmd.type === 'mortgage' ||
      cmd.type === 'sellHouses'
    ) {
      actionsInTurn += 1
      expect(actionsInTurn).toBeLessThanOrEqual(MAX_TURN_NON_ENDING_ACTIONS)
    }
  }

  return game
}

describe('bot full-game simulations', () => {
  const configs: Array<{ diffs: BotDifficulty[]; auction: boolean }> = [
    { diffs: ['easy', 'easy'], auction: true },
    { diffs: ['normal', 'normal'], auction: true },
    { diffs: ['hard', 'hard'], auction: true },
    { diffs: ['easy', 'normal', 'hard'], auction: true },
    { diffs: ['easy', 'normal', 'hard', 'hard'], auction: false },
  ]

  // One test per game, so the default timeout guards each game and not the sum of all 20.
  it.each(Array.from({ length: 20 }, (_, i) => i + 1))(
    'completes the deterministic game with seed %i with zero hangs, illegal moves, or cash drift',
    (seed) => {
      const cfg = configs[(seed - 1) % configs.length]
      if (!cfg) throw new Error('missing sim config')
      const finalGame = runSimulation(seed, cfg.diffs, cfg.auction)
      expect(finalGame.state.seq).toBeGreaterThan(20)
      const cashSum = finalGame.state.players.reduce((sum, p) => sum + p.cash, 0)
      expect(cashSum + finalGame.state.pot + finalGame.state.bank).toBe(0)
    },
  )

  it('produces identical final state hashes when replaying the same seed', () => {
    const g1 = runSimulation(777, ['easy', 'normal', 'hard'], true, 300)
    const g2 = runSimulation(777, ['easy', 'normal', 'hard'], true, 300)
    expect(hashState(g1.state)).toBe(hashState(g2.state))
  })

  it('hard outperforms easy in balanced head-to-head games (alternating seats)', () => {
    let hardWins = 0
    let easyWins = 0
    let hardTotalWorth = 0
    let easyTotalWorth = 0

    for (let i = 0; i < 16; i++) {
      const hardSeat = i % 2
      const diffs: BotDifficulty[] = hardSeat === 0 ? ['hard', 'easy'] : ['easy', 'hard']
      const easySeat = 1 - hardSeat
      const finalGame = runSimulation(1000 + i, diffs, true, 1200)

      if (finalGame.state.winner === hardSeat) hardWins += 1
      else if (finalGame.state.winner === easySeat) easyWins += 1

      hardTotalWorth += netWorth(finalGame, hardSeat)
      easyTotalWorth += netWorth(finalGame, easySeat)
    }

    expect(hardWins).toBeGreaterThanOrEqual(easyWins)
    expect(hardTotalWorth).toBeGreaterThan(easyTotalWorth)
  })
})
