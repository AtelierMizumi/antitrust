/** Time left for one decision. It survives re-renders, so nothing but a new decision refills it. */
export interface TurnClock {
  key: string
  limit: number
  left: number
}

export function armTurnClock(clock: TurnClock | null, key: string, limit: number): TurnClock {
  if (clock && clock.key === key && clock.limit === limit) return clock
  return { key, limit, left: limit }
}

/** One second passes, unless the table is busy and the player cannot act yet. */
export function tickTurnClock(clock: TurnClock, paused: boolean): TurnClock {
  return paused ? clock : { ...clock, left: Math.max(0, clock.left - 1) }
}
