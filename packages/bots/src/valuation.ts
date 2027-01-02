import {
  type Command,
  type Game,
  LIVE_BID_STEPS,
  type Pending,
  type PlayerId,
  type TileIndex,
  tradableTiles,
} from '@antitrust/engine'
import {
  boardStage,
  computeSafetyReserve,
  deterministicUnit,
  estimateTileRent,
  expectedRentAhead,
  groupOwnership,
  groupTiles,
  houseRefund,
  isBuyable,
  mortgageValue,
  ownsWholeGroup,
  unmortgageCost,
} from './economy'
import { type BotDifficulty, PROFILES } from './types'

type AuctionPending = Extract<Pending, { kind: 'auction' }>
type TradePending = Extract<Pending, { kind: 'trade' }>

function propertyQualityMultiplier(tile: {
  kind: 'property'
  price: number
  houseCost: number
  rent: readonly [number, number, number, number, number, number]
}): number {
  // Derive ROI from the tile's own numbers (zero hardcoded board indices).
  const investTo3 = tile.price + 3 * tile.houseCost
  if (investTo3 <= 0) return 1
  const roi3 = tile.rent[3] / investTo3
  // Classic sweet-spot streets (e.g. Ba Đình / Hai Bà Trưng / Hoàn Kiếm) score ~0.55–0.75.
  const bonus = Math.max(-0.08, Math.min(0.18, (roi3 - 0.5) * 0.45))
  return 1 + bonus
}

function isStrategicPriority(
  game: Game,
  player: PlayerId,
  tileIndex: TileIndex,
): {
  completesOwn: boolean
  blocksOpp: boolean
} {
  const tile = game.board.tiles[tileIndex]
  if (!tile || !isBuyable(tile) || tile.kind !== 'property') {
    return { completesOwn: false, blocksOpp: false }
  }
  const own = groupOwnership(game.board, game.state, player, tile.group)
  return {
    completesOwn: own.playerNeedsOne,
    blocksOpp: own.opponentNeedsOne,
  }
}

/**
 * Estimates strategic value of acquiring `tileIndex` for `player`.
 * Uses exact board data, group ownership, opponent monopoly threats, and 3-house ROI.
 */
export function evaluateTileValue(
  game: Game,
  player: PlayerId,
  tileIndex: TileIndex,
  difficulty: BotDifficulty,
): number {
  const tile = game.board.tiles[tileIndex]
  if (!tile || !isBuyable(tile)) return 0

  const profile = PROFILES[difficulty]
  const base = tile.price
  let multiplier = 1

  if (tile.kind === 'property') {
    const own = groupOwnership(game.board, game.state, player, tile.group)
    multiplier = propertyQualityMultiplier(tile)

    if (own.playerNeedsOne) {
      multiplier += profile.completeGroupBonus
    } else if (own.mine > 0 && own.opponents.size === 0) {
      multiplier += profile.partialGroupBonus * own.mine
    }

    if (own.opponentNeedsOne) {
      multiplier += profile.blockGroupBonus
    } else if (own.multiOpponentSplit && own.mine === 0) {
      multiplier *= profile.contestedDiscount
    } else if (own.contested && !own.playerNeedsOne && !own.opponentNeedsOne) {
      multiplier *= profile.contestedDiscount
    }
  } else if (tile.kind === 'rail') {
    const own = groupOwnership(game.board, game.state, player, tile.group)
    // Rails scale quadratically in classic rent ladders (25, 50, 100, 200).
    const railScale = [0.95, 1.18, 1.48, 1.85]
    multiplier = railScale[Math.min(own.mine, 3)] ?? 1.85
    if (own.opponentNeedsOne) multiplier += profile.blockGroupBonus * 0.45
  } else {
    // Utilities: mild value solo, stronger when completing pair.
    const own = groupOwnership(game.board, game.state, player, tile.group)
    multiplier = own.mine >= 1 ? 1.12 : 0.72
  }

  if (profile.noiseAmplitude > 0) {
    const jitter = deterministicUnit(game.state.seq, player, tileIndex, game.state.epoch)
    multiplier *= 1 + jitter * profile.noiseAmplitude
  }

  return Math.max(1, Math.round(base * multiplier))
}

