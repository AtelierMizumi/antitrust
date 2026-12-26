import type { GameEvent } from '@antitrust/engine'

export type SoundEffect =
  | 'click'
  | 'dice'
  | 'hop'
  | 'buy'
  | 'cash'
  | 'rent'
  | 'card'
  | 'jail'
  | 'gavel'
  | 'turn'
  | 'trade'
  | 'win'
  | 'bankrupt'

const PRIORITY: readonly SoundEffect[] = [
  'win',
  'bankrupt',
  'jail',
  'trade',
  'gavel',
  'buy',
  'rent',
  'card',
  'dice',
  'cash',
]

export function soundForEvents(events: readonly GameEvent[]): SoundEffect | null {
  const found = new Set<SoundEffect>()
  for (const ev of events) {
    switch (ev.type) {
      case 'gameEnded':
        found.add('win')
        break
      case 'bankrupt':
        found.add('bankrupt')
        break
      case 'jailed':
        found.add('jail')
        break
      case 'auctionStarted':
      case 'auctionWon':
        found.add('gavel')
        break
      case 'bought':
        found.add('buy')
        break
      case 'rentPaid':
        found.add('rent')
        break
      case 'cardDrawn':
      case 'tradeProposed':
      case 'tradeCountered':
        found.add('card')
        break
      case 'tradeAccepted':
        found.add('trade')
        break
      case 'diceRolled':
        found.add('dice')
        break
      case 'cash':
        if (ev.amount > 0) found.add('cash')
        break
      default:
        break
    }
  }

  for (const effect of PRIORITY) {
    if (found.has(effect)) return effect
  }
  return null
}

let cachedCtx: AudioContext | null = null

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const Ctor = window.AudioContext
  if (!Ctor) return null
  if (!cachedCtx) {
    cachedCtx = new Ctor()
  }
  if (cachedCtx.state === 'suspended') {
    void cachedCtx.resume().catch(() => {})
  }
  return cachedCtx
}

function tone(
  ctx: AudioContext,
  freq: number,
  endFreq: number,
  delay: number,
  duration: number,
  gainPeak: number,
  type: OscillatorType,
) {
  const now = ctx.currentTime + delay
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, now)
  if (endFreq !== freq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration)
  }
  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.linearRampToValueAtTime(gainPeak, now + 0.01)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
  osc.connect(gain)
  gain.connect(ctx.destination)
  osc.start(now)
  osc.stop(now + duration + 0.02)
}

/** Plays gentle wooden/marimba Web Audio foley when unmuted. */
export function playSound(effect: SoundEffect, muted: boolean): void {
  if (muted) return
  try {
    const ctx = getAudioContext()
    if (!ctx) return
    switch (effect) {
      case 'click':
        tone(ctx, 420, 260, 0, 0.045, 0.04, 'triangle')
        break
      case 'hop':
        tone(ctx, 290, 410, 0, 0.055, 0.025, 'triangle')
        break
      case 'dice':
        tone(ctx, 220, 150, 0, 0.06, 0.055, 'triangle')
        tone(ctx, 310, 190, 0.065, 0.065, 0.045, 'triangle')
        tone(ctx, 260, 170, 0.13, 0.07, 0.04, 'triangle')
        break
      case 'buy':
        tone(ctx, 440, 440, 0, 0.09, 0.05, 'triangle')
        tone(ctx, 660, 660, 0.07, 0.14, 0.055, 'sine')
        break
      case 'cash':
        tone(ctx, 587, 587, 0, 0.08, 0.045, 'sine')
        tone(ctx, 880, 880, 0.065, 0.12, 0.05, 'sine')
        break
      case 'rent':
        tone(ctx, 240, 140, 0, 0.14, 0.055, 'triangle')
        break
      case 'card':
        tone(ctx, 520, 780, 0, 0.08, 0.03, 'sine')
        break
      case 'gavel':
        tone(ctx, 180, 90, 0, 0.08, 0.07, 'square')
        tone(ctx, 210, 100, 0.11, 0.09, 0.06, 'triangle')
        break
      case 'turn':
        tone(ctx, 523, 523, 0, 0.09, 0.04, 'sine')
        tone(ctx, 698, 698, 0.085, 0.14, 0.045, 'sine')
        break
      case 'trade':
        tone(ctx, 494, 494, 0, 0.08, 0.045, 'triangle')
        tone(ctx, 659, 659, 0.075, 0.09, 0.05, 'sine')
        tone(ctx, 784, 784, 0.15, 0.14, 0.05, 'sine')
        break
      case 'jail':
        tone(ctx, 190, 110, 0, 0.18, 0.065, 'triangle')
        tone(ctx, 130, 80, 0.14, 0.22, 0.05, 'sawtooth')
        break
      case 'bankrupt':
        tone(ctx, 280, 210, 0, 0.16, 0.05, 'triangle')
        tone(ctx, 210, 140, 0.14, 0.2, 0.05, 'triangle')
        tone(ctx, 140, 85, 0.28, 0.28, 0.055, 'triangle')
        break
      case 'win':
        tone(ctx, 523, 523, 0, 0.12, 0.055, 'triangle')
        tone(ctx, 659, 659, 0.1, 0.12, 0.055, 'triangle')
        tone(ctx, 784, 784, 0.2, 0.16, 0.06, 'sine')
        tone(ctx, 1047, 1047, 0.32, 0.32, 0.065, 'sine')
        break
    }
  } catch {
    // Web Audio is optional and may be blocked before user interaction.
  }
}
