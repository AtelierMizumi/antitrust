import { classicBoard, classicDecks, classicMode } from '@antitrust/content'
import { apply, createGame, type Game, type TradeBundle } from '@antitrust/engine'
import { describe, expect, it } from 'vitest'
import { botCommand } from '../src'

const EMPTY: TradeBundle = { cash: 0, tiles: [], jailCards: 0 }

function groupTileIndices(groupIndex: number): number[] {
  const group = Object.keys(classicBoard.groups)[groupIndex]
  if (!group) throw new Error('missing group')
  return classicBoard.tiles
    .map((t, i) => (t.kind === 'property' && t.group === group ? i : -1))
    .filter((i) => i >= 0)
}

function tilePrice(idx: number): number {
  const t = classicBoard.tiles[idx]
  return t && 'price' in t ? t.price : 0
}

function makeTradeGame(
  setup: (st: Game['state']) => void,
  offer: TradeBundle,
  request: TradeBundle,
): { game: Game; tradeId: number } {
  const init = createGame({
    modeId: 'classic',
    board: classicBoard,
    decks: classicDecks,
    settings: { ...classicMode.settings, maxPlayers: 30 },
    players: [
      { id: 0, name: 'Proposer', isBot: false },
      { id: 1, name: 'Bot', isBot: true },
    ],
    seed: 101,
  })
  const st = JSON.parse(JSON.stringify(init.game.state)) as Game['state']
  st.pending = [{ id: 1, kind: 'manage', player: 0 }]
  setup(st)
  const game: Game = { ...init.game, state: st }
  const step = apply(game, { type: 'proposeTrade', player: 0, to: 1, offer, request })
  const pend = step.game.state.pending[0]
  if (pend?.kind !== 'trade') throw new Error('expected pending trade')
  return { game: step.game, tradeId: pend.id }
}