export function chooseBuyOrDecline(
  game: Game,
  player: PlayerId,
  tileIndex: TileIndex,
  price: number,
  difficulty: BotDifficulty,
): Command {
  const p = game.state.players[player]
  if (!p || p.cash < price) return { type: 'decline', player }

  const profile = PROFILES[difficulty]
  const value = evaluateTileValue(game, player, tileIndex, difficulty)
  const reserve = computeSafetyReserve(game, player, difficulty)
  const { completesOwn, blocksOpp } = isStrategicPriority(game, player, tileIndex)
  const isCritical = completesOwn || blocksOpp

  // Hard bot declines non-critical tiles to win them cheaper at auction when no opponent can compete.
  if (profile.useBargainDecline && game.state.settings.auction && !isCritical) {
    const bargainCeiling = Math.floor(price * 0.65)
    const maxOpponentCash = game.state.players
      .filter((o) => o.id !== player && o.status === 'active')
      .reduce((max, o) => Math.max(max, o.cash), 0)
    if (maxOpponentCash < bargainCeiling) {
      return { type: 'decline', player }
    }
  }

  // Completing own monopoly or blocking an opponent's justifies dipping into safety reserve.
  let effectiveReserve = reserve
  if (isCritical && difficulty !== 'easy') {
    const expRent = expectedRentAhead(game, player)
    effectiveReserve =
      difficulty === 'hard' ? Math.round(expRent * 0.2) : Math.round(reserve * 0.35)
  }

  const cashAfter = p.cash - price
  if (cashAfter >= effectiveReserve && value >= price * profile.buyRatio) {
    return { type: 'buy', player }
  }

  // In auction-off games, grab any affordable uncontested/partial property early with lower buffer.
  if (
    !game.state.settings.auction &&
    cashAfter >= Math.round(effectiveReserve * 0.6) &&
    value >= price
  ) {
    return { type: 'buy', player }
  }

  return { type: 'decline', player }
}

export function chooseBuyoutOrDecline(
  game: Game,
  player: PlayerId,
  owner: PlayerId,
  tileIndex: TileIndex,
  price: number,
  difficulty: BotDifficulty,
): Command {
  const p = game.state.players[player]
  if (!p || p.cash < price) return { type: 'declineBuyout', player }

  const tile = game.board.tiles[tileIndex]
  const st = game.state.tiles[tileIndex]
  if (!tile || !st || !isBuyable(tile)) return { type: 'declineBuyout', player }

  const houseEquity = tile.kind === 'property' ? st.houses * tile.houseCost : 0
  const own =
    tile.kind === 'property' ? groupOwnership(game.board, game.state, player, tile.group) : null
  const completesOwn = Boolean(own && own.size >= 2 && own.mine === own.size - 1)
  const blocksOpp = Boolean(
    own && own.size >= 2 && (own.opponents.get(owner) ?? 0) === own.size - 1,
  )
  const breaksOppMonopoly =
    tile.kind === 'property' && ownsWholeGroup(game.board, game.state, owner, tile.group)
  const isCritical = completesOwn || blocksOpp || breaksOppMonopoly
  const baseValue = evaluateTileValue(game, player, tileIndex, difficulty) + houseEquity
  const value = completesOwn ? Math.round(baseValue * 1.6) : baseValue

  const reserve = computeSafetyReserve(game, player, difficulty)
  const effectiveReserve =
    isCritical && difficulty !== 'easy'
      ? Math.round(expectedRentAhead(game, player) * (difficulty === 'hard' ? 0.25 : 0.45))
      : reserve

  const cashAfter = p.cash - price
  if (cashAfter < effectiveReserve) {
    return { type: 'declineBuyout', player }
  }

  if (
    isCritical &&
    (difficulty === 'hard' || cashAfter >= reserve || value >= Math.floor(price * 0.85))
  ) {
    return { type: 'buyout', player }
  }

  if (value >= Math.floor(price * 0.95) && cashAfter >= Math.round(reserve * 1.25)) {
    return { type: 'buyout', player }
  }

  return { type: 'declineBuyout', player }
}

