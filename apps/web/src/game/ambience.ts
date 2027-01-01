import { getBus, playClip, setSoundRoom, soundMode } from './audioBus'
import type { EnvironmentId } from './environments'
import type { AmbientVoice } from './synth'

const TAKES = 4

/** Who can be heard from each table, and how often (relative weight). */
const SCENES: Record<EnvironmentId, ReadonlyArray<readonly [AmbientVoice, number]>> = {
  'park-day': [
    ['bulbul', 4],
    ['water', 4],
    ['cicada', 2],
    ['tram', 1],
  ],
  'cafe-evening': [
    ['spoon', 4],
    ['scooter', 3],
    ['string', 2],
    ['tram', 1],
  ],
  'rooftop-sunset': [
    ['chime', 4],
    ['pigeon', 2],
    ['scooter', 2],
    ['string', 1],
  ],
}

/**
 * Sparse street life around the table: single moments with silence between them instead of a
 * looping noise bed, so it can stay on for a whole match.
 */
export class AmbienceController {
  private timer: number | null = null
  private env: EnvironmentId = 'park-day'
  private fade: GainNode | null = null

  private readonly next = () => {
    const bus = getBus()
    if (bus && !document.hidden) {
      if (!this.fade) {
        this.fade = bus.ctx.createGain()
        this.fade.connect(bus.dry)
      }
      const scene = SCENES[this.env]
      const roll = Math.random() * scene.reduce((sum, [, w]) => sum + w, 0)
      let passed = 0
      const voice =
        scene.find(([, w]) => {
          passed += w
          return roll < passed
        })?.[0] ?? 'water'
      const take = Math.floor(Math.random() * TAKES)
      const mode = soundMode()
      // Not rendered yet? It is skipped this time and ready for the next.
      playClip(
        { kind: 'amb', voice, take, mode },
        {
          pan: Math.random() * 1.6 - 0.8,
          gain: 0.6 + Math.random() * 0.4,
          out: this.fade,
        },
      )
    }
    this.timer = window.setTimeout(this.next, 2200 + Math.random() * 4800)
  }

  public sync(enabled: boolean, muted: boolean, env: EnvironmentId): void {
    setSoundRoom(env)
    this.env = env
    const on = enabled && !muted
    if (on && this.timer === null) this.timer = window.setTimeout(this.next, 1200)
    if (!on) this.dispose()
  }

  public dispose(): void {
    if (this.timer !== null) window.clearTimeout(this.timer)
    this.timer = null
    this.fade?.disconnect()
    this.fade = null
  }
}
