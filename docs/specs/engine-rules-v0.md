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
- Turn order is ascending player id, starting with player 0. The first pending decision is `roll` for player 0.

## Turn

1. **roll** — two dice are drawn (first, second). If the player is in jail, see [Jail](#jail).
   - Doubles increment `doubles`. The third double in a row sends the player to jail and ends the turn.
   - Otherwise the token moves forward. Wrapping past tile 0 pays `goSalary` and counts a lap; landing exactly on tile 0 also pays `landOnGoBonus` when it is set.
   - The landing tile is resolved, then:
     - a double grants another `roll` to the same player;
     - anything else leaves the player in `manage` (build, mortgage, then `endTurn`).
2. **endTurn** — doubles reset and the next active player gets the turn (`turnStarted`). If they are in jail their pending decision is `jail`, otherwise `roll`.

When only one active player remains the game ends with `gameEnded`.

### Landing on a tile

| Tile                              | Effect                                                                                                                                           |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `start`, `jail`                   | Nothing.                                                                                                                                         |
| `parking`                         | With `freeParkingJackpot`, the player collects the whole pot.                                                                                    |
| `goToJail`                        | The player goes to jail and the turn ends without a `manage` step.                                                                               |
| `tax`                             | Pays `amount` to the pot (jackpot rule) or the bank.                                                                                             |
| `event`                           | Draws the front card of that deck and resolves its effects.                                                                                      |
| Owned by the player, or mortgaged | Nothing.                                                                                                                                         |
| Unowned                           | Pending `buy` at the printed price. `decline` starts an auction when `settings.auction` is on and someone can bid; otherwise the turn continues. |
| Owned by someone else             | Rent is charged, see below.                                                                                                                      |

## Rent

- **Street**: the rung matching the house count; with no houses and a full colour set, `doubleRentOnFullSet` doubles the base rent.
- **Rail**: `rail.rent[owned rails − 1]`.
- **Utility**: 4 × dice with one utility, 10 × dice with both. The dice are the roll that caused the landing; a card move rolls fresh dice.

A player who cannot pay in full gets a pending `debt` (amount and creditor) instead of a transfer. They may mortgage or sell houses to raise cash, then `payDebt`, or `bankrupt`. If nothing they own could cover the debt even fully liquidated, they go bankrupt immediately.

## Auction

Auctions are sealed bids so the result is deterministic without a clock.

- Every active player may answer once: `bid` (integer, at least `minBid`, at most their cash) or `pass`.
- When everyone has answered, the highest bid wins; ties go to the lowest player id. All passes leave the tile unowned.
- The turn then continues for the player who declined.

## Jail

Pending `jail` offers `payJailFine`, `useJailCard` and `roll` (until three attempts are used).

- Paying the fine or using a card releases the player; they then roll normally.
- Doubles release the player and move them, without granting an extra roll.
- The third failed roll forces the fine and the move. If the fine cannot be paid, the forced move is stored in `state.resume` and runs after the debt is settled.

## Managing property

Allowed during your own `manage` step; while in debt only actions that raise cash are allowed.

- **build**: you own the whole group, nothing in it is mortgaged, the tile has fewer than five houses and you can pay `houseCost`. With `evenBuild` you may only build on a tile that has the fewest houses in its group.
- **sellHouses**: refunds half the house cost; with `evenBuild` only from a tile that has the most houses.
- **mortgage**: the group has no houses; you receive half the price.
- **unmortgage**: pay half the price plus a 10% fee, rounded up.

## Bankruptcy

The creditor receives the bankrupt player's cash, the refund for their houses, their tiles (mortgages stay as they are) and their jail-free cards. If the creditor is the bank, the tiles return to the market unowned and unmortgaged.

Debts of players who are not taking their turn (card effects that charge everyone) settle automatically: properties are mortgaged in tile order, then bankruptcy if still short.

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
