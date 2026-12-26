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
  },
})

export const MODES: readonly Mode[] = [classicMode, quickMode]

export const classicBoard = BoardSchema.parse(hanoiBoard)
export const classicDecks = DecksSchema.parse(defaultDecks)
