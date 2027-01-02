import type { PlayerId, PlayerState } from '@antitrust/engine'
import type { ClockPayload } from '@antitrust/net'
import { canExtend, EXTENSION_MS, extensionsLeft } from '../game/tableClock'
import type { Lang } from '../i18n'
import { t } from '../i18n'
import { UiIcon } from './SvgIcons'

/** Offer to give time away only once the other player is running short. */
const GIFT_BELOW_MS = 20_000

interface TurnClockPillProps {
  view: ClockPayload | null
  players: PlayerState[]
  humanIds: Set<PlayerId>
  lang: Lang
  onMoreTime: (by: PlayerId) => void
}

export function TurnClockPill({ view, players, humanIds, lang, onMoreTime }: TurnClockPillProps) {
  const clock = view?.clock
  if (!clock || clock.kind === 'hold') return null
  const seconds = Math.ceil(clock.left / 1000)
  const mine = clock.player !== null && humanIds.has(clock.player)
  const me = mine ? clock.player : ([...humanIds][0] ?? null)
  const who =
    clock.player === null
      ? t(lang, 'clock.everyone')
      : mine && humanIds.size === 1
        ? t(lang, 'clock.you')
        : (players[clock.player]?.name ?? '')
  const offer =
    me !== null &&
    players[me]?.status === 'active' &&
    canExtend(clock, me) &&
    (mine || clock.left <= GIFT_BELOW_MS)
  const add = EXTENSION_MS / 1000

  return (
    <div className={`turn-clock ${seconds <= 10 ? 'turn-clock-low' : ''}`}>
      <span
        aria-hidden="true"
        className="turn-clock-bar"
        style={{ transform: `scaleX(${clock.limit > 0 ? clock.left / clock.limit : 0})` }}
      />
      <UiIcon name="clock" className="h-4 w-4 shrink-0" />
      <span className="max-w-32 truncate">{who}</span>
      <span role="timer" className="tnum min-w-9 text-right">
        {t(lang, 'hud.timerSeconds', { s: seconds })}
      </span>
      {offer && me !== null && (
        <button type="button" onClick={() => onMoreTime(me)} className="turn-clock-more">
          {mine
            ? t(lang, 'clock.more', { s: add, n: extensionsLeft(clock, me) })
            : t(lang, 'clock.give', { s: add })}
        </button>
      )}
    </div>
  )
}
