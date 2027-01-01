import { classicBoard, classicDecks, classicMode } from '@antitrust/content'
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { apply, type Command, createGame, hashState, legalMoves, tradableTiles } from '../src'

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
        fc.boolean(),
        fc.array(fc.integer({ min: 0, max: 999 }), { minLength: 40, maxLength: 120 }),
        (playerCount, seed, auction, allowBuyout, choices) => {
          const players = Array.from({ length: playerCount }, (_, id) => ({
            id,
            name: `P${id}`,
          }))
          const settings = { ...classicMode.settings, maxPlayers: 30, auction, allowBuyout }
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

  it('preserves invariants across games interleaved with player-to-player trades', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 6 }),
        fc.integer({ min: 1, max: 1_000_000 }),
        fc.array(fc.integer({ min: 0, max: 999 }), { minLength: 50, maxLength: 140 }),
        (playerCount, seed, choices) => {
          const players = Array.from({ length: playerCount }, (_, id) => ({
            id,
            name: `P${id}`,
          }))
          const settings = { ...classicMode.settings, maxPlayers: 30 }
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

            let cmd: Command | undefined
            const pend = game.state.pending[0]
            if (pend?.kind === 'manage' && pend.player === actor && choice % 3 === 0) {
              const targets = game.state.players.filter(
                (p) => p.status === 'active' && p.id !== actor,
              )
              const target = targets[choice % targets.length]
              if (target) {
                const myTiles = tradableTiles(game, actor)
                const theirTiles = tradableTiles(game, target.id)
                const me = game.state.players[actor]
                const offerCash = me && me.cash > 0 ? choice % (Math.min(me.cash, 200) + 1) : 0
                const reqCash =
                  target.cash > 0 ? (choice >> 2) % (Math.min(target.cash, 200) + 1) : 0
                const offerTile =
                  myTiles.length > 0 && choice % 2 === 0 ? [myTiles[0] as number] : []
                const reqTile =
                  theirTiles.length > 0 && (choice >> 1) % 2 === 0 ? [theirTiles[0] as number] : []
                const hasOffer = offerCash > 0 || offerTile.length > 0
                const hasReq = reqCash > 0 || reqTile.length > 0
                if (hasOffer || hasReq) {
                  cmd = {
                    type: 'proposeTrade',
                    player: actor,
                    to: target.id,
                    offer: { cash: offerCash, tiles: offerTile, jailCards: 0 },
                    request: { cash: reqCash, tiles: reqTile, jailCards: 0 },
                  }
                }
              }
            }
            if (!cmd && pend?.kind === 'trade' && choice % 5 === 0) {
              cmd = { type: 'cancelTrade', player: pend.from, tradeId: pend.id }
            }
            if (!cmd) {
              cmd = moves[choice % moves.length]
            }
            if (!cmd) throw new Error('expected legal move')

            const beforeHash = hashState(game.state)
            const step = apply(game, cmd)
            expect(hashState(game.state)).toBe(beforeHash)
            const sumCash = step.game.state.players.reduce((a, p) => a + p.cash, 0)
            expect(sumCash + step.game.state.pot + step.game.state.bank).toBe(0)
            expect(step.game.state.seq).toBe(game.state.seq + 1)
            for (const p of step.game.state.players) {
              expect(p.cash).toBeGreaterThanOrEqual(0)
              expect(p.jailCards).toBeGreaterThanOrEqual(0)
            }
            for (const t of step.game.state.tiles) {
              if (t.owner !== null) {
                expect(step.game.state.players[t.owner]?.status).toBeDefined()
              }
            }
            game = step.game
            history.push({ cmd, hash: hashState(game.state) })
          }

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
