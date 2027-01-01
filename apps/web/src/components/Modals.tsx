import type { Command, Game, Pending, PlayerId } from '@antitrust/engine'
import { playerNetWorth } from '@antitrust/engine'
import { useEffect, useState } from 'react'
import { deriveMatchAwards, type MatchAwardKind, type MatchStats } from '../game/matchStats'
import { formatMoney } from '../game/money'
import { houseRefund, listManagedTiles, unmortgageCost } from '../game/tileActions'
import type { Lang, TKey } from '../i18n'
import { pickText, t } from '../i18n'
import { ConfettiOverlay } from './ConfettiOverlay'
import { PawnSvg, UiIcon, type UiIconName } from './SvgIcons'

interface ManageModalProps {
  game: Game
  player: PlayerId
  lang: Lang
  canBuildAndUnmortgage?: boolean
  onCommand: (cmd: Command) => void
  onClose: () => void
}

export function ManageModal({
  game,
  player,
  lang,
  canBuildAndUnmortgage = true,
  onCommand,
  onClose,
}: ManageModalProps) {
  const tiles = listManagedTiles(game, player)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="manage-modal-title"
      className="fixed inset-0 z-40 flex items-center justify-center scrim p-4"
    >
      <div className="pop-in paper-card flex max-h-[85vh] w-full max-w-2xl flex-col gap-3 rounded-2xl p-5">
        <div className="flex items-center justify-between border-b-2 border-line pb-3">
          <div className="flex items-center gap-2">
            <UiIcon name="house" className="h-5 w-5 text-felt" />
            <h3 id="manage-modal-title" className="font-display text-lg font-extrabold text-ink">
              {t(lang, 'manage.title')}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn-tactile btn-tactile-neutral inline-flex items-center gap-1 px-3 py-1 text-xs"
          >
            <UiIcon name="close" className="h-3.5 w-3.5" />
            {t(lang, 'manage.close')}
          </button>
        </div>

        <div className="flex flex-col gap-2 overflow-y-auto pr-1">
          {!canBuildAndUnmortgage && (
            <div className="rounded-xl border border-oak-dark/40 bg-gold-bright/30 px-3 py-2 text-xs font-bold text-ink">
              {t(lang, 'manage.buyStepHint')}
            </div>
          )}
          {tiles.length === 0 ? (
            <div className="py-8 text-center text-sm font-medium text-ink-soft">
              {t(lang, 'debt.noAssets')}
            </div>
          ) : (
            tiles.map(({ tileIndex, checks }) => {
              const tile = game.board.tiles[tileIndex]
              const st = game.state.tiles[tileIndex]
              if (!tile || !st) return null
              const color =
                'group' in tile ? (game.board.groups[tile.group]?.color ?? '#64748b') : '#64748b'
              return (
                <div
                  key={tileIndex}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-white/85 p-3"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className="h-10 w-2.5 rounded-full border border-ink/40"
                      style={{ backgroundColor: color }}
                    />
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5 text-sm font-extrabold text-ink">
                        <span>{pickText(tile.name, lang)}</span>
                        {st.mortgaged && (
                          <span className="rounded-full border border-debt/40 bg-debt/15 px-2 py-0.5 text-[10px] font-bold text-debt">
                            {t(lang, 'board.mortgaged')}
                          </span>
                        )}
                      </div>
                      <div className="tnum mt-1 flex flex-wrap gap-1.5 text-[11px] font-semibold text-ink-soft">
                        {tile.kind === 'property' ? (
                          <>
                            <span className="rounded-md bg-paper-warm px-1.5 py-0.5">
                              {t(lang, 'manage.houseCost', {
                                amount: formatMoney(tile.houseCost, lang),
                              })}
                            </span>
                            <span className="rounded-md bg-paper-warm px-1.5 py-0.5">
                              {t(lang, 'manage.refund', {
                                amount: formatMoney(houseRefund(tile.houseCost), lang),
                              })}
                            </span>
                            <span className="rounded-md bg-grass px-1.5 py-0.5 text-felt">
                              {st.houses === 5
                                ? t(lang, 'board.hotel')
                                : t(lang, 'board.houses', { n: st.houses })}
                            </span>
                          </>
                        ) : 'price' in tile ? (
                          <>
                            <span className="rounded-md bg-paper-warm px-1.5 py-0.5">
                              {t(lang, 'manage.mortgageValue', {
                                amount: formatMoney(Math.floor(tile.price / 2), lang),
                              })}
                            </span>
                            <span className="rounded-md bg-paper-warm px-1.5 py-0.5">
                              {t(lang, 'manage.unmortgageCost', {
                                amount: formatMoney(
                                  unmortgageCost(tile.price, game.state.settings.mortgageFee),
                                  lang,
                                ),
                              })}
                            </span>
                          </>
                        ) : null}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {tile.kind === 'property' && (
                      <>
                        <button
                          type="button"
                          disabled={!canBuildAndUnmortgage || !checks.build.ok}
                          title={
                            checks.build.reasonKey
                              ? t(lang, checks.build.reasonKey as TKey)
                              : undefined
                          }
                          onClick={() => onCommand({ type: 'build', player, tile: tileIndex })}
                          className="btn-tactile btn-tactile-felt px-2.5 py-1 text-xs"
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
                          className="btn-tactile btn-tactile-neutral px-2.5 py-1 text-xs"
                        >
                          {t(lang, 'manage.sell')}
                        </button>
                      </>
                    )}
                    {st.mortgaged ? (
                      <button
                        type="button"
                        disabled={!canBuildAndUnmortgage || !checks.unmortgage.ok}
                        title={
                          checks.unmortgage.reasonKey
                            ? t(lang, checks.unmortgage.reasonKey as TKey)
                            : undefined
                        }
                        onClick={() => onCommand({ type: 'unmortgage', player, tile: tileIndex })}
                        className="btn-tactile btn-tactile-primary px-2.5 py-1 text-xs"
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
                        className="btn-tactile btn-tactile-danger px-2.5 py-1 text-xs"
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
  const respondedCount = Object.keys(auction.responses).length
  const totalCount = auction.eligible.length
  const listPrice = tile && 'price' in tile ? tile.price : null
  const swatchColor =
    tile?.kind === 'property'
      ? (game.board.groups[tile.group]?.color ?? '#64748b')
      : tile?.kind === 'rail'
        ? '#334155'
        : tile?.kind === 'utility'
          ? '#D97706'
          : '#64748b'

  useEffect(() => {
    setBidAmount(auction.minBid)
  }, [auction.minBid])

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auction-modal-title"
      className="fixed inset-0 z-40 flex items-center justify-center scrim p-4"
    >
      <div className="pop-in paper-card flex w-full max-w-md flex-col gap-4 rounded-2xl p-5">
        <div className="flex items-start gap-3">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line bg-gold-bright text-ink">
            <UiIcon name="gavel" className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h3 id="auction-modal-title" className="font-display text-xl font-extrabold text-ink">
              {t(lang, 'auction.title')}
            </h3>
            <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
              <span
                className="inline-block h-3 w-3 shrink-0 rounded-sm border border-ink/60"
                style={{ backgroundColor: swatchColor }}
              />
              <span className="truncate">
                {t(lang, 'auction.tile', {
                  tile: tile ? pickText(tile.name, lang) : `#${auction.tile}`,
                })}
              </span>
            </p>
            <p className="mt-1 text-xs text-ink-soft">{t(lang, 'auction.secret')}</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <div className="tnum inline-flex rounded-full border border-line bg-paper-warm px-3 py-1 text-xs font-bold text-ink">
            {t(lang, 'auction.minBid', { amount: formatMoney(auction.minBid, lang) })}
          </div>
          {listPrice !== null && (
            <div className="tnum inline-flex rounded-full border border-line bg-white/85 px-3 py-1 text-xs font-bold text-ink-soft">
              {t(lang, 'auction.listPrice', { amount: formatMoney(listPrice, lang) })}
            </div>
          )}
          <div className="tnum inline-flex rounded-full border border-felt/30 bg-grass px-3 py-1 text-xs font-bold text-felt">
            {t(lang, 'auction.progress', { done: respondedCount, total: totalCount })}
          </div>
        </div>

        {eligible && !answered ? (
          <div className="flex flex-col gap-3">
            <label className="flex flex-col gap-1 text-xs font-bold text-ink-soft">
              <span>{t(lang, 'auction.yourBid')}</span>
              <input
                type="number"
                min={auction.minBid}
                max={cash}
                value={bidAmount}
                onChange={(e) => setBidAmount(Number.parseInt(e.target.value, 10) || 0)}
                className="tnum rounded-xl border border-line bg-white px-3 py-2 text-base font-extrabold text-ink focus:outline-none"
              />
            </label>
            {bidAmount < auction.minBid && (
              <p className="text-xs font-bold text-debt">
                {t(lang, 'auction.bidTooLow', { amount: formatMoney(auction.minBid, lang) })}
              </p>
            )}
            {bidAmount > cash && (
              <p className="text-xs font-bold text-debt">
                {t(lang, 'auction.bidTooHigh', { amount: formatMoney(cash, lang) })}
              </p>
            )}
            <div className="flex gap-2.5">
              <button
                type="button"
                disabled={!valid}
                onClick={() => onCommand({ type: 'bid', player, amount: bidAmount })}
                className="btn-tactile btn-tactile-primary tnum flex-1 py-2.5 text-sm"
              >
                {t(lang, 'action.bid', { amount: formatMoney(bidAmount, lang) })}
              </button>
              <button
                type="button"
                onClick={() => onCommand({ type: 'pass', player })}
                className="btn-tactile btn-tactile-neutral px-4 py-2.5 text-sm"
              >
                {t(lang, 'action.pass')}
              </button>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-line bg-paper-warm p-3 text-center text-sm font-semibold text-ink-soft">
            {t(lang, 'auction.waitingOthers')}
          </div>
        )}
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
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="debt-modal-title"
      className="fixed inset-0 z-40 flex items-center justify-center scrim p-4"
    >
      <div className="pop-in paper-card flex max-h-[85vh] w-full max-w-lg flex-col gap-4 rounded-2xl border-debt-dark p-5">
        <div>
          <h3 id="debt-modal-title" className="tnum font-display text-xl font-extrabold text-debt">
            {t(lang, 'debt.title', { creditor, amount: formatMoney(debt.amount, lang) })}
          </h3>
          <p className="mt-0.5 text-xs font-medium text-ink-soft">{t(lang, 'debt.assetsHint')}</p>
        </div>

        <div className="flex max-h-60 flex-col gap-2 overflow-y-auto pr-1">
          {tiles.map(({ tileIndex, checks }) => {
            const tile = game.board.tiles[tileIndex]
            if (!tile) return null
            if (!checks.sellHouses.ok && !checks.mortgage.ok) return null
            return (
              <div
                key={tileIndex}
                className="flex items-center justify-between gap-2 rounded-xl border border-line bg-white/85 px-3 py-2"
              >
                <span className="text-sm font-bold text-ink">{pickText(tile.name, lang)}</span>
                <div className="flex gap-1.5">
                  {checks.sellHouses.ok && (
                    <button
                      type="button"
                      onClick={() =>
                        onCommand({ type: 'sellHouses', player: debt.player, tile: tileIndex })
                      }
                      className="btn-tactile btn-tactile-neutral px-2.5 py-1 text-xs"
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
                      className="btn-tactile btn-tactile-danger px-2.5 py-1 text-xs"
                    >
                      {t(lang, 'manage.mortgage')}
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>

        <div className="flex gap-2.5">
          <button
            type="button"
            disabled={cash < debt.amount}
            onClick={() => onCommand({ type: 'payDebt', player: debt.player })}
            className="btn-tactile btn-tactile-felt tnum flex-1 py-2.5 text-sm"
          >
            {t(lang, 'debt.pay', { amount: formatMoney(debt.amount, lang) })}
          </button>
          <button
            type="button"
            onClick={() => onCommand({ type: 'bankrupt', player: debt.player })}
            className="btn-tactile btn-tactile-danger px-4 py-2.5 text-sm"
          >
            {t(lang, 'debt.bankruptBtn')}
          </button>
        </div>
      </div>
    </div>
  )
}

const AWARD_ICON: Record<MatchAwardKind, UiIconName> = {
  rentMogul: 'cash',
  masterBuilder: 'build',
  dealMaker: 'trade',
  jailbird: 'jail',
  luckyRoller: 'dice',
  buyoutShark: 'gavel',
}

function formatAwardMetric(kind: MatchAwardKind, value: number, lang: Lang): string {
  switch (kind) {
    case 'rentMogul':
      return formatMoney(value, lang)
    case 'masterBuilder':
      return t(lang, 'gameover.metric_houses', { n: value })
    case 'dealMaker':
      return t(lang, 'gameover.metric_deals', { n: value })
    case 'jailbird':
      return t(lang, 'gameover.metric_jails', { n: value })
    case 'luckyRoller':
      return t(lang, 'gameover.metric_doubles', { n: value })
    case 'buyoutShark':
      return t(lang, 'gameover.metric_buyouts', { n: value })
  }
}

interface GameOverModalProps {
  game: Game
  lang: Lang
  endReason?: 'lastStanding' | 'turnLimit' | 'bankruptcyLimit' | 'monopolyWin'
  stats?: MatchStats
  canPlayAgain?: boolean
  shuffleRematch?: boolean
  onToggleShuffleRematch?: () => void
  isOnline?: boolean
  rematchVoteCount?: number
  rematchVoteTotal?: number
  myVotedRematch?: boolean
  onVoteRematch?: () => void
  onPlayAgain: () => void
  onBackToLobby: () => void
}

export function GameOverModal({
  game,
  lang,
  endReason = 'lastStanding',
  stats,
  canPlayAgain = true,
  shuffleRematch = false,
  onToggleShuffleRematch,
  isOnline = false,
  rematchVoteCount = 0,
  rematchVoteTotal = 0,
  myVotedRematch = false,
  onVoteRematch,
  onPlayAgain,
  onBackToLobby,
}: GameOverModalProps) {
  const winner = game.state.winner !== null ? game.state.players[game.state.winner] : undefined
  const awards = stats ? deriveMatchAwards(game, stats) : []
  const tileCounts = new Map<PlayerId, number>()
  for (const st of game.state.tiles) {
    if (st.owner !== null) {
      tileCounts.set(st.owner, (tileCounts.get(st.owner) ?? 0) + 1)
    }
  }
  const ranked = [...game.state.players]
    .map((p) => ({ p, worth: playerNetWorth(game, p.id) }))
    .sort((a, b) => {
      if (a.p.status !== b.p.status) return a.p.status === 'active' ? -1 : 1
      if (b.worth !== a.worth) return b.worth - a.worth
      return b.p.cash - a.p.cash
    })

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="gameover-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center scrim p-4"
    >
      <ConfettiOverlay />
      <div className="pop-in paper-card relative z-10 flex max-h-[90vh] w-full max-w-lg flex-col gap-3.5 overflow-y-auto rounded-2xl p-6 text-center">
        <div className="mx-auto inline-flex items-center gap-1.5 rounded-full border border-line bg-gold-bright px-3 py-1 text-xs font-extrabold text-ink">
          <UiIcon name="win" className="h-4 w-4" />
          <span>{t(lang, 'gameover.title')}</span>
        </div>
        <div className="flex flex-col items-center gap-1">
          {winner && <PawnSvg token={winner.token} color={winner.color} size={46} />}
          <h3 id="gameover-modal-title" className="font-display text-2xl font-extrabold text-ink">
            {t(lang, 'gameover.winner', { name: winner?.name ?? '?' })}
          </h3>
          <p className="text-xs font-semibold text-ink-soft">
            {t(lang, `gameover.reason_${endReason}` as TKey)}
          </p>
          {stats && (
            <p className="tnum mt-0.5 rounded-full border border-line bg-paper-warm px-3 py-0.5 text-[11px] font-bold text-ink-soft">
              {t(lang, 'gameover.summaryLine', {
                board: pickText(game.board.name, lang),
                turns: Math.max(stats.totalTurns, game.state.turn.index + 1),
                rent: formatMoney(stats.totalRentVolume, lang),
              })}
            </p>
          )}
        </div>

        {awards.length > 0 && (
          <div className="flex flex-col gap-1.5 text-left">
            <div className="text-xs font-bold text-ink-soft">{t(lang, 'gameover.highlights')}</div>
            <div className="grid grid-cols-2 gap-2">
              {awards.map((award) => {
                const holder = game.state.players[award.playerId]
                if (!holder) return null
                return (
                  <div
                    key={award.kind}
                    className="flex items-center gap-2 rounded-xl border border-line bg-paper-warm/80 px-2.5 py-2"
                  >
                    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-ink/30 bg-white text-felt">
                      <UiIcon name={AWARD_ICON[award.kind]} className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[10px] font-bold text-ink-soft">
                        {t(lang, `gameover.award_${award.kind}` as TKey)}
                      </div>
                      <div className="flex items-center gap-1">
                        <PawnSvg token={holder.token} color={holder.color} size={14} />
                        <span className="truncate text-xs font-extrabold text-ink">
                          {holder.name}
                        </span>
                      </div>
                      <div className="tnum text-[10px] font-extrabold text-felt">
                        {formatAwardMetric(award.kind, award.value, lang)}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        <div className="flex flex-col gap-1.5 text-left">
          <div className="text-xs font-bold text-ink-soft">{t(lang, 'gameover.standings')}</div>
          {ranked.map(({ p, worth }, idx) => {
            const pStats = stats?.players[p.id]
            const tiles = tileCounts.get(p.id) ?? 0
            return (
              <div
                key={p.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-line bg-white/85 px-3 py-2 text-sm"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className="tnum w-5 shrink-0 text-xs font-extrabold text-ink-soft">
                    #{idx + 1}
                  </span>
                  <PawnSvg token={p.token} color={p.color} size={22} className="shrink-0" />
                  <span className="min-w-0">
                    <span className="block truncate font-bold text-ink">{p.name}</span>
                    {pStats && (
                      <span className="tnum block text-[10px] font-semibold text-ink-soft">
                        {t(lang, 'gameover.tilesHeld', { n: tiles })} ·{' '}
                        {t(lang, 'gameover.rentEarned', {
                          amount: formatMoney(pStats.rentCollected, lang),
                        })}
                      </span>
                    )}
                  </span>
                </span>
                <span className="flex shrink-0 flex-col items-end">
                  <span
                    className={`tnum font-extrabold ${
                      p.status === 'bankrupt' ? 'text-debt' : 'text-cash'
                    }`}
                  >
                    {p.status === 'bankrupt' ? t(lang, 'panel.bankrupt') : formatMoney(worth, lang)}
                  </span>
                  {p.status !== 'bankrupt' && (
                    <span className="tnum text-[10px] font-semibold text-ink-soft">
                      {t(lang, 'trade.cash')}: {formatMoney(p.cash, lang)}
                    </span>
                  )}
                </span>
              </div>
            )
          })}
        </div>

        {isOnline && rematchVoteCount > 0 && (
          <div className="mx-auto inline-flex items-center gap-1.5 rounded-full border border-oak-dark/50 bg-gold-bright/60 px-3 py-1 text-xs font-extrabold text-ink">
            <UiIcon name="users" className="h-3.5 w-3.5" />
            <span className="tnum">
              {t(lang, 'gameover.rematchVotes', {
                count: rematchVoteCount,
                total: Math.max(rematchVoteTotal, rematchVoteCount),
              })}
            </span>
          </div>
        )}

        {canPlayAgain && onToggleShuffleRematch && (
          <button
            type="button"
            role="switch"
            aria-checked={shuffleRematch}
            onClick={onToggleShuffleRematch}
            className={`flex w-full items-center justify-between gap-2 rounded-xl border-2 px-3 py-2 text-xs font-bold transition ${
              shuffleRematch
                ? 'border-felt/60 bg-grass/60 text-felt'
                : 'border-line bg-white/80 text-ink-soft'
            }`}
          >
            <span className="inline-flex items-center gap-1.5">
              <UiIcon name="shuffle" className="h-3.5 w-3.5" />
              {t(lang, 'gameover.rematchShuffle')}
            </span>
            <span
              className={`rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${
                shuffleRematch
                  ? 'border-felt/50 bg-felt text-paper'
                  : 'border-line bg-paper-warm text-ink-soft'
              }`}
            >
              {t(lang, shuffleRematch ? 'rules.on' : 'rules.off')}
            </span>
          </button>
        )}

        {!canPlayAgain && (
          <p className="rounded-xl border border-line bg-paper-warm px-3 py-2 text-xs font-semibold text-ink-soft">
            {t(lang, 'gameover.waitHost')}
          </p>
        )}

        <div className="flex gap-2.5 pt-1">
          <button
            type="button"
            onClick={onBackToLobby}
            className="btn-tactile btn-tactile-neutral flex-1 py-2.5 text-sm"
          >
            {t(lang, 'gameover.back')}
          </button>
          {canPlayAgain ? (
            <button
              type="button"
              onClick={onPlayAgain}
              className="btn-tactile btn-tactile-primary flex-1 py-2.5 text-sm"
            >
              {t(lang, 'gameover.again')}
            </button>
          ) : (
            onVoteRematch && (
              <button
                type="button"
                disabled={myVotedRematch}
                onClick={onVoteRematch}
                className={`btn-tactile flex-1 py-2.5 text-sm ${
                  myVotedRematch ? 'btn-tactile-felt' : 'btn-tactile-primary'
                }`}
              >
                {t(lang, myVotedRematch ? 'gameover.votedRematch' : 'gameover.voteRematch')}
              </button>
            )
          )}
        </div>
      </div>
    </div>
  )
}

export interface AuctionSummary {
  id: string
  tile: number
  winner: PlayerId | null
  winningBid: number
  responses: Array<{ player: PlayerId; amount: number | 'pass' }>
}

export function AuctionResultModal({
  game,
  summary,
  lang,
  onClose,
}: {
  game: Game
  summary: AuctionSummary
  lang: Lang
  onClose: () => void
}) {
  const tile = game.board.tiles[summary.tile]
  const winner = summary.winner !== null ? game.state.players[summary.winner] : undefined
  const sorted = [...summary.responses].sort((a, b) => {
    const va = a.amount === 'pass' ? -1 : a.amount
    const vb = b.amount === 'pass' ? -1 : b.amount
    return vb - va
  })

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter') onClose()
    }
    const timer = window.setTimeout(onClose, 4500)
    window.addEventListener('keydown', onKey)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auction-result-title"
      className="fixed inset-0 z-40 flex items-center justify-center scrim p-4"
    >
      <div className="pop-in paper-card flex w-full max-w-md flex-col gap-3.5 rounded-2xl p-5">
        <div className="flex items-start justify-between gap-2 border-b-2 border-line pb-2.5">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-gold-bright text-ink">
              <UiIcon name="gavel" className="h-4 w-4" />
            </span>
            <div>
              <h3
                id="auction-result-title"
                className="font-display text-lg font-extrabold text-ink"
              >
                {t(lang, 'auction.resultTitle')}
              </h3>
              <p className="text-xs font-semibold text-ink-soft">
                {tile ? pickText(tile.name, lang) : `#${summary.tile}`}
              </p>
            </div>
          </div>
        </div>

        <div
          className={`flex items-center gap-2.5 rounded-xl border-2 px-3 py-2.5 text-sm font-extrabold ${
            winner ? 'border-felt bg-grass text-felt' : 'border-line bg-paper-warm text-ink-soft'
          }`}
        >
          {winner ? (
            <>
              <PawnSvg token={winner.token} color={winner.color} size={28} className="shrink-0" />
              <span className="tnum">
                {t(lang, 'auction.resultWinner', {
                  name: winner.name,
                  amount: formatMoney(summary.winningBid, lang),
                })}
              </span>
            </>
          ) : (
            <span>{t(lang, 'auction.resultNoWinner')}</span>
          )}
        </div>

        <div className="flex max-h-52 flex-col gap-1.5 overflow-y-auto pr-1">
          {sorted.map((entry) => {
            const pl = game.state.players[entry.player]
            if (!pl) return null
            const isWin = summary.winner === entry.player
            return (
              <div
                key={entry.player}
                className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-xs ${
                  isWin
                    ? 'border-oak-dark/60 bg-gold-bright/45 font-extrabold text-ink'
                    : 'border-line bg-white/85 font-semibold text-ink'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <PawnSvg token={pl.token} color={pl.color} size={20} className="shrink-0" />
                  <span className="truncate">{pl.name}</span>
                  {isWin && <UiIcon name="crown" className="h-3.5 w-3.5 shrink-0 text-gold" />}
                </span>
                <span
                  className={`tnum shrink-0 ${
                    entry.amount === 'pass' ? 'text-ink-soft' : 'font-extrabold text-felt'
                  }`}
                >
                  {entry.amount === 'pass'
                    ? t(lang, 'auction.bidderRowPassed')
                    : formatMoney(entry.amount, lang)}
                </span>
              </div>
            )
          })}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="btn-tactile btn-tactile-primary w-full py-2 text-sm"
        >
          {t(lang, 'auction.continue')}
        </button>
      </div>
    </div>
  )
}

export function PlayerAssetsModal({
  game,
  playerId,
  lang,
  canTrade,
  onTrade,
  onClose,
}: {
  game: Game
  playerId: PlayerId
  lang: Lang
  canTrade: boolean
  onTrade?: (playerId: PlayerId) => void
  onClose: () => void
}) {
  const player = game.state.players[playerId]

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  if (!player) return null
  const worth = playerNetWorth(game, playerId)
  const owned = game.board.tiles
    .map((tile, tileIndex) => ({ tile, tileIndex, st: game.state.tiles[tileIndex] }))
    .filter((entry) => entry.st?.owner === playerId)

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="portfolio-modal-title"
      className="fixed inset-0 z-40 flex items-center justify-center scrim p-4"
    >
      <button
        type="button"
        aria-label={t(lang, 'manage.close')}
        onClick={onClose}
        className="absolute inset-0 cursor-default"
      />
      <div className="pop-in paper-card relative z-10 flex max-h-[85vh] w-full max-w-md flex-col gap-3 rounded-2xl p-5">
        <div className="flex items-center justify-between gap-2 border-b-2 border-line pb-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <PawnSvg token={player.token} color={player.color} size={34} className="shrink-0" />
            <div className="min-w-0">
              <h3
                id="portfolio-modal-title"
                className="font-display truncate text-lg font-extrabold text-ink"
              >
                {t(lang, 'portfolio.title', { name: player.name })}
              </h3>
              <div className="tnum flex flex-wrap gap-1.5 text-[11px] font-bold">
                <span className="text-cash">
                  {t(lang, 'portfolio.cash')}: {formatMoney(player.cash, lang)}
                </span>
                <span className="text-ink-soft">
                  {t(lang, 'portfolio.netWorth')}: {formatMoney(worth, lang)}
                </span>
              </div>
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

        <div className="text-xs font-extrabold text-ink-soft">
          {t(lang, 'portfolio.properties', { n: owned.length })}
        </div>

        <div className="flex max-h-64 flex-col gap-1.5 overflow-y-auto pr-1">
          {owned.length === 0 ? (
            <p className="py-6 text-center text-xs font-semibold text-ink-soft">
              {t(lang, 'portfolio.empty')}
            </p>
          ) : (
            owned.map(({ tile, tileIndex, st }) => {
              if (!st) return null
              const color =
                tile.kind === 'property'
                  ? (game.board.groups[tile.group]?.color ?? '#64748b')
                  : tile.kind === 'rail'
                    ? '#334155'
                    : '#D97706'
              return (
                <div
                  key={tileIndex}
                  className="flex items-center justify-between gap-2 rounded-xl border border-line bg-white/85 px-3 py-2 text-xs"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-3 w-3 shrink-0 rounded-sm border border-ink/50"
                      style={{ backgroundColor: color }}
                    />
                    <span className="truncate font-bold text-ink">{pickText(tile.name, lang)}</span>
                  </span>
                  <div className="flex shrink-0 items-center gap-1">
                    {st.mortgaged && (
                      <span className="rounded-md bg-debt/15 px-1.5 py-0.5 text-[10px] font-bold text-debt">
                        {t(lang, 'board.mortgaged')}
                      </span>
                    )}
                    {tile.kind === 'property' && st.houses > 0 && (
                      <span className="rounded-md bg-grass px-1.5 py-0.5 text-[10px] font-bold text-felt">
                        {st.houses === 5
                          ? t(lang, 'board.hotel')
                          : t(lang, 'board.houses', { n: st.houses })}
                      </span>
                    )}
                  </div>
                </div>
              )
            })
          )}
        </div>

        {canTrade && onTrade && (
          <button
            type="button"
            onClick={() => {
              onClose()
              onTrade(playerId)
            }}
            className="btn-tactile btn-tactile-primary inline-flex w-full items-center justify-center gap-1.5 py-2 text-sm"
          >
            <UiIcon name="trade" className="h-4 w-4" />
            {t(lang, 'trade.quickWith', { name: player.name })}
          </button>
        )}
      </div>
    </div>
  )
}
