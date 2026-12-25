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
  },
})

export const classicBoard = BoardSchema.parse(hanoiBoard)
export const classicDecks = DecksSchema.parse(defaultDecks)
