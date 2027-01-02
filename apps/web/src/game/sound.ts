import type { GameEvent } from '@antitrust/engine'
import { playClip, soundMode } from './audioBus'
import { IMPACT_TAKES, type Impact, type SoundEffect, stepDegree } from './synth'

export type { SoundEffect } from './synth'

const PRIORITY: readonly SoundEffect[] = [
  'win',
  'bankrupt',
  'jail',
  'free',
  'trade',
  'gavel',
  'buy',
  'debt',
  'rent',
  'build',
  'sell',
  'mortgage',
  'redeem',
  'card',
  'refuse',
  'bid',
  'dice',
  'salary',
  'cash',
]

export function soundForEvents(
  events: readonly GameEvent[],
  auctionStyle: 'sealed' | 'live' = 'sealed',
): SoundEffect | null {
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
      case 'boughtOut':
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
        if (ev.amount > 0) found.add(ev.reason === 'jackpot' ? 'salary' : 'cash')
        break
      case 'jailReleased':
        found.add('free')
        break
      case 'built':
        found.add('build')
        break
      case 'soldHouses':
        found.add('sell')
        break
      case 'mortgaged':
        found.add('mortgage')
        break
      case 'unmortgaged':
        found.add('redeem')
        break
      case 'debt':
        found.add('debt')
        break
      // Sealed auction: a bid and a pass must sound the same. On the live floor leaving is silent.
      case 'bid':
        if (ev.amount !== 'pass' || auctionStyle === 'sealed') found.add('bid')
        break
      case 'tradeRejected':
      case 'tradeCancelled':
        found.add('refuse')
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

export function playSound(effect: SoundEffect, muted: boolean, pan = 0): void {
  if (muted) return
  playClip({ kind: 'fx', fx: effect, mode: soundMode() }, { pan })
}

let take = 0

/** Contact sounds scaled by how hard the hit was, so audio follows the physics. */
export function playImpact(kind: Impact, strength: number, muted: boolean, pan = 0): void {
  if (muted) return
  const s = Math.max(0.08, Math.min(1, strength))
  take = (take + 1) % IMPACT_TAKES
  playClip(
    { kind: 'hit', hit: kind, take },
    { gain: s * (kind === 'coin' ? 0.16 : 0.6), pan, rate: 0.94 + s * 0.1 },
  )
}

/** A pawn touches down and the tile under it sounds its note. */
export function playStep(
  tile: number,
  tileCount: number,
  strength: number,
  muted: boolean,
  pan = 0,
): void {
  if (muted) return
  const degree = stepDegree(tile, tileCount)
  playClip({ kind: 'step', degree, mode: soundMode() }, { gain: 0.25 + strength * 0.4, pan })
}
