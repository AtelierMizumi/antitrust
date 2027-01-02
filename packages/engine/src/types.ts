import type { Board, Decks, Settings, Tile } from '@antitrust/content'

export type PlayerId = number
export type TileIndex = number
export type Creditor = PlayerId | 'bank'

export interface PlayerInit {
  id: PlayerId
  name: string
  color?: string
  token?: string
  isBot?: boolean
}

export interface PlayerState {
  id: PlayerId
  name: string
  color: string
  token: string
  isBot: boolean
  cash: number
  pos: TileIndex
  inJail: boolean
  /** Rolls made towards doubles while jailed; three misses force the fine. */
  jailAttempts: number
  jailCards: number
  /** Consecutive doubles rolled in the current turn. */
  doubles: number
  laps: number
  status: 'active' | 'bankrupt'
}

export interface TileState {
  owner: PlayerId | null
  mortgaged: boolean
  /** 0–4 houses, 5 = hotel. */
  houses: number
}

export interface TradeBundle {
  cash: number
  tiles: TileIndex[]
  jailCards: number
}

/**
 * Everything some player still has to decide. At most one decision blocks the
 * turn, except auctions, which collect an answer from several players at once.
 */
export type Pending =
  | { id: number; kind: 'roll'; player: PlayerId }
  | { id: number; kind: 'jail'; player: PlayerId }
  | { id: number; kind: 'buy'; player: PlayerId; tile: TileIndex; price: number }
  | {
      id: number
      kind: 'buyout'
      player: PlayerId
      owner: PlayerId
      tile: TileIndex
      price: number
    }
  | {
      id: number
      kind: 'auction'
      tile: TileIndex
      minBid: number
      eligible: PlayerId[]
      responses: Partial<Record<PlayerId, number | 'pass'>>
    }
  | {
      id: number
      kind: 'liveAuction'
      tile: TileIndex
      eligible: PlayerId[]
      /** 0 until someone bids. */
      highBid: number
      leader: PlayerId | null
      /** Bidders who gave up on this tile. */
      out: PlayerId[]
    }
  | { id: number; kind: 'manage'; player: PlayerId }
  | {
      id: number
      kind: 'debt'
      player: PlayerId
      creditor: Creditor
      amount: number
      /** When set (e.g. "pay each player" card), debt distributes evenly to these recipients instead of bank. */
      splitTo?: PlayerId[]
    }
  | {
      id: number
      kind: 'trade'
      player: PlayerId
      from: PlayerId
      to: PlayerId
      offer: TradeBundle
      request: TradeBundle
    }

export interface GameState {
  v: 1
  modeId: string
  boardId: string
  settings: Settings
  /** xoshiro128** state (four uint32 words). The only secret in a hosted game. */
  rng: number[]
  /** Bumped whenever the random stream is re-seeded (e.g. after host migration). */
  epoch: number
  players: PlayerState[]
  tiles: TileState[]
  turn: { player: PlayerId; index: number }
  /** Optional shuffled turn permutation (player ids) keeping `players[id].id === id` stable. */
  turnOrder?: PlayerId[]
  pending: Pending[]
  /** Set when a debt interrupted a forced move (third failed jail roll). */
  resume: { player: PlayerId; moveBy: number } | null
  /** Card indexes per deck, drawn from the front. */
  decks: { luck: number[]; market: number[] }
  pot: number
  /** Net cash the bank has taken in (negative = the bank has paid out more). */
  bank: number
  seq: number
  nextId: number
  winner: PlayerId | null
  lastRoll: { player: PlayerId; dice: [number, number] } | null
  /** Count of trade proposals/counter-offers made during the current turn (resets on advanceTurn). */
  turnTrades?: number
  /** Tiles someone asked for and did not get, so bots can stop asking. Absent until a refusal. */
  refusedTrades?: RefusedTrade[]
}

export interface RefusedTrade {
  /** Who asked. */
  from: PlayerId
  /** Who kept the tile. */
  to: PlayerId
  tile: TileIndex
  /** `turn.index` of the latest refusal. */
  turn: number
  /** Number of turns in which this was refused. */
  times: number
}

