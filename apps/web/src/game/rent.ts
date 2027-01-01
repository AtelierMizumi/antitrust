import type { Game, TileIndex } from '@antitrust/engine'

/**
 * Rent due when `payer` lands on `tileIndex` having rolled `dice`.
 * Mirrors the engine contract (engine-rules-v0.md "Rent"):
 * - street: ladder rung by house count; empty ladder rung doubled on a full
 *   colour set when the setting is on;
 * - rail: rung by rails owned by the same player;
 * - utility: 4x dice (one utility) or 10x dice (both);
 * - mortgaged tiles collect nothing.
 */
export function rentDue(game: Game, tileIndex: TileIndex, dice: number): number {
  const tile = game.board.tiles[tileIndex]
  const tileState = game.state.tiles[tileIndex]
  if (
    !tile ||
    !tileState ||
    tile.kind === 'start' ||
    tile.kind === 'jail' ||
    tile.kind === 'parking' ||
    tile.kind === 'goToJail' ||
    tile.kind === 'tax' ||
    tile.kind === 'event'
  ) {
    return 0
  }
  const owner = tileState.owner
  if (owner === null || tileState.mortgaged) return 0
  if (game.state.settings.noRentInJail && game.state.players[owner]?.inJail) return 0

  if (tile.kind === 'property') {
    const rung = tile.rent[Math.min(tileState.houses, 5)] ?? 0
    if (tileState.houses > 0) return rung
    return ownsWholeGroup(game, owner, tile.group) && game.state.settings.doubleRentOnFullSet
      ? rung * 2
      : rung
  }
  if (tile.kind === 'rail') {
    const rails = countOwnedInGroup(game, owner, tile.group)
    return tile.rent[Math.min(Math.max(rails - 1, 0), 3)] ?? 0
  }
  // utility: dice-dependent
  const utils = countOwnedInGroup(game, owner, tile.group)
  const multiplier = utils >= 2 ? 10 : 4
  return multiplier * Math.max(dice, 0)
}

function ownsWholeGroup(game: Game, owner: number, group: string): boolean {
  return game.board.tiles.every((t, i) => {
    if (t.kind !== 'property' || t.group !== group) return true
    return game.state.tiles[i]?.owner === owner
  })
}

function countOwnedInGroup(game: Game, owner: number, group: string): number {
  let n = 0
  for (const [i, t] of game.board.tiles.entries()) {
    if (t.kind !== 'property' && t.kind !== 'rail' && t.kind !== 'utility') continue
    if (t.group !== group) continue
    if (game.state.tiles[i]?.owner === owner) n += 1
  }
  return n
}

/** Properties/rails/utilities a player owns, grouped by colour/rail/utility set. */
export function groupOwnership(game: Game, player: number): Map<string, number[]> {
  const map = new Map<string, number[]>()
  for (const [i, t] of game.board.tiles.entries()) {
    if (t.kind !== 'property' && t.kind !== 'rail' && t.kind !== 'utility') continue
    if (game.state.tiles[i]?.owner !== player) continue
    const list = map.get(t.group) ?? []
    list.push(i)
    map.set(t.group, list)
  }
  return map
}
