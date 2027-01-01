export { hanoiBoard } from './boards/hanoi'
export { mini24Board } from './boards/mini24'
export { saigonBoard } from './boards/saigon'
export { defaultDecks, getDecksForBoard, mini24Decks, saigonDecks } from './decks'
export {
  classicBoard,
  classicDecks,
  classicMode,
  hardcoreMode,
  houseRulesMode,
  MODES,
  quickMode,
} from './modes/classic'

import { mini24Board } from './boards/mini24'
import { saigonBoard } from './boards/saigon'
import { classicBoard } from './modes/classic'
import { type Board, BoardSchema } from './schema'

export const BOARDS: readonly Board[] = [
  classicBoard,
  BoardSchema.parse(saigonBoard),
  BoardSchema.parse(mini24Board),
]

export function getBoardById(boardId: string): Board {
  return BOARDS.find((b) => b.id === boardId) ?? classicBoard
}
export type {
  BankruptcyAssets,
  Board,
  Card,
  CardEffect,
  Decks,
  Mode,
  Settings,
  Tile,
  TileGroup,
} from './schema'
export {
  BoardSchema,
  CardEffectSchema,
  CardSchema,
  DecksSchema,
  Localized,
  ModeSchema,
  SettingsSchema,
  TileGroupSchema,
  TileSchema,
} from './schema'
