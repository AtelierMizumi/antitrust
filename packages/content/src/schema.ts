import { z } from 'zod'

/** Text shown to players; every string carries both UI languages. */
export const Localized = z.object({ vi: z.string().min(1), en: z.string().min(1) })
export type Localized = z.infer<typeof Localized>

const money = z.number().int().nonnegative()

/**
 * Rent ladder for a street: [base, 1 house, 2 houses, 3 houses, 4 houses, hotel].
 */
const rentLadder = z.tuple([money, money, money, money, money, money])

export const TileSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('start'), name: Localized }),
  z.object({ kind: z.literal('jail'), name: Localized }),
  z.object({ kind: z.literal('parking'), name: Localized }),
  z.object({ kind: z.literal('goToJail'), name: Localized }),
  z.object({ kind: z.literal('tax'), name: Localized, amount: money }),
  z.object({
    kind: z.literal('event'),
    name: Localized,
    deck: z.enum(['luck', 'market']),
  }),
  z.object({
    kind: z.literal('property'),
    name: Localized,
    group: z.string().min(1),
    price: money.positive(),
    houseCost: money.positive(),
    rent: rentLadder,
  }),
  z.object({
    kind: z.literal('rail'),
    name: Localized,
    group: z.string().min(1),
    price: money.positive(),
    /** Rent with 1, 2, 3, 4 rails owned by the same player. */
    rent: z.tuple([money, money, money, money]),
  }),
  z.object({
    kind: z.literal('utility'),
    name: Localized,
    group: z.string().min(1),
    price: money.positive(),
  }),
])
export type Tile = z.infer<typeof TileSchema>

export const TileGroupSchema = z.object({
  name: Localized,
  /** CSS color of the group band on the board. */
  color: z.string().min(1),
  type: z.enum(['property', 'rail', 'utility']),
})
export type TileGroup = z.infer<typeof TileGroupSchema>

export const BoardSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: Localized,
  groups: z.record(z.string(), TileGroupSchema),
  tiles: z.array(TileSchema).min(8),
})
export type Board = z.infer<typeof BoardSchema>

/** Effects a card can trigger, resolved left to right when the card is drawn. */
export const CardEffectSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('cash'), amount: z.number().int() }),
  z.object({
    kind: z.literal('moveTo'),
    tile: z.number().int().nonnegative(),
    passGo: z.boolean(),
  }),
  z.object({ kind: z.literal('moveBack'), steps: z.number().int().positive() }),
  z.object({ kind: z.literal('goToJail') }),
  z.object({ kind: z.literal('jailCard') }),
  /** Positive: collect from every other player. Negative: pay every other player. */
  z.object({ kind: z.literal('each'), amount: z.number().int() }),
  z.object({
    kind: z.literal('repairs'),
    house: money,
    hotel: money,
  }),
])
export type CardEffect = z.infer<typeof CardEffectSchema>

export const CardSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  deck: z.enum(['luck', 'market']),
  name: Localized,
  text: Localized,
  effects: z.array(CardEffectSchema).min(1),
})
export type Card = z.infer<typeof CardSchema>

export const DecksSchema = z.array(CardSchema)
export type Decks = z.infer<typeof DecksSchema>

/** Tunable rules of a game. A mode is settings + board + decks. */
export const SettingsSchema = z.object({
  maxPlayers: z.number().int().min(2).max(30),
  startingCash: money,
  goSalary: money,
  /** Extra cash for landing exactly on the start tile. */
  landOnGoBonus: money,
  /** Taxes and fines pile up on the parking tile; landing there collects the pot. */
  freeParkingJackpot: z.boolean(),
  doubleRentOnFullSet: z.boolean(),
  /** Houses may only be built so that the group stays within one house of even. */
  evenBuild: z.boolean(),
  /** Declining to buy sends the tile to auction. */
  auction: z.boolean(),
  /** `sealed`: everyone answers once, in secret. `live`: open outcry against a countdown. */
  auctionStyle: z.enum(['sealed', 'live']).default('sealed'),
  /** Live auctions: seconds without a new bid before the hammer falls. */
  auctionSeconds: z.number().int().min(3).max(30).default(8),
  jailFine: money,
  /** Optional match turn cap (`0` = unlimited). */
  turnLimit: z.number().int().min(0).max(500).default(0),
  /** End match after this many bankruptcies (`0` = last standing only). */
  bankruptciesToEnd: z.number().int().min(0).max(29).default(0),
  /** Optional per-turn countdown in seconds enforced by UI/host (`0` = off). */
  turnTimerSeconds: z.number().int().min(0).max(180).default(0),
  /** Allow mortgaging owned properties for half their price. */
  allowMortgage: z.boolean().default(true),
  /** Charge 10% unmortgage fee (`ceil(price * 11 / 20)`); off = `floor(price / 2)`. */
  mortgageFee: z.boolean().default(true),
  /** When enabled, an owner currently in jail collects no rent. */
  noRentInJail: z.boolean().default(false),
  /** Allow player-to-player trading (`proposeTrade`). */
  allowTrading: z.boolean().default(true),
  /** Allow buying out an opponent's unmortgaged tile (without hotel) for 2× invested value. */
  allowBuyout: z.boolean().default(false),
  /** Shuffle turn order at game start using the seeded RNG. */
  randomizeTurnOrder: z.boolean().default(false),
  /** Require owning the whole color set before building houses. */
  requireMonopolyToBuild: z.boolean().default(true),
  /** Deal N random buyable tiles to each player at game start (`0` = off). */
  startingProperties: z.number().int().min(0).max(3).default(0),
  /** End match immediately when a player completes N full property sets (`0` = off). */
  monopolyWinCount: z.number().int().min(0).max(8).default(0),
  /** Destination of a bankrupt player's tiles when owing another player. */
  bankruptcyAssets: z.enum(['creditor', 'bank']).default('creditor'),
  /** Bonus paid by the bank for rolling snake eyes (1+1); `0` = off. */
  snakeEyesBonus: money.default(0),
  /** Players on their first lap (`laps === 0`) cannot buy or auction unowned tiles. */
  firstLapNoBuy: z.boolean().default(false),
  /** Send a player to jail on their third consecutive double. */
  tripleDoublesToJail: z.boolean().default(true),
  /** Maximum failed roll attempts in jail before the fine and move are forced. */
  maxJailTurns: z.number().int().min(1).max(5).default(3),
})
export type Settings = z.infer<typeof SettingsSchema>
export type BankruptcyAssets = Settings['bankruptcyAssets']

export const ModeSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: Localized,
  tagline: Localized,
  boardId: z.string(),
  settings: SettingsSchema,
})
export type Mode = z.infer<typeof ModeSchema>
