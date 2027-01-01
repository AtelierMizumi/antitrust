import type { Game, PlayerId, TileIndex } from '@antitrust/engine'

/**
 * Pure validation for the property-management commands, mirroring the engine
 * rules (engine-rules-v0.md "Managing property"). The UI uses it for button
 * states and reason messages; the engine remains the source of truth.
 */

export type TileActionKind = 'build' | 'sellHouses' | 'mortgage' | 'unmortgage'

export interface TileActionCheck {
  ok: boolean
  /** i18n key explaining why the action is not allowed, null when ok. */
  reasonKey: string | null
}

/** Half the price, plus a 10% fee rounded up when `mortgageFee` is enabled (exact integer math). */
export function unmortgageCost(price: number, mortgageFee = true): number {
  return mortgageFee ? Math.ceil((price * 11) / 20) : Math.floor(price / 2)
}

/** Selling a house refunds half its cost. */
export function houseRefund(houseCost: number): number {
  return Math.floor(houseCost / 2)
}

function groupTiles(game: Game, group: string): TileIndex[] {
  const out: TileIndex[] = []
  for (const [i, tile] of game.board.tiles.entries()) {
    if (
      (tile.kind === 'property' || tile.kind === 'rail' || tile.kind === 'utility') &&
      tile.group === group
    ) {
      out.push(i)
    }
  }
  return out
}

function ownedGroupTiles(game: Game, player: PlayerId, group: string): TileIndex[] {
  return groupTiles(game, group).filter((i) => game.state.tiles[i]?.owner === player)
}

function ownedHousesInGroup(game: Game, player: PlayerId, group: string): number[] {
  return ownedGroupTiles(game, player, group).map((i) => game.state.tiles[i]?.houses ?? 0)
}

function ownedGroupHasMortgage(game: Game, player: PlayerId, group: string): boolean {
  return ownedGroupTiles(game, player, group).some((i) => game.state.tiles[i]?.mortgaged)
}

export function housesInGroup(game: Game, group: string): number[] {
  return groupTiles(game, group).map((i) => game.state.tiles[i]?.houses ?? 0)
}

export function ownsWholeGroup(game: Game, player: PlayerId, group: string): boolean {
  return groupTiles(game, group).every((i) => game.state.tiles[i]?.owner === player)
}

export function groupHasMortgage(game: Game, group: string): boolean {
  return groupTiles(game, group).some((i) => game.state.tiles[i]?.mortgaged)
}

function checkBuild(game: Game, player: PlayerId, tileIndex: TileIndex): TileActionCheck {
  const tile = game.board.tiles[tileIndex]
  const tileState = game.state.tiles[tileIndex]
  if (!tile || !tileState) return { ok: false, reasonKey: 'manage.r_notOwned' }
  if (tile.kind !== 'property') return { ok: false, reasonKey: 'manage.r_notStreet' }
  if (tileState.owner !== player) return { ok: false, reasonKey: 'manage.r_notOwned' }
  if (game.state.settings.requireMonopolyToBuild && !ownsWholeGroup(game, player, tile.group)) {
    return { ok: false, reasonKey: 'manage.r_fullSetNeeded' }
  }
  if (ownedGroupHasMortgage(game, player, tile.group)) {
    return { ok: false, reasonKey: 'manage.r_groupMortgaged' }
  }
  if (tileState.houses >= 5) return { ok: false, reasonKey: 'manage.r_maxHouses' }
  const player_ = game.state.players[player]
  if (!player_ || player_.cash < tile.houseCost) {
    return { ok: false, reasonKey: 'manage.r_cantAfford' }
  }
  if (game.state.settings.evenBuild) {
    const min = Math.min(...ownedHousesInGroup(game, player, tile.group))
    if (tileState.houses > min) return { ok: false, reasonKey: 'manage.r_evenBuild' }
  }
  return { ok: true, reasonKey: null }
}

