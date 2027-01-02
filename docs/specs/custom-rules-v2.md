# Custom Rules v2 (Richup.io Parity + Gameplay Variants)

This specification extends [engine-rules-v0.md](./engine-rules-v0.md) and [engine-rules-v1.md](./engine-rules-v1.md) with 13 backward-compatible `Settings` fields, 4 mode presets, and live P2P lobby rule synchronization. All kernel invariants continue to hold: pure engine, immutability, exact integer money conservation (`Σ players.cash + pot + bank === 0`), monotonic `state.seq`, and deterministic `hashState(state)`.

## Settings Fields & Defaults

All new fields carry Zod `.default(...)` values matching classic rules so legacy snapshots and configs remain valid without bumping `PROTOCOL_VERSION`.

| Field                    | Type                   | Default      | Description                                                                                                                                                                                                  |
| ------------------------ | ---------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `allowMortgage`          | `boolean`              | `true`       | Allows players to mortgage properties for `floor(price / 2)`. When `false`, mortgaging is illegal and liquidation only sells houses before bankruptcy.                                                       |
| `mortgageFee`            | `boolean`              | `true`       | Charges a 10% unmortgage fee (`ceil(price * 11 / 20)`). When `false`, unmortgaging costs exactly `floor(price / 2)`.                                                                                         |
| `noRentInJail`           | `boolean`              | `false`      | When `true`, an owner currently in jail collects `0` rent and no `rentPaid` event is emitted.                                                                                                                |
| `allowTrading`           | `boolean`              | `true`       | Enables player-to-player trading (`proposeTrade`). When `false`, `proposeTrade` throws `IllegalMoveError`.                                                                                                   |
| `allowBuyout`            | `boolean`              | `false`      | When `true`, landing on an opponent's unmortgaged tile without a hotel (`houses < 5`) settles rent first and offers a 2× buyout (`buyout` / `declineBuyout`) if affordable.                                  |
| `randomizeTurnOrder`     | `boolean`              | `false`      | Shuffles turn order at `createGame` using `state.rng`, storing the permutation in `state.turnOrder` while keeping `players[idx].id === idx`.                                                                 |
| `requireMonopolyToBuild` | `boolean`              | `true`       | When `false`, players may build on individual owned streets without completing the color set. Group checks (`evenBuild`, mortgage, trade house-free) are scoped to tiles in that group owned by that player. |
| `startingProperties`     | `0..3`                 | `0`          | Deals up to N random buyable tiles per player round-robin along `turnOrder` at `createGame` (capped to `floor(buyableCount / playerCount)`). No turn-0 monopoly win check runs.                              |
| `monopolyWinCount`       | `0..8`                 | `0`          | When `> 0`, completing this many full `property` color groups immediately ends the match with `gameEnded.reason = 'monopolyWin'`. Rails and utilities do not count.                                          |
| `bankruptcyAssets`       | `'creditor' \| 'bank'` | `'creditor'` | Controls where a bankrupt player's tiles go when owing another player. Cash and jail cards still transfer to the creditor; when `'bank'`, tiles reset to unowned, unmortgaged, 0 houses.                     |
| `snakeEyesBonus`         | `money`                | `0`          | Cash paid by the bank (`CashReason = 'bonus'`) whenever a player rolls `1 + 1`, except when jailed for speeding on the third consecutive double (`tripleDoublesToJail`).                                     |
| `auctionStyle`           | `'sealed' \| 'live'`   | `'sealed'`   | One hidden bid each, or open bidding where every bid restarts the countdown.                                                                                                                                 |
| `auctionSeconds`         | `number` (3–30)        | `8`          | Live auctions: seconds without a new bid before the sale.                                                                                                                                                    |
| `firstLapNoBuy`          | `boolean`              | `false`      | Players with `laps === 0` cannot buy or trigger auctions on unowned tiles.                                                                                                                                   |
| `tripleDoublesToJail`    | `boolean`              | `true`       | When `false`, rolling three consecutive doubles does not send the player to jail.                                                                                                                            |
| `maxJailTurns`           | `1..5`                 | `3`          | Maximum failed roll attempts in jail before the jail fine and move are forced.                                                                                                                               |

## Turn Order (`state.turnOrder`)

To preserve stable P2P seat bindings (`Seat.playerId === players array index`), `randomizeTurnOrder` never reorders `state.players`. Instead:

- `createGame` constructs `turnOrder = [0, ..., N - 1]`. When `randomizeTurnOrder` is `true`, it shuffles `turnOrder` with `state.rng` and stores `state.turnOrder`.
- The first turn and initial `roll` pending decision go to `turnOrder[0]`.
- `advanceTurn` steps circularly through `state.turnOrder` (falling back to ascending player id when absent), skipping bankrupt players.

## Monopoly Win (`gameEnded.reason = 'monopolyWin'`)

After ownership-changing resolutions (`buy`, `finalizeAuction` with winner, `acceptTrade`, and `bankruptPlayer` inside `checkGameEnd`), the engine checks whether an active player holds at least `settings.monopolyWinCount` completed `property` color groups. If multiple players qualify simultaneously (for example via trade), tie-breaking prefers `state.turn.player`, then highest net worth, then highest cash, then lowest player id.

