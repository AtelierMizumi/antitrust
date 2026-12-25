import { classicBoard, classicDecks, classicMode } from '@antitrust/content'
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { apply, type Command, createGame, hashState, legalMoves } from '../src'

function activeActor(game: ReturnType<typeof createGame>['game']): number | null {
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

describe('engine invariants (property-based)', () => {
  it('preserves cash conservation, immutability, legalMoves validity, and replay determinism', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 8 }),
        fc.integer({ min: 1, max: 1_000_000 }),
        fc.boolean(),
        fc.array(fc.integer({ min: 0, max: 999 }), { minLength: 40, maxLength: 120 }),
        (playerCount, seed, auction, choices) => {
          const players = Array.from({ length: playerCount }, (_, id) => ({
            id,
            name: `P${id}`,
          }))
          const settings = { ...classicMode.settings, maxPlayers: 30, auction }
          const init = createGame({
            modeId: 'classic',
            board: classicBoard,
            decks: classicDecks,
            settings,
            players,
            seed,
          })

          let game = init.game
          const history: Array<{ cmd: Command; hash: string }> = []

          for (const choice of choices) {
            if (game.state.winner !== null) break
            const actor = activeActor(game)
            if (actor === null) break
            const moves = legalMoves(game, actor)
            expect(moves.length).toBeGreaterThan(0)

            const cmd = moves[choice % moves.length]
            if (!cmd) throw new Error('expected legal move')
            const beforeHash = hashState(game.state)
            const step = apply(game, cmd)
            // Immutability
            expect(hashState(game.state)).toBe(beforeHash)
            // Cash conservation invariant
            const sumCash = step.game.state.players.reduce((a, p) => a + p.cash, 0)
            expect(sumCash + step.game.state.pot + step.game.state.bank).toBe(0)
            // Monotonic seq
            expect(step.game.state.seq).toBe(game.state.seq + 1)

            game = step.game
            history.push({ cmd, hash: hashState(game.state) })
          }

          // Replay produces identical hashes step by step
          let replay = init.game
          for (const entry of history) {
            replay = apply(replay, entry.cmd).game
            expect(hashState(replay.state)).toBe(entry.hash)
          }
        },
      ),
      { numRuns: 30 },
    )
  })
})
