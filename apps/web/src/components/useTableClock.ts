import type { Command, Game, PlayerId } from '@antitrust/engine'
import type { ClockPayload } from '@antitrust/net'
import { type RefObject, useCallback, useEffect, useRef, useState } from 'react'
import { nextActor, openAuction } from '../game/deriveMoves'
import type { P2pRoomClient } from '../game/p2pRoom'
import {
  extendClock,
  isExpired,
  noteTimeout,
  syncClock,
  type TableClock,
  tickClock,
  topUpReturned,
} from '../game/tableClock'
import { timeoutCommandFor } from '../game/timeoutFallback'

const TICK_MS = 250
/** A laptop that slept must not wake up to an expired turn. */
const MAX_STEP_MS = 5_000

interface TableClockOptions {
  game: Game | null
  gameRef: RefObject<Game | null>
  /** This screen decides: the host of a room, or the only screen of a local match. */
  keepsTime: boolean
  isOnline: boolean
  paused: boolean
  clientRef: RefObject<P2pRoomClient | null>
  runCommand: (command: Command, meta?: { rollPower?: number }) => void
  onTimeout: () => void
}

/** The turn clock: kept here when this screen is in charge, otherwise shown as the host sends it. */
export function useTableClock(options: TableClockOptions) {
  const live = useRef(options)
  live.current = options
  const clockRef = useRef<TableClock | null>(null)
  const shownRef = useRef('')
  const [view, setView] = useState<ClockPayload | null>(null)

  const publish = useCallback(() => {
    const { isOnline, paused, clientRef } = live.current
    if (isOnline) clientRef.current?.shareClock(clockRef.current, paused)
    else setView({ clock: clockRef.current, paused, away: [] })
  }, [])

  /** From the room, on every screen. Guests keep it: one of them may have to take over. */
  const receive = useCallback((payload: ClockPayload) => {
    clockRef.current = payload.clock
    setView(payload)
  }, [])

  const extend = useCallback(
    (by: PlayerId) => {
      if (!clockRef.current || !live.current.keepsTime) return
      clockRef.current = extendClock(clockRef.current, by)
      publish()
    },
    [publish],
  )

  const welcomeBack = useCallback((player: PlayerId) => {
    if (clockRef.current) clockRef.current = topUpReturned(clockRef.current, player)
  }, [])

  const playing = options.game !== null
  useEffect(() => {
    if (playing) return
    clockRef.current = null
    setView(null)
  }, [playing])

  useEffect(() => {
    if (!playing || !options.keepsTime) return
    let last = Date.now()
    shownRef.current = ''
    const timer = window.setInterval(() => {
      const { gameRef, paused, runCommand, onTimeout, clientRef, isOnline } = live.current
      const game = gameRef.current
      if (!game) return
      const now = Date.now()
      const elapsed = Math.min(MAX_STEP_MS, now - last)
      last = now
      let clock = syncClock(clockRef.current, game)
      if (clock) clock = tickClock(clock, elapsed, paused)
      clockRef.current = clock

      if (clock && !paused && isExpired(clock)) {
        clockRef.current = noteTimeout(clock)
        onTimeout()
        const auction = openAuction(game)
        if (auction) {
          for (const player of auction.eligible) {
            if (auction.responses[player] === undefined) runCommand({ type: 'pass', player })
          }
        } else {
          const actor = nextActor(game)
          const command = actor === null ? null : timeoutCommandFor(game, actor)
          if (command) runCommand(command, command.type === 'roll' ? { rollPower: 0.6 } : undefined)
        }
      }

      const shown = clockRef.current
      const away = isOnline ? (clientRef.current?.awaySeats() ?? []) : []
      const signature = JSON.stringify([
        shown && [shown.key, Math.ceil(shown.left / 1000), shown.gifts, shown.used, shown.strikes],
        paused,
        away.map((a) => [a.player, Math.ceil(a.left / 1000)]),
      ])
      if (signature === shownRef.current) return
      shownRef.current = signature
      publish()
    }, TICK_MS)
    return () => window.clearInterval(timer)
  }, [playing, options.keepsTime, publish])

  return { view, receive, extend, welcomeBack }
}