describe('bot trade evaluation', () => {
  it('accepts clearly favorable cash-for-tile trades and rejects giveaway offers', () => {
    const g0 = groupTileIndices(0)
    const t0 = g0[0] as number
    const price = tilePrice(t0)

    const good = makeTradeGame(
      (st) => {
        st.tiles[t0] = { owner: 1, mortgaged: false, houses: 0 }
      },
      { cash: price * 3, tiles: [], jailCards: 0 },
      { cash: 0, tiles: [t0], jailCards: 0 },
    )
    const goodCmd = botCommand(good.game, 1, 'normal')
    expect(goodCmd).toEqual({ type: 'acceptTrade', player: 1, tradeId: good.tradeId })

    const bad = makeTradeGame(
      (st) => {
        st.tiles[t0] = { owner: 1, mortgaged: false, houses: 0 }
      },
      EMPTY,
      { cash: 0, tiles: [t0], jailCards: 0 },
    )
    const badCmd = botCommand(bad.game, 1, 'normal')
    expect(badCmd).toEqual({ type: 'rejectTrade', player: 1, tradeId: bad.tradeId })
  })

  it('hard bot rejects handing proposer a full monopoly at near-list cash while easy bot is more forgiving', () => {
    const g = groupTileIndices(1)
    if (g.length < 2) throw new Error('expected group with >= 2 tiles')
    const missing = g[g.length - 1] as number
    const price = tilePrice(missing)

    const { game, tradeId } = makeTradeGame(
      (st) => {
        for (let i = 0; i < g.length - 1; i++) {
          st.tiles[g[i] as number] = { owner: 0, mortgaged: false, houses: 0 }
        }
        st.tiles[missing] = { owner: 1, mortgaged: false, houses: 0 }
        const p0 = st.players[0]
        if (p0) p0.cash = 3000
      },
      // Slightly over list price — attractive to easy bot, terrible strategically for hard bot.
      { cash: Math.round(price * 1.25), tiles: [], jailCards: 0 },
      { cash: 0, tiles: [missing], jailCards: 0 },
    )

    expect(botCommand(game, 1, 'hard')).toEqual({ type: 'rejectTrade', player: 1, tradeId })
    const easyCmd = botCommand(game, 1, 'easy')
    expect(easyCmd?.type).toBe('acceptTrade')
  })

  it('rejects cash-outflow trades that breach safety reserve unless completing a monopoly', () => {
    const gA = groupTileIndices(0)
    const gB = groupTileIndices(1)
    const tA0 = gA[0] as number
    const tB0 = gB[0] as number

    // Bot has $220 cash, trade asks for $180 cash for a tile priced slightly higher -> breaks reserve.
    const nonMono = makeTradeGame(
      (st) => {
        const bot = st.players[1]
        if (bot) bot.cash = 220
        st.tiles[tA0] = { owner: 0, mortgaged: false, houses: 0 }
      },
      { cash: 0, tiles: [tA0], jailCards: 0 },
      { cash: 180, tiles: [], jailCards: 0 },
    )
    const res1 = botCommand(nonMono.game, 1, 'normal')
    expect(res1?.type).toBe('rejectTrade')

    // Now bot already owns the rest of gB -> buying the final piece for $180 completes monopoly.
    const mono = makeTradeGame(
      (st) => {
        const bot = st.players[1]
        if (bot) bot.cash = 220
        for (let i = 0; i < gB.length - 1; i++) {
          st.tiles[gB[i] as number] = { owner: 1, mortgaged: false, houses: 0 }
        }
        st.tiles[tB0] = { owner: 1, mortgaged: false, houses: 0 }
        const target = gB[gB.length - 1] as number
        st.tiles[target] = { owner: 0, mortgaged: false, houses: 0 }
      },
      { cash: 0, tiles: [gB[gB.length - 1] as number], jailCards: 0 },
      { cash: 180, tiles: [], jailCards: 0 },
    )
    expect(botCommand(mono.game, 1, 'hard')).toEqual({
      type: 'acceptTrade',
      player: 1,
      tradeId: mono.tradeId,
    })
  })

  it('evaluates countered trades when a counterTrade flips back to the bot', () => {
    const g0 = groupTileIndices(0)
    const t0 = g0[0] as number
    const price = tilePrice(t0)

    const init = createGame({
      modeId: 'classic',
      board: classicBoard,
      decks: classicDecks,
      settings: { ...classicMode.settings, maxPlayers: 30 },
      players: [
        { id: 0, name: 'Bot', isBot: true },
        { id: 1, name: 'Human', isBot: false },
      ],
      seed: 202,
    })
    const st = JSON.parse(JSON.stringify(init.game.state)) as Game['state']
    st.pending = [{ id: 1, kind: 'manage', player: 0 }]
    st.tiles[t0] = { owner: 1, mortgaged: false, houses: 0 }
    const startGame: Game = { ...init.game, state: st }

    // Bot proposes $10 for tile t0; human counters asking $25 for tile t0 (still way under value)
    const proposed = apply(startGame, {
      type: 'proposeTrade',
      player: 0,
      to: 1,
      offer: { cash: 10, tiles: [], jailCards: 0 },
      request: { cash: 0, tiles: [t0], jailCards: 0 },
    })
    const t1 = proposed.game.state.pending[0]
    if (t1?.kind !== 'trade') throw new Error('expected trade')

    const countered = apply(proposed.game, {
      type: 'counterTrade',
      player: 1,
      tradeId: t1.id,
      offer: { cash: 0, tiles: [t0], jailCards: 0 },
      request: { cash: Math.max(25, Math.floor(price * 0.4)), tiles: [], jailCards: 0 },
    })
    const t2 = countered.game.state.pending[0]
    if (t2?.kind !== 'trade') throw new Error('expected countered trade')

    expect(botCommand(countered.game, 0, 'normal')).toEqual({
      type: 'acceptTrade',
      player: 0,
      tradeId: t2.id,
    })
  })

  it('proactively proposes a fair trade to complete a color group when turnTrades === 0', () => {
    const g = groupTileIndices(1)
    if (g.length < 2) throw new Error('expected group with >= 2 tiles')
    const missing = g[g.length - 1] as number

    const init = createGame({
      modeId: 'classic',
      board: classicBoard,
      decks: classicDecks,
      settings: { ...classicMode.settings, maxPlayers: 30 },
      players: [
        { id: 0, name: 'Bot', isBot: true },
        { id: 1, name: 'Opp', isBot: false },
      ],
      seed: 303,
    })
    const st = JSON.parse(JSON.stringify(init.game.state)) as Game['state']
    st.pending = [{ id: 1, kind: 'manage', player: 0 }]
    st.turnTrades = 0
    if (st.players[0]) st.players[0].cash = 1500
    for (let i = 0; i < g.length - 1; i++) {
      st.tiles[g[i] as number] = { owner: 0, mortgaged: false, houses: 0 }
    }
    st.tiles[missing] = { owner: 1, mortgaged: false, houses: 0 }
    const game: Game = { ...init.game, state: st }

    const cmd = botCommand(game, 0, 'normal')
    expect(cmd?.type).toBe('proposeTrade')
    if (cmd?.type === 'proposeTrade') {
      expect(cmd.to).toBe(1)
      expect(cmd.request.tiles).toContain(missing)
      // Must be strictly legal to apply
      expect(() => apply(game, cmd)).not.toThrow()
    }

    // Same state with turnTrades >= 1 must NOT spam another trade proposal
    const afterCap: Game = { ...game, state: { ...game.state, turnTrades: 1 } }
    expect(botCommand(afterCap, 0, 'normal')?.type).toBe('endTurn')
  })

  it('sends a legal counterTrade on slightly undervalued offers and stops at turnTrades >= 2', () => {
    const g1 = groupTileIndices(1)
    const t0 = g1[0] as number
    const price = tilePrice(t0)

    // Offer ~95% of list value for 1 of 3 streets with rich proposer -> bot counters asking a modest top-up!
    const offerCash = Math.round(price * 0.95)
    const nearMiss = makeTradeGame(
      (st) => {
        st.tiles[t0] = { owner: 1, mortgaged: false, houses: 0 }
        if (st.players[0]) st.players[0].cash = 1500
        st.turnTrades = 0
      },
      { cash: offerCash, tiles: [], jailCards: 0 },
      { cash: 0, tiles: [t0], jailCards: 0 },
    )

    const counterCmd = botCommand(nearMiss.game, 1, 'normal')
    expect(counterCmd?.type).toBe('counterTrade')
    if (counterCmd?.type === 'counterTrade') {
      expect(counterCmd.request.cash).toBeGreaterThan(offerCash)
      expect(counterCmd.request.cash).toBeLessThanOrEqual(1500)
      expect(() => apply(nearMiss.game, counterCmd)).not.toThrow()
    }

    // Once turnTrades >= 2, bot stops countering and cleanly accepts/rejects
    const capped: Game = {
      ...nearMiss.game,
      state: { ...nearMiss.game.state, turnTrades: 2 },
    }
    expect(botCommand(capped, 1, 'normal')?.type).toBe('rejectTrade')
  })
})

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

