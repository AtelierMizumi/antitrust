import type { Board, Card, Decks, Tile } from '@antitrust/content'
import { rollDice, seedRng, shuffleInPlace } from './rng'

function cloneValue<T>(value: T): T {
  const fn = (globalThis as { structuredClone?: <U>(v: U) => U }).structuredClone
  return fn ? fn(value) : (JSON.parse(JSON.stringify(value)) as T)
}

import type {
  CashReason,
  Command,
  Creditor,
  GameConfig,
  GameEvent,
  GameState,
  Pending,
  PlayerId,
  PlayerState,
  TileIndex,
  TileState,
  TradeBundle,
} from './types'

export interface Game {
  board: Board
  decks: Decks
  state: GameState
}

export interface Step {
  game: Game
  events: GameEvent[]
}

export class IllegalMoveError extends Error {
  constructor(
    message: string,
    readonly command: Command,
  ) {
    super(message)
    this.name = 'IllegalMoveError'
  }
}

const MIN_AUCTION_BID = 1
/** The only raises a live auction offers; the smallest is also the least a bid must add. */
export const LIVE_BID_STEPS = [2, 10, 100] as const

const PALETTE: readonly string[] = [
  '#ef4444',
  '#f59e0b',
  '#facc15',
  '#22c55e',
  '#10b981',
  '#06b6d4',
  '#3b82f6',
  '#6366f1',
  '#a855f7',
  '#ec4899',
  '#f97316',
  '#14b8a6',
  '#f87171',
  '#fb923c',
  '#fde047',
  '#86efac',
  '#34d399',
  '#22d3ee',
  '#60a5fa',
  '#818cf8',
  '#c084fc',
  '#f472b6',
  '#fb7185',
  '#2dd4bf',
  '#a3e635',
  '#e879f9',
  '#93c5fd',
  '#fca5a5',
  '#d3f36b',
  '#f0abfc',
]

const TOKENS: readonly string[] = [
  'crown',
  'anchor',
  'rocket',
  'shield',
  'compass',
  'lantern',
  'bell',
  'gem',
  'key',
  'leaf',
  'wave',
  'bolt',
  'flame',
  'star',
  'moon',
  'sun',
  'hex',
  'prism',
  'pawn',
  'rook',
  'knight',
  'bishop',
  'dice',
  'coin',
  'wheel',
  'tower',
  'bridge',
  'train',
  'ship',
  'wing',
]

function isBuyable(tile: Tile): tile is Extract<Tile, { kind: 'property' | 'rail' | 'utility' }> {
  return tile.kind === 'property' || tile.kind === 'rail' || tile.kind === 'utility'
}

function unmortgageCost(price: number, mortgageFee = true): number {
  return mortgageFee ? Math.ceil((price * 11) / 20) : Math.floor(price / 2)
}

function houseRefund(houseCost: number): number {
  return Math.floor(houseCost / 2)
}

function mortgageValue(price: number): number {
  return Math.floor(price / 2)
}

function buyoutPrice(board: Board, state: GameState, tileIndex: TileIndex): number | null {
  const tile = board.tiles[tileIndex]
  const st = state.tiles[tileIndex]
  if (!tile || !st || !isBuyable(tile) || st.owner === null || st.mortgaged) return null
  if (tile.kind === 'property') {
    if (st.houses >= 5) return null
    return 2 * (tile.price + st.houses * tile.houseCost)
  }
  return 2 * tile.price
}

function findJailTile(board: Board): TileIndex {
  const idx = board.tiles.findIndex((t) => t.kind === 'jail')
  return Math.max(idx, 0)
}

function groupTiles(board: Board, group: string): TileIndex[] {
  const out: TileIndex[] = []
  for (const [i, tile] of board.tiles.entries()) {
    if (isBuyable(tile) && tile.group === group) out.push(i)
  }
  return out
}

function ownsWholeGroup(board: Board, state: GameState, player: PlayerId, group: string): boolean {
  const indices = groupTiles(board, group)
  return indices.length > 0 && indices.every((i) => state.tiles[i]?.owner === player)
}

function countOwnedInGroup(board: Board, state: GameState, owner: PlayerId, group: string): number {
  let n = 0
  for (const i of groupTiles(board, group)) {
    if (state.tiles[i]?.owner === owner) n += 1
  }
  return n
}

function ownedGroupTiles(
  board: Board,
  state: GameState,
  player: PlayerId,
  group: string,
): TileIndex[] {
  return groupTiles(board, group).filter((i) => state.tiles[i]?.owner === player)
}

function ownedGroupHasMortgage(
  board: Board,
  state: GameState,
  player: PlayerId,
  group: string,
): boolean {
  return ownedGroupTiles(board, state, player, group).some((i) => state.tiles[i]?.mortgaged)
}

function ownedHousesInGroup(
  board: Board,
  state: GameState,
  player: PlayerId,
  group: string,
): number[] {
  return ownedGroupTiles(board, state, player, group).map((i) => state.tiles[i]?.houses ?? 0)
}

function countCompletedMonopolies(board: Board, state: GameState, player: PlayerId): number {
  let count = 0
  for (const [group, meta] of Object.entries(board.groups)) {
    if (meta.type !== 'property') continue
    if (ownsWholeGroup(board, state, player, group)) count += 1
  }
  return count
}

function activePlayers(state: GameState): PlayerState[] {
  return state.players.filter((p) => p.status === 'active')
}

function deckCardIndexes(decks: Decks, kind: 'luck' | 'market'): number[] {
  const out: number[] = []
  for (const [i, card] of decks.entries()) {
    if (card.deck === kind) out.push(i)
  }
  return out
}

function nextPendingId(state: GameState): number {
  const id = state.nextId
  state.nextId += 1
  return id
}

function pushCash(
  state: GameState,
  events: GameEvent[],
  player: PlayerId,
  amount: number,
  reason: CashReason,
  toPot = false,
): void {
  if (amount === 0) return
  const p = state.players[player]
  if (!p) return
  p.cash += amount
  if (toPot) {
    state.pot -= amount
  } else {
    state.bank -= amount
  }
  events.push({ type: 'cash', player, amount, reason })
}

function canBuild(board: Board, state: GameState, player: PlayerId, tileIndex: TileIndex): boolean {
  const tile = board.tiles[tileIndex]
  const st = state.tiles[tileIndex]
  const p = state.players[player]
  if (!tile || !st || !p || p.status !== 'active') return false
  if (tile.kind !== 'property') return false
  if (st.owner !== player) return false
  if (state.settings.requireMonopolyToBuild && !ownsWholeGroup(board, state, player, tile.group)) {
    return false
  }
  if (ownedGroupHasMortgage(board, state, player, tile.group)) return false
  if (st.houses >= 5) return false
  if (p.cash < tile.houseCost) return false
  if (state.settings.evenBuild) {
    const houses = ownedHousesInGroup(board, state, player, tile.group)
    const min = Math.min(...houses)
    if (st.houses > min) return false
  }
  return true
}

function canSellHouses(
  board: Board,
  state: GameState,
  player: PlayerId,
  tileIndex: TileIndex,
): boolean {
  const tile = board.tiles[tileIndex]
  const st = state.tiles[tileIndex]
  const p = state.players[player]
  if (!tile || !st || !p || p.status !== 'active') return false
  if (tile.kind !== 'property') return false
  if (st.owner !== player) return false
  if (st.houses <= 0) return false
  if (state.settings.evenBuild) {
    const max = Math.max(...ownedHousesInGroup(board, state, player, tile.group))
    if (st.houses < max) return false
  }
  return true
}

function canMortgage(
  board: Board,
  state: GameState,
  player: PlayerId,
  tileIndex: TileIndex,
): boolean {
  if (!state.settings.allowMortgage) return false
  const tile = board.tiles[tileIndex]
  const st = state.tiles[tileIndex]
  const p = state.players[player]
  if (!tile || !st || !p || p.status !== 'active') return false
  if (!isBuyable(tile)) return false
  if (st.owner !== player || st.mortgaged) return false
  if (
    tile.kind === 'property' &&
    ownedHousesInGroup(board, state, player, tile.group).some((h) => h > 0)
  ) {
    return false
  }
  return true
}

function canUnmortgage(
  board: Board,
  state: GameState,
  player: PlayerId,
  tileIndex: TileIndex,
): boolean {
  const tile = board.tiles[tileIndex]
  const st = state.tiles[tileIndex]
  const p = state.players[player]
  if (!tile || !st || !p || p.status !== 'active') return false
  if (!isBuyable(tile)) return false
  if (st.owner !== player || !st.mortgaged) return false
  return p.cash >= unmortgageCost(tile.price, state.settings.mortgageFee)
}

