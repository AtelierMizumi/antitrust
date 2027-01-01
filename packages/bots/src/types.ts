export type BotDifficulty = 'easy' | 'normal' | 'hard'

export interface DifficultyProfile {
  /** Base fraction of goSalary kept as cash reserve. */
  reserveScale: number
  /** Multiplier applied to expected 2d6 rent ahead. */
  threatMultiplier: number
  /** Weight applied to the single worst rent/tax hit within 2-12 tiles. */
  maxHitWeight: number
  /** Multiplier applied to safety reserve when deciding to build houses. */
  buildReserveMultiplier: number
  /** Minimum value/price ratio required for a normal buy. */
  buyRatio: number
  /** Bonus fraction of tile price when buying completes player's own monopoly. */
  completeGroupBonus: number
  /** Bonus fraction of tile price per tile already owned in the group. */
  partialGroupBonus: number
  /** Bonus fraction of tile price when buying blocks an opponent's monopoly. */
  blockGroupBonus: number
  /** Multiplier applied when a group is already split with no monopoly threat. */
  contestedDiscount: number
  /** Fraction of evaluated value a bot is willing to pay in a sealed auction. */
  auctionAggression: number
  /** Whether to decline non-critical tiles when opponents can't compete in auction. */
  useBargainDecline: boolean
  /** Whether to mortgage non-essential tiles before selling houses in debt. */
  smartLiquidation: boolean
  /** Whether to prefer staying in jail when opponents have dangerous monopolies. */
  lateJailShelter: boolean
  /** Amplitude of deterministic jitter on valuation (0 = perfectly sharp). */
  noiseAmplitude: number
}

export const PROFILES: Record<BotDifficulty, DifficultyProfile> = {
  easy: {
    reserveScale: 0.9,
    threatMultiplier: 0.35,
    maxHitWeight: 0.05,
    buildReserveMultiplier: 1.85,
    buyRatio: 0.95,
    completeGroupBonus: 0.28,
    partialGroupBonus: 0.1,
    blockGroupBonus: 0.1,
    contestedDiscount: 0.85,
    auctionAggression: 0.62,
    useBargainDecline: false,
    smartLiquidation: false,
    lateJailShelter: false,
    noiseAmplitude: 0.14,
  },
  normal: {
    reserveScale: 0.65,
    threatMultiplier: 0.9,
    maxHitWeight: 0.18,
    buildReserveMultiplier: 1.15,
    buyRatio: 0.9,
    completeGroupBonus: 0.72,
    partialGroupBonus: 0.22,
    blockGroupBonus: 0.55,
    contestedDiscount: 0.72,
    auctionAggression: 0.86,
    useBargainDecline: false,
    smartLiquidation: true,
    lateJailShelter: false,
    noiseAmplitude: 0.04,
  },
  hard: {
    reserveScale: 0.55,
    threatMultiplier: 1.25,
    maxHitWeight: 0.28,
    buildReserveMultiplier: 0.9,
    buyRatio: 0.85,
    completeGroupBonus: 1.05,
    partialGroupBonus: 0.3,
    blockGroupBonus: 0.85,
    contestedDiscount: 0.65,
    auctionAggression: 1.0,
    useBargainDecline: true,
    smartLiquidation: true,
    lateJailShelter: true,
    noiseAmplitude: 0,
  },
}
