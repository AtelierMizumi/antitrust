import { describe, expect, it } from 'vitest'
import {
  BOARDS,
  BoardSchema,
  classicBoard,
  classicMode,
  DecksSchema,
  getBoardById,
  getDecksForBoard,
  hardcoreMode,
  houseRulesMode,
  MODES,
  mini24Board,
  quickMode,
  SettingsSchema,
  saigonBoard,
} from '../src'
import { hanoiBoard } from '../src/boards/hanoi'
import { defaultDecks } from '../src/decks'

const corners = ['start', 'jail', 'parking', 'goToJail']

describe('default board', () => {
  it('is a valid 40-tile loop with corners in the right places', () => {
    const board = BoardSchema.parse(hanoiBoard)
    expect(board.tiles).toHaveLength(40)
    expect(board.tiles[0]?.kind).toBe('start')
    expect(board.tiles[10]?.kind).toBe('jail')
    expect(board.tiles[20]?.kind).toBe('parking')
    expect(board.tiles[30]?.kind).toBe('goToJail')
    expect(board.tiles.filter((t) => corners.includes(t.kind))).toHaveLength(4)
  })

  it('references only declared groups and gives every property group at least two streets', () => {
    const board = BoardSchema.parse(hanoiBoard)
    const groups = new Map<string, number>()
    for (const tile of board.tiles) {
      if (tile.kind === 'property' || tile.kind === 'rail' || tile.kind === 'utility') {
        expect(board.groups[tile.group]).toBeDefined()
        groups.set(tile.group, (groups.get(tile.group) ?? 0) + 1)
      }
    }
    expect(board.groups.rail?.type).toBe('rail')
    expect(groups.get('rail')).toBe(4)
    expect(groups.get('utility')).toBe(2)
    for (const [id, size] of groups) {
      if (id === 'utility') continue
      expect(size, `${id} has ${size} tiles`).toBeGreaterThanOrEqual(2)
    }
  })
})

describe('default decks', () => {
  it('has ten cards per deck with unique ids and effects that stay on the board', () => {
    const decks = DecksSchema.parse(defaultDecks)
    expect(decks.filter((c) => c.deck === 'luck')).toHaveLength(10)
    expect(decks.filter((c) => c.deck === 'market')).toHaveLength(10)
    expect(new Set(decks.map((c) => c.id)).size).toBe(decks.length)
    for (const card of decks) {
      for (const effect of card.effects) {
        if (effect.kind === 'moveTo') expect(effect.tile).toBeLessThan(40)
      }
    }
  })
})

describe('modes and settings defaults', () => {
  it('defaults legacy and custom-rule fields to classic rules', () => {
    const parsed = SettingsSchema.parse({
      maxPlayers: 4,
      startingCash: 1500,
      goSalary: 200,
      landOnGoBonus: 0,
      freeParkingJackpot: false,
      doubleRentOnFullSet: true,
      evenBuild: true,
      auction: true,
      jailFine: 50,
    })
    expect(parsed.turnLimit).toBe(0)
    expect(parsed.bankruptciesToEnd).toBe(0)
    expect(parsed.turnTimerSeconds).toBe(0)
    expect(parsed.allowMortgage).toBe(true)
    expect(parsed.mortgageFee).toBe(true)
    expect(parsed.noRentInJail).toBe(false)
    expect(parsed.allowTrading).toBe(true)
    expect(parsed.allowBuyout).toBe(false)
    expect(parsed.randomizeTurnOrder).toBe(false)
    expect(parsed.requireMonopolyToBuild).toBe(true)
    expect(parsed.startingProperties).toBe(0)
    expect(parsed.monopolyWinCount).toBe(0)
    expect(parsed.bankruptcyAssets).toBe('creditor')
    expect(parsed.snakeEyesBonus).toBe(0)
    expect(parsed.firstLapNoBuy).toBe(false)
    expect(parsed.tripleDoublesToJail).toBe(true)
    expect(parsed.maxJailTurns).toBe(3)

    const withBuyout = SettingsSchema.parse({ ...classicMode.settings, allowBuyout: true })
    expect(withBuyout.allowBuyout).toBe(true)
  })

  it('exports all four presets in MODES with distinct rule profiles', () => {
    expect(MODES).toEqual([classicMode, quickMode, houseRulesMode, hardcoreMode])
    for (const mode of MODES) {
      expect(mode.settings.allowBuyout).toBe(false)
    }
    expect(quickMode.id).toBe('quick')
    expect(quickMode.settings.turnLimit).toBe(36)
    expect(quickMode.settings.bankruptciesToEnd).toBe(1)
    expect(quickMode.settings.turnTimerSeconds).toBe(45)
    expect(quickMode.settings.freeParkingJackpot).toBe(true)
    expect(quickMode.settings.startingProperties).toBe(2)
    expect(quickMode.settings.maxJailTurns).toBe(2)

    expect(houseRulesMode.id).toBe('house-rules')
    expect(houseRulesMode.settings.freeParkingJackpot).toBe(true)
    expect(houseRulesMode.settings.landOnGoBonus).toBe(200)
    expect(houseRulesMode.settings.mortgageFee).toBe(false)
    expect(houseRulesMode.settings.noRentInJail).toBe(true)
    expect(houseRulesMode.settings.randomizeTurnOrder).toBe(true)
    expect(houseRulesMode.settings.monopolyWinCount).toBe(3)
    expect(houseRulesMode.settings.snakeEyesBonus).toBe(200)

    expect(hardcoreMode.id).toBe('hardcore')
    expect(hardcoreMode.settings.allowMortgage).toBe(false)
    expect(hardcoreMode.settings.freeParkingJackpot).toBe(false)
    expect(hardcoreMode.settings.noRentInJail).toBe(true)
    expect(hardcoreMode.settings.randomizeTurnOrder).toBe(true)
    expect(hardcoreMode.settings.bankruptcyAssets).toBe('bank')
    expect(hardcoreMode.settings.firstLapNoBuy).toBe(true)
    expect(hardcoreMode.settings.turnTimerSeconds).toBe(30)
  })
})

