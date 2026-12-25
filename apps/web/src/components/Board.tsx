import type { Game } from '@antitrust/engine'
import { tileCenter, tilePos, tokenOffset } from '../game/board'
import type { LogEntry } from '../game/eventText'
import { formatMoney } from '../game/money'
import { rentDue } from '../game/rent'
import type { Lang } from '../i18n'
import { pickText, t } from '../i18n'

interface BoardProps {
  game: Game
  lang: Lang
  logs: LogEntry[]
  diceKey: number
}

function DiceFace({ value, rolling }: { value: number; rolling: boolean }) {
  return (
    <div
      className={`tnum flex h-11 w-11 items-center justify-center rounded-xl border border-gold-bright/50 bg-slate-100 text-lg font-bold text-ink shadow-md ${rolling ? 'dice-rolling' : ''}`}
    >
      {value}
    </div>
  )
}

export function Board({ game, lang, logs, diceKey }: BoardProps) {
  const tokensByTile = new Map<number, number[]>()
  for (const p of game.state.players) {
    if (p.status === 'bankrupt') continue
    const list = tokensByTile.get(p.pos) ?? []
    list.push(p.id)
    tokensByTile.set(p.pos, list)
  }

  const lastRoll = game.state.lastRoll
  const turnPlayer = game.state.players[game.state.turn.player]

  return (
    <div className="relative mx-auto aspect-square w-full max-w-[740px] select-none rounded-2xl border border-line bg-ink-deep p-1.5 shadow-2xl">
      <div className="grid h-full w-full grid-cols-11 grid-rows-11 gap-0.5">
        {game.board.tiles.map((tile, i) => {
          const pos = tilePos(i)
          const st = game.state.tiles[i]
          const owner =
            st?.owner !== null && st?.owner !== undefined ? game.state.players[st.owner] : undefined
          const groupColor =
            'group' in tile ? (game.board.groups[tile.group]?.color ?? '#475569') : undefined
          const price = 'price' in tile ? tile.price : tile.kind === 'tax' ? tile.amount : null
          const rent = rentDue(game, i, lastRoll ? lastRoll.dice[0] + lastRoll.dice[1] : 7)

          const titleParts = [
            pickText(tile.name, lang),
            owner
              ? t(lang, 'board.owner', { name: owner.name })
              : 'price' in tile
                ? t(lang, 'board.unowned')
                : '',
            rent > 0 ? t(lang, 'board.rentNow', { amount: formatMoney(rent, lang) }) : '',
          ].filter(Boolean)

          return (
            <div
              key={`${tile.name.en}-${pos.row}-${pos.col}`}
              title={titleParts.join(' · ')}
              style={{
                gridRow: pos.row,
                gridColumn: pos.col,
                boxShadow: owner ? `inset 0 0 0 2px ${owner.color}` : undefined,
              }}
              className={`relative flex flex-col justify-between overflow-hidden rounded-[4px] border border-line/70 bg-surface p-[2px] text-center ${
                pos.corner ? 'bg-raised' : ''
              }`}
            >
              {groupColor && (
                <div
                  className="h-2 w-full shrink-0 rounded-[2px]"
                  style={{ backgroundColor: groupColor }}
                />
              )}
              <div className="flex flex-1 flex-col items-center justify-center px-0.5 leading-[1.05]">
                <span className="line-clamp-2 text-[clamp(6px,0.72vw,9px)] font-semibold text-slate-100">
                  {pickText(tile.name, lang)}
                </span>
                {price !== null && (
                  <span className="tnum mt-0.5 text-[clamp(6px,0.65vw,8px)] text-gold-bright">
                    {formatMoney(price, lang)}
                  </span>
                )}
              </div>
              {st && st.houses > 0 && (
                <div className="flex items-center justify-center gap-0.5 pb-0.5">
                  {st.houses === 5 ? (
                    <span
                      className="h-1.5 w-3 rounded-[1px] bg-debt"
                      title={t(lang, 'board.hotel')}
                    />
                  ) : (
                    ['h1', 'h2', 'h3', 'h4']
                      .slice(0, st.houses)
                      .map((hid) => (
                        <span key={hid} className="h-1.5 w-1.5 rounded-[1px] bg-cash" />
                      ))
                  )}
                </div>
              )}
              {st?.mortgaged && (
                <div
                  role="img"
                  className="mortgaged-overlay pointer-events-none absolute inset-0 flex items-center justify-center"
                  aria-label={t(lang, 'board.mortgaged')}
                />
              )}
            </div>
          )
        })}

        {/* Center felt area (rows 2..10, cols 2..10) */}
        <div
          className="flex flex-col items-center justify-between gap-3 rounded-xl border border-felt/40 bg-gradient-to-br from-felt/25 via-ink to-ink-deep p-4 text-center"
          style={{ gridRow: '2 / 11', gridColumn: '2 / 11' }}
        >
          <div className="flex flex-col items-center gap-1">
            <span className="text-[11px] font-semibold uppercase tracking-[0.22em] text-gold-bright">
              ANTITRUST
            </span>
            <h2 className="text-lg font-bold text-slate-100">{pickText(game.board.name, lang)}</h2>
            {game.state.settings.freeParkingJackpot && (
              <span className="tnum rounded-full border border-gold/40 bg-ink-deep/80 px-2.5 py-0.5 text-xs font-semibold text-gold-bright">
                {t(lang, 'board.pot', { amount: formatMoney(game.state.pot, lang) })}
              </span>
            )}
          </div>

          <div className="flex flex-col items-center gap-2">
            {lastRoll ? (
              <div key={diceKey} className="flex items-center gap-3">
                <DiceFace value={lastRoll.dice[0]} rolling />
                <DiceFace value={lastRoll.dice[1]} rolling />
              </div>
            ) : (
              <div className="text-xs text-muted">
                {t(lang, 'board.goSalary', {
                  amount: formatMoney(game.state.settings.goSalary, lang),
                })}
              </div>
            )}
            {turnPlayer && (
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-200">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: turnPlayer.color }}
                />
                <span>{t(lang, 'log.turnStarted', { name: turnPlayer.name })}</span>
              </div>
            )}
          </div>

          <div className="flex max-h-40 w-full flex-col gap-1 overflow-y-auto rounded-lg border border-line/70 bg-ink-deep/80 p-2 text-left">
            {logs.length === 0 ? (
              <div className="text-[11px] text-muted">{t(lang, 'log.started')}</div>
            ) : (
              logs.slice(0, 12).map((entry) => (
                <div key={entry.id} className="fade-up text-[11px] leading-snug text-slate-300">
                  {entry.text}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Token overlay layer */}
      <div className="pointer-events-none absolute inset-1.5">
        {game.state.players.map((p) => {
          if (p.status === 'bankrupt') return null
          const stack = tokensByTile.get(p.pos) ?? []
          const idx = stack.indexOf(p.id)
          const center = tileCenter(p.pos)
          const offset = tokenOffset(Math.max(idx, 0))
          return (
            <div
              key={p.id}
              title={p.name}
              style={{
                left: `${center.x + offset.dx}%`,
                top: `${center.y + offset.dy}%`,
                backgroundColor: p.color,
              }}
              className="absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-ink-deep shadow-lg transition-all duration-300"
            />
          )
        })}
      </div>
    </div>
  )
}
