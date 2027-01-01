import type { EnvironmentId } from './environments'
import { seeded } from './seeded'
import { type ClipJob, type Mode, preloadJobs, renderClip } from './synth'

interface Room {
  mode: Mode
  /** Echo length in seconds and how much of it is heard. */
  tail: number
  wet: number
}

/** Each scene has its own scale and its own air: open park, tiled café, windy rooftop. */
const ROOMS: Record<EnvironmentId, Room> = {
  'park-day': { mode: 'bac', tail: 0.7, wet: 0.1 },
  'cafe-evening': { mode: 'nam', tail: 1.1, wet: 0.22 },
  'rooftop-sunset': { mode: 'oan', tail: 1.9, wet: 0.17 },
}

interface Bus {
  ctx: AudioContext
  dry: GainNode
  wet: GainNode
  echo: ConvolverNode
}

let bus: Bus | null = null
let room: Room = ROOMS['park-day']

/** Rendered ahead of time in a worker, so no sound ever costs the animation a frame. */
const CLIP_RATE = 44100
/** A clip that arrives later than this after its moment stays silent. */
const LATE_MS = 120
const clips = new Map<string, AudioBuffer>()
const waiting = new Map<string, Array<() => void>>()
let worker: Worker | null | undefined

const jobKey = (job: ClipJob) => Object.values(job).join('|')

function store(key: string, data: Float32Array) {
  const clip = new AudioBuffer({ length: data.length, numberOfChannels: 1, sampleRate: CLIP_RATE })
  clip.getChannelData(0).set(data)
  clips.set(key, clip)
  const ready = waiting.get(key) ?? []
  waiting.delete(key)
  for (const play of ready) play()
}

function getWorker(): Worker | null {
  if (worker !== undefined) return worker
  try {
    worker = new Worker(new URL('./synth.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<{ key: string; data: Float32Array }>) =>
      store(e.data.key, e.data.data)
    worker.onerror = () => {
      worker = null
      waiting.clear()
    }
  } catch {
    worker = null
  }
  return worker
}

export function prepareClip(job: ClipJob): void {
  const key = jobKey(job)
  if (clips.has(key) || waiting.has(key)) return
  const w = getWorker()
  if (!w) return
  waiting.set(key, [])
  w.postMessage({ key, job, sampleRate: CLIP_RATE })
}

/** The rendered clip, or null while the worker is still on it. */
export function getClip(job: ClipJob): AudioBuffer | null {
  const key = jobKey(job)
  if (!clips.has(key)) {
    if (getWorker()) prepareClip(job)
    else store(key, renderClip(job, CLIP_RATE))
  }
  return clips.get(key) ?? null
}

export function soundMode(): Mode {
  return room.mode
}

function applyRoom(b: Bus) {
  const { sampleRate } = b.ctx
  const n = Math.floor(sampleRate * room.tail)
  const ir = b.ctx.createBuffer(2, n, sampleRate)
  for (let ch = 0; ch < 2; ch += 1) {
    const rand = seeded(ch * 99 + 7)
    const d = ir.getChannelData(ch)
    let low = 0
    for (let i = 0; i < n; i += 1) {
      low += (rand() * 2 - 1 - low) * 0.35
      d[i] = low * (1 - i / n) ** 3
    }
  }
  b.echo.buffer = ir
  b.wet.gain.value = room.wet
}

export function setSoundRoom(env: EnvironmentId): void {
  const changed = room !== ROOMS[env]
  room = ROOMS[env]
  if (bus && changed) applyRoom(bus)
  if (typeof window !== 'undefined' && window.AudioContext)
    for (const job of preloadJobs(room.mode)) prepareClip(job)
}

let touched = false
if (typeof window !== 'undefined' && !('userActivation' in navigator))
  for (const type of ['pointerup', 'keydown'])
    window.addEventListener(type, () => (touched = true), { capture: true, passive: true })

/** Older browsers do not report user activation, so there we go by the first touch we saw. */
export function mayPlay(
  activation: { hasBeenActive: boolean } | undefined,
  sawTouch: boolean,
): boolean {
  return activation ? activation.hasBeenActive : sawTouch
}

/** Null until the player has touched the page: browsers queue earlier sounds into one burst. */
export function getBus(): Bus | null {
  if (typeof window === 'undefined' || !window.AudioContext) return null
  if (!mayPlay(navigator.userActivation, touched)) return null
  if (!bus) {
    const ctx = new window.AudioContext()
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -14
    limiter.ratio.value = 5
    limiter.attack.value = 0.004
    limiter.release.value = 0.18
    const dry = ctx.createGain()
    const echo = ctx.createConvolver()
    const wet = ctx.createGain()
    dry.connect(limiter)
    dry.connect(echo)
    echo.connect(wet)
    wet.connect(limiter)
    limiter.connect(ctx.destination)
    bus = { ctx, dry, wet, echo }
    applyRoom(bus)
  }
  if (bus.ctx.state === 'suspended') void bus.ctx.resume().catch(() => {})
  return bus
}

export interface PlayOptions {
  gain?: number
  /** -1 left .. 1 right. */
  pan?: number
  rate?: number
}

export function playClip(job: ClipJob, { gain = 1, pan = 0, rate = 1 }: PlayOptions = {}): void {
  try {
    const b = getBus()
    if (!b) return
    const key = jobKey(job)
    const start = () => {
      const clip = clips.get(key)
      if (!clip) return
      const src = b.ctx.createBufferSource()
      src.buffer = clip
      src.playbackRate.value = rate
      const level = b.ctx.createGain()
      level.gain.value = gain
      const panner = b.ctx.createStereoPanner()
      panner.pan.value = Math.max(-1, Math.min(1, pan))
      src.connect(level).connect(panner).connect(b.dry)
      src.onended = () => panner.disconnect()
      src.start()
    }
    if (clips.has(key)) {
      start()
      return
    }
    prepareClip(job)
    const queue = waiting.get(key)
    if (queue) {
      const asked = performance.now()
      queue.push(() => {
        if (performance.now() - asked < LATE_MS) start()
      })
    } else {
      // No worker support: pay for the render once, here.
      store(key, renderClip(job, CLIP_RATE))
      start()
    }
  } catch {
    // Web Audio is optional.
  }
}
