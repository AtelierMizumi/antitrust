import type { Game, PlayerId, PlayerState } from '@antitrust/engine'
import type { CashDelta } from '../game/cashDeltas'
import { pendingFor } from '../game/deriveMoves'
import { formatMoney } from '../game/money'
import type { ReactionKind, SeatReaction } from '../game/reactions'
import type { Lang, TKey } from '../i18n'
import { pickText, t } from '../i18n'
import { PawnSvg, ReactionBubbleSvg, UiIcon } from './SvgIcons'

interface TableSeatsProps {
  game: Game
  players: PlayerState[]
  lang: Lang
  humanIds: Set<PlayerId>
  hostPlayerId?: PlayerId | null
  reactions: SeatReaction[]
  cashDeltas?: CashDelta[]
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
  layout,
  canTradeWith,
  onQuickTrade,
  onInspectPlayer,
}: TableSeatsProps) {
  if (players.length === 0) return null

  return (
    <div
      className={
        layout === 'rail' ? 'flex w-full flex-col gap-3' : 'flex w-full gap-2 overflow-x-auto pb-1'
      }
    >
      {players.map((p) => {
        const isTurn = game.state.turn.player === p.id && game.state.winner === null
        const pend = pendingFor(game, p.id)
        const swatches = ownedSwatches(game, p.id, lang)
        const tileCount = swatches.length
        const reaction = reactions.find((r) => r.player === p.id)
        const delta = cashDeltas.find((d) => d.player === p.id)
        const isMe = humanIds.has(p.id)
        const isRemoteHost = !isMe && !p.isBot && hostPlayerId !== null && p.id === hostPlayerId
        const badgeKey: TKey = isMe
          ? 'panel.you'
          : p.isBot
            ? 'panel.bot'
            : isRemoteHost
              ? 'panel.host'
              : 'panel.online'

        return (
          <div
            key={p.id}
            className={`relative rounded-2xl border-2 border-ink bg-paper px-3 py-2.5 shadow-[0_3px_0_#b59268] transition ${
              layout === 'strip' ? 'min-w-[172px] shrink-0' : 'w-full'
            } ${isTurn ? 'turn-pulse border-coral-dark' : ''} ${
              p.status === 'bankrupt' ? 'opacity-50 grayscale-[0.4]' : ''
            }`}
          >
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
                className={`cash-float tnum pointer-events-none absolute -top-2.5 right-2.5 z-30 rounded-full border-2 border-ink px-2 py-0.5 text-xs font-extrabold shadow-[0_2px_0_#1f2933] ${
                  delta.amount > 0 ? 'bg-cash-light text-ink' : 'bg-debt text-white'
                }`}
              >
                {delta.amount > 0 ? '+' : '-'}
                {formatMoney(Math.abs(delta.amount), lang)}
              </span>
            )}

            {onInspectPlayer ? (
              <button
                type="button"
                aria-label={t(lang, 'portfolio.inspectHint', { name: p.name })}
                onClick={() => onInspectPlayer(p.id)}
                className="-mx-1.5 -my-1 flex w-[calc(100%+0.75rem)] items-center justify-between gap-2 rounded-xl px-1.5 py-1 text-left transition hover:bg-paper-warm/70 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-ink"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <PawnSvg token={p.token} color={p.color} size={28} className="shrink-0" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1">
                      <span className="font-display truncate text-sm font-extrabold text-ink underline-offset-2 hover:underline">
                        {p.name}
                      </span>
                    </div>
                    <span
                      className={`inline-block rounded-md px-1.5 py-[1px] text-[10px] font-bold ${
                        isMe
                          ? 'bg-felt text-paper'
                          : isRemoteHost
                            ? 'border border-oak-dark/50 bg-gold-bright/50 text-ink'
                            : !p.isBot
                              ? 'border border-felt/30 bg-grass text-felt'
                              : 'border border-line bg-paper-warm text-ink-soft'
                      }`}
                    >
                      {t(lang, badgeKey)}
                    </span>
                  </div>
                </div>
                <span className="tnum font-display shrink-0 text-sm font-extrabold text-cash">
                  {formatMoney(p.cash, lang)}
                </span>
              </button>
            ) : (
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <PawnSvg token={p.token} color={p.color} size={28} className="shrink-0" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1">
                      <span className="font-display truncate text-sm font-extrabold text-ink">
                        {p.name}
                      </span>
                    </div>
                    <span
                      className={`inline-block rounded-md px-1.5 py-[1px] text-[10px] font-bold ${
                        isMe
                          ? 'bg-felt text-paper'
                          : isRemoteHost
                            ? 'border border-oak-dark/50 bg-gold-bright/50 text-ink'
                            : !p.isBot
                              ? 'border border-felt/30 bg-grass text-felt'
                              : 'border border-line bg-paper-warm text-ink-soft'
                      }`}
                    >
                      {t(lang, badgeKey)}
                    </span>
                  </div>
                </div>
                <span className="tnum font-display shrink-0 text-sm font-extrabold text-cash">
                  {formatMoney(p.cash, lang)}
                </span>
              </div>
            )}

            {swatches.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {swatches.map((s) => (
                  <span
                    key={s.key}
                    title={s.mortgaged ? `${s.label} (${t(lang, 'board.mortgaged')})` : s.label}
                    className={`inline-block h-2.5 w-2.5 rounded-[3px] border border-ink/60 ${
                      s.mortgaged ? 'opacity-40' : ''
                    } ${s.complete ? 'ring-1 ring-gold-bright ring-offset-[1px]' : ''}`}
                    style={{ backgroundColor: s.color }}
                  />
                ))}
              </div>
            )}

            <div className="mt-2 flex flex-wrap items-center gap-1 text-[11px] font-semibold">
              <span className="tnum rounded-full border border-line bg-white/80 px-2 py-0.5 text-ink">
                {t(lang, 'panel.tiles', { n: tileCount })}
              </span>
              {p.status === 'bankrupt' && (
                <span className="rounded-full border border-debt/40 bg-debt/15 px-2 py-0.5 text-debt">
                  {t(lang, 'panel.bankrupt')}
                </span>
              )}
              {p.inJail && (
                <span className="rounded-full border border-gold/40 bg-gold-bright/30 px-2 py-0.5 text-gold">
                  {t(lang, 'panel.inJail')}
                </span>
              )}
              {p.jailCards > 0 && (
                <span className="rounded-full border border-felt/30 bg-felt/10 px-2 py-0.5 text-felt">
                  {t(lang, 'panel.jailCards', { n: p.jailCards })}
                </span>
              )}
              {pend?.kind === 'debt' && (
                <span className="tnum rounded-full border border-debt/40 bg-debt/15 px-2 py-0.5 text-debt">
                  {t(lang, 'panel.debt', { amount: formatMoney(pend.amount, lang) })}
                </span>
              )}
              {canTradeWith?.(p.id) && onQuickTrade && (
                <button
                  type="button"
                  aria-label={t(lang, 'trade.quickWith', { name: p.name })}
                  title={t(lang, 'trade.quickWith', { name: p.name })}
                  onClick={() => onQuickTrade(p.id)}
                  className="ml-auto inline-flex items-center gap-1 rounded-full border border-ink bg-gold-bright/85 px-2 py-0.5 text-[10px] font-extrabold text-ink transition hover:bg-gold-bright active:scale-95"
                >
                  <UiIcon name="trade" className="h-3 w-3" />
                  <span>{t(lang, 'action.trade')}</span>
                </button>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}
