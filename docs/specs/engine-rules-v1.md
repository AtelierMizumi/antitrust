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

- Allowed **only** while the proposer (`player`) holds a pending `manage` decision (`pending.kind === 'manage'`).
- `to` must be a different player (`to !== player`) whose `status === 'active'`.
- At least one of `offer` or `request` must be non-empty.
- `offer` is validated against `player`; `request` is validated against `to`:
  - `bundle.cash <= owner.cash`
  - `bundle.jailCards <= owner.jailCards`
  - Every `tileIndex` in `bundle.tiles` must be owned by `owner`, buyable (`property` | `rail` | `utility`), and **not** a `property` whose color group currently contains any houses (`houses > 0` on any tile in that group).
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
  - Restores `state.pending = [{ id: nextPendingId(state), kind: 'manage', player: trade.from }]`.

## Legal moves & helper

- During `pending.kind === 'trade'`:
  - `legalMoves(game, trade.to)` returns `[acceptTrade, rejectTrade]`.
  - `legalMoves(game, trade.from)` returns `[cancelTrade]`.
  - All other players get `[]`.
- `tradableTiles(game, player)` returns all `TileIndex` values currently owned by `player` that satisfy the house-free tradability rule (including mortgaged tiles with no houses in their group).
