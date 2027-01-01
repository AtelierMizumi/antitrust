import { seeded } from './seeded'

/**
 * The street ensemble. Every sound in the game is computed here from struck bamboo, a plucked
 * monochord (đàn bầu), a gong, lacquered wood and woven rattan. No samples, no stock beeps.
 * Pure maths: same input, same samples, so it can be tested and exported without a browser.
 */

/** Pentatonic colour of each scene: bright Bắc, wistful Nam, wide Oán. */
export const MODES = ['bac', 'nam', 'oan'] as const
export type Mode = (typeof MODES)[number]

const SCALES: Record<Mode, readonly number[]> = {
  bac: [0, 2, 5, 7, 9],
  nam: [0, 3, 5, 7, 10],
  oan: [0, 4, 5, 7, 9],
}
const ROOT_HZ = 293.66 // D4

export const STEP_RANGE = 14

export function stepFrequency(degree: number, mode: Mode): number {
  const octave = Math.floor(degree / 5)
  const semis = (SCALES[mode][degree - octave * 5] ?? 0) + octave * 12
  return ROOT_HZ * 2 ** (semis / 12)
}

const WEAVE = [0, 2, 1, 3, 1] as const

/** The note under a tile: one lap climbs, weaves and comes home, so every move plays a phrase. */
export function stepDegree(tile: number, tileCount: number): number {
  const u = tile / tileCount
  const arch = u < 0.5 ? u * 2 : 2 - u * 2
  return Math.round(arch * 9) + (WEAVE[tile % 5] ?? 0)
}

export const SOUND_EFFECTS = [
  'click',
  'dice',
  'hop',
  'buy',
  'cash',
  'rent',
  'card',
  'jail',
  'gavel',
  'turn',
  'trade',
  'win',
  'bankrupt',
  'start',
  'peel',
  'build',
  'sell',
  'mortgage',
  'redeem',
  'free',
  'salary',
  'rail',
  'power',
  'set',
  'bid',
  'refuse',
  'debt',
  'cheer',
] as const
export type SoundEffect = (typeof SOUND_EFFECTS)[number]

const TAU = Math.PI * 2

class Tape {
  readonly data: Float32Array
  private readonly rand: () => number

  constructor(
    seconds: number,
    readonly sr: number,
    seed: number,
  ) {
    this.data = new Float32Array(Math.ceil(seconds * sr))
    this.rand = seeded(seed)
  }

  private each(at: number, dur: number, f: (t: number) => number) {
    const from = Math.floor(at * this.sr)
    const n = Math.min(this.data.length - from, Math.floor(dur * this.sr))
    for (let i = 0; i < n; i += 1) {
      const t = i / this.sr
      // 1.5 ms attack and a short release keep every voice free of clicks.
      const edge = Math.min(1, t / 0.0015, (dur - t) / 0.006)
      this.data[from + i] = (this.data[from + i] ?? 0) + f(t) * edge
    }
  }

  /** Struck body: partials as [ratio, level, seconds to fade by 60 dB]. */
  strike(
    at: number,
    hz: number,
    gain: number,
    partials: readonly (readonly [number, number, number])[],
  ) {
    for (const [ratio, level, t60] of partials) {
      const f = hz * ratio
      if (f > this.sr * 0.45) continue
      const k = 6.91 / t60
      this.each(at, t60, (t) => Math.sin(TAU * f * t) * Math.exp(-k * t) * level * gain)
    }
  }

  /** Noise through a two-pole resonator; `to` sweeps the centre. */
  noise(at: number, dur: number, gain: number, hz: number, to = hz, q = 1.2, swell = false) {
    let y1 = 0
    let y2 = 0
    this.each(at, dur, (t) => {
      const u = t / dur
      const f = hz * (to / hz) ** u
      const r = Math.exp((-Math.PI * f) / (q * this.sr))
      const x = (this.rand() * 2 - 1) * (1 - r)
      const y = x + 2 * r * Math.cos((TAU * f) / this.sr) * y1 - r * r * y2
      y2 = y1
      y1 = y
      const env = swell ? Math.sin(Math.PI * u) ** 2 : (1 - u) ** 3
      return y * env * gain
    })
  }