describe('bots remember refused offers', () => {
  const group = groupTileIndices(1)
  const missing = group[group.length - 1] as number

  /** The bot (0) lacks only `missing`, which the human (1) owns. */
  function table(): Game {
    const init = createGame({
      board: classicBoard,
      decks: classicDecks,
      settings: classicMode.settings,
      players: [
        { id: 0, name: 'Bot', isBot: true },
        { id: 1, name: 'Human', isBot: false },
      ],
      seed: 303,
    })
    const state = clone(init.game.state)
    state.pending = [{ id: 1, kind: 'manage', player: 0 }]
    for (const i of group) state.tiles[i] = { owner: 0, mortgaged: false, houses: 0 }
    state.tiles[missing] = { owner: 1, mortgaged: false, houses: 0 }
    return { ...init.game, state }
  }

  const botTurn = (game: Game, later = 0): Game => ({
    ...game,
    state: {
      ...game.state,
      turnTrades: 0,
      turn: { player: 0, index: game.state.turn.index + later },
      pending: [{ id: 900, kind: 'manage', player: 0 }],
    },
  })
  const openTrade = (game: Game) => {
    const t = game.state.pending[0]
    if (t?.kind !== 'trade') throw new Error('expected a trade')
    return t
  }
  const propose = (game: Game): Game => {
    const cmd = botCommand(game, 0, 'normal')
    if (cmd?.type !== 'proposeTrade') throw new Error(`expected an offer, got ${cmd?.type}`)
    return apply(game, cmd).game
  }
  const refuse = (game: Game): Game =>
    apply(game, { type: 'rejectTrade', player: 1, tradeId: openTrade(game).id }).game
  const counter = (game: Game, cash: number): Game =>
    apply(game, {
      type: 'counterTrade',
      player: 1,
      tradeId: openTrade(game).id,
      offer: { cash: 0, tiles: [missing], jailCards: 0 },
      request: { cash, tiles: [], jailCards: 0 },
    }).game

  it('does not ask for the same tile again on the following turns', () => {
    const refused = refuse(propose(table()))
    for (const later of [2, 4, 6]) {
      expect(botCommand(botTurn(refused, later), 0, 'normal')?.type).toBe('endTurn')
    }
  })

  it('comes back once, much later, with a clearly better offer, then gives up for good', () => {
    const first = propose(table())
    const again = propose(botTurn(refuse(first), 8))
    const worth = (g: Game) => {
      const { cash, tiles } = openTrade(g).offer
      return cash + tiles.reduce((sum, i) => sum + tilePrice(i), 0)
    }
    expect(worth(again)).toBeGreaterThanOrEqual(worth(first) * 1.15)
    expect(botCommand(botTurn(refuse(again), 200), 0, 'normal')?.type).toBe('endTurn')
  })

  it('treats a counter-offer as a refusal of its own price, even if it then walks away', () => {
    const countered = counter(propose(table()), 1400)
    const walked = apply(countered, {
      type: 'rejectTrade',
      player: 0,
      tradeId: openTrade(countered).id,
    }).game
    expect(botCommand(botTurn(walked, 2), 0, 'normal')?.type).toBe('endTurn')
  })

  it('answers a steep counter-offer with its own best price instead of a flat no', () => {
    const offered = propose(table())
    const asked = 800
    const reply = botCommand(counter(offered, asked), 0, 'normal')
    expect(reply?.type).toBe('counterTrade')
    if (reply?.type !== 'counterTrade') return
    expect(reply.request).toEqual({ cash: 0, tiles: [missing], jailCards: 0 })
    expect(reply.offer.cash).toBeLessThan(asked)
    expect(reply.offer.cash).toBeGreaterThan(tilePrice(missing))

    // That was its last word: haggling ends after one round.
    const final = counter(apply(counter(offered, asked), reply).game, asked)
    expect(botCommand(final, 0, 'normal')?.type).toBe('rejectTrade')
  })

  it('still asks someone else who comes to own the tile', () => {
    const refused = botTurn(refuse(propose(table())), 2)
    const state = clone(refused.state)
    state.players.push({ ...clone(state.players[1]), id: 2, name: 'Other' } as never)
    const tile = state.tiles[missing]
    if (tile) tile.owner = 2
    expect(botCommand({ ...refused, state }, 0, 'normal')).toMatchObject({
      type: 'proposeTrade',
      to: 2,
    })
  })
})
