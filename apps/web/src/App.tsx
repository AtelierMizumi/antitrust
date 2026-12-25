import type { Card, Settings } from '@antitrust/content'
import { classicMode } from '@antitrust/content'
import type { Command, Game, GameEvent, PlayerId } from '@antitrust/engine'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ActionBar } from './components/ActionBar'
import { Board } from './components/Board'
import { Lobby } from './components/Lobby'
import { AuctionModal, CardModal, DebtModal, GameOverModal, ManageModal } from './components/Modals'
import { PlayerPanel } from './components/PlayerPanel'
import { nextActor, openAuction, pendingFor } from './game/deriveMoves'
import { type LogEntry, renderEvent } from './game/eventText'
import { applyCommand, botMove, movesFor, startLocalGame } from './game/localGame'
import type { Seat } from './game/types'
import { type Lang, nextLang, t } from './i18n'

const DEFAULT_SEATS: Seat[] = [
  { kind: 'human', name: 'Bạn', difficulty: 'normal' },
  { kind: 'bot', name: 'Bot 1', difficulty: 'normal' },
  { kind: 'bot', name: 'Bot 2', difficulty: 'normal' },
  { kind: 'bot', name: 'Bot 3', difficulty: 'normal' },
]

function playBeep(muted: boolean) {
  if (muted) return
  try {
    const AudioCtx = window.AudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.frequency.value = 520
    gain.gain.value = 0.03
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + 0.05)
  } catch {
    // Audio playback is optional.
  }
}