  /** Đàn t'rưng: a hanging bamboo tube, hollow fundamental and a dry knock. */
  trung(at: number, hz: number, gain: number) {
    this.strike(at, hz, gain, [
      [1, 0.8, 0.42],
      [1.006, 0.25, 0.3],
      [2.71, 0.22, 0.13],
      [5.15, 0.1, 0.05],
    ])
    this.noise(at, 0.028, gain * 0.9, 1900, 900, 1.5)
  }

  /** Đàn bầu: one string, pitch bent by the gourd stem. `bend` is semitones from start to rest. */
  bau(at: number, hz: number, gain: number, dur: number, bend: number, vibrato = 0.35) {
    let phase = 0
    this.each(at, dur, (t) => {
      const glide = bend * Math.exp(-t * 11)
      const shake = vibrato * Math.min(1, Math.max(0, t - 0.16) * 5) * Math.sin(TAU * 5.6 * t)
      phase += (TAU * hz * 2 ** ((glide + shake) / 12)) / this.sr
      let s = 0
      for (let h = 1; h <= 7; h += 1)
        s += (Math.sin(phase * h) / h ** 1.35) * Math.exp(-t * (1.6 + h * 1.5) * (0.9 / dur))
      return s * gain * 0.55 * (1 - t / dur)
    })
    this.noise(at, 0.012, gain * 0.5, 2600, 1800, 2)
  }

  /** Chiêng: inharmonic bronze whose upper partials bloom late and beat against each other. */
  chieng(at: number, hz: number, gain: number, dur: number) {
    const parts = [
      [1, 0.9, 0],
      [1.007, 0.5, 0],
      [1.52, 0.35, 0.03],
      [2.03, 0.4, 0.05],
      [2.74, 0.24, 0.09],
      [3.41, 0.18, 0.12],
      [4.18, 0.12, 0.16],
    ] as const
    for (const [r, a, bloom] of parts) {
      const k = (3.2 + r * 1.3) / dur
      this.each(at, dur, (t) => {
        const open = bloom === 0 ? 1 : 1 - Math.exp(-t / bloom)
        return Math.sin(TAU * hz * r * t) * a * open * Math.exp(-k * t) * gain * 0.5
      })
    }
    this.noise(at, 0.05, gain * 0.5, 320, 180, 1)
  }

  /** Mõ / lacquered tray: short dark wood. */
  wood(at: number, hz: number, gain: number) {
    this.strike(at, hz, gain, [
      [1, 0.8, 0.09],
      [1.83, 0.45, 0.055],
      [3.1, 0.2, 0.03],
    ])
    this.noise(at, 0.018, gain * 1.2, hz * 3.2, hz * 2, 1.2)
  }

  /** Old zinc coins on porcelain. */
  coin(at: number, gain: number, hz = 2900) {
    this.strike(at, hz, gain, [
      [1, 0.5, 0.16],
      [1.34, 0.35, 0.11],
      [1.97, 0.25, 0.08],
      [2.63, 0.12, 0.05],
    ])
  }

  /** Hà Nội tram bell, "leng keng". */
  bell(at: number, hz: number, gain: number, t60 = 0.9) {
    this.strike(at, hz, gain, [
      [1, 0.5, t60],
      [2.4, 0.4, t60 * 0.6],
      [2.43, 0.2, t60 * 0.5],
      [3.9, 0.2, t60 * 0.3],
      [5.6, 0.1, t60 * 0.16],
    ])
  }

  drum(at: number, gain: number, hz = 92) {
    let phase = 0
    this.each(at, 0.42, (t) => {
      phase += (TAU * hz * (1 + 0.9 * Math.exp(-t * 34))) / this.sr
      return Math.sin(phase) * Math.exp(-t * 11) * gain
    })
    this.noise(at, 0.03, gain * 0.8, 700, 300, 1)
  }

  /** Scale to a loudness and fade the last 10 ms to true zero. */
  finish(peak: number): Float32Array {
    let m = 0
    for (const v of this.data) m = Math.max(m, Math.abs(v))
    const k = m > 0 ? peak / m : 0
    const fade = Math.min(this.data.length, Math.floor(this.sr * 0.01))
    for (let i = 0; i < this.data.length; i += 1) {
      const left = this.data.length - 1 - i
      this.data[i] = (this.data[i] ?? 0) * k * Math.min(1, left / fade)
    }
    return this.data
  }
}