describe('multi-board catalog and matched decks', () => {
  it('exports Hanoi, Saigon, and Mini-24 boards with safe fallback lookup', () => {
    expect(BOARDS.map((b) => b.id)).toEqual(['hanoi', 'saigon', 'mini-24'])
    expect(getBoardById('saigon').id).toBe(saigonBoard.id)
    expect(getBoardById('mini-24').id).toBe(mini24Board.id)
    expect(getBoardById('unknown-map').id).toBe(classicBoard.id)
  })

  it('validates saigonBoard (40 tiles) and mini24Board (24 tiles) group integrity', () => {
    const saigon = BoardSchema.parse(saigonBoard)
    expect(saigon.tiles).toHaveLength(40)
    expect(saigon.tiles[0]?.kind).toBe('start')
    expect(saigon.tiles[10]?.kind).toBe('jail')
    expect(saigon.tiles[20]?.kind).toBe('parking')
    expect(saigon.tiles[30]?.kind).toBe('goToJail')
    expect(saigon.tiles.filter((t) => t.kind === 'rail')).toHaveLength(4)
    expect(saigon.tiles.filter((t) => t.kind === 'utility')).toHaveLength(2)
    for (const tile of saigon.tiles) {
      if (tile.kind === 'property' || tile.kind === 'rail' || tile.kind === 'utility') {
        expect(saigon.groups[tile.group]).toBeDefined()
      }
    }

    const mini = BoardSchema.parse(mini24Board)
    expect(mini.tiles).toHaveLength(24)
    expect(mini.tiles[0]?.kind).toBe('start')
    expect(mini.tiles[6]?.kind).toBe('jail')
    expect(mini.tiles[12]?.kind).toBe('parking')
    expect(mini.tiles[18]?.kind).toBe('goToJail')
    expect(mini.tiles.filter((t) => t.kind === 'rail')).toHaveLength(2)
    expect(mini.tiles.filter((t) => t.kind === 'utility')).toHaveLength(2)
    const propCounts = new Map<string, number>()
    for (const tile of mini.tiles) {
      if (tile.kind === 'property' || tile.kind === 'rail' || tile.kind === 'utility') {
        expect(mini.groups[tile.group]).toBeDefined()
      }
      if (tile.kind === 'property') {
        propCounts.set(tile.group, (propCounts.get(tile.group) ?? 0) + 1)
      }
    }
    expect(propCounts.size).toBe(6)
    for (const count of propCounts.values()) {
      expect(count).toBe(2)
    }
  })

  it('returns valid board-matched decks whose moveTo targets stay in bounds', () => {
    for (const board of BOARDS) {
      const decks = DecksSchema.parse(getDecksForBoard(board.id))
      expect(decks.filter((c) => c.deck === 'luck')).toHaveLength(10)
      expect(decks.filter((c) => c.deck === 'market')).toHaveLength(10)
      expect(new Set(decks.map((c) => c.id)).size).toBe(decks.length)
      for (const card of decks) {
        for (const effect of card.effects) {
          if (effect.kind === 'moveTo') {
            expect(effect.tile).toBeLessThan(board.tiles.length)
          }
        }
      }
    }
  })
})