function checkSell(game: Game, player: PlayerId, tileIndex: TileIndex): TileActionCheck {
  const tile = game.board.tiles[tileIndex]
  const tileState = game.state.tiles[tileIndex]
  if (!tile || !tileState) return { ok: false, reasonKey: 'manage.r_notOwned' }
  if (tile.kind !== 'property') return { ok: false, reasonKey: 'manage.r_notStreet' }
  if (tileState.owner !== player) return { ok: false, reasonKey: 'manage.r_notOwned' }
  if (tileState.houses === 0) return { ok: false, reasonKey: 'manage.r_noHouses' }
  if (game.state.settings.evenBuild) {
    const max = Math.max(...ownedHousesInGroup(game, player, tile.group))
    if (tileState.houses < max) return { ok: false, reasonKey: 'manage.r_evenBuildMax' }
  }
  return { ok: true, reasonKey: null }
}

function checkMortgage(game: Game, player: PlayerId, tileIndex: TileIndex): TileActionCheck {
  const tile = game.board.tiles[tileIndex]
  const tileState = game.state.tiles[tileIndex]
  if (!tile || !tileState) return { ok: false, reasonKey: 'manage.r_notOwned' }
  if (
    tile.kind === 'start' ||
    tile.kind === 'jail' ||
    tile.kind === 'parking' ||
    tile.kind === 'goToJail' ||
    tile.kind === 'tax' ||
    tile.kind === 'event'
  ) {
    return { ok: false, reasonKey: 'manage.r_notOwned' }
  }
  if (tileState.owner !== player) return { ok: false, reasonKey: 'manage.r_notOwned' }
  if (!game.state.settings.allowMortgage) {
    return { ok: false, reasonKey: 'manage.r_mortgageDisabled' }
  }
  if (tileState.mortgaged) return { ok: false, reasonKey: 'manage.r_mortgaged' }
  if (tile.kind === 'property' && ownedHousesInGroup(game, player, tile.group).some((h) => h > 0)) {
    return { ok: false, reasonKey: 'manage.r_hasHouses' }
  }
  return { ok: true, reasonKey: null }
}

function checkUnmortgage(game: Game, player: PlayerId, tileIndex: TileIndex): TileActionCheck {
  const tile = game.board.tiles[tileIndex]
  const tileState = game.state.tiles[tileIndex]
  if (!tile || !tileState) return { ok: false, reasonKey: 'manage.r_notOwned' }
  if (
    tile.kind === 'start' ||
    tile.kind === 'jail' ||
    tile.kind === 'parking' ||
    tile.kind === 'goToJail' ||
    tile.kind === 'tax' ||
    tile.kind === 'event'
  ) {
    return { ok: false, reasonKey: 'manage.r_notOwned' }
  }
  if (tileState.owner !== player) return { ok: false, reasonKey: 'manage.r_notOwned' }
  if (!tileState.mortgaged) return { ok: false, reasonKey: 'manage.r_notMortgaged' }
  const player_ = game.state.players[player]
  if (!player_ || player_.cash < unmortgageCost(tile.price, game.state.settings.mortgageFee)) {
    return { ok: false, reasonKey: 'manage.r_cantAfford' }
  }
  return { ok: true, reasonKey: null }
}

export function checkTileAction(
  game: Game,
  player: PlayerId,
  tileIndex: TileIndex,
  action: TileActionKind,
): TileActionCheck {
  switch (action) {
    case 'build':
      return checkBuild(game, player, tileIndex)
    case 'sellHouses':
      return checkSell(game, player, tileIndex)
    case 'mortgage':
      return checkMortgage(game, player, tileIndex)
    case 'unmortgage':
      return checkUnmortgage(game, player, tileIndex)
  }
}

export interface ManagedTile {
  tileIndex: TileIndex
  checks: Record<TileActionKind, TileActionCheck>
}

/** Every asset of the player with its four action checks, in tile order. */
export function listManagedTiles(game: Game, player: PlayerId): ManagedTile[] {
  const out: ManagedTile[] = []
  for (const [i, tile] of game.board.tiles.entries()) {
    const state = game.state.tiles[i]
    if (!state || state.owner !== player) continue
    if (tile.kind !== 'property' && tile.kind !== 'rail' && tile.kind !== 'utility') continue
    out.push({
      tileIndex: i,
      checks: {
        build: checkTileAction(game, player, i, 'build'),
        sellHouses: checkTileAction(game, player, i, 'sellHouses'),
        mortgage: checkTileAction(game, player, i, 'mortgage'),
        unmortgage: checkTileAction(game, player, i, 'unmortgage'),
      },
    })
  }
  return out
}