/** How each event is told. `n(d)` is a degree of the current scene's scale. */
export function renderEffect(fx: SoundEffect, mode: Mode, sr: number): Float32Array {
  const n = (d: number) => stepFrequency(d, mode)
  const make = (seconds: number) => new Tape(seconds, sr, SOUND_EFFECTS.indexOf(fx) * 7919 + 17)
  switch (fx) {
    case 'click': {
      const s = make(0.1)
      s.wood(0, 880, 0.6)
      return s.finish(0.16)
    }
    case 'dice': {
      const s = make(0.5)
      ;[0, 0.07, 0.13, 0.22, 0.27].forEach((at, i) => {
        s.wood(at, 520 + ((i * 97) % 180), 0.9 - i * 0.14)
      })
      return s.finish(0.34)
    }
    case 'hop': {
      const s = make(0.4)
      s.trung(0, n(5), 0.7)
      return s.finish(0.26)
    }
    case 'buy': {
      // The seal comes down at 0.42 s, in step with the pawn stamping the tile.
      const s = make(1.5)
      s.noise(0.02, 0.4, 0.5, 420, 1700, 0.8, true)
      s.drum(0.42, 0.9, 74)
      s.wood(0.422, 300, 0.7)
      s.noise(0.43, 0.1, 0.5, 2600, 1500, 0.7)
      s.bau(0.56, n(7), 0.55, 0.9, -5)
      return s.finish(0.5)
    }
    case 'cash': {
      const s = make(0.9)
      s.bau(0, n(7), 0.7, 0.85, -3)
      ;[0.05, 0.11, 0.2].forEach((at, i) => {
        s.coin(at, 0.22, 2700 + i * 260)
      })
      return s.finish(0.34)
    }
    case 'rent': {
      // Paying: the same string, sighing downwards.
      const s = make(1)
      s.bau(0, n(2), 0.8, 0.95, 5, 0.5)
      s.coin(0.06, 0.16, 2300)
      return s.finish(0.36)
    }
    case 'card': {
      const s = make(0.75)
      s.noise(0, 0.2, 1.1, 1500, 4200, 0.7, true)
      s.noise(0.17, 0.05, 0.9, 2400, 1200, 0.8)
      s.trung(0.2, n(5), 0.34)
      s.trung(0.28, n(8), 0.34)
      return s.finish(0.32)
    }
    case 'peel': {
      const s = make(0.34)
      for (let i = 0; i < 7; i += 1)
        s.noise(i * 0.036, 0.05, 0.5 + i * 0.07, 2200 + i * 260, 3200, 1)
      return s.finish(0.15)
    }
    case 'jail': {
      // A food cover drops over the piece: whoosh, woven thump, creaking rattan.
      const s = make(1.3)
      s.noise(0, 0.22, 0.8, 1500, 380, 0.7, true)
      s.drum(0.22, 0.7, 110)
      s.noise(0.22, 0.16, 1.2, 900, 420, 0.8)
      for (let i = 0; i < 6; i += 1)
        s.wood(0.27 + i * 0.045 + i * i * 0.006, 1250 - i * 90, 0.24 - i * 0.03)
      s.bau(0.42, n(0) / 2, 0.55, 0.85, 4, 0.6)
      return s.finish(0.46)
    }
    case 'free': {
      const s = make(1)
      s.noise(0, 0.26, 0.9, 420, 1900, 0.7, true)
      ;[2, 4, 5, 7].forEach((d, i) => {
        s.trung(0.14 + i * 0.075, n(d), 0.5 + i * 0.08)
      })
      return s.finish(0.36)
    }
    case 'gavel': {
      // Auction crier's wooden fish, quickening.
      const s = make(0.75)
      ;[0, 0.17, 0.3, 0.39, 0.45].forEach((at, i) => {
        s.wood(at, 410, 0.55 + i * 0.1)
      })
      return s.finish(0.4)
    }
    case 'bid': {
      const s = make(0.32)
      s.wood(0, 560, 0.8)
      s.wood(0.08, 700, 0.9)
      return s.finish(0.28)
    }
    case 'turn': {
      // Two calls of a street vendor's bamboo clapper, then the enamel sign rings.
      const s = make(1)
      s.trung(0, n(4), 0.6)
      s.trung(0.12, n(7), 0.75)
      s.bell(0.22, 1180, 0.16, 0.7)
      return s.finish(0.34)
    }
    case 'trade': {
      const s = make(1.15)
      s.bau(0, n(4), 0.5, 0.7, -2)
      s.bau(0.2, n(7), 0.55, 0.9, -2)
      s.coin(0.24, 0.16)
      s.wood(0.2, 430, 0.35)
      return s.finish(0.36)
    }
    case 'refuse': {
      const s = make(0.5)
      s.wood(0, 380, 0.7)
      s.wood(0.13, 290, 0.8)
      s.trung(0.13, n(0), 0.35)
      return s.finish(0.27)
    }
    case 'build': {
      // Mason's trowel: tap, tap, set.
      const s = make(0.7)
      s.bell(0, 2100, 0.1, 0.16)
      s.wood(0.0, 620, 0.6)
      s.wood(0.13, 660, 0.65)
      s.drum(0.27, 0.6, 105)
      s.trung(0.28, n(7), 0.45)
      return s.finish(0.36)
    }
    case 'sell': {
      const s = make(0.8)
      for (let i = 0; i < 6; i += 1) s.wood(i * 0.055 + i * i * 0.004, 700 - i * 75, 0.7 - i * 0.07)
      s.coin(0.42, 0.25)
      return s.finish(0.32)
    }
    case 'mortgage': {
      // The pawnshop shutter rattles down.
      const s = make(1)
      for (let i = 0; i < 12; i += 1) s.bell(i * 0.042, 760 + (i % 3) * 120, 0.16, 0.08)
      s.noise(0, 0.5, 0.4, 900, 500, 0.8, true)
      s.drum(0.52, 0.7, 82)
      return s.finish(0.34)
    }
    case 'redeem': {
      const s = make(1)
      for (let i = 0; i < 10; i += 1) s.bell(i * 0.04, 700 + i * 45, 0.14, 0.08)
      s.trung(0.42, n(5), 0.5)
      s.trung(0.52, n(9), 0.55)
      return s.finish(0.32)
    }
    case 'salary': {
      // Lì xì: paper snap, then a rising run.
      const s = make(1.1)
      s.noise(0, 0.07, 0.8, 3000, 1600, 0.8)
      ;[5, 7, 9, 10].forEach((d, i) => {
        s.trung(0.05 + i * 0.07, n(d), 0.55)
      })
      s.coin(0.34, 0.25, 3100)
      s.coin(0.41, 0.2, 3400)
      return s.finish(0.34)
    }
    case 'rail': {
      const s = make(1.6)
      ;[0, 0.17, 0.48, 0.65].forEach((at, i) => {
        s.bell(at, i % 2 === 0 ? 1046 : 1244, 0.5, 0.95)
      })
      return s.finish(0.26)
    }
    case 'power': {
      const s = make(0.8)
      for (let i = 0; i < 9; i += 1)
        s.noise(0.02 + ((i * 37) % 19) / 60, 0.014, 0.9, 3600, 2400, 1.4)
      s.strike(0.02, 100, 0.5, [
        [1, 0.5, 0.7],
        [2, 0.5, 0.6],
        [4, 0.25, 0.4],
        [6, 0.12, 0.3],
      ])
      return s.finish(0.22)
    }
    case 'set': {
      // A whole street owned: run up the bamboo into a small gong.
      const s = make(2.6)
      ;[0, 2, 4, 5, 7, 9, 10].forEach((d, i) => {
        s.trung(i * 0.07, n(d), 0.5)
      })
      s.chieng(0.5, n(0) / 2, 0.7, 2)
      return s.finish(0.44)
    }
    case 'debt': {
      const s = make(1.1)
      s.drum(0, 0.7, 70)
      s.drum(0.24, 0.8, 66)
      s.bau(0.26, n(1) / 2, 0.5, 0.8, 3, 0.8)
      return s.finish(0.38)
    }
    case 'cheer': {
      // "Dô!": glasses meet, ice settles.
      const s = make(0.8)
      s.strike(0, 1730, 0.6, [
        [1, 0.5, 0.5],
        [1.62, 0.35, 0.36],
        [2.71, 0.25, 0.2],
      ])
      s.strike(0.022, 1985, 0.45, [
        [1, 0.5, 0.45],
        [1.58, 0.3, 0.3],
      ])
      ;[0.16, 0.21, 0.3].forEach((at, i) => {
        s.coin(at, 0.1, 3300 + i * 320)
      })
      return s.finish(0.26)
    }
    case 'start': {
      // Opening call: three drum beats, gong, and the bamboo answers.
      const s = make(3)
      s.drum(0, 0.7)
      s.drum(0.2, 0.75)
      s.drum(0.4, 0.95)
      s.chieng(0.42, n(0) / 2, 0.6, 2.4)
      ;[5, 7, 9].forEach((d, i) => {
        s.trung(0.72 + i * 0.1, n(d), 0.4)
      })
      return s.finish(0.46)
    }
    case 'win': {
      // Village festival: drum roll, big gong, and a monochord that sings the last note up.
      const s = make(4.6)
      for (let i = 0; i < 10; i += 1) s.drum(0.9 * (1 - (1 - i / 10) ** 1.6), 0.3 + i * 0.06, 96)
      s.chieng(0.95, n(0) / 2, 0.95, 3.5)
      ;[0, 2, 4, 5, 7, 9, 10, 12].forEach((d, i) => {
        s.trung(1.05 + i * 0.085, n(d), 0.42)
      })
      s.bau(1.8, n(7), 0.6, 2.4, -5, 0.45)
      return s.finish(0.58)
    }
    case 'bankrupt': {
      const s = make(2.9)
      s.chieng(0, n(0) / 4, 0.8, 2.7)
      ;[7, 4, 2, 0].forEach((d, i) => {
        s.bau(0.12 + i * 0.26, n(d) / 2, 0.5, 0.9, 2.5, 0.7)
      })
      for (let i = 0; i < 5; i += 1)
        s.coin(0.3 + i * 0.13 + i * i * 0.02, 0.14 - i * 0.02, 2500 - i * 180)
      return s.finish(0.46)
    }
  }
}