function maxLiquidationValue(board: Board, state: GameState, player: PlayerId): number {
  const p = state.players[player]
  if (!p) return 0
  let total = p.cash
  for (const [i, tile] of board.tiles.entries()) {
    const st = state.tiles[i]
    if (!st || st.owner !== player || !isBuyable(tile)) continue
    if (tile.kind === 'property' && st.houses > 0) {
      total += st.houses * houseRefund(tile.houseCost)
    }
    if (!st.mortgaged && state.settings.allowMortgage) {
      total += mortgageValue(tile.price)
    }
  }
  return total
}

function computeRent(
  board: Board,
  state: GameState,
  tileIndex: TileIndex,
  diceSum: number,
): number {
  const tile = board.tiles[tileIndex]
  const st = state.tiles[tileIndex]
  if (!tile || !st || !isBuyable(tile) || st.owner === null || st.mortgaged) return 0
  const owner = st.owner
  if (state.settings.noRentInJail && state.players[owner]?.inJail) return 0
  if (tile.kind === 'property') {
    const rung = tile.rent[Math.min(st.houses, 5)] ?? 0
    if (st.houses > 0) return rung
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
  return mult * Math.max(diceSum, 0)
}

export function playerNetWorth(game: Game, playerId: PlayerId): number {
  const p = game.state.players[playerId]
  if (!p) return 0
  return computeNetWorth(game.board, game.state, playerId)
}

function computeNetWorth(board: Board, state: GameState, playerId: PlayerId): number {
  const p = state.players[playerId]
  if (!p) return 0
  let total = p.cash
  for (const [i, tile] of board.tiles.entries()) {
    const st = state.tiles[i]
    if (!st || st.owner !== playerId || !isBuyable(tile)) continue
    total += st.mortgaged ? mortgageValue(tile.price) : tile.price
    if (tile.kind === 'property' && st.houses > 0) {
      total += st.houses * tile.houseCost
    }
  }
  return total
}

function pickLeaderByNetWorth(board: Board, state: GameState): PlayerState | null {
  const alive = activePlayers(state)
  if (alive.length === 0) return null
  let best = alive[0] as PlayerState
  let bestWorth = computeNetWorth(board, state, best.id)
  for (let i = 1; i < alive.length; i++) {
    const cand = alive[i] as PlayerState
    const worth = computeNetWorth(board, state, cand.id)
    if (
      worth > bestWorth ||
      (worth === bestWorth && cand.cash > best.cash) ||
      (worth === bestWorth && cand.cash === best.cash && cand.id < best.id)
    ) {
      best = cand
      bestWorth = worth
    }
  }
  return best
}

/**
 * Re-seeds the PRNG after a host migration without altering cash, tiles,
 * pending decisions, or sequence counter. Bumps `state.epoch`.
 */
export function reseedAfterMigration(game: Game, newSeed: number): Game {
  const nextState = cloneValue(game.state)
  nextState.rng = seedRng(newSeed)
  nextState.epoch += 1
  return { board: game.board, decks: game.decks, state: nextState }
}

function checkMonopolyWin(
  board: Board,
  state: GameState,
  events: GameEvent[],
  candidates?: readonly PlayerId[],
): boolean {
  const target = state.settings.monopolyWinCount
  if (target <= 0 || state.winner !== null) return false
  const pool = candidates
    ? candidates
        .map((id) => state.players[id])
        .filter((p): p is PlayerState => Boolean(p && p.status === 'active'))
    : activePlayers(state)
  const qualifiers = pool.filter((p) => countCompletedMonopolies(board, state, p.id) >= target)
  if (qualifiers.length === 0) return false
  let winner = qualifiers[0] as PlayerState
  if (qualifiers.length > 1) {
    qualifiers.sort((a, b) => {
      const aTurn = a.id === state.turn.player ? 1 : 0
      const bTurn = b.id === state.turn.player ? 1 : 0
      if (bTurn !== aTurn) return bTurn - aTurn
      const aw = computeNetWorth(board, state, a.id)
      const bw = computeNetWorth(board, state, b.id)
      if (bw !== aw) return bw - aw
      if (b.cash !== a.cash) return b.cash - a.cash
      return a.id - b.id
    })
    winner = qualifiers[0] as PlayerState
  }
  state.winner = winner.id
  state.pending = []
  state.resume = null
  events.push({ type: 'gameEnded', winner: winner.id, reason: 'monopolyWin' })
  return true
}

function checkGameEnd(board: Board, state: GameState, events: GameEvent[]): boolean {
  const alive = activePlayers(state)
  if (alive.length === 1) {
    const winner = alive[0] as PlayerState
    state.winner = winner.id
    state.pending = []
    state.resume = null
    events.push({ type: 'gameEnded', winner: winner.id, reason: 'lastStanding' })
    return true
  }
  const bkLimit = state.settings.bankruptciesToEnd
  if (bkLimit > 0) {
    const bankruptCount = state.players.length - alive.length
    if (bankruptCount >= bkLimit) {
      const winner = pickLeaderByNetWorth(board, state)
      if (winner) {
        state.winner = winner.id
        state.pending = []
        state.resume = null
        events.push({ type: 'gameEnded', winner: winner.id, reason: 'bankruptcyLimit' })
        return true
      }
    }
  }
  if (checkMonopolyWin(board, state, events)) return true
  return false
}

function bankruptPlayer(
  board: Board,
  state: GameState,
  events: GameEvent[],
  playerId: PlayerId,
  creditor: Creditor,
): void {
  const p = state.players[playerId]
  if (!p || p.status === 'bankrupt') return

  // Refund all houses from bank first so total money stays conserved.
  let houseValue = 0
  for (const [i, tile] of board.tiles.entries()) {
    const st = state.tiles[i]
    if (!st || st.owner !== playerId) continue
    if (tile.kind === 'property' && st.houses > 0) {
      houseValue += st.houses * houseRefund(tile.houseCost)
      st.houses = 0
    }
  }
  if (houseValue > 0) {
    pushCash(state, events, playerId, houseValue, 'sell')
  }

  const cashLeft = p.cash
  const cardsLeft = p.jailCards
  p.cash = 0
  p.jailCards = 0
  p.inJail = false
  p.jailAttempts = 0
  p.doubles = 0
  p.status = 'bankrupt'

  if (creditor === 'bank') {
    state.bank += cashLeft
    for (const st of state.tiles) {
      if (st.owner === playerId) {
        st.owner = null
        st.mortgaged = false
        st.houses = 0
      }
    }
  } else {
    const cred = state.players[creditor]
    if (cred && cred.status === 'active') {
      cred.cash += cashLeft
      cred.jailCards += cardsLeft
      if (state.settings.bankruptcyAssets === 'creditor') {
        for (const st of state.tiles) {
          if (st.owner === playerId) {
            st.owner = creditor
          }
        }
      } else {
        for (const st of state.tiles) {
          if (st.owner === playerId) {
            st.owner = null
            st.mortgaged = false
            st.houses = 0
          }
        }
      }
    } else {
      state.bank += cashLeft
      for (const st of state.tiles) {
        if (st.owner === playerId) {
          st.owner = null
          st.mortgaged = false
          st.houses = 0
        }
      }
    }
  }

  if (state.resume?.player === playerId) {
    state.resume = null
  }
  state.pending = state.pending.filter((pend) => !('player' in pend && pend.player === playerId))
  events.push({ type: 'bankrupt', player: playerId, creditor })
  checkGameEnd(board, state, events)
}

function bankruptToSplit(
  board: Board,
  state: GameState,
  events: GameEvent[],
  playerId: PlayerId,
  recipients: readonly PlayerId[],
): void {
  const p = state.players[playerId]
  if (!p || p.status === 'bankrupt') return

  let houseValue = 0
  for (const [i, tile] of board.tiles.entries()) {
    const st = state.tiles[i]
    if (!st || st.owner !== playerId) continue
    if (tile.kind === 'property' && st.houses > 0) {
      houseValue += st.houses * houseRefund(tile.houseCost)
      st.houses = 0
    }
  }
  if (houseValue > 0) {
    pushCash(state, events, playerId, houseValue, 'sell')
  }

  const cashLeft = p.cash
  p.cash = 0
  p.jailCards = 0
  p.inJail = false
  p.jailAttempts = 0
  p.doubles = 0
  p.status = 'bankrupt'

  const activeRecipients = recipients
    .map((id) => state.players[id])
    .filter((o): o is PlayerState => Boolean(o && o.id !== playerId && o.status === 'active'))

  if (activeRecipients.length === 0) {
    state.bank += cashLeft
  } else {
    const per = Math.floor(cashLeft / activeRecipients.length)
    let distributed = 0
    for (const r of activeRecipients) {
      if (per > 0) {
        r.cash += per
        distributed += per
        events.push({ type: 'cash', player: r.id, amount: per, reason: 'transfer' })
      }
    }
    state.bank += cashLeft - distributed
  }

  for (const st of state.tiles) {
    if (st.owner === playerId) {
      st.owner = null
      st.mortgaged = false
      st.houses = 0
    }
  }

  if (state.resume?.player === playerId) {
    state.resume = null
  }
  state.pending = state.pending.filter((pend) => !('player' in pend && pend.player === playerId))
  events.push({ type: 'bankrupt', player: playerId, creditor: 'bank' })
  checkGameEnd(board, state, events)
}

function advanceTurn(board: Board, state: GameState, events: GameEvent[]): void {
  if (checkGameEnd(board, state, events)) return
  const prev = state.turn.player
  const prevPlayer = state.players[prev]
  if (prevPlayer) {
    prevPlayer.doubles = 0
  }
  const nextIndex = state.turn.index + 1
  if (state.settings.turnLimit > 0 && nextIndex >= state.settings.turnLimit) {
    const winner = pickLeaderByNetWorth(board, state)
    if (winner) {
      state.winner = winner.id
      state.pending = []
      state.resume = null
      events.push({ type: 'gameEnded', winner: winner.id, reason: 'turnLimit' })
      return
    }
  }
  const count = state.players.length
  const order =
    state.turnOrder && state.turnOrder.length === count
      ? state.turnOrder
      : Array.from({ length: count }, (_, i) => i)
  const prevPos = order.indexOf(prev)
  let cursor = prevPos >= 0 ? (prevPos + 1) % order.length : 0
  let next = order[cursor] ?? (prev + 1) % count
  for (let tries = 0; tries < order.length; tries++) {
    const candidateId = order[cursor] ?? 0
    const candidate = state.players[candidateId]
    if (candidate && candidate.status === 'active') {
      next = candidateId
      break
    }
    cursor = (cursor + 1) % order.length
  }
  state.turn = { player: next, index: nextIndex }
  state.turnTrades = 0
  events.push({ type: 'turnStarted', player: next, index: state.turn.index })
  const nextPlayer = state.players[next] as PlayerState
  state.pending = [
    {
      id: nextPendingId(state),
      kind: nextPlayer.inJail ? 'jail' : 'roll',
      player: next,
    },
  ]
}

function finishTurnStep(
  board: Board,
  state: GameState,
  events: GameEvent[],
  playerId: PlayerId,
  grantExtraRoll: boolean,
): void {
  if (state.winner !== null) return
  const p = state.players[playerId]
  if (p?.status !== 'active') {
    advanceTurn(board, state, events)
    return
  }
  if (p.inJail) {
    events.push({ type: 'turnEnded', player: playerId })
    advanceTurn(board, state, events)
    return
  }
  if (grantExtraRoll && p.doubles > 0) {
    state.pending = [{ id: nextPendingId(state), kind: 'roll', player: playerId }]
  } else {
    state.pending = [{ id: nextPendingId(state), kind: 'manage', player: playerId }]
  }
}

function finishLandingOutcome(
  board: Board,
  state: GameState,
  events: GameEvent[],
  playerId: PlayerId,
  outcome: 'pending' | 'jailed' | 'bankrupt' | 'continue',
  grantExtraRoll: boolean,
): void {
  if (outcome === 'continue') {
    finishTurnStep(board, state, events, playerId, grantExtraRoll)
  } else if (outcome === 'jailed') {
    events.push({ type: 'turnEnded', player: playerId })
    advanceTurn(board, state, events)
  } else if (outcome === 'bankrupt' && state.winner === null) {
    advanceTurn(board, state, events)
  }
}

function sendToJail(
  board: Board,
  state: GameState,
  events: GameEvent[],
  playerId: PlayerId,
  reason: 'tile' | 'card' | 'doubles',
): void {
  const p = state.players[playerId]
  if (!p) return
  p.pos = findJailTile(board)
  p.inJail = true
  p.jailAttempts = 0
  p.doubles = 0
  events.push({ type: 'jailed', player: playerId, reason })
}

function autoLiquidateNonActive(
  board: Board,
  state: GameState,
  events: GameEvent[],
  playerId: PlayerId,
  need: number,
  creditor: Creditor,
): void {
  const p = state.players[playerId]
  if (p?.status !== 'active') return

  // Sell houses in tile order first (respecting groups that have houses).
  let soldAny = true
  while (p.cash < need && soldAny) {
    soldAny = false
    for (const [i, tile] of board.tiles.entries()) {
      if (p.cash >= need) return
      const st = state.tiles[i]
      if (!st || st.owner !== playerId || tile.kind !== 'property' || st.houses <= 0) continue
      const refund = houseRefund(tile.houseCost)
      st.houses -= 1
      pushCash(state, events, playerId, refund, 'sell')
      events.push({ type: 'soldHouses', player: playerId, tile: i, houses: st.houses })
      soldAny = true
    }
  }

  // Mortgage unmortgaged tiles in tile order (when mortgaging is enabled).
  if (state.settings.allowMortgage) {
    for (const [i, tile] of board.tiles.entries()) {
      if (p.cash >= need) return
      const st = state.tiles[i]
      if (!st || st.owner !== playerId || !isBuyable(tile) || st.mortgaged) continue
      if (
        tile.kind === 'property' &&
        ownedHousesInGroup(board, state, playerId, tile.group).some((h) => h > 0)
      ) {
        continue
      }
      const val = mortgageValue(tile.price)
      st.mortgaged = true
      pushCash(state, events, playerId, val, 'mortgage')
      events.push({ type: 'mortgaged', player: playerId, tile: i })
    }
  }

  if (p.cash < need) {
    bankruptPlayer(board, state, events, playerId, creditor)
  }
}

/**
 * Settle a mandatory payment from `playerId` to `creditor`.
 */
function settlePayment(
  board: Board,
  state: GameState,
  events: GameEvent[],
  playerId: PlayerId,
  amount: number,
  creditor: Creditor,
  reason: CashReason,
  toPot = false,
  isTurnPlayer = true,
): 'paid' | 'debt' | 'bankrupt' {
  if (amount <= 0) return 'paid'
  const p = state.players[playerId]
  if (p?.status !== 'active') return 'bankrupt'

  if (!isTurnPlayer && p.cash < amount) {
    autoLiquidateNonActive(board, state, events, playerId, amount, creditor)
    if (p.status !== 'active') return 'bankrupt'
  }

  if (p.cash >= amount) {
    if (creditor === 'bank') {
      pushCash(state, events, playerId, -amount, reason, toPot)
    } else {
      const cred = state.players[creditor]
      if (cred?.status !== 'active') return 'paid'
      p.cash -= amount
      cred.cash += amount
      events.push({ type: 'cash', player: playerId, amount: -amount, reason })
      events.push({ type: 'cash', player: creditor, amount, reason })
    }
    return 'paid'
  }

  if (maxLiquidationValue(board, state, playerId) < amount) {
    bankruptPlayer(board, state, events, playerId, creditor)
    return 'bankrupt'
  }

  state.pending = [
    {
      id: nextPendingId(state),
      kind: 'debt',
      player: playerId,
      creditor,
      amount,
    },
  ]
  events.push({ type: 'debt', player: playerId, creditor, amount })
  return 'debt'
}

function drawCard(
  board: Board,
  decks: Decks,
  state: GameState,
  kind: 'luck' | 'market',
): Card | null {
  let pile = state.decks[kind]
  if (pile.length === 0) {
    const fresh = deckCardIndexes(decks, kind)
    if (fresh.length === 0) return null
    shuffleInPlace(fresh, state.rng)
    state.decks[kind] = fresh
    pile = fresh
  }
  const idx = pile.shift()
  if (idx === undefined) return null
  void board
  return decks[idx] ?? null
}

function moveForward(
  board: Board,
  state: GameState,
  events: GameEvent[],
  playerId: PlayerId,
  steps: number,
  allowSalary = true,
): void {
  const p = state.players[playerId]
  if (!p || steps <= 0) return
  const len = board.tiles.length
  const from = p.pos
  const raw = from + steps
  const to = raw % len
  const passedGo = raw >= len
  p.pos = to
  if (allowSalary && passedGo) {
    p.laps += 1
    pushCash(state, events, playerId, state.settings.goSalary, 'salary')
    if (to === 0 && state.settings.landOnGoBonus > 0) {
      pushCash(state, events, playerId, state.settings.landOnGoBonus, 'salary')
    }
  }
  events.push({ type: 'moved', player: playerId, from, to, passedGo: allowSalary && passedGo })
}

function resolveCard(
  board: Board,
  decks: Decks,
  state: GameState,
  events: GameEvent[],
  playerId: PlayerId,
  kind: 'luck' | 'market',
  allowExtraRoll: boolean,
): 'pending' | 'jailed' | 'bankrupt' | 'continue' {
  const card = drawCard(board, decks, state, kind)
  if (!card) return 'continue'
  events.push({ type: 'cardDrawn', player: playerId, deck: kind, card: card.id })

  const p = state.players[playerId]
  if (p?.status !== 'active') return 'bankrupt'

  for (const effect of card.effects) {
    if (state.winner !== null) return 'bankrupt'
    switch (effect.kind) {
      case 'cash': {
        if (effect.amount >= 0) {
          pushCash(state, events, playerId, effect.amount, 'card')
        } else {
          const outcome = settlePayment(
            board,
            state,
            events,
            playerId,
            -effect.amount,
            'bank',
            'card',
            false,
            true,
          )
          if (outcome !== 'paid') return outcome === 'bankrupt' ? 'bankrupt' : 'pending'
        }
        break
      }
      case 'jailCard':
        p.jailCards += 1
        break
      case 'goToJail':
        sendToJail(board, state, events, playerId, 'card')
        return 'jailed'
      case 'repairs': {
        let total = 0
        for (const [i, tile] of board.tiles.entries()) {
          const st = state.tiles[i]
          if (!st || st.owner !== playerId || tile.kind !== 'property') continue
          if (st.houses === 5) total += effect.hotel
          else total += st.houses * effect.house
        }
        if (total > 0) {
          const outcome = settlePayment(
            board,
            state,
            events,
            playerId,
            total,
            'bank',
            'card',
            false,
            true,
          )
          if (outcome !== 'paid') return outcome === 'bankrupt' ? 'bankrupt' : 'pending'
        }
        break
      }
      case 'each': {
        const others = activePlayers(state).filter((o) => o.id !== playerId)
        if (effect.amount > 0) {
          for (const other of others) {
            if (state.winner !== null) return 'bankrupt'
            settlePayment(
              board,
              state,
              events,
              other.id,
              effect.amount,
              playerId,
              'transfer',
              false,
              false,
            )
          }
        } else if (effect.amount < 0) {
          const per = -effect.amount
          const total = per * others.length
          if (p.cash >= total) {
            for (const other of others) {
              settlePayment(board, state, events, playerId, per, other.id, 'transfer', false, true)
            }
          } else {
            const splitTo = others.map((o) => o.id)
            if (maxLiquidationValue(board, state, playerId) < total) {
              bankruptToSplit(board, state, events, playerId, splitTo)
              return 'bankrupt'
            }
            state.pending = [
              {
                id: nextPendingId(state),
                kind: 'debt',
                player: playerId,
                creditor: 'bank',
                amount: total,
                splitTo,
              },
            ]
            events.push({ type: 'debt', player: playerId, creditor: 'bank', amount: total })
            return 'pending'
          }
        }
        break
      }
      case 'moveTo': {
        const len = board.tiles.length
        const target = ((effect.tile % len) + len) % len
        const steps = (target - p.pos + len) % len
        if (steps > 0) {
          moveForward(board, state, events, playerId, steps, effect.passGo)
        } else if (effect.passGo && target === 0) {
          p.laps += 1
          pushCash(state, events, playerId, state.settings.goSalary, 'salary')
          if (state.settings.landOnGoBonus > 0) {
            pushCash(state, events, playerId, state.settings.landOnGoBonus, 'salary')
          }
          events.push({ type: 'moved', player: playerId, from: p.pos, to: p.pos, passedGo: true })
        }
        return resolveLanding(board, decks, state, events, playerId, null, allowExtraRoll)
      }
      case 'moveBack': {
        const len = board.tiles.length
        const from = p.pos
        const to = (((from - effect.steps) % len) + len) % len
        p.pos = to
        events.push({ type: 'moved', player: playerId, from, to, passedGo: false })
        return resolveLanding(board, decks, state, events, playerId, null, allowExtraRoll)
      }
    }
  }
  return 'continue'
}

function resolveLanding(
  board: Board,
  decks: Decks,
  state: GameState,
  events: GameEvent[],
  playerId: PlayerId,
  diceSum: number | null,
  allowExtraRoll: boolean,
): 'pending' | 'jailed' | 'bankrupt' | 'continue' {
  const p = state.players[playerId]
  if (p?.status !== 'active') return 'bankrupt'
  const tileIndex = p.pos
  const tile = board.tiles[tileIndex]
  const st = state.tiles[tileIndex]
  if (!tile || !st) return 'continue'

  switch (tile.kind) {
    case 'start':
    case 'jail':
      return 'continue'
    case 'parking':
      if (state.settings.freeParkingJackpot && state.pot > 0) {
        const pot = state.pot
        state.pot = 0
        p.cash += pot
        events.push({ type: 'cash', player: playerId, amount: pot, reason: 'jackpot' })
      }
      return 'continue'
    case 'goToJail':
      sendToJail(board, state, events, playerId, 'tile')
      return 'jailed'
    case 'tax': {
      const toPot = state.settings.freeParkingJackpot
      const outcome = settlePayment(
        board,
        state,
        events,
        playerId,
        tile.amount,
        'bank',
        'tax',
        toPot,
        true,
      )
      return outcome === 'paid' ? 'continue' : outcome === 'bankrupt' ? 'bankrupt' : 'pending'
    }
    case 'event':
      return resolveCard(board, decks, state, events, playerId, tile.deck, allowExtraRoll)
    case 'property':
    case 'rail':
    case 'utility': {
      if (st.owner === null) {
        if (state.settings.firstLapNoBuy && p.laps === 0) return 'continue'
        state.pending = [
          {
            id: nextPendingId(state),
            kind: 'buy',
            player: playerId,
            tile: tileIndex,
            price: tile.price,
          },
        ]
        return 'pending'
      }
      if (st.owner === playerId || st.mortgaged) return 'continue'
      let sum = diceSum
      if (tile.kind === 'utility' && sum === null) {
        const dice = rollDice(state.rng)
        state.lastRoll = { player: playerId, dice }
        const doubles = dice[0] === dice[1]
        events.push({ type: 'diceRolled', player: playerId, dice, doubles })
        sum = dice[0] + dice[1]
      }
      const rent = computeRent(board, state, tileIndex, sum ?? 0)
      if (rent > 0) {
        const owner = st.owner
        const outcome = settlePayment(
          board,
          state,
          events,
          playerId,
          rent,
          owner,
          'rent',
          false,
          true,
        )
        if (outcome === 'paid') {
          events.push({
            type: 'rentPaid',
            from: playerId,
            to: owner,
            tile: tileIndex,
            amount: rent,
          })
        } else {
          return outcome === 'bankrupt' ? 'bankrupt' : 'pending'
        }
      }
      if (state.settings.allowBuyout && state.winner === null) {
        const owner = st.owner
        const ownerState = state.players[owner]
        const cost = buyoutPrice(board, state, tileIndex)
        const lapBlocked = state.settings.firstLapNoBuy && p.laps === 0
        if (cost !== null && !lapBlocked && ownerState?.status === 'active' && p.cash >= cost) {
          state.pending = [
            {
              id: nextPendingId(state),
              kind: 'buyout',
              player: playerId,
              owner,
              tile: tileIndex,
              price: cost,
            },
          ]
          return 'pending'
        }
      }
      return 'continue'
    }
  }
}

function finalizeAuction(
  board: Board,
  state: GameState,
  events: GameEvent[],
  auction: Extract<Pending, { kind: 'auction' }>,
): void {
  let winner: PlayerId | null = null
  let best = -1
  for (const id of auction.eligible) {
    const resp = auction.responses[id]
    if (typeof resp !== 'number') continue
    if (resp > best || (resp === best && (winner === null || id < winner))) {
      best = resp
      winner = id
    }
  }

  settleAuction(board, state, events, auction, winner, best)
}

/** Takes the auction off the table, hands the tile to the winner and resumes the turn. */
function settleAuction(
  board: Board,
  state: GameState,
  events: GameEvent[],
  auction: { id: number; tile: TileIndex },
  winner: PlayerId | null,
  best: number,
): void {
  state.pending = state.pending.filter((pend) => pend.id !== auction.id)

  if (winner !== null) {
    const st = state.tiles[auction.tile]
    if (st) {
      st.owner = winner
      pushCash(state, events, winner, -best, 'auction')
      events.push({
        type: 'bought',
        player: winner,
        tile: auction.tile,
        price: best,
        via: 'auction',
      })
      events.push({ type: 'auctionWon', player: winner, tile: auction.tile, amount: best })
    }
  }
  events.push({ type: 'auctionEnded', tile: auction.tile, winner })

  if (winner !== null && checkMonopolyWin(board, state, events, [winner])) {
    return
  }

  const turnPlayer = state.turn.player
  const tp = state.players[turnPlayer]
  const grantExtra = Boolean(tp && tp.doubles > 0 && !tp.inJail && tp.status === 'active')
  void board
  finishTurnStep(board, state, events, turnPlayer, grantExtra)
}

function findTrade(state: GameState): Extract<Pending, { kind: 'trade' }> | null {
  for (const p of state.pending) {
    if (p.kind === 'trade') return p
  }
  return null
}

function canTradeTile(
  board: Board,
  state: GameState,
  player: PlayerId,
  tileIndex: TileIndex,
): boolean {
  const tile = board.tiles[tileIndex]
  const st = state.tiles[tileIndex]
  if (!tile || !st || !isBuyable(tile)) return false
  if (st.owner !== player) return false
  if (
    tile.kind === 'property' &&
    ownedHousesInGroup(board, state, player, tile.group).some((h) => h > 0)
  ) {
    return false
  }
  return true
}

export function tradableTiles(game: Game, player: PlayerId): TileIndex[] {
  const out: TileIndex[] = []
  for (let i = 0; i < game.board.tiles.length; i++) {
    if (canTradeTile(game.board, game.state, player, i)) out.push(i)
  }
  return out
}

function isTradeBundleEmpty(bundle: TradeBundle): boolean {
  return bundle.cash === 0 && bundle.jailCards === 0 && bundle.tiles.length === 0
}

function validateTradeBundle(
  board: Board,
  state: GameState,
  ownerId: PlayerId,
  bundle: TradeBundle,
  command: Command,
): void {
  const owner = state.players[ownerId]
  if (owner?.status !== 'active') {
    throw new IllegalMoveError('trade participant is not active', command)
  }
  if (!Number.isInteger(bundle.cash) || bundle.cash < 0 || bundle.cash > owner.cash) {
    throw new IllegalMoveError('invalid trade cash amount', command)
  }
  if (
    !Number.isInteger(bundle.jailCards) ||
    bundle.jailCards < 0 ||
    bundle.jailCards > owner.jailCards
  ) {
    throw new IllegalMoveError('invalid trade jail cards count', command)
  }
  const seen = new Set<TileIndex>()
  for (const tileIndex of bundle.tiles) {
    if (!Number.isInteger(tileIndex) || tileIndex < 0 || tileIndex >= board.tiles.length) {
      throw new IllegalMoveError('invalid trade tile index', command)
    }
    if (seen.has(tileIndex)) {
      throw new IllegalMoveError('duplicate tile in trade bundle', command)
    }
    seen.add(tileIndex)
    if (!canTradeTile(board, state, ownerId, tileIndex)) {
      throw new IllegalMoveError('tile cannot be traded', command)
    }
  }
}

function cloneTradeBundle(bundle: TradeBundle): TradeBundle {
  return {
    cash: bundle.cash,
    tiles: [...bundle.tiles],
    jailCards: bundle.jailCards,
  }
}

type LiveAuction = Extract<Pending, { kind: 'liveAuction' }>

function findAuction(state: GameState): Extract<Pending, { kind: 'auction' }> | null {
  for (const p of state.pending) {
    if (p.kind === 'auction') return p
  }
  return null
}

function findLiveAuction(state: GameState): LiveAuction | null {
  for (const p of state.pending) {
    if (p.kind === 'liveAuction') return p
  }
  return null
}

function canOutbid(state: GameState, auction: LiveAuction, id: PlayerId): boolean {
  const p = state.players[id]
  return (
    auction.eligible.includes(id) &&
    !auction.out.includes(id) &&
    auction.leader !== id &&
    p?.status === 'active' &&
    p.cash >= auction.highBid + LIVE_BID_STEPS[0]
  )
}

/** With nobody left to outbid the leader there is nothing to count down for. */
function closeIfUncontested(
  board: Board,
  state: GameState,
  events: GameEvent[],
  auction: LiveAuction,
): void {
  if (auction.eligible.some((id) => canOutbid(state, auction, id))) return
  settleAuction(board, state, events, auction, auction.leader, auction.highBid)
}

/** Turning an offer down and answering it with other terms both refuse the price on the table. */
function rememberRefusal(state: GameState, trade: Extract<Pending, { kind: 'trade' }>): void {
  const refused = state.refusedTrades ?? []
  state.refusedTrades = refused
  const turn = state.turn.index
  for (const tile of trade.request.tiles) {
    const known = refused.find((r) => r.from === trade.from && r.to === trade.to && r.tile === tile)
    if (!known) {
      refused.push({ from: trade.from, to: trade.to, tile, turn, times: 1 })
    } else if (known.turn !== turn) {
      known.turn = turn
      known.times += 1
    }
  }
}

function findPlayerPending(state: GameState, player: PlayerId): Pending | null {
  for (const p of state.pending) {
    if ('player' in p && p.player === player) return p
  }
  return null
}

export function createGame(config: GameConfig): Step {
  const { board, decks, settings, players, seed } = config
  if (players.length < 2) {
    throw new RangeError('At least 2 players are required')
  }
  if (players.length > settings.maxPlayers) {
    throw new RangeError(`Too many players (${players.length} > ${settings.maxPlayers})`)
  }
  if (board.tiles.length < 2) {
    throw new RangeError('Board must have at least 2 tiles')
  }

  const rng = seedRng(seed)
  const luckDeck = shuffleInPlace(deckCardIndexes(decks, 'luck'), rng)
  const marketDeck = shuffleInPlace(deckCardIndexes(decks, 'market'), rng)

  const playerStates: PlayerState[] = players.map((init, idx) => ({
    id: idx,
    name: init.name,
    color: init.color ?? PALETTE[idx % PALETTE.length] ?? '#94a3b8',
    token: init.token ?? TOKENS[idx % TOKENS.length] ?? `t${idx}`,
    isBot: Boolean(init.isBot),
    cash: settings.startingCash,
    pos: 0,
    inJail: false,
    jailAttempts: 0,
    jailCards: 0,
    doubles: 0,
    laps: 0,
    status: 'active',
  }))

  const tileStates: TileState[] = board.tiles.map(() => ({
    owner: null,
    mortgaged: false,
    houses: 0,
  }))

  const turnOrder = playerStates.map((_, idx) => idx)
  if (settings.randomizeTurnOrder) {
    shuffleInPlace(turnOrder, rng)
  }
  const firstPlayer = turnOrder[0] ?? 0

  if (settings.startingProperties > 0) {
    const buyables: TileIndex[] = []
    for (const [i, tile] of board.tiles.entries()) {
      if (isBuyable(tile)) buyables.push(i)
    }
    shuffleInPlace(buyables, rng)
    const perPlayer = Math.min(
      settings.startingProperties,
      Math.floor(buyables.length / playerStates.length),
    )
    let dealIdx = 0
    for (let round = 0; round < perPlayer; round++) {
      for (const pid of turnOrder) {
        const tileIdx = buyables[dealIdx]
        dealIdx += 1
        if (tileIdx !== undefined && tileStates[tileIdx]) {
          tileStates[tileIdx].owner = pid
        }
      }
    }
  }

  const state: GameState = {
    v: 1,
    modeId: config.modeId ?? 'custom',
    boardId: board.id,
    settings: cloneValue(settings),
    rng,
    epoch: 0,
    players: playerStates,
    tiles: tileStates,
    turn: { player: firstPlayer, index: 0 },
    ...(settings.randomizeTurnOrder ? { turnOrder } : {}),
    pending: [{ id: 1, kind: 'roll', player: firstPlayer }],
    resume: null,
    decks: { luck: luckDeck, market: marketDeck },
    pot: 0,
    bank: -playerStates.length * settings.startingCash,
    seq: 0,
    nextId: 2,
    winner: null,
    lastRoll: null,
    turnTrades: 0,
  }

  const events: GameEvent[] = [
    { type: 'gameStarted' },
    { type: 'turnStarted', player: firstPlayer, index: 0 },
  ]

  return { game: { board, decks, state }, events }
}

export function apply(game: Game, command: Command): Step {
  const { board, decks } = game
  const state = cloneValue(game.state)
  const events: GameEvent[] = []

  if (state.winner !== null) {
    throw new IllegalMoveError('game has already ended', command)
  }

  const player = state.players[command.player]
  if (player?.status !== 'active') {
    throw new IllegalMoveError('player is not active', command)
  }

  switch (command.type) {
    case 'roll': {
      const pend = findPlayerPending(state, command.player)
      if (!pend || (pend.kind !== 'roll' && pend.kind !== 'jail')) {
        throw new IllegalMoveError('cannot roll right now', command)
      }
      if (pend.kind === 'jail' && player.jailAttempts >= state.settings.maxJailTurns) {
        throw new IllegalMoveError('all jail roll attempts used', command)
      }

      const dice = rollDice(state.rng)
      const sum = dice[0] + dice[1]
      const doubles = dice[0] === dice[1]
      const isSnakeEyes = dice[0] === 1 && dice[1] === 1
      state.lastRoll = { player: command.player, dice }
      events.push({ type: 'diceRolled', player: command.player, dice, doubles })

      if (pend.kind === 'jail') {
        if (doubles) {
          if (isSnakeEyes && state.settings.snakeEyesBonus > 0) {
            pushCash(state, events, command.player, state.settings.snakeEyesBonus, 'bonus')
          }
          player.inJail = false
          player.jailAttempts = 0
          player.doubles = 0
          events.push({ type: 'jailReleased', player: command.player, reason: 'doubles' })
          moveForward(board, state, events, command.player, sum, true)
          const outcome = resolveLanding(board, decks, state, events, command.player, sum, false)
          finishLandingOutcome(board, state, events, command.player, outcome, false)
        } else {
          player.jailAttempts += 1
          if (player.jailAttempts >= state.settings.maxJailTurns) {
            const fine = state.settings.jailFine
            const toPot = state.settings.freeParkingJackpot
            const fineResult = settlePayment(
              board,
              state,
              events,
              command.player,
              fine,
              'bank',
              'fine',
              toPot,
              true,
            )
            if (fineResult === 'paid') {
              player.inJail = false
              player.jailAttempts = 0
              player.doubles = 0
              events.push({ type: 'jailReleased', player: command.player, reason: 'served' })
              moveForward(board, state, events, command.player, sum, true)
              const outcome = resolveLanding(
                board,
                decks,
                state,
                events,
                command.player,
                sum,
                false,
              )
              finishLandingOutcome(board, state, events, command.player, outcome, false)
            } else if (fineResult === 'debt') {
              // Debt interrupted the forced move; store it to execute after payDebt.
              state.resume = { player: command.player, moveBy: sum }
            } else if (fineResult === 'bankrupt' && state.winner === null) {
              advanceTurn(board, state, events)
            }
          } else {
            state.pending = [{ id: nextPendingId(state), kind: 'manage', player: command.player }]
          }
        }
        break
      }

      // Normal roll
      if (doubles) {
        player.doubles += 1
        if (state.settings.tripleDoublesToJail && player.doubles >= 3) {
          sendToJail(board, state, events, command.player, 'doubles')
          events.push({ type: 'turnEnded', player: command.player })
          advanceTurn(board, state, events)
          break
        }
      } else {
        player.doubles = 0
      }

      if (isSnakeEyes && state.settings.snakeEyesBonus > 0) {
        pushCash(state, events, command.player, state.settings.snakeEyesBonus, 'bonus')
      }

      moveForward(board, state, events, command.player, sum, true)
      const outcome = resolveLanding(board, decks, state, events, command.player, sum, doubles)
      finishLandingOutcome(board, state, events, command.player, outcome, doubles)
      break
    }

    case 'payJailFine': {
      const pend = findPlayerPending(state, command.player)
      if (pend?.kind !== 'jail') {
        throw new IllegalMoveError('not in jail decision', command)
      }
      const fine = state.settings.jailFine
      if (player.cash < fine) {
        throw new IllegalMoveError('cannot afford jail fine', command)
      }
      pushCash(state, events, command.player, -fine, 'fine', state.settings.freeParkingJackpot)
      player.inJail = false
      player.jailAttempts = 0
      player.doubles = 0
      events.push({ type: 'jailReleased', player: command.player, reason: 'fine' })
      state.pending = [{ id: nextPendingId(state), kind: 'roll', player: command.player }]
      break
    }

    case 'useJailCard': {
      const pend = findPlayerPending(state, command.player)
      if (pend?.kind !== 'jail') {
        throw new IllegalMoveError('not in jail decision', command)
      }
      if (player.jailCards < 1) {
        throw new IllegalMoveError('no jail card available', command)
      }
      player.jailCards -= 1
      player.inJail = false
      player.jailAttempts = 0
      player.doubles = 0
      events.push({ type: 'jailReleased', player: command.player, reason: 'card' })
      state.pending = [{ id: nextPendingId(state), kind: 'roll', player: command.player }]
      break
    }

    case 'buy': {
      const pend = findPlayerPending(state, command.player)
      if (pend?.kind !== 'buy') {
        throw new IllegalMoveError('no tile available to buy', command)
      }
      if (player.cash < pend.price) {
        throw new IllegalMoveError('cannot afford property', command)
      }
      const st = state.tiles[pend.tile]
      if (!st || st.owner !== null) {
        throw new IllegalMoveError('tile is already owned', command)
      }
      st.owner = command.player
      pushCash(state, events, command.player, -pend.price, 'buy')
      events.push({
        type: 'bought',
        player: command.player,
        tile: pend.tile,
        price: pend.price,
        via: 'buy',
      })
      if (checkMonopolyWin(board, state, events, [command.player])) {
        break
      }
      finishTurnStep(board, state, events, command.player, player.doubles > 0)
      break
    }

    case 'decline': {
      const pend = findPlayerPending(state, command.player)
      if (pend?.kind !== 'buy') {
        throw new IllegalMoveError('no buy decision to decline', command)
      }
      if (state.settings.auction) {
        const live = state.settings.auctionStyle === 'live'
        const entry = live ? LIVE_BID_STEPS[0] : MIN_AUCTION_BID
        const eligible = activePlayers(state)
          .filter((p) => p.cash >= entry)
          .map((p) => p.id)
        if (eligible.length > 0 && live) {
          state.pending = [
            {
              id: nextPendingId(state),
              kind: 'liveAuction',
              tile: pend.tile,
              eligible,
              highBid: 0,
              leader: null,
              out: [],
            },
          ]
          events.push({ type: 'auctionStarted', tile: pend.tile, eligible })
          break
        }
        if (eligible.length > 0) {
          state.pending = [
            {
              id: nextPendingId(state),
              kind: 'auction',
              tile: pend.tile,
              minBid: MIN_AUCTION_BID,
              eligible,
              responses: {},
            },
          ]
          events.push({ type: 'auctionStarted', tile: pend.tile, eligible })
          break
        }
      }
      finishTurnStep(board, state, events, command.player, player.doubles > 0)
      break
    }

    case 'buyout': {
      const pend = findPlayerPending(state, command.player)
      if (pend?.kind !== 'buyout') {
        throw new IllegalMoveError('no buyout decision available', command)
      }
      if (player.cash < pend.price) {
        throw new IllegalMoveError('cannot afford buyout', command)
      }
      const st = state.tiles[pend.tile]
      const tile = board.tiles[pend.tile]
      const seller = state.players[pend.owner]
      if (
        !st ||
        !tile ||
        !isBuyable(tile) ||
        st.owner !== pend.owner ||
        st.mortgaged ||
        (tile.kind === 'property' && st.houses >= 5) ||
        seller?.status !== 'active'
      ) {
        throw new IllegalMoveError('tile is not eligible for buyout', command)
      }
      player.cash -= pend.price
      seller.cash += pend.price
      st.owner = command.player
      events.push({
        type: 'cash',
        player: command.player,
        amount: -pend.price,
        reason: 'buyout',
      })
      events.push({
        type: 'cash',
        player: pend.owner,
        amount: pend.price,
        reason: 'buyout',
      })
      events.push({
        type: 'boughtOut',
        buyer: command.player,
        seller: pend.owner,
        tile: pend.tile,
        price: pend.price,
      })
      if (checkMonopolyWin(board, state, events, [command.player])) {
        break
      }
      finishTurnStep(board, state, events, command.player, player.doubles > 0)
      break
    }

    case 'declineBuyout': {
      const pend = findPlayerPending(state, command.player)
      if (pend?.kind !== 'buyout') {
        throw new IllegalMoveError('no buyout decision to decline', command)
      }
      finishTurnStep(board, state, events, command.player, player.doubles > 0)
      break
    }

    case 'bid': {
      const floor = findLiveAuction(state)
      if (floor) {
        if (!canOutbid(state, floor, command.player)) {
          throw new IllegalMoveError('player cannot bid now', command)
        }
        // Bids name the full price the bidder saw, so a race never costs more than they agreed to.
        if (
          !Number.isInteger(command.amount) ||
          command.amount < floor.highBid + LIVE_BID_STEPS[0] ||
          command.amount > player.cash
        ) {
          throw new IllegalMoveError('bid amount out of range', command)
        }
        floor.highBid = command.amount
        floor.leader = command.player
        events.push({ type: 'bid', player: command.player, amount: command.amount })
        closeIfUncontested(board, state, events, floor)
        break
      }
      const auction = findAuction(state)
      if (!auction) throw new IllegalMoveError('no active auction', command)
      if (!auction.eligible.includes(command.player)) {
        throw new IllegalMoveError('player not eligible for auction', command)
      }
      if (auction.responses[command.player] !== undefined) {
        throw new IllegalMoveError('player already answered auction', command)
      }
      if (
        !Number.isInteger(command.amount) ||
        command.amount < auction.minBid ||
        command.amount > player.cash
      ) {
        throw new IllegalMoveError('bid amount out of range', command)
      }
      auction.responses[command.player] = command.amount
      events.push({ type: 'bid', player: command.player, amount: command.amount })
      if (auction.eligible.every((id) => auction.responses[id] !== undefined)) {
        finalizeAuction(board, state, events, auction)
      }
      break
    }

    case 'hammer': {
      const floor = findLiveAuction(state)
      if (!floor) throw new IllegalMoveError('no live auction', command)
      if (command.amount !== floor.highBid) {
        throw new IllegalMoveError('a newer bid is on the table', command)
      }
      settleAuction(board, state, events, floor, floor.leader, floor.highBid)
      break
    }

    case 'pass': {
      const floor = findLiveAuction(state)
      if (floor) {
        if (
          !floor.eligible.includes(command.player) ||
          floor.out.includes(command.player) ||
          floor.leader === command.player
        ) {
          throw new IllegalMoveError('player cannot pass now', command)
        }
        floor.out.push(command.player)
        events.push({ type: 'bid', player: command.player, amount: 'pass' })
        closeIfUncontested(board, state, events, floor)
        break
      }
      const auction = findAuction(state)
      if (!auction) throw new IllegalMoveError('no active auction', command)
      if (!auction.eligible.includes(command.player)) {
        throw new IllegalMoveError('player not eligible for auction', command)
      }
      if (auction.responses[command.player] !== undefined) {
        throw new IllegalMoveError('player already answered auction', command)
      }
      auction.responses[command.player] = 'pass'
      events.push({ type: 'bid', player: command.player, amount: 'pass' })
      if (auction.eligible.every((id) => auction.responses[id] !== undefined)) {
        finalizeAuction(board, state, events, auction)
      }
      break
    }

    case 'build': {
      const pend = findPlayerPending(state, command.player)
      if (pend?.kind !== 'manage') {
        throw new IllegalMoveError('can only build during manage step', command)
      }
      if (!canBuild(board, state, command.player, command.tile)) {
        throw new IllegalMoveError('cannot build on that tile', command)
      }
      const tile = board.tiles[command.tile] as Extract<Tile, { kind: 'property' }>
      const st = state.tiles[command.tile] as TileState
      st.houses += 1
      pushCash(state, events, command.player, -tile.houseCost, 'build')
      events.push({ type: 'built', player: command.player, tile: command.tile, houses: st.houses })
      break
    }

    case 'sellHouses': {
      const pend = findPlayerPending(state, command.player)
      if (!pend || (pend.kind !== 'manage' && pend.kind !== 'debt' && pend.kind !== 'buy')) {
        throw new IllegalMoveError('cannot sell houses right now', command)
      }
      if (!canSellHouses(board, state, command.player, command.tile)) {
        throw new IllegalMoveError('cannot sell house on that tile', command)
      }
      const tile = board.tiles[command.tile] as Extract<Tile, { kind: 'property' }>
      const st = state.tiles[command.tile] as TileState
      st.houses -= 1
      pushCash(state, events, command.player, houseRefund(tile.houseCost), 'sell')
      events.push({
        type: 'soldHouses',
        player: command.player,
        tile: command.tile,
        houses: st.houses,
      })
      break
    }

    case 'mortgage': {
      const pend = findPlayerPending(state, command.player)
      if (!pend || (pend.kind !== 'manage' && pend.kind !== 'debt' && pend.kind !== 'buy')) {
        throw new IllegalMoveError('cannot mortgage right now', command)
      }
      if (!canMortgage(board, state, command.player, command.tile)) {
        throw new IllegalMoveError('cannot mortgage that tile', command)
      }
      const tile = board.tiles[command.tile] as Extract<
        Tile,
        { kind: 'property' | 'rail' | 'utility' }
      >
      const st = state.tiles[command.tile] as TileState
      st.mortgaged = true
      pushCash(state, events, command.player, mortgageValue(tile.price), 'mortgage')
      events.push({ type: 'mortgaged', player: command.player, tile: command.tile })
      break
    }

    case 'unmortgage': {
      const pend = findPlayerPending(state, command.player)
      if (pend?.kind !== 'manage') {
        throw new IllegalMoveError('can only unmortgage during manage step', command)
      }
      if (!canUnmortgage(board, state, command.player, command.tile)) {
        throw new IllegalMoveError('cannot unmortgage that tile', command)
      }
      const tile = board.tiles[command.tile] as Extract<
        Tile,
        { kind: 'property' | 'rail' | 'utility' }
      >
      const st = state.tiles[command.tile] as TileState
      st.mortgaged = false
      pushCash(
        state,
        events,
        command.player,
        -unmortgageCost(tile.price, state.settings.mortgageFee),
        'unmortgage',
      )
      events.push({ type: 'unmortgaged', player: command.player, tile: command.tile })
      break
    }

    case 'payDebt': {
      const pend = findPlayerPending(state, command.player)
      if (pend?.kind !== 'debt') {
        throw new IllegalMoveError('no debt to pay', command)
      }
      if (player.cash < pend.amount) {
        throw new IllegalMoveError('not enough cash to pay debt', command)
      }
      if (pend.splitTo && pend.splitTo.length > 0) {
        player.cash -= pend.amount
        events.push({
          type: 'cash',
          player: command.player,
          amount: -pend.amount,
          reason: 'transfer',
        })
        const per = Math.floor(pend.amount / pend.splitTo.length)
        let distributed = 0
        for (const recipientId of pend.splitTo) {
          const rec = state.players[recipientId]
          if (rec && rec.status === 'active' && per > 0) {
            rec.cash += per
            distributed += per
            events.push({ type: 'cash', player: recipientId, amount: per, reason: 'transfer' })
          }
        }
        state.bank += pend.amount - distributed
      } else if (pend.creditor === 'bank') {
        pushCash(
          state,
          events,
          command.player,
          -pend.amount,
          'fine',
          state.settings.freeParkingJackpot && state.resume !== null,
        )
      } else {
        const cred = state.players[pend.creditor]
        if (cred && cred.status === 'active') {
          player.cash -= pend.amount
          cred.cash += pend.amount
          events.push({
            type: 'cash',
            player: command.player,
            amount: -pend.amount,
            reason: 'transfer',
          })
          events.push({
            type: 'cash',
            player: pend.creditor,
            amount: pend.amount,
            reason: 'transfer',
          })
        } else {
          pushCash(state, events, command.player, -pend.amount, 'transfer')
        }
      }
      events.push({
        type: 'debtPaid',
        player: command.player,
        creditor: pend.creditor,
        amount: pend.amount,
      })

      if (state.resume && state.resume.player === command.player) {
        const moveBy = state.resume.moveBy
        state.resume = null
        player.inJail = false
        player.jailAttempts = 0
        player.doubles = 0
        events.push({ type: 'jailReleased', player: command.player, reason: 'served' })
        moveForward(board, state, events, command.player, moveBy, true)
        const outcome = resolveLanding(board, decks, state, events, command.player, moveBy, false)
        finishLandingOutcome(board, state, events, command.player, outcome, false)
      } else {
        finishTurnStep(board, state, events, command.player, player.doubles > 0)
      }
      break
    }

    case 'bankrupt': {
      const pend = findPlayerPending(state, command.player)
      if (pend?.kind !== 'debt') {
        throw new IllegalMoveError('cannot declare bankruptcy without debt', command)
      }
      if (pend.splitTo && pend.splitTo.length > 0) {
        bankruptToSplit(board, state, events, command.player, pend.splitTo)
      } else {
        bankruptPlayer(board, state, events, command.player, pend.creditor)
      }
      if (state.winner === null) {
        advanceTurn(board, state, events)
      }
      break
    }

    case 'endTurn': {
      const pend = findPlayerPending(state, command.player)
      if (pend?.kind !== 'manage') {
        throw new IllegalMoveError('cannot end turn right now', command)
      }
      events.push({ type: 'turnEnded', player: command.player })
      advanceTurn(board, state, events)
      break
    }

    case 'proposeTrade': {
      if (!state.settings.allowTrading) {
        throw new IllegalMoveError('trading is disabled', command)
      }
      const pend = findPlayerPending(state, command.player)
      if (pend?.kind !== 'manage') {
        throw new IllegalMoveError('can only propose a trade during manage step', command)
      }
      if (command.to === command.player) {
        throw new IllegalMoveError('cannot trade with yourself', command)
      }
      const target = state.players[command.to]
      if (target?.status !== 'active') {
        throw new IllegalMoveError('trade target is not active', command)
      }
      if (isTradeBundleEmpty(command.offer) && isTradeBundleEmpty(command.request)) {
        throw new IllegalMoveError('trade cannot be empty on both sides', command)
      }
      validateTradeBundle(board, state, command.player, command.offer, command)
      validateTradeBundle(board, state, command.to, command.request, command)

      const offer = cloneTradeBundle(command.offer)
      const request = cloneTradeBundle(command.request)
      const tradeId = nextPendingId(state)
      state.turnTrades = (state.turnTrades ?? 0) + 1
      state.pending = [
        {
          id: tradeId,
          kind: 'trade',
          player: command.to,
          from: command.player,
          to: command.to,
          offer,
          request,
        },
      ]
      events.push({
        type: 'tradeProposed',
        tradeId,
        from: command.player,
        to: command.to,
        offer: cloneTradeBundle(offer),
        request: cloneTradeBundle(request),
      })
      break
    }

    case 'acceptTrade': {
      const trade = findTrade(state)
      if (!trade || trade.id !== command.tradeId) {
        throw new IllegalMoveError('no matching pending trade', command)
      }
      if (command.player !== trade.to) {
        throw new IllegalMoveError('only the recipient may accept a trade', command)
      }
      validateTradeBundle(board, state, trade.from, trade.offer, command)
      validateTradeBundle(board, state, trade.to, trade.request, command)

      const fromPlayer = state.players[trade.from] as PlayerState
      const toPlayer = state.players[trade.to] as PlayerState
      const net = trade.request.cash - trade.offer.cash
      if (net !== 0) {
        fromPlayer.cash += net
        toPlayer.cash -= net
        events.push({ type: 'cash', player: trade.from, amount: net, reason: 'trade' })
        events.push({ type: 'cash', player: trade.to, amount: -net, reason: 'trade' })
      }
      for (const tileIndex of trade.offer.tiles) {
        const st = state.tiles[tileIndex]
        if (st) st.owner = trade.to
      }
      for (const tileIndex of trade.request.tiles) {
        const st = state.tiles[tileIndex]
        if (st) st.owner = trade.from
      }
      fromPlayer.jailCards += trade.request.jailCards - trade.offer.jailCards
      toPlayer.jailCards += trade.offer.jailCards - trade.request.jailCards

      events.push({
        type: 'tradeAccepted',
        tradeId: trade.id,
        from: trade.from,
        to: trade.to,
        offer: cloneTradeBundle(trade.offer),
        request: cloneTradeBundle(trade.request),
      })
      if (checkMonopolyWin(board, state, events, [trade.from, trade.to])) {
        break
      }
      state.pending = [{ id: nextPendingId(state), kind: 'manage', player: state.turn.player }]
      break
    }

    case 'rejectTrade': {
      const trade = findTrade(state)
      if (!trade || trade.id !== command.tradeId) {
        throw new IllegalMoveError('no matching pending trade', command)
      }
      if (command.player !== trade.to) {
        throw new IllegalMoveError('only the recipient may reject a trade', command)
      }
      rememberRefusal(state, trade)
      events.push({
        type: 'tradeRejected',
        tradeId: trade.id,
        from: trade.from,
        to: trade.to,
      })
      state.pending = [{ id: nextPendingId(state), kind: 'manage', player: state.turn.player }]
      break
    }

    case 'cancelTrade': {
      const trade = findTrade(state)
      if (!trade || trade.id !== command.tradeId) {
        throw new IllegalMoveError('no matching pending trade', command)
      }
      if (command.player !== trade.from) {
        throw new IllegalMoveError('only the proposer may cancel a trade', command)
      }
      events.push({
        type: 'tradeCancelled',
        tradeId: trade.id,
        from: trade.from,
        to: trade.to,
      })
      state.pending = [{ id: nextPendingId(state), kind: 'manage', player: state.turn.player }]
      break
    }

    case 'counterTrade': {
      const trade = findTrade(state)
      if (!trade || trade.id !== command.tradeId) {
        throw new IllegalMoveError('no matching pending trade', command)
      }
      if (command.player !== trade.to) {
        throw new IllegalMoveError('only the recipient may counter a trade', command)
      }
      if (isTradeBundleEmpty(command.offer) && isTradeBundleEmpty(command.request)) {
        throw new IllegalMoveError('counter trade cannot be empty on both sides', command)
      }
      const nextTo = trade.from
      validateTradeBundle(board, state, command.player, command.offer, command)
      validateTradeBundle(board, state, nextTo, command.request, command)

      const offer = cloneTradeBundle(command.offer)
      const request = cloneTradeBundle(command.request)
      rememberRefusal(state, trade)
      const newTradeId = nextPendingId(state)
      state.turnTrades = (state.turnTrades ?? 0) + 1
      state.pending = [
        {
          id: newTradeId,
          kind: 'trade',
          player: nextTo,
          from: command.player,
          to: nextTo,
          offer,
          request,
        },
      ]
      events.push({
        type: 'tradeCountered',
        tradeId: newTradeId,
        previousTradeId: trade.id,
        from: command.player,
        to: nextTo,
        offer: cloneTradeBundle(offer),
        request: cloneTradeBundle(request),
      })
      break
    }
  }

  state.seq += 1
  return { game: { board, decks, state }, events }
}

export function legalMoves(game: Game, player: PlayerId): Command[] {
  const { board, state } = game
  if (state.winner !== null) return []
  const p = state.players[player]
  if (p?.status !== 'active') return []

  const auction = findAuction(state)
  if (auction) {
    if (!auction.eligible.includes(player) || auction.responses[player] !== undefined) {
      return []
    }
    const moves: Command[] = [{ type: 'pass', player }]
    if (p.cash >= auction.minBid) {
      moves.unshift({ type: 'bid', player, amount: auction.minBid })
    }
    return moves
  }

  const floor = findLiveAuction(state)
  if (floor) {
    if (!canOutbid(state, floor, player)) return []
    return [
      ...LIVE_BID_STEPS.map((step) => floor.highBid + step)
        .filter((amount) => amount <= p.cash)
        .map((amount): Command => ({ type: 'bid', player, amount })),
      { type: 'pass', player },
    ]
  }

  const trade = findTrade(state)
  if (trade) {
    if (player === trade.to) {
      return [
        { type: 'acceptTrade', player, tradeId: trade.id },
        { type: 'rejectTrade', player, tradeId: trade.id },
      ]
    }
    if (player === trade.from) {
      return [{ type: 'cancelTrade', player, tradeId: trade.id }]
    }
    return []
  }

  const pend = findPlayerPending(state, player)
  if (!pend) return []

  switch (pend.kind) {
    case 'roll':
      return [{ type: 'roll', player }]
    case 'jail': {
      const moves: Command[] = []
      if (p.cash >= state.settings.jailFine) {
        moves.push({ type: 'payJailFine', player })
      }
      if (p.jailCards > 0) {
        moves.push({ type: 'useJailCard', player })
      }
      if (p.jailAttempts < state.settings.maxJailTurns) {
        moves.push({ type: 'roll', player })
      }
      return moves
    }
    case 'buy': {
      const moves: Command[] = []
      if (p.cash >= pend.price) {
        moves.push({ type: 'buy', player })
      }
      moves.push({ type: 'decline', player })
      for (let i = 0; i < board.tiles.length; i++) {
        if (canSellHouses(board, state, player, i)) {
          moves.push({ type: 'sellHouses', player, tile: i })
        }
        if (canMortgage(board, state, player, i)) moves.push({ type: 'mortgage', player, tile: i })
      }
      return moves
    }
    case 'buyout': {
      const moves: Command[] = []
      if (p.cash >= pend.price) {
        moves.push({ type: 'buyout', player })
      }
      moves.push({ type: 'declineBuyout', player })
      return moves
    }
    case 'manage': {
      const moves: Command[] = []
      for (let i = 0; i < board.tiles.length; i++) {
        if (canBuild(board, state, player, i)) moves.push({ type: 'build', player, tile: i })
        if (canSellHouses(board, state, player, i)) {
          moves.push({ type: 'sellHouses', player, tile: i })
        }
        if (canMortgage(board, state, player, i)) moves.push({ type: 'mortgage', player, tile: i })
        if (canUnmortgage(board, state, player, i)) {
          moves.push({ type: 'unmortgage', player, tile: i })
        }
      }
      moves.push({ type: 'endTurn', player })
      return moves
    }
    case 'debt': {
      const moves: Command[] = []
      if (p.cash >= pend.amount) {
        moves.push({ type: 'payDebt', player })
      }
      for (let i = 0; i < board.tiles.length; i++) {
        if (canSellHouses(board, state, player, i)) {
          moves.push({ type: 'sellHouses', player, tile: i })
        }
        if (canMortgage(board, state, player, i)) moves.push({ type: 'mortgage', player, tile: i })
      }
      moves.push({ type: 'bankrupt', player })
      return moves
    }
    case 'auction':
    case 'liveAuction':
    case 'trade':
      return []
  }
}