export type Command =
  | { type: 'roll'; player: PlayerId }
  | { type: 'buy'; player: PlayerId }
  | { type: 'decline'; player: PlayerId }
  | { type: 'buyout'; player: PlayerId }
  | { type: 'declineBuyout'; player: PlayerId }
  | { type: 'bid'; player: PlayerId; amount: number }
  | { type: 'pass'; player: PlayerId }
  /**
   * Closes a live auction. Only the clock keeper (host) sends it; `amount` is the high bid it
   * counted down on, so a bid that got in first voids the hammer.
   */
  | { type: 'hammer'; player: PlayerId; amount: number }
  | { type: 'payJailFine'; player: PlayerId }
  | { type: 'useJailCard'; player: PlayerId }
  | { type: 'build'; player: PlayerId; tile: TileIndex }
  | { type: 'sellHouses'; player: PlayerId; tile: TileIndex }
  | { type: 'mortgage'; player: PlayerId; tile: TileIndex }
  | { type: 'unmortgage'; player: PlayerId; tile: TileIndex }
  | { type: 'payDebt'; player: PlayerId }
  | { type: 'bankrupt'; player: PlayerId }
  | { type: 'endTurn'; player: PlayerId }
  | {
      type: 'proposeTrade'
      player: PlayerId
      to: PlayerId
      offer: TradeBundle
      request: TradeBundle
    }
  | { type: 'acceptTrade'; player: PlayerId; tradeId: number }
  | { type: 'rejectTrade'; player: PlayerId; tradeId: number }
  | { type: 'cancelTrade'; player: PlayerId; tradeId: number }
  | {
      type: 'counterTrade'
      player: PlayerId
      tradeId: number
      offer: TradeBundle
      request: TradeBundle
    }

export type CashReason =
  | 'salary'
  | 'buy'
  | 'buyout'
  | 'auction'
  | 'rent'
  | 'tax'
  | 'card'
  | 'fine'
  | 'jackpot'
  | 'mortgage'
  | 'unmortgage'
  | 'build'
  | 'sell'
  | 'transfer'
  | 'trade'
  | 'bonus'

export type GameEvent =
  | { type: 'gameStarted' }
  | { type: 'turnStarted'; player: PlayerId; index: number }
  | { type: 'diceRolled'; player: PlayerId; dice: [number, number]; doubles: boolean }
  | { type: 'moved'; player: PlayerId; from: TileIndex; to: TileIndex; passedGo: boolean }
  | { type: 'cash'; player: PlayerId; amount: number; reason: CashReason }
  | { type: 'bought'; player: PlayerId; tile: TileIndex; price: number; via: 'buy' | 'auction' }
  | {
      type: 'boughtOut'
      buyer: PlayerId
      seller: PlayerId
      tile: TileIndex
      price: number
    }
  | { type: 'rentPaid'; from: PlayerId; to: PlayerId; tile: TileIndex; amount: number }
  | { type: 'mortgaged'; player: PlayerId; tile: TileIndex }
  | { type: 'unmortgaged'; player: PlayerId; tile: TileIndex }
  | { type: 'built'; player: PlayerId; tile: TileIndex; houses: number }
  | { type: 'soldHouses'; player: PlayerId; tile: TileIndex; houses: number }
  | { type: 'cardDrawn'; player: PlayerId; deck: 'luck' | 'market'; card: string }
  | { type: 'jailed'; player: PlayerId; reason: 'tile' | 'card' | 'doubles' }
  | {
      type: 'jailReleased'
      player: PlayerId
      reason: 'fine' | 'card' | 'doubles' | 'served'
    }
  | { type: 'auctionStarted'; tile: TileIndex; eligible: PlayerId[] }
  | { type: 'bid'; player: PlayerId; amount: number | 'pass' }
  | { type: 'auctionWon'; player: PlayerId; tile: TileIndex; amount: number }
  | { type: 'auctionEnded'; tile: TileIndex; winner: PlayerId | null }
  | { type: 'debt'; player: PlayerId; creditor: Creditor; amount: number }
  | { type: 'debtPaid'; player: PlayerId; creditor: Creditor; amount: number }
  | { type: 'bankrupt'; player: PlayerId; creditor: Creditor }
  | { type: 'turnEnded'; player: PlayerId }
  | {
      type: 'gameEnded'
      winner: PlayerId
      reason: 'lastStanding' | 'turnLimit' | 'bankruptcyLimit' | 'monopolyWin'
    }
  | {
      type: 'tradeProposed'
      tradeId: number
      from: PlayerId
      to: PlayerId
      offer: TradeBundle
      request: TradeBundle
    }
  | {
      type: 'tradeCountered'
      tradeId: number
      previousTradeId: number
      from: PlayerId
      to: PlayerId
      offer: TradeBundle
      request: TradeBundle
    }
  | {
      type: 'tradeAccepted'
      tradeId: number
      from: PlayerId
      to: PlayerId
      offer: TradeBundle
      request: TradeBundle
    }
  | { type: 'tradeRejected'; tradeId: number; from: PlayerId; to: PlayerId }
  | { type: 'tradeCancelled'; tradeId: number; from: PlayerId; to: PlayerId }

export interface GameConfig {
  modeId?: string
  board: Board
  decks: Decks
  settings: Settings
  players: PlayerInit[]
  seed: number
}

/** A tile as the engine needs it: the board definition plus its mutable state. */
export type AnyTile = Tile
