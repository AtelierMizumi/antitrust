import type { Command, Game, PlayerId } from '@antitrust/engine'
import { LIVE_BID_STEPS, legalMoves } from '@antitrust/engine'
import { useEffect, useRef, useState } from 'react'
import { auctionClockKey, type LiveAuction } from '../game/liveAuction'
import { formatMoney } from '../game/money'
import { playSound } from '../game/sound'
import type { Lang } from '../i18n'
import { pickText, t } from '../i18n'
import { PawnSvg, UiIcon } from './SvgIcons'

export interface LiveSale {
  auction: LiveAuction
  winner: PlayerId | null
  price: number
}

export const SALE_HOLD_MS = 2200
const LAST_CALL_SECONDS = 3

interface LiveAuctionFloorProps {
  game: Game
  auction: LiveAuction
  /** Set once the hammer has fallen; the floor then only shows the result. */
  sale: LiveSale | null
  /** Players controlled from this screen. */
  locals: ReadonlySet<PlayerId>
  seconds: number
  lang: Lang
  muted: boolean
  onCommand: (cmd: Command) => void
}

/** Whole seconds left on the countdown that started when `clockKey` last changed. */
function useSecondsLeft(clockKey: string | null, seconds: number, onLastCall: () => void): number {
  const [left, setLeft] = useState(seconds)
  const lastCall = useRef(onLastCall)
  lastCall.current = onLastCall
  useEffect(() => {
    setLeft(seconds)
    if (clockKey === null) return
    const end = performance.now() + seconds * 1000
    let shown = seconds
    const timer = window.setInterval(() => {
      const now = Math.max(0, Math.ceil((end - performance.now()) / 1000))
      if (now === shown) return
      shown = now
      setLeft(now)
      if (now > 0 && now <= LAST_CALL_SECONDS) lastCall.current()
    }, 100)
    return () => window.clearInterval(timer)
  }, [clockKey, seconds])
  return left
}