## Mode Presets

Four presets are exported in `MODES`:

1. **Classic (`classic`)** — Standard baseline rules with all classic defaults.
2. **Quick Match (`quick`)** — Richer bankroll (`2000`), `goSalary: 300`, `landOnGoBonus: 200`, `freeParkingJackpot: true`, `turnLimit: 36`, `bankruptciesToEnd: 1`, `turnTimerSeconds: 45`, `startingProperties: 2`, `maxJailTurns: 2`.
3. **House Rules (`house-rules`)** — `freeParkingJackpot: true`, `landOnGoBonus: 200`, `mortgageFee: false`, `noRentInJail: true`, `randomizeTurnOrder: true`, `monopolyWinCount: 3`, `snakeEyesBonus: 200`.
4. **Hardcore (`hardcore`)** — `allowMortgage: false`, `noRentInJail: true`, `randomizeTurnOrder: true`, `bankruptcyAssets: 'bank'`, `firstLapNoBuy: true`, `turnTimerSeconds: 30`.

## Live P2P Lobby Rules Sync

Without bumping `PROTOCOL_VERSION` (`1`), `lobby:activity` carries live rule and rematch messages:

- `{ kind: 'rules', modeId, boardId?, settings, ts }` — broadcast by the host whenever board, mode preset, or any setting changes in the lobby. Rules messages from non-host peers are ignored by the host.
- `{ kind: 'sync', readyPeers, diceScores, modeId?, boardId?, settings?, ts }` — sent by the host when a new peer opens its DataChannel in the lobby, ensuring newly joined guests immediately see the active board and rules.
- `{ kind: 'rematchVote', fromPeerId, fromName, ts }` — relayed and stamped by `HostSession` during a match so online guests can signal readiness for an instant rematch on the post-game podium.

## Turn Clock and Dropped Players

`turnTimerSeconds` limits a whole turn, not one decision. The engine knows nothing about time: the host (or the only screen of a local match) keeps one clock in `apps/web/src/game/tableClock.ts` and sends it to everyone as `clock` (`{ clock, paused, away }`, durations only). Guests display it and keep the last copy, so a promoted host continues it.

- **Refill**: a new turn, or the extra roll after doubles. Building, mortgaging and trading do not refill it. A player answering a trade has their own budget; the turn owner's is held meanwhile, as it is during live auctions and bot moves. A sealed auction has one budget for everybody. Trade answers and sealed bids get at most 30 s, since they hold up the others.
- **Time out**: 0.7 s after zero the host plays the safe default (`timeoutCommandFor`), step by step, until the turn is over.
- **More time**: a player may add 30 s to their own clock three times per match. Others may give 30 s to whoever is on the clock, twice per turn. Guests send `clock:request` with no content; the host works out who asked and whether it is allowed.
- **Absent at the table**: after two turns in a row ran out, that player's turns last 10 s until they move in time again.
- **Dropped connection**: the seat shows a 25 s countdown, then a bot plays until the player returns. The clock keeps running; on return during their own turn the player gets at least 15 s, once per turn. A reloaded tab rejoins its seat by itself. Leaving on purpose (`room:leave` over the data channel) or being kicked brings the bot in at once.
- **New rooms** start with a 90 s limit when the chosen rules have none. The host can turn it off.

## Multi-Board Catalog

Three boards are exported in `BOARDS` with board-matched decks via `getDecksForBoard(boardId)`:

- **Hà Nội (`hanoi`)** — 40 tiles (default classic board).
- **Sài Gòn (`saigon`)** — 40 tiles (Ho Chi Minh City districts from Chợ Lớn to Đồng Khởi).
- **Phố Cổ Mini (`mini-24`)** — 24 tiles (fast 10-minute ring with 6 two-street color groups, 2 rails, 2 utilities). Both the 3D Three.js tabletop (`buildBoardLayout`) and the 2D fallback (`boardGridSize` / `tilePos`) adapt automatically.

## Buyout Variant (`allowBuyout`)

Buyout is an optional Business Tour / Cờ Tỷ Phú rule toggle (default `false`, off on all 4 presets so classic balance stays unchanged):

- **Pending decision**: `{ id, kind: 'buyout', player, owner, tile, price }`
- **Commands**: `{ type: 'buyout', player }` and `{ type: 'declineBuyout', player }`
- **CashReason & Event**: `CashReason = 'buyout'`, event `{ type: 'boughtOut', buyer, seller, tile, price }`
- **Pricing & protection**: exact integer `2 * (price + houses * houseCost)` for streets (`houses < 5`), `2 * price` for rails/utilities. Hotels (`houses === 5`) and mortgaged tiles are immune. Direct player-to-player transfer keeps `Σ players.cash + pot + bank === 0` invariant.
- **No auction on decline**: `declineBuyout` preserves ownership and resumes the turn (preserving doubles extra roll).
- **Protocol**: Carried within `PROTOCOL_VERSION = 1` via `PendingSchema`, `CommandSchema`, `CashReasonSchema`, and `GameEventSchema`.
