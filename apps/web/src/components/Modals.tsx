import type { Card } from '@antitrust/content'
import type { Command, Game, Pending, PlayerId } from '@antitrust/engine'
import { useState } from 'react'
import { formatMoney } from '../game/money'
import { houseRefund, listManagedTiles, unmortgageCost } from '../game/tileActions'
import type { Lang, TKey } from '../i18n'
import { pickText, t } from '../i18n'

interface ManageModalProps {
  game: Game
  player: PlayerId
  lang: Lang
  onCommand: (cmd: Command) => void
  onClose: () => void
}

export function ManageModal({ game, player, lang, onCommand, onClose }: ManageModalProps) {
  const tiles = listManagedTiles(game, player)

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-ink-deep/80 p-4 backdrop-blur-sm">
      <div className="pop-in flex max-h-[85vh] w-full max-w-2xl flex-col gap-3 rounded-2xl border border-line bg-surface p-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold text-slate-100">{t(lang, 'manage.title')}</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-line bg-raised px-3 py-1 text-xs font-medium text-slate-200 hover:border-gold-bright"
          >
            {t(lang, 'manage.close')}
          </button>
        </div>

        <div className="flex flex-col gap-2 overflow-y-auto pr-1">
          {tiles.length === 0 ? (
            <div className="py-8 text-center text-sm text-muted">{t(lang, 'debt.noAssets')}</div>
          ) : (
            tiles.map(({ tileIndex, checks }) => {
              const tile = game.board.tiles[tileIndex]
              const st = game.state.tiles[tileIndex]
              if (!tile || !st) return null
              const color =
                'group' in tile ? (game.board.groups[tile.group]?.color ?? '#475569') : '#475569'
              return (
                <div
                  key={tileIndex}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-raised p-3"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="h-8 w-2 rounded-full" style={{ backgroundColor: color }} />
                    <div>
                      <div className="text-sm font-semibold text-slate-100">
                        {pickText(tile.name, lang)}
                        {st.mortgaged && (
                          <span className="ml-2 rounded bg-debt/20 px-1.5 py-0.5 text-[10px] text-debt">
                            {t(lang, 'board.mortgaged')}
                          </span>
                        )}
                      </div>
                      <div className="tnum text-[11px] text-muted">
                        {tile.kind === 'property'
                          ? `${t(lang, 'manage.houseCost', { amount: formatMoney(tile.houseCost, lang) })} · ${t(lang, 'manage.refund', { amount: formatMoney(houseRefund(tile.houseCost), lang) })} · ${st.houses === 5 ? t(lang, 'board.hotel') : t(lang, 'board.houses', { n: st.houses })}`
                          : 'price' in tile
                            ? `${t(lang, 'manage.mortgageValue', { amount: formatMoney(Math.floor(tile.price / 2), lang) })} · ${t(lang, 'manage.unmortgageCost', { amount: formatMoney(unmortgageCost(tile.price), lang) })}`
                            : null}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {tile.kind === 'property' && (
                      <>
                        <button
                          type="button"
                          disabled={!checks.build.ok}
                          title={
                            checks.build.reasonKey
                              ? t(lang, checks.build.reasonKey as TKey)
                              : undefined
                          }
                          onClick={() => onCommand({ type: 'build', player, tile: tileIndex })}
                          className="rounded-lg bg-felt px-2.5 py-1 text-xs font-medium text-white disabled:opacity-35"
                        >
                          {t(lang, 'manage.build')}
                        </button>
                        <button
                          type="button"
                          disabled={!checks.sellHouses.ok}
                          title={
                            checks.sellHouses.reasonKey
                              ? t(lang, checks.sellHouses.reasonKey as TKey)
                              : undefined
                          }
                          onClick={() => onCommand({ type: 'sellHouses', player, tile: tileIndex })}
                          className="rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-medium text-slate-200 disabled:opacity-35"
                        >
                          {t(lang, 'manage.sell')}
                        </button>
                      </>
                    )}
                    {st.mortgaged ? (
                      <button
                        type="button"
                        disabled={!checks.unmortgage.ok}
                        title={
                          checks.unmortgage.reasonKey
                            ? t(lang, checks.unmortgage.reasonKey as TKey)
                            : undefined
                        }
                        onClick={() => onCommand({ type: 'unmortgage', player, tile: tileIndex })}
                        className="rounded-lg border border-gold/50 bg-gold/20 px-2.5 py-1 text-xs font-medium text-gold-bright disabled:opacity-35"
                      >
                        {t(lang, 'manage.unmortgage')}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!checks.mortgage.ok}
                        title={
                          checks.mortgage.reasonKey
                            ? t(lang, checks.mortgage.reasonKey as TKey)
                            : undefined
                        }
                        onClick={() => onCommand({ type: 'mortgage', player, tile: tileIndex })}
                        className="rounded-lg border border-debt/40 bg-debt/15 px-2.5 py-1 text-xs font-medium text-debt disabled:opacity-35"
                      >
                        {t(lang, 'manage.mortgage')}
                      </button>
                    )}
                  </div>
                </div>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}

interface AuctionModalProps {
  game: Game
  auction: Extract<Pending, { kind: 'auction' }>
  player: PlayerId
  lang: Lang
  onCommand: (cmd: Command) => void
}

export function AuctionModal({ game, auction, player, lang, onCommand }: AuctionModalProps) {
  const tile = game.board.tiles[auction.tile]
  const p = game.state.players[player]
  const cash = p?.cash ?? 0
  const [bidAmount, setBidAmount] = useState(auction.minBid)
  const answered = auction.responses[player] !== undefined
  const eligible = auction.eligible.includes(player)
  const valid = bidAmount >= auction.minBid && bidAmount <= cash

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-ink-deep/80 p-4 backdrop-blur-sm">
      <div className="pop-in flex w-full max-w-md flex-col gap-4 rounded-2xl border border-gold/40 bg-surface p-5 shadow-2xl">
        <div>
          <h3 className="text-lg font-semibold text-gold-bright">{t(lang, 'auction.title')}</h3>
          <p className="text-sm text-slate-200">
            {t(lang, 'auction.tile', {
              tile: tile ? pickText(tile.name, lang) : `#${auction.tile}`,
            })}
          </p>
          <p className="mt-1 text-xs text-muted">{t(lang, 'auction.secret')}</p>
        </div>

        <div className="tnum text-xs text-slate-300">
          {t(lang, 'auction.minBid', { amount: formatMoney(auction.minBid, lang) })}
        </div>

        {eligible && !answered ? (
          <div className="flex flex-col gap-3">
            <label className="flex flex-col gap-1 text-xs text-muted">
              <span>{t(lang, 'auction.yourBid')}</span>
              <input
                type="number"
                min={auction.minBid}
                max={cash}
                value={bidAmount}
                onChange={(e) => setBidAmount(Number.parseInt(e.target.value, 10) || 0)}
                className="tnum rounded-xl border border-line bg-ink px-3 py-2 text-base font-semibold text-slate-100 focus:border-gold-bright focus:outline-none"
              />
            </label>
            {bidAmount < auction.minBid && (
              <p className="text-xs text-debt">
                {t(lang, 'auction.bidTooLow', { amount: formatMoney(auction.minBid, lang) })}
              </p>
            )}
            {bidAmount > cash && (
              <p className="text-xs text-debt">
                {t(lang, 'auction.bidTooHigh', { amount: formatMoney(cash, lang) })}
              </p>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                disabled={!valid}
                onClick={() => onCommand({ type: 'bid', player, amount: bidAmount })}
                className="tnum flex-1 rounded-xl bg-felt py-2.5 text-sm font-semibold text-white hover:bg-felt-bright disabled:opacity-40"
              >
                {t(lang, 'action.bid', { amount: formatMoney(bidAmount, lang) })}
              </button>
              <button
                type="button"
                onClick={() => onCommand({ type: 'pass', player })}
                className="rounded-xl border border-line bg-raised px-4 py-2.5 text-sm font-semibold text-slate-200 hover:border-gold-bright"
              >
                {t(lang, 'action.pass')}
              </button>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-line bg-raised p-3 text-center text-sm text-muted">
            {t(lang, 'auction.waitingOthers')}
          </div>
        )}
      </div>
    </div>
  )
}

interface CardModalProps {
  card: Card
  lang: Lang
  onClose: () => void
}

export function CardModal({ card, lang, onClose }: CardModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-deep/75 p-4 backdrop-blur-sm">
      <div className="card-flip flex w-full max-w-sm flex-col gap-3 rounded-2xl border border-gold-bright/60 bg-surface p-6 text-center shadow-2xl">
        <span className="text-xs font-bold tracking-[0.2em] text-gold-bright">
          {t(lang, card.deck === 'luck' ? 'card.luck' : 'card.market')}
        </span>
        <h3 className="text-xl font-bold text-slate-100">{pickText(card.name, lang)}</h3>
        <p className="text-sm text-slate-300">{pickText(card.text, lang)}</p>
        <button
          type="button"
          onClick={onClose}
          className="mt-2 rounded-xl bg-felt py-2.5 text-sm font-semibold text-white hover:bg-felt-bright"
        >
          {t(lang, 'card.ok')}
        </button>
      </div>
    </div>
  )
}

interface DebtModalProps {
  game: Game
  debt: Extract<Pending, { kind: 'debt' }>
  lang: Lang
  onCommand: (cmd: Command) => void
}

export function DebtModal({ game, debt, lang, onCommand }: DebtModalProps) {
  const player = game.state.players[debt.player]
  const cash = player?.cash ?? 0
  const creditor =
    debt.creditor === 'bank'
      ? t(lang, 'debt.creditorBank')
      : (game.state.players[debt.creditor]?.name ?? `#${debt.creditor}`)
  const tiles = listManagedTiles(game, debt.player)

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-ink-deep/80 p-4 backdrop-blur-sm">
      <div className="pop-in flex max-h-[85vh] w-full max-w-lg flex-col gap-4 rounded-2xl border border-debt/50 bg-surface p-5 shadow-2xl">
        <div>
          <h3 className="tnum text-lg font-bold text-debt">
            {t(lang, 'debt.title', { creditor, amount: formatMoney(debt.amount, lang) })}
          </h3>
          <p className="text-xs text-muted">{t(lang, 'debt.assetsHint')}</p>
        </div>

        <div className="flex max-h-60 flex-col gap-2 overflow-y-auto pr-1">
          {tiles.map(({ tileIndex, checks }) => {
            const tile = game.board.tiles[tileIndex]
            if (!tile) return null
            if (!checks.sellHouses.ok && !checks.mortgage.ok) return null
            return (
              <div
                key={tileIndex}
                className="flex items-center justify-between gap-2 rounded-xl border border-line bg-raised px-3 py-2"
              >
                <span className="text-sm font-medium text-slate-100">
                  {pickText(tile.name, lang)}
                </span>
                <div className="flex gap-1.5">
                  {checks.sellHouses.ok && (
                    <button
                      type="button"
                      onClick={() =>
                        onCommand({ type: 'sellHouses', player: debt.player, tile: tileIndex })
                      }
                      className="rounded-lg border border-line bg-surface px-2.5 py-1 text-xs text-slate-200"
                    >
                      {t(lang, 'manage.sell')}
                    </button>
                  )}
                  {checks.mortgage.ok && (
                    <button
                      type="button"
                      onClick={() =>
                        onCommand({ type: 'mortgage', player: debt.player, tile: tileIndex })
                      }
                      className="rounded-lg border border-debt/40 bg-debt/15 px-2.5 py-1 text-xs text-debt"
                    >
                      {t(lang, 'manage.mortgage')}
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            disabled={cash < debt.amount}
            onClick={() => onCommand({ type: 'payDebt', player: debt.player })}
            className="tnum flex-1 rounded-xl bg-felt py-2.5 text-sm font-semibold text-white disabled:opacity-40"
          >
            {t(lang, 'debt.pay', { amount: formatMoney(debt.amount, lang) })}
          </button>
          <button
            type="button"
            onClick={() => onCommand({ type: 'bankrupt', player: debt.player })}
            className="rounded-xl border border-debt/50 bg-debt/20 px-4 py-2.5 text-sm font-semibold text-debt"
          >
            {t(lang, 'debt.bankruptBtn')}
          </button>
        </div>
      </div>
    </div>
  )
}

interface GameOverModalProps {
  game: Game
  lang: Lang
  onPlayAgain: () => void
  onBackToLobby: () => void
}

export function GameOverModal({ game, lang, onPlayAgain, onBackToLobby }: GameOverModalProps) {
  const winner = game.state.winner !== null ? game.state.players[game.state.winner] : undefined
  const ranked = [...game.state.players].sort((a, b) => {
    if (a.status !== b.status) return a.status === 'active' ? -1 : 1
    return b.cash - a.cash
  })

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-deep/85 p-4 backdrop-blur-sm">
      <div className="pop-in flex w-full max-w-md flex-col gap-4 rounded-2xl border border-gold-bright/50 bg-surface p-6 text-center shadow-2xl">
        <div className="text-xs font-bold uppercase tracking-[0.2em] text-gold-bright">
          {t(lang, 'gameover.title')}
        </div>
        <h3 className="text-2xl font-bold text-slate-100">
          {t(lang, 'gameover.winner', { name: winner?.name ?? '?' })}
        </h3>
        <div className="flex flex-col gap-1.5 text-left">
          <div className="text-xs font-semibold text-muted">{t(lang, 'gameover.standings')}</div>
          {ranked.map((p, idx) => (
            <div
              key={p.id}
              className="flex items-center justify-between rounded-lg border border-line bg-raised px-3 py-1.5 text-sm"
            >
              <span className="flex items-center gap-2">
                <span className="tnum text-xs text-muted">#{idx + 1}</span>
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: p.color }} />
                <span className="text-slate-100">{p.name}</span>
              </span>
              <span className="tnum font-semibold text-cash">
                {p.status === 'bankrupt' ? t(lang, 'panel.bankrupt') : formatMoney(p.cash, lang)}
              </span>
            </div>
          ))}
        </div>
        <div className="flex gap-2 pt-2">
          <button
            type="button"
            onClick={onBackToLobby}
            className="flex-1 rounded-xl border border-line bg-raised py-2.5 text-sm font-semibold text-slate-200 hover:border-gold-bright"
          >
            {t(lang, 'gameover.back')}
          </button>
          <button
            type="button"
            onClick={onPlayAgain}
            className="flex-1 rounded-xl bg-felt py-2.5 text-sm font-semibold text-white hover:bg-felt-bright"
          >
            {t(lang, 'gameover.again')}
          </button>
        </div>
      </div>
    </div>
  )
}