/** The most `player` would pay for a tile at auction. */
function auctionLimit(
  game: Game,
  player: PlayerId,
  tile: TileIndex,
  difficulty: BotDifficulty,
): { value: number; isCritical: boolean; limit: number } {
  const cash = game.state.players[player]?.cash ?? 0
  const value = evaluateTileValue(game, player, tile, difficulty)
  const reserve = computeSafetyReserve(game, player, difficulty)
  const { completesOwn, blocksOpp } = isStrategicPriority(game, player, tile)
  const isCritical = completesOwn || blocksOpp
  const auctionReserve =
    isCritical && difficulty !== 'easy'
      ? Math.round(expectedRentAhead(game, player) * (difficulty === 'hard' ? 0.15 : 0.35))
      : Math.round(reserve * (difficulty === 'easy' ? 0.9 : 0.55))
  const valuationCap = Math.floor(
    value * (isCritical && difficulty === 'hard' ? 1.0 : PROFILES[difficulty].auctionAggression),
  )
  const limit = Math.min(cash, Math.max(0, Math.min(cash - auctionReserve, valuationCap)))
  return { value, isCritical, limit }
}

/** One raise on the live floor: big jumps while the price is low, small ones near the limit. */
export function chooseLiveBid(
  game: Game,
  player: PlayerId,
  auction: Extract<Pending, { kind: 'liveAuction' }>,
  difficulty: BotDifficulty,
): Command {
  const room = auctionLimit(game, player, auction.tile, difficulty).limit - auction.highBid
  const [small, medium, large] = LIVE_BID_STEPS
  if (room < small) return { type: 'pass', player }
  // Hard bots give less away; leaping is for when it still leaves plenty of room.
  const leap = difficulty === 'hard' ? large * 3 : large * 1.6
  const step = room >= leap ? large : room >= medium ? medium : small
  return { type: 'bid', player, amount: auction.highBid + step }
}

export function chooseAuctionBid(
  game: Game,
  player: PlayerId,
  auction: AuctionPending,
  difficulty: BotDifficulty,
): Command {
  const p = game.state.players[player]
  if (!p || p.cash < auction.minBid) return { type: 'pass', player }

  const profile = PROFILES[difficulty]
  const {
    value,
    isCritical,
    limit: maxWilling,
  } = auctionLimit(game, player, auction.tile, difficulty)

  const otherEligible = auction.eligible
    .filter((id) => id !== player)
    .map((id) => game.state.players[id])
    .filter((o): o is NonNullable<typeof o> =>
      Boolean(o && o.status === 'active' && o.cash >= auction.minBid),
    )

  // No opponent can even place minBid: take it for minBid!
  if (otherEligible.length === 0) {
    return { type: 'bid', player, amount: auction.minBid }
  }

  if (maxWilling < auction.minBid) {
    return { type: 'pass', player }
  }

  // Easy bot bids a simple fraction of its willingness without opponent cash/tie-break awareness.
  if (difficulty === 'easy') {
    const simpleBid = Math.max(
      auction.minBid,
      Math.min(maxWilling, Math.floor(value * profile.auctionAggression)),
    )
    return { type: 'bid', player, amount: Math.floor(simpleBid) }
  }

  // Evaluate opponents' maximum cash ceiling and estimated bids (respecting engine's lowest-id tie break).
  let maxOppCash = 0
  let highestRequiredToBeat = auction.minBid
  let anyLowerIdAtMaxCash = false

  for (const opp of otherEligible) {
    if (opp.cash > maxOppCash) {
      maxOppCash = opp.cash
      anyLowerIdAtMaxCash = opp.id < player
    } else if (opp.cash === maxOppCash && opp.id < player) {
      anyLowerIdAtMaxCash = true
    }
    const oppValue = evaluateTileValue(game, opp.id, auction.tile, 'normal')
    const oppBidEst = Math.min(opp.cash, Math.floor(oppValue * 0.86))
    const required = opp.id < player ? oppBidEst + 1 : oppBidEst
    if (required > highestRequiredToBeat) highestRequiredToBeat = required
  }

  const cashCap = anyLowerIdAtMaxCash ? maxOppCash + 1 : maxOppCash
  let bid = Math.min(maxWilling, cashCap, Math.max(auction.minBid, highestRequiredToBeat))

  // On hard, make sure critical auctions stay competitive near cashCap when affordable.
  if (isCritical && difficulty === 'hard') {
    const target = Math.min(maxWilling, cashCap)
    bid = Math.max(bid, Math.min(target, highestRequiredToBeat))
  }

  bid = Math.floor(Math.max(auction.minBid, Math.min(p.cash, bid)))
  if (bid < auction.minBid) return { type: 'pass', player }
  return { type: 'bid', player, amount: bid }
}