export type Impact = 'dice' | 'pawn' | 'house' | 'coin' | 'cage'

/** Contact sounds come in a few takes so repeated hits never sound machine-gunned. */
export const IMPACT_TAKES = 4

export function renderImpact(kind: Impact, take: number, sr: number): Float32Array {
  const s = new Tape(0.3, sr, kind.length * 101 + take * 13)
  const k = 1 + (((take * 7) % 5) - 2) * 0.045
  if (kind === 'dice') {
    s.wood(0, 610 * k, 0.9)
    s.strike(0, 2350 * k, 0.3, [
      [1, 0.6, 0.035],
      [1.7, 0.3, 0.02],
    ])
  } else if (kind === 'pawn') {
    s.wood(0, 260 * k, 0.9)
  } else if (kind === 'house') {
    s.wood(0, 430 * k, 0.9)
    s.drum(0, 0.3, 120)
  } else if (kind === 'coin') s.coin(0, 0.6, 2800 * k)
  else s.noise(0, 0.2, 1, 900, 420, 0.8)
  return s.finish(0.5)
}

/** One note of the board, for a pawn touching down. */
export function renderStep(degree: number, mode: Mode, sr: number): Float32Array {
  const s = new Tape(0.46, sr, degree + 3)
  s.trung(0, stepFrequency(degree, mode), 0.8)
  return s.finish(0.5)
}

