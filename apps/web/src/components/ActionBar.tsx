import type { Command, Game, PlayerId } from '@antitrust/engine'
import { formatMoney } from '../game/money'
import { type ButtonVariant, moveButtons } from '../game/moveButtons'
import type { Lang, TKey } from '../i18n'
import { t } from '../i18n'

interface ActionBarProps {
  game: Game
  moves: Command[]
  me: PlayerId | null
  lang: Lang
  onCommand: (cmd: Command) => void
  onOpenManage: () => void
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'bg-felt text-white hover:bg-felt-bright border-felt-bright/50',
  neutral: 'bg-raised text-slate-100 hover:border-gold-bright border-line',
  danger: 'bg-debt/20 text-debt hover:bg-debt/30 border-debt/50',
}

export function ActionBar({ game, moves, me, lang, onCommand, onOpenManage }: ActionBarProps) {
  if (me === null || game.state.winner !== null) return null
  const buttons = moveButtons(game, moves, me)

  if (buttons.length === 0) {
    return (
      <div className="flex items-center justify-center rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-muted">
        {t(lang, 'reason.notYourTurn')}
      </div>
    )
  }

  return (
    <div className="flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-line bg-surface px-4 py-3">
      {buttons.map((btn) => {
        const formattedParams = btn.params
          ? Object.fromEntries(
              Object.entries(btn.params).map(([k, v]) => [
                k,
                k === 'amount' && typeof v === 'number' ? formatMoney(v, lang) : v,
              ]),
            )
          : undefined
        const label = t(lang, btn.labelKey as TKey, formattedParams)
        const title = btn.reasonKey ? t(lang, btn.reasonKey as TKey) : undefined
        const key = btn.command
          ? `${btn.command.type}-${'tile' in btn.command ? btn.command.tile : 'x'}`
          : btn.labelKey
        return (
          <button
            key={key}
            type="button"
            disabled={btn.disabled}
            title={title}
            onClick={() => {
              if (btn.command === null) onOpenManage()
              else onCommand(btn.command)
            }}
            className={`tnum rounded-xl border px-4 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${VARIANT_CLASSES[btn.variant]}`}
          >
            {label}
          </button>
        )
      })}
    </div>
  )
}
