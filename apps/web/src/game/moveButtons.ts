import type { Command, Game, PlayerId } from '@antitrust/engine'
import { pendingFor } from './deriveMoves'

/**
 * Maps the engine's legal moves for a player to action-bar buttons, including
 * disabled state + reason keys for the cases the UI can predict (affordability,
 * missing jail card, forced jail fine). Pure and unit-tested.
 */

export type MoveIcon =
  'dice' | 'coin' | 'gavel' | 'card' | 'jail' | 'house' | 'arrow' | 'skull' | 'trade'
export type ButtonVariant = 'primary' | 'neutral' | 'danger'

export interface MoveButton {
  /** null opens a modal (`manage` or `trade`). */
  command: Command | null
  modal?: 'manage' | 'trade'
  icon: MoveIcon
  variant: ButtonVariant
  labelKey: string
  params?: Record<string, string | number>
  disabled: boolean
  reasonKey: string | null
}

const TILE_COMMANDS = new Set<Command['type']>(['build', 'sellHouses', 'mortgage', 'unmortgage'])

function player(game: Game, id: PlayerId) {
  return game.state.players[id]
}

export function moveButtons(game: Game, moves: readonly Command[], me: PlayerId): MoveButton[] {
  const buttons: MoveButton[] = []
  const me_ = player(game, me)
  const cash = me_?.cash ?? 0
  const hasTileCommand = moves.some((m) => TILE_COMMANDS.has(m.type))
  const managePending = pendingFor(game, me)?.kind === 'manage'

  for (const move of moves) {
    switch (move.type) {
      case 'roll': {
        const forcedFine = me_?.inJail && me_.jailAttempts >= game.state.settings.maxJailTurns
        buttons.push({
          command: move,
          icon: 'dice',
          variant: 'primary',
          labelKey: me_?.inJail ? 'action.tryDoubles' : 'action.roll',
          disabled: Boolean(forcedFine),
          reasonKey: forcedFine ? 'reason.jailRollsUsed' : null,
        })
        break
      }
      case 'buy': {
        const p = pendingFor(game, me)
        const price = p?.kind === 'buy' ? p.price : 0
        buttons.push({
          command: move,
          icon: 'coin',
          variant: 'primary',
          labelKey: 'action.buy',
          params: { amount: price },
          disabled: cash < price,
          reasonKey: cash < price ? 'reason.cantAfford' : null,
        })
        break
      }
      case 'decline':
        buttons.push({
          command: move,
          icon: game.state.settings.auction ? 'gavel' : 'arrow',
          variant: 'neutral',
          labelKey: game.state.settings.auction ? 'action.declineAuction' : 'action.decline',
          disabled: false,
          reasonKey: null,
        })
        break
      case 'buyout': {
        const p = pendingFor(game, me)
        const price = p?.kind === 'buyout' ? p.price : 0
        buttons.push({
          command: move,
          icon: 'gavel',
          variant: 'primary',
          labelKey: 'action.buyout',
          params: { amount: price },
          disabled: cash < price,
          reasonKey: cash < price ? 'reason.cantAfford' : null,
        })
        break
      }
      case 'declineBuyout':
        buttons.push({
          command: move,
          icon: 'arrow',
          variant: 'neutral',
          labelKey: 'action.declineBuyout',
          disabled: false,
          reasonKey: null,
        })
        break
      case 'payJailFine': {
        const fine = game.state.settings.jailFine
        buttons.push({
          command: move,
          icon: 'coin',
          variant: 'neutral',
          labelKey: 'action.payFine',
          params: { amount: fine },
          disabled: cash < fine,
          reasonKey: cash < fine ? 'reason.cantAfford' : null,
        })
        break
      }
      case 'useJailCard':
        buttons.push({
          command: move,
          icon: 'card',
          variant: 'neutral',
          labelKey: 'action.useCard',
          disabled: (me_?.jailCards ?? 0) < 1,
          reasonKey: (me_?.jailCards ?? 0) < 1 ? 'reason.noJailCard' : null,
        })
        break
      case 'payDebt': {
        const p = pendingFor(game, me)
        const amount = p?.kind === 'debt' ? p.amount : 0
        buttons.push({
          command: move,
          icon: 'coin',
          variant: 'primary',
          labelKey: 'action.payDebt',
          params: { amount },
          disabled: cash < amount,
          reasonKey: cash < amount ? 'reason.cantAfford' : null,
        })
        break
      }
      case 'bankrupt':
        buttons.push({
          command: move,
          icon: 'skull',
          variant: 'danger',
          labelKey: 'action.bankrupt',
          disabled: false,
          reasonKey: null,
        })
        break
      case 'endTurn':
        buttons.push({
          command: move,
          icon: 'arrow',
          variant: 'neutral',
          labelKey: 'action.endTurn',
          disabled: false,
          reasonKey: null,
        })
        break
      case 'bid':
      case 'pass':
        // Sealed-bid answers live in the auction modal, not the action bar.
        break
      case 'proposeTrade':
      case 'acceptTrade':
      case 'rejectTrade':
      case 'cancelTrade':
        // Trade controls live in the Trade modal and waiting banner.
        break
      case 'build':
      case 'sellHouses':
      case 'mortgage':
      case 'unmortgage':
        break
    }
  }

  if (hasTileCommand || managePending) {
    buttons.push({
      command: null,
      modal: 'manage',
      icon: 'house',
      variant: 'neutral',
      labelKey: 'action.manage',
      disabled: false,
      reasonKey: null,
    })
  }

  const activeOthers = game.state.players.filter((p) => p.status === 'active' && p.id !== me)
  if (game.state.settings.allowTrading && managePending && activeOthers.length > 0) {
    buttons.push({
      command: null,
      modal: 'trade',
      icon: 'trade',
      variant: 'neutral',
      labelKey: 'action.trade',
      disabled: false,
      reasonKey: null,
    })
  }

  return buttons
}
