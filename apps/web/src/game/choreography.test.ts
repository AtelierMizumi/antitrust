import { classicBoard, classicDecks, classicMode } from '@antitrust/content'
import { apply, createGame, type Game, type GameEvent } from '@antitrust/engine'
import { describe, expect, it } from 'vitest'
import { diceSettleDurationMs, moveCue, planChoreography } from './choreography'

function makeGame(seed = 42): Game {
  return createGame({
    board: classicBoard,
    decks: classicDecks,
    settings: classicMode.settings,
    players: [
      { id: 0, name: 'Bạn', color: '#DC2626', token: 'crown', isBot: false },
      { id: 1, name: 'Bot 1', color: '#2563EB', token: 'rocket', isBot: true },
    ],
    seed,
  }).game
}

describe('planChoreography', () => {
  it('marks non-roll commands as instant single commit steps', () => {
    const prev = makeGame()
    const events: GameEvent[] = [{ type: 'bought', player: 0, tile: 1, price: 60, via: 'buy' }]
    const plan = planChoreography(prev, prev, events, {
      localHumanIds: new Set([0]),
      rollPower: 0.6,
      reducedMotion: false,
    })

    expect(plan.instant).toBe(true)
    expect(plan.steps).toHaveLength(1)
    expect(plan.steps[0]).toMatchObject({
      kind: 'commit',
      displayGame: prev,
      events,
      waitMs: 0,
    })
  })

  it('stages a normal roll onto an unowned street as [dice, move, commit] without early pending buy', () => {
    let prev = makeGame(1)
    let rolled = apply(prev, { type: 'roll', player: 0 })
    for (let seed = 1; seed < 50; seed += 1) {
      prev = makeGame(seed)
      rolled = apply(prev, { type: 'roll', player: 0 })
      const hasBuy = rolled.game.state.pending.some((p) => p.kind === 'buy')
      const hasCard = rolled.events.some((e) => e.type === 'cardDrawn')
      if (hasBuy && !hasCard) break
    }
    const movedEv = rolled.events.find((e) => e.type === 'moved')
    expect(movedEv).toBeDefined()
    if (movedEv?.type !== 'moved') return

    const plan = planChoreography(prev, rolled.game, rolled.events, {
      localHumanIds: new Set([0]),
      rollPower: 0.6,
      reducedMotion: false,
    })

    expect(plan.instant).toBe(false)
    expect(plan.steps.map((s) => s.kind)).toEqual(['dice', 'move', 'commit'])

    const [diceStep, moveStep, commitStep] = plan.steps
    expect(diceStep?.kind).toBe('dice')
    if (diceStep?.kind === 'dice') {
      expect(diceStep.displayGame.state.players[0]?.pos).toBe(0)
      expect(diceStep.displayGame.state.pending).toEqual([])
      expect(diceStep.waitMs).toBe(diceSettleDurationMs(0.6))
    }

    expect(moveStep?.kind).toBe('move')
    if (moveStep?.kind === 'move') {
      expect(moveStep.displayGame.state.players[0]?.pos).toBe(movedEv.to)
      expect(moveStep.displayGame.state.pending).toEqual([])
      expect(moveStep.move).toEqual({
        player: 0,
        from: movedEv.from,
        to: movedEv.to,
        direct: false,
      })
      expect(moveStep.waitMs).toBeGreaterThan(0)
    }

    expect(commitStep?.kind).toBe('commit')
    if (commitStep?.kind === 'commit') {
      expect(commitStep.displayGame).toBe(rolled.game)
      expect(commitStep.waitMs).toBe(0)
    }
  })

  it('gates card-teleport moves behind cardPeel while keeping pawn on event tile and hiding spoiler events', () => {
    const prev = makeGame()
    const card = classicDecks.find((c) => c.id === 'to-cat-linh')
    expect(card).toBeDefined()

    const next: Game = {
      ...prev,
      state: {
        ...prev.state,
        players: prev.state.players.map((p, i) => (i === 0 ? { ...p, pos: 25, cash: 1500 } : p)),
        pending: [{ id: 9, kind: 'buy', player: 0, tile: 25, price: 200 }],
      },
    }

    const events: GameEvent[] = [
      { type: 'diceRolled', player: 0, dice: [3, 4], doubles: false },
      { type: 'moved', player: 0, from: 0, to: 7, passedGo: false },
      { type: 'cardDrawn', player: 0, deck: 'luck', card: 'to-cat-linh' },
      { type: 'moved', player: 0, from: 7, to: 25, passedGo: false },
    ]

    const plan = planChoreography(prev, next, events, {
      localHumanIds: new Set([0]),
      rollPower: 0.65,
      reducedMotion: false,
    })

    expect(plan.steps.map((s) => s.kind)).toEqual(['dice', 'move', 'card', 'move', 'commit'])

    const cardStep = plan.steps[2]
    expect(cardStep?.kind).toBe('card')
    if (cardStep?.kind === 'card') {
      expect(cardStep.gate).toBe('cardPeel')
      expect(cardStep.player).toBe(0)
      expect(cardStep.card.id).toBe('to-cat-linh')
      expect(cardStep.displayGame.state.players[0]?.pos).toBe(7)
      expect(cardStep.displayGame.state.pending).toEqual([])
      expect(cardStep.revealEvents).toEqual([
        { type: 'cardDrawn', player: 0, deck: 'luck', card: 'to-cat-linh' },
      ])
      expect(cardStep.waitMs).toBe(0)
    }

    const leg2 = plan.steps[3]
    expect(leg2?.kind).toBe('move')
    if (leg2?.kind === 'move') {
      expect(leg2.move).toEqual({ player: 0, from: 7, to: 25, direct: false })
      expect(leg2.displayGame.state.players[0]?.pos).toBe(25)
    }

    const commit = plan.steps[4]
    expect(commit?.kind).toBe('commit')
    if (commit?.kind === 'commit') {
      expect(commit.displayGame).toBe(next)
    }
  })

  it('keeps Leg 2 GO salary out of the card gate and applies it during Leg 2 move', () => {
    const prevBase = makeGame()
    const prev: Game = {
      ...prevBase,
      state: {
        ...prevBase.state,
        players: prevBase.state.players.map((p, i) =>
          i === 0 ? { ...p, pos: 33, cash: 1500 } : p,
        ),
      },
    }
    const next: Game = {
      ...prev,
      state: {
        ...prev.state,
        players: prev.state.players.map((p, i) => (i === 0 ? { ...p, pos: 25, cash: 1700 } : p)),
      },
    }
    const events: GameEvent[] = [
      { type: 'diceRolled', player: 0, dice: [1, 2], doubles: false },
      { type: 'moved', player: 0, from: 33, to: 36, passedGo: false },
      { type: 'cardDrawn', player: 0, deck: 'luck', card: 'to-cat-linh' },
      { type: 'cash', player: 0, amount: 200, reason: 'salary' },
      { type: 'moved', player: 0, from: 36, to: 25, passedGo: true },
    ]

    const plan = planChoreography(prev, next, events, {
      localHumanIds: new Set([0]),
      rollPower: 0.6,
      reducedMotion: false,
    })

    const cardStep = plan.steps[2]
    expect(cardStep?.kind).toBe('card')
    if (cardStep?.kind === 'card') {
      expect(cardStep.displayGame.state.players[0]?.pos).toBe(36)
      expect(cardStep.displayGame.state.players[0]?.cash).toBe(1500)
    }

    const leg2 = plan.steps[3]
    expect(leg2?.kind).toBe('move')
    if (leg2?.kind === 'move') {
      expect(leg2.displayGame.state.players[0]?.pos).toBe(25)
      expect(leg2.displayGame.state.players[0]?.cash).toBe(1700)
      expect(leg2.events.some((e) => e.type === 'cash' && e.reason === 'salary')).toBe(true)
    }
  })

  it('uses a timed card beat for bots and remote players while keeping them on the event tile', () => {
    const prev = makeGame()
    const next: Game = {
      ...prev,
      state: {
        ...prev.state,
        players: prev.state.players.map((p, i) => (i === 1 ? { ...p, pos: 25 } : p)),
      },
    }
    const events: GameEvent[] = [
      { type: 'diceRolled', player: 1, dice: [3, 4], doubles: false },
      { type: 'moved', player: 1, from: 0, to: 7, passedGo: false },
      { type: 'cardDrawn', player: 1, deck: 'luck', card: 'to-cat-linh' },
      { type: 'moved', player: 1, from: 7, to: 25, passedGo: false },
    ]

    const plan = planChoreography(prev, next, events, {
      localHumanIds: new Set([0]),
      rollPower: 0.65,
      reducedMotion: false,
    })

    const cardStep = plan.steps[2]
    expect(cardStep?.kind).toBe('card')
    if (cardStep?.kind === 'card') {
      expect(cardStep.gate).toBe('timed')
      expect(cardStep.waitMs).toBe(550)
      expect(cardStep.displayGame.state.players[1]?.pos).toBe(7)
      expect(cardStep.revealEvents).toEqual([
        { type: 'cardDrawn', player: 1, deck: 'luck', card: 'to-cat-linh' },
      ])
    }
  })

  it('does not spoil cash-only card rewards before human card peel completes', () => {
    const prev = makeGame()
    const next: Game = {
      ...prev,
      state: {
        ...prev.state,
        players: prev.state.players.map((p, i) => (i === 0 ? { ...p, pos: 7, cash: 1600 } : p)),
        bank: prev.state.bank - 100,
      },
    }
    const events: GameEvent[] = [
      { type: 'diceRolled', player: 0, dice: [3, 4], doubles: false },
      { type: 'moved', player: 0, from: 0, to: 7, passedGo: false },
      { type: 'cardDrawn', player: 0, deck: 'luck', card: 'lottery' },
      { type: 'cash', player: 0, amount: 100, reason: 'card' },
    ]

    const plan = planChoreography(prev, next, events, {
      localHumanIds: new Set([0]),
      rollPower: 0.6,
      reducedMotion: false,
    })

    expect(plan.steps.map((s) => s.kind)).toEqual(['dice', 'move', 'card', 'commit'])
    const cardStep = plan.steps[2]
    if (cardStep?.kind === 'card') {
      expect(cardStep.displayGame.state.players[0]?.cash).toBe(1500)
    }
    const commitStep = plan.steps[3]
    if (commitStep?.kind === 'commit') {
      expect(commitStep.displayGame.state.players[0]?.cash).toBe(1600)
      expect(commitStep.events).toEqual([{ type: 'cash', player: 0, amount: 100, reason: 'card' }])
    }
  })

  it('stages Go To Jail tile as hop to tile 30 then direct jump to jail', () => {
    const prevBase = makeGame()
    const prev: Game = {
      ...prevBase,
      state: {
        ...prevBase.state,
        players: prevBase.state.players.map((p, i) => (i === 0 ? { ...p, pos: 25 } : p)),
      },
    }
    const next: Game = {
      ...prev,
      state: {
        ...prev.state,
        players: prev.state.players.map((p, i) => (i === 0 ? { ...p, pos: 10, inJail: true } : p)),
      },
    }
    const events: GameEvent[] = [
      { type: 'diceRolled', player: 0, dice: [2, 3], doubles: false },
      { type: 'moved', player: 0, from: 25, to: 30, passedGo: false },
      { type: 'jailed', player: 0, reason: 'tile' },
      { type: 'turnEnded', player: 0 },
      { type: 'turnStarted', player: 1, index: 1 },
    ]

    const plan = planChoreography(prev, next, events, {
      localHumanIds: new Set([0]),
      rollPower: 0.6,
      reducedMotion: false,
    })

    expect(plan.steps.map((s) => s.kind)).toEqual(['dice', 'move', 'move', 'commit'])
    const hopTo30 = plan.steps[1]
    const jumpToJail = plan.steps[2]
    if (hopTo30?.kind === 'move') {
      expect(hopTo30.move).toEqual({ player: 0, from: 25, to: 30, direct: false })
    }
    if (jumpToJail?.kind === 'move') {
      expect(jumpToJail.move).toEqual({ player: 0, from: 30, to: 10, direct: true })
      expect(jumpToJail.displayGame.state.players[0]?.pos).toBe(10)
      expect(jumpToJail.displayGame.state.players[0]?.inJail).toBe(true)
    }
  })

  it('stages 3rd doubles jailed without moved event as direct jump from previous position', () => {
    const prevBase = makeGame()
    const prev: Game = {
      ...prevBase,
      state: {
        ...prevBase.state,
        players: prevBase.state.players.map((p, i) =>
          i === 0 ? { ...p, pos: 14, doubles: 2 } : p,
        ),
      },
    }
    const next: Game = {
      ...prev,
      state: {
        ...prev.state,
        players: prev.state.players.map((p, i) =>
          i === 0 ? { ...p, pos: 10, inJail: true, doubles: 0 } : p,
        ),
      },
    }
    const events: GameEvent[] = [
      { type: 'diceRolled', player: 0, dice: [4, 4], doubles: true },
      { type: 'jailed', player: 0, reason: 'doubles' },
      { type: 'turnEnded', player: 0 },
      { type: 'turnStarted', player: 1, index: 1 },
    ]

    const plan = planChoreography(prev, next, events, {
      localHumanIds: new Set([0]),
      rollPower: 0.6,
      reducedMotion: false,
    })

    expect(plan.steps.map((s) => s.kind)).toEqual(['dice', 'move', 'commit'])
    const jump = plan.steps[1]
    if (jump?.kind === 'move') {
      expect(jump.move).toEqual({ player: 0, from: 14, to: 10, direct: true })
    }
  })

  it('stages secondary utility roll after a movement card as [dice, move, card, move, dice, commit]', () => {
    const prevBase = makeGame()
    const prev: Game = {
      ...prevBase,
      state: {
        ...prevBase.state,
        players: prevBase.state.players.map((p, i) => (i === 0 ? { ...p, pos: 12 } : p)),
        tiles: prevBase.state.tiles.map((st, idx) => (idx === 28 ? { ...st, owner: 1 } : st)),
      },
    }
    const next: Game = {
      ...prev,
      state: {
        ...prev.state,
        players: prev.state.players.map((p, i) =>
          i === 0 ? { ...p, pos: 28, cash: 1468 } : { ...p, cash: 1532 },
        ),
      },
    }
    const events: GameEvent[] = [
      { type: 'diceRolled', player: 0, dice: [2, 3], doubles: false },
      { type: 'moved', player: 0, from: 12, to: 17, passedGo: false },
      { type: 'cardDrawn', player: 0, deck: 'market', card: 'to-song-da' },
      { type: 'moved', player: 0, from: 17, to: 28, passedGo: false },
      { type: 'diceRolled', player: 0, dice: [3, 5], doubles: false },
      { type: 'cash', player: 0, amount: -32, reason: 'rent' },
      { type: 'cash', player: 1, amount: 32, reason: 'rent' },
      { type: 'rentPaid', from: 0, to: 1, tile: 28, amount: 32 },
    ]

    const plan = planChoreography(prev, next, events, {
      localHumanIds: new Set([0]),
      rollPower: 0.6,
      reducedMotion: false,
    })

    expect(plan.steps.map((s) => s.kind)).toEqual([
      'dice',
      'move',
      'card',
      'move',
      'dice',
      'commit',
    ])
    const utilDice = plan.steps[4]
    if (utilDice?.kind === 'dice') {
      expect(utilDice.diceRoll.values).toEqual([3, 5])
    }
  })

  it('zeroes animation waits under reducedMotion while still gating local human cards behind cardPeel', () => {
    const prev = makeGame()
    const next: Game = {
      ...prev,
      state: {
        ...prev.state,
        players: prev.state.players.map((p, i) => (i === 0 ? { ...p, pos: 25 } : p)),
      },
    }
    const events: GameEvent[] = [
      { type: 'diceRolled', player: 0, dice: [3, 4], doubles: false },
      { type: 'moved', player: 0, from: 0, to: 7, passedGo: false },
      { type: 'cardDrawn', player: 0, deck: 'luck', card: 'to-cat-linh' },
      { type: 'moved', player: 0, from: 7, to: 25, passedGo: false },
    ]

    const plan = planChoreography(prev, next, events, {
      localHumanIds: new Set([0]),
      rollPower: 0.6,
      reducedMotion: true,
    })

    expect(plan.steps.map((s) => s.kind)).toEqual(['dice', 'move', 'card', 'move', 'commit'])
    for (const step of plan.steps) {
      expect(step.waitMs).toBe(0)
    }
    const cardStep = plan.steps[2]
    if (cardStep?.kind === 'card') {
      expect(cardStep.gate).toBe('cardPeel')
      expect(cardStep.displayGame.state.players[0]?.pos).toBe(7)
    }
  })
})

describe('moveCue', () => {
  it('pays salary only when the engine did', () => {
    const moved = { type: 'moved', player: 0, from: 22, to: 3, passedGo: true } as const
    expect(moveCue([{ type: 'cash', player: 0, amount: 200, reason: 'salary' }, moved])).toEqual({
      salary: true,
      forward: true,
    })
  })

  it('stays quiet for a card that walks back across Start', () => {
    expect(moveCue([{ type: 'moved', player: 0, from: 2, to: 23, passedGo: false }])).toEqual({
      salary: false,
      forward: false,
    })
  })
})