export function chooseJailAction(
  game: Game,
  player: PlayerId,
  legal: readonly Command[],
  difficulty: BotDifficulty,
): Command | null {
  const p = game.state.players[player]
  if (!p || legal.length === 0) return null

  const has = (type: Command['type']) => legal.find((m) => m.type === type)
  const useCard = has('useJailCard')
  const payFine = has('payJailFine')
  const roll = has('roll')

  const profile = PROFILES[difficulty]
  const stage = boardStage(game, player)
  const goSalary = game.state.settings.goSalary
  const dangerHigh =
    stage.opponentDevelopedGroups > 0 ||
    stage.opponentMaxRent >= Math.round(goSalary * 1.5) ||
    stage.ownedFraction >= 0.7

  const maxAttempts = game.state.settings.maxJailTurns
  let ownsHighValueAssets = false
  if (game.state.settings.noRentInJail) {
    let unmortgagedCount = 0
    for (const [idx, tile] of game.board.tiles.entries()) {
      const st = game.state.tiles[idx]
      if (!st || st.owner !== player || !isBuyable(tile) || st.mortgaged) continue
      unmortgagedCount += 1
      if (tile.kind === 'property' && st.houses > 0) {
        ownsHighValueAssets = true
        break
      }
      if (tile.kind === 'property' && ownsWholeGroup(game.board, game.state, player, tile.group)) {
        ownsHighValueAssets = true
        break
      }
    }
    if (unmortgagedCount >= 3) ownsHighValueAssets = true
  }

  if (profile.lateJailShelter && dangerHigh && !ownsHighValueAssets) {
    // Shelter in jail instead of paying to step on hotels until the final attempt.
    if (p.jailAttempts < maxAttempts - 1 && roll) return roll
    // On the last attempt, use jail card to avoid paying the forced fine.
    if (useCard) return useCard
    if (roll) return roll
    return payFine ?? legal[0] ?? null
  }

  // Early game: get out and buy unowned properties ASAP.
  if (useCard) return useCard
  const fine = game.state.settings.jailFine
  const fineReserve = difficulty === 'easy' ? fine * 2 : Math.max(fine, Math.round(goSalary * 0.25))
  if (payFine && p.cash - fine >= fineReserve) return payFine
  if (roll) return roll
  return payFine ?? legal[0] ?? null
}

function buildMarginalScore(game: Game, tileIndex: TileIndex): number {
  const tile = game.board.tiles[tileIndex]
  const st = game.state.tiles[tileIndex]
  if (!tile || !st || tile.kind !== 'property' || st.houses >= 5) return -1

  const before = estimateTileRent(game.board, game.state, tileIndex, st.houses)
  const after = estimateTileRent(game.board, game.state, tileIndex, st.houses + 1)
  const marginal = after - before
  let roi = marginal / tile.houseCost

  // Strongly favor advancing toward the classic 3-house rent spike sweet spot.
  if (st.houses < 3) {
    roi *= 1.18
  } else if (st.houses === 4) {
    roi *= 0.92
  }
  return roi
}