export function App() {
  const [lang, setLang] = useState<Lang>('vi')
  const [muted, setMuted] = useState(false)
  const [seats, setSeats] = useState<Seat[]>(DEFAULT_SEATS)
  const [settings, setSettings] = useState<Settings>({ ...classicMode.settings })
  const [game, setGame] = useState<Game | null>(null)
  const [logs, setLogs] = useState<LogEntry[]>([])
  const [diceKey, setDiceKey] = useState(0)
  const [manageOpen, setManageOpen] = useState(false)
  const [activeCard, setActiveCard] = useState<Card | null>(null)
  const logSeq = useRef(0)

  const humanIds = useMemo(() => {
    const s = new Set<PlayerId>()
    seats.forEach((seat, idx) => {
      if (seat.kind === 'human') s.add(idx)
    })
    return s
  }, [seats])

  const appendEvents = useCallback(
    (nextGame: Game, events: GameEvent[]) => {
      const additions: LogEntry[] = []
      for (const ev of events) {
        logSeq.current += 1
        const rendered = renderEvent(nextGame, ev, lang)
        additions.push({ id: `e-${logSeq.current}`, ...rendered })
        if (ev.type === 'diceRolled') {
          setDiceKey((k) => k + 1)
          playBeep(muted)
        }
        if (ev.type === 'cardDrawn') {
          const found = nextGame.decks.find((c) => c.id === ev.card)
          if (found) setActiveCard(found)
        }
      }
      if (additions.length > 0) {
        setLogs((prev) => [...additions.reverse(), ...prev].slice(0, 60))
      }
    },
    [lang, muted],
  )

  const runCommand = useCallback(
    (cmd: Command) => {
      setGame((current) => {
        if (!current) return current
        const step = applyCommand(current, cmd)
        appendEvents(step.game, step.events)
        return step.game
      })
    },
    [appendEvents],
  )

  const startGame = useCallback(() => {
    const seed = Math.floor(Math.random() * 0x7fffffff)
    const { game: created } = startLocalGame(seats, settings, seed)
    logSeq.current = 0
    setLogs([])
    setActiveCard(null)
    setManageOpen(false)
    setGame(created)
  }, [seats, settings])

  // Drive bot turns automatically.
  useEffect(() => {
    if (!game || game.state.winner !== null || activeCard !== null) return
    const actor = nextActor(game)
    if (actor === null) return
    const seat = seats[actor]
    if (seat?.kind !== 'bot') return

    let cancelled = false
    const timer = window.setTimeout(async () => {
      const cmd = await botMove(game, actor, seat.difficulty)
      if (!cancelled && cmd) {
        runCommand(cmd)
      }
    }, 420)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [game, seats, activeCard, runCommand])

  const activeHuman = useMemo(() => {
    if (!game) return null
    const auction = openAuction(game)
    if (auction) {
      const pendingHuman = auction.eligible.find(
        (id) => humanIds.has(id) && auction.responses[id] === undefined,
      )
      if (pendingHuman !== undefined) return pendingHuman
    }
    const actor = nextActor(game)
    if (actor !== null && humanIds.has(actor)) return actor
    return null
  }, [game, humanIds])

  const legal = useMemo(() => {
    if (!game || activeHuman === null) return []
    return movesFor(game, activeHuman)
  }, [game, activeHuman])

  const activeAuction = game ? openAuction(game) : null
  const activeDebt = useMemo(() => {
    if (!game || activeHuman === null) return null
    const p = pendingFor(game, activeHuman)
    return p?.kind === 'debt' ? p : null
  }, [game, activeHuman])

  return (
    <div className="flex min-h-full flex-col bg-ink text-slate-100">
      <header className="flex items-center justify-between border-b border-line bg-ink-deep/90 px-4 py-3">
        <div className="flex items-center gap-3">
          <span className="text-base font-bold tracking-[0.18em] text-gold-bright">ANTITRUST</span>
          <span className="hidden text-xs text-muted sm:inline">{t(lang, 'app.tagline')}</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            className="rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-gold-bright"
          >
            {t(lang, muted ? 'app.unmute' : 'app.mute')}
          </button>
          <button
            type="button"
            onClick={() => setLang((l) => nextLang(l))}
            className="rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-semibold text-gold-bright hover:border-gold-bright"
          >
            {lang.toUpperCase()}
          </button>
          {game && (
            <button
              type="button"
              onClick={() => setGame(null)}
              className="rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-gold-bright"
            >
              {t(lang, 'gameover.back')}
            </button>
          )}
        </div>
      </header>

      <main className="flex flex-1 flex-col">
        {!game ? (
          <Lobby
            lang={lang}
            seats={seats}
            settings={settings}
            onSeatsChange={setSeats}
            onSettingsChange={setSettings}
            onStart={startGame}
          />
        ) : (
          <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 p-4 lg:flex-row lg:items-start">
            <div className="flex flex-1 flex-col gap-3">
              <Board game={game} lang={lang} logs={logs} diceKey={diceKey} />
              <ActionBar
                game={game}
                moves={legal}
                me={activeHuman}
                lang={lang}
                onCommand={runCommand}
                onOpenManage={() => setManageOpen(true)}
              />
            </div>
            <PlayerPanel game={game} lang={lang} humanIds={humanIds} />
          </div>
        )}
      </main>

      {game && manageOpen && activeHuman !== null && (
        <ManageModal
          game={game}
          player={activeHuman}
          lang={lang}
          onCommand={runCommand}
          onClose={() => setManageOpen(false)}
        />
      )}

      {game && activeAuction && activeHuman !== null && (
        <AuctionModal
          game={game}
          auction={activeAuction}
          player={activeHuman}
          lang={lang}
          onCommand={runCommand}
        />
      )}

      {game && activeDebt && (
        <DebtModal game={game} debt={activeDebt} lang={lang} onCommand={runCommand} />
      )}

      {activeCard && (
        <CardModal card={activeCard} lang={lang} onClose={() => setActiveCard(null)} />
      )}

      {game && game.state.winner !== null && (
        <GameOverModal
          game={game}
          lang={lang}
          onPlayAgain={startGame}
          onBackToLobby={() => setGame(null)}
        />
      )}
    </div>
  )
}
