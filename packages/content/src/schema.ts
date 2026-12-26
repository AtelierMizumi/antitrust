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
  /** Declining to buy sends the tile to a sealed-bid auction. */
  auction: z.boolean(),
  jailFine: money,
  /** Optional match turn cap (`0` = unlimited). */
  turnLimit: z.number().int().min(0).max(500).default(0),
  /** End match after this many bankruptcies (`0` = last standing only). */
  bankruptciesToEnd: z.number().int().min(0).max(29).default(0),
  /** Optional per-turn countdown in seconds enforced by UI/host (`0` = off). */
  turnTimerSeconds: z.number().int().min(0).max(180).default(0),
})
export type Settings = z.infer<typeof SettingsSchema>

export const ModeSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: Localized,
  tagline: Localized,
  boardId: z.string(),
  settings: SettingsSchema,
})
export type Mode = z.infer<typeof ModeSchema>
