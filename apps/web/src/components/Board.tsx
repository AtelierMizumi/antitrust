import type { Game, PlayerId, TileIndex } from '@antitrust/engine'
import { useEffect, useRef, useState } from 'react'
import { tileCenter, tilePos, tokenOffset } from '../game/board'
import type { LogEntry } from '../game/eventText'
import { formatMoney } from '../game/money'
import { rentDue } from '../game/rent'
import { playSound } from '../game/sound'
import { computeHopPath } from '../game/tokenPath'
import type { Lang } from '../i18n'
import { pickText, t } from '../i18n'
import { DiceSvg, HouseBadge, PawnSvg, UiIcon } from './SvgIcons'

export interface MoveAnimation {
  player: PlayerId
  from: TileIndex
  to: TileIndex
  direct: boolean
  seq: number
}

interface BoardProps {
  game: Game
  lang: Lang
  banner: LogEntry | null
  logCount: number
  diceKey: number
  lastMoved: MoveAnimation | null
  muted: boolean
  onOpenHistory: () => void
  onSelectTile: (tileIndex: TileIndex) => void
}

function tileIcon(kind: string, deck?: 'luck' | 'market') {
  switch (kind) {
    case 'start':
      return <UiIcon name="start" className="h-3.5 w-3.5 text-felt sm:h-4 sm:w-4" />
    case 'jail':
      return <UiIcon name="jail" className="h-3.5 w-3.5 text-gold sm:h-4 sm:w-4" />
    case 'parking':
      return <UiIcon name="parking" className="h-3.5 w-3.5 text-felt sm:h-4 sm:w-4" />
    case 'goToJail':
      return <UiIcon name="jail" className="h-3.5 w-3.5 text-debt sm:h-4 sm:w-4" />
    case 'rail':
      return <UiIcon name="rail" className="h-3 w-3 text-ink sm:h-3.5 sm:w-3.5" />
    case 'utility':
      return <UiIcon name="utility" className="h-3 w-3 text-gold sm:h-3.5 sm:w-3.5" />
    case 'tax':
      return <UiIcon name="tax" className="h-3 w-3 text-debt sm:h-3.5 sm:w-3.5" />
    case 'event':
      return (
        <UiIcon
          name="card"
          className={`h-3 w-3 sm:h-3.5 sm:w-3.5 ${deck === 'luck' ? 'text-coral-dark' : 'text-felt'}`}
        />
      )
    default:
      return null
  }
}

