import type { Game, PlayerId } from '@antitrust/engine'
import { pendingFor } from '../game/deriveMoves'
import { formatMoney } from '../game/money'
import type { Lang } from '../i18n'
import { t } from '../i18n'

interface PlayerPanelProps {
  game: Game
  lang: Lang
  humanIds: Set<PlayerId>
}

export function PlayerPanel({ game, lang, humanIds }: PlayerPanelProps) {
  return (
    <aside className="flex w-full flex-col gap-2 rounded-2xl border border-line bg-surface p-3 lg:w-72">
      <h3 className="px-1 text-xs font-semibold uppercase tracking-wider text-muted">
        {t(lang, 'panel.players')}
      </h3>
      <div className="flex max-h-[560px] flex-col gap-2 overflow-y-auto pr-0.5">
        {game.state.players.map((p) => {
          const isTurn = game.state.turn.player === p.id && game.state.winner === null
          const pend = pendingFor(game, p.id)
          const tileCount = game.state.tiles.filter((st) => st.owner === p.id).length
          return (
            <div
              key={p.id}
              className={`rounded-xl border border-line bg-raised px-3 py-2 transition ${
                isTurn ? 'turn-pulse border-gold-bright/70' : ''
              } ${p.status === 'bankrupt' ? 'opacity-45' : ''}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-3 w-3 shrink-0 rounded-full ring-2 ring-ink-deep"
                    style={{ backgroundColor: p.color }}
                  />
                  <span className="truncate text-sm font-semibold text-slate-100">{p.name}</span>
                  {humanIds.has(p.id) && (
                    <span className="rounded bg-felt/30 px-1.5 py-0.5 text-[10px] font-medium text-cash">
                      {t(lang, 'panel.you')}
                    </span>
                  )}
                </div>
                <span className="tnum text-sm font-bold text-cash">
                  {formatMoney(p.cash, lang)}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                <span className="tnum">#{p.pos}</span>
                <span>·</span>
                <span className="tnum">{tileCount} ô</span>
                {p.status === 'bankrupt' && (
                  <span className="rounded bg-debt/20 px-1.5 py-0.5 text-debt">
                    {t(lang, 'panel.bankrupt')}
                  </span>
                )}
                {p.inJail && (
                  <span className="rounded bg-gold/20 px-1.5 py-0.5 text-gold-bright">
                    {t(lang, 'panel.inJail')}
                  </span>
                )}
                {p.jailCards > 0 && (
                  <span className="rounded bg-surface px-1.5 py-0.5 text-slate-200">
                    {t(lang, 'panel.jailCards', { n: p.jailCards })}
                  </span>
                )}
                {pend?.kind === 'debt' && (
                  <span className="tnum rounded bg-debt/20 px-1.5 py-0.5 text-debt">
                    {t(lang, 'panel.debt', { amount: formatMoney(pend.amount, lang) })}
                  </span>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </aside>
  )
}
