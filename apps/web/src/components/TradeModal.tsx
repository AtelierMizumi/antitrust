import type { Command, Game, Pending, PlayerId, TileIndex, TradeBundle } from '@antitrust/engine'
import { tradableTiles } from '@antitrust/engine'
import { useEffect, useMemo, useState } from 'react'
import { formatMoney } from '../game/money'
import { playSound } from '../game/sound'
import type { Lang } from '../i18n'
import { pickText, t } from '../i18n'
import { PawnSvg, UiIcon } from './SvgIcons'

interface TradeComposeModalProps {
  game: Game
  from: PlayerId
  initialTarget?: PlayerId | null
  initialRequestTiles?: TileIndex[]
  lang: Lang
  muted: boolean
  onCommand: (cmd: Command) => void
  onClose: () => void
}

const CASH_CHIPS = [50, 100, 250] as const

function tileSwatchColor(game: Game, tileIndex: TileIndex): string {
  const tile = game.board.tiles[tileIndex]
  if (tile?.kind === 'property') return game.board.groups[tile.group]?.color ?? '#64748b'
  if (tile?.kind === 'rail') return '#334155'
  if (tile?.kind === 'utility') return '#D97706'
  return '#64748b'
}

function isEmptyBundle(bundle: TradeBundle): boolean {
  return bundle.cash === 0 && bundle.jailCards === 0 && bundle.tiles.length === 0
}

