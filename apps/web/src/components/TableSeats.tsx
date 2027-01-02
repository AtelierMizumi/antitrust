import type { Game, PlayerId, PlayerState } from '@antitrust/engine'
import { useEffect, useLayoutEffect, useRef } from 'react'
import type { CashDelta } from '../game/cashDeltas'
import { pendingFor } from '../game/deriveMoves'
import { formatMoney } from '../game/money'
import type { ReactionKind, SeatReaction } from '../game/reactions'
import type { Lang, TKey } from '../i18n'
import { pickText, t } from '../i18n'
import { PawnSvg, ReactionBubbleSvg, UiIcon } from './SvgIcons'

/** Seconds until a bot steps in for a dropped player, or `bot` once it has. */
export type SeatPresence = number | 'bot'

interface TableSeatsProps {
  game: Game
  players: PlayerState[]
  lang: Lang
  humanIds: Set<PlayerId>
  hostPlayerId?: PlayerId | null
  reactions: SeatReaction[]
  cashDeltas?: CashDelta[]
  presence?: ReadonlyMap<PlayerId, SeatPresence>
  layout: 'rail' | 'strip'
  canTradeWith?: (playerId: PlayerId) => boolean
  onQuickTrade?: (playerId: PlayerId) => void
  onInspectPlayer?: (playerId: PlayerId) => void
}

const REACTION_KEYS: Record<ReactionKind, TKey> = {
  ouch: 'reaction.ouch',
  celebrate: 'reaction.celebrate',
  jail: 'reaction.jail',
  free: 'reaction.free',
  bankrupt: 'reaction.bankrupt',
  jackpot: 'reaction.jackpot',
  crown: 'reaction.crown',
  wave: 'reaction.wave',
  gg: 'reaction.gg',
}

interface OwnedSwatch {
  key: string
  color: string
  label: string
  mortgaged: boolean
  complete: boolean
}

function ownedSwatches(game: Game, playerId: PlayerId, lang: Lang): OwnedSwatch[] {
  const totalByGroup = new Map<string, number>()
  const ownedByGroup = new Map<string, number>()

  for (let i = 0; i < game.board.tiles.length; i += 1) {
    const tile = game.board.tiles[i]
    if (tile?.kind !== 'property') continue
    totalByGroup.set(tile.group, (totalByGroup.get(tile.group) ?? 0) + 1)
    if (game.state.tiles[i]?.owner === playerId) {
      ownedByGroup.set(tile.group, (ownedByGroup.get(tile.group) ?? 0) + 1)
    }
  }

  const swatches: OwnedSwatch[] = []
  for (let i = 0; i < game.board.tiles.length; i += 1) {
    const st = game.state.tiles[i]
    const tile = game.board.tiles[i]
    if (!st || !tile || st.owner !== playerId) continue

    const isProperty = tile.kind === 'property'
    const color = isProperty
      ? (game.board.groups[tile.group]?.color ?? '#64748b')
      : tile.kind === 'rail'
        ? '#334155'
        : '#D97706'
    const complete =
      isProperty &&
      (ownedByGroup.get(tile.group) ?? 0) > 0 &&
      ownedByGroup.get(tile.group) === totalByGroup.get(tile.group)

    swatches.push({
      key: `${i}-${color}`,
      color,
      label: pickText(tile.name, lang),
      mortgaged: st.mortgaged,
      complete,
    })
  }

  return swatches
}