export function chooseManageAction(
  game: Game,
  player: PlayerId,
  legal: readonly Command[],
  difficulty: BotDifficulty,
): Command {
  const p = game.state.players[player]
  if (!p) return { type: 'endTurn', player }

  const profile = PROFILES[difficulty]
  const reserve = computeSafetyReserve(game, player, difficulty)
  const buildReserve = Math.round(reserve * profile.buildReserveMultiplier)

  // Priority 1: unmortgage tiles in completed monopolies so the group can earn double rent & build.
  const unmortgages = legal.filter(
    (m): m is Extract<Command, { type: 'unmortgage' }> => m.type === 'unmortgage',
  )
  const monopolyUnmortgages = unmortgages.filter((cmd) => {
    const tile = game.board.tiles[cmd.tile]
    return Boolean(
      tile && isBuyable(tile) && ownsWholeGroup(game.board, game.state, player, tile.group),
    )
  })
  if (monopolyUnmortgages.length > 0) {
    let best: Extract<Command, { type: 'unmortgage' }> | null = null
    let bestCost = Number.POSITIVE_INFINITY
    for (const cmd of monopolyUnmortgages) {
      const tile = game.board.tiles[cmd.tile]
      if (!tile || !isBuyable(tile)) continue
      const cost = unmortgageCost(tile.price, game.state.settings.mortgageFee)
      if (p.cash - cost >= Math.round(reserve * 0.6) && cost < bestCost) {
        best = cmd
        bestCost = cost
      }
    }
    if (best) return best
  }

  // Priority 2: build on the highest marginal rent-per-dollar ROI tile above buildReserve.
  const builds = legal.filter((m): m is Extract<Command, { type: 'build' }> => m.type === 'build')
  if (builds.length > 0) {
    let bestCmd: Extract<Command, { type: 'build' }> | null = null
    let bestScore = Number.NEGATIVE_INFINITY

    for (const cmd of builds) {
      const tile = game.board.tiles[cmd.tile]
      if (tile?.kind !== 'property') continue
      if (p.cash - tile.houseCost < buildReserve) continue
      const score = buildMarginalScore(game, cmd.tile)
      if (score > bestScore) {
        bestScore = score
        bestCmd = cmd
      }
    }
    if (bestCmd) return bestCmd
  }

  // Priority 3: unmortgage other worthwhile tiles when sitting on comfortable excess cash.
  if (unmortgages.length > 0) {
    let best: Extract<Command, { type: 'unmortgage' }> | null = null
    let bestValue = -1
    for (const cmd of unmortgages) {
      const tile = game.board.tiles[cmd.tile]
      if (!tile || !isBuyable(tile)) continue
      const cost = unmortgageCost(tile.price, game.state.settings.mortgageFee)
      if (p.cash - cost >= Math.round(reserve * 1.25)) {
        const val = evaluateTileValue(game, player, cmd.tile, difficulty)
        if (val > bestValue) {
          bestValue = val
          best = cmd
        }
      }
    }
    if (best) return best
  }

  // Proactive trade offer (at most once per turn via turnTrades) to complete a color group.
  const proposal = chooseTradeProposal(game, player, difficulty)
  if (proposal) return proposal

  // Never mortgage or sellHouses during manage to guarantee monotonic cash spend & zero oscillation.
  return { type: 'endTurn', player }
}

function mortgagePriority(game: Game, player: PlayerId, tileIndex: TileIndex): number {
  const tile = game.board.tiles[tileIndex]
  if (!tile || !isBuyable(tile)) return 100
  const own = groupOwnership(game.board, game.state, player, tile.group)

  if (tile.kind === 'utility') return own.mine >= 2 ? 25 : 15
  if (tile.kind === 'rail') return 20 + own.mine * 15
  // Dead / split street with no monopoly threat is cheapest to mortgage first.
  if (own.contested && !own.opponentNeedsOne) return 5
  if (own.mine === 1 && own.size > 1 && !own.opponentNeedsOne) return 10
  if (
    own.mine > 0 &&
    own.opponents.size === 0 &&
    !ownsWholeGroup(game.board, game.state, player, tile.group)
  ) {
    return 40
  }
  if (own.opponentNeedsOne) return 60
  if (ownsWholeGroup(game.board, game.state, player, tile.group)) return 80
  return 50
}

function sellLossPerRefund(game: Game, tileIndex: TileIndex): number {
  const tile = game.board.tiles[tileIndex]
  const st = game.state.tiles[tileIndex]
  if (!tile || !st || tile.kind !== 'property' || st.houses <= 0) return Number.POSITIVE_INFINITY
  const before = estimateTileRent(game.board, game.state, tileIndex, st.houses)
  const after = estimateTileRent(game.board, game.state, tileIndex, st.houses - 1)
  const refund = houseRefund(tile.houseCost)
  if (refund <= 0) return Number.POSITIVE_INFINITY
  return (before - after) / refund
}

