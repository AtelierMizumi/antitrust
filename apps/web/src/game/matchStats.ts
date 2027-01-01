import type { Game, GameEvent, PlayerId } from '@antitrust/engine'

export interface PlayerMatchStats {
  rentCollected: number
  rentPaid: number
  highestSingleRentCollected: number
  propertiesBought: number
  auctionsWon: number
  buyoutsCompleted: number
  housesBuilt: number
  tradesCompleted: number
  jailVisits: number
  doublesRolled: number
  snakeEyesCount: number
  jackpotsWon: number
}

export interface MatchStats {
  players: Record<PlayerId, PlayerMatchStats>
  totalTurns: number
  totalRentVolume: number
  totalTrades: number
  totalAuctions: number
  totalBuyouts: number
}

export type MatchAwardKind =
  'rentMogul' | 'masterBuilder' | 'dealMaker' | 'jailbird' | 'luckyRoller' | 'buyoutShark'

export interface MatchAward {
  kind: MatchAwardKind
  playerId: PlayerId
  value: number
}

function emptyPlayerStats(): PlayerMatchStats {
  return {
    rentCollected: 0,
    rentPaid: 0,
    highestSingleRentCollected: 0,
    propertiesBought: 0,
    auctionsWon: 0,
    buyoutsCompleted: 0,
    housesBuilt: 0,
    tradesCompleted: 0,
    jailVisits: 0,
    doublesRolled: 0,
    snakeEyesCount: 0,
    jackpotsWon: 0,
  }
}

export function createMatchStats(playerIds: readonly PlayerId[]): MatchStats {
  const players: Record<PlayerId, PlayerMatchStats> = {}
  for (const id of playerIds) {
    players[id] = emptyPlayerStats()
  }
  return {
    players,
    totalTurns: 0,
    totalRentVolume: 0,
    totalTrades: 0,
    totalAuctions: 0,
    totalBuyouts: 0,
  }
}

export function recordMatchEvents(stats: MatchStats, events: readonly GameEvent[]): MatchStats {
  if (events.length === 0) return stats
  const players: Record<PlayerId, PlayerMatchStats> = {}
  for (const [k, v] of Object.entries(stats.players)) {
    players[Number(k)] = { ...v }
  }
  const ensure = (id: PlayerId): PlayerMatchStats => {
    if (!players[id]) players[id] = emptyPlayerStats()
    return players[id]
  }

  let totalTurns = stats.totalTurns
  let totalRentVolume = stats.totalRentVolume
  let totalTrades = stats.totalTrades
  let totalAuctions = stats.totalAuctions
  let totalBuyouts = stats.totalBuyouts

  for (const ev of events) {
    switch (ev.type) {
      case 'turnStarted':
        totalTurns = Math.max(totalTurns, ev.index + 1)
        break
      case 'diceRolled': {
        const s = ensure(ev.player)
        if (ev.doubles) s.doublesRolled += 1
        if (ev.dice[0] === 1 && ev.dice[1] === 1) s.snakeEyesCount += 1
        break
      }
      case 'bought':
        ensure(ev.player).propertiesBought += 1
        break
      case 'auctionWon':
        ensure(ev.player).auctionsWon += 1
        totalAuctions += 1
        break
      case 'boughtOut':
        ensure(ev.buyer).buyoutsCompleted += 1
        totalBuyouts += 1
        break
      case 'built':
        ensure(ev.player).housesBuilt += 1
        break
      case 'rentPaid': {
        const from = ensure(ev.from)
        const to = ensure(ev.to)
        from.rentPaid += ev.amount
        to.rentCollected += ev.amount
        if (ev.amount > to.highestSingleRentCollected) {
          to.highestSingleRentCollected = ev.amount
        }
        totalRentVolume += ev.amount
        break
      }
      case 'tradeAccepted':
        ensure(ev.from).tradesCompleted += 1
        ensure(ev.to).tradesCompleted += 1
        totalTrades += 1
        break
      case 'jailed':
        ensure(ev.player).jailVisits += 1
        break
      case 'cash':
        if (ev.reason === 'jackpot' && ev.amount > 0) {
          ensure(ev.player).jackpotsWon += 1
        }
        break
      default:
        break
    }
  }

  return { players, totalTurns, totalRentVolume, totalTrades, totalAuctions, totalBuyouts }
}

function pickLeader(
  game: Game,
  stats: MatchStats,
  selector: (s: PlayerMatchStats) => number,
): { playerId: PlayerId; value: number } | null {
  let bestId: PlayerId | null = null
  let bestVal = 0
  for (const p of game.state.players) {
    const s = stats.players[p.id]
    if (!s) continue
    const val = selector(s)
    if (val > bestVal || (val > 0 && val === bestVal && (bestId === null || p.id < bestId))) {
      bestId = p.id
      bestVal = val
    }
  }
  return bestId !== null && bestVal > 0 ? { playerId: bestId, value: bestVal } : null
}

export function deriveMatchAwards(game: Game, stats: MatchStats): MatchAward[] {
  const awards: MatchAward[] = []
  const rentMogul = pickLeader(game, stats, (s) => s.rentCollected)
  if (rentMogul) awards.push({ kind: 'rentMogul', ...rentMogul })

  const masterBuilder = pickLeader(game, stats, (s) => s.housesBuilt)
  if (masterBuilder) awards.push({ kind: 'masterBuilder', ...masterBuilder })

  const dealMaker = pickLeader(game, stats, (s) => s.tradesCompleted)
  if (dealMaker) awards.push({ kind: 'dealMaker', ...dealMaker })

  const jailbird = pickLeader(game, stats, (s) => s.jailVisits)
  if (jailbird) {
    awards.push({ kind: 'jailbird', ...jailbird })
  } else {
    const luckyRoller = pickLeader(game, stats, (s) => s.doublesRolled)
    if (luckyRoller) awards.push({ kind: 'luckyRoller', ...luckyRoller })
  }

  const buyoutShark = pickLeader(game, stats, (s) => s.buyoutsCompleted)
  if (buyoutShark) awards.push({ kind: 'buyoutShark', ...buyoutShark })

  return awards
}
