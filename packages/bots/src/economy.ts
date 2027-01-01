import type { Board, Tile } from '@antitrust/content'
import type { Game, GameState, PlayerId, TileIndex } from '@antitrust/engine'
import { type BotDifficulty, PROFILES } from './types'

export type BuyableTile = Extract<Tile, { kind: 'property' | 'rail' | 'utility' }>

/** Exact 2d6 outcome counts indexed by sum offset (sum 2 => index 0 .. sum 12 => index 10). */
const DICE_WEIGHTS: readonly number[] = [1, 2, 3, 4, 5, 6, 5, 4, 3, 2, 1]
const DICE_DENOM = 36
const EXPECTED_2D6 = 7

export function isBuyable(tile: Tile): tile is BuyableTile {
  return tile.kind === 'property' || tile.kind === 'rail' || tile.kind === 'utility'
}

/** Exact integer unmortgage cost matching packages/engine. */
export function unmortgageCost(price: number, mortgageFee = true): number {
  return mortgageFee ? Math.ceil((price * 11) / 20) : Math.floor(price / 2)
}

/** Exact integer mortgage payout matching packages/engine. */
export function mortgageValue(price: number): number {
  return Math.floor(price / 2)
}

/** Exact integer refund per sold house matching packages/engine. */
export function houseRefund(houseCost: number): number {
  return Math.floor(houseCost / 2)
}

export function groupTiles(board: Board, group: string): TileIndex[] {
  const out: TileIndex[] = []
  for (const [i, tile] of board.tiles.entries()) {
    if (isBuyable(tile) && tile.group === group) out.push(i)
  }
  return out
}

export function countOwnedInGroup(
  board: Board,
  state: GameState,
  owner: PlayerId,
  group: string,
): number {
  let n = 0
  for (const i of groupTiles(board, group)) {
    if (state.tiles[i]?.owner === owner) n += 1
  }
  return n
}

export function ownsWholeGroup(
  board: Board,
  state: GameState,
  player: PlayerId,
  group: string,
): boolean {
  const indices = groupTiles(board, group)
  return indices.length > 0 && indices.every((i) => state.tiles[i]?.owner === player)
}

export interface GroupOwnership {
  size: number
  mine: number
  unowned: number
  opponents: Map<PlayerId, number>
  /** True if at least one opponent already owns every other tile in this group. */
  opponentNeedsOne: boolean
  /** True if buying one more tile completes the group for `player`. */
  playerNeedsOne: boolean
  /** True if both player and at least one opponent already own tiles here. */
  contested: boolean
  /** True if multiple distinct opponents own tiles (nobody can easily monopoly without trade). */
  multiOpponentSplit: boolean
}

export function groupOwnership(
  board: Board,
  state: GameState,
  player: PlayerId,
  group: string,
): GroupOwnership {
  const indices = groupTiles(board, group)
  const opponents = new Map<PlayerId, number>()
  let mine = 0
  let unowned = 0

  for (const idx of indices) {
    const owner = state.tiles[idx]?.owner ?? null
    if (owner === null) {
      unowned += 1
    } else if (owner === player) {
      mine += 1
    } else {
      const opp = state.players[owner]
      if (opp?.status === 'active') {
        opponents.set(owner, (opponents.get(owner) ?? 0) + 1)
      } else {
        unowned += 1
      }
    }
  }

  const size = indices.length
  let opponentNeedsOne = false
  for (const count of opponents.values()) {
    if (size >= 2 && count === size - 1 && unowned >= 1) {
      opponentNeedsOne = true
      break
    }
  }

  return {
    size,
    mine,
    unowned,
    opponents,
    opponentNeedsOne,
    playerNeedsOne: size >= 2 && mine === size - 1 && unowned === 1,
    contested: mine > 0 && opponents.size > 0,
    multiOpponentSplit: opponents.size >= 2,
  }
}

export function estimateTileRent(
  board: Board,
  state: GameState,
  tileIndex: TileIndex,
  housesOverride?: number,
): number {
  const tile = board.tiles[tileIndex]
  const st = state.tiles[tileIndex]
  if (!tile || !st || !isBuyable(tile) || st.owner === null || st.mortgaged) return 0

  const owner = st.owner
  if (state.settings.noRentInJail && state.players[owner]?.inJail) return 0
  if (tile.kind === 'property') {
    const houses = Math.max(0, Math.min(housesOverride ?? st.houses, 5))
    const rung = tile.rent[houses] ?? 0
    if (houses > 0) return rung
    return state.settings.doubleRentOnFullSet && ownsWholeGroup(board, state, owner, tile.group)
      ? rung * 2
      : rung
  }
  if (tile.kind === 'rail') {
    const owned = countOwnedInGroup(board, state, owner, tile.group)
    return tile.rent[Math.min(Math.max(owned - 1, 0), 3)] ?? 0
  }
  const utils = countOwnedInGroup(board, state, owner, tile.group)
  const mult = utils >= 2 ? 10 : 4
  return mult * EXPECTED_2D6
}