export function Board({
  game,
  lang,
  banner,
  logCount,
  diceKey,
  lastMoved,
  muted,
  onOpenHistory,
  onSelectTile,
}: BoardProps) {
  const [displayPos, setDisplayPos] = useState<Record<PlayerId, TileIndex>>(() => {
    const map: Record<PlayerId, TileIndex> = {}
    for (const p of game.state.players) map[p.id] = p.pos
    return map
  })
  const [hoppingPlayer, setHoppingPlayer] = useState<PlayerId | null>(null)
  const [hopTick, setHopTick] = useState(0)
  const mutedRef = useRef(muted)
  mutedRef.current = muted
  const playersRef = useRef(game.state.players)
  playersRef.current = game.state.players
  const hopTimers = useRef<number[]>([])

  // Clear timers on unmount.
  useEffect(() => {
    return () => {
      for (const id of hopTimers.current) window.clearTimeout(id)
      hopTimers.current = []
    }
  }, [])

  // Animate pawn hop tile-by-tile when a move event arrives.
  useEffect(() => {
    for (const id of hopTimers.current) window.clearTimeout(id)
    hopTimers.current = []

    const snapAll = (excludePlayer?: PlayerId) => {
      setDisplayPos((prev) => {
        const next: Record<PlayerId, TileIndex> = { ...prev }
        for (const p of playersRef.current) {
          if (p.id !== excludePlayer) next[p.id] = p.pos
        }
        return next
      })
    }

    if (!lastMoved) {
      snapAll()
      setHoppingPlayer(null)
      return
    }

    const prefersReduced =
      typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const path = prefersReduced
      ? []
      : computeHopPath(lastMoved.from, lastMoved.to, game.board.tiles.length, {
          direct: lastMoved.direct,
        })

    if (path.length === 0) {
      snapAll()
      setHoppingPlayer(null)
      return
    }

    snapAll(lastMoved.player)
    setDisplayPos((prev) => ({ ...prev, [lastMoved.player]: lastMoved.from }))

    const stepMs = Math.min(120, Math.max(55, Math.floor(620 / path.length)))
    path.forEach((tileIdx, stepIdx) => {
      const timerId = window.setTimeout(
        () => {
          setDisplayPos((prev) => ({ ...prev, [lastMoved.player]: tileIdx }))
          setHoppingPlayer(lastMoved.player)
          setHopTick((k) => k + 1)
          if (stepIdx === 0 || stepIdx % 2 === 0 || stepIdx === path.length - 1) {
            playSound('hop', mutedRef.current)
          }
          if (stepIdx === path.length - 1) {
            const doneId = window.setTimeout(() => {
              setHoppingPlayer((cur) => (cur === lastMoved.player ? null : cur))
            }, 150)
            hopTimers.current.push(doneId)
          }
        },
        stepMs * (stepIdx + 1),
      )
      hopTimers.current.push(timerId)
    })
  }, [lastMoved, game.board.tiles.length])

  // Keep positions in sync when a game resets or players change without lastMoved.
  useEffect(() => {
    if (lastMoved !== null) return
    const next: Record<PlayerId, TileIndex> = {}
    for (const p of game.state.players) next[p.id] = p.pos
    setDisplayPos(next)
  }, [game.state.players, lastMoved])

  const tokensByTile = new Map<number, number[]>()
  for (const p of game.state.players) {
    if (p.status === 'bankrupt') continue
    const pos = displayPos[p.id] ?? p.pos
    const list = tokensByTile.get(pos) ?? []
    list.push(p.id)
    tokensByTile.set(pos, list)
  }

  const lastRoll = game.state.lastRoll
  const turnPlayer = game.state.players[game.state.turn.player]

  return (
    <div className="oak-frame relative mx-auto aspect-square w-full max-w-[min(700px,calc(100dvh-172px))] select-none rounded-[22px] p-1.5 sm:p-2.5">
      <div className="grid h-full w-full grid-cols-[repeat(11,minmax(0,1fr))] grid-rows-[repeat(11,minmax(0,1fr))] gap-[1.5px] rounded-xl bg-oak-dark/55 p-[2px] sm:gap-[2px]">
        {game.board.tiles.map((tile, i) => {
          const pos = tilePos(i)
          const st = game.state.tiles[i]
          const owner =
            st?.owner !== null && st?.owner !== undefined ? game.state.players[st.owner] : undefined
          const groupColor =
            'group' in tile ? (game.board.groups[tile.group]?.color ?? '#64748b') : undefined
          const price = 'price' in tile ? tile.price : tile.kind === 'tax' ? tile.amount : null
          const rent = rentDue(game, i, lastRoll ? lastRoll.dice[0] + lastRoll.dice[1] : 7)

          const ariaParts = [
            pickText(tile.name, lang),
            owner
              ? t(lang, 'board.owner', { name: owner.name })
              : 'price' in tile
                ? t(lang, 'board.unowned')
                : '',
            price !== null ? formatMoney(price, lang) : '',
            rent > 0 ? t(lang, 'board.rentNow', { amount: formatMoney(rent, lang) }) : '',
          ].filter(Boolean)

          return (
            <button
              key={`${tile.name.en}-${pos.row}-${pos.col}`}
              type="button"
              onClick={() => onSelectTile(i)}
              aria-label={ariaParts.join(', ')}
              title={ariaParts.join(' — ')}
              style={{
                gridRow: pos.row,
                gridColumn: pos.col,
                boxShadow: owner ? `inset 0 0 0 2px ${owner.color}` : undefined,
              }}
              className={`paper-tile relative flex min-h-0 min-w-0 cursor-pointer flex-col justify-between overflow-hidden rounded-[3px] p-[1px] text-center focus-visible:z-20 sm:rounded-[4px] sm:p-[2px] ${
                pos.corner ? 'bg-paper-warm' : 'bg-paper'
              }`}
            >
              {groupColor && (
                <div
                  className="h-[20%] max-h-2.5 min-h-[4px] w-full shrink-0 rounded-[2px] border-b border-ink/25"
                  style={{ backgroundColor: groupColor }}
                />
              )}
              <div
                className={`flex min-h-0 flex-1 flex-col items-center gap-[1px] overflow-hidden px-[1px] leading-[1.03] ${
                  pos.corner
                    ? pos.side === 'bottom'
                      ? 'justify-end pb-[2px]'
                      : 'justify-start pt-[2px]'
                    : 'justify-center'
                }`}
              >
                {tileIcon(tile.kind, tile.kind === 'event' ? tile.deck : undefined)}
                <span className="hidden line-clamp-2 font-sans text-[clamp(5.5px,0.72vw,8.5px)] font-bold text-ink [overflow-wrap:anywhere] sm:block">
                  {pickText(tile.name, lang)}
                </span>
                {price !== null && (
                  <span className="tnum text-[clamp(5px,0.62vw,8px)] font-extrabold text-oak-dark">
                    {formatMoney(price, lang)}
                  </span>
                )}
              </div>
              {st && st.houses > 0 && (
                <div className="flex items-center justify-center pb-[1px]">
                  <HouseBadge houses={st.houses} hotelLabel={t(lang, 'board.hotel')} />
                </div>
              )}
              {owner && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute right-[2px] bottom-[2px] h-1.5 w-1.5 rounded-full border border-ink/50"
                  style={{ backgroundColor: owner.color }}
                />
              )}
              {st?.mortgaged && (
                <div
                  role="img"
                  className="mortgaged-overlay pointer-events-none absolute inset-0"
                  aria-label={t(lang, 'board.mortgaged')}
                />
              )}
            </button>
          )
        })}

        {/* Recessed Classic Felt center area */}
        <div
          className="felt-mat relative flex flex-col items-center justify-between gap-2 overflow-hidden rounded-xl border border-ink/60 p-2.5 text-center sm:gap-3 sm:p-4"
          style={{ gridRow: '2 / 11', gridColumn: '2 / 11' }}
        >
          {/* Decorative stitched inner corner border */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-2 rounded-lg border border-dashed border-paper/20"
          />

          <div className="relative z-10 flex flex-col items-center gap-1">
            <h2 className="font-display text-base font-extrabold tracking-tight text-paper drop-shadow-[0_2px_0_rgba(15,29,23,0.6)] sm:text-2xl">
              {pickText(game.board.name, lang)}
            </h2>
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {turnPlayer && game.state.winner === null && (
                <div className="inline-flex items-center gap-1.5 rounded-full border border-ink/60 bg-paper px-2.5 py-0.5 text-[11px] font-bold text-ink shadow-[0_2px_0_rgba(15,29,23,0.45)] sm:text-xs">
                  <PawnSvg token={turnPlayer.token} color={turnPlayer.color} size={16} />
                  <span className="font-display">
                    {t(lang, 'log.turnStarted', { name: turnPlayer.name })}
                  </span>
                </div>
              )}
              {game.state.settings.freeParkingJackpot && (
                <span className="tnum inline-flex items-center gap-1 rounded-full border border-ink/60 bg-gold-bright px-2.5 py-0.5 text-[11px] font-extrabold text-ink shadow-[0_2px_0_rgba(15,29,23,0.45)] sm:text-xs">
                  <UiIcon name="coin" className="h-3.5 w-3.5" />
                  {t(lang, 'board.pot', { amount: formatMoney(game.state.pot, lang) })}
                </span>
              )}
            </div>
          </div>

          {/* Center Wooden Dice Tray */}
          <div className="relative z-10 flex flex-col items-center gap-1.5">
            <div className="oak-frame rounded-2xl p-1.5 sm:p-2">
              <div className="flex min-h-[58px] min-w-[126px] items-center justify-center gap-2.5 rounded-xl border border-ink/60 bg-felt-deep px-3 py-2 shadow-[inset_0_3px_10px_rgba(0,0,0,0.45)] sm:min-h-[72px] sm:min-w-[156px] sm:gap-3.5 sm:px-4 sm:py-2.5">
                {lastRoll ? (
                  <div key={diceKey} className="flex items-center gap-2.5 sm:gap-3.5">
                    <DiceSvg value={lastRoll.dice[0]} rolling size={42} />
                    <DiceSvg value={lastRoll.dice[1]} rolling size={42} />
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-0.5 text-paper/90">
                    <UiIcon name="dice" className="h-6 w-6 text-gold-bright" />
                    <span className="tnum text-[11px] font-bold">
                      {t(lang, 'board.goSalary', {
                        amount: formatMoney(game.state.settings.goSalary, lang),
                      })}
                    </span>
                  </div>
                )}
              </div>
            </div>
            <span className="hidden text-[11px] font-medium text-paper/75 sm:inline">
              {t(lang, 'deed.clickHint')}
            </span>
          </div>

          {/* Compact Event Banner + History Toggle */}
          <div className="relative z-10 flex w-full flex-col items-center gap-1.5 sm:flex-row sm:items-stretch sm:justify-center">
            <div
              key={banner?.id ?? 'empty'}
              className="banner-in flex min-w-0 flex-1 items-center gap-2 rounded-xl border-2 border-ink bg-paper px-2.5 py-1.5 text-left text-[11px] font-semibold text-ink shadow-[0_3px_0_rgba(15,29,23,0.45)] sm:max-w-[340px] sm:text-xs"
            >
              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-ink/25 bg-paper-warm text-felt">
                <UiIcon name={banner?.icon ?? 'info'} className="h-3.5 w-3.5" />
              </span>
              <span className="line-clamp-2 leading-tight">
                {banner ? banner.text : t(lang, 'log.started')}
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenHistory}
              className="btn-tactile btn-tactile-neutral inline-flex shrink-0 items-center justify-center gap-1 px-2.5 py-1 text-[11px] sm:text-xs"
            >
              <UiIcon name="history" className="h-3.5 w-3.5" />
              <span>{t(lang, 'history.open')}</span>
              {logCount > 0 && (
                <span className="tnum rounded-full bg-felt px-1.5 py-[1px] text-[10px] font-extrabold text-paper">
                  {logCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Token overlay layer */}
      <div className="pointer-events-none absolute inset-1.5 sm:inset-2.5">
        {game.state.players.map((p) => {
          if (p.status === 'bankrupt') return null
          const pos = displayPos[p.id] ?? p.pos
          const stack = tokensByTile.get(pos) ?? []
          const idx = stack.indexOf(p.id)
          const center = tileCenter(pos)
          const offset = tokenOffset(Math.max(idx, 0))
          const isHopping = hoppingPlayer === p.id
          return (
            <div
              key={isHopping ? `${p.id}-hop-${hopTick}` : `${p.id}`}
              title={p.name}
              style={{
                left: `${center.x + offset.dx}%`,
                top: `${center.y + offset.dy}%`,
              }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 drop-shadow-[0_2px_2px_rgba(15,29,23,0.45)] transition-[left,top] duration-100 ease-out ${
                isHopping ? 'token-hopping z-20' : 'z-10'
              }`}
            >
              <PawnSvg
                token={p.token}
                color={p.color}
                size={20}
                className="h-3.5 w-3.5 sm:h-[20px] sm:w-[20px]"
              />
            </div>
          )
        })}
      </div>
    </div>
  )
}
