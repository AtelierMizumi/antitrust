import type { BankruptcyAssets, Settings } from '@antitrust/content'
import { BOARDS, classicMode, MODES } from '@antitrust/content'
import { Fragment, useEffect, useState } from 'react'
import { formatMoney } from '../game/money'
import {
  countAdvancedOverrides,
  countCustomizedRules,
  detectMatchingModeId,
} from '../game/rulesSummary'
import { playSound } from '../game/sound'
import type { Lang, TKey } from '../i18n'
import { pickText, t } from '../i18n'
import { UiIcon } from './SvgIcons'

interface RulesCustomizerProps {
  lang: Lang
  boardId: string
  settings: Settings
  modeId: string
  rulesEditable: boolean
  isOnlineGuest: boolean
  muted: boolean
  onBoardIdChange?: (boardId: string) => void
  onModeIdChange?: (modeId: string) => void
  onSettingsChange: (settings: Settings) => void
}

const NUMBER_FIELDS: Array<{
  key:
    | 'startingCash'
    | 'goSalary'
    | 'landOnGoBonus'
    | 'jailFine'
    | 'turnLimit'
    | 'bankruptciesToEnd'
  label: TKey
  step: number
}> = [
  { key: 'startingCash', label: 'lobby.s_startingCash', step: 100 },
  { key: 'goSalary', label: 'lobby.s_goSalary', step: 50 },
  { key: 'landOnGoBonus', label: 'lobby.s_landOnGoBonus', step: 50 },
  { key: 'jailFine', label: 'lobby.s_jailFine', step: 10 },
  { key: 'turnLimit', label: 'lobby.s_turnLimit', step: 4 },
  { key: 'bankruptciesToEnd', label: 'lobby.s_bankruptciesToEnd', step: 1 },
]

const TIMER_PRESETS = [0, 30, 45, 60] as const
const START_PROP_PRESETS = [0, 1, 2, 3] as const
const MONOPOLY_WIN_PRESETS = [0, 2, 3, 4] as const
const JAIL_TURN_PRESETS = [1, 2, 3, 4, 5] as const
const AUCTION_SECONDS_PRESETS = [5, 8, 12, 20] as const
const SNAKE_EYES_PRESETS = [0, 200, 500] as const

type BooleanSettingKey =
  | 'allowMortgage'
  | 'mortgageFee'
  | 'noRentInJail'
  | 'auction'
  | 'freeParkingJackpot'
  | 'doubleRentOnFullSet'
  | 'evenBuild'
  | 'allowTrading'
  | 'allowBuyout'
  | 'randomizeTurnOrder'
  | 'requireMonopolyToBuild'
  | 'firstLapNoBuy'
  | 'tripleDoublesToJail'

const CORE_TOGGLES: Array<{
  key: BooleanSettingKey
  label: TKey
  desc: TKey
}> = [
  { key: 'allowMortgage', label: 'lobby.s_allowMortgage', desc: 'lobby.d_allowMortgage' },
  { key: 'mortgageFee', label: 'lobby.s_mortgageFee', desc: 'lobby.d_mortgageFee' },
  { key: 'noRentInJail', label: 'lobby.s_noRentInJail', desc: 'lobby.d_noRentInJail' },
  { key: 'auction', label: 'lobby.s_auction', desc: 'lobby.d_auction' },
  {
    key: 'freeParkingJackpot',
    label: 'lobby.s_freeParkingJackpot',
    desc: 'lobby.d_freeParkingJackpot',
  },
  {
    key: 'doubleRentOnFullSet',
    label: 'lobby.s_doubleRentOnFullSet',
    desc: 'lobby.d_doubleRentOnFullSet',
  },
  { key: 'evenBuild', label: 'lobby.s_evenBuild', desc: 'lobby.d_evenBuild' },
  { key: 'allowTrading', label: 'lobby.s_allowTrading', desc: 'lobby.d_allowTrading' },
  { key: 'allowBuyout', label: 'lobby.s_allowBuyout', desc: 'lobby.d_allowBuyout' },
  {
    key: 'randomizeTurnOrder',
    label: 'lobby.s_randomizeTurnOrder',
    desc: 'lobby.d_randomizeTurnOrder',
  },
]

