import type { Creditor, Game, GameEvent, PlayerId, TileIndex } from '@antitrust/engine'
import type { Lang } from '../i18n'
import { pickText, t } from '../i18n'
import { openAuction } from './deriveMoves'
import { formatMoney } from './money'

/** Icons for the event-log feed, all mapped to inline SVG components. */
export type LogIcon =
  | 'dice'
  | 'cash'
  | 'pay'
  | 'gavel'
  | 'card'
  | 'jail'
  | 'bankrupt'
  | 'win'
  | 'build'
  | 'info'
  | 'trade'

export interface LogEntry {
  id: string
  icon: LogIcon
  text: string
}

function playerName(game: Game, _lang: Lang, id: PlayerId): string {
  return game.state.players[id]?.name ?? `#${id}`
}

function creditorName(game: Game, lang: Lang, creditor: Creditor): string {
  return creditor === 'bank' ? t(lang, 'log.bank') : playerName(game, lang, creditor)
}

function tileName(game: Game, lang: Lang, index: number): string {
  return pickText(game.board.tiles[index]?.name ?? { vi: '?', en: '?' }, lang)
}

function reasonLabel(lang: Lang, reason: Extract<GameEvent, { type: 'cash' }>['reason']): string {
  return t(lang, `log.r_${reason}`)
}

function deckLabel(lang: Lang, deck: 'luck' | 'market'): string {
  return t(lang, deck === 'luck' ? 'card.luck' : 'card.market')
}

export interface AuctionReveal {
  tile: TileIndex
  responses: Array<{ player: PlayerId; amount: number | 'pass' }>
}

/** Every sealed answer, once these events close the auction; null while it is still open. */
export function auctionResponses(
  prevGame: Game,
  events: readonly GameEvent[],
): AuctionReveal | null {
  const ended = events.find((e) => e.type === 'auctionEnded')
  const auction = openAuction(prevGame)
  if (ended?.type !== 'auctionEnded' || !auction) return null
  const last = new Map(
    events.flatMap((e) => (e.type === 'bid' ? [[e.player, e.amount] as const] : [])),
  )
  return {
    tile: ended.tile,
    responses: auction.eligible.map((player) => ({
      player,
      amount: last.get(player) ?? auction.responses[player] ?? 'pass',
    })),
  }
}

export function renderBidReveal(
  game: Game,
  reveal: AuctionReveal,
  lang: Lang,
): Omit<LogEntry, 'id'> {
  const bids = reveal.responses
    .map(({ player, amount }) =>
      amount === 'pass'
        ? t(lang, 'log.pass', { name: playerName(game, lang, player) })
        : t(lang, 'log.bid', {
            name: playerName(game, lang, player),
            amount: formatMoney(amount, lang),
          }),
    )
    .join(' · ')
  return {
    icon: 'gavel',
    text: t(lang, 'log.bidReveal', { tile: tileName(game, lang, reveal.tile), bids }),
  }
}

