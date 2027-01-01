import { classicMode } from '@antitrust/content'
import type { Game } from '@antitrust/engine'
import { describe, expect, it } from 'vitest'
import { applyCommand, botMove, startLocalGame } from './localGame'
import type { Seat } from './types'

const SEATS: Seat[] = [
  { kind: 'human', name: 'Bạn', difficulty: 'normal' },
  { kind: 'bot', name: 'Bot Easy', difficulty: 'easy' },
  { kind: 'bot', name: 'Bot Hard', difficulty: 'hard' },
]

describe('localGame botMove integration', () => {
  it('synchronously returns a valid roll command from @antitrust/bots', () => {
    const { game } = startLocalGame(SEATS, classicMode.settings, 7)
    const cmd = botMove(game, 0, 'hard')
    expect(cmd).toEqual({ type: 'roll', player: 0 })
    if (cmd) {
      expect(() => applyCommand(game, cmd)).not.toThrow()
    }
  })

  it('uses @antitrust/bots smart debt liquidation (mortgages dead tile before selling houses)', () => {
    const { game } = startLocalGame(SEATS, classicMode.settings, 42)
    const rigged: Game = {
      ...game,
      state: {
        ...game.state,
        players: game.state.players.map((p) => (p.id === 2 ? { ...p, cash: 50 } : p)),
        tiles: game.state.tiles.map((t, idx) => {
          if (idx === 16 || idx === 18 || idx === 19)
            return { owner: 2, mortgaged: false, houses: 2 }
          if (idx === 1) return { owner: 2, mortgaged: false, houses: 0 }
          if (idx === 3) return { owner: 1, mortgaged: false, houses: 0 }
          return t
        }),
        pending: [{ id: 99, kind: 'debt', player: 2, creditor: 1, amount: 80 }],
      },
    }

    // Old demoBotMove sold houses first; real @antitrust/bots normal/hard mortgages dead tile 1 first.
    expect(botMove(rigged, 2, 'normal')).toEqual({ type: 'mortgage', player: 2, tile: 1 })
    expect(botMove(rigged, 2, 'hard')).toEqual({ type: 'mortgage', player: 2, tile: 1 })
    // Easy still returns a legal debt-raising move.
    const easyCmd = botMove(rigged, 2, 'easy')
    expect(easyCmd?.type === 'sellHouses' || easyCmd?.type === 'mortgage').toBe(true)
  })

  it('expands maxPlayers when starting a local game with more than 4 seats', () => {
    const sixSeats: Seat[] = [
      { kind: 'human', name: 'P1', difficulty: 'normal' },
      { kind: 'bot', name: 'B1', difficulty: 'easy' },
      { kind: 'bot', name: 'B2', difficulty: 'normal' },
      { kind: 'bot', name: 'B3', difficulty: 'hard' },
      { kind: 'bot', name: 'B4', difficulty: 'normal' },
      { kind: 'bot', name: 'B5', difficulty: 'easy' },
    ]
    const { game } = startLocalGame(sixSeats, classicMode.settings, 11)
    expect(game.state.players).toHaveLength(6)
    expect(game.state.settings.maxPlayers).toBe(6)
  })

  it('passes custom seat token and color into game.state.players and falls back cleanly', () => {
    const customSeats: Seat[] = [
      { kind: 'human', name: 'P1', difficulty: 'normal', token: 'ship', color: '#0F766E' },
      { kind: 'bot', name: 'B1', difficulty: 'normal' },
    ]
    const { game } = startLocalGame(customSeats, classicMode.settings, 17)
    expect(game.state.players[0]?.token).toBe('ship')
    expect(game.state.players[0]?.color).toBe('#0F766E')
    expect(game.state.players[1]?.token).toBeTruthy()
    expect(game.state.players[1]?.color).toMatch(/^#[0-9A-Fa-f]{6}$/)
  })

  it('forwards modeId (e.g. quick) into game.state.modeId', () => {
    const { game } = startLocalGame(SEATS, classicMode.settings, 99, 'quick')
    expect(game.state.modeId).toBe('quick')
  })

  it('supports saigon and mini-24 boards with board-matched decks', () => {
    const sg = startLocalGame(SEATS, classicMode.settings, 12, 'classic', 'saigon').game
    expect(sg.board.id).toBe('saigon')
    expect(sg.board.tiles).toHaveLength(40)
    expect(sg.decks.some((c) => c.id === 'to-bach-dang')).toBe(true)

    const mini = startLocalGame(SEATS, classicMode.settings, 12, 'quick', 'mini-24').game
    expect(mini.board.id).toBe('mini-24')
    expect(mini.board.tiles).toHaveLength(24)
    expect(
      mini.decks.every((c) => c.effects.every((e) => e.kind !== 'moveTo' || e.tile < 24)),
    ).toBe(true)
  })
})