function BundleEditor({
  game,
  ownerId,
  title,
  accentClass,
  bundle,
  lang,
  onChange,
}: {
  game: Game
  ownerId: PlayerId
  title: string
  accentClass: string
  bundle: TradeBundle
  lang: Lang
  onChange: (next: TradeBundle) => void
}) {
  const owner = game.state.players[ownerId]
  const maxCash = Math.max(0, owner?.cash ?? 0)
  const maxJail = Math.max(0, owner?.jailCards ?? 0)
  const tiles = useMemo(() => tradableTiles(game, ownerId), [game, ownerId])

  const toggleTile = (idx: TileIndex) => {
    const exists = bundle.tiles.includes(idx)
    onChange({
      ...bundle,
      tiles: exists ? bundle.tiles.filter((x) => x !== idx) : [...bundle.tiles, idx],
    })
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-3 rounded-2xl border-2 border-line bg-white/80 p-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className={`font-display text-sm font-extrabold ${accentClass}`}>{title}</span>
        {owner && (
          <span className="tnum rounded-full border border-line bg-paper px-2 py-0.5 text-[11px] font-bold text-cash">
            {formatMoney(owner.cash, lang)}
          </span>
        )}
      </div>

      {/* Cash input + quick chips */}
      <div className="flex flex-col gap-1.5">
        <label className="flex flex-col gap-1.5">
          <span className="text-[11px] font-bold text-ink-soft">{t(lang, 'trade.cash')}</span>
          <input
            type="number"
            min={0}
            max={maxCash}
            value={bundle.cash}
            onChange={(e) => {
              const raw = Number.parseInt(e.target.value, 10)
              const clamped = Number.isFinite(raw) ? Math.max(0, Math.min(maxCash, raw)) : 0
              onChange({ ...bundle, cash: clamped })
            }}
            className="tnum rounded-xl border-2 border-ink bg-paper/70 px-3 py-1.5 text-sm font-extrabold text-ink focus:outline-none"
          />
        </label>
        <div className="flex flex-wrap gap-1">
          {CASH_CHIPS.map((step) => (
            <button
              key={step}
              type="button"
              disabled={bundle.cash >= maxCash}
              onClick={() => onChange({ ...bundle, cash: Math.min(maxCash, bundle.cash + step) })}
              className="tnum rounded-lg border border-ink/40 bg-paper px-2 py-0.5 text-[11px] font-bold text-ink hover:bg-grass disabled:opacity-40"
            >
              +{step}
            </button>
          ))}
          {bundle.cash > 0 && (
            <button
              type="button"
              onClick={() => onChange({ ...bundle, cash: 0 })}
              className="rounded-lg border border-line bg-white px-2 py-0.5 text-[11px] font-bold text-ink-soft hover:text-debt"
            >
              0
            </button>
          )}
        </div>
      </div>

      {/* Jail card stepper */}
      {maxJail > 0 && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-paper/60 px-2.5 py-1.5">
          <span className="text-xs font-bold text-ink">{t(lang, 'trade.jailCards')}</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={bundle.jailCards <= 0}
              onClick={() => onChange({ ...bundle, jailCards: Math.max(0, bundle.jailCards - 1) })}
              className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-ink bg-white text-xs font-extrabold disabled:opacity-35"
            >
              -
            </button>
            <span className="tnum w-5 text-center text-xs font-extrabold text-ink">
              {bundle.jailCards}
            </span>
            <button
              type="button"
              disabled={bundle.jailCards >= maxJail}
              onClick={() =>
                onChange({ ...bundle, jailCards: Math.min(maxJail, bundle.jailCards + 1) })
              }
              className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-ink bg-white text-xs font-extrabold disabled:opacity-35"
            >
              +
            </button>
          </div>
        </div>
      )}

      {/* Tradable properties */}
      <div className="flex flex-col gap-1.5">
        <span className="text-[11px] font-bold text-ink-soft">{t(lang, 'trade.properties')}</span>
        {tiles.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line bg-paper/50 px-2.5 py-2 text-[11px] font-medium text-ink-soft">
            {t(lang, 'trade.noTradableTiles')}
          </p>
        ) : (
          <div className="flex max-h-40 flex-col gap-1 overflow-y-auto pr-0.5">
            {tiles.map((idx) => {
              const tile = game.board.tiles[idx]
              const st = game.state.tiles[idx]
              if (!tile || !st) return null
              const selected = bundle.tiles.includes(idx)
              const swatch = tileSwatchColor(game, idx)
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => toggleTile(idx)}
                  className={`flex items-center justify-between gap-2 rounded-xl border-2 px-2.5 py-1.5 text-left text-xs font-bold transition ${
                    selected
                      ? 'border-ink bg-grass text-ink shadow-[0_2px_0_#1f2933]'
                      : 'border-line bg-paper/65 text-ink hover:border-ink/60'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-3.5 w-3.5 shrink-0 rounded-sm border border-ink/70"
                      style={{ backgroundColor: swatch }}
                    />
                    <span className="truncate">{pickText(tile.name, lang)}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1">
                    {st.mortgaged && (
                      <span className="rounded bg-debt/15 px-1.5 py-[1px] text-[10px] font-extrabold text-debt">
                        {t(lang, 'board.mortgaged')}
                      </span>
                    )}
                    {selected && <UiIcon name="check" className="h-3.5 w-3.5 text-felt" />}
                  </span>
                </button>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

export function TradeComposeModal({
  game,
  from,
  initialTarget = null,
  initialRequestTiles = [],
  lang,
  muted,
  onCommand,
  onClose,
}: TradeComposeModalProps) {
  const candidates = useMemo(
    () => game.state.players.filter((p) => p.status === 'active' && p.id !== from),
    [game.state.players, from],
  )
  const [targetId, setTargetId] = useState<PlayerId>(() => {
    if (initialTarget !== null && candidates.some((c) => c.id === initialTarget)) {
      return initialTarget
    }
    return candidates[0]?.id ?? 0
  })
  const [offer, setOffer] = useState<TradeBundle>({ cash: 0, tiles: [], jailCards: 0 })
  const [request, setRequest] = useState<TradeBundle>(() => ({
    cash: 0,
    tiles: initialRequestTiles.filter((idx) => game.state.tiles[idx]?.owner === targetId),
    jailCards: 0,
  }))

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const canSend =
    candidates.some((c) => c.id === targetId) && !(isEmptyBundle(offer) && isEmptyBundle(request))

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="trade-compose-title"
      className="fixed inset-0 z-40 flex items-center justify-center bg-ink/45 p-4 backdrop-blur-[2px]"
    >
      <div className="pop-in paper-card flex max-h-[90vh] w-full max-w-2xl flex-col gap-4 rounded-2xl p-5">
        <div className="flex items-center justify-between gap-2 border-b-2 border-line pb-3">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border-2 border-ink bg-gold-bright text-ink">
              <UiIcon name="trade" className="h-4 w-4" />
            </span>
            <h3 id="trade-compose-title" className="font-display text-lg font-extrabold text-ink">
              {t(lang, 'trade.title')}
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

        {/* Partner picker */}
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-bold text-ink-soft">{t(lang, 'trade.partner')}</span>
          <div className="flex flex-wrap gap-2">
            {candidates.map((p) => {
              const selected = p.id === targetId
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    playSound('click', muted)
                    setTargetId(p.id)
                    setRequest({ cash: 0, tiles: [], jailCards: 0 })
                  }}
                  className={`flex items-center gap-2 rounded-xl border-2 px-3 py-1.5 text-xs font-bold transition ${
                    selected
                      ? 'border-ink bg-grass shadow-[0_2px_0_#1f2933]'
                      : 'border-line bg-white/85 hover:border-ink/60'
                  }`}
                >
                  <PawnSvg token={p.token} color={p.color} size={20} />
                  <span>{p.name}</span>
                  <span className="tnum text-cash">{formatMoney(p.cash, lang)}</span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Side-by-side bundle editors */}
        <div className="flex flex-col gap-3 overflow-y-auto pr-1 sm:flex-row">
          <BundleEditor
            game={game}
            ownerId={from}
            title={t(lang, 'trade.youOffer')}
            accentClass="text-felt"
            bundle={offer}
            lang={lang}
            onChange={setOffer}
          />
          <BundleEditor
            game={game}
            ownerId={targetId}
            title={t(lang, 'trade.youRequest')}
            accentClass="text-coral-dark"
            bundle={request}
            lang={lang}
            onChange={setRequest}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t-2 border-line pt-3">
          <p className="text-[11px] font-medium text-ink-soft">
            {canSend ? t(lang, 'trade.housesBlockedHint') : t(lang, 'trade.emptyOfferHint')}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="btn-tactile btn-tactile-neutral px-4 py-2 text-xs"
            >
              {t(lang, 'manage.close')}
            </button>
            <button
              type="button"
              disabled={!canSend}
              onClick={() => {
                playSound('click', muted)
                onCommand({
                  type: 'proposeTrade',
                  player: from,
                  to: targetId,
                  offer,
                  request,
                })
                onClose()
              }}
              className="btn-tactile btn-tactile-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
            >
              <UiIcon name="send" className="h-3.5 w-3.5" />
              {t(lang, 'trade.send')}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

function BundleSummary({
  game,
  title,
  accentClass,
  bundle,
  lang,
}: {
  game: Game
  title: string
  accentClass: string
  bundle: TradeBundle
  lang: Lang
}) {
  const empty = isEmptyBundle(bundle)
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2 rounded-2xl border-2 border-line bg-white/85 p-3.5">
      <div className={`font-display text-sm font-extrabold ${accentClass}`}>{title}</div>
      {empty ? (
        <div className="text-xs font-medium text-ink-soft">{t(lang, 'trade.none')}</div>
      ) : (
        <div className="flex flex-col gap-1.5">
          {bundle.cash > 0 && (
            <div className="tnum inline-flex items-center gap-1.5 rounded-lg border border-felt/25 bg-grass px-2.5 py-1 text-sm font-extrabold text-cash">
              <UiIcon name="cash" className="h-4 w-4" />
              {formatMoney(bundle.cash, lang)}
            </div>
          )}
          {bundle.jailCards > 0 && (
            <div className="tnum inline-flex items-center gap-1.5 rounded-lg border border-line bg-paper px-2.5 py-1 text-xs font-bold text-ink">
              <UiIcon name="card" className="h-3.5 w-3.5 text-felt" />
              {t(lang, 'panel.jailCards', { n: bundle.jailCards })}
            </div>
          )}
          {bundle.tiles.map((idx) => {
            const tile = game.board.tiles[idx]
            const st = game.state.tiles[idx]
            if (!tile || !st) return null
            return (
              <div
                key={idx}
                className="flex items-center justify-between gap-2 rounded-lg border border-line bg-paper/75 px-2.5 py-1.5 text-xs font-bold text-ink"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-3.5 w-3.5 shrink-0 rounded-sm border border-ink/70"
                    style={{ backgroundColor: tileSwatchColor(game, idx) }}
                  />
                  <span className="truncate">{pickText(tile.name, lang)}</span>
                </span>
                {st.mortgaged && (
                  <span className="shrink-0 rounded bg-debt/15 px-1.5 py-[1px] text-[10px] font-extrabold text-debt">
                    {t(lang, 'trade.mortgagedWarn')}
                  </span>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

interface TradeIncomingModalProps {
  game: Game
  trade: Extract<Pending, { kind: 'trade' }>
  lang: Lang
  muted: boolean
  onCommand: (cmd: Command) => void
}

export function TradeIncomingModal({
  game,
  trade,
  lang,
  muted,
  onCommand,
}: TradeIncomingModalProps) {
  const proposer = game.state.players[trade.from]
  const [countering, setCountering] = useState(false)
  const [offer, setOffer] = useState<TradeBundle>(() => ({
    cash: trade.request.cash,
    tiles: [...trade.request.tiles],
    jailCards: trade.request.jailCards,
  }))
  const [request, setRequest] = useState<TradeBundle>(() => ({
    cash: trade.offer.cash,
    tiles: [...trade.offer.tiles],
    jailCards: trade.offer.jailCards,
  }))

  useEffect(() => {
    setCountering(false)
    setOffer({
      cash: trade.request.cash,
      tiles: [...trade.request.tiles],
      jailCards: trade.request.jailCards,
    })
    setRequest({
      cash: trade.offer.cash,
      tiles: [...trade.offer.tiles],
      jailCards: trade.offer.jailCards,
    })
  }, [trade.offer, trade.request])

  const canSendCounter = !(isEmptyBundle(offer) && isEmptyBundle(request))

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="trade-incoming-title"
      className="fixed inset-0 z-40 flex items-center justify-center bg-ink/50 p-4 backdrop-blur-[2px]"
    >
      <div
        className={`pop-in paper-card flex max-h-[90vh] w-full flex-col gap-4 rounded-2xl p-5 ${
          countering ? 'max-w-2xl' : 'max-w-lg'
        }`}
      >
        <div className="flex items-center gap-3">
          {proposer ? (
            <PawnSvg token={proposer.token} color={proposer.color} size={38} />
          ) : (
            <UiIcon name="trade" className="h-7 w-7 text-felt" />
          )}
          <div className="min-w-0">
            <h3 id="trade-incoming-title" className="font-display text-lg font-extrabold text-ink">
              {countering
                ? t(lang, 'trade.counterTitle', { name: proposer?.name ?? `#${trade.from}` })
                : t(lang, 'trade.incomingTitle', { name: proposer?.name ?? `#${trade.from}` })}
            </h3>
            <p className="text-xs font-medium text-ink-soft">
              {t(lang, 'trade.housesBlockedHint')}
            </p>
          </div>
        </div>

        {countering ? (
          <>
            <div className="flex flex-col gap-3 overflow-y-auto pr-1 sm:flex-row">
              <BundleEditor
                game={game}
                ownerId={trade.to}
                title={t(lang, 'trade.youOffer')}
                accentClass="text-felt"
                bundle={offer}
                lang={lang}
                onChange={setOffer}
              />
              <BundleEditor
                game={game}
                ownerId={trade.from}
                title={t(lang, 'trade.youRequest')}
                accentClass="text-coral-dark"
                bundle={request}
                lang={lang}
                onChange={setRequest}
              />
            </div>
            <div className="flex gap-2.5 border-t-2 border-line pt-3">
              <button
                type="button"
                onClick={() => {
                  playSound('click', muted)
                  setCountering(false)
                }}
                className="btn-tactile btn-tactile-neutral px-4 py-2.5 text-sm"
              >
                {t(lang, 'manage.close')}
              </button>
              <button
                type="button"
                disabled={!canSendCounter}
                onClick={() => {
                  playSound('click', muted)
                  onCommand({
                    type: 'counterTrade',
                    player: trade.to,
                    tradeId: trade.id,
                    offer,
                    request,
                  })
                }}
                className="btn-tactile btn-tactile-primary inline-flex flex-1 items-center justify-center gap-1.5 py-2.5 text-sm"
              >
                <UiIcon name="send" className="h-4 w-4" />
                {t(lang, 'trade.sendCounter')}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="flex flex-col gap-3 sm:flex-row">
              <BundleSummary
                game={game}
                title={t(lang, 'trade.youReceive')}
                accentClass="text-cash"
                bundle={trade.offer}
                lang={lang}
              />
              <BundleSummary
                game={game}
                title={t(lang, 'trade.youGive')}
                accentClass="text-debt"
                bundle={trade.request}
                lang={lang}
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  playSound('click', muted)
                  onCommand({ type: 'rejectTrade', player: trade.to, tradeId: trade.id })
                }}
                className="btn-tactile btn-tactile-neutral flex-1 py-2.5 text-sm"
              >
                {t(lang, 'trade.reject')}
              </button>
              <button
                type="button"
                onClick={() => {
                  playSound('click', muted)
                  setCountering(true)
                }}
                className="btn-tactile btn-tactile-felt inline-flex flex-1 items-center justify-center gap-1.5 py-2.5 text-sm"
              >
                <UiIcon name="trade" className="h-4 w-4" />
                {t(lang, 'trade.counter')}
              </button>
              <button
                type="button"
                onClick={() => {
                  playSound('click', muted)
                  onCommand({ type: 'acceptTrade', player: trade.to, tradeId: trade.id })
                }}
                className="btn-tactile btn-tactile-primary flex-1 py-2.5 text-sm"
              >
                {t(lang, 'trade.accept')}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
