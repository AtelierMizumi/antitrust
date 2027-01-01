/** Pure motion maths for the board. Rendering lives in TabletopEngine. */

function smooth(u: number): number {
  return u * u * (3 - 2 * u)
}

/** One hop of a pawn. `u` is 0..1 inside the segment; `long` is a direct flight (jail, cards). */
export function hopPose(u: number, long: boolean): { travel: number; y: number; squash: number } {
  const c = Math.max(0, Math.min(1, u))
  const contact = long ? 0.12 : 0.16
  const air = Math.max(0, Math.min(1, (c - contact) / (1 - contact)))
  const height = long ? 2.6 : 0.52
  const y = 4 * height * air * (1 - air)
  let squash: number
  if (c < contact) squash = 0.8 + 0.2 * smooth(c / contact)
  else squash = 1 + Math.sin(air * Math.PI) * 0.1 - Math.max(0, air - 0.9) * 2
  return { travel: smooth(air) * 0.35 + air * 0.65, y, squash }
}

/** Gravity fall with two diminishing bounces; 1 at t=0, 0 from t=1. */
export function dropBounce(t: number): number {
  if (t <= 0) return 1
  if (t >= 1) return 0
  const n = 7.5625
  const d = 2.75
  if (t < 1 / d) return 1 - n * t * t
  if (t < 2 / d) return 1 - (n * (t - 1.5 / d) ** 2 + 0.75)
  if (t < 2.5 / d) return 1 - (n * (t - 2.25 / d) ** 2 + 0.9375)
  return 1 - (n * (t - 2.625 / d) ** 2 + 0.984375)
}

/** Damped spring under every tile so the board answers to weight. */
export class TileSprings {
  private readonly y: Float32Array
  private readonly v: Float32Array
  private queue: Array<{ at: number; tile: number; velocity: number }> = []
  private clock = 0

  constructor(count: number) {
    this.y = new Float32Array(count)
    this.v = new Float32Array(count)
  }

  kick(tile: number, velocity: number, delaySec = 0): void {
    if (delaySec > 0) {
      this.queue.push({ at: this.clock + delaySec, tile, velocity })
      return
    }
    if (tile >= 0 && tile < this.v.length) this.v[tile] = (this.v[tile] ?? 0) + velocity
  }

  step(dt: number): void {
    const sub = Math.max(1, Math.ceil(dt / (1 / 120)))
    const h = dt / sub
    for (let s = 0; s < sub; s += 1) {
      this.clock += h
      if (this.queue.length > 0) {
        const due = this.queue.filter((q) => q.at <= this.clock)
        if (due.length > 0) {
          this.queue = this.queue.filter((q) => q.at > this.clock)
          for (const q of due) this.kick(q.tile, q.velocity)
        }
      }
      for (let i = 0; i < this.y.length; i += 1) {
        let y = this.y[i] ?? 0
        let v = this.v[i] ?? 0
        if (y === 0 && v === 0) continue
        v += (-520 * y - 20 * v) * h
        y += v * h
        if (Math.abs(y) < 0.0004 && Math.abs(v) < 0.01) {
          y = 0
          v = 0
        }
        this.y[i] = y
        this.v[i] = v
      }
    }
  }

  offset(tile: number): number {
    return this.y[tile] ?? 0
  }
}

export interface CashFlight {
  from: number | 'bank'
  to: number | 'bank'
  amount: number
}

/** Turns two cash snapshots into who-paid-whom, so money can visibly travel. */
export function cashFlights(before: readonly number[], after: readonly number[]): CashFlight[] {
  const deltas = after.map((c, i) => c - (before[i] ?? c))
  const payers = deltas.map((d, i) => ({ i, left: -d })).filter((p) => p.left > 0)
  const receivers = deltas.map((d, i) => ({ i, left: d })).filter((r) => r.left > 0)
  const flights: CashFlight[] = []
  for (const r of receivers) {
    for (const p of payers) {
      const amount = Math.min(r.left, p.left)
      if (amount <= 0) continue
      flights.push({ from: p.i, to: r.i, amount })
      r.left -= amount
      p.left -= amount
    }
    if (r.left > 0) flights.push({ from: 'bank', to: r.i, amount: r.left })
  }
  for (const p of payers) if (p.left > 0) flights.push({ from: p.i, to: 'bank', amount: p.left })
  return flights
}
