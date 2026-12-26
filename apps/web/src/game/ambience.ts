import type { EnvironmentId } from './environments'

/**
 * Gentle procedural Web Audio ambient soundscapes for each Living Tabletop
 * scene (zero external audio files, smooth fade in/out, clean disposal).
 */
export class AmbienceController {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private sourceNodes: AudioNode[] = []
  private currentEnv: EnvironmentId | null = null
  private active = false
  private chimeTimer: number | null = null

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined' || !window.AudioContext) return null
    if (!this.ctx) {
      this.ctx = new window.AudioContext()
      this.master = this.ctx.createGain()
      this.master.gain.value = 0.0001
      this.master.connect(this.ctx.destination)
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {})
    }
    return this.ctx
  }

  private clearSources(): void {
    if (this.chimeTimer !== null) {
      window.clearInterval(this.chimeTimer)
      this.chimeTimer = null
    }
    for (const node of this.sourceNodes) {
      try {
        if ('stop' in node && typeof node.stop === 'function') {
          ;(node as AudioScheduledSourceNode).stop()
        }
        node.disconnect()
      } catch {
        // Ignore already-stopped nodes.
      }
    }
    this.sourceNodes = []
  }

  private createNoiseBuffer(ctx: AudioContext, seconds = 2): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * seconds))
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    let last = 0
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1
      // Soft pink/brown noise smoothing for warm natural texture.
      last = (last + 0.03 * white) / 1.03
      data[i] = last * 2.4
    }
    return buffer
  }

  private startScene(env: EnvironmentId): void {
    const ctx = this.ensureContext()
    if (!ctx || !this.master) return
    this.clearSources()
    this.currentEnv = env

    const noise = ctx.createBufferSource()
    noise.buffer = this.createNoiseBuffer(ctx, 3)
    noise.loop = true

    const filter = ctx.createBiquadFilter()
    const noiseGain = ctx.createGain()

    if (env === 'park-day') {
      // Soft lakeside breeze through park leaves
      filter.type = 'bandpass'
      filter.frequency.value = 520
      filter.Q.value = 0.6
      noiseGain.gain.value = 0.055
      this.chimeTimer = window.setInterval(() => {
        if (!this.active || !this.ctx || !this.master) return
        const now = this.ctx.currentTime
        const osc = this.ctx.createOscillator()
        const g = this.ctx.createGain()
        osc.type = 'sine'
        const base = 1320 + Math.random() * 440
        osc.frequency.setValueAtTime(base, now)
        osc.frequency.exponentialRampToValueAtTime(base * 1.18, now + 0.14)
        g.gain.setValueAtTime(0.0001, now)
        g.gain.linearRampToValueAtTime(0.014, now + 0.025)
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.24)
        osc.connect(g)
        g.connect(this.master)
        osc.start(now)
        osc.stop(now + 0.26)
      }, 4200)
    } else if (env === 'cafe-evening') {
      // Cozy Old Quarter café hum + subtle warm lo-fi chord drone
      filter.type = 'lowpass'
      filter.frequency.value = 380
      filter.Q.value = 0.5
      noiseGain.gain.value = 0.045

      const chordFreqs = [174.61, 220.0, 261.63, 329.63]
      for (const freq of chordFreqs) {
        const osc = ctx.createOscillator()
        const g = ctx.createGain()
        osc.type = 'sine'
        osc.frequency.value = freq
        g.gain.value = 0.009
        osc.connect(g)
        g.connect(this.master)
        osc.start()
        this.sourceNodes.push(osc, g)
      }
    } else {
      // Breezy Red River rooftop twilight wind + mellow twilight drone
      filter.type = 'bandpass'
      filter.frequency.value = 310
      filter.Q.value = 0.7
      noiseGain.gain.value = 0.065

      const padFreqs = [146.83, 220.0, 261.63]
      for (const freq of padFreqs) {
        const osc = ctx.createOscillator()
        const g = ctx.createGain()
        osc.type = 'triangle'
        osc.frequency.value = freq
        g.gain.value = 0.007
        osc.connect(g)
        g.connect(this.master)
        osc.start()
        this.sourceNodes.push(osc, g)
      }
    }

    noise.connect(filter)
    filter.connect(noiseGain)
    noiseGain.connect(this.master)
    noise.start()
    this.sourceNodes.push(noise, filter, noiseGain)
  }

  public sync(enabled: boolean, muted: boolean, env: EnvironmentId): void {
    const shouldPlay = enabled && !muted
    if (!shouldPlay) {
      this.active = false
      if (this.master && this.ctx) {
        const now = this.ctx.currentTime
        this.master.gain.cancelScheduledValues(now)
        this.master.gain.setTargetAtTime(0.0001, now, 0.12)
      }
      if (this.chimeTimer !== null) {
        window.clearInterval(this.chimeTimer)
        this.chimeTimer = null
      }
      return
    }

    const ctx = this.ensureContext()
    if (!ctx || !this.master) return
    this.active = true
    if (this.currentEnv !== env || this.sourceNodes.length === 0) {
      this.startScene(env)
    }
    const now = ctx.currentTime
    this.master.gain.cancelScheduledValues(now)
    this.master.gain.setTargetAtTime(0.75, now, 0.25)
  }

  public dispose(): void {
    this.active = false
    this.clearSources()
    if (this.ctx) {
      void this.ctx.close().catch(() => {})
      this.ctx = null
      this.master = null
    }
    this.currentEnv = null
  }
}
