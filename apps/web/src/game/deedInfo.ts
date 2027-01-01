import type { Localized } from '@antitrust/content'
import type { Game, PlayerState, TileIndex } from '@antitrust/engine'
import { ownsWholeGroup, unmortgageCost } from './tileActions'

export type ActivePropertyRung = 'none' | 'base' | 'fullSet' | 'h1' | 'h2' | 'h3' | 'h4' | 'hotel'

export interface PropertyDeedInfo {
  kind: 'property'
  tileIndex: TileIndex
  name: Localized
  groupName: Localized
  groupColor: string
  price: number
  mortgageValue: number
  unmortgageCost: number
  houseCost: number
  owner: PlayerState | null
  mortgaged: boolean
  rentBlockedByJail: boolean
  allowMortgage: boolean
  mortgageFee: boolean
  allowBuyout: boolean
  buyoutPrice: number | null
  houses: number
  ownsFullSet: boolean
  doubleRentOnFullSet: boolean
  rentLadder: {
    base: number
    fullSet: number
    houses: [number, number, number, number]
    hotel: number
  }
  activeRung: ActivePropertyRung
}

export interface RailDeedInfo {
  kind: 'rail'
  tileIndex: TileIndex
  name: Localized
  price: number
  mortgageValue: number
  unmortgageCost: number
  owner: PlayerState | null
  mortgaged: boolean
  rentBlockedByJail: boolean
  allowMortgage: boolean
  mortgageFee: boolean
  allowBuyout: boolean
  buyoutPrice: number | null
  ownedInGroup: number
  rentLadder: [number, number, number, number]
  activeCount: number
}

export interface UtilityDeedInfo {
  kind: 'utility'
  tileIndex: TileIndex
  name: Localized
  price: number
  mortgageValue: number
  unmortgageCost: number
  owner: PlayerState | null
  mortgaged: boolean
  rentBlockedByJail: boolean
  allowMortgage: boolean
  mortgageFee: boolean
  allowBuyout: boolean
  buyoutPrice: number | null
  ownedInGroup: number
  multipliers: [number, number]
}

export interface TaxDeedInfo {
  kind: 'tax'
  tileIndex: TileIndex
  name: Localized
  amount: number
}

export interface StartDeedInfo {
  kind: 'start'
  tileIndex: TileIndex
  name: Localized
  goSalary: number
  landOnGoBonus: number
}

export interface JailDeedInfo {
  kind: 'jail'
  tileIndex: TileIndex
  name: Localized
  jailFine: number
}

export interface ParkingDeedInfo {
  kind: 'parking'
  tileIndex: TileIndex
  name: Localized
  freeParkingJackpot: boolean
  pot: number
}

export interface GoToJailDeedInfo {
  kind: 'goToJail'
  tileIndex: TileIndex
  name: Localized
  jailFine: number
}

export interface EventDeedInfo {
  kind: 'event'
  tileIndex: TileIndex
  name: Localized
  deck: 'luck' | 'market'
}

export type DeedInfo =
  | PropertyDeedInfo
  | RailDeedInfo
  | UtilityDeedInfo
  | TaxDeedInfo
  | StartDeedInfo
  | JailDeedInfo
  | ParkingDeedInfo
  | GoToJailDeedInfo
  | EventDeedInfo

function countOwnedInGroup(game: Game, ownerId: number, group: string): number {
  let count = 0
  for (let i = 0; i < game.board.tiles.length; i += 1) {
    const t = game.board.tiles[i]
    if (!t || (t.kind !== 'property' && t.kind !== 'rail' && t.kind !== 'utility')) continue
    if (t.group === group && game.state.tiles[i]?.owner === ownerId) {
      count += 1
    }
  }
  return count
}

function propertyActiveRung(
  owned: boolean,
  mortgaged: boolean,
  houses: number,
  fullSet: boolean,
  doubleRentOnFullSet: boolean,
): ActivePropertyRung {
  if (!owned || mortgaged) return 'none'
  if (houses >= 5) return 'hotel'
  if (houses === 4) return 'h4'
  if (houses === 3) return 'h3'
  if (houses === 2) return 'h2'
  if (houses === 1) return 'h1'
  return fullSet && doubleRentOnFullSet ? 'fullSet' : 'base'
}

