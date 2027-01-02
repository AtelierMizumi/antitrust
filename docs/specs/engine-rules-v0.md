# Engine rules v0

The engine is the single source of truth for what may happen in a game. It is pure TypeScript with no I/O, no clocks and no global randomness, so a game can be replayed, replicated on every peer and simulated thousands of times by bots.

Rules that are not listed here are not implemented yet. See [the roadmap](../../README.md#roadmap) for what comes next.

## Kernel

- `createGame(config)` builds a game; `apply(game, command)` returns the next game plus the events it produced. Input objects are never mutated: the state is cloned with `structuredClone` and only the clone changes.
- All randomness comes from `state.rng` (xoshiro128\*\*), seeded from `config.seed`. `Math.random`, `Date` and timers are forbidden in `packages/engine`.
- Money is an integer. The bank is a running total: `Σ players.cash + pot + bank === 0` holds after every command.
- `state.seq` counts applied commands. Pending decisions get ids from `state.nextId`.
- A command that is not legal **throws** `IllegalMoveError`. Callers check `legalMoves` first; the host re-checks every command it receives.
- `hashState(state)` fingerprints a state so two replicas can be compared.

## Setup

- Player ids are array indexes. Missing colors and tokens are filled from a built-in palette of 30.
- Every player starts on tile 0 with `settings.startingCash`. The bank starts at `−players × startingCash`.
- Both decks are shuffled with the game RNG (Fisher–Yates) and drawn from the front.
- Turn order defaults to ascending player id starting with player 0. When `settings.randomizeTurnOrder` is enabled, `createGame` shuffles a permutation into `state.turnOrder` (keeping `players[id].id === id` stable for P2P seats) and starts with `state.turnOrder[0]`.
- When `settings.startingProperties > 0`, `createGame` deals up to that many shuffled buyable tiles per player round-robin along the turn order (capped to `floor(buyableCount / playerCount)`). No turn-0 `monopolyWin` check runs during setup.

## Turn

1. **roll** — two dice are drawn (first, second). If the player is in jail, see [Jail](#jail).
   - Doubles increment `doubles`. When `settings.tripleDoublesToJail` is on, the third double in a row sends the player to jail and ends the turn.
   - When `settings.snakeEyesBonus > 0` and the roll is `1 + 1` (not jailed for speeding), the bank pays `snakeEyesBonus` with cash reason `'bonus'`.
   - Otherwise the token moves forward. Wrapping past tile 0 pays `goSalary` and counts a lap; landing exactly on tile 0 also pays `landOnGoBonus` when it is set.
   - The landing tile is resolved, then:
     - a double grants another `roll` to the same player;
     - anything else leaves the player in `manage` (build, mortgage, then `endTurn`).
2. **endTurn** — doubles reset and the next active player (following `state.turnOrder` when present) gets the turn (`turnStarted`). If they are in jail their pending decision is `jail`, otherwise `roll`.

When only one active player remains the game ends with `gameEnded` (`'lastStanding'`). See [custom-rules-v2.md](./custom-rules-v2.md) for `turnLimit`, `bankruptcyLimit`, and `monopolyWin` endings.

### Landing on a tile

| Tile                              | Effect                                                                                                                                                                                                                                                             |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `start`, `jail`                   | Nothing.                                                                                                                                                                                                                                                           |
| `parking`                         | With `freeParkingJackpot`, the player collects the whole pot.                                                                                                                                                                                                      |
| `goToJail`                        | The player goes to jail and the turn ends without a `manage` step.                                                                                                                                                                                                 |
| `tax`                             | Pays `amount` to the pot (jackpot rule) or the bank.                                                                                                                                                                                                               |
| `event`                           | Draws the front card of that deck and resolves its effects.                                                                                                                                                                                                        |
| Owned by the player, or mortgaged | Nothing.                                                                                                                                                                                                                                                           |
| Unowned                           | With `settings.firstLapNoBuy` and `laps === 0`, nothing. Otherwise pending `buy` at the printed price. `decline` starts an auction when `settings.auction` is on and someone can bid; otherwise the turn continues.                                                |
| Owned by someone else             | Rent is charged, see below. If `settings.allowBuyout` is on, rent succeeds without debt, and the tile is eligible (unmortgaged, no hotel, active seller, not lap-locked by `firstLapNoBuy`), a pending `buyout` is offered at `2×` invested value when affordable. |

## Rent

- **Street**: the rung matching the house count; with no houses and a full colour set, `doubleRentOnFullSet` doubles the base rent.
- **Rail**: `rail.rent[owned rails − 1]`.
- **Utility**: 4 × dice with one utility, 10 × dice with both. The dice are the roll that caused the landing; a card move rolls fresh dice.

- **No rent in jail**: when `settings.noRentInJail` is enabled and the owner is currently in jail, rent is `0`.

## Buyout (`settings.allowBuyout`)

When enabled (default `false`), landing on an opponent's unmortgaged tile without a hotel (`houses < 5`) settles rent first; if rent does not trigger debt or bankruptcy and the landing player can afford the buyout price (respecting `firstLapNoBuy`), the engine opens pending `buyout`:

- **Price (exact integer)**: `2 * (price + houses * houseCost)` for streets, `2 * price` for rails and utilities. Hotels (`houses === 5`) and mortgaged tiles are protected.
- **`buyout`**: direct player-to-player transfer (`buyer.cash -= price; seller.cash += price`), transfers ownership keeping existing houses intact, emits `cash` (`reason: 'buyout'`) for both sides and `boughtOut`, checks `monopolyWin`, then continues the turn (preserving doubles extra roll).
- **`declineBuyout`**: leaves ownership unchanged with no auction and continues the turn.

A player who cannot pay in full gets a pending `debt` (amount and creditor) instead of a transfer. They may sell houses (or mortgage when `settings.allowMortgage` is enabled) to raise cash, then `payDebt`, or `bankrupt`. If nothing they own could cover the debt even fully liquidated, they go bankrupt immediately.

## Auction

`settings.auctionStyle` picks the kind. The engine holds no clock in either.

### Sealed (`sealed`, default)

- Every active player may answer once: `bid` (integer, at least `minBid`, at most their cash) or `pass`.
- When everyone has answered, the highest bid wins; ties go to the lowest player id. All passes leave the tile unowned.
- The turn then continues for the player who declined.

### Live (`live`)

Pending `liveAuction` holds `highBid` (starts at 0), `leader` and `out`. Every active player with at least 2 in cash is eligible.

- **`bid`** names the full price, not the raise: an integer at least `highBid + 2` and at most the bidder's cash. A bid sent at a slightly stale price still counts if it beats the current one, and nobody ever pays more than the price they saw. The leader cannot outbid themselves. Clients offer only raises of 2, 10 and 100 (`LIVE_BID_STEPS`).
- **`pass`** leaves this auction for good. The leader cannot pass.
- **`hammer`** closes the auction at `amount`, and is refused unless `amount` equals `highBid`, so a bid that arrived first always wins over the clock. Only the host (or the offline client) sends it, after `settings.auctionSeconds` without a new bid plus 0.7 s for network delay. `HostSession` refuses it from guests.
- When nobody is left who can outbid the leader, the auction closes at once.
- No bids leave the tile unowned. The turn then continues as above.

## Jail

Pending `jail` offers `payJailFine`, `useJailCard` and `roll` (until `settings.maxJailTurns` attempts are used, default `3`).

- Paying the fine or using a card releases the player; they then roll normally.
- Doubles release the player and move them, without granting an extra roll.
- The `maxJailTurns`-th failed roll forces the fine and the move. If the fine cannot be paid, the forced move is stored in `state.resume` and runs after the debt is settled.

## Managing property

Allowed during your own `manage` step; while in debt only actions that raise cash are allowed.

- **build**: when `settings.requireMonopolyToBuild` is on you must own the whole group; nothing you own in it is mortgaged, the tile has fewer than five houses and you can pay `houseCost`. With `evenBuild` you may only build on a tile that has the fewest houses among the tiles you own in that group.
- **sellHouses**: refunds half the house cost; with `evenBuild` only from a tile that has the most houses among the tiles you own in that group.
- **mortgage**: requires `settings.allowMortgage` to be enabled; none of the tiles you own in the group have houses; you receive half the price.
- **unmortgage**: pay half the price plus a 10% fee rounded up (`ceil(price * 11 / 20)`) when `settings.mortgageFee` is on, or half the price (`floor(price / 2)`) when `mortgageFee` is off.

## Bankruptcy

The creditor receives the bankrupt player's cash, the refund for their houses, their jail-free cards, and (when `settings.bankruptcyAssets === 'creditor'`) their tiles with mortgages intact. When `creditor === 'bank'` or `settings.bankruptcyAssets === 'bank'`, the tiles return to the market unowned, unmortgaged, and with 0 houses.

Debts of players who are not taking their turn (card effects that charge everyone) settle automatically: houses are sold, then properties are mortgaged in tile order (when `settings.allowMortgage` is enabled), then bankruptcy if still short.

## Cards

Effects resolve left to right. A move effect must be the last effect of a card, because the landing it triggers may itself need a decision.

| Effect     | Result                                                                                                                   |
| ---------- | ------------------------------------------------------------------------------------------------------------------------ |
| `cash`     | Collect from, or pay to, the bank.                                                                                       |
| `moveTo`   | Move forward to the tile; collect salary on the way when `passGo` is set and tile 0 is passed. Then resolve the landing. |
| `moveBack` | Move back without collecting salary, then resolve the landing.                                                           |
| `goToJail` | Go to jail; the turn ends.                                                                                               |
| `jailCard` | Gain one get-out-of-jail card.                                                                                           |
| `each`     | Positive: every other active player pays you. Negative: you pay every other active player.                               |
| `repairs`  | Pay per house and per hotel you own.                                                                                     |

An empty deck is reshuffled from all of its cards before the next draw.