export function chooseDebtAction(
  game: Game,
  player: PlayerId,
  debtAmount: number,
  legal: readonly Command[],
  difficulty: BotDifficulty,
): Command {
  const p = game.state.players[player]
  if (!p) return { type: 'bankrupt', player }

  if (p.cash >= debtAmount && legal.some((m) => m.type === 'payDebt')) {
    return { type: 'payDebt', player }
  }

  const mortgages = legal.filter(
    (m): m is Extract<Command, { type: 'mortgage' }> => m.type === 'mortgage',
  )
  const sells = legal.filter(
    (m): m is Extract<Command, { type: 'sellHouses' }> => m.type === 'sellHouses',
  )

  const profile = PROFILES[difficulty]
  if (!profile.smartLiquidation) {
    // Easy bot liquidates naively: sells houses first, then mortgages in tile order.
    if (sells[0]) return sells[0]
    if (mortgages[0]) return mortgages[0]
    return { type: 'bankrupt', player }
  }

  const shortfall = Math.max(0, debtAmount - p.cash)

  // Prefer mortgaging non-essential tiles before losing 50% on houses.
  if (mortgages.length > 0) {
    const sorted = [...mortgages].sort((a, b) => {
      const pa = mortgagePriority(game, player, a.tile)
      const pb = mortgagePriority(game, player, b.tile)
      if (pa !== pb) return pa - pb

      const ta = game.board.tiles[a.tile]
      const tb = game.board.tiles[b.tile]
      const va = ta && isBuyable(ta) ? mortgageValue(ta.price) : 0
      const vb = tb && isBuyable(tb) ? mortgageValue(tb.price) : 0

      // Prefer the smallest mortgage that covers the shortfall cleanly; otherwise the largest one.
      const aCovers = va >= shortfall
      const bCovers = vb >= shortfall
      if (aCovers !== bCovers) return aCovers ? -1 : 1
      return aCovers ? va - vb : vb - va
    })
    const best = sorted[0]
    if (best) return best
  }

  // Otherwise sell houses from the group losing the least rent per refund dollar.
  if (sells.length > 0) {
    const sorted = [...sells].sort((a, b) => {
      const la = sellLossPerRefund(game, a.tile)
      const lb = sellLossPerRefund(game, b.tile)
      if (la !== lb) return la - lb
      // Tie-break by lower group size (fewer houses to rebuild later) then tile index.
      const ta = game.board.tiles[a.tile]
      const tb = game.board.tiles[b.tile]
      const ga = ta?.kind === 'property' ? groupTiles(game.board, ta.group).length : 0
      const gb = tb?.kind === 'property' ? groupTiles(game.board, tb.group).length : 0
      if (ga !== gb) return ga - gb
      return a.tile - b.tile
    })
    const best = sorted[0]
    if (best) return best
  }

  return { type: 'bankrupt', player }
}

function completesGroupAfterGain(
  game: Game,
  player: PlayerId,
  gainedTiles: readonly TileIndex[],
  lostTiles: readonly TileIndex[],
): Set<string> {
  const gained = new Set(gainedTiles)
  const lost = new Set(lostTiles)
  const completed = new Set<string>()
  for (const tileIndex of gainedTiles) {
    const tile = game.board.tiles[tileIndex]
    if (tile?.kind !== 'property') continue
    const indices = groupTiles(game.board, tile.group)
    if (indices.length < 2) continue
    const alreadyOwnedAll = indices.every((i) => game.state.tiles[i]?.owner === player)
    const willOwnAll = indices.every((i) => {
      if (gained.has(i)) return true
      if (lost.has(i)) return false
      return game.state.tiles[i]?.owner === player
    })
    if (willOwnAll && !alreadyOwnedAll) {
      completed.add(tile.group)
    }
  }
  return completed
}

function breaksOwnGroupAfterLoss(
  game: Game,
  player: PlayerId,
  lostTiles: readonly TileIndex[],
): number {
  const broken = new Set<string>()
  for (const tileIndex of lostTiles) {
    const tile = game.board.tiles[tileIndex]
    if (tile?.kind !== 'property') continue
    if (ownsWholeGroup(game.board, game.state, player, tile.group)) {
      broken.add(tile.group)
    }
  }
  return broken.size
}

function evaluateBundleTiles(
  game: Game,
  evaluator: PlayerId,
  tiles: readonly TileIndex[],
  difficulty: BotDifficulty,
): number {
  let total = 0
  for (const idx of tiles) {
    const tile = game.board.tiles[idx]
    const st = game.state.tiles[idx]
    if (!tile || !isBuyable(tile)) continue
    let val = evaluateTileValue(game, evaluator, idx, difficulty)
    if (st?.mortgaged) {
      // Recipient takes on the unmortgage debt burden to activate the tile.
      val = Math.max(
        Math.round(tile.price * 0.2),
        val - unmortgageCost(tile.price, game.state.settings.mortgageFee),
      )
    }
    total += val
  }
  return total
}