export function getDeedInfo(game: Game, tileIndex: TileIndex): DeedInfo | null {
  if (tileIndex < 0 || tileIndex >= game.board.tiles.length) return null
  const tile = game.board.tiles[tileIndex]
  const st = game.state.tiles[tileIndex]
  if (!tile || !st) return null

  const owner = st.owner !== null ? (game.state.players[st.owner] ?? null) : null
  const rentBlockedByJail = Boolean(
    owner !== null && game.state.settings.noRentInJail && owner.inJail,
  )
  const allowMortgage = game.state.settings.allowMortgage
  const mortgageFee = game.state.settings.mortgageFee
  const allowBuyout = game.state.settings.allowBuyout

  switch (tile.kind) {
    case 'property': {
      const group = game.board.groups[tile.group]
      const ownsFullSet = owner !== null && ownsWholeGroup(game, owner.id, tile.group)
      const doubleRentOnFullSet = game.state.settings.doubleRentOnFullSet
      const base = tile.rent[0] ?? 0
      const buyoutPrice =
        allowBuyout && owner !== null && !st.mortgaged && st.houses < 5
          ? 2 * (tile.price + st.houses * tile.houseCost)
          : null
      return {
        kind: 'property',
        tileIndex,
        name: tile.name,
        groupName: group?.name ?? { vi: tile.group, en: tile.group },
        groupColor: group?.color ?? '#8B5A3C',
        price: tile.price,
        mortgageValue: Math.floor(tile.price / 2),
        unmortgageCost: unmortgageCost(tile.price, mortgageFee),
        houseCost: tile.houseCost,
        owner,
        mortgaged: st.mortgaged,
        rentBlockedByJail,
        allowMortgage,
        mortgageFee,
        allowBuyout,
        buyoutPrice,
        houses: st.houses,
        ownsFullSet,
        doubleRentOnFullSet,
        rentLadder: {
          base,
          fullSet: doubleRentOnFullSet ? base * 2 : base,
          houses: [tile.rent[1] ?? 0, tile.rent[2] ?? 0, tile.rent[3] ?? 0, tile.rent[4] ?? 0],
          hotel: tile.rent[5] ?? 0,
        },
        activeRung: rentBlockedByJail
          ? 'none'
          : propertyActiveRung(
              owner !== null,
              st.mortgaged,
              st.houses,
              ownsFullSet,
              doubleRentOnFullSet,
            ),
      }
    }
    case 'rail': {
      const ownedInGroup = owner !== null ? countOwnedInGroup(game, owner.id, tile.group) : 0
      const buyoutPrice = allowBuyout && owner !== null && !st.mortgaged ? 2 * tile.price : null
      return {
        kind: 'rail',
        tileIndex,
        name: tile.name,
        price: tile.price,
        mortgageValue: Math.floor(tile.price / 2),
        unmortgageCost: unmortgageCost(tile.price, mortgageFee),
        owner,
        mortgaged: st.mortgaged,
        rentBlockedByJail,
        allowMortgage,
        mortgageFee,
        allowBuyout,
        buyoutPrice,
        ownedInGroup,
        rentLadder: [tile.rent[0] ?? 0, tile.rent[1] ?? 0, tile.rent[2] ?? 0, tile.rent[3] ?? 0],
        activeCount:
          owner === null || st.mortgaged || rentBlockedByJail
            ? 0
            : Math.min(Math.max(ownedInGroup, 1), 4),
      }
    }
    case 'utility': {
      const ownedInGroup = owner !== null ? countOwnedInGroup(game, owner.id, tile.group) : 0
      const buyoutPrice = allowBuyout && owner !== null && !st.mortgaged ? 2 * tile.price : null
      return {
        kind: 'utility',
        tileIndex,
        name: tile.name,
        price: tile.price,
        mortgageValue: Math.floor(tile.price / 2),
        unmortgageCost: unmortgageCost(tile.price, mortgageFee),
        owner,
        mortgaged: st.mortgaged,
        rentBlockedByJail,
        allowMortgage,
        mortgageFee,
        allowBuyout,
        buyoutPrice,
        ownedInGroup,
        multipliers: [4, 10],
      }
    }
    case 'tax':
      return { kind: 'tax', tileIndex, name: tile.name, amount: tile.amount }
    case 'start':
      return {
        kind: 'start',
        tileIndex,
        name: tile.name,
        goSalary: game.state.settings.goSalary,
        landOnGoBonus: game.state.settings.landOnGoBonus,
      }
    case 'jail':
      return {
        kind: 'jail',
        tileIndex,
        name: tile.name,
        jailFine: game.state.settings.jailFine,
      }
    case 'parking':
      return {
        kind: 'parking',
        tileIndex,
        name: tile.name,
        freeParkingJackpot: game.state.settings.freeParkingJackpot,
        pot: game.state.pot,
      }
    case 'goToJail':
      return {
        kind: 'goToJail',
        tileIndex,
        name: tile.name,
        jailFine: game.state.settings.jailFine,
      }
    case 'event':
      return { kind: 'event', tileIndex, name: tile.name, deck: tile.deck }
  }
}