const ADVANCED_TOGGLES: Array<{
  key: BooleanSettingKey
  label: TKey
  desc: TKey
}> = [
  {
    key: 'requireMonopolyToBuild',
    label: 'lobby.s_requireMonopolyToBuild',
    desc: 'lobby.d_requireMonopolyToBuild',
  },
  { key: 'firstLapNoBuy', label: 'lobby.s_firstLapNoBuy', desc: 'lobby.d_firstLapNoBuy' },
  {
    key: 'tripleDoublesToJail',
    label: 'lobby.s_tripleDoublesToJail',
    desc: 'lobby.d_tripleDoublesToJail',
  },
]

function RuleSwitchRow({
  label,
  desc,
  checked,
  disabled,
  onToggle,
}: {
  label: string
  desc: string
  checked: boolean
  disabled: boolean
  onToggle: () => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={onToggle}
      className={`flex w-full items-center justify-between gap-3 rounded-xl border-2 px-3 py-2 text-left transition ${
        checked ? 'border-felt/55 bg-grass/45' : 'border-line bg-white/80'
      } ${disabled ? 'cursor-not-allowed opacity-55' : 'cursor-pointer hover:border-ink/70'}`}
    >
      <span className="min-w-0">
        <span className="block text-xs font-extrabold leading-tight text-ink">{label}</span>
        <span className="mt-0.5 block text-[11px] font-medium leading-snug text-ink-soft">
          {desc}
        </span>
      </span>
      <span
        aria-hidden="true"
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-line transition-colors ${
          checked ? 'bg-felt' : 'bg-paper-warm'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 rounded-full border border-ink bg-paper shadow-sm transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-0.5'
          }`}
        />
      </span>
    </button>
  )
}

function AuctionStylePicker({
  lang,
  settings,
  disabled,
  onPick,
}: {
  lang: Lang
  settings: Settings
  disabled: boolean
  onPick: (partial: Partial<Settings>) => void
}) {
  const styles = [
    { id: 'sealed', label: 'lobby.auctionSealed', desc: 'lobby.auctionSealedDesc' },
    { id: 'live', label: 'lobby.auctionLive', desc: 'lobby.auctionLiveDesc' },
  ] as const
  return (
    <div className="ml-3 flex flex-col gap-2 border-l-2 border-felt/40 py-1 pl-3">
      <fieldset className="grid grid-cols-2 gap-1.5" disabled={disabled}>
        <legend className="sr-only">{t(lang, 'lobby.auctionStyle')}</legend>
        {styles.map(({ id, label, desc }) => {
          const on = settings.auctionStyle === id
          return (
            <button
              key={id}
              type="button"
              aria-pressed={on}
              onClick={() => onPick({ auctionStyle: id })}
              className={`choice px-2.5 py-2 text-left disabled:opacity-60 ${on ? 'choice-on' : ''}`}
            >
              <span className="block text-xs font-extrabold">{t(lang, label)}</span>
              <span className={`block text-[11px] leading-snug ${on ? '' : 'text-ink-soft'}`}>
                {t(lang, desc)}
              </span>
            </button>
          )
        })}
      </fieldset>
      {settings.auctionStyle === 'live' && (
        <fieldset className="flex flex-col gap-1" disabled={disabled}>
          <legend className="mb-1 text-xs font-semibold text-ink-soft">
            {t(lang, 'lobby.auctionSeconds')}
          </legend>
          <div className="grid grid-cols-4 gap-1.5">
            {AUCTION_SECONDS_PRESETS.map((secs) => (
              <button
                key={secs}
                type="button"
                aria-pressed={settings.auctionSeconds === secs}
                onClick={() => onPick({ auctionSeconds: secs })}
                className={`choice tnum px-2 py-1.5 text-xs font-extrabold disabled:opacity-60 ${
                  settings.auctionSeconds === secs ? 'choice-on' : ''
                }`}
              >
                {t(lang, 'hud.timerSeconds', { s: secs })}
              </button>
            ))}
          </div>
        </fieldset>
      )}
    </div>
  )
}

export function RulesCustomizer({
  lang,
  boardId,
  settings,
  modeId,
  rulesEditable,
  isOnlineGuest,
  muted,
  onBoardIdChange,
  onModeIdChange,
  onSettingsChange,
}: RulesCustomizerProps) {
  const matchedMode = detectMatchingModeId(settings)
  const customCount = countCustomizedRules(settings)
  const advancedCount = countAdvancedOverrides(settings)
  const [advancedOpen, setAdvancedOpen] = useState(() => advancedCount > 0)

  useEffect(() => {
    if (advancedCount > 0) {
      setAdvancedOpen(true)
    }
  }, [advancedCount])

  const patch = (partial: Partial<Settings>) => {
    onSettingsChange({ ...settings, ...partial })
  }

  return (
    <section className="flex w-full flex-col gap-4">
      {/* Board selector */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-1.5 text-xs font-extrabold text-felt">
          <UiIcon name="flag" className="h-3.5 w-3.5" />
          <span>{t(lang, 'lobby.boardTitle')}</span>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {BOARDS.map((b) => {
            const selected = boardId === b.id
            return (
              <button
                key={b.id}
                type="button"
                disabled={!rulesEditable}
                onClick={() => {
                  playSound('click', muted)
                  onBoardIdChange?.(b.id)
                }}
                title={t(lang, `board.vibe_${b.id}` as TKey)}
                className={`flex flex-col items-start rounded-xl border-2 px-2.5 py-2 text-left transition ${
                  selected
                    ? 'border-felt bg-grass shadow-sm'
                    : 'border-line bg-white/85 hover:border-ink/60'
                } disabled:cursor-not-allowed disabled:opacity-70`}
              >
                <span className="font-display text-xs font-extrabold leading-tight text-ink">
                  {pickText(b.name, lang)}
                </span>
                <span className="tnum mt-0.5 text-[10px] font-bold text-ink-soft">
                  {t(lang, 'lobby.boardTiles', { n: b.tiles.length })}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Mode presets banner */}
      <div className="rounded-xl border-2 border-felt bg-felt p-4 text-paper shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-gold-bright">
            <UiIcon name="sliders" className="h-3.5 w-3.5" />
            <span>{t(lang, 'lobby.modeTitle')}</span>
          </div>
          {matchedMode === 'custom' && (
            <span className="rounded-full border border-ink/40 bg-coral px-2 py-0.5 text-[10px] font-extrabold text-white">
              {t(lang, 'lobby.modeCustom')} ({customCount})
            </span>
          )}
        </div>

        <div className="mt-2.5 grid grid-cols-2 gap-2">
          {MODES.map((preset) => {
            const active =
              matchedMode === preset.id ||
              (matchedMode === 'custom' && modeId === preset.id && customCount === 0)
            return (
              <button
                key={preset.id}
                type="button"
                disabled={!rulesEditable}
                onClick={() => {
                  playSound('click', muted)
                  onModeIdChange?.(preset.id)
                  onSettingsChange({ ...preset.settings })
                }}
                className={`rounded-xl border-2 px-3 py-2 text-left transition ${
                  active
                    ? 'border-gold-bright bg-gold-bright text-ink shadow-sm'
                    : 'border-paper/25 bg-paper/10 text-paper hover:border-paper/60'
                } disabled:cursor-not-allowed disabled:opacity-70`}
              >
                <div className="font-display text-sm font-extrabold leading-tight">
                  {pickText(preset.name, lang)}
                </div>
                <div
                  className={`mt-0.5 line-clamp-2 text-[10px] font-semibold leading-snug ${
                    active ? 'text-ink/80' : 'text-paper/75'
                  }`}
                >
                  {preset.settings.turnLimit > 0
                    ? t(lang, 'lobby.modeQuickBadge', { n: preset.settings.turnLimit })
                    : pickText(preset.tagline, lang)}
                </div>
              </button>
            )
          })}
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] font-bold">
          <span className="tnum rounded-full bg-paper/15 px-2.5 py-0.5 text-paper">
            {t(lang, 'lobby.modeSummaryCash', {
              amount: formatMoney(settings.startingCash, lang),
            })}
          </span>
          <span className="tnum rounded-full bg-paper/15 px-2.5 py-0.5 text-paper">
            {t(lang, 'lobby.modeSummarySalary', {
              amount: formatMoney(settings.goSalary, lang),
            })}
          </span>
          {settings.freeParkingJackpot && (
            <span className="rounded-full bg-gold-bright px-2.5 py-0.5 text-ink">
              {t(lang, 'lobby.modeSummaryJackpot')}
            </span>
          )}
          {settings.turnTimerSeconds > 0 && (
            <span className="tnum rounded-full bg-paper/20 px-2.5 py-0.5 text-paper">
              {t(lang, 'hud.timerSeconds', { s: settings.turnTimerSeconds })}
            </span>
          )}
          {!settings.allowMortgage && (
            <span className="rounded-full bg-debt/90 px-2.5 py-0.5 text-paper">
              {t(lang, 'deed.mortgageDisabled')}
            </span>
          )}
          {settings.monopolyWinCount > 0 && (
            <span className="tnum rounded-full bg-coral px-2.5 py-0.5 text-white">
              {t(lang, 'rules.setsCount', { n: settings.monopolyWinCount })}
            </span>
          )}
          {settings.allowBuyout && (
            <span className="rounded-full bg-gold-bright px-2.5 py-0.5 text-ink">
              {t(lang, 'lobby.modeSummaryBuyout')}
            </span>
          )}
        </div>
      </div>

      <details className="rules-fold group">
        <summary className="flex cursor-pointer list-none items-center justify-between rounded-lg border border-line bg-white px-3 py-2.5 text-sm font-bold text-ink">
          <span>{t(lang, 'lobby.settingsTitle')}</span>
          <span
            aria-hidden="true"
            className="text-ink-soft transition-transform group-open:rotate-180"
          >
            ▾
          </span>
        </summary>
        <div className="flex flex-col gap-4 pt-4">
          {/* Header + live sync status */}
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-extrabold text-ink">
                {t(lang, 'lobby.settingsTitle')}
              </h2>
              <p className="text-xs text-ink-soft">
                {rulesEditable ? t(lang, 'lobby.settingsHint') : t(lang, 'p2p.rulesReadOnly')}
              </p>
            </div>
            {isOnlineGuest && (
              <span className="inline-flex items-center gap-1 rounded-full border border-felt/40 bg-grass px-2.5 py-0.5 text-[10px] font-extrabold text-felt">
                <UiIcon name="wifi" className="h-3 w-3" />
                {t(lang, 'lobby.liveSynced')}
              </span>
            )}
            {rulesEditable && customCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  playSound('click', muted)
                  onModeIdChange?.(classicMode.id)
                  onSettingsChange({ ...classicMode.settings })
                }}
                className="rounded-lg border border-line bg-paper-warm px-2 py-1 text-[11px] font-bold text-ink hover:border-ink"
              >
                {t(lang, 'lobby.resetPreset')}
              </button>
            )}
          </div>

          {/* Tier 1A: Economy & Pacing */}
          <div className="flex flex-col gap-2.5">
            <div className="text-xs font-extrabold text-felt">
              {t(lang, 'lobby.sectionEconomy')}
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {NUMBER_FIELDS.map(({ key, label, step }) => (
                <label
                  key={key}
                  className="flex flex-col justify-between gap-1 text-xs font-semibold text-ink-soft"
                >
                  <span>{t(lang, label)}</span>
                  <input
                    type="number"
                    min={0}
                    step={step}
                    disabled={!rulesEditable}
                    value={settings[key]}
                    onChange={(e) =>
                      patch({
                        [key]: Math.max(0, Number.parseInt(e.target.value, 10) || 0),
                      })
                    }
                    className="tnum rounded-lg border border-line bg-white/90 px-2.5 py-1.5 text-sm font-bold text-ink focus:border-ink focus:outline-none disabled:opacity-60"
                  />
                </label>
              ))}
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-ink-soft">
                {t(lang, 'lobby.s_turnTimerSeconds')}
              </span>
              <div className="grid grid-cols-4 gap-1.5">
                {TIMER_PRESETS.map((secs) => {
                  const active = settings.turnTimerSeconds === secs
                  return (
                    <button
                      key={secs}
                      type="button"
                      disabled={!rulesEditable}
                      onClick={() => {
                        playSound('click', muted)
                        patch({ turnTimerSeconds: secs })
                      }}
                      className={`tnum rounded-xl border-2 px-2 py-1.5 text-xs font-extrabold transition ${
                        active
                          ? 'border-felt bg-grass text-felt shadow-sm'
                          : 'border-line bg-white/85 text-ink-soft hover:border-ink/60'
                      } disabled:opacity-60`}
                    >
                      {secs === 0
                        ? t(lang, 'lobby.timerOff')
                        : t(lang, 'hud.timerSeconds', { s: secs })}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>

          {/* Tier 1B: Core Richup-style switches */}
          <div className="flex flex-col gap-2">
            <div className="text-xs font-extrabold text-felt">
              {t(lang, 'lobby.sectionCoreRules')}
            </div>
            <div className="flex flex-col gap-1.5">
              {CORE_TOGGLES.map(({ key, label, desc }) => {
                const disabled =
                  !rulesEditable || (key === 'mortgageFee' && !settings.allowMortgage)
                return (
                  <Fragment key={key}>
                    <RuleSwitchRow
                      label={t(lang, label)}
                      desc={t(lang, desc)}
                      checked={settings[key]}
                      disabled={disabled}
                      onToggle={() => {
                        playSound('click', muted)
                        patch({ [key]: !settings[key] })
                      }}
                    />
                    {key === 'auction' && settings.auction && (
                      <AuctionStylePicker
                        lang={lang}
                        settings={settings}
                        disabled={!rulesEditable}
                        onPick={(partial) => {
                          playSound('click', muted)
                          patch(partial)
                        }}
                      />
                    )}
                  </Fragment>
                )
              })}
            </div>
          </div>

          {/* Tier 2: Collapsible Advanced Variants */}
          <div className="rounded-xl border border-line bg-paper-warm/70">
            <button
              type="button"
              aria-expanded={advancedOpen}
              onClick={() => {
                playSound('click', muted)
                setAdvancedOpen((prev) => !prev)
              }}
              className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left"
            >
              <span className="flex items-center gap-2">
                <UiIcon name="sliders" className="h-4 w-4 text-felt" />
                <span className="font-display text-sm font-extrabold text-ink">
                  {t(lang, 'lobby.sectionAdvanced')}
                </span>
              </span>
              <span className="flex items-center gap-2">
                {advancedCount > 0 && (
                  <span className="tnum rounded-full border border-ink/40 bg-gold-bright px-2 py-0.5 text-[10px] font-extrabold text-ink">
                    {t(lang, 'lobby.advancedCount', { n: advancedCount })}
                  </span>
                )}
                <span className="text-xs font-extrabold text-ink-soft">
                  {advancedOpen ? '−' : '+'}
                </span>
              </span>
            </button>

            {advancedOpen && (
              <div className="flex flex-col gap-3 border-t border-line px-3 py-3">
                {/* Starting properties */}
                <div className="flex flex-col gap-1">
                  <span className="text-xs font-extrabold text-ink">
                    {t(lang, 'lobby.s_startingProperties')}
                  </span>
                  <span className="text-[11px] text-ink-soft">
                    {t(lang, 'lobby.d_startingProperties')}
                  </span>
                  <div className="mt-1 grid grid-cols-4 gap-1.5">
                    {START_PROP_PRESETS.map((count) => {
                      const active = settings.startingProperties === count
                      return (
                        <button
                          key={count}
                          type="button"
                          disabled={!rulesEditable}
                          onClick={() => {
                            playSound('click', muted)
                            patch({ startingProperties: count })
                          }}
                          className={`tnum rounded-xl border-2 px-2 py-1 text-xs font-extrabold transition ${
                            active
                              ? 'border-felt bg-grass text-felt shadow-sm'
                              : 'border-line bg-white/85 text-ink-soft hover:border-ink/60'
                          } disabled:opacity-60`}
                        >
                          {count === 0
                            ? t(lang, 'rules.off')
                            : t(lang, 'rules.tilesCount', { n: count })}
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Monopoly win count */}
                <div className="flex flex-col gap-1">
                  <span className="text-xs font-extrabold text-ink">
                    {t(lang, 'lobby.s_monopolyWinCount')}
                  </span>
                  <span className="text-[11px] text-ink-soft">
                    {t(lang, 'lobby.d_monopolyWinCount')}
                  </span>
                  <div className="mt-1 grid grid-cols-4 gap-1.5">
                    {MONOPOLY_WIN_PRESETS.map((count) => {
                      const active = settings.monopolyWinCount === count
                      return (
                        <button
                          key={count}
                          type="button"
                          disabled={!rulesEditable}
                          onClick={() => {
                            playSound('click', muted)
                            patch({ monopolyWinCount: count })
                          }}
                          className={`tnum rounded-xl border-2 px-1.5 py-1 text-xs font-extrabold transition ${
                            active
                              ? 'border-felt bg-grass text-felt shadow-sm'
                              : 'border-line bg-white/85 text-ink-soft hover:border-ink/60'
                          } disabled:opacity-60`}
                        >
                          {count === 0
                            ? t(lang, 'rules.off')
                            : t(lang, 'rules.setsCount', { n: count })}
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Bankruptcy assets destination */}
                <div className="flex flex-col gap-1">
                  <span className="text-xs font-extrabold text-ink">
                    {t(lang, 'lobby.s_bankruptcyAssets')}
                  </span>
                  <span className="text-[11px] text-ink-soft">
                    {t(lang, 'lobby.d_bankruptcyAssets')}
                  </span>
                  <div className="mt-1 grid grid-cols-2 gap-1.5">
                    {(['creditor', 'bank'] satisfies BankruptcyAssets[]).map((dest) => {
                      const active = settings.bankruptcyAssets === dest
                      return (
                        <button
                          key={dest}
                          type="button"
                          disabled={!rulesEditable}
                          onClick={() => {
                            playSound('click', muted)
                            patch({ bankruptcyAssets: dest })
                          }}
                          className={`rounded-xl border-2 px-2 py-1.5 text-xs font-extrabold transition ${
                            active
                              ? 'border-felt bg-grass text-felt shadow-sm'
                              : 'border-line bg-white/85 text-ink-soft hover:border-ink/60'
                          } disabled:opacity-60`}
                        >
                          {t(
                            lang,
                            dest === 'creditor'
                              ? 'lobby.bankruptcy_creditor'
                              : 'lobby.bankruptcy_bank',
                          )}
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Snake eyes bonus */}
                <div className="flex flex-col gap-1">
                  <span className="text-xs font-extrabold text-ink">
                    {t(lang, 'lobby.s_snakeEyesBonus')}
                  </span>
                  <span className="text-[11px] text-ink-soft">
                    {t(lang, 'lobby.d_snakeEyesBonus')}
                  </span>
                  <div className="mt-1 flex items-center gap-1.5">
                    {SNAKE_EYES_PRESETS.map((amount) => {
                      const active = settings.snakeEyesBonus === amount
                      return (
                        <button
                          key={amount}
                          type="button"
                          disabled={!rulesEditable}
                          onClick={() => {
                            playSound('click', muted)
                            patch({ snakeEyesBonus: amount })
                          }}
                          className={`tnum flex-1 rounded-xl border-2 px-2 py-1 text-xs font-extrabold transition ${
                            active
                              ? 'border-felt bg-grass text-felt shadow-sm'
                              : 'border-line bg-white/85 text-ink-soft hover:border-ink/60'
                          } disabled:opacity-60`}
                        >
                          {amount === 0 ? t(lang, 'rules.off') : formatMoney(amount, lang)}
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Max jail turns */}
                <div className="flex flex-col gap-1">
                  <span className="text-xs font-extrabold text-ink">
                    {t(lang, 'lobby.s_maxJailTurns')}
                  </span>
                  <span className="text-[11px] text-ink-soft">
                    {t(lang, 'lobby.d_maxJailTurns')}
                  </span>
                  <div className="mt-1 grid grid-cols-5 gap-1.5">
                    {JAIL_TURN_PRESETS.map((turns) => {
                      const active = settings.maxJailTurns === turns
                      return (
                        <button
                          key={turns}
                          type="button"
                          disabled={!rulesEditable}
                          onClick={() => {
                            playSound('click', muted)
                            patch({ maxJailTurns: turns })
                          }}
                          className={`tnum rounded-xl border-2 px-1.5 py-1 text-xs font-extrabold transition ${
                            active
                              ? 'border-felt bg-grass text-felt shadow-sm'
                              : 'border-line bg-white/85 text-ink-soft hover:border-ink/60'
                          } disabled:opacity-60`}
                        >
                          {turns}
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Advanced boolean switches */}
                <div className="flex flex-col gap-1.5">
                  {ADVANCED_TOGGLES.map(({ key, label, desc }) => (
                    <RuleSwitchRow
                      key={key}
                      label={t(lang, label)}
                      desc={t(lang, desc)}
                      checked={settings[key]}
                      disabled={!rulesEditable}
                      onToggle={() => {
                        playSound('click', muted)
                        patch({ [key]: !settings[key] })
                      }}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </details>
    </section>
  )
}