export type AmbientVoice =
  'bulbul' | 'cicada' | 'water' | 'tram' | 'spoon' | 'scooter' | 'string' | 'chime' | 'pigeon'

/** Sparse background life. Each take differs, so a scene never loops audibly. */
export function renderAmbient(
  voice: AmbientVoice,
  take: number,
  mode: Mode,
  sr: number,
): Float32Array {
  const pick = seeded(take * 131 + voice.length * 17)
  const tape = (sec: number) => new Tape(sec, sr, take * 31 + 5)
  const n = (d: number) => stepFrequency(d, mode)
  switch (voice) {
    case 'bulbul': {
      const s = tape(1.3)
      const notes = 3 + Math.floor(pick() * 3)
      for (let i = 0; i < notes; i += 1)
        s.bau(0.05 + i * (0.15 + pick() * 0.05), 2100 + pick() * 900, 0.5, 0.15, 4 - pick() * 8, 0)
      return s.finish(0.12)
    }
    case 'cicada': {
      const s = tape(4.5)
      for (let i = 0; i < 140; i += 1) {
        const u = i / 140
        s.noise(u * 4.3, 0.026, Math.sin(Math.PI * u) ** 2, 4700, 4500, 9)
      }
      return s.finish(0.045)
    }
    case 'water': {
      const s = tape(1.6)
      for (let i = 0; i < 4; i += 1)
        s.noise(
          i * 0.28 + pick() * 0.1,
          0.42,
          0.5 + pick() * 0.4,
          420 + pick() * 300,
          850,
          1.6,
          true,
        )
      return s.finish(0.1)
    }
    case 'tram': {
      const s = tape(1.8)
      s.bell(0, 1046, 0.5)
      s.bell(0.18, 1244, 0.45)
      s.bell(0.62, 1046, 0.4)
      return s.finish(0.035)
    }
    case 'spoon': {
      const s = tape(1.3)
      const hits = 4 + Math.floor(pick() * 4)
      for (let i = 0; i < hits; i += 1)
        s.coin(0.02 + i * 0.14, 0.3 + pick() * 0.3, 2100 + pick() * 500)
      return s.finish(0.06)
    }
    case 'scooter': {
      const s = tape(4)
      for (let i = 0; i < 80; i += 1) {
        const u = i / 80
        s.noise(u * 3.9, 0.06, Math.sin(Math.PI * u) ** 3, 130 - u * 26, 100, 3)
      }
      return s.finish(0.06)
    }
    case 'string': {
      const s = tape(4.2)
      const phrase = [
        [4, 5, 7],
        [7, 5, 4, 2],
        [2, 4, 2, 0],
        [5, 7, 9, 7],
      ][take % 4] as number[]
      phrase.forEach((d, i) => {
        s.bau(i * 0.72, n(d) / 2, 0.5, 1.7, pick() > 0.5 ? -2 : 2, 0.5)
      })
      return s.finish(0.075)
    }
    case 'chime': {
      const s = tape(2)
      for (let i = 0; i < 5; i += 1)
        s.trung(pick() * 1.3, n(5 + Math.floor(pick() * 8)), 0.2 + pick() * 0.5)
      return s.finish(0.07)
    }
    case 'pigeon': {
      const s = tape(1.5)
      s.bau(0, 330, 0.4, 0.3, -3, 0.9)
      s.bau(0.3, 410, 0.6, 0.55, -4, 1.4)
      s.bau(0.9, 340, 0.4, 0.4, 2, 0.9)
      return s.finish(0.06)
    }
  }
}

