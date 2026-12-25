import type { Settings } from '@antitrust/content'
import { classicMode } from '@antitrust/content'
import { useRef, useState } from 'react'
import { formatMoney } from '../game/money'
import type { BotDifficulty, Seat } from '../game/types'
import type { Lang } from '../i18n'
import { pickText, t } from '../i18n'

interface LobbyProps {
  lang: Lang
  seats: Seat[]
  settings: Settings
  onSeatsChange: (seats: Seat[]) => void
  onSettingsChange: (settings: Settings) => void
  onStart: () => void
}

const NUMBER_FIELDS: Array<{
  key: 'startingCash' | 'goSalary' | 'landOnGoBonus' | 'jailFine'
  label: 'lobby.s_startingCash' | 'lobby.s_goSalary' | 'lobby.s_landOnGoBonus' | 'lobby.s_jailFine'
  step: number
}> = [
  { key: 'startingCash', label: 'lobby.s_startingCash', step: 100 },
  { key: 'goSalary', label: 'lobby.s_goSalary', step: 50 },
  { key: 'landOnGoBonus', label: 'lobby.s_landOnGoBonus', step: 50 },
  { key: 'jailFine', label: 'lobby.s_jailFine', step: 10 },
]

const TOGGLE_FIELDS: Array<{
  key: 'freeParkingJackpot' | 'doubleRentOnFullSet' | 'evenBuild' | 'auction'
  label:
    | 'lobby.s_freeParkingJackpot'
    | 'lobby.s_doubleRentOnFullSet'
    | 'lobby.s_evenBuild'
    | 'lobby.s_auction'
}> = [
  { key: 'freeParkingJackpot', label: 'lobby.s_freeParkingJackpot' },
  { key: 'doubleRentOnFullSet', label: 'lobby.s_doubleRentOnFullSet' },
  { key: 'evenBuild', label: 'lobby.s_evenBuild' },
  { key: 'auction', label: 'lobby.s_auction' },
]

