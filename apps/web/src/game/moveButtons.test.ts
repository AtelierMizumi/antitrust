import { classicMode } from '@antitrust/content'
import { describe, expect, it } from 'vitest'
import { buildFixtureGame } from './fixtures'
import { moveButtons } from './moveButtons'

const seats = [
  { kind: 'human', name: 'Bạn', difficulty: 'normal' },
  { kind: 'bot', name: 'Bot 1', difficulty: 'normal' },
  { kind: 'bot', name: 'Bot 2', difficulty: 'normal' },
  { kind: 'bot', name: 'Bot 3', difficulty: 'normal' },
] as const

describe('moveButtons', () => {
  it('maps a pending buy to Buy (with price) + Decline (auction variant)', () => {
    const game = buildFixtureGame(seats, classicMode.settings)
    const buttons = moveButtons(
      game,
      [
        { type: 'buy', player: 0 },
        { type: 'decline', player: 0 },
      ],
      0,
    )
    expect(buttons).toHaveLength(2)
    expect(buttons[0]).toMatchObject({
      labelKey: 'action.buy',
      params: { amount: 220 },
      variant: 'primary',
      disabled: false,
    })
    expect(buttons[1]).toMatchObject({ labelKey: 'action.declineAuction', icon: 'gavel' })
  })

  it('disables Buy when cash is short, with a reason', () => {
    const game = buildFixtureGame(seats, classicMode.settings)
    const poor = structuredClone(game)
    if (poor.state.players[0]) poor.state.players[0].cash = 10
    const buttons = moveButtons(
      poor,
      [
        { type: 'buy', player: 0 },
        { type: 'decline', player: 0 },
      ],
      0,
    )
    expect(buttons[0]).toMatchObject({ disabled: true, reasonKey: 'reason.cantAfford' })
  })

  it('shows a Manage button for tile-targeted moves plus End turn', () => {
    const game = buildFixtureGame(seats, classicMode.settings)
    const buttons = moveButtons(
      game,
      [
        { type: 'build', player: 0, tile: 27 },
        { type: 'endTurn', player: 0 },
      ],
      0,
    )
    expect(buttons.map((b) => b.labelKey)).toEqual(['action.endTurn', 'action.manage'])
    expect(buttons[1]?.command).toBeNull()
  })

  it('shows a Trade modal button during manage when at least 2 active players remain, and hides it otherwise', () => {
    const game = buildFixtureGame(seats, classicMode.settings)
    const manageGame = structuredClone(game)
    manageGame.state.pending = [{ id: 10, kind: 'manage', player: 0 }]
    const buttons = moveButtons(manageGame, [{ type: 'endTurn', player: 0 }], 0)
    const tradeBtn = buttons.find((b) => b.labelKey === 'action.trade')
    expect(tradeBtn).toMatchObject({
      command: null,
      modal: 'trade',
      icon: 'trade',
      disabled: false,
    })

    const rollGame = structuredClone(game)
    rollGame.state.pending = [{ id: 11, kind: 'roll', player: 0 }]
    const rollButtons = moveButtons(rollGame, [{ type: 'roll', player: 0 }], 0)
    expect(rollButtons.some((b) => b.labelKey === 'action.trade')).toBe(false)
  })

  it('maps jail options with affordability reasons', () => {
    const game = buildFixtureGame(seats, classicMode.settings)
    const jailed = structuredClone(game)
    jailed.state.pending = [{ id: 1, kind: 'jail', player: 2 }]
    if (jailed.state.players[2]) jailed.state.players[2].cash = 10
    const buttons = moveButtons(
      jailed,
      [
        { type: 'payJailFine', player: 2 },
        { type: 'useJailCard', player: 2 },
        { type: 'roll', player: 2 },
      ],
      2,
    )
    const byLabel = Object.fromEntries(buttons.map((b) => [b.labelKey, b]))
    expect(byLabel['action.payFine']).toMatchObject({
      disabled: true,
      reasonKey: 'reason.cantAfford',
    })
    expect(byLabel['action.useCard']).toMatchObject({ disabled: false })
    expect(byLabel['action.tryDoubles']).toMatchObject({ disabled: false })
  })

  it('disables the jail roll after three failed attempts', () => {
    const game = buildFixtureGame(seats, classicMode.settings)
    const forced = structuredClone(game)
    if (forced.state.players[0]) {
      forced.state.players[0].inJail = true
      forced.state.players[0].jailAttempts = 3
    }
    const buttons = moveButtons(forced, [{ type: 'roll', player: 0 }], 0)
    expect(buttons[0]).toMatchObject({ disabled: true, reasonKey: 'reason.jailRollsUsed' })
  })

  it('maps debt to Pay + Bankrupt with affordability on pay', () => {
    const game = buildFixtureGame(seats, classicMode.settings)
    const debt = structuredClone(game)
    debt.state.pending = [{ id: 1, kind: 'debt', player: 0, creditor: 'bank', amount: 9999 }]
    const buttons = moveButtons(
      debt,
      [
        { type: 'payDebt', player: 0 },
        { type: 'bankrupt', player: 0 },
      ],
      0,
    )
    expect(buttons[0]).toMatchObject({
      disabled: true,
      reasonKey: 'reason.cantAfford',
      labelKey: 'action.payDebt',
    })
    expect(buttons[1]).toMatchObject({ variant: 'danger', labelKey: 'action.bankrupt' })
  })
})
