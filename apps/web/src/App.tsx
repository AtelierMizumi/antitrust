import type { Card, Settings } from '@antitrust/content'
import { classicBoard, classicMode } from '@antitrust/content'
import type { Command, Game, GameEvent, PlayerId, Step, TileIndex } from '@antitrust/engine'
import { IllegalMoveError } from '@antitrust/engine'
import type { LobbyActivityPayload, LobbyEmoteKind, WarmupScore } from '@antitrust/net'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ActionBar } from './components/ActionBar'
import { ActiveRulesModal } from './components/ActiveRulesModal'
import type { MoveAnimation } from './components/Board'
import { CardPeelModal } from './components/CardPeelModal'
import { ChatDrawer, type ChatEntry } from './components/ChatDrawer'
import { DeedPopover } from './components/DeedPopover'
import { HistoryDrawer } from './components/HistoryDrawer'
import { LandingDeed } from './components/LandingDeed'
import { LiveAuctionFloor, type LiveSale, SALE_HOLD_MS } from './components/LiveAuctionFloor'
import { Lobby, type LobbyMode } from './components/Lobby'
import type { SeatEmoteBurst, WarmupRollSnapshot } from './components/LobbyLounge'
import {
  AuctionModal,
  AuctionResultModal,
  type AuctionSummary,
  DebtModal,
  GameOverModal,
  ManageModal,
  PlayerAssetsModal,
} from './components/Modals'
import { SceneSwitcher } from './components/SceneSwitcher'
import { PawnSvg, UiIcon, type UiIconName } from './components/SvgIcons'
import { TableSeats } from './components/TableSeats'
import { TradeComposeModal, TradeIncomingModal } from './components/TradeModal'
import { usePresence } from './components/usePresence'
import { useTableInsets } from './components/useTableInsets'
import { AmbienceController } from './game/ambience'
import { type CashDelta, extractCashDeltas } from './game/cashDeltas'
import {
  type ChoreographyStep,
  DICE_READ_BEAT_MS,
  moveCue,
  planChoreography,
} from './game/choreography'
import { nextActor, openAuction, openTrade, pendingFor } from './game/deriveMoves'
import { type EnvironmentId, loadSavedEnvironment, saveEnvironment } from './game/environments'
import { auctionResponses, type LogEntry, renderBidReveal, renderEvent } from './game/eventText'
import { copyInvite } from './game/invite'
import {
  auctionClockKey,
  HAMMER_GRACE_MS,
  hammerFor,
  type LiveAuction,
  openLiveAuction,
  planBotBid,
} from './game/liveAuction'
import {
  pickBotChatReply,
  pickBotInteractReply,
  recordDiceRoll,
  rollWarmupDice,
} from './game/lobbyLounge'
import { applyCommand, botMove, movesFor, startLocalGame } from './game/localGame'
import { createMatchStats, type MatchStats, recordMatchEvents } from './game/matchStats'
import { formatMoney } from './game/money'
import { P2pRoomClient, type P2pRoomSnapshot, parseRoomCodeFromSearch } from './game/p2pRoom'
import { previewGame } from './game/previewGame'
import {
  extractReactions,
  pickHeadlineIndex,
  type ReactionKind,
  type SeatReaction,
} from './game/reactions'
import { countCustomizedRules } from './game/rulesSummary'
import { playSound, soundForEvents } from './game/sound'
import { timeoutCommandFor } from './game/timeoutFallback'
import { armTurnClock, type TurnClock, tickTurnClock } from './game/turnClock'
import type { BotDifficulty, Seat } from './game/types'
import { type Lang, nextLang, pickText, t } from './i18n'
import type { DiceRollInput } from './scene/TabletopEngine'

const LazyTabletopCanvas = lazy(() =>
  import('./components/TabletopCanvas').then((m) => ({ default: m.TabletopCanvas })),
)

const QUICK_HUD_REACTIONS: Array<{
  kind: ReactionKind
  icon: UiIconName
  labelKey: 'reaction.wave' | 'reaction.celebrate' | 'reaction.ouch' | 'reaction.gg'
}> = [
  { kind: 'wave', icon: 'users', labelKey: 'reaction.wave' },
  { kind: 'celebrate', icon: 'cash', labelKey: 'reaction.celebrate' },
  { kind: 'ouch', icon: 'pay', labelKey: 'reaction.ouch' },
  { kind: 'gg', icon: 'win', labelKey: 'reaction.gg' },
]

function syncRoomQuery(code: string | null): void {
  if (typeof window === 'undefined') return
  const url = new URL(window.location.href)
  if (code) {
    url.searchParams.set('room', code.toUpperCase())
  } else {
    url.searchParams.delete('room')
  }
  window.history.replaceState(null, '', url.pathname + url.search + url.hash)
}

const DEFAULT_SEATS: Seat[] = [
  { kind: 'human', name: 'Bạn', difficulty: 'normal', token: 'crown', color: '#DC2626' },
  { kind: 'bot', name: 'Bot 1', difficulty: 'normal', token: 'rocket', color: '#2563EB' },
  { kind: 'bot', name: 'Bot 2', difficulty: 'normal', token: 'lantern', color: '#D97706' },
  { kind: 'bot', name: 'Bot 3', difficulty: 'normal', token: 'ship', color: '#15803D' },
]