export function LiveAuctionFloor({
  game,
  auction,
  sale,
  locals,
  seconds,
  lang,
  muted,
  onCommand,
}: LiveAuctionFloorProps) {
  const clockKey = sale ? null : auctionClockKey(game)
  const left = useSecondsLeft(clockKey, seconds, () => playSound('countdown', muted))
  const hot = !sale && left <= LAST_CALL_SECONDS

  const [lastBids, setLastBids] = useState<Record<PlayerId, number>>({})
  const { leader, highBid } = auction
  useEffect(() => {
    if (leader !== null) setLastBids((prev) => ({ ...prev, [leader]: highBid }))
  }, [leader, highBid])

  const mine = auction.eligible.filter((id) => locals.has(id))
  const [picked, setPicked] = useState<PlayerId | null>(null)
  const me = picked !== null && mine.includes(picked) ? picked : (mine[0] ?? null)
  const moves = me === null || sale ? [] : legalMoves(game, me)
  const canPass = moves.some((m) => m.type === 'pass')

  // One bid per price: online, the button stays down until the table answers or the bid is lost.
  const [sentFor, setSentFor] = useState<string | null>(null)
  useEffect(() => {
    if (sentFor === null) return
    const timer = window.setTimeout(() => setSentFor(null), 1200)
    return () => window.clearTimeout(timer)
  }, [sentFor])
  const sendKey = `${clockKey}:${me}`
  const raise = (step: number) => {
    const bid = moves.find((m) => m.type === 'bid' && m.amount === highBid + step)
    if (!bid || sentFor === sendKey) return
    setSentFor(sendKey)
    onCommand(bid)
  }
  const raiseRef = useRef(raise)
  raiseRef.current = raise
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select')) return
      const step = LIVE_BID_STEPS[Number(e.key) - 1]
      if (step !== undefined) raiseRef.current(step)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const tile = game.board.tiles[auction.tile]
  const listPrice = tile && 'price' in tile ? tile.price : null
  const swatch =
    tile?.kind === 'property' ? (game.board.groups[tile.group]?.color ?? '#465573') : '#465573'
  const leaderPlayer = leader === null ? undefined : game.state.players[leader]
  const winner = sale?.winner == null ? undefined : game.state.players[sale.winner]

  const status =
    me === null
      ? t(lang, 'auction.liveWatching')
      : auction.out.includes(me)
        ? t(lang, 'auction.liveOut')
        : leader === me
          ? t(lang, 'auction.liveYouLead')
          : moves.length === 0
            ? t(lang, 'auction.liveBroke')
            : null

  return (
    <div
      role="dialog"
      aria-modal={sale === null}
      aria-labelledby="live-auction-title"
      data-sold={sale !== null}
      className="floor-scrim fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-6"
    >
      <div className="floor-card paper-card relative flex max-h-[94dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl md:max-w-3xl">
        <header
          className="flex items-center gap-3 px-4 py-3 text-white sm:px-5"
          style={{ backgroundColor: '#123c8c' }}
        >
          <UiIcon name="gavel" className="h-5 w-5 shrink-0" />
          <h3 id="live-auction-title" className="font-display text-lg font-extrabold">
            {t(lang, 'auction.liveTitle')}
          </h3>
          {me !== null && (
            <span className="tnum ml-auto whitespace-nowrap text-sm font-bold">
              {t(lang, 'auction.liveCash', {
                amount: formatMoney(game.state.players[me]?.cash ?? 0, lang),
              })}
            </span>
          )}
        </header>

        <div className="grid min-h-0 gap-4 overflow-y-auto p-4 sm:p-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] md:gap-6">
          <section className="flex min-w-0 flex-col gap-3">
            <div className="overflow-hidden rounded-xl border border-line bg-white">
              <div className="h-3 md:h-5" style={{ backgroundColor: swatch }} />
              <div className="flex items-baseline justify-between gap-3 px-3 py-2 md:flex-col md:gap-1 md:py-4">
                <span className="min-w-0 font-display text-base font-extrabold leading-tight text-ink md:text-2xl">
                  {tile ? pickText(tile.name, lang) : `#${auction.tile}`}
                </span>
                {listPrice !== null && (
                  <span className="tnum shrink-0 text-xs font-semibold text-ink-soft md:text-sm">
                    {t(lang, 'auction.listPrice', { amount: formatMoney(listPrice, lang) })}
                  </span>
                )}
              </div>
            </div>

            <ul className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto md:max-h-56 md:flex-col md:flex-nowrap">
              {auction.eligible.map((id) => {
                const p = game.state.players[id]
                if (!p) return null
                const out = auction.out.includes(id)
                const bid = lastBids[id]
                return (
                  <li
                    key={id}
                    data-lead={leader === id}
                    className={`bidder flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs font-bold ${
                      leader === id
                        ? 'border-gold-bright bg-gold-bright text-ink'
                        : 'border-line bg-white text-ink'
                    } ${out ? 'text-ink-soft line-through' : ''}`}
                  >
                    <PawnSvg
                      token={p.token}
                      color={p.color}
                      size={20}
                      className={`shrink-0 ${out ? 'opacity-40' : ''}`}
                    />
                    <span className="max-w-28 truncate md:max-w-none md:flex-1">{p.name}</span>
                    {bid !== undefined && (
                      <span className="tnum shrink-0">{formatMoney(bid, lang)}</span>
                    )}
                  </li>
                )
              })}
            </ul>
          </section>

          <section className="relative flex min-w-0 flex-col gap-4">
            {sale && (
              <div className="sold-stamp" role="status">
                <strong>{t(lang, winner ? 'auction.sold' : 'auction.unsold')}</strong>
                {winner && (
                  <span>
                    {t(lang, 'auction.soldTo', {
                      name: winner.name,
                      amount: formatMoney(sale.price, lang),
                    })}
                  </span>
                )}
              </div>
            )}

            <div className="text-center">
              <div
                key={highBid}
                className={`tnum font-display text-6xl font-extrabold leading-none text-ink md:text-7xl ${
                  highBid > 0 ? 'bid-pop' : ''
                } ${sale ? 'invisible' : ''}`}
              >
                {formatMoney(highBid, lang)}
              </div>
              <div
                aria-live="polite"
                className={`mt-2 flex h-6 items-center justify-center gap-1.5 ${sale ? 'invisible' : ''}`}
              >
                {leaderPlayer && (
                  <PawnSvg token={leaderPlayer.token} color={leaderPlayer.color} size={22} />
                )}
                <span className="truncate text-sm font-bold text-ink-soft">
                  {leaderPlayer
                    ? t(lang, 'auction.liveLeader', { name: leaderPlayer.name })
                    : t(lang, 'auction.liveOpen')}
                </span>
              </div>
            </div>

            {/* Time is an incense stick: it burns down, and every bid lights a new one. */}
            <div className={`flex items-center gap-3 ${sale ? 'invisible' : ''}`} data-hot={hot}>
              <div className="joss" aria-hidden="true">
                {clockKey !== null && (
                  <div
                    key={clockKey}
                    style={{ animationDuration: `${seconds}s` }}
                    className="joss-lit"
                  >
                    <i style={{ animationDuration: `${seconds}s` }} />
                    <b style={{ animationDuration: `${seconds}s` }} />
                  </div>
                )}
              </div>
              <span
                role="timer"
                aria-label={t(lang, 'auction.liveTimeLeft', { s: left })}
                className={`tnum w-10 shrink-0 text-right font-display text-3xl font-extrabold ${
                  hot ? 'text-debt' : 'text-ink'
                }`}
              >
                {left}
              </span>
            </div>

            {mine.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-ink-soft">
                <span>{t(lang, 'auction.liveAs')}</span>
                {mine.map((id) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={me === id}
                    onClick={() => setPicked(id)}
                    className={`choice px-2.5 py-1 ${me === id ? 'choice-on' : ''}`}
                  >
                    {game.state.players[id]?.name}
                  </button>
                ))}
              </div>
            )}

            {me !== null && (
              <div className={`grid grid-cols-3 gap-2 ${sale ? 'invisible' : ''}`}>
                {LIVE_BID_STEPS.map((step) => {
                  const amount = formatMoney(highBid + step, lang)
                  const ok = moves.some((m) => m.type === 'bid' && m.amount === highBid + step)
                  return (
                    <button
                      key={step}
                      type="button"
                      disabled={!ok || sentFor === sendKey}
                      onClick={() => raise(step)}
                      aria-label={t(lang, 'auction.liveRaise', {
                        step: formatMoney(step, lang),
                        amount,
                      })}
                      className="btn-tactile btn-tactile-primary tnum flex flex-col items-center py-3"
                    >
                      <span className="text-2xl font-extrabold leading-none">+{step}</span>
                      <span className="mt-1.5 text-xs font-semibold">{amount}</span>
                    </button>
                  )
                })}
              </div>
            )}

            <div className="flex min-h-9 items-center justify-center text-center">
              {canPass && me !== null ? (
                <button
                  type="button"
                  onClick={() => onCommand({ type: 'pass', player: me })}
                  className="btn-tactile btn-tactile-neutral px-4 py-2 text-xs"
                >
                  {t(lang, 'auction.liveQuit')}
                </button>
              ) : (
                !sale && <p className="text-sm font-bold text-ink-soft">{status}</p>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
