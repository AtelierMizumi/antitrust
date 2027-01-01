import { getBus, getClip, setSoundRoom } from './audioBus'
import type { EnvironmentId } from './environments'

type Range = readonly [number, number]

interface AirLayer {
  type: 'lowpass' | 'bandpass'
  q: number
  hz: Range
  level: Range
  /** Seconds one drift takes. */
  seconds: Range
  /** How far it wanders from the centre, 0..1. */
  width: number
}

/**
 * The air around each table. Only air: anything with a pitch or a rhythm of its own (crickets,
 * birdsong, bells) is picked out by the ear and starts to nag within a few minutes.
 */
export const AIR: Record<EnvironmentId, readonly AirLayer[]> = {
  // Breeze over the lake, and leaves answering it overhead.
  'park-day': [
    { type: 'lowpass', q: 0.3, hz: [260, 520], level: [0.05, 0.13], seconds: [5, 13], width: 0.3 },
    {
      type: 'bandpass',
      q: 0.5,
      hz: [1300, 2600],
      level: [0.006, 0.05],
      seconds: [3, 9],
      width: 0.7,
    },
  ],
  // A tiled room with its door open to a street some way off.
  'cafe-evening': [
    { type: 'lowpass', q: 0.3, hz: [150, 300], level: [0.08, 0.17], seconds: [6, 15], width: 0.2 },
    {
      type: 'bandpass',
      q: 0.7,
      hz: [380, 720],
      level: [0.008, 0.035],
      seconds: [4, 11],
      width: 0.6,
    },
  ],
  // Wind across a roof, with the city far below.
  'rooftop-sunset': [
    { type: 'lowpass', q: 0.3, hz: [120, 240], level: [0.08, 0.16], seconds: [7, 16], width: 0.2 },
    {
      type: 'bandpass',
      q: 1.1,
      hz: [320, 950],
      level: [0.01, 0.09],
      seconds: [3, 10],
      width: 0.8,
    },
  ],
}

const between = ([lo, hi]: Range, u: number) => lo + (hi - lo) * u

/** Where a layer heads next. Squaring keeps it calm most of the time, with a rare fuller gust. */
export function drift(layer: AirLayer, rand: () => number) {
  const force = rand() ** 2
  return {
    level: between(layer.level, force),
    // A stronger gust is also brighter, as real wind is.
    hz: between(layer.hz, force * 0.7 + rand() * 0.3),
    seconds: between(layer.seconds, rand()),
    pan: (rand() * 2 - 1) * layer.width,
  }
}

const FADE_IN = 4
const FADE_OUT = 0.6

/** Plays one scene's air into `out` until stopped. Every move is drawn live, never recorded. */
export function startAir(
  ctx: BaseAudioContext,
  out: AudioNode,
  clip: AudioBuffer,
  env: EnvironmentId,
): { stop: () => void; fade: (audible: boolean) => void } {
  const master = ctx.createGain()
  master.gain.value = 0
  master.connect(out)
  const timers = new Set<number>()
  const sources = AIR[env].map((layer) => {
    const src = ctx.createBufferSource()
    src.buffer = clip
    src.loop = true
    // Different speeds and entry points, so the layers never line up the same way twice.
    src.playbackRate.value = 0.85 + Math.random() * 0.3
    const filter = ctx.createBiquadFilter()
    filter.type = layer.type
    filter.Q.value = layer.q
    const gain = ctx.createGain()
    const pan = ctx.createStereoPanner()
    src.connect(filter).connect(gain).connect(pan).connect(master)
    const knobs = [
      [filter.frequency, 'hz'],
      [gain.gain, 'level'],
      [pan.pan, 'pan'],
    ] as const
    let from = drift(layer, () => 0.3)
    let at = ctx.currentTime

    const move = () => {
      const to = drift(layer, Math.random)
      // Each ramp starts where the last one ended, so moves join without a step.
      at = Math.max(at, ctx.currentTime)
      for (const [param, key] of knobs) {
        param.setValueAtTime(from[key], at)
        param.linearRampToValueAtTime(to[key], at + to.seconds)
      }
      at += to.seconds
      from = to
      const timer = window.setTimeout(
        () => {
          timers.delete(timer)
          move()
        },
        (at - ctx.currentTime) * 1000,
      )
      timers.add(timer)
    }
    move()
    src.start(0, Math.random() * clip.duration)
    return src
  })
  const fade = (audible: boolean) =>
    master.gain.setTargetAtTime(
      audible ? 1 : 0,
      ctx.currentTime,
      (audible ? FADE_IN : FADE_OUT) / 3,
    )
  return {
    fade,
    stop: () => {
      for (const timer of timers) window.clearTimeout(timer)
      fade(false)
      const end = ctx.currentTime + FADE_OUT * 2
      for (const src of sources) src.stop(end)
      const last = sources[sources.length - 1]
      if (last) last.onended = () => master.disconnect()
    },
  }
}

export class AmbienceController {
  private env: EnvironmentId | null = null
  private air: ReturnType<typeof startAir> | null = null
  private retry: number | null = null

  private readonly onVisibility = () => this.air?.fade(!document.hidden)

  /** Waits for the player's first touch and for the worker to render the air. */
  private readonly begin = () => {
    this.retry = null
    const bus = getBus()
    const clip = bus && getClip({ kind: 'air' })
    if (!bus || !clip || !this.env) {
      this.retry = window.setTimeout(this.begin, 700)
      return
    }
    this.air = startAir(bus.ctx, bus.dry, clip, this.env)
    this.air.fade(!document.hidden)
  }

  public sync(enabled: boolean, muted: boolean, env: EnvironmentId): void {
    setSoundRoom(env)
    const wanted = enabled && !muted ? env : null
    if (wanted === this.env) return
    this.dispose()
    if (!wanted) return
    this.env = wanted
    document.addEventListener('visibilitychange', this.onVisibility)
    this.begin()
  }

  public dispose(): void {
    if (this.retry !== null) window.clearTimeout(this.retry)
    this.retry = null
    this.env = null
    this.air?.stop()
    this.air = null
    document.removeEventListener('visibilitychange', this.onVisibility)
  }
}
