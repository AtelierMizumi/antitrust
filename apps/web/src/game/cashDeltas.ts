import type { GameEvent, PlayerId } from '@antitrust/engine'

export interface CashDelta {
  id: string
  player: PlayerId
  amount: number
}

/**
 * Aggregates net cash changes per player from a batch of engine events,
 * omitting players whose net delta sums to zero.
 */
export function extractCashDeltas(events: readonly GameEvent[], seqStart: number): CashDelta[] {
  const totals = new Map<PlayerId, number>()
  const order: PlayerId[] = []

  for (const ev of events) {
    if (ev.type !== 'cash' || ev.amount === 0) continue
    if (!totals.has(ev.player)) {
      totals.set(ev.player, 0)
      order.push(ev.player)
    }
    totals.set(ev.player, (totals.get(ev.player) ?? 0) + ev.amount)
  }

  const out: CashDelta[] = []
  let seq = seqStart
  for (const player of order) {
    const amount = totals.get(player) ?? 0
    if (amount === 0) continue
    out.push({ id: `d-${seq}`, player, amount })
    seq += 1
  }
  return out
}