export function Lobby({
  lang,
  seats,
  settings,
  onSeatsChange,
  onSettingsChange,
  onStart,
}: LobbyProps) {
  const hasHuman = seats.some((s) => s.kind === 'human')
  const canStart = seats.length >= 2 && hasHuman
  const maxSeats = 30
  const nextSeatKey = useRef(seats.length)
  const [seatKeys, setSeatKeys] = useState<string[]>(() => seats.map((_, i) => `seat-${i}`))

  function updateSeat(idx: number, patch: Partial<Seat>) {
    onSeatsChange(seats.map((s, i) => (i === idx ? { ...s, ...patch } : s)))
  }

  function addSeat() {
    if (seats.length >= maxSeats) return
    nextSeatKey.current += 1
    setSeatKeys((prev) => [...prev, `seat-${nextSeatKey.current}`])
    onSeatsChange([
      ...seats,
      { kind: 'bot', name: t(lang, 'lobby.botName', { n: seats.length }), difficulty: 'normal' },
    ])
  }

  function removeSeat(idx: number) {
    if (seats.length <= 2) return
    setSeatKeys((prev) => prev.filter((_, i) => i !== idx))
    onSeatsChange(seats.filter((_, i) => i !== idx))
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8 lg:flex-row">
      <section className="flex flex-1 flex-col gap-4 rounded-2xl border border-line bg-surface p-5">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">{t(lang, 'lobby.seats')}</h2>
          <p className="text-sm text-muted">{t(lang, 'lobby.seatsHint', { max: maxSeats })}</p>
        </div>

        <div className="flex max-h-[420px] flex-col gap-2 overflow-y-auto pr-1">
          {seats.map((seat, idx) => (
            <div
              key={seatKeys[idx] ?? `seat-fallback-${seat.name}`}
              className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-raised px-3 py-2"
            >
              <span className="tnum w-6 text-xs font-semibold text-muted">#{idx + 1}</span>
              <input
                type="text"
                value={seat.name}
                onChange={(e) => updateSeat(idx, { name: e.target.value })}
                placeholder={t(lang, 'lobby.namePlaceholder')}
                className="min-w-0 flex-1 rounded-lg border border-line bg-ink px-2.5 py-1.5 text-sm text-slate-100 focus:border-gold-bright focus:outline-none"
              />
              <select
                value={seat.kind}
                onChange={(e) =>
                  updateSeat(idx, { kind: e.target.value === 'human' ? 'human' : 'bot' })
                }
                className="rounded-lg border border-line bg-ink px-2 py-1.5 text-sm text-slate-100"
              >
                <option value="human">{t(lang, 'lobby.human')}</option>
                <option value="bot">{t(lang, 'lobby.bot')}</option>
              </select>
              {seat.kind === 'bot' && (
                <select
                  value={seat.difficulty}
                  aria-label={t(lang, 'lobby.difficulty')}
                  onChange={(e) => updateSeat(idx, { difficulty: e.target.value as BotDifficulty })}
                  className="rounded-lg border border-line bg-ink px-2 py-1.5 text-sm text-slate-100"
                >
                  <option value="easy">{t(lang, 'lobby.diff_easy')}</option>
                  <option value="normal">{t(lang, 'lobby.diff_normal')}</option>
                  <option value="hard">{t(lang, 'lobby.diff_hard')}</option>
                </select>
              )}
              <button
                type="button"
                disabled={seats.length <= 2}
                onClick={() => removeSeat(idx)}
                className="rounded-lg px-2 py-1 text-sm text-muted hover:bg-ink hover:text-debt disabled:opacity-30"
                aria-label="Remove seat"
              >
                ×
              </button>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between pt-2">
          <button
            type="button"
            disabled={seats.length >= maxSeats}
            onClick={addSeat}
            className="rounded-xl border border-line bg-raised px-4 py-2 text-sm font-medium text-slate-100 hover:border-gold-bright disabled:opacity-40"
          >
            + {t(lang, 'lobby.addSeat')}
          </button>
          <div className="text-xs text-debt">
            {seats.length < 2
              ? t(lang, 'lobby.minSeats')
              : !hasHuman
                ? t(lang, 'lobby.needHuman')
                : null}
          </div>
        </div>
      </section>

      <section className="flex w-full flex-col gap-4 rounded-2xl border border-line bg-surface p-5 lg:w-[360px]">
        <div className="rounded-xl border border-felt/40 bg-ink-deep/70 p-3.5">
          <div className="text-xs font-semibold uppercase tracking-wide text-gold-bright">
            {t(lang, 'lobby.modeTitle')}
          </div>
          <div className="mt-1 text-base font-semibold text-slate-100">
            {pickText(classicMode.name, lang)}
          </div>
          <p className="mt-0.5 text-xs text-muted">{pickText(classicMode.tagline, lang)}</p>
          <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] text-slate-200">
            <span className="rounded-full bg-raised px-2 py-0.5">
              {t(lang, 'lobby.modeSummaryCash', {
                amount: formatMoney(settings.startingCash, lang),
              })}
            </span>
            <span className="rounded-full bg-raised px-2 py-0.5">
              {t(lang, 'lobby.modeSummarySalary', { amount: formatMoney(settings.goSalary, lang) })}
            </span>
            {settings.auction && (
              <span className="rounded-full bg-raised px-2 py-0.5">
                {t(lang, 'lobby.modeSummaryAuction')}
              </span>
            )}
            {settings.evenBuild && (
              <span className="rounded-full bg-raised px-2 py-0.5">
                {t(lang, 'lobby.modeSummaryEven')}
              </span>
            )}
            {settings.freeParkingJackpot && (
              <span className="rounded-full bg-raised px-2 py-0.5">
                {t(lang, 'lobby.modeSummaryJackpot')}
              </span>
            )}
            {settings.doubleRentOnFullSet && (
              <span className="rounded-full bg-raised px-2 py-0.5">
                {t(lang, 'lobby.modeSummaryDoubleRent')}
              </span>
            )}
          </div>
        </div>

        <div>
          <h2 className="text-sm font-semibold text-slate-100">{t(lang, 'lobby.settingsTitle')}</h2>
          <p className="text-xs text-muted">{t(lang, 'lobby.settingsHint')}</p>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {NUMBER_FIELDS.map(({ key, label, step }) => (
            <label key={key} className="flex flex-col gap-1 text-xs text-muted">
              <span>{t(lang, label)}</span>
              <input
                type="number"
                min={0}
                step={step}
                value={settings[key]}
                onChange={(e) =>
                  onSettingsChange({
                    ...settings,
                    [key]: Math.max(0, Number.parseInt(e.target.value, 10) || 0),
                  })
                }
                className="tnum rounded-lg border border-line bg-ink px-2.5 py-1.5 text-sm text-slate-100 focus:border-gold-bright focus:outline-none"
              />
            </label>
          ))}
        </div>

        <div className="flex flex-col gap-2">
          {TOGGLE_FIELDS.map(({ key, label }) => (
            <label
              key={key}
              className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-line bg-raised px-3 py-2 text-xs text-slate-200"
            >
              <span>{t(lang, label)}</span>
              <input
                type="checkbox"
                checked={settings[key]}
                onChange={(e) => onSettingsChange({ ...settings, [key]: e.target.checked })}
                className="h-4 w-4 accent-felt-bright"
              />
            </label>
          ))}
        </div>

        <button
          type="button"
          disabled={!canStart}
          onClick={onStart}
          className="mt-auto rounded-xl bg-felt py-3 text-sm font-semibold text-white transition hover:bg-felt-bright disabled:cursor-not-allowed disabled:opacity-40"
        >
          {t(lang, 'lobby.start')}
        </button>
      </section>
    </div>
  )
}
