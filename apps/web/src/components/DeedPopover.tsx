import type { Game, TileIndex } from '@antitrust/engine'
import { useEffect } from 'react'
import { getDeedInfo } from '../game/deedInfo'
import { formatMoney } from '../game/money'
import type { Lang } from '../i18n'
import { pickText, t } from '../i18n'
import { PawnSvg, UiIcon } from './SvgIcons'

interface DeedPopoverProps {
  game: Game
  tileIndex: TileIndex
  lang: Lang
  onClose: () => void
}

function RentRow({ label, amount, active }: { label: string; amount: string; active: boolean }) {
  return (
    <div
      className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 text-sm ${
        active
          ? 'border border-coral-dark bg-coral/25 font-extrabold text-ink'
          : 'border border-transparent text-ink-soft'
      }`}
    >
      <span>{label}</span>
      <span className="tnum font-bold text-ink">{amount}</span>
    </div>
  )
}

export function DeedPopover({ game, tileIndex, lang, onClose }: DeedPopoverProps) {
  const deed = getDeedInfo(game, tileIndex)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  if (!deed) return null

  const owner =
    deed.kind === 'property' || deed.kind === 'rail' || deed.kind === 'utility' ? deed.owner : null
  const isMortgaged =
    (deed.kind === 'property' || deed.kind === 'rail' || deed.kind === 'utility') && deed.mortgaged

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="deed-dialog-title"
      className="fixed inset-0 z-40 flex items-center justify-center bg-ink/45 p-4 backdrop-blur-[2px]"
    >
      <button
        type="button"
        aria-label={t(lang, 'deed.close')}
        onClick={onClose}
        className="absolute inset-0 cursor-default"
      />
      <div className="pop-in paper-card relative z-10 flex w-full max-w-sm flex-col gap-3 rounded-2xl p-5">
        {deed.kind === 'property' && (
          <div
            className="flex items-center justify-between rounded-xl border-2 border-ink px-3 py-2.5 text-white shadow-[0_3px_0_#1f2933]"
            style={{ backgroundColor: deed.groupColor }}
          >
            <div>
              <div className="text-xs font-bold drop-shadow-[0_1px_1px_rgba(0,0,0,0.45)]">
                {pickText(deed.groupName, lang)}
              </div>
              <h3
                id="deed-dialog-title"
                className="font-display text-xl font-extrabold leading-tight drop-shadow-[0_1px_1px_rgba(0,0,0,0.45)]"
              >
                {pickText(deed.name, lang)}
              </h3>
            </div>
            <span className="tnum rounded-lg border border-ink/50 bg-paper px-2 py-0.5 text-xs font-extrabold text-ink">
              {formatMoney(deed.price, lang)}
            </span>
          </div>
        )}

        {deed.kind !== 'property' && (
          <div className="flex items-center justify-between gap-2 border-b-2 border-line pb-2.5">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl border-2 border-ink bg-paper-warm text-ink">
                <UiIcon
                  name={
                    deed.kind === 'rail'
                      ? 'rail'
                      : deed.kind === 'utility'
                        ? 'utility'
                        : deed.kind === 'tax'
                          ? 'tax'
                          : deed.kind === 'start'
                            ? 'start'
                            : deed.kind === 'jail' || deed.kind === 'goToJail'
                              ? 'jail'
                              : deed.kind === 'parking'
                                ? 'parking'
                                : 'card'
                  }
                  className="h-5 w-5"
                />
              </span>
              <h3 id="deed-dialog-title" className="font-display text-xl font-extrabold text-ink">
                {pickText(deed.name, lang)}
              </h3>
            </div>
            {'price' in deed && (
              <span className="tnum rounded-lg border-2 border-ink bg-paper-warm px-2 py-0.5 text-xs font-extrabold text-ink">
                {formatMoney(deed.price, lang)}
              </span>
            )}
          </div>
        )}

        {/* Ownership pill */}
        {(deed.kind === 'property' || deed.kind === 'rail' || deed.kind === 'utility') && (
          <div className="flex flex-wrap items-center gap-2">
            {owner ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-ink/30 bg-white/80 px-2.5 py-1 text-xs font-bold text-ink">
                <PawnSvg token={owner.token} color={owner.color} size={18} />
                {t(lang, 'board.owner', { name: owner.name })}
              </span>
            ) : (
              <span className="rounded-full border border-ink/25 bg-paper-warm px-2.5 py-1 text-xs font-semibold text-ink-soft">
                {t(lang, 'board.unowned')}
              </span>
            )}
            {isMortgaged && (
              <span className="rounded-full border border-debt bg-debt/15 px-2.5 py-1 text-xs font-bold text-debt">
                {t(lang, 'board.mortgaged')}
              </span>
            )}
          </div>
        )}

        {deed.kind === 'property' && (
          <>
            <div className="flex flex-col gap-0.5 rounded-xl border border-line bg-white/75 p-2">
              <div className="px-2.5 pb-1 text-xs font-bold text-ink-soft">
                {t(lang, 'deed.rentLadder')}
              </div>
              <RentRow
                label={t(lang, 'deed.baseRent')}
                amount={formatMoney(deed.rentLadder.base, lang)}
                active={deed.activeRung === 'base'}
              />
              {deed.doubleRentOnFullSet && (
                <RentRow
                  label={t(lang, 'deed.fullSetRent')}
                  amount={formatMoney(deed.rentLadder.fullSet, lang)}
                  active={deed.activeRung === 'fullSet'}
                />
              )}
              <RentRow
                label={t(lang, 'deed.house1')}
                amount={formatMoney(deed.rentLadder.houses[0], lang)}
                active={deed.activeRung === 'h1'}
              />
              <RentRow
                label={t(lang, 'deed.house2')}
                amount={formatMoney(deed.rentLadder.houses[1], lang)}
                active={deed.activeRung === 'h2'}
              />
              <RentRow
                label={t(lang, 'deed.house3')}
                amount={formatMoney(deed.rentLadder.houses[2], lang)}
                active={deed.activeRung === 'h3'}
              />
              <RentRow
                label={t(lang, 'deed.house4')}
                amount={formatMoney(deed.rentLadder.houses[3], lang)}
                active={deed.activeRung === 'h4'}
              />
              <RentRow
                label={t(lang, 'deed.hotelRent')}
                amount={formatMoney(deed.rentLadder.hotel, lang)}
                active={deed.activeRung === 'hotel'}
              />
            </div>

            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-xl border border-line bg-paper-warm p-2">
                <div className="text-ink-soft">{t(lang, 'deed.houseCost')}</div>
                <div className="tnum mt-0.5 font-extrabold text-ink">
                  {formatMoney(deed.houseCost, lang)}
                </div>
              </div>
              <div className="rounded-xl border border-line bg-paper-warm p-2">
                <div className="text-ink-soft">{t(lang, 'deed.mortgage')}</div>
                <div className="tnum mt-0.5 font-extrabold text-ink">
                  {formatMoney(deed.mortgageValue, lang)}
                </div>
              </div>
              <div className="rounded-xl border border-line bg-paper-warm p-2">
                <div className="text-ink-soft">{t(lang, 'deed.unmortgage')}</div>
                <div className="tnum mt-0.5 font-extrabold text-ink">
                  {formatMoney(deed.unmortgageCost, lang)}
                </div>
              </div>
            </div>
          </>
        )}

        {deed.kind === 'rail' && (
          <>
            <div className="flex flex-col gap-0.5 rounded-xl border border-line bg-white/75 p-2">
              {deed.rentLadder.map((amount, idx) => (
                <RentRow
                  key={amount}
                  label={t(lang, 'deed.railRent', { n: idx + 1 })}
                  amount={formatMoney(amount, lang)}
                  active={deed.activeCount === idx + 1}
                />
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2 text-center text-xs">
              <div className="rounded-xl border border-line bg-paper-warm p-2">
                <div className="text-ink-soft">{t(lang, 'deed.mortgage')}</div>
                <div className="tnum mt-0.5 font-extrabold text-ink">
                  {formatMoney(deed.mortgageValue, lang)}
                </div>
              </div>
              <div className="rounded-xl border border-line bg-paper-warm p-2">
                <div className="text-ink-soft">{t(lang, 'deed.unmortgage')}</div>
                <div className="tnum mt-0.5 font-extrabold text-ink">
                  {formatMoney(deed.unmortgageCost, lang)}
                </div>
              </div>
            </div>
          </>
        )}

        {deed.kind === 'utility' && (
          <>
            <div className="flex flex-col gap-1.5 rounded-xl border border-line bg-white/75 p-3 text-sm text-ink">
              <div
                className={`rounded-lg px-2 py-1 ${deed.ownedInGroup === 1 && !deed.mortgaged ? 'bg-coral/25 font-bold' : ''}`}
              >
                {t(lang, 'deed.utilOne')}
              </div>
              <div
                className={`rounded-lg px-2 py-1 ${deed.ownedInGroup >= 2 && !deed.mortgaged ? 'bg-coral/25 font-bold' : ''}`}
              >
                {t(lang, 'deed.utilTwo')}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 text-center text-xs">
              <div className="rounded-xl border border-line bg-paper-warm p-2">
                <div className="text-ink-soft">{t(lang, 'deed.mortgage')}</div>
                <div className="tnum mt-0.5 font-extrabold text-ink">
                  {formatMoney(deed.mortgageValue, lang)}
                </div>
              </div>
              <div className="rounded-xl border border-line bg-paper-warm p-2">
                <div className="text-ink-soft">{t(lang, 'deed.unmortgage')}</div>
                <div className="tnum mt-0.5 font-extrabold text-ink">
                  {formatMoney(deed.unmortgageCost, lang)}
                </div>
              </div>
            </div>
          </>
        )}

        {deed.kind === 'tax' && (
          <div className="rounded-xl border border-line bg-paper-warm p-3 text-center">
            <div className="text-xs font-semibold text-ink-soft">{t(lang, 'deed.taxAmount')}</div>
            <div className="tnum mt-1 font-display text-2xl font-extrabold text-debt">
              {formatMoney(deed.amount, lang)}
            </div>
          </div>
        )}

        {deed.kind === 'start' && (
          <div className="flex flex-col gap-2 rounded-xl border border-line bg-paper-warm p-3 text-sm text-ink">
            <div>{t(lang, 'board.goSalary', { amount: formatMoney(deed.goSalary, lang) })}</div>
            {deed.landOnGoBonus > 0 && (
              <div>
                {t(lang, 'board.goBonus', { amount: formatMoney(deed.landOnGoBonus, lang) })}
              </div>
            )}
          </div>
        )}

        {(deed.kind === 'jail' || deed.kind === 'goToJail') && (
          <div className="rounded-xl border border-line bg-paper-warm p-3 text-center">
            <div className="text-xs font-semibold text-ink-soft">{t(lang, 'deed.jailFine')}</div>
            <div className="tnum mt-1 font-display text-2xl font-extrabold text-ink">
              {formatMoney(deed.jailFine, lang)}
            </div>
          </div>
        )}

        {deed.kind === 'parking' && (
          <div className="rounded-xl border border-line bg-paper-warm p-3 text-center text-sm text-ink">
            {deed.freeParkingJackpot
              ? t(lang, 'board.pot', { amount: formatMoney(deed.pot, lang) })
              : pickText(deed.name, lang)}
          </div>
        )}

        {deed.kind === 'event' && (
          <div className="rounded-xl border border-line bg-paper-warm p-3 text-center text-sm font-medium text-ink">
            {t(lang, deed.deck === 'luck' ? 'deed.deckLuck' : 'deed.deckMarket')}
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          className="btn-tactile btn-tactile-neutral mt-1 w-full py-2 text-sm"
        >
          {t(lang, 'deed.close')}
        </button>
      </div>
    </div>
  )
}