export function TableSeats({
  game,
  players,
  lang,
  humanIds,
  hostPlayerId = null,
  reactions,
  cashDeltas = [],
  presence,
  layout,
  canTradeWith,
  onQuickTrade,
  onInspectPlayer,
}: TableSeatsProps) {
  const turnPlayer = game.state.winner === null ? game.state.turn.player : null
  const listRef = useRef<HTMLOListElement | null>(null)
  useEffect(() => {
    if (turnPlayer === null) return
    listRef.current
      ?.querySelector(`[data-player="${turnPlayer}"]`)
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
  }, [turnPlayer])

  // One blue plate slides to whoever plays next; rows change height, so it is measured.
  const plateRef = useRef<HTMLLIElement | null>(null)
  useLayoutEffect(() => {
    const plate = plateRef.current
    const row = listRef.current?.querySelector<HTMLElement>('.seat-turn')
    if (!plate) return
    plate.style.opacity = row ? '1' : '0'
    if (!row) return
    plate.style.width = `${row.offsetWidth}px`
    plate.style.height = `${row.offsetHeight}px`
    plate.style.transform = `translate(${row.offsetLeft}px, ${row.offsetTop}px)`
  })

  if (players.length === 0) return null
  const rail = layout === 'rail'

  return (
    <ol
      ref={listRef}
      aria-label={t(lang, 'panel.players')}
      className={`seat-list ${rail ? 'seat-list-rail' : 'seat-list-strip'}`}
    >
      <li ref={plateRef} aria-hidden="true" className="seat-plate" />
      {players.map((p) => {
        const isTurn = turnPlayer === p.id
        const pend = pendingFor(game, p.id)
        const swatches = ownedSwatches(game, p.id, lang)
        const reaction = reactions.find((r) => r.player === p.id)
        const delta = cashDeltas.find((d) => d.player === p.id)
        const isMe = humanIds.has(p.id)
        const isHost = !isMe && !p.isBot && hostPlayerId === p.id
        const roleLabel = isMe ? t(lang, 'panel.you') : isHost ? t(lang, 'panel.host') : null
        const status =
          p.status === 'bankrupt'
            ? { text: t(lang, 'panel.bankrupt'), tone: 'seat-status-bad' }
            : pend?.kind === 'debt'
              ? {
                  text: t(lang, 'panel.debt', { amount: formatMoney(pend.amount, lang) }),
                  tone: 'seat-status-bad',
                }
              : p.inJail
                ? { text: t(lang, 'panel.inJail'), tone: 'seat-status-warn' }
                : null
        const gone = p.status === 'bankrupt' ? undefined : presence?.get(p.id)
        const canTrade = rail && canTradeWith?.(p.id) === true && onQuickTrade !== undefined

        return (
          <li
            key={p.id}
            data-player={p.id}
            aria-current={isTurn ? 'true' : undefined}
            className={`seat ${isTurn ? 'seat-turn' : ''} ${
              p.status === 'bankrupt' ? 'seat-out' : ''
            }`}
          >
            <button
              type="button"
              aria-label={t(lang, 'portfolio.inspectHint', { name: p.name })}
              onClick={() => onInspectPlayer?.(p.id)}
              className="seat-main"
            >
              <span className="seat-pawn">
                <PawnSvg token={p.token} color={p.color} size={rail ? 26 : 20} />
              </span>
              <span className="seat-name">
                <span className="truncate">{p.name}</span>
                {roleLabel !== null && roleLabel !== p.name && (
                  <span className="seat-role">{roleLabel}</span>
                )}
              </span>
              <span className="seat-cash tnum">{formatMoney(p.cash, lang)}</span>
              {(status !== null ||
                gone !== undefined ||
                p.jailCards > 0 ||
                (rail && swatches.length > 0)) && (
                <span className="seat-detail">
                  {gone !== undefined && (
                    <span className="seat-status seat-status-warn tnum">
                      {gone === 'bot'
                        ? t(lang, 'panel.botStandIn')
                        : t(lang, 'panel.away', { s: gone })}
                    </span>
                  )}
                  {status && <span className={`seat-status ${status.tone}`}>{status.text}</span>}
                  {rail && p.jailCards > 0 && (
                    <span className="seat-status">
                      {t(lang, 'panel.jailCards', { n: p.jailCards })}
                    </span>
                  )}
                  {rail &&
                    swatches.map((s) => (
                      <span
                        key={s.key}
                        title={s.mortgaged ? `${s.label} (${t(lang, 'board.mortgaged')})` : s.label}
                        className={`seat-deed ${s.complete ? 'seat-deed-set' : ''} ${
                          s.mortgaged ? 'opacity-35' : ''
                        }`}
                        style={{ backgroundColor: s.color }}
                      />
                    ))}
                </span>
              )}
            </button>

            {canTrade && (
              <button
                type="button"
                aria-label={t(lang, 'trade.quickWith', { name: p.name })}
                title={t(lang, 'trade.quickWith', { name: p.name })}
                onClick={() => onQuickTrade?.(p.id)}
                className="seat-trade"
              >
                <UiIcon name="trade" className="h-4 w-4" />
              </button>
            )}
            {reaction && (
              <ReactionBubbleSvg
                key={reaction.id}
                kind={reaction.kind}
                label={t(lang, REACTION_KEYS[reaction.kind])}
              />
            )}
            {delta && (
              <span
                key={delta.id}
                aria-hidden="true"
                className={`cash-float seat-delta tnum ${
                  delta.amount > 0 ? 'bg-cash-light text-ink' : 'bg-debt text-white'
                }`}
              >
                {delta.amount > 0 ? '+' : '-'}
                {formatMoney(Math.abs(delta.amount), lang)}
              </span>
            )}
          </li>
        )
      })}
    </ol>
  )
}
