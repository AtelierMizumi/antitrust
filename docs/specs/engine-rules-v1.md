# Engine rules v1

This specification extends [engine-rules-v0.md](./engine-rules-v0.md) with deterministic **Player-to-Player Trading**. All v0 kernel invariants continue to hold: pure engine (no I/O, no clocks, no global RNG), immutability of input `game`/`state`, exact integer cash conservation (`Σ players.cash + pot + bank === 0`), monotonic `state.seq`, and deterministic `hashState(state)`.

## Trade bundle

A `TradeBundle` describes the assets one side puts on the table:

```ts
export interface TradeBundle {
  cash: number
  tiles: TileIndex[]
  jailCards: number
}
```

- `cash` and `jailCards` must be non-negative integers.
- `tiles` must contain no duplicate indices.
- A bundle is **empty** when `cash === 0 && jailCards === 0 && tiles.length === 0`.

## Proposing a trade (`proposeTrade`)

- Allowed **only** when `settings.allowTrading` is `true` and the proposer (`player`) holds a pending `manage` decision (`pending.kind === 'manage'`).
- `to` must be a different player (`to !== player`) whose `status === 'active'`.
- At least one of `offer` or `request` must be non-empty.
- `offer` is validated against `player`; `request` is validated against `to`:
  - `bundle.cash <= owner.cash`
  - `bundle.jailCards <= owner.jailCards`
  - Every `tileIndex` in `bundle.tiles` must be owned by `owner`, buyable (`property` | `rail` | `utility`), and **not** a `property` whose tiles **owned by `owner`** in that color group currently contain any houses (`houses > 0`). (When `requireMonopolyToBuild` is `true`, this matches the whole group.)
- **Mortgaged tiles** are tradable as long as their color group has no houses. Ownership transfers with `mortgaged: true` intact and **no transfer fee** (keeping cash conservation strictly exact with integer math).
- Proposing replaces the `manage` pending entry with a single pending entry:

  ```ts
  {
    id: number,
    kind: 'trade',
    player: to,
    from: player,
    to,
    offer: TradeBundle,
    request: TradeBundle,
  }
  ```

  Setting `player: to` routes `legalMoves`, bots, and host/peer turn prompts directly to the recipient.
- Emits `tradeProposed { tradeId, from, to, offer, request }`.

## Responding to a trade

While `pending.kind === 'trade'`:

- **`acceptTrade { player, tradeId }`** — only `trade.to` with matching `tradeId`.
  - Both bundles are re-validated against current state before swapping.
  - Cash net transfer: `net = request.cash - offer.cash`. `from.cash += net`, `to.cash -= net`. When `net !== 0`, two `cash` events with `reason: 'trade'` are emitted (`from` with `net`, `to` with `-net`).
  - Tile ownership transfers atomically; `mortgaged` status is preserved (`houses` is guaranteed `0`).
  - `jailCards` transfer atomically (`from.jailCards += request.jailCards - offer.jailCards`, `to.jailCards += offer.jailCards - request.jailCards`).
  - Emits `tradeAccepted { tradeId, from, to, offer, request }`.
  - Restores `state.pending = [{ id: nextPendingId(state), kind: 'manage', player: trade.from }]`.
- **`rejectTrade { player, tradeId }`** — only `trade.to` with matching `tradeId`.
  - Assets are unchanged.
  - Emits `tradeRejected { tradeId, from, to }`.
  - Restores `state.pending = [{ id: nextPendingId(state), kind: 'manage', player: trade.from }]`.
- **`cancelTrade { player, tradeId }`** — only `trade.from` with matching `tradeId`.
  - Assets are unchanged.
  - Emits `tradeCancelled { tradeId, from, to }`.
  - Restores `state.pending = [{ id: nextPendingId(state), kind: 'manage', player: state.turn.player }]`.
- **`counterTrade { player, tradeId, offer, request }`** — only `trade.to` with matching `tradeId`.
  - At least one bundle must be non-empty; `offer` is validated against `player` and `request` against `trade.from`.
  - Replaces the pending entry with a new `trade` flipping `from = player`, `to = trade.from`, `player = trade.from` and a new `tradeId`.
  - Emits `tradeCountered { tradeId, previousTradeId, from, to, offer, request }`.
  - When any chain of counter-offers is accepted, rejected, or cancelled, `pending` always returns to `manage` for **`state.turn.player`** (the original turn owner).

## Quick-match endings, net worth & host migration

- `playerNetWorth(game, playerId)` returns exact integer `cash + Σ (mortgaged ? floor(price / 2) : price) + Σ (houses × houseCost)`.
- `settings.turnLimit` (`0` = unlimited): when `advanceTurn` would reach `turn.index >= turnLimit`, the match ends immediately with `gameEnded.reason = 'turnLimit'`. Winner is the active player with highest net worth (tie-break: highest cash, then lowest player id).
- `settings.bankruptciesToEnd` (`0` = last standing only): when the count of bankrupt players reaches `bankruptciesToEnd`, the match ends immediately with `gameEnded.reason = 'bankruptcyLimit'`, awarding the winner by net worth among active players.
- `settings.monopolyWinCount` (`0` = disabled): when an active player completes that many full `property` color groups, the match ends immediately with `gameEnded.reason = 'monopolyWin'` (see [custom-rules-v2.md](./custom-rules-v2.md)).
- `reseedAfterMigration(game, newSeed)` returns an immutable clone with `state.rng = seedRng(newSeed)` and `state.epoch += 1` without changing cash, tiles, pending decisions, or `state.seq`.

## Legal moves & helper

- During `pending.kind === 'trade'`:
  - `legalMoves(game, trade.to)` returns `[acceptTrade, rejectTrade]`.
  - `legalMoves(game, trade.from)` returns `[cancelTrade]`.
  - All other players get `[]`.
- `tradableTiles(game, player)` returns all `TileIndex` values currently owned by `player` that satisfy the house-free tradability rule (including mortgaged tiles with no houses in their group).

## Hardening additions

- **Split card debt (`debt.splitTo`)**: When a card with `{ kind: 'each', amount: -X }` exceeds the active player's cash, the engine records `splitTo: PlayerId[]` on the `debt` pending item (if liquidatable) so `payDebt` distributes `floor(amount / splitTo.length)` to each active opponent (remainder or inactive shares go to `bank`). If max liquidation cannot cover the debt or the player declares voluntary `bankrupt`, `bankruptToSplit` liquidates houses, splits remaining cash evenly across active `splitTo` recipients (remainder to `bank`), and returns all tiles to the bank.
- **Liquidating during `buy`**: `sellHouses` and `mortgage` are legal during `pending.kind === 'buy'` so cash-tight players can raise funds to buy the landed tile; `build` and `unmortgage` remain restricted to `manage`.
- **Per-turn trade counter (`state.turnTrades`)**: Initialized to `0`, incremented on `proposeTrade` and `counterTrade`, and reset to `0` on `advanceTurn` so bots can bound proactive trade offers and counter-offer chains deterministically.
- **Refused trades (`state.refusedTrades`)**: `rejectTrade` and `counterTrade` record `{ from, to, tile, turn, times }` for every tile the refused offer asked for; several refusals in one turn count once. The engine only remembers and never blocks a player's offer. Bots read it: after a refusal they wait 4 rounds before asking the same owner for the same tile again, with a clearly better price, and after the second refusal they stop. When a player counters a bot's own offer, a normal or hard bot may answer once with its best price.
