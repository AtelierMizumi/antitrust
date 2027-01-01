import { hanoiBoard } from '../boards/hanoi'
import { defaultDecks } from '../decks'
import { BoardSchema, DecksSchema, type Mode, ModeSchema } from '../schema'

/** Classic rules on the default board: the baseline every custom mode starts from. */
export const classicMode: Mode = ModeSchema.parse({
  id: 'classic',
  name: { vi: 'Cổ điển', en: 'Classic' },
  tagline: {
    vi: 'Luật quen thuộc, bảng Hà Nội, 2–4 người.',
    en: 'The familiar rules on the Hanoi board, 2–4 players.',
  },
  boardId: 'hanoi',
  settings: {
    maxPlayers: 4,
    startingCash: 1500,
    goSalary: 200,
    landOnGoBonus: 0,
    freeParkingJackpot: false,
    doubleRentOnFullSet: true,
    evenBuild: true,
    auction: true,
    jailFine: 50,
    turnLimit: 0,
    bankruptciesToEnd: 0,
    turnTimerSeconds: 0,
    allowMortgage: true,
    mortgageFee: true,
    noRentInJail: false,
    allowTrading: true,
    allowBuyout: false,
    randomizeTurnOrder: false,
    requireMonopolyToBuild: true,
    startingProperties: 0,
    monopolyWinCount: 0,
    bankruptcyAssets: 'creditor',
    snakeEyesBonus: 0,
    firstLapNoBuy: false,
    tripleDoublesToJail: true,
    maxJailTurns: 3,
  },
})

/** Fast-paced party preset: richer start, jackpot pot, turn limit, and 1-bankruptcy finish. */
export const quickMode: Mode = ModeSchema.parse({
  id: 'quick',
  name: { vi: 'Chơi nhanh', en: 'Quick Match' },
  tagline: {
    vi: '15–20 phút bùng nổ: vốn dày, hũ bạc, giới hạn 36 lượt và đếm giờ 45s.',
    en: 'Fast 15–20 min match: bigger bankroll, jackpot pot, 36-turn cap & 45s timer.',
  },
  boardId: 'hanoi',
  settings: {
    maxPlayers: 4,
    startingCash: 2000,
    goSalary: 300,
    landOnGoBonus: 200,
    freeParkingJackpot: true,
    doubleRentOnFullSet: true,
    evenBuild: true,
    auction: true,
    jailFine: 50,
    turnLimit: 36,
    bankruptciesToEnd: 1,
    turnTimerSeconds: 45,
    allowMortgage: true,
    mortgageFee: true,
    noRentInJail: false,
    allowTrading: true,
    allowBuyout: false,
    randomizeTurnOrder: false,
    requireMonopolyToBuild: true,
    startingProperties: 2,
    monopolyWinCount: 0,
    bankruptcyAssets: 'creditor',
    snakeEyesBonus: 0,
    firstLapNoBuy: false,
    tripleDoublesToJail: true,
    maxJailTurns: 2,
  },
})

/** Richup-style party preset: jackpot pot, Go bonus, no rent in jail, 0% mortgage fee, snake eyes. */
export const houseRulesMode: Mode = ModeSchema.parse({
  id: 'house-rules',
  name: { vi: 'Luật Nhà', en: 'House Rules' },
  tagline: {
    vi: 'Hũ bạc, thưởng GO, miễn lãi cầm cố, không thu thuê khi ở tù & thắng 3 bộ màu.',
    en: 'Jackpot pot, GO bonus, 0% mortgage fee, no rent in jail & 3-monopoly win.',
  },
  boardId: 'hanoi',
  settings: {
    maxPlayers: 4,
    startingCash: 1500,
    goSalary: 200,
    landOnGoBonus: 200,
    freeParkingJackpot: true,
    doubleRentOnFullSet: true,
    evenBuild: true,
    auction: true,
    jailFine: 50,
    turnLimit: 0,
    bankruptciesToEnd: 0,
    turnTimerSeconds: 0,
    allowMortgage: true,
    mortgageFee: false,
    noRentInJail: true,
    allowTrading: true,
    allowBuyout: false,
    randomizeTurnOrder: true,
    requireMonopolyToBuild: true,
    startingProperties: 0,
    monopolyWinCount: 3,
    bankruptcyAssets: 'creditor',
    snakeEyesBonus: 200,
    firstLapNoBuy: false,
    tripleDoublesToJail: true,
    maxJailTurns: 3,
  },
})

/** High-stakes competitive preset: no mortgaging, bank-reclaimed assets, 30s timer. */
export const hardcoreMode: Mode = ModeSchema.parse({
  id: 'hardcore',
  name: { vi: 'Khắc nghiệt', en: 'Hardcore' },
  tagline: {
    vi: 'Không cầm cố, đất phá sản về Ngân hàng, vòng 1 chưa mua & đếm giờ 30s.',
    en: 'No mortgages, bankrupt assets reset to bank, first-lap lock & 30s timer.',
  },
  boardId: 'hanoi',
  settings: {
    maxPlayers: 4,
    startingCash: 1500,
    goSalary: 200,
    landOnGoBonus: 0,
    freeParkingJackpot: false,
    doubleRentOnFullSet: true,
    evenBuild: true,
    auction: true,
    jailFine: 50,
    turnLimit: 0,
    bankruptciesToEnd: 0,
    turnTimerSeconds: 30,
    allowMortgage: false,
    mortgageFee: true,
    noRentInJail: true,
    allowTrading: true,
    allowBuyout: false,
    randomizeTurnOrder: true,
    requireMonopolyToBuild: true,
    startingProperties: 0,
    monopolyWinCount: 0,
    bankruptcyAssets: 'bank',
    snakeEyesBonus: 0,
    firstLapNoBuy: true,
    tripleDoublesToJail: true,
    maxJailTurns: 3,
  },
})

export const MODES: readonly Mode[] = [classicMode, quickMode, houseRulesMode, hardcoreMode]

export const classicBoard = BoardSchema.parse(hanoiBoard)
export const classicDecks = DecksSchema.parse(defaultDecks)
