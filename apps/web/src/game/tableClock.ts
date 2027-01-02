import type { Game, PlayerId } from '@antitrust/engine'
import type { TableClock } from '@antitrust/net'
import { nextActor, openAuction } from './deriveMoves'
import { openLiveAuction } from './liveAuction'

export type { TableClock }

/** What one "more time" adds, and how often a player may use it on themselves in a match. */
export const EXTENSION_MS = 30_000
export const EXTENSIONS_PER_MATCH = 3
/** How often the others may give time away during one turn. */
export const GIFTS_PER_TURN = 2
/** Wait past zero, so a move sent in the last moment can still cross the network. */
export const OVERDUE_GRACE_MS = 700
/** Least time left for a player whose connection comes back during their own turn. */
export const RETURN_MIN_MS = 15_000
/** Longest wait for an answer to a trade or a sealed auction, when others are held up. */
export const REPLY_LIMIT_MS = 30_000
/** Turn length for someone who let AFK_AFTER turns in a row run out. */
export const AFK_LIMIT_MS = 10_000
export const AFK_AFTER = 2

export function isAfk(clock: TableClock, player: PlayerId): boolean {
  return (clock.strikes[player] ?? 0) >= AFK_AFTER
}

/** Brings the clock in line with the table. One budget per turn: only a new roll refills it. */
export function syncClock(prev: TableClock | null, game: Game): TableClock | null {
  const { state } = game
  const full = state.settings.turnTimerSeconds * 1000
  if (full <= 0 || state.winner !== null) return null

  const owner = state.turn.player
  const rollId = state.pending.find(
    (p) => (p.kind === 'roll' || p.kind === 'jail') && p.player === owner,
  )?.id
  const newTurn = prev?.turn !== state.turn.index
  const newRoll = newTurn || (rollId !== undefined && rollId !== prev.rollId)

  // A move made in time by whoever was on the clock shows they are at the table.
  const strikes = { ...prev?.strikes }
  if (prev && prev.seq !== state.seq && prev.player !== null && prev.left > 0) {
    delete strikes[prev.player]
  }
  const limitFor = (player: PlayerId): number =>
    (strikes[player] ?? 0) >= AFK_AFTER ? Math.min(AFK_LIMIT_MS, full) : full

  const held = newRoll || !prev ? limitFor(owner) : prev.kind === 'turn' ? prev.left : prev.held
  const base = {
    turn: state.turn.index,
    rollId: rollId ?? (newTurn ? -1 : prev.rollId),
    held,
    overdue: prev && prev.seq === state.seq ? prev.overdue : 0,
    seq: state.seq,
    gifts: newTurn ? 0 : prev.gifts,
    toppedUp: newTurn ? false : prev.toppedUp,
    struck: newTurn ? false : prev.struck,
    used: prev?.used ?? {},
    strikes,
  }
  /** Same decision as before: keep what is left of it. */
  const own = (key: string, kind: 'reply' | 'auction', player: PlayerId | null): TableClock => {
    const limit = Math.min(REPLY_LIMIT_MS, player === null ? full : limitFor(player))
    const same = prev?.key === key
    return {
      ...base,
      key,
      kind,
      player,
      left: same ? prev.left : limit,
      limit: same ? prev.limit : limit,
    }
  }

  const auction = openAuction(game)
  const actor = nextActor(game)
  if (auction) return own(`a${auction.id}`, 'auction', null)
  if (openLiveAuction(game) || actor === null || state.players[actor]?.isBot) {
    return { ...base, key: 'hold', kind: 'hold', player: null, left: 0, limit: 0 }
  }
  if (actor !== owner) {
    const id = state.pending.find((p) => 'player' in p && p.player === actor)?.id
    return own(`r${id}`, 'reply', actor)
  }
  const limit = newRoll || !prev ? held : prev.kind === 'turn' ? prev.limit : Math.max(full, held)
  return {
    ...base,
    key: `t${base.turn}:${base.rollId}`,
    kind: 'turn',
    player: owner,
    left: held,
    limit,
  }
}

export function tickClock(clock: TableClock, elapsedMs: number, paused: boolean): TableClock {
  if (paused || clock.kind === 'hold' || elapsedMs <= 0) return clock
  const ms = Math.round(elapsedMs)
  if (clock.left === 0) return { ...clock, overdue: clock.overdue + ms }
  return { ...clock, left: Math.max(0, clock.left - ms) }
}

export function isExpired(clock: TableClock): boolean {
  return clock.kind !== 'hold' && clock.left === 0 && clock.overdue >= OVERDUE_GRACE_MS
}

/** Records that the turn ran out. Later automatic steps of the same turn do not count again. */
export function noteTimeout(clock: TableClock): TableClock {
  const next = { ...clock, overdue: 0 }
  if (clock.kind !== 'turn' || clock.player === null || clock.struck) return next
  const strikes = { ...clock.strikes, [clock.player]: (clock.strikes[clock.player] ?? 0) + 1 }
  return { ...next, struck: true, strikes }
}

export function extensionsLeft(clock: TableClock, by: PlayerId): number {
  return clock.player === by
    ? EXTENSIONS_PER_MATCH - (clock.used[by] ?? 0)
    : GIFTS_PER_TURN - clock.gifts
}

export function canExtend(clock: TableClock, by: PlayerId): boolean {
  return clock.player !== null && extensionsLeft(clock, by) > 0
}

/** More time for whoever is on the clock: their own allowance, or a gift from someone else. */
export function extendClock(clock: TableClock, by: PlayerId): TableClock {
  if (!canExtend(clock, by)) return clock
  const left = clock.left + EXTENSION_MS
  const more = { ...clock, left, limit: Math.max(clock.limit, left), overdue: 0 }
  return clock.player === by
    ? { ...more, used: { ...clock.used, [by]: (clock.used[by] ?? 0) + 1 } }
    : { ...more, gifts: clock.gifts + 1 }
}

/** Once per turn, so pulling the plug cannot be used to gain time. */
export function topUpReturned(clock: TableClock, player: PlayerId): TableClock {
  if (clock.player !== player || clock.toppedUp) return clock
  return { ...clock, toppedUp: true, overdue: 0, left: Math.max(clock.left, RETURN_MIN_MS) }
}