/**
 * Evaluates an incoming player-to-player trade offer for the bot recipient.
 * Returns a strictly legal `acceptTrade` or `rejectTrade` command.
 */
export function chooseTradeResponse(
  game: Game,
  player: PlayerId,
  trade: TradePending,
  difficulty: BotDifficulty,
): Command {
  const bot = game.state.players[player]
  if (!bot || trade.to !== player) {
    return { type: 'rejectTrade', player, tradeId: trade.id }
  }

  const acceptMultiplier = difficulty === 'easy' ? 0.85 : difficulty === 'normal' ? 1.02 : 1.12
  const jailCardVal = Math.max(25, Math.round(game.state.settings.jailFine * 0.85))
  const reserve = computeSafetyReserve(game, player, difficulty)

  const botCompletes = completesGroupAfterGain(game, player, trade.offer.tiles, trade.request.tiles)
  const proposerCompletes = completesGroupAfterGain(
    game,
    trade.from,
    trade.request.tiles,
    trade.offer.tiles,
  )
  const brokenMonopolies = breaksOwnGroupAfterLoss(game, player, trade.request.tiles)

  const netCashOut = trade.request.cash - trade.offer.cash
  // Protect liquidity unless the trade completes a color monopoly for the bot.
  if (difficulty !== 'easy' && netCashOut > 0 && botCompletes.size === 0) {
    const minCashAfter =
      difficulty === 'hard' ? Math.round(reserve * 0.85) : Math.round(reserve * 0.65)
    if (bot.cash - netCashOut < minCashAfter) {
      return { type: 'rejectTrade', player, tradeId: trade.id }
    }
  }

  let receivedValue =
    trade.offer.cash +
    trade.offer.jailCards * jailCardVal +
    evaluateBundleTiles(game, player, trade.offer.tiles, difficulty)

  let givenValue =
    trade.request.cash +
    trade.request.jailCards * jailCardVal +
    evaluateBundleTiles(game, player, trade.request.tiles, difficulty)

  // Bonus for completing our own color group(s).
  if (botCompletes.size > 0) {
    receivedValue +=
      botCompletes.size *
      Math.round(
        game.state.settings.goSalary *
          (difficulty === 'hard' ? 1.45 : difficulty === 'normal' ? 1.25 : 0.7),
      )
  }

  // Penalty for breaking our own completed monopoly.
  if (brokenMonopolies > 0) {
    givenValue +=
      brokenMonopolies *
      Math.round(
        game.state.settings.goSalary *
          (difficulty === 'hard' ? 1.8 : difficulty === 'normal' ? 1.4 : 0.6),
      )
  }

  // Surcharge for handing the proposer a full monopoly when we don't also get one.
  if (proposerCompletes.size > 0 && botCompletes.size === 0) {
    const monopolySurcharge =
      difficulty === 'hard'
        ? Math.round(game.state.settings.goSalary * 1.9)
        : difficulty === 'normal'
          ? Math.round(game.state.settings.goSalary * 1.15)
          : Math.round(game.state.settings.goSalary * 0.1)
    givenValue += proposerCompletes.size * monopolySurcharge
  }

  const accept = receivedValue >= givenValue * acceptMultiplier
  if (accept) {
    return { type: 'acceptTrade', player, tradeId: trade.id }
  }

  // Smart counter-offer on near-miss trades when our monopoly stays intact and chain is short.
  const proposer = game.state.players[trade.from]
  const turnTrades = game.state.turnTrades ?? 0
  // When the bot opened the talks it owes one real answer to a counter-offer: its best price.
  const ownTalks = game.state.turn.player === player
  if (
    difficulty !== 'easy' &&
    brokenMonopolies === 0 &&
    turnTrades < (ownTalks ? 3 : 2) &&
    proposer?.status === 'active' &&
    receivedValue >= givenValue * (ownTalks ? 0.3 : 0.62)
  ) {
    const rawGap = Math.ceil(givenValue * acceptMultiplier - receivedValue)
    const roundedGap = Math.max(10, Math.ceil(rawGap / 10) * 10)
    // Close the gap by paying less first, and ask for more only for what is left.
    const payLess = Math.min(roundedGap, trade.request.cash)
    const nextRequestCash = trade.offer.cash + roundedGap - payLess
    const sensible = roundedGap <= Math.round(givenValue * (ownTalks ? 0.7 : 0.65))
    if (nextRequestCash <= proposer.cash && sensible) {
      return {
        type: 'counterTrade',
        player,
        tradeId: trade.id,
        offer: {
          cash: trade.request.cash - payLess,
          tiles: [...trade.request.tiles],
          jailCards: trade.request.jailCards,
        },
        request: {
          cash: nextRequestCash,
          tiles: [...trade.offer.tiles],
          jailCards: trade.offer.jailCards,
        },
      }
    }
  }

  return { type: 'rejectTrade', player, tradeId: trade.id }
}

