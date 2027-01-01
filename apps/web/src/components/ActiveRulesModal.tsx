import { MODES, type Settings } from '@antitrust/content'
import { useEffect } from 'react'
import { formatMoney } from '../game/money'
import { countCustomizedRules, detectMatchingModeId } from '../game/rulesSummary'
import type { Lang, TKey } from '../i18n'
import { pickText, t } from '../i18n'
import { UiIcon } from './SvgIcons'

interface ActiveRulesModalProps {
  settings: Settings
  lang: Lang
  onClose: () => void
}

function BoolRuleRow({ label, enabled, lang }: { label: string; enabled: boolean; lang: Lang }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-white/85 px-3 py-1.5 text-xs">
      <span className="font-semibold text-ink">{label}</span>
      <span
        className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${
          enabled ? 'border-felt/50 bg-grass text-felt' : 'border-line bg-paper-warm text-ink-soft'
        }`}
      >
        {t(lang, enabled ? 'rules.on' : 'rules.off')}
      </span>
    </div>
  )
}

export function ActiveRulesModal({ settings, lang, onClose }: ActiveRulesModalProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const matchedId = detectMatchingModeId(settings)
  const matchedPreset = MODES.find((m) => m.id === matchedId)
  const customCount = countCustomizedRules(settings)

  const boolRows: Array<{ label: TKey; enabled: boolean }> = [
    { label: 'lobby.s_allowMortgage', enabled: settings.allowMortgage },
    { label: 'lobby.s_mortgageFee', enabled: settings.allowMortgage && settings.mortgageFee },
    { label: 'lobby.s_noRentInJail', enabled: settings.noRentInJail },
    { label: 'lobby.s_auction', enabled: settings.auction },
    { label: 'lobby.s_freeParkingJackpot', enabled: settings.freeParkingJackpot },
    { label: 'lobby.s_doubleRentOnFullSet', enabled: settings.doubleRentOnFullSet },
    { label: 'lobby.s_evenBuild', enabled: settings.evenBuild },
    { label: 'lobby.s_allowTrading', enabled: settings.allowTrading },
    { label: 'lobby.s_allowBuyout', enabled: settings.allowBuyout },
    { label: 'lobby.s_randomizeTurnOrder', enabled: settings.randomizeTurnOrder },
    { label: 'lobby.s_requireMonopolyToBuild', enabled: settings.requireMonopolyToBuild },
    { label: 'lobby.s_firstLapNoBuy', enabled: settings.firstLapNoBuy },
    { label: 'lobby.s_tripleDoublesToJail', enabled: settings.tripleDoublesToJail },
  ]

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="active-rules-title"
      className="fixed inset-0 z-40 flex items-center justify-center scrim p-4"
    >
      <button
        type="button"
        aria-label={t(lang, 'manage.close')}
        onClick={onClose}
        className="absolute inset-0 cursor-default"
      />
      <div className="pop-in paper-card relative z-10 flex max-h-[88vh] w-full max-w-lg flex-col gap-3 rounded-2xl p-5">
        <div className="flex items-start justify-between gap-2 border-b-2 border-line pb-3">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-felt text-paper">
              <UiIcon name="sliders" className="h-4 w-4" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3
                  id="active-rules-title"
                  className="font-display text-lg font-extrabold text-ink"
                >
                  {t(lang, 'rules.title')}
                </h3>
                <span className="rounded-full border border-ink/40 bg-gold-bright px-2 py-0.5 text-[10px] font-extrabold text-ink">
                  {matchedPreset
                    ? pickText(matchedPreset.name, lang)
                    : `${t(lang, 'lobby.modeCustom')} (${customCount})`}
                </span>
              </div>
              <p className="text-xs text-ink-soft">{t(lang, 'rules.subtitle')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn-tactile btn-tactile-neutral inline-flex shrink-0 items-center gap-1 px-2.5 py-1 text-xs"
          >
            <UiIcon name="close" className="h-3.5 w-3.5" />
            {t(lang, 'manage.close')}
          </button>
        </div>

        <div className="flex flex-col gap-3 overflow-y-auto pr-1">
          <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
            <div className="rounded-xl border border-line bg-paper-warm p-2.5">
              <div className="text-[11px] text-ink-soft">{t(lang, 'lobby.s_startingCash')}</div>
              <div className="tnum mt-0.5 font-extrabold text-ink">
                {formatMoney(settings.startingCash, lang)}
              </div>
            </div>
            <div className="rounded-xl border border-line bg-paper-warm p-2.5">
              <div className="text-[11px] text-ink-soft">{t(lang, 'lobby.s_goSalary')}</div>
              <div className="tnum mt-0.5 font-extrabold text-ink">
                {formatMoney(settings.goSalary, lang)}
              </div>
            </div>
            <div className="rounded-xl border border-line bg-paper-warm p-2.5">
              <div className="text-[11px] text-ink-soft">{t(lang, 'lobby.s_jailFine')}</div>
              <div className="tnum mt-0.5 font-extrabold text-ink">
                {formatMoney(settings.jailFine, lang)}
              </div>
            </div>
            <div className="rounded-xl border border-line bg-paper-warm p-2.5">
              <div className="text-[11px] text-ink-soft">
                {t(lang, 'lobby.s_startingProperties')}
              </div>
              <div className="tnum mt-0.5 font-extrabold text-ink">
                {settings.startingProperties > 0
                  ? t(lang, 'rules.tilesCount', { n: settings.startingProperties })
                  : t(lang, 'rules.none')}
              </div>
            </div>
            <div className="rounded-xl border border-line bg-paper-warm p-2.5">
              <div className="text-[11px] text-ink-soft">{t(lang, 'lobby.s_monopolyWinCount')}</div>
              <div className="tnum mt-0.5 font-extrabold text-ink">
                {settings.monopolyWinCount > 0
                  ? t(lang, 'rules.setsCount', { n: settings.monopolyWinCount })
                  : t(lang, 'rules.none')}
              </div>
            </div>
            <div className="rounded-xl border border-line bg-paper-warm p-2.5">
              <div className="text-[11px] text-ink-soft">{t(lang, 'lobby.s_bankruptcyAssets')}</div>
              <div className="mt-0.5 font-extrabold text-ink">
                {t(
                  lang,
                  settings.bankruptcyAssets === 'creditor'
                    ? 'lobby.bankruptcy_creditor'
                    : 'lobby.bankruptcy_bank',
                )}
              </div>
            </div>
            <div className="rounded-xl border border-line bg-paper-warm p-2.5">
              <div className="text-[11px] text-ink-soft">{t(lang, 'lobby.s_snakeEyesBonus')}</div>
              <div className="tnum mt-0.5 font-extrabold text-ink">
                {settings.snakeEyesBonus > 0
                  ? formatMoney(settings.snakeEyesBonus, lang)
                  : t(lang, 'rules.none')}
              </div>
            </div>
            <div className="rounded-xl border border-line bg-paper-warm p-2.5">
              <div className="text-[11px] text-ink-soft">{t(lang, 'lobby.s_maxJailTurns')}</div>
              <div className="tnum mt-0.5 font-extrabold text-ink">
                {t(lang, 'rules.turnsCount', { n: settings.maxJailTurns })}
              </div>
            </div>
            <div className="rounded-xl border border-line bg-paper-warm p-2.5">
              <div className="text-[11px] text-ink-soft">{t(lang, 'lobby.s_turnLimit')}</div>
              <div className="tnum mt-0.5 font-extrabold text-ink">
                {settings.turnLimit > 0
                  ? t(lang, 'rules.turnsCount', { n: settings.turnLimit })
                  : t(lang, 'rules.unlimited')}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {boolRows.map((row) => (
              <BoolRuleRow
                key={row.label}
                label={t(lang, row.label)}
                enabled={row.enabled}
                lang={lang}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