export function App() {
  const initialRoomCode = useMemo(() => parseRoomCodeFromSearch(window.location.search), [])
  const [lang, setLang] = useState<Lang>('vi')
  const [muted, setMuted] = useState(false)
  const [ambienceOn, setAmbienceOn] = useState(true)
  const [environment, setEnvironment] = useState<EnvironmentId>(() => loadSavedEnvironment())
  const [lobbyMode, setLobbyMode] = useState<LobbyMode>(initialRoomCode ? 'online' : 'local')
  const [boardId, setBoardId] = useState<string>(classicBoard.id)
  const [modeId, setModeId] = useState<string>(classicMode.id)
  const [seats, setSeats] = useState<Seat[]>(DEFAULT_SEATS)
  const [settings, setSettings] = useState<Settings>({ ...classicMode.settings })
  const [matchStats, setMatchStats] = useState<MatchStats>(() => createMatchStats([]))
  const [rematchVoters, setRematchVoters] = useState<Set<string>>(() => new Set())
  const [shuffleRematch, setShuffleRematch] = useState(false)
  const [game, setGame] = useState<Game | null>(null)
  const [stagedGame, setStagedGame] = useState<Game | null>(null)
  const [choreoBusyKind, setChoreoBusyKind] = useState<'dice' | 'move' | 'card' | null>(null)
  const [endReason, setEndReason] = useState<
    'lastStanding' | 'turnLimit' | 'bankruptcyLimit' | 'monopolyWin'
  >('lastStanding')
  const [logs, setLogs] = useState<LogEntry[]>([])
  const [banner, setBanner] = useState<LogEntry | null>(null)
  const [migrationNotice, setMigrationNotice] = useState<string | null>(null)
  const [reactions, setReactions] = useState<SeatReaction[]>([])
  const [cashDeltas, setCashDeltas] = useState<CashDelta[]>([])
  const [turnSecondsLeft, setTurnSecondsLeft] = useState<number | null>(null)
  const [chatMessages, setChatMessages] = useState<ChatEntry[]>([])
  const [chatUnread, setChatUnread] = useState(0)
  const [chatOpen, setChatOpen] = useState(false)
  const [readyPeers, setReadyPeers] = useState<Set<string>>(() => new Set())
  const [warmupScores, setWarmupScores] = useState<WarmupScore[]>([])
  const [lastWarmupRoll, setLastWarmupRoll] = useState<WarmupRollSnapshot | null>(null)
  const [seatBursts, setSeatBursts] = useState<Record<string, SeatEmoteBurst>>({})
  const [copiedCode, setCopiedCode] = useState(false)
  const [p2pSnap, setP2pSnap] = useState<P2pRoomSnapshot | null>(null)
  const [diceKey, setDiceKey] = useState(0)
  const [diceRoll, setDiceRoll] = useState<DiceRollInput | null>(null)
  const [rollChargePower, setRollChargePower] = useState(0)
  const [lastMoved, setLastMoved] = useState<MoveAnimation | null>(null)
  const [manageOpen, setManageOpen] = useState(false)
  const [tradeOpen, setTradeOpen] = useState(false)
  const [tradeTargetId, setTradeTargetId] = useState<PlayerId | null>(null)
  const [tradeInitialTiles, setTradeInitialTiles] = useState<TileIndex[]>([])
  const [historyOpen, setHistoryOpen] = useState(false)
  const [rulesOpen, setRulesOpen] = useState(false)
  const [selectedTile, setSelectedTile] = useState<TileIndex | null>(null)
  const [activeCard, setActiveCard] = useState<Card | null>(null)
  const [auctionSummary, setAuctionSummary] = useState<AuctionSummary | null>(null)
  const [liveSale, setLiveSale] = useState<LiveSale | null>(null)
  const [inspectedPlayer, setInspectedPlayer] = useState<PlayerId | null>(null)
  const logSeq = useRef(0)
  const chatSeq = useRef(0)
  const reactionSeq = useRef(0)
  const cashDeltaSeq = useRef(0)
  const warmupSeq = useRef(0)
  const burstSeq = useRef(0)
  const moveSeq = useRef(0)
  const rollSeq = useRef(0)
  const pendingRollPower = useRef(0.6)
  const reactionTimers = useRef<number[]>([])
  const loungeTimers = useRef<number[]>([])
  const ambienceRef = useRef<AmbienceController | null>(null)
  const p2pRef = useRef<P2pRoomClient | null>(null)
  const chatOpenRef = useRef(chatOpen)
  const gameActiveRef = useRef(false)
  const gameRef = useRef<Game | null>(null)
  const humanIdsRef = useRef<Set<PlayerId>>(new Set())
  const choreoRef = useRef<{
    timer: number | null
    steps: ChoreographyStep[]
    index: number
    prevGame: Game
    nextGame: Game
    targetSeq: number
    pendingRevealEvents: GameEvent[] | null
  } | null>(null)
  const langRef = useRef<Lang>(lang)
  const mutedRef = useRef(muted)
  const warmupScoresRef = useRef<WarmupScore[]>(warmupScores)
  const myPlayerIdRef = useRef<PlayerId | null>(null)
  const lobbyModeRef = useRef<LobbyMode>(lobbyMode)
  const p2pRoomActiveRef = useRef(false)
  const isHostRef = useRef(false)
  const appendEventsRef = useRef<(prevGame: Game, nextGame: Game, events: GameEvent[]) => void>(
    () => {},
  )
  const runChoreoStepRef = useRef<(index: number) => void>(() => {})

  chatOpenRef.current = chatOpen
  gameActiveRef.current = game !== null
  gameRef.current = game
  langRef.current = lang
  mutedRef.current = muted
  warmupScoresRef.current = warmupScores
  lobbyModeRef.current = lobbyMode
  myPlayerIdRef.current = p2pSnap?.myPlayerId ?? null
  isHostRef.current = Boolean(p2pSnap?.isHost)
  p2pRoomActiveRef.current = Boolean(
    lobbyMode === 'online' && p2pSnap && p2pSnap.roomCode !== '' && p2pSnap.status !== 'idle',
  )

  const isOnline = lobbyMode === 'online' && p2pSnap !== null && p2pSnap.roomCode !== ''

  const pushTimedReactions = useCallback((items: SeatReaction[]) => {
    if (items.length === 0) return
    setReactions((prev) => [...prev, ...items])
    const ids = new Set(items.map((r) => r.id))
    const timerId = window.setTimeout(() => {
      setReactions((prev) => prev.filter((r) => !ids.has(r.id)))
    }, 2500)
    reactionTimers.current.push(timerId)
  }, [])

  const pushTimedCashDeltas = useCallback((items: CashDelta[]) => {
    if (items.length === 0) return
    setCashDeltas((prev) => [
      ...prev.filter((p) => !items.some((i) => i.player === p.player)),
      ...items,
    ])
    const ids = new Set(items.map((d) => d.id))
    const timerId = window.setTimeout(() => {
      setCashDeltas((prev) => prev.filter((d) => !ids.has(d.id)))
    }, 1850)
    reactionTimers.current.push(timerId)
  }, [])

  useEffect(() => {
    if (!ambienceRef.current) {
      ambienceRef.current = new AmbienceController()
    }
    ambienceRef.current.sync(ambienceOn, muted, environment)
  }, [ambienceOn, muted, environment])

  const clearLoungeState = useCallback(() => {
    for (const id of loungeTimers.current) window.clearTimeout(id)
    loungeTimers.current = []
    setReadyPeers(new Set())
    setWarmupScores([])
    setLastWarmupRoll(null)
    setSeatBursts({})
    warmupScoresRef.current = []
  }, [])

  const appendChatMessage = useCallback((from: string, text: string, ts: number = Date.now()) => {
    chatSeq.current += 1
    setChatMessages((prev) =>
      [
        ...prev,
        {
          id: `c-${chatSeq.current}`,
          from,
          text,
          ts,
        },
      ].slice(-120),
    )
    if (gameActiveRef.current && !chatOpenRef.current) {
      setChatUnread((n) => n + 1)
    }
  }, [])

  const triggerSeatBurst = useCallback(
    (targetKey: string, fromName: string, emote: LobbyEmoteKind) => {
      burstSeq.current += 1
      const burstId = `b-${burstSeq.current}`
      setSeatBursts((prev) => ({
        ...prev,
        [targetKey]: { id: burstId, fromName, emote },
      }))
      const timerId = window.setTimeout(() => {
        setSeatBursts((prev) => {
          if (prev[targetKey]?.id !== burstId) return prev
          const next = { ...prev }
          delete next[targetKey]
          return next
        })
      }, 2600)
      loungeTimers.current.push(timerId)
    },
    [],
  )

  const applyWarmupRoll = useCallback((actorKey: string, name: string, dice: [number, number]) => {
    const rolled = recordDiceRoll(warmupScoresRef.current, actorKey, name, dice)
    warmupScoresRef.current = rolled.scores
    setWarmupScores(rolled.scores)
    warmupSeq.current += 1
    setLastWarmupRoll({
      seq: warmupSeq.current,
      actorKey,
      name,
      dice,
      outcome: rolled.outcome,
    })
    playSound(
      rolled.outcome.isBoxcars || rolled.outcome.isNewRecord ? 'set' : 'dice',
      mutedRef.current,
    )
  }, [])

  const handleLobbyActivity = useCallback(
    (payload: LobbyActivityPayload) => {
      const curLang = langRef.current
      if (payload.kind === 'sync') {
        setReadyPeers(new Set(payload.readyPeers))
        warmupScoresRef.current = payload.diceScores
        setWarmupScores(payload.diceScores)
        if (!isHostRef.current && payload.settings) {
          setSettings(payload.settings)
          if (payload.modeId) setModeId(payload.modeId)
          if (payload.boardId) setBoardId(payload.boardId)
        }
        return
      }
      if (payload.kind === 'rules') {
        if (!isHostRef.current) {
          setSettings(payload.settings)
          setModeId(payload.modeId)
          if (payload.boardId) setBoardId(payload.boardId)
        }
        return
      }
      if (payload.kind === 'rematchVote') {
        const key = payload.fromPeerId ?? payload.fromName
        if (!key) return
        setRematchVoters((prev) => {
          const next = new Set(prev)
          next.add(key)
          return next
        })
        playSound('click', mutedRef.current)
        return
      }
      if (payload.kind === 'ready') {
        const peerId = payload.fromPeerId
        if (!peerId) return
        setReadyPeers((prev) => {
          const next = new Set(prev)
          if (payload.ready) next.add(peerId)
          else next.delete(peerId)
          return next
        })
        playSound('click', mutedRef.current)
        return
      }
      if (payload.kind === 'interact') {
        if (payload.targetKey === 'room') {
          const label =
            payload.emote === 'cheers'
              ? t(curLang, 'emote.roomCheers', { from: payload.fromName })
              : payload.emote === 'wave'
                ? t(curLang, 'emote.roomWave', { from: payload.fromName })
                : t(curLang, `emote.action_${payload.emote}` as 'emote.action_cheers', {
                    from: payload.fromName,
                    to: t(curLang, 'panel.players'),
                  })
          appendChatMessage(payload.fromName, label, payload.ts)
          playSound(
            payload.emote === 'cheers' || payload.emote === 'applause' ? 'cheer' : 'click',
            mutedRef.current,
          )
          if (payload.fromPeerId) {
            triggerSeatBurst(payload.fromPeerId, payload.fromName, payload.emote)
          }
          return
        }
        triggerSeatBurst(payload.targetKey, payload.fromName, payload.emote)
        playSound(
          payload.emote === 'cheers' || payload.emote === 'applause' ? 'cheer' : 'click',
          mutedRef.current,
        )
        appendChatMessage(
          payload.fromName,
          t(curLang, `emote.action_${payload.emote}` as 'emote.action_cheers', {
            from: payload.fromName,
            to: payload.targetName,
          }),
          payload.ts,
        )
        return
      }
      if (payload.kind === 'diceRoll') {
        applyWarmupRoll(payload.fromPeerId ?? payload.fromName, payload.fromName, payload.dice)
      }
    },
    [appendChatMessage, applyWarmupRoll, triggerSeatBurst],
  )

  useEffect(() => {
    return () => {
      if (choreoRef.current?.timer !== null && choreoRef.current?.timer !== undefined) {
        window.clearTimeout(choreoRef.current.timer)
      }
      choreoRef.current = null
      for (const id of reactionTimers.current) window.clearTimeout(id)
      reactionTimers.current = []
      for (const id of loungeTimers.current) window.clearTimeout(id)
      loungeTimers.current = []
      ambienceRef.current?.dispose()
      ambienceRef.current = null
      p2pRef.current?.destroy()
      p2pRef.current = null
    }
  }, [])

  const humanIds = useMemo(() => {
    const s = new Set<PlayerId>()
    if (isOnline && p2pSnap) {
      if (p2pSnap.myPlayerId !== null) s.add(p2pSnap.myPlayerId)
      return s
    }
    seats.forEach((seat, idx) => {
      if (seat.kind === 'human') s.add(idx)
    })
    return s
  }, [isOnline, p2pSnap, seats])
  humanIdsRef.current = humanIds

  const resetMatchUiState = useCallback(() => {
    if (choreoRef.current?.timer !== null && choreoRef.current?.timer !== undefined) {
      window.clearTimeout(choreoRef.current.timer)
    }
    choreoRef.current = null
    setStagedGame(null)
    setChoreoBusyKind(null)
    for (const id of reactionTimers.current) window.clearTimeout(id)
    reactionTimers.current = []
    logSeq.current = 0
    setRematchVoters(new Set())
    setLogs([])
    setBanner(null)
    setMigrationNotice(null)
    setReactions([])
    setCashDeltas([])
    setEndReason('lastStanding')
    setTurnSecondsLeft(null)
    setLastMoved(null)
    setDiceRoll(null)
    setRollChargePower(0)
    setActiveCard(null)
    setAuctionSummary(null)
    setLiveSale(null)
    setInspectedPlayer(null)
    setManageOpen(false)
    setTradeOpen(false)
    setTradeTargetId(null)
    setTradeInitialTiles([])
    setHistoryOpen(false)
    setSelectedTile(null)
  }, [])

  const flatBoard = useRef(false)
  const handleFlatBoard = useCallback(() => {
    flatBoard.current = true
  }, [])

  const emitEventSlice = useCallback(
    (prevGame: Game, nextGame: Game, sliceEvents: GameEvent[], opts?: { skipSfx?: boolean }) => {
      if (sliceEvents.length === 0) return
      const curLang = langRef.current
      const additions: LogEntry[] = []
      const byIndex: Array<LogEntry | null> = []

      const reveal = auctionResponses(prevGame, sliceEvents)
      const lastBid = sliceEvents.findLastIndex((e) => e.type === 'bid')

      for (const [i, ev] of sliceEvents.entries()) {
        logSeq.current += 1
        const rendered = renderEvent(nextGame, ev, curLang)
        if (rendered.text === '') {
          byIndex.push(null)
        } else {
          const entry: LogEntry = { id: `e-${logSeq.current}`, ...rendered }
          additions.push(entry)
          byIndex.push(entry)
        }
        if (reveal && i === lastBid) {
          logSeq.current += 1
          additions.push({
            id: `e-${logSeq.current}`,
            ...renderBidReveal(nextGame, reveal, curLang),
          })
        }
      }

      if (additions.length > 0) {
        setLogs((prev) => [...additions.reverse(), ...prev].slice(0, 80))
      }

      const headlineIdx = pickHeadlineIndex(sliceEvents)
      if (headlineIdx >= 0) {
        const picked = byIndex[headlineIdx]
        if (picked) setBanner(picked)
      }

      const newReactions = extractReactions(sliceEvents, reactionSeq.current)
      if (newReactions.length > 0) {
        reactionSeq.current += newReactions.length
        pushTimedReactions(newReactions)
      }

      const newDeltas = extractCashDeltas(sliceEvents, cashDeltaSeq.current)
      if (newDeltas.length > 0) {
        cashDeltaSeq.current += newDeltas.length
        pushTimedCashDeltas(newDeltas)
      }

      for (const ev of sliceEvents) {
        if (ev.type === 'gameEnded') {
          setEndReason(ev.reason)
        }
        if (ev.type === 'auctionEnded') {
          const floor = openLiveAuction(prevGame)
          if (floor) {
            const won = sliceEvents.find((e2) => e2.type === 'auctionWon')
            const price = won?.type === 'auctionWon' ? won.amount : 0
            setLiveSale({
              auction: { ...floor, highBid: price, leader: ev.winner },
              winner: ev.winner,
              price,
            })
          }
          if (reveal) {
            const wonEv = sliceEvents.find((e2) => e2.type === 'auctionWon')
            logSeq.current += 1
            setAuctionSummary({
              id: `ar-${logSeq.current}`,
              tile: ev.tile,
              winner: ev.winner,
              winningBid: wonEv && wonEv.type === 'auctionWon' ? wonEv.amount : 0,
              responses: reveal.responses,
            })
          }
        }
      }

      if (!opts?.skipSfx) {
        // The 3D table voices jail itself, when the cover actually lands or lifts.
        const heard = flatBoard.current
          ? sliceEvents
          : sliceEvents.filter((e) => e.type !== 'jailed' && e.type !== 'jailReleased')
        const sfx = soundForEvents(heard, nextGame.state.settings.auctionStyle)
        if (sfx) playSound(sfx, mutedRef.current)
      }
    },
    [pushTimedReactions, pushTimedCashDeltas],
  )

  const flushChoreography = useCallback(() => {
    const active = choreoRef.current
    if (!active) return
    if (active.timer !== null) {
      window.clearTimeout(active.timer)
    }
    const remainingEvents: GameEvent[] = []
    if (active.pendingRevealEvents) {
      remainingEvents.push(...active.pendingRevealEvents)
    }
    for (let i = active.index + 1; i < active.steps.length; i += 1) {
      const s = active.steps[i]
      if (!s) continue
      if (s.kind === 'card') {
        remainingEvents.push(...s.revealEvents)
      } else {
        remainingEvents.push(...s.events)
      }
    }
    choreoRef.current = null
    setStagedGame(null)
    setChoreoBusyKind(null)
    setActiveCard(null)
    if (remainingEvents.length > 0) {
      emitEventSlice(active.prevGame, active.nextGame, remainingEvents, { skipSfx: true })
    }
  }, [emitEventSlice])

  const runChoreoStep = useCallback(
    (index: number) => {
      const active = choreoRef.current
      if (!active) return
      const step = active.steps[index]
      if (!step) {
        choreoRef.current = null
        setStagedGame(null)
        setChoreoBusyKind(null)
        return
      }
      active.index = index
      active.timer = null
      active.pendingRevealEvents = null

      if (step.kind === 'commit') {
        choreoRef.current = null
        setStagedGame(null)
        setChoreoBusyKind(null)
        emitEventSlice(active.prevGame, active.nextGame, step.events)
        return
      }

      setStagedGame(step.displayGame)

      if (step.kind === 'dice') {
        setChoreoBusyKind('dice')
        setDiceKey((k) => k + 1)
        rollSeq.current += 1
        setDiceRoll({
          values: step.diceRoll.values,
          power: step.diceRoll.power,
          seq: rollSeq.current,
        })
        if (flatBoard.current) playSound('dice', mutedRef.current)
        // The log must not give the result away while the dice are still tumbling.
        active.pendingRevealEvents = step.events
        active.timer = window.setTimeout(
          () => {
            active.pendingRevealEvents = null
            emitEventSlice(active.prevGame, active.nextGame, step.events, { skipSfx: true })
            active.timer = window.setTimeout(
              () => runChoreoStepRef.current(index + 1),
              DICE_READ_BEAT_MS,
            )
          },
          Math.max(0, step.waitMs - DICE_READ_BEAT_MS),
        )
        return
      } else if (step.kind === 'move') {
        setChoreoBusyKind('move')
        moveSeq.current += 1
        setLastMoved({
          player: step.move.player,
          from: step.move.from,
          to: step.move.to,
          direct: step.move.direct,
          ...moveCue(step.events),
          seq: moveSeq.current,
        })
        // In 3D every step, salary and landing is heard from the pawn itself.
        emitEventSlice(active.prevGame, active.nextGame, step.events, {
          skipSfx: !flatBoard.current,
        })
      } else if (step.kind === 'card') {
        setChoreoBusyKind('card')
        if (step.gate === 'cardPeel') {
          active.pendingRevealEvents = step.revealEvents
          setActiveCard(step.card)
          return
        }
        emitEventSlice(active.prevGame, active.nextGame, step.revealEvents)
      }

      if (step.waitMs <= 0) {
        runChoreoStepRef.current(index + 1)
        return
      }
      active.timer = window.setTimeout(() => {
        runChoreoStepRef.current(index + 1)
      }, step.waitMs)
    },
    [emitEventSlice],
  )
  runChoreoStepRef.current = runChoreoStep

  const handleCloseActiveCard = useCallback(() => {
    setActiveCard(null)
    const active = choreoRef.current
    if (active?.steps[active.index]?.kind !== 'card') return
    const reveal = active.pendingRevealEvents
    active.pendingRevealEvents = null
    if (reveal && reveal.length > 0) {
      emitEventSlice(active.prevGame, active.nextGame, reveal, { skipSfx: true })
    }
    runChoreoStepRef.current(active.index + 1)
  }, [emitEventSlice])

  const appendEvents = useCallback(
    (prevGame: Game, nextGame: Game, events: GameEvent[]) => {
      if (choreoRef.current) {
        flushChoreography()
      }
      const localHumanIds =
        p2pRoomActiveRef.current && myPlayerIdRef.current !== null
          ? new Set([myPlayerIdRef.current])
          : humanIdsRef.current
      const reducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      const rollPower = pendingRollPower.current
      pendingRollPower.current = 0.6

      const plan = planChoreography(prevGame, nextGame, events, {
        localHumanIds,
        rollPower,
        reducedMotion,
      })

      if (plan.instant) {
        const onlyStep = plan.steps[0]
        if (onlyStep && onlyStep.kind === 'commit') {
          emitEventSlice(prevGame, nextGame, onlyStep.events)
        }
        return
      }

      choreoRef.current = {
        timer: null,
        steps: plan.steps,
        index: -1,
        prevGame,
        nextGame,
        targetSeq: nextGame.state.seq,
        pendingRevealEvents: null,
      }
      runChoreoStep(0)
    },
    [emitEventSlice, flushChoreography, runChoreoStep],
  )

  appendEventsRef.current = appendEvents

  const ensureP2pClient = useCallback((): P2pRoomClient => {
    if (p2pRef.current) return p2pRef.current
    const client = new P2pRoomClient({
      onSnapshot: (snap) => {
        isHostRef.current = snap.isHost
        setP2pSnap(snap)
        const present = new Set(
          snap.seats.map((s) => s.peerId).filter((id): id is string => id !== null),
        )
        setReadyPeers((prev) => {
          let changed = false
          const next = new Set<string>()
          for (const id of prev) {
            if (present.has(id)) next.add(id)
            else changed = true
          }
          return changed ? next : prev
        })
      },
      onGameState: (nextGame) => {
        if (choreoRef.current && choreoRef.current.targetSeq !== nextGame.state.seq) {
          flushChoreography()
        }
        gameRef.current = nextGame
        setGame((prev) => {
          if (!prev || nextGame.state.seq < prev.state.seq) {
            resetMatchUiState()
            setMatchStats(createMatchStats(nextGame.state.players.map((p) => p.id)))
            setRematchVoters(new Set())
          }
          return nextGame
        })
      },
      onReturnToLobby: () => {
        setGame(null)
        resetMatchUiState()
      },
      onHostMigrated: (newHostName, isMe) => {
        setMigrationNotice(
          isMe
            ? t(lang, 'p2p.hostMigratedMe')
            : t(lang, 'p2p.hostMigratedOther', { name: newHostName }),
        )
        const timerId = window.setTimeout(() => setMigrationNotice(null), 4500)
        reactionTimers.current.push(timerId)
      },
      onPeerReplacedByBot: (name) => {
        setMigrationNotice(t(lang, 'p2p.peerReplacedByBot', { name }))
        const timerId = window.setTimeout(() => setMigrationNotice(null), 4500)
        reactionTimers.current.push(timerId)
      },
      onPeerReclaimed: (name) => {
        setMigrationNotice(t(lang, 'p2p.peerReclaimed', { name }))
        const timerId = window.setTimeout(() => setMigrationNotice(null), 4000)
        reactionTimers.current.push(timerId)
      },
      onEvents: (events, prevGame, nextGame) => {
        setMatchStats((prev) => recordMatchEvents(prev, events))
        if (prevGame) {
          appendEventsRef.current(prevGame, nextGame, events)
        }
      },
      onChat: (payload) => {
        appendChatMessage(payload.from ?? 'Player', payload.text, payload.ts)
      },
      onReaction: (payload) => {
        if (payload.playerId === null) return
        reactionSeq.current += 1
        pushTimedReactions([
          {
            id: `r-net-${reactionSeq.current}`,
            player: payload.playerId,
            kind: payload.kind,
          },
        ])
      },
      onLobbyActivity: (payload) => {
        handleLobbyActivity(payload)
      },
    })
    p2pRef.current = client
    return client
  }, [
    flushChoreography,
    resetMatchUiState,
    pushTimedReactions,
    lang,
    appendChatMessage,
    handleLobbyActivity,
  ])

  // Sync host bot configuration whenever seats change in lobby
  useEffect(() => {
    if (lobbyMode === 'online' && p2pSnap?.isHost && p2pRef.current) {
      p2pRef.current.setBotConfig(seats)
    }
  }, [lobbyMode, p2pSnap?.isHost, seats])

  // Sync host rules configuration live to lobby guests
  useEffect(() => {
    if (lobbyMode === 'online' && p2pSnap?.isHost && p2pRef.current) {
      p2pRef.current.setLobbyRules(modeId, settings, boardId)
    }
  }, [lobbyMode, p2pSnap?.isHost, modeId, settings, boardId])

  const handleModeChange = useCallback(
    (nextMode: LobbyMode) => {
      if (nextMode === 'local' && p2pRef.current) {
        p2pRef.current.leaveRoom()
        syncRoomQuery(null)
      }
      setChatMessages([])
      setChatUnread(0)
      clearLoungeState()
      setLobbyMode(nextMode)
    },
    [clearLoungeState],
  )

  const handleCreateRoom = useCallback(
    (name: string) => {
      const client = ensureP2pClient()
      setChatMessages([])
      setChatUnread(0)
      clearLoungeState()
      client.setBotConfig(seats)
      client.setLobbyRules(modeId, settings, boardId)
      void client.createRoom(name).then((code) => {
        syncRoomQuery(code)
      })
    },
    [ensureP2pClient, seats, modeId, settings, boardId, clearLoungeState],
  )

  const handleJoinRoom = useCallback(
    (name: string, code: string) => {
      const client = ensureP2pClient()
      setChatMessages([])
      setChatUnread(0)
      clearLoungeState()
      void client.joinRoom(name, code).then((ok) => {
        if (ok) syncRoomQuery(code)
      })
    },
    [ensureP2pClient, clearLoungeState],
  )

  const handleLeaveRoom = useCallback(() => {
    p2pRef.current?.leaveRoom()
    syncRoomQuery(null)
    setGame(null)
    setChatMessages([])
    setChatUnread(0)
    setChatOpen(false)
    clearLoungeState()
    resetMatchUiState()
  }, [resetMatchUiState, clearLoungeState])

  const handleKickPeer = useCallback((peerId: string) => {
    p2pRef.current?.kickPeer(peerId)
  }, [])

  const scheduleLocalBotChatReply = useCallback(
    (userText: string) => {
      const bots = seats.filter((s) => s.kind === 'bot')
      if (bots.length === 0) return
      const chosen = bots[Math.floor(Math.random() * bots.length)]
      if (!chosen) return
      const delay = 700 + Math.floor(Math.random() * 280)
      const timerId = window.setTimeout(() => {
        if (gameActiveRef.current) return
        appendChatMessage(chosen.name, pickBotChatReply(langRef.current, userText))
        playSound('click', mutedRef.current)
      }, delay)
      loungeTimers.current.push(timerId)
    },
    [seats, appendChatMessage],
  )

  const scheduleLocalBotsRoll = useCallback(
    (maxBots = 2, baseDelay = 900) => {
      const botEntries = seats
        .map((seat, idx) => ({ seat, idx }))
        .filter((e) => e.seat.kind === 'bot')
      if (botEntries.length === 0) return
      const shuffled = [...botEntries].sort(() => Math.random() - 0.5)
      const picked = shuffled.slice(0, Math.min(maxBots, shuffled.length))
      picked.forEach((entry, i) => {
        const delay = baseDelay + i * 420 + Math.floor(Math.random() * 200)
        const timerId = window.setTimeout(() => {
          if (gameActiveRef.current) return
          applyWarmupRoll(`local-${entry.idx}`, entry.seat.name, rollWarmupDice())
        }, delay)
        loungeTimers.current.push(timerId)
      })
    },
    [seats, applyWarmupRoll],
  )

  const handleSendChat = useCallback(
    (text: string) => {
      if (p2pRoomActiveRef.current && p2pRef.current) {
        p2pRef.current.sendChat(text)
        return
      }
      const clean = text.trim()
      if (!clean) return
      const myName = seats[0]?.name.trim() || t(langRef.current, 'lobby.namePlaceholder')
      appendChatMessage(myName, clean)
      playSound('click', mutedRef.current)
      scheduleLocalBotChatReply(clean)
    },
    [seats, appendChatMessage, scheduleLocalBotChatReply],
  )

  const handleToggleReady = useCallback(() => {
    if (!p2pRoomActiveRef.current || !p2pRef.current || !p2pSnap?.peerId) return
    const currentlyReady = readyPeers.has(p2pSnap.peerId)
    p2pRef.current.setLobbyReady(!currentlyReady)
  }, [p2pSnap?.peerId, readyPeers])

  const handleInteractSeat = useCallback(
    (targetKey: string, targetName: string, emote: LobbyEmoteKind) => {
      if (p2pRoomActiveRef.current && p2pRef.current) {
        p2pRef.current.sendLobbyInteract(targetKey, targetName, emote)
        return
      }
      const myName = seats[0]?.name.trim() || t(langRef.current, 'lobby.namePlaceholder')
      triggerSeatBurst(targetKey, myName, emote)
      playSound(emote === 'cheers' || emote === 'applause' ? 'cheer' : 'click', mutedRef.current)
      appendChatMessage(
        myName,
        t(langRef.current, `emote.action_${emote}` as 'emote.action_cheers', {
          from: myName,
          to: targetName,
        }),
      )
      const match = /^local-(\d+)$/.exec(targetKey)
      const targetIdx = match ? Number.parseInt(match[1] ?? '-1', 10) : -1
      const targetSeat = targetIdx >= 0 ? seats[targetIdx] : undefined
      if (targetSeat?.kind === 'bot') {
        const timerId = window.setTimeout(() => {
          if (gameActiveRef.current) return
          const reply = pickBotInteractReply(langRef.current, emote)
          triggerSeatBurst('local-0', targetSeat.name, reply.emote)
          appendChatMessage(targetSeat.name, reply.text)
          playSound(
            reply.emote === 'cheers' || reply.emote === 'applause' ? 'cheer' : 'click',
            mutedRef.current,
          )
        }, 850)
        loungeTimers.current.push(timerId)
      }
    },
    [seats, triggerSeatBurst, appendChatMessage],
  )

  const handleRollWarmupDice = useCallback(() => {
    if (p2pRoomActiveRef.current && p2pRef.current) {
      p2pRef.current.rollLobbyDice()
      return
    }
    const myName = seats[0]?.name.trim() || t(langRef.current, 'lobby.namePlaceholder')
    applyWarmupRoll('local-0', myName, rollWarmupDice())
    scheduleLocalBotsRoll(Math.random() < 0.5 ? 1 : 2, 920)
  }, [seats, applyWarmupRoll, scheduleLocalBotsRoll])

  const handleBotRollWarmup = useCallback(() => {
    scheduleLocalBotsRoll(2, 160)
  }, [scheduleLocalBotsRoll])

  const handleSelectMyAppearance = useCallback((token: string, color: string) => {
    p2pRef.current?.setLobbyAppearance(token, color)
  }, [])

  const handleQuickEmoteAll = useCallback(
    (emote: LobbyEmoteKind) => {
      if (p2pRoomActiveRef.current && p2pRef.current) {
        p2pRef.current.sendLobbyInteract('room', t(langRef.current, 'panel.players'), emote)
        return
      }
      const myName = seats[0]?.name.trim() || t(langRef.current, 'lobby.namePlaceholder')
      const curLang = langRef.current
      const msg =
        emote === 'cheers'
          ? t(curLang, 'emote.roomCheers', { from: myName })
          : emote === 'wave'
            ? t(curLang, 'emote.roomWave', { from: myName })
            : t(curLang, `emote.action_${emote}` as 'emote.action_cheers', {
                from: myName,
                to: t(curLang, 'panel.players'),
              })
      appendChatMessage(myName, msg)
      playSound(emote === 'cheers' || emote === 'applause' ? 'cheer' : 'click', mutedRef.current)
      seats.forEach((s, idx) => {
        if (idx === 0 || s.kind !== 'bot') return
        const timerId = window.setTimeout(() => {
          if (gameActiveRef.current) return
          triggerSeatBurst(`local-${idx}`, myName, emote)
        }, idx * 140)
        loungeTimers.current.push(timerId)
      })
      scheduleLocalBotChatReply(emote === 'cheers' ? 'cheers' : 'hello')
    },
    [seats, appendChatMessage, triggerSeatBurst, scheduleLocalBotChatReply],
  )

  const handleSendReaction = useCallback((kind: ReactionKind) => {
    p2pRef.current?.sendReaction(kind)
  }, [])

  const handleOpenChat = useCallback(() => {
    setChatOpen(true)
    setChatUnread(0)
  }, [])

  const handleCopyHeaderInvite = useCallback(async () => {
    if (!p2pSnap?.roomCode) return
    playSound('click', muted)
    if (!(await copyInvite(p2pSnap.roomCode))) return
    setCopiedCode(true)
    window.setTimeout(() => setCopiedCode(false), 1600)
  }, [p2pSnap?.roomCode, muted])

  const runCommand = useCallback(
    (cmd: Command, meta?: { rollPower?: number }) => {
      if (meta?.rollPower !== undefined) {
        pendingRollPower.current = meta.rollPower
      }
      if (p2pRoomActiveRef.current && p2pRef.current) {
        p2pRef.current.sendCommand(cmd)
        return
      }
      const current = gameRef.current
      if (!current) return
      let step: Step
      try {
        step = applyCommand(current, cmd)
      } catch (err) {
        // A faster bid, bot or clock changed the table between the click and now.
        if (err instanceof IllegalMoveError) return
        throw err
      }
      gameRef.current = step.game
      setGame(step.game)
      setMatchStats((prev) => recordMatchEvents(prev, step.events))
      appendEvents(current, step.game, step.events)
    },
    [appendEvents],
  )

  const launchGame = useCallback(
    (overrideSettings?: Settings) => {
      const effectiveSettings = overrideSettings ?? settings
      const seed = Math.floor(Math.random() * 0x7fffffff)
      clearLoungeState()
      resetMatchUiState()
      setRematchVoters(new Set())
      if (lobbyMode === 'online' && p2pSnap?.isHost && p2pRef.current) {
        p2pRef.current.startMatch(seats, effectiveSettings, seed, modeId, boardId)
        return
      }
      const { game: created } = startLocalGame(seats, effectiveSettings, seed, modeId, boardId)
      gameRef.current = created
      setMatchStats(createMatchStats(created.state.players.map((p) => p.id)))
      setGame(created)
    },
    [
      lobbyMode,
      p2pSnap?.isHost,
      seats,
      settings,
      modeId,
      boardId,
      resetMatchUiState,
      clearLoungeState,
    ],
  )

  const startGame = useCallback(() => {
    launchGame()
  }, [launchGame])

  const handleRematch = useCallback(() => {
    if (shuffleRematch) {
      const nextSettings = { ...settings, randomizeTurnOrder: true }
      setSettings(nextSettings)
      launchGame(nextSettings)
      return
    }
    launchGame()
  }, [shuffleRematch, settings, launchGame])

  const handleVoteRematch = useCallback(() => {
    p2pRef.current?.voteRematch()
  }, [])

  const handleBackToLobby = useCallback(() => {
    if (p2pRoomActiveRef.current && p2pRef.current) {
      // A guest cannot end the match for everyone: mid-game, going back means leaving the room.
      if (!isHostRef.current && game?.state.winner === null) {
        handleLeaveRoom()
        return
      }
      p2pRef.current.returnToLobby()
    }
    gameRef.current = null
    setGame(null)
    clearLoungeState()
    resetMatchUiState()
  }, [game, handleLeaveRoom, resetMatchUiState, clearLoungeState])

  const leavesRoom = isOnline && !p2pSnap?.isHost && game?.state.winner === null
  const isChoreographing = stagedGame !== null
  const viewGame = stagedGame ?? game
  const choreoBusyLabel =
    choreoBusyKind === 'dice'
      ? t(lang, 'action.rolling')
      : choreoBusyKind === 'move'
        ? t(lang, 'action.moving')
        : choreoBusyKind === 'card'
          ? t(lang, 'action.peelingCard')
          : null

  const botDifficulty = (players: Game['state']['players'], id: PlayerId): BotDifficulty => {
    if (!isOnline) return seats[id]?.difficulty ?? 'normal'
    const nthBot = players.slice(0, id).filter((p) => p.isBot).length
    return seats.filter((s) => s.kind === 'bot')[nthBot]?.difficulty ?? 'normal'
  }
  const botDifficultyRef = useRef(botDifficulty)
  botDifficultyRef.current = botDifficulty

  // Live auctions: one countdown per price, kept by the host (or by this screen when offline).
  const keepsTime = !isOnline || Boolean(p2pSnap?.isHost)
  const auctionSeconds = game?.state.settings.auctionSeconds ?? 0
  const floorKey = game && !isChoreographing ? auctionClockKey(game) : null
  useEffect(() => {
    if (floorKey === null || !keepsTime) return
    const timer = window.setTimeout(
      () => {
        const hammer = gameRef.current && hammerFor(gameRef.current)
        if (hammer) runCommand(hammer)
      },
      auctionSeconds * 1000 + HAMMER_GRACE_MS,
    )
    return () => window.clearTimeout(timer)
  }, [floorKey, keepsTime, auctionSeconds, runCommand])
  useEffect(() => {
    if (!game || floorKey === null || !keepsTime) return
    const plan = planBotBid(
      game,
      (id) => botDifficultyRef.current(game.state.players, id),
      auctionSeconds,
    )
    if (!plan) return
    const timer = window.setTimeout(() => runCommand(plan.command), plan.delayMs)
    return () => window.clearTimeout(timer)
  }, [game, floorKey, keepsTime, auctionSeconds, runCommand])
  useEffect(() => {
    if (!liveSale) return
    const timer = window.setTimeout(() => setLiveSale(null), SALE_HOLD_MS)
    return () => window.clearTimeout(timer)
  }, [liveSale])

  // Drive bot turns automatically (only locally or on the P2P host).
  useEffect(() => {
    if (!game || game.state.winner !== null || isChoreographing || activeCard !== null) return
    if (isOnline && !p2pSnap?.isHost) return
    const actor = nextActor(game)
    if (actor === null) return

    const player = game.state.players[actor]
    if (!player?.isBot) return

    const difficulty = botDifficultyRef.current(game.state.players, actor)

    let cancelled = false
    const timer = window.setTimeout(() => {
      const cmd = botMove(game, actor, difficulty)
      if (!cancelled && cmd) {
        runCommand(cmd, cmd.type === 'roll' ? { rollPower: 0.65 } : undefined)
      }
    }, 420)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [game, isChoreographing, activeCard, isOnline, p2pSnap?.isHost, runCommand])

  const activeHuman = useMemo(() => {
    if (!game || isChoreographing) return null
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
  }, [game, isChoreographing, humanIds])

  const legal = useMemo(() => {
    if (!game || activeHuman === null) return []
    return movesFor(game, activeHuman)
  }, [game, activeHuman])

  const handleDiceThrow = useCallback(
    (power: number) => {
      if (!game || isChoreographing || activeHuman === null) return
      const rollMove = legal.find((m) => m.type === 'roll')
      if (rollMove) {
        runCommand(rollMove, { rollPower: power })
      }
    },
    [game, isChoreographing, activeHuman, legal, runCommand],
  )

  const activeAuction = game ? openAuction(game) : null
  const auctionViewer = useMemo(() => {
    if (!activeAuction) return null
    if (activeHuman !== null && activeAuction.eligible.includes(activeHuman)) return activeHuman
    for (const id of humanIds) {
      if (activeAuction.eligible.includes(id)) return id
    }
    return null
  }, [activeAuction, activeHuman, humanIds])
  const activeTrade = game ? openTrade(game) : null
  const canQuickTradeWith = useCallback(
    (playerId: PlayerId): boolean => {
      if (!game || activeHuman === null || playerId === activeHuman) return false
      if (!game.state.settings.allowTrading) return false
      if (pendingFor(game, activeHuman)?.kind !== 'manage') return false
      return game.state.players[playerId]?.status === 'active'
    },
    [game, activeHuman],
  )
  const handleQuickTrade = useCallback((playerId: PlayerId) => {
    setTradeInitialTiles([])
    setTradeTargetId(playerId)
    setTradeOpen(true)
  }, [])
  const handleTradeTile = useCallback((ownerId: PlayerId, tileIndex: TileIndex) => {
    setTradeTargetId(ownerId)
    setTradeInitialTiles([tileIndex])
    setTradeOpen(true)
  }, [])
  const handleEnvironmentChange = useCallback((nextEnv: EnvironmentId) => {
    setEnvironment(nextEnv)
    saveEnvironment(nextEnv)
  }, [])
  const activeDebt = useMemo(() => {
    if (!game || activeHuman === null) return null
    const p = pendingFor(game, activeHuman)
    return p?.kind === 'debt' ? p : null
  }, [game, activeHuman])
  const activeBuyout = useMemo(() => {
    if (!viewGame || activeHuman === null || isChoreographing) return null
    const p = pendingFor(viewGame, activeHuman)
    return p?.kind === 'buyout' ? p : null
  }, [viewGame, activeHuman, isChoreographing])

  // Per-turn countdown timer (enforced locally or by the P2P host). Only a new decision refills it;
  // everything the callback needs is read live, so opening a card or switching language costs nothing.
  const liveAuction = game ? openLiveAuction(game) : null
  // The auction floor has its own countdown.
  const turnTimerSeconds = liveAuction ? 0 : (game?.state.settings.turnTimerSeconds ?? 0)
  const turnClockKey =
    game && game.state.winner === null ? `${game.state.epoch}:${game.state.seq}` : null
  const turnClockRef = useRef<TurnClock | null>(null)
  const turnLive = {
    game,
    canEnforce: !isOnline || Boolean(p2pSnap?.isHost),
    // Online, an open card must not hold up the room; the throw and the walk pause it for everyone.
    paused: isOnline
      ? choreoBusyKind === 'dice' || choreoBusyKind === 'move'
      : isChoreographing || activeCard !== null,
    runCommand,
  }
  const turnLiveRef = useRef(turnLive)
  turnLiveRef.current = turnLive
  useEffect(() => {
    if (turnClockKey === null || turnTimerSeconds <= 0) {
      turnClockRef.current = null
      setTurnSecondsLeft(null)
      return
    }
    const armed = armTurnClock(turnClockRef.current, turnClockKey, turnTimerSeconds)
    turnClockRef.current = armed
    setTurnSecondsLeft(armed.left)
    const interval = window.setInterval(() => {
      const live = turnLiveRef.current
      const clock = tickTurnClock(turnClockRef.current ?? armed, live.paused)
      turnClockRef.current = clock
      setTurnSecondsLeft(clock.left)
      if (clock.left > 0) return
      window.clearInterval(interval)
      if (!live.canEnforce || !live.game) return
      const auction = openAuction(live.game)
      if (auction) {
        const missing = auction.eligible.find((id) => auction.responses[id] === undefined)
        if (missing !== undefined) live.runCommand({ type: 'pass', player: missing })
        return
      }
      const actor = nextActor(live.game)
      if (actor === null) return
      const actorPlayer = live.game.state.players[actor]
      if (!actorPlayer || actorPlayer.isBot) return
      const fallback = timeoutCommandFor(live.game, actor)
      if (fallback) {
        setBanner({
          id: `timeout-${turnClockKey}`,
          icon: 'info',
          text: t(langRef.current, 'hud.timeoutAuto'),
        })
        live.runCommand(fallback, fallback.type === 'roll' ? { rollPower: 0.6 } : undefined)
      }
    }, 1000)
    return () => window.clearInterval(interval)
  }, [turnClockKey, turnTimerSeconds])

  // Auto-dismiss an unclosed card reveal modal if the turn index advances outside choreography.
  const turnIndex = game?.state.turn.index ?? -1
  const prevTurnIndexRef = useRef(turnIndex)
  useEffect(() => {
    if (prevTurnIndexRef.current !== turnIndex) {
      prevTurnIndexRef.current = turnIndex
      if (!choreoRef.current) {
        setActiveCard(null)
      }
    }
  }, [turnIndex])

  // Notify player gently when it becomes their turn online.
  const prevActiveHumanRef = useRef<PlayerId | null>(null)
  useEffect(() => {
    if (!game || game.state.winner !== null || !isOnline) {
      document.title = 'ANTITRUST'
      prevActiveHumanRef.current = activeHuman
      return
    }
    if (activeHuman !== null) {
      document.title = `• ${t(lang, 'p2p.yourTurn')} — Antitrust`
      if (prevActiveHumanRef.current === null) {
        playSound('turn', muted)
      }
    } else {
      document.title = 'ANTITRUST'
    }
    prevActiveHumanRef.current = activeHuman
  }, [game, isOnline, activeHuman, lang, muted])

  const { leftPlayers, rightPlayers } = useMemo(() => {
    if (!viewGame) return { leftPlayers: [], rightPlayers: [] }
    const all = viewGame.state.players
    const split = Math.ceil(all.length / 2)
    return {
      leftPlayers: all.slice(0, split),
      rightPlayers: all.slice(split),
    }
  }, [viewGame])

  const lobbyTable = useMemo(
    () => previewGame(seats, settings, modeId, boardId),
    [seats, settings, modeId, boardId],
  )
  const tableGame = viewGame ?? lobbyTable
  const lobby = usePresence(game === null, 420)
  const insets = useTableInsets(game !== null)
  const rollReady = legal.some((m) => m.type === 'roll')
  const buyTile = useMemo(() => {
    if (!game || activeHuman === null || isChoreographing) return null
    const p = pendingFor(game, activeHuman)
    return p?.kind === 'buy' || p?.kind === 'buyout' ? p.tile : null
  }, [game, activeHuman, isChoreographing])

  // Announce a human turn once, after the previous player's moves have finished playing.
  const turnOwner = game?.state.turn.player ?? null
  const [turnSign, setTurnSign] = useState<{ key: number; text: string } | null>(null)
  const announcedTurn = useRef(-1)
  useEffect(() => {
    if (!game) {
      announcedTurn.current = -1
      setTurnSign(null)
      return
    }
    if (activeHuman === null || activeHuman !== turnOwner || game.state.winner !== null) return
    if (announcedTurn.current === turnIndex) return
    const first = announcedTurn.current === -1
    announcedTurn.current = turnIndex
    const name = game.state.players[activeHuman]?.name ?? ''
    const id = window.setTimeout(
      () => {
        setTurnSign({
          key: turnIndex,
          text: humanIds.size > 1 ? t(lang, 'turn.named', { name }) : t(lang, 'turn.yours'),
        })
        playSound('turn', mutedRef.current)
      },
      first ? 1500 : 150,
    )
    return () => window.clearTimeout(id)
  }, [game, activeHuman, turnOwner, turnIndex, humanIds, lang])

  return (
    <div data-env={environment} className={`relative flex h-dvh flex-col overflow-hidden text-ink`}>
      {/* One 3D table for lobby and match: starting a game is a camera move, not a page change. */}
      <div className="fixed inset-0 z-0 bg-ink">
        <Suspense
          fallback={
            <div className="flex h-full w-full items-center justify-center bg-ink text-sm font-bold text-felt">
              <span className="paper-card rounded-2xl px-4 py-2">
                {t(lang, 'tabletop.loading')}
              </span>
            </div>
          }
        >
          <LazyTabletopCanvas
            key={tableGame.board.id}
            game={tableGame}
            stage={game ? 'play' : 'attract'}
            insets={insets}
            rollReady={rollReady}
            focusTile={buyTile}
            lang={lang}
            environment={environment}
            muted={muted}
            diceKey={diceKey}
            lastMoved={lastMoved}
            diceRoll={diceRoll}
            rollChargePower={rollChargePower}
            onSelectTile={setSelectedTile}
            onDiceThrow={handleDiceThrow}
            onFlatBoard={handleFlatBoard}
          />
        </Suspense>
      </div>

      {/* Top compact pill header */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-30 px-2.5 pt-2.5 sm:px-4">
        <div className="pointer-events-auto mx-auto flex h-11 max-w-[1380px] flex-nowrap items-center justify-between gap-2 rounded-2xl border border-line bg-paper/95 px-2.5 shadow-sm backdrop-blur-sm sm:px-4">
          <div className="flex min-w-0 items-center gap-2">
            <span
              className={`h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-line bg-coral text-white ${
                game ? 'hidden sm:inline-flex' : 'inline-flex'
              }`}
            >
              <UiIcon name="dice" className="h-4 w-4" />
            </span>
            <span
              className={`font-display text-base font-extrabold tracking-wide text-ink ${
                game ? 'hidden lg:inline' : 'inline'
              }`}
            >
              Antitrust
            </span>
            {isOnline && p2pSnap?.roomCode && (
              <button
                type="button"
                onClick={() => void handleCopyHeaderInvite()}
                className={`tnum items-center gap-1 rounded-full border border-ink/40 bg-gold-bright/70 px-2 py-0.5 text-[11px] font-extrabold tracking-wider text-ink hover:bg-gold-bright ${
                  game ? 'hidden sm:inline-flex' : 'inline-flex'
                }`}
                title={t(lang, 'p2p.copyInvite')}
              >
                <UiIcon name={copiedCode ? 'check' : 'copy'} className="h-3 w-3" />
                <span>#{p2pSnap.roomCode}</span>
              </button>
            )}
            {!game && !isOnline && (
              <span className="hidden text-xs font-medium text-ink-soft md:inline">
                {t(lang, 'app.tagline')}
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {isOnline && (
              <button
                type="button"
                aria-label={t(lang, 'chat.open')}
                onClick={handleOpenChat}
                className="btn-tactile btn-tactile-neutral inline-flex items-center gap-1 whitespace-nowrap px-2 py-1 text-xs sm:px-2.5"
              >
                <UiIcon name="chat" className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">{t(lang, 'chat.open')}</span>
                {chatUnread > 0 && (
                  <span className="tnum rounded-full bg-coral px-1.5 py-[1px] text-[10px] font-extrabold text-white">
                    {chatUnread}
                  </span>
                )}
              </button>
            )}
            {game && (
              <SceneSwitcher
                environment={environment}
                lang={lang}
                muted={muted}
                onChange={handleEnvironmentChange}
              />
            )}
            {game && (
              <button
                type="button"
                aria-label={t(lang, 'rules.open')}
                onClick={() => setRulesOpen(true)}
                className="btn-tactile btn-tactile-neutral inline-flex items-center gap-1 whitespace-nowrap px-2 py-1 text-xs sm:px-2.5"
              >
                <UiIcon name="sliders" className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">{t(lang, 'rules.open')}</span>
                {countCustomizedRules(game.state.settings) > 0 && (
                  <span className="tnum rounded-full bg-gold-bright px-1.5 py-[1px] text-[10px] font-extrabold text-ink">
                    {countCustomizedRules(game.state.settings)}
                  </span>
                )}
              </button>
            )}
            {game && (
              <button
                type="button"
                aria-label={t(lang, 'history.open')}
                onClick={() => setHistoryOpen(true)}
                className="btn-tactile btn-tactile-neutral inline-flex items-center gap-1 whitespace-nowrap px-2 py-1 text-xs sm:px-2.5"
              >
                <UiIcon name="history" className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">{t(lang, 'history.open')}</span>
                {logs.length > 0 && (
                  <span className="tnum rounded-full bg-felt px-1.5 py-[1px] text-[10px] font-extrabold text-paper">
                    {logs.length}
                  </span>
                )}
              </button>
            )}
            {viewGame && viewGame.state.settings.turnLimit > 0 && (
              <span className="tnum hidden items-center rounded-full border border-ink/30 bg-paper-warm px-2 py-0.5 text-[11px] font-extrabold text-ink md:inline-flex">
                {t(lang, 'hud.turnProgress', {
                  current: Math.min(
                    viewGame.state.turn.index + 1,
                    viewGame.state.settings.turnLimit,
                  ),
                  max: viewGame.state.settings.turnLimit,
                })}
              </span>
            )}
            {viewGame && turnSecondsLeft !== null && viewGame.state.winner === null && (
              <span
                className={`tnum hidden items-center gap-1 rounded-full border border-line px-2 py-0.5 text-[11px] font-extrabold sm:inline-flex ${
                  turnSecondsLeft <= 10 ? 'bg-debt text-white' : 'bg-gold-bright/80 text-ink'
                }`}
              >
                <UiIcon name="clock" className="h-3 w-3" />
                {t(lang, 'hud.timerSeconds', { s: turnSecondsLeft })}
              </span>
            )}
            {game && (
              <button
                type="button"
                aria-label={t(lang, ambienceOn ? 'hud.ambienceOn' : 'hud.ambienceOff')}
                title={t(lang, ambienceOn ? 'hud.ambienceOn' : 'hud.ambienceOff')}
                onClick={() => setAmbienceOn((a) => !a)}
                className={`btn-tactile inline-flex items-center justify-center px-2 py-1 text-xs ${
                  ambienceOn ? 'btn-tactile-felt' : 'btn-tactile-neutral'
                }`}
              >
                <UiIcon name="music" className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              className="btn-tactile btn-tactile-neutral inline-flex items-center gap-1 whitespace-nowrap px-2 py-1 text-xs sm:px-2.5"
              aria-label={t(lang, muted ? 'app.unmute' : 'app.mute')}
            >
              <UiIcon name={muted ? 'volumeOff' : 'volumeOn'} className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">{t(lang, muted ? 'app.unmute' : 'app.mute')}</span>
            </button>
            <button
              type="button"
              onClick={() => setLang((l) => nextLang(l))}
              className="btn-tactile btn-tactile-neutral inline-flex items-center gap-1 whitespace-nowrap px-2 py-1 text-xs sm:px-2.5"
            >
              <UiIcon name="globe" className="h-3.5 w-3.5" />
              <span>{lang.toUpperCase()}</span>
            </button>
            {game && (
              <button
                type="button"
                onClick={handleBackToLobby}
                className="btn-tactile btn-tactile-neutral whitespace-nowrap px-2 py-1 text-[11px] sm:px-2.5 sm:text-xs"
              >
                {t(lang, leavesRoom ? 'p2p.leaveRoom' : 'gameover.back')}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Lobby View */}
      {lobby.mounted && (
        <main className="lobby-dock" data-leaving={lobby.leaving} inert={lobby.leaving}>
          <Lobby
            lang={lang}
            seats={seats}
            settings={settings}
            environment={environment}
            muted={muted}
            mode={lobbyMode}
            initialJoinCode={initialRoomCode ?? ''}
            p2p={p2pSnap}
            onModeChange={handleModeChange}
            onCreateRoom={handleCreateRoom}
            onJoinRoom={handleJoinRoom}
            onLeaveRoom={handleLeaveRoom}
            onKickPeer={handleKickPeer}
            onOpenChat={handleOpenChat}
            chatUnread={chatUnread}
            chatMessages={chatMessages}
            readyPeers={readyPeers}
            myReady={Boolean(p2pSnap?.peerId && readyPeers.has(p2pSnap.peerId))}
            warmupScores={warmupScores}
            lastWarmupRoll={lastWarmupRoll}
            seatBursts={seatBursts}
            onToggleReady={handleToggleReady}
            onSendLobbyChat={handleSendChat}
            onInteractSeat={handleInteractSeat}
            onRollWarmupDice={handleRollWarmupDice}
            onBotRollWarmup={handleBotRollWarmup}
            onQuickEmoteAll={handleQuickEmoteAll}
            onSelectMyAppearance={handleSelectMyAppearance}
            onSeatsChange={setSeats}
            onSettingsChange={setSettings}
            boardId={boardId}
            onBoardIdChange={setBoardId}
            modeId={modeId}
            onModeIdChange={setModeId}
            onEnvironmentChange={handleEnvironmentChange}
            onStart={startGame}
          />
        </main>
      )}

      {/* Floating Active-Game HUD overlays (click-through to 3D canvas outside cards) */}
      {viewGame && (
        <>
          {/* Mobile horizontal seat strip */}
          <div className="hud-down pointer-events-none fixed inset-x-0 top-16 z-20 px-3 lg:hidden">
            <div className="pointer-events-auto">
              <TableSeats
                game={viewGame}
                players={viewGame.state.players}
                lang={lang}
                humanIds={humanIds}
                hostPlayerId={isOnline ? (p2pSnap?.hostPlayerId ?? null) : null}
                reactions={reactions}
                cashDeltas={cashDeltas}
                layout="strip"
                canTradeWith={canQuickTradeWith}
                onQuickTrade={handleQuickTrade}
                onInspectPlayer={setInspectedPlayer}
              />
            </div>
          </div>

          {/* Desktop left seat rail */}
          <aside className="hud-left pointer-events-none fixed top-16 left-4 z-20 hidden max-h-[calc(100dvh-96px)] w-[216px] overflow-y-auto pr-0.5 lg:block">
            <div className="pointer-events-auto pt-1 pb-2">
              <TableSeats
                game={viewGame}
                players={leftPlayers}
                lang={lang}
                humanIds={humanIds}
                hostPlayerId={isOnline ? (p2pSnap?.hostPlayerId ?? null) : null}
                reactions={reactions}
                cashDeltas={cashDeltas}
                layout="rail"
                canTradeWith={canQuickTradeWith}
                onQuickTrade={handleQuickTrade}
                onInspectPlayer={setInspectedPlayer}
              />
            </div>
          </aside>

          {/* Desktop right seat rail */}
          <aside className="hud-right pointer-events-none fixed top-16 right-4 z-20 hidden max-h-[calc(100dvh-260px)] w-[216px] overflow-y-auto pl-0.5 lg:block">
            <div className="pointer-events-auto pt-1 pb-2">
              <TableSeats
                game={viewGame}
                players={rightPlayers}
                lang={lang}
                humanIds={humanIds}
                hostPlayerId={isOnline ? (p2pSnap?.hostPlayerId ?? null) : null}
                reactions={reactions}
                cashDeltas={cashDeltas}
                layout="rail"
                canTradeWith={canQuickTradeWith}
                onQuickTrade={handleQuickTrade}
                onInspectPlayer={setInspectedPlayer}
              />
            </div>
          </aside>

          {/* Bottom-center compact event banner + one-tap reactions + tactile ActionBar */}
          <div className="hud-up pointer-events-none fixed inset-x-0 bottom-3 z-20 flex flex-col items-center gap-2 px-3 sm:bottom-4">
            {migrationNotice && (
              <div className="banner-in pointer-events-auto rounded-full border border-line bg-gold-bright px-3.5 py-1 text-xs font-extrabold text-ink shadow-sm">
                {migrationNotice}
              </div>
            )}

            {isOnline && p2pSnap && !p2pSnap.isHost && !p2pSnap.hostPresent && (
              <div className="pointer-events-auto flex items-center gap-2 rounded-full border-2 border-debt-dark bg-paper px-3 py-1 text-xs font-bold text-debt shadow-sm">
                <span>{t(lang, 'p2p.hostDisconnected')}</span>
                <button
                  type="button"
                  onClick={handleLeaveRoom}
                  className="btn-tactile btn-tactile-danger px-2 py-0.5 text-[11px]"
                >
                  {t(lang, 'p2p.leaveRoom')}
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {turnSecondsLeft !== null && viewGame.state.winner === null && (
                <span
                  className={`tnum pointer-events-auto inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-[11px] font-extrabold shadow-sm sm:hidden ${
                    turnSecondsLeft <= 10 ? 'bg-debt text-white' : 'bg-gold-bright text-ink'
                  }`}
                >
                  <UiIcon name="clock" className="h-3 w-3" />
                  {t(lang, 'hud.timerSeconds', { s: turnSecondsLeft })}
                </span>
              )}
              <div
                key={banner?.id ?? 'empty'}
                className="banner-in pointer-events-auto flex max-w-[440px] items-center gap-2 rounded-full border border-line bg-paper/95 px-3 py-1 text-xs font-semibold text-ink shadow-sm"
              >
                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-ink/25 bg-paper-warm text-felt">
                  <UiIcon name={banner?.icon ?? 'info'} className="h-3.5 w-3.5" />
                </span>
                <span className="line-clamp-1">
                  {banner ? banner.text : t(lang, 'log.started')}
                </span>
              </div>

              {isOnline && (
                <div className="pointer-events-auto flex items-center gap-1 rounded-full border border-line bg-paper/95 px-1.5 py-0.5 shadow-sm">
                  {QUICK_HUD_REACTIONS.map((item) => (
                    <button
                      key={item.kind}
                      type="button"
                      aria-label={t(lang, item.labelKey)}
                      title={t(lang, item.labelKey)}
                      onClick={() => handleSendReaction(item.kind)}
                      className="inline-flex h-6 w-6 items-center justify-center rounded-full text-felt transition hover:bg-grass active:scale-90"
                    >
                      <UiIcon name={item.icon} className="h-3.5 w-3.5" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {!isChoreographing &&
              activeTrade &&
              humanIds.has(activeTrade.from) &&
              !humanIds.has(activeTrade.to) && (
                <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-line bg-gold-bright/95 px-3 py-1 text-xs font-extrabold text-ink shadow-sm">
                  <UiIcon name="trade" className="h-3.5 w-3.5" />
                  <span>
                    {t(lang, 'trade.waitingBanner', {
                      name: viewGame.state.players[activeTrade.to]?.name ?? `#${activeTrade.to}`,
                    })}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      runCommand({
                        type: 'cancelTrade',
                        player: activeTrade.from,
                        tradeId: activeTrade.id,
                      })
                    }
                    className="btn-tactile btn-tactile-neutral px-2 py-0.5 text-[11px]"
                  >
                    {t(lang, 'trade.cancel')}
                  </button>
                </div>
              )}

            {activeBuyout &&
              (() => {
                const tile = viewGame.board.tiles[activeBuyout.tile]
                const seller = viewGame.state.players[activeBuyout.owner]
                if (!tile || !seller) return null
                const swatchColor =
                  tile.kind === 'property'
                    ? (viewGame.board.groups[tile.group]?.color ?? '#8B5A3C')
                    : tile.kind === 'rail'
                      ? '#334155'
                      : '#D97706'
                return (
                  <div className="pop-in pointer-events-auto flex items-center gap-3 rounded-2xl border border-line bg-paper/95 px-4 py-2 shadow-sm">
                    <span
                      className="h-9 w-2.5 shrink-0 rounded-full border border-ink/50"
                      style={{ backgroundColor: swatchColor }}
                    />
                    <PawnSvg token={seller.token} color={seller.color} size={28} />
                    <div className="flex flex-col text-left">
                      <span className="font-display text-sm font-extrabold leading-tight text-ink">
                        {t(lang, 'buyout.bannerTitle', { tile: pickText(tile.name, lang) })}
                      </span>
                      <span className="tnum text-xs font-bold text-ink-soft">
                        {t(lang, 'buyout.bannerSub', {
                          name: seller.name,
                          amount: formatMoney(activeBuyout.price, lang),
                        })}
                      </span>
                    </div>
                  </div>
                )
              })()}

            {buyTile !== null && activeHuman !== null && !activeBuyout && (
              <LandingDeed game={viewGame} tileIndex={buyTile} player={activeHuman} lang={lang} />
            )}

            <div className="pointer-events-auto">
              <ActionBar
                game={viewGame}
                moves={isChoreographing ? [] : legal}
                me={activeHuman}
                lang={lang}
                muted={muted}
                busyLabel={choreoBusyLabel}
                onCommand={runCommand}
                onRollChargeChange={setRollChargePower}
                onOpenManage={() => setManageOpen(true)}
                onOpenTrade={() => {
                  setTradeInitialTiles([])
                  setTradeTargetId(null)
                  setTradeOpen(true)
                }}
              />
            </div>
          </div>
        </>
      )}

      {turnSign && (
        <div
          key={turnSign.key}
          aria-live="polite"
          className={`pointer-events-none fixed inset-x-0 top-[24dvh] z-30 flex justify-center px-4 transition-transform duration-200 ease-in ${
            isChoreographing ? '-translate-y-[60dvh]' : ''
          }`}
          onAnimationEnd={() => setTurnSign(null)}
        >
          <div className="turn-sign rounded-xl bg-felt p-1.5 shadow-2xl">
            <div className="rounded-lg border-2 border-white/90 px-8 py-3 font-display text-3xl font-extrabold text-white sm:text-4xl">
              {turnSign.text}
            </div>
          </div>
        </div>
      )}

      {viewGame && selectedTile !== null && (
        <DeedPopover
          game={viewGame}
          tileIndex={selectedTile}
          lang={lang}
          activePlayer={activeHuman}
          canManage={activeHuman !== null && pendingFor(viewGame, activeHuman)?.kind === 'manage'}
          canLiquidate={
            activeHuman !== null &&
            (pendingFor(viewGame, activeHuman)?.kind === 'debt' ||
              pendingFor(viewGame, activeHuman)?.kind === 'buy')
          }
          onCommand={runCommand}
          onTradeTile={handleTradeTile}
          onClose={() => setSelectedTile(null)}
        />
      )}

      {game && rulesOpen && (
        <ActiveRulesModal
          settings={game.state.settings}
          lang={lang}
          onClose={() => setRulesOpen(false)}
        />
      )}

      {game && (
        <HistoryDrawer
          open={historyOpen}
          logs={logs}
          lang={lang}
          onClose={() => setHistoryOpen(false)}
        />
      )}

      {isOnline && (
        <ChatDrawer
          open={chatOpen}
          messages={chatMessages}
          lang={lang}
          onSendChat={handleSendChat}
          onSendReaction={handleSendReaction}
          onClose={() => setChatOpen(false)}
        />
      )}

      {game && manageOpen && activeHuman !== null && (
        <ManageModal
          game={game}
          player={activeHuman}
          lang={lang}
          canBuildAndUnmortgage={pendingFor(game, activeHuman)?.kind === 'manage'}
          onCommand={runCommand}
          onClose={() => setManageOpen(false)}
        />
      )}

      {game &&
        tradeOpen &&
        activeHuman !== null &&
        pendingFor(game, activeHuman)?.kind === 'manage' && (
          <TradeComposeModal
            game={game}
            from={activeHuman}
            initialTarget={tradeTargetId}
            initialRequestTiles={tradeInitialTiles}
            lang={lang}
            muted={muted}
            onCommand={runCommand}
            onClose={() => {
              setTradeOpen(false)
              setTradeTargetId(null)
              setTradeInitialTiles([])
            }}
          />
        )}

      {game && !isChoreographing && activeTrade && humanIds.has(activeTrade.to) && (
        <TradeIncomingModal
          game={game}
          trade={activeTrade}
          lang={lang}
          muted={muted}
          onCommand={runCommand}
        />
      )}

      {game && !isChoreographing && activeAuction && auctionViewer !== null && (
        <AuctionModal
          key={activeAuction.id}
          game={game}
          auction={activeAuction}
          player={auctionViewer}
          lang={lang}
          onCommand={runCommand}
        />
      )}

      {game && ((liveAuction && !isChoreographing) || liveSale) && (
        <LiveAuctionFloor
          key={(liveAuction ?? liveSale?.auction)?.id}
          game={game}
          auction={(liveAuction ?? liveSale?.auction) as LiveAuction}
          sale={liveAuction ? null : liveSale}
          locals={humanIds}
          seconds={auctionSeconds}
          lang={lang}
          muted={muted}
          onCommand={runCommand}
        />
      )}

      {game && !isChoreographing && auctionSummary && !activeAuction && (
        <AuctionResultModal
          key={auctionSummary.id}
          game={game}
          summary={auctionSummary}
          lang={lang}
          onClose={() => setAuctionSummary(null)}
        />
      )}

      {viewGame && inspectedPlayer !== null && (
        <PlayerAssetsModal
          game={viewGame}
          playerId={inspectedPlayer}
          lang={lang}
          canTrade={canQuickTradeWith(inspectedPlayer)}
          onTrade={handleQuickTrade}
          onClose={() => setInspectedPlayer(null)}
        />
      )}

      {game && !isChoreographing && activeDebt && !activeCard && (
        <DebtModal game={game} debt={activeDebt} lang={lang} onCommand={runCommand} />
      )}

      {activeCard && (
        <CardPeelModal
          card={activeCard}
          lang={lang}
          muted={muted}
          secondsLeft={isOnline ? turnSecondsLeft : null}
          onClose={handleCloseActiveCard}
        />
      )}

      {game && !isChoreographing && game.state.winner !== null && (
        <GameOverModal
          game={game}
          lang={lang}
          endReason={endReason}
          stats={matchStats}
          canPlayAgain={!isOnline || Boolean(p2pSnap?.isHost)}
          shuffleRematch={shuffleRematch}
          onToggleShuffleRematch={() => setShuffleRematch((v) => !v)}
          isOnline={isOnline}
          rematchVoteCount={rematchVoters.size}
          rematchVoteTotal={p2pSnap ? p2pSnap.seats.filter((s) => !s.isBot).length : 0}
          myVotedRematch={Boolean(p2pSnap?.peerId && rematchVoters.has(p2pSnap.peerId))}
          onVoteRematch={handleVoteRematch}
          onPlayAgain={handleRematch}
          onBackToLobby={handleBackToLobby}
        />
      )}
    </div>
  )
}