const MAX_REFUSALS = 2
const RETRY_AFTER_ROUNDS = 4
const RETRY_SWEETENER = 1.3

/**
 * Looks for one fair, strictly legal trade proposal that completes a color
 * group for `player`. At most one per turn, and a refusal is remembered: the bot
 * comes back once, rounds later and with a better price, then drops the matter.
 */
export function chooseTradeProposal(
  game: Game,
  player: PlayerId,
  difficulty: BotDifficulty,
): Command | null {
  if (!game.state.settings.allowTrading) return null
  if (difficulty === 'easy') return null
  if ((game.state.turnTrades ?? 0) > 0) return null

  const bot = game.state.players[player]
  if (bot?.status !== 'active') return null

  const reserve = computeSafetyReserve(game, player, difficulty)
  const maxSpend = bot.cash - Math.round(reserve * 0.55)
  const myTradable = new Set(tradableTiles(game, player))
  const turn = game.state.turn.index
  const cooldown =
    RETRY_AFTER_ROUNDS * game.state.players.filter((p) => p.status === 'active').length

  for (const [groupId, meta] of Object.entries(game.board.groups)) {
    if (meta.type !== 'property') continue
    const own = groupOwnership(game.board, game.state, player, groupId)
    if (
      own.size < 2 ||
      own.mine !== own.size - 1 ||
      own.unowned !== 0 ||
      own.opponents.size !== 1
    ) {
      continue
    }

    const indices = groupTiles(game.board, groupId)
    const missing = indices.find((i) => game.state.tiles[i]?.owner !== player)
    if (missing === undefined) continue

    const targetId = game.state.tiles[missing]?.owner
    if (targetId === null || targetId === undefined || targetId === player) continue
    const target = game.state.players[targetId]
    if (target?.status !== 'active') continue

    const refusal = game.state.refusedTrades?.find(
      (r) => r.from === player && r.to === targetId && r.tile === missing,
    )
    if (refusal && (refusal.times >= MAX_REFUSALS || turn - refusal.turn < cooldown)) continue

    const targetTradable = new Set(tradableTiles(game, targetId))
    if (!targetTradable.has(missing)) continue

    const targetVal = evaluateTileValue(game, targetId, missing, difficulty)
    const offerCashRaw = Math.round((targetVal * (difficulty === 'hard' ? 1.1 : 1.2)) / 10) * 10
    const offerCash = Math.max(
      10,
      refusal ? Math.round((offerCashRaw * RETRY_SWEETENER) / 10) * 10 : offerCashRaw,
    )

    // Prefer a spare tradable tile that does not break our own monopoly, balanced with cash if needed.
    const spareTile = [...myTradable].find((idx) => {
      const t = game.board.tiles[idx]
      if (!t || !isBuyable(t) || t.kind !== 'property') return false
      if (t.group === groupId) return false
      return !ownsWholeGroup(game.board, game.state, player, t.group)
    })

    if (spareTile !== undefined) {
      const spareVal = evaluateTileValue(game, player, spareTile, difficulty)
      const topUp = Math.max(0, Math.round((offerCash - spareVal) / 10) * 10)
      if (topUp <= maxSpend && topUp <= bot.cash) {
        return {
          type: 'proposeTrade',
          player,
          to: targetId,
          offer: { cash: topUp, tiles: [spareTile], jailCards: 0 },
          request: { cash: 0, tiles: [missing], jailCards: 0 },
        }
      }
    }

    if (offerCash <= maxSpend && offerCash <= bot.cash) {
      return {
        type: 'proposeTrade',
        player,
        to: targetId,
        offer: { cash: offerCash, tiles: [], jailCards: 0 },
        request: { cash: 0, tiles: [missing], jailCards: 0 },
      }
    }
  }

  return null
}
