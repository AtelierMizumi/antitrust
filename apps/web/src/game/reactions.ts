import type { GameEvent, PlayerId } from '@antitrust/engine'

export type ReactionKind =
  'ouch' | 'celebrate' | 'jail' | 'free' | 'bankrupt' | 'jackpot' | 'crown' | 'wave' | 'gg'

export interface SeatReaction {
  id: string
  player: PlayerId
  kind: ReactionKind
  amount?: number
}

export function extractReactions(events: readonly GameEvent[], seqStart: number): SeatReaction[] {
  const out: SeatReaction[] = []
  let seq = seqStart
  const push = (reaction: Omit<SeatReaction, 'id'>) => {
    out.push({ id: `r-${seq}`, ...reaction })
    seq += 1
  }

  for (const ev of events) {
    switch (ev.type) {
      case 'rentPaid':
        if (ev.amount >= 50) {
          push({ player: ev.from, kind: 'ouch', amount: ev.amount })
        }
        if (ev.amount >= 100) {
          push({ player: ev.to, kind: 'celebrate', amount: ev.amount })
        }
        break
      case 'bankrupt':
        push({ player: ev.player, kind: 'bankrupt' })
        break
      case 'jailed':
        push({ player: ev.player, kind: 'jail' })
        break
      case 'jailReleased':
        push({ player: ev.player, kind: 'free' })
        break
      case 'cash':
        if (ev.reason === 'jackpot' && ev.amount > 0) {
          push({ player: ev.player, kind: 'jackpot', amount: ev.amount })
        } else if (ev.reason === 'bonus' && ev.amount > 0) {
          push({ player: ev.player, kind: 'celebrate', amount: ev.amount })
        }
        break
      case 'auctionWon':
        push({ player: ev.player, kind: 'celebrate', amount: ev.amount })
        break
      case 'boughtOut':
        push({ player: ev.buyer, kind: 'celebrate', amount: ev.price })
        push({ player: ev.seller, kind: 'ouch', amount: ev.price })
        break
      case 'tradeAccepted':
        push({ player: ev.from, kind: 'celebrate' })
        push({ player: ev.to, kind: 'celebrate' })
        break
      case 'gameEnded':
        push({ player: ev.winner, kind: 'crown' })
        break
      default:
        break
    }
  }

  return out
}

function eventPriority(ev: GameEvent): number {
  switch (ev.type) {
    case 'gameEnded':
    case 'bankrupt':
      return 4
    case 'auctionWon':
    case 'boughtOut':
    case 'tradeAccepted':
    case 'rentPaid':
    case 'jailed':
    case 'jailReleased':
      return 3
    case 'bought':
    case 'tradeProposed':
    case 'tradeCountered':
    case 'tradeRejected':
    case 'tradeCancelled':
    case 'cardDrawn':
    case 'built':
    case 'soldHouses':
    case 'mortgaged':
    case 'unmortgaged':
      return 2
    case 'diceRolled':
    case 'debt':
    case 'debtPaid':
    case 'cash':
      return 1
    case 'auctionEnded':
      return ev.winner === null ? 1 : -1
    default:
      return 0
  }
}

/**
 * Returns the index of the highest-signal event in `events` for the compact
 * center banner, or -1 if none of the events are displayable.
 */
export function pickHeadlineIndex(events: readonly GameEvent[]): number {
  let bestIdx = -1
  let bestPriority = -1

  for (let i = 0; i < events.length; i += 1) {
    const ev = events[i]
    if (!ev) continue
    const priority = eventPriority(ev)
    if (priority < 0) continue
    if (priority >= bestPriority) {
      bestPriority = priority
      bestIdx = i
    }
  }

  return bestIdx
}