/** Human-readable line per engine event; unknown events render as info. */
export function renderEvent(game: Game, event: GameEvent, lang: Lang): Omit<LogEntry, 'id'> {
  const name = (id: PlayerId) => playerName(game, lang, id)
  const tile = (index: number) => tileName(game, lang, index)
  const money = (n: number) => formatMoney(n, lang)

  switch (event.type) {
    case 'gameStarted':
      return { icon: 'info', text: t(lang, 'log.started') }
    case 'turnStarted':
      return { icon: 'info', text: t(lang, 'log.turnStarted', { name: name(event.player) }) }
    case 'diceRolled':
      return {
        icon: 'dice',
        text:
          t(lang, 'log.dice', { name: name(event.player), a: event.dice[0], b: event.dice[1] }) +
          (event.doubles ? t(lang, 'log.doubles') : ''),
      }
    case 'moved':
      return {
        icon: 'dice',
        text: t(lang, 'log.moved', { name: name(event.player), tile: tile(event.to) }),
      }
    case 'cash': {
      const params = {
        name: name(event.player),
        amount: money(Math.abs(event.amount)),
        reason: reasonLabel(lang, event.reason),
      }
      return {
        icon: event.amount >= 0 ? 'cash' : 'pay',
        text: t(lang, event.amount >= 0 ? 'log.gain' : 'log.spend', params),
      }
    }
    case 'bought':
      return {
        icon: 'gavel',
        text: t(lang, event.via === 'auction' ? 'log.boughtAuction' : 'log.bought', {
          name: name(event.player),
          tile: tile(event.tile),
          amount: money(event.price),
        }),
      }
    case 'boughtOut':
      return {
        icon: 'gavel',
        text: t(lang, 'log.boughtOut', {
          buyer: name(event.buyer),
          seller: name(event.seller),
          tile: tile(event.tile),
          amount: money(event.price),
        }),
      }
    case 'rentPaid':
      return {
        icon: 'pay',
        text: t(lang, 'log.rent', {
          from: name(event.from),
          to: name(event.to),
          amount: money(event.amount),
          tile: tile(event.tile),
        }),
      }
    case 'mortgaged':
      return {
        icon: 'pay',
        text: t(lang, 'log.mortgaged', { name: name(event.player), tile: tile(event.tile) }),
      }
    case 'unmortgaged':
      return {
        icon: 'cash',
        text: t(lang, 'log.unmortgaged', { name: name(event.player), tile: tile(event.tile) }),
      }
    case 'built':
      return {
        icon: 'build',
        text: t(lang, 'log.built', {
          name: name(event.player),
          tile: tile(event.tile),
          n: event.houses,
        }),
      }
    case 'soldHouses':
      return {
        icon: 'build',
        text: t(lang, 'log.soldHouses', {
          name: name(event.player),
          tile: tile(event.tile),
          n: event.houses,
        }),
      }
    case 'cardDrawn': {
      const card = game.decks.find((c) => c.id === event.card)
      return {
        icon: 'card',
        text: t(lang, 'log.cardDrawn', {
          name: name(event.player),
          deck: deckLabel(lang, event.deck),
          card: card ? pickText(card.name, lang) : event.card,
        }),
      }
    }
    case 'jailed':
      return {
        icon: 'jail',
        text: t(lang, `log.jailed_${event.reason}`, { name: name(event.player) }),
      }
    case 'jailReleased':
      return {
        icon: 'jail',
        text: t(lang, `log.jailReleased_${event.reason}`, { name: name(event.player) }),
      }
    case 'auctionStarted':
      return {
        icon: 'gavel',
        text: t(lang, 'log.auctionStarted', { tile: tile(event.tile), n: event.eligible.length }),
      }
    case 'bid':
      if (game.state.settings.auctionStyle === 'live') {
        return {
          icon: 'gavel',
          text:
            event.amount === 'pass'
              ? t(lang, 'log.auctionOut', { name: name(event.player) })
              : t(lang, 'log.bid', { name: name(event.player), amount: money(event.amount) }),
        }
      }
      // Sealed: neither the price nor a pass may show before everyone has answered.
      return { icon: 'gavel', text: t(lang, 'log.bidSealed', { name: name(event.player) }) }
    case 'auctionWon':
      return {
        icon: 'gavel',
        text: t(lang, 'log.auctionWon', {
          name: name(event.player),
          tile: tile(event.tile),
          amount: money(event.amount),
        }),
      }
    case 'auctionEnded':
      return event.winner === null
        ? { icon: 'gavel', text: t(lang, 'log.auctionNoWinner', { tile: tile(event.tile) }) }
        : { icon: 'info', text: '' }
    case 'debt':
      return {
        icon: 'pay',
        text: t(lang, 'log.debt', {
          name: name(event.player),
          creditor: creditorName(game, lang, event.creditor),
          amount: money(event.amount),
        }),
      }
    case 'debtPaid':
      return {
        icon: 'cash',
        text: t(lang, 'log.debtPaid', {
          name: name(event.player),
          creditor: creditorName(game, lang, event.creditor),
          amount: money(event.amount),
        }),
      }
    case 'bankrupt':
      return { icon: 'bankrupt', text: t(lang, 'log.bankrupt', { name: name(event.player) }) }
    case 'turnEnded':
      return { icon: 'info', text: t(lang, 'log.turnEnded', { name: name(event.player) }) }
    case 'gameEnded':
      return { icon: 'win', text: t(lang, 'log.gameEnded', { name: name(event.winner) }) }
    case 'tradeProposed':
      return {
        icon: 'trade',
        text: t(lang, 'log.tradeProposed', { from: name(event.from), to: name(event.to) }),
      }
    case 'tradeAccepted':
      return {
        icon: 'trade',
        text: t(lang, 'log.tradeAccepted', { from: name(event.from), to: name(event.to) }),
      }
    case 'tradeRejected':
      return {
        icon: 'trade',
        text: t(lang, 'log.tradeRejected', { from: name(event.from), to: name(event.to) }),
      }
    case 'tradeCancelled':
      return {
        icon: 'trade',
        text: t(lang, 'log.tradeCancelled', { from: name(event.from), to: name(event.to) }),
      }
    case 'tradeCountered':
      return {
        icon: 'trade',
        text: t(lang, 'log.tradeCountered', { from: name(event.from), to: name(event.to) }),
      }
  }
}

export function renderEvents(
  game: Game,
  events: readonly GameEvent[],
  lang: Lang,
  firstId: number,
): LogEntry[] {
  const out: LogEntry[] = []
  for (const event of events) {
    const rendered = renderEvent(game, event, lang)
    if (rendered.text === '') continue
    out.push({ id: `${firstId + out.length}`, icon: rendered.icon, text: rendered.text })
  }
  return out
}