function tileHazardForPlayer(game: Game, player: PlayerId, tileIndex: TileIndex): number {
  const tile = game.board.tiles[tileIndex]
  const st = game.state.tiles[tileIndex]
  if (!tile || !st) return 0
  if (tile.kind === 'tax') return tile.amount
  if (tile.kind === 'goToJail') return game.state.settings.jailFine
  if (!isBuyable(tile) || st.owner === null || st.owner === player || st.mortgaged) return 0
  return estimateTileRent(game.board, game.state, tileIndex)
}

/**
 * Expected cash outflow on the next roll across sums 2..12 weighted by exact 2d6 probabilities.
 * Works on any custom board length.
 */
export function expectedRentAhead(game: Game, player: PlayerId): number {
  const p = game.state.players[player]
  const len = game.board.tiles.length
  if (!p || len === 0) return 0

  let weighted = 0
  for (let i = 0; i < DICE_WEIGHTS.length; i++) {
    const weight = DICE_WEIGHTS[i] ?? 0
    const dist = i + 2
    const target = (p.pos + dist) % len
    weighted += weight * tileHazardForPlayer(game, player, target)
  }
  return weighted / DICE_DENOM
}

/** Worst single rent or tax hit reachable in 2..12 tiles from the player's position. */
export function maxThreatAhead(game: Game, player: PlayerId): number {
  const p = game.state.players[player]
  const len = game.board.tiles.length
  if (!p || len === 0) return 0

  let worst = 0
  for (let dist = 2; dist <= 12; dist++) {
    const target = (p.pos + dist) % len
    const hit = tileHazardForPlayer(game, player, target)
    if (hit > worst) worst = hit
  }
  return worst
}

export interface BoardStage {
  unownedCount: number
  totalBuyable: number
  ownedFraction: number
  opponentMaxRent: number
  opponentDevelopedGroups: number
  playerHasMonopoly: boolean
}

export function boardStage(game: Game, player: PlayerId): BoardStage {
  const { board, state } = game
  let totalBuyable = 0
  let unownedCount = 0
  let opponentMaxRent = 0
  const oppDevGroups = new Set<string>()
  const checkedPlayerGroups = new Set<string>()
  let playerHasMonopoly = false

  for (const [idx, tile] of board.tiles.entries()) {
    if (!isBuyable(tile)) continue
    totalBuyable += 1
    const st = state.tiles[idx]
    if (!st || st.owner === null) {
      unownedCount += 1
      continue
    }
    if (st.owner === player) {
      if (tile.kind === 'property' && !checkedPlayerGroups.has(tile.group)) {
        checkedPlayerGroups.add(tile.group)
        if (ownsWholeGroup(board, state, player, tile.group)) {
          playerHasMonopoly = true
        }
      }
      continue
    }
    const owner = state.players[st.owner]
    if (owner?.status !== 'active') continue
    const rent = estimateTileRent(board, state, idx)
    if (rent > opponentMaxRent) opponentMaxRent = rent
    if (tile.kind === 'property' && st.houses > 0) {
      oppDevGroups.add(tile.group)
    }
  }

  const ownedFraction = totalBuyable === 0 ? 0 : (totalBuyable - unownedCount) / totalBuyable
  return {
    unownedCount,
    totalBuyable,
    ownedFraction,
    opponentMaxRent,
    opponentDevelopedGroups: oppDevGroups.size,
    playerHasMonopoly,
  }
}

/**
 * Dynamic cash reserve based on difficulty, 2d6 danger ahead, board stage,
 * and proximity to collecting Start salary.
 */
export function computeSafetyReserve(
  game: Game,
  player: PlayerId,
  difficulty: BotDifficulty,
): number {
  const profile = PROFILES[difficulty]
  const p = game.state.players[player]
  const len = game.board.tiles.length
  if (!p || len === 0) return 0

  const goSalary = game.state.settings.goSalary
  const expRent = expectedRentAhead(game, player)
  const maxHit = maxThreatAhead(game, player)
  const stage = boardStage(game, player)

  let raw =
    goSalary * profile.reserveScale +
    expRent * profile.threatMultiplier +
    maxHit * profile.maxHitWeight

  // When approaching Start on the next average roll, salary softens liquidity risk.
  if (p.pos + EXPECTED_2D6 >= len) {
    raw -= Math.floor(goSalary * 0.25)
  }

  // Late game with high opponent rents calls for a slightly thicker buffer on smart bots.
  if (difficulty !== 'easy' && stage.opponentMaxRent >= goSalary) {
    raw += Math.floor(stage.opponentMaxRent * 0.12)
  }

  // Without mortgage as a liquidity safety net, keep a thicker cash buffer.
  if (!game.state.settings.allowMortgage) {
    raw *= 1.15
  }

  return Math.max(0, Math.round(raw))
}

/**
 * Pure deterministic pseudo-random value in [-1, 1] using integer bit mixing.
 * Never touches Math.random or Date.
 */
export function deterministicUnit(a: number, b: number, c: number, d: number): number {
  let h = (a * 374761393 + b * 668265263 + c * 2147483647 + d * 1274126177) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h = h ^ (h >>> 16)
  return (h | 0) / 0x80000000
}
