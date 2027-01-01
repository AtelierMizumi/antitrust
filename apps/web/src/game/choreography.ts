import type { Board, Card } from '@antitrust/content'
import type { Game, GameEvent, PlayerId, TileIndex } from '@antitrust/engine'
import { throwDurationSec } from './diceTiming'
import { computeMoveDurationMs } from './tokenPath'

export const BOT_CARD_BEAT_MS = 550

export type ChoreographyStep =
  | {
      kind: 'dice'
      displayGame: Game
      diceRoll: { values: [number, number]; power: number }
      events: GameEvent[]
      waitMs: number
    }
  | {
      kind: 'move'
      displayGame: Game
      move: { player: PlayerId; from: TileIndex; to: TileIndex; direct: boolean }
      events: GameEvent[]
      waitMs: number
    }
  | {
      kind: 'card'
      displayGame: Game
      card: Card
      player: PlayerId
      gate: 'cardPeel' | 'timed'
      /** Emitted right away for timed (bot/remote) cards, or when the human closes CardPeelModal. */
      revealEvents: GameEvent[]
      waitMs: number
    }
  | {
      kind: 'commit'
      displayGame: Game
      events: GameEvent[]
      waitMs: 0
    }

export interface ChoreographyPlan {
  instant: boolean
  steps: ChoreographyStep[]
}

export interface ChoreographyOptions {
  localHumanIds: ReadonlySet<PlayerId>
  rollPower: number
  reducedMotion: boolean
}

/** Beat after the dice stop, long enough to read the total before the pawn leaves. */
export const DICE_READ_BEAT_MS = 360

export function diceSettleDurationMs(power: number): number {
  return Math.round(throwDurationSec(power) * 1000) + DICE_READ_BEAT_MS
}

/** What the table needs to know about a move beyond its two ends. */
export function moveCue(events: readonly GameEvent[]): { salary: boolean; forward: boolean } {
  return {
    salary: events.some((e) => e.type === 'cash' && e.reason === 'salary'),
    forward: events.some((e) => e.type === 'moved' && e.passedGo),
  }
}

function findJailTile(board: Board, fallback: TileIndex): TileIndex {
  const idx = board.tiles.findIndex((tile) => tile.kind === 'jail')
  return idx >= 0 ? idx : fallback
}

function cloneCursorGame(base: Game): Game {
  return {
    board: base.board,
    decks: base.decks,
    state: {
      ...base.state,
      players: base.state.players.map((p) => ({ ...p })),
      tiles: base.state.tiles.map((t) => ({ ...t })),
      pending: [],
      winner: null,
    },
  }
}

function applyCashToCursor(cursor: Game, playerId: PlayerId, amount: number): void {
  const player = cursor.state.players[playerId]
  if (!player) return
  player.cash += amount
  cursor.state.bank -= amount
}

/**
 * Decomposes an atomic engine roll step into ordered tabletop beats so dice
 * settle, pawns hop to event tiles, players physically peel cards ("nặn thẻ")
 * without spoilers, and post-card teleports happen only after the card closes.
 */
export function planChoreography(
  prevGame: Game,
  nextGame: Game,
  events: GameEvent[],
  opts: ChoreographyOptions,
): ChoreographyPlan {
  if (!events.some((e) => e.type === 'diceRolled')) {
    return {
      instant: true,
      steps: [{ kind: 'commit', displayGame: nextGame, events, waitMs: 0 }],
    }
  }

  const boardSize = nextGame.board.tiles.length
  let cursor = cloneCursorGame(prevGame)
  const steps: ChoreographyStep[] = []
  let buffered: GameEvent[] = []
  const tailEvents: GameEvent[] = []
  let sawFirstDice = false

  for (const ev of events) {
    switch (ev.type) {
      case 'diceRolled': {
        cursor = cloneCursorGame(cursor)
        cursor.state.lastRoll = { player: ev.player, dice: ev.dice }
        const power = sawFirstDice ? 0.55 : opts.rollPower
        sawFirstDice = true
        steps.push({
          kind: 'dice',
          displayGame: cloneCursorGame(cursor),
          diceRoll: { values: ev.dice, power },
          events: [ev],
          waitMs: opts.reducedMotion ? 0 : diceSettleDurationMs(power),
        })
        break
      }
      case 'cash': {
        // Salary and jail-fine events are emitted immediately before `moved`
        // (and belong to that move beat rather than revealing early on a card gate).
        if (ev.reason === 'salary' || ev.reason === 'fine') {
          cursor = cloneCursorGame(cursor)
          applyCashToCursor(cursor, ev.player, ev.amount)
          buffered.push(ev)
        } else {
          tailEvents.push(ev)
        }
        break
      }
      case 'jailReleased': {
        cursor = cloneCursorGame(cursor)
        const p = cursor.state.players[ev.player]
        if (p) p.inJail = false
        buffered.push(ev)
        break
      }
      case 'moved': {
        cursor = cloneCursorGame(cursor)
        const p = cursor.state.players[ev.player]
        if (p) p.pos = ev.to
        const moveEvents = [...buffered, ev]
        buffered = []
        steps.push({
          kind: 'move',
          displayGame: cloneCursorGame(cursor),
          move: { player: ev.player, from: ev.from, to: ev.to, direct: false },
          events: moveEvents,
          waitMs: opts.reducedMotion
            ? 0
            : computeMoveDurationMs(ev.from, ev.to, boardSize, { forward: ev.passedGo }),
        })
        break
      }
      case 'cardDrawn': {
        const card = nextGame.decks.find((c) => c.id === ev.card)
        if (!card) {
          tailEvents.push(ev)
          break
        }
        const isLocalHuman = opts.localHumanIds.has(ev.player)
        steps.push({
          kind: 'card',
          displayGame: cloneCursorGame(cursor),
          card,
          player: ev.player,
          gate: isLocalHuman ? 'cardPeel' : 'timed',
          revealEvents: [ev],
          waitMs: isLocalHuman ? 0 : opts.reducedMotion ? 0 : BOT_CARD_BEAT_MS,
        })
        break
      }
      case 'jailed': {
        const from = cursor.state.players[ev.player]?.pos ?? 0
        const fallback = nextGame.state.players[ev.player]?.pos ?? from
        const to = findJailTile(nextGame.board, fallback)
        cursor = cloneCursorGame(cursor)
        const p = cursor.state.players[ev.player]
        if (p) {
          p.pos = to
          p.inJail = true
          p.doubles = 0
        }
        const jailEvents = [...buffered, ev]
        buffered = []
        steps.push({
          kind: 'move',
          displayGame: cloneCursorGame(cursor),
          move: { player: ev.player, from, to, direct: true },
          events: jailEvents,
          waitMs: opts.reducedMotion
            ? 0
            : computeMoveDurationMs(from, to, boardSize, { direct: true }),
        })
        break
      }
      default: {
        tailEvents.push(ev)
        break
      }
    }
  }

  steps.push({
    kind: 'commit',
    displayGame: nextGame,
    events: [...buffered, ...tailEvents],
    waitMs: 0,
  })

  return { instant: false, steps }
}
