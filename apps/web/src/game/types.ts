import type { PlayerId } from '@antitrust/engine'
import type { Lang } from '../i18n'

/**
 * UI-side seat description used in the lobby before the engine builds the game.
 * Player ids are seat indexes (the engine contract keeps ids as array indexes).
 */
export interface Seat {
  kind: 'human' | 'bot'
  name: string
  difficulty: BotDifficulty
}

/**
 * Mirrors the frozen @antitrust/bots contract (`BotDifficulty`). The bots
 * package does not export it yet, so the UI defines its own compatible copy.
 */
export type BotDifficulty = 'easy' | 'normal' | 'hard'

export type { Lang }

/** First seat controlled by the local human; spectating is not supported in v0. */
export function firstHumanSeat(seats: readonly Seat[]): PlayerId | null {
  const idx = seats.findIndex((s) => s.kind === 'human')
  return idx === -1 ? null : idx
}