/** Everything the synth can render, as plain data so a worker can do it off the main thread. */
export type ClipJob =
  | { kind: 'fx'; fx: SoundEffect; mode: Mode }
  | { kind: 'hit'; hit: Impact; take: number }
  | { kind: 'step'; degree: number; mode: Mode }
  | { kind: 'amb'; voice: AmbientVoice; take: number; mode: Mode }

export function renderClip(job: ClipJob, sr: number): Float32Array {
  switch (job.kind) {
    case 'fx':
      return renderEffect(job.fx, job.mode, sr)
    case 'hit':
      return renderImpact(job.hit, job.take, sr)
    case 'step':
      return renderStep(job.degree, job.mode, sr)
    case 'amb':
      return renderAmbient(job.voice, job.take, job.mode, sr)
  }
}

export const IMPACTS: readonly Impact[] = ['dice', 'pawn', 'house', 'coin', 'cage']

/** Render order for a scene: what the first seconds of a match need comes first. */
export function preloadJobs(mode: Mode): ClipJob[] {
  const first: SoundEffect[] = ['click', 'start', 'turn']
  return [
    ...first.map((fx): ClipJob => ({ kind: 'fx', fx, mode })),
    ...IMPACTS.flatMap((hit) =>
      Array.from({ length: IMPACT_TAKES }, (_, take): ClipJob => ({ kind: 'hit', hit, take })),
    ),
    ...Array.from({ length: STEP_RANGE }, (_, degree): ClipJob => ({ kind: 'step', degree, mode })),
    ...SOUND_EFFECTS.filter((fx) => !first.includes(fx)).map(
      (fx): ClipJob => ({ kind: 'fx', fx, mode }),
    ),
  ]
}
