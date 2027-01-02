import type { Settings } from '@antitrust/content'
import { classicBoard, classicMode, getBoardById, getDecksForBoard } from '@antitrust/content'
import type { Command, Game, GameEvent, PlayerId } from '@antitrust/engine'
import { createGame, IllegalMoveError, reseedAfterMigration } from '@antitrust/engine'
import {
  type ChatPayload,
  type ClockPayload,
  createBrowserSocket,
  DEFAULT_ICE_SERVERS,
  HostSession,
  type LobbyActivityPayload,
  type LobbyEmoteKind,
  type Message,
  makeMessage,
  type NetReactionKind,
  type Seat as NetSeat,
  PeerSession,
  type ReactionPayload,
  type RtcFactory,
  type RtcIceServer,
  SignalingClient,
  type SocketLike,
  type TableClock,
  type WarmupScore,
  WebRtcStarHost,
  WebRtcStarPeer,
} from '@antitrust/net'
import { recordDiceRoll, rollWarmupDice } from './lobbyLounge'
import {
  isValidHexColor,
  isValidTokenId,
  pickNextUnusedAppearance,
  type TokenAppearance,
} from './tokens'
import type { Seat as LocalSeat } from './types'

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const ROOM_CODE_RE = /^[A-Z0-9]{4,12}$/
const MAX_SEATS = 30
/** About 40 seconds of trying, enough for a router to restart its Wi-Fi. */
const MAX_RECONNECT_ATTEMPTS = 8
const HEARTBEAT_MS = 10_000
const HASH_CHECK_MS = 20_000
const LOBBY_RATE_WINDOW_MS = 5_000
const LOBBY_MAX_PER_WINDOW = 12
export const DEFAULT_DISCONNECT_BOT_GRACE_MS = 25_000

export function generateRoomCode(length = 6): string {
  const bytes = new Uint8Array(length)
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes)
  } else {
    for (let i = 0; i < length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256)
    }
  }
  let code = ''
  for (let i = 0; i < length; i += 1) {
    code += ROOM_ALPHABET[(bytes[i] ?? 0) % ROOM_ALPHABET.length] ?? 'A'
  }
  return code
}

export function normalizeRoomCode(raw: string): string | null {
  const clean = raw.trim().toUpperCase()
  return ROOM_CODE_RE.test(clean) ? clean : null
}

export function parseRoomCodeFromSearch(search: string): string | null {
  const params = new URLSearchParams(search)
  const raw = params.get('room')
  if (!raw) return null
  return normalizeRoomCode(raw)
}

export function buildInviteUrl(origin: string, pathname: string, code: string): string {
  const normalized = code.trim().toUpperCase()
  const basePath = pathname || '/'
  return `${origin.replace(/\/+$/, '')}${basePath}?room=${encodeURIComponent(normalized)}`
}

export function buildEdgeWsUrl(origin: string, code: string, edgeBase?: string): string {
  const base = (edgeBase?.trim() || origin).replace(/\/+$/, '')
  const wsBase = base.replace(/^https:\/\//i, 'wss://').replace(/^http:\/\//i, 'ws://')
  return `${wsBase}/rooms/${encodeURIComponent(code.trim().toUpperCase())}`
}

/** Matches the seat name limit in the net protocol schema. */
const MAX_SEAT_NAME_LENGTH = 80

function dedupeSeatName(raw: string, fallback: string, usedNames: Set<string>): string {
  const base = raw.trim() || fallback
  const lowerBase = base.toLowerCase()
  if (!usedNames.has(lowerBase)) {
    usedNames.add(lowerBase)
    return base
  }
  // Peers reject a roster whose names exceed the protocol limit, so the suffix must fit inside it.
  const withSuffix = (n: number): string => {
    const suffix = ` ${n}`
    return base.slice(0, MAX_SEAT_NAME_LENGTH - suffix.length) + suffix
  }
  let n = 2
  while (usedNames.has(withSuffix(n).toLowerCase())) {
    n += 1
  }
  const unique = withSuffix(n)
  usedNames.add(unique.toLowerCase())
  return unique
}

export function buildOnlineMatchSeats(
  presence: readonly NetSeat[],
  botConfigSeats: readonly LocalSeat[],
  appearanceMap?: ReadonlyMap<string, TokenAppearance>,
): NetSeat[] {
  const humans = [...presence]
    .filter((s) => !s.isBot && s.peerId !== null)
    .sort((a, b) => Number(b.isHost) - Number(a.isHost))
  const bots = botConfigSeats.filter((s) => s.kind === 'bot')
  const usedTokens = new Set<string>()
  const usedColors = new Set<string>()
  const usedNames = new Set<string>()

  // Reserve explicit picks first so auto-assigned seats never collide with them.
  for (const h of humans) {
    const custom = h.peerId ? appearanceMap?.get(h.peerId) : undefined
    if (custom && isValidTokenId(custom.token) && isValidHexColor(custom.color)) {
      usedTokens.add(custom.token)
      usedColors.add(custom.color.toUpperCase())
    }
  }
  for (const b of bots) {
    if (b.token && isValidTokenId(b.token)) usedTokens.add(b.token)
    if (b.color && isValidHexColor(b.color)) usedColors.add(b.color.toUpperCase())
  }

  const combined: NetSeat[] = []

  for (const h of humans) {
    if (combined.length >= MAX_SEATS) break
    const custom = h.peerId ? appearanceMap?.get(h.peerId) : undefined
    const validCustom =
      custom && isValidTokenId(custom.token) && isValidHexColor(custom.color) ? custom : undefined
    const auto = !validCustom
      ? pickNextUnusedAppearance(usedTokens, usedColors, combined.length)
      : undefined
    const token = validCustom ? validCustom.token : (auto?.token ?? 'pawn')
    const color = validCustom ? validCustom.color : (auto?.color ?? '#334155')
    usedTokens.add(token)
    usedColors.add(color.toUpperCase())
    combined.push({
      peerId: h.peerId,
      name: dedupeSeatName(h.name, `Player ${combined.length + 1}`, usedNames),
      isHost: h.isHost,
      isBot: false,
      playerId: combined.length,
      token,
      color,
    })
  }
  for (const b of bots) {
    if (combined.length >= MAX_SEATS) break
    const validToken = b.token && isValidTokenId(b.token) ? b.token : undefined
    const validColor = b.color && isValidHexColor(b.color) ? b.color : undefined
    const auto =
      !validToken || !validColor
        ? pickNextUnusedAppearance(usedTokens, usedColors, combined.length)
        : undefined
    const token = validToken ?? auto?.token ?? 'pawn'
    const color = validColor ?? auto?.color ?? '#334155'
    usedTokens.add(token)
    usedColors.add(color.toUpperCase())
    combined.push({
      peerId: null,
      name: dedupeSeatName(b.name, `Bot ${combined.length}`, usedNames),
      isHost: false,
      isBot: true,
      playerId: combined.length,
      token,
      color,
    })
  }
  return combined
}

export function resolveMatchSettings(settings: Settings, seatCount: number): Settings {
  return {
    ...settings,
    maxPlayers: Math.min(MAX_SEATS, Math.max(settings.maxPlayers, seatCount)),
  }
}

export function selectActiveSeats(
  hostSeats: NetSeat[] | undefined,
  peerSeats: NetSeat[] | undefined,
  lobbySeats: NetSeat[],
  presenceSeats: NetSeat[],
): NetSeat[] {
  if (hostSeats && hostSeats.length > 0) return hostSeats
  if (peerSeats && peerSeats.length > 0) return peerSeats
  if (lobbySeats.length > 0) return lobbySeats
  return presenceSeats
}

export function getOrCreatePeerId(roomCode: string): string {
  const key = `antitrust.peerId.${roomCode.toUpperCase()}`
  try {
    const existing = window.sessionStorage.getItem(key)
    if (existing && /^[A-Za-z0-9_-]{4,64}$/.test(existing)) {
      return existing
    }
    const rand =
      typeof globalThis.crypto?.randomUUID === 'function'
        ? globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 16)
        : Math.random().toString(36).slice(2, 14)
    const id = `p_${rand}`
    window.sessionStorage.setItem(key, id)
    return id
  } catch {
    return `p_${Math.random().toString(36).slice(2, 14)}`
  }
}

function createPeerSecret(): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

/** Per-tab secret that lets this client, and nobody else, come back to its own peer id. */
function getOrCreatePeerSecret(roomCode: string): string {
  const key = `antitrust.peerSecret.${roomCode.toUpperCase()}`
  try {
    const existing = window.sessionStorage.getItem(key)
    if (existing && /^[0-9a-f]{32}$/.test(existing)) return existing
    const secret = createPeerSecret()
    window.sessionStorage.setItem(key, secret)
    return secret
  } catch {
    return createPeerSecret()
  }
}

type TabStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
const seatKey = (code: string): string => `antitrust.seat.${code.toUpperCase()}`

function withTabStorage<T>(
  storage: TabStorage | undefined,
  use: (s: TabStorage) => T,
  fallback: T,
): T {
  try {
    return use(storage ?? window.sessionStorage)
  } catch {
    return fallback
  }
}

/** Marks this tab as seated in a room, so a reload goes straight back to the table. */
export function rememberSeat(code: string, name: string, storage?: TabStorage): void {
  withTabStorage(storage, (s) => s.setItem(seatKey(code), name), undefined)
}

export function forgetSeat(code: string, storage?: TabStorage): void {
  withTabStorage(storage, (s) => s.removeItem(seatKey(code)), undefined)
}

export function savedSeatName(code: string, storage?: TabStorage): string | null {
  return withTabStorage(storage, (s) => s.getItem(seatKey(code)), null)
}

export async function fetchIceServers(edgeBase?: string): Promise<RtcIceServer[]> {
  const base = (edgeBase?.trim() || '').replace(/\/+$/, '')
  const url = `${base}/turn`
  try {
    const res = await fetch(url)
    if (!res.ok) return DEFAULT_ICE_SERVERS
    const data = (await res.json()) as { iceServers?: RtcIceServer[] }
    if (Array.isArray(data.iceServers) && data.iceServers.length > 0) {
      return data.iceServers
    }
  } catch {
    // Fall back to default public STUN servers.
  }
  return DEFAULT_ICE_SERVERS
}

export type P2pStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'error'

export interface P2pRoomSnapshot {
  roomCode: string
  peerId: string
  isHost: boolean
  hostPresent: boolean
  status: P2pStatus
  errorCode: string | null
  errorMessage: string | null
  seats: NetSeat[]
  connectedPeers: string[]
  p2pOpen: boolean
  myPlayerId: PlayerId | null
  hostPlayerId: PlayerId | null
}

export interface P2pRoomCallbacks {
  onSnapshot: (snap: P2pRoomSnapshot) => void
  onGameState?: (game: Game, seats: NetSeat[]) => void
  onEvents?: (events: GameEvent[], prevGame: Game | null, nextGame: Game) => void
  onChat?: (payload: ChatPayload) => void
  onReaction?: (payload: ReactionPayload) => void
  onLobbyActivity?: (payload: LobbyActivityPayload) => void
  onReturnToLobby?: () => void
  onHostMigrated?: (newHostName: string, isMe: boolean) => void
  onPeerReplacedByBot?: (name: string) => void
  onPeerReclaimed?: (name: string) => void
  /** Host only: a dropped player is back, before or after a bot stepped in. */
  onPeerReturned?: (player: PlayerId) => void
  onClock?: (payload: ClockPayload) => void
  /** Host only: this player asks for more time for whoever is on the clock. */
  onTimeRequest?: (player: PlayerId) => void
  onError?: (code: string, message: string, fatal: boolean) => void
}

export interface P2pRoomDeps {
  origin?: string
  createSocket?: (url: string) => SocketLike
  rtcFactory?: RtcFactory
  fetchIce?: () => Promise<RtcIceServer[]>
  getPeerId?: (roomCode: string) => string
  rollDice?: () => [number, number]
  disconnectBotGraceMs?: number
  setTimeout?: (fn: () => void, ms: number) => number
  clearTimeout?: (id: number) => void
  setInterval?: (fn: () => void, ms: number) => number
  clearInterval?: (id: number) => void
}

function getEdgeBase(): string | undefined {
  const env = import.meta.env as { VITE_EDGE_URL?: string }
  return env.VITE_EDGE_URL
}

export class P2pRoomClient {
  private roomCode = ''
  private peerId = ''
  private peerSecret = ''
  private displayName = ''
  private isHost = false
  private status: P2pStatus = 'idle'
  private errorCode: string | null = null
  private errorMessage: string | null = null
  private presenceSeats: NetSeat[] = []
  private botConfigSeats: LocalSeat[] = []
  private lobbySeats: NetSeat[] = []
  private readyPeers = new Set<string>()
  private seatAppearance = new Map<string, TokenAppearance>()
  private warmupScores: WarmupScore[] = []
  private lobbyModeId: string = classicMode.id
  private lobbyBoardId: string = classicBoard.id
  private lobbySettings: Settings = { ...classicMode.settings }
  private lobbyRateMap = new Map<string, number[]>()
  private disconnectTimers = new Map<string, number>()
  /** When a bot takes over each dropped player's seat. */
  private awayUntil = new Map<PlayerId, number>()
  private lastClock: ClockPayload | null = null
  private replacedPeers = new Map<string, PlayerId>()
  private signaling: SignalingClient | null = null
  private rtcHost: WebRtcStarHost | null = null
  private rtcPeer: WebRtcStarPeer | null = null
  private hostSession: HostSession | null = null
  private peerSession: PeerSession | null = null
  private lastGame: Game | null = null
  private iceServers: RtcIceServer[] = DEFAULT_ICE_SERVERS
  private hostPeerId: string | null = null
  private destroyed = false
  private intentionalLeave = false
  /** True once the server let us in, so a later refusal is an outage and not a wrong code. */
  private admitted = false
  private reconnectAttempts = 0
  private reconnectTimer: number | null = null
  private heartbeatTimer: number | null = null
  private hashCheckTimer: number | null = null
  private readonly callbacks: P2pRoomCallbacks
  private readonly deps: {
    origin: string
    createSocket: (url: string) => SocketLike
    rtcFactory?: RtcFactory
    fetchIce: () => Promise<RtcIceServer[]>
    getPeerId: (roomCode: string) => string
    rollDice: () => [number, number]
    disconnectBotGraceMs: number
    setTimeout: (fn: () => void, ms: number) => number
    clearTimeout: (id: number) => void
    setInterval: (fn: () => void, ms: number) => number
    clearInterval: (id: number) => void
  }

  constructor(callbacks: P2pRoomCallbacks, deps: P2pRoomDeps = {}) {
    this.callbacks = callbacks
    this.deps = {
      origin: deps.origin ?? (typeof window !== 'undefined' ? window.location.origin : ''),
      createSocket: deps.createSocket ?? createBrowserSocket,
      rtcFactory: deps.rtcFactory,
      fetchIce: deps.fetchIce ?? (() => fetchIceServers(getEdgeBase())),
      getPeerId: deps.getPeerId ?? getOrCreatePeerId,
      rollDice: deps.rollDice ?? rollWarmupDice,
      disconnectBotGraceMs: deps.disconnectBotGraceMs ?? DEFAULT_DISCONNECT_BOT_GRACE_MS,
      setTimeout: deps.setTimeout ?? ((fn, ms) => Number(globalThis.setTimeout(fn, ms))),
      clearTimeout: deps.clearTimeout ?? ((id) => globalThis.clearTimeout(id)),
      setInterval: deps.setInterval ?? ((fn, ms) => Number(globalThis.setInterval(fn, ms))),
      clearInterval: deps.clearInterval ?? ((id) => globalThis.clearInterval(id)),
    }
  }

  private emitSnapshot(): void {
    const activeSeats = selectActiveSeats(
      this.hostSession?.seats,
      this.peerSession?.seats,
      this.lobbySeats,
      this.presenceSeats,
    )
    const me = activeSeats.find((s) => s.peerId === this.peerId)
    const host = activeSeats.find((s) => s.isHost)
    const connectedPeers = this.isHost
      ? (this.rtcHost?.getConnectedPeerIds() ?? [])
      : this.rtcPeer?.isOpen() && this.hostPeerId
        ? [this.hostPeerId]
        : []

    const hostPresent = this.isHost || this.presenceSeats.some((s) => s.isHost)

    this.callbacks.onSnapshot({
      roomCode: this.roomCode,
      peerId: this.peerId,
      isHost: this.isHost,
      hostPresent,
      status: this.status,
      errorCode: this.errorCode,
      errorMessage: this.errorMessage,
      seats: activeSeats,
      connectedPeers,
      p2pOpen: this.isHost ? connectedPeers.length > 0 : (this.rtcPeer?.isOpen() ?? false),
      myPlayerId: me?.playerId ?? null,
      hostPlayerId: host?.playerId ?? null,
    })
  }

  private clearTimers(): void {
    if (this.reconnectTimer !== null) {
      this.deps.clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    if (this.heartbeatTimer !== null) {
      this.deps.clearInterval(this.heartbeatTimer)
      this.heartbeatTimer = null
    }
    if (this.hashCheckTimer !== null) {
      this.deps.clearInterval(this.hashCheckTimer)
      this.hashCheckTimer = null
    }
    for (const id of this.disconnectTimers.values()) {
      this.deps.clearTimeout(id)
    }
    this.disconnectTimers.clear()
    this.awayUntil.clear()
    this.lastClock = null
  }

  private setMatchSeatBotStatus(peerId: string, playerId: PlayerId, isBot: boolean): string | null {
    const hs = this.hostSession
    if (!hs || hs.game.state.winner !== null) return null
    const targetPlayer = hs.game.state.players[playerId]
    if (!targetPlayer || targetPlayer.isBot === isBot) return null

    const nextGame: Game = {
      ...hs.game,
      state: {
        ...hs.game.state,
        players: hs.game.state.players.map((p) => (p.id === playerId ? { ...p, isBot } : p)),
      },
    }
    hs.game = nextGame
    this.lastGame = nextGame
    const nextSeats = hs.seats.map((s) =>
      s.playerId === playerId ? { ...s, isBot, peerId: s.peerId ?? peerId } : s,
    )
    hs.seats = nextSeats
    this.lobbySeats = nextSeats
    hs.broadcastSnapshot()
    this.callbacks.onGameState?.(nextGame, nextSeats)
    this.emitSnapshot()
    return targetPlayer.name
  }

  /** Listed in the room and linked to us: a player missing either cannot play. */
  private reachable(peerId: string): boolean {
    return (
      this.presenceSeats.some((s) => s.peerId === peerId) &&
      (this.rtcHost?.getConnectedPeerIds().includes(peerId) ?? false)
    )
  }

  private reconcileMatchPresence(): void {
    const hs = this.hostSession
    if (!hs || hs.game.state.winner !== null) return

    for (const seat of hs.seats) {
      if (seat.isHost || seat.peerId === null || seat.playerId === null) continue
      const peerId = seat.peerId
      const playerId = seat.playerId

      if (this.reachable(peerId)) {
        const pendingTimer = this.disconnectTimers.get(peerId)
        if (pendingTimer !== undefined) {
          this.deps.clearTimeout(pendingTimer)
          this.disconnectTimers.delete(peerId)
        }
        this.awayUntil.delete(playerId)
        const replaced = this.replacedPeers.has(peerId)
        if (replaced) {
          this.replacedPeers.delete(peerId)
          const reclaimedName = this.setMatchSeatBotStatus(peerId, playerId, false)
          if (reclaimedName) this.callbacks.onPeerReclaimed?.(reclaimedName)
        }
        if (replaced || pendingTimer !== undefined) this.callbacks.onPeerReturned?.(playerId)
        continue
      }

      if (seat.isBot || this.disconnectTimers.has(peerId) || this.replacedPeers.has(peerId)) {
        continue
      }
      const timerId = this.deps.setTimeout(() => {
        this.disconnectTimers.delete(peerId)
        this.awayUntil.delete(playerId)
        if (!this.isHost || !this.hostSession) return
        if (this.reachable(peerId)) return
        this.replaceWithBot(peerId, playerId)
      }, this.deps.disconnectBotGraceMs)
      this.disconnectTimers.set(peerId, timerId)
      this.awayUntil.set(playerId, Date.now() + this.deps.disconnectBotGraceMs)
    }
  }

  private replaceWithBot(peerId: string, playerId: PlayerId): void {
    const name = this.setMatchSeatBotStatus(peerId, playerId, true)
    if (!name) return
    this.replacedPeers.set(peerId, playerId)
    this.callbacks.onPeerReplacedByBot?.(name)
  }

  /** Left on purpose or was sent away: nobody waits for them. */
  private dropForGood(peerId: string): void {
    const seat = this.hostSession?.seats.find((s) => s.peerId === peerId)
    if (!seat || seat.playerId === null) return
    this.replaceWithBot(peerId, seat.playerId)
    this.rtcHost?.removePeer(peerId)
  }

  /** Dropped players, and how long each still has before a bot plays for them. */
  awaySeats(): ClockPayload['away'] {
    const now = Date.now()
    return [...this.awayUntil].map(([player, until]) => ({
      player,
      left: Math.max(0, until - now),
    }))
  }

  /** Host: puts the clock on every screen, this one included. */
  shareClock(clock: TableClock | null, paused: boolean): void {
    if (!this.isHost || !this.hostSession) return
    this.lastClock = { clock, paused, away: this.awaySeats() }
    this.rtcHost?.broadcast(makeMessage('clock', this.lastClock))
    this.callbacks.onClock?.(this.lastClock)
  }

  requestTime(): void {
    if (!this.isHost) {
      this.rtcPeer?.send(makeMessage('clock:request', {}))
      return
    }
    this.timeRequestFrom(this.peerId)
  }

  private timeRequestFrom(peerId: string): void {
    const seat = this.hostSession?.seats.find((s) => s.peerId === peerId)
    if (seat && seat.playerId !== null && !seat.isBot) {
      this.callbacks.onTimeRequest?.(seat.playerId)
    }
  }

  /** Starts over after the automatic attempts ran out, or cuts the wait for the next one short. */
  retryConnection(): void {
    const gaveUp = this.errorCode === 'reconnect_failed'
    if (this.status !== 'reconnecting' && !gaveUp) return
    if (this.reconnectTimer !== null) {
      this.deps.clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    this.errorCode = null
    this.errorMessage = null
    this.reconnectAttempts = 0
    this.scheduleReconnect()
  }

  private startMaintenanceTimers(): void {
    if (this.heartbeatTimer !== null) this.deps.clearInterval(this.heartbeatTimer)
    if (this.hashCheckTimer !== null) this.deps.clearInterval(this.hashCheckTimer)

    this.heartbeatTimer = this.deps.setInterval(() => {
      this.signaling?.keepAlive()
      if (this.isHost && this.hostSession) {
        for (const id of this.rtcHost?.getConnectedPeerIds() ?? []) {
          this.hostSession.sendPing(id)
        }
      } else if (!this.isHost && this.peerSession && this.rtcPeer?.isOpen()) {
        this.peerSession.sendPing()
      }
    }, HEARTBEAT_MS)

    if (this.isHost) {
      this.hashCheckTimer = this.deps.setInterval(() => {
        if (this.hostSession) {
          this.hostSession.requestHashCheck()
        }
      }, HASH_CHECK_MS)
    }
  }

  private syncLobbyRoster(): void {
    if (!this.isHost) return
    const merged = buildOnlineMatchSeats(
      this.presenceSeats,
      this.botConfigSeats,
      this.seatAppearance,
    )
    this.lobbySeats = merged
    if (this.hostSession) {
      this.hostSession.updateSeats(merged)
    } else {
      this.rtcHost?.broadcast(makeMessage('roster', { seats: merged }))
    }
    this.emitSnapshot()
  }

  setBotConfig(seats: LocalSeat[]): void {
    this.botConfigSeats = seats.filter((s) => s.kind === 'bot')
    if (this.isHost && !this.hostSession) {
      this.syncLobbyRoster()
    }
  }

  private resetLobbyLounge(): void {
    this.readyPeers.clear()
    this.warmupScores = []
    this.lobbyRateMap.clear()
  }

  private allowLobbyAction(peerId: string): boolean {
    const now = Date.now()
    const cutoff = now - LOBBY_RATE_WINDOW_MS
    const list = (this.lobbyRateMap.get(peerId) ?? []).filter((ts) => ts > cutoff)
    if (list.length >= LOBBY_MAX_PER_WINDOW) {
      this.lobbyRateMap.set(peerId, list)
      return false
    }
    list.push(now)
    this.lobbyRateMap.set(peerId, list)
    return true
  }

  private applyHostLobbyActivity(
    actorPeerId: string,
    actorName: string,
    payload: LobbyActivityPayload,
  ): void {
    if (payload.kind === 'sync' || payload.kind === 'rules' || payload.kind === 'rematchVote') {
      return
    }
    const now = Date.now()
    if (payload.kind === 'ready') {
      if (payload.ready) {
        this.readyPeers.add(actorPeerId)
      } else {
        this.readyPeers.delete(actorPeerId)
      }
      const stamped: LobbyActivityPayload = {
        kind: 'ready',
        fromPeerId: actorPeerId,
        fromName: actorName,
        ready: payload.ready,
        ts: now,
      }
      this.rtcHost?.broadcast(makeMessage('lobby:activity', stamped))
      this.callbacks.onLobbyActivity?.(stamped)
      return
    }
    if (payload.kind === 'interact') {
      const stamped: LobbyActivityPayload = {
        kind: 'interact',
        fromPeerId: actorPeerId,
        fromName: actorName,
        targetKey: payload.targetKey.slice(0, 80),
        targetName: payload.targetName.slice(0, 80),
        emote: payload.emote,
        ts: now,
      }
      this.rtcHost?.broadcast(makeMessage('lobby:activity', stamped))
      this.callbacks.onLobbyActivity?.(stamped)
      return
    }
    if (payload.kind === 'diceRoll') {
      const dice = this.deps.rollDice()
      const rolled = recordDiceRoll(this.warmupScores, actorPeerId, actorName, dice)
      this.warmupScores = rolled.scores
      const stamped: LobbyActivityPayload = {
        kind: 'diceRoll',
        fromPeerId: actorPeerId,
        fromName: actorName,
        dice,
        ts: now,
      }
      this.rtcHost?.broadcast(makeMessage('lobby:activity', stamped))
      this.callbacks.onLobbyActivity?.(stamped)
      return
    }
    if (payload.kind === 'customize') {
      if (!isValidTokenId(payload.token) || !isValidHexColor(payload.color)) return
      this.seatAppearance.set(actorPeerId, { token: payload.token, color: payload.color })
      this.syncLobbyRoster()
    }
  }

  private setupRtcHost(): void {
    this.rtcHost?.close()
    this.rtcHost = new WebRtcStarHost({
      iceServers: this.iceServers,
      rtcFactory: this.deps.rtcFactory,
      sendSignal: (to, data) => {
        this.signaling?.sendSignal(to, data)
      },
      onPeerOpen: (peerId) => {
        if (this.hostSession) {
          this.hostSession.sendSnapshot(peerId)
          this.reconcileMatchPresence()
          if (this.lastClock) this.rtcHost?.send(peerId, makeMessage('clock', this.lastClock))
        } else {
          if (this.lobbySeats.length > 0) {
            this.rtcHost?.send(peerId, makeMessage('roster', { seats: this.lobbySeats }))
          }
          if (this.readyPeers.size > 0 || this.warmupScores.length > 0) {
            this.rtcHost?.send(
              peerId,
              makeMessage('lobby:activity', {
                kind: 'sync',
                readyPeers: [...this.readyPeers],
                diceScores: this.warmupScores,
                modeId: this.lobbyModeId,
                boardId: this.lobbyBoardId,
                settings: this.lobbySettings,
                ts: Date.now(),
              }),
            )
          } else {
            this.rtcHost?.send(
              peerId,
              makeMessage('lobby:activity', {
                kind: 'rules',
                modeId: this.lobbyModeId,
                boardId: this.lobbyBoardId,
                settings: this.lobbySettings,
                ts: Date.now(),
              }),
            )
          }
        }
        this.emitSnapshot()
      },
      onPeerClose: () => {
        this.reconcileMatchPresence()
        this.emitSnapshot()
      },
      onMessage: (peerId, msg) => {
        if (this.hostSession) {
          if (msg.type === 'clock:request') {
            this.timeRequestFrom(peerId)
            return
          }
          if (msg.type === 'room:leave') {
            this.dropForGood(peerId)
            return
          }
          this.hostSession.handleMessage(peerId, msg)
          return
        }
        // Handle lobby chat / reactions / lounge activity / ping before match starts
        if (msg.type === 'chat') {
          const sender = this.presenceSeats.find((s) => s.peerId === peerId)
          if (!sender) return
          const text = msg.payload.text.trim()
          if (!text) return
          const payload: ChatPayload = {
            from: sender.name,
            text: text.slice(0, 2000),
            ts: Date.now(),
          }
          this.rtcHost?.broadcast(makeMessage('chat', payload))
          this.callbacks.onChat?.(payload)
        } else if (msg.type === 'reaction') {
          const sender =
            this.lobbySeats.find((s) => s.peerId === peerId) ??
            this.presenceSeats.find((s) => s.peerId === peerId)
          if (!sender) return
          const payload: ReactionPayload = {
            from: sender.name,
            playerId: sender.playerId,
            kind: msg.payload.kind,
            ts: Date.now(),
          }
          this.rtcHost?.broadcast(makeMessage('reaction', payload))
          this.callbacks.onReaction?.(payload)
        } else if (msg.type === 'lobby:activity') {
          const sender = this.presenceSeats.find((s) => s.peerId === peerId)
          if (!sender) return
          if (!this.allowLobbyAction(peerId)) return
          this.applyHostLobbyActivity(peerId, sender.name, msg.payload)
        } else if (msg.type === 'ping') {
          this.rtcHost?.send(peerId, makeMessage('pong', { ts: msg.payload.ts }))
        }
      },
    })
  }

  /** Forgets the link before closing it, so our own hang-up is not taken for an outage. */
  private closeRtcPeer(): void {
    const peer = this.rtcPeer
    this.rtcPeer = null
    peer?.close()
  }

  private setupRtcPeer(): void {
    this.closeRtcPeer()
    this.peerSession = new PeerSession({
      send: (msg) => {
        this.rtcPeer?.send(msg)
      },
      onState: (game, seats) => {
        this.lastGame = game
        this.lobbySeats = seats
        this.callbacks.onGameState?.(game, seats)
        this.emitSnapshot()
      },
      onEvents: (events) => {
        const nextGame = this.peerSession?.game
        if (nextGame) {
          this.callbacks.onEvents?.(events, this.lastGame, nextGame)
        }
      },
      onChat: (payload) => {
        this.callbacks.onChat?.(payload)
      },
      onReaction: (payload) => {
        this.callbacks.onReaction?.(payload)
      },
      onLobbyActivity: (payload) => {
        // Kept here too: this guest may have to host the room later.
        if (payload.kind === 'rules' || payload.kind === 'sync') {
          if (payload.modeId) this.lobbyModeId = payload.modeId
          if (payload.boardId) this.lobbyBoardId = payload.boardId
          if (payload.settings) this.lobbySettings = { ...payload.settings }
        }
        this.callbacks.onLobbyActivity?.(payload)
      },
      onReturnToLobby: () => {
        this.lastGame = null
        this.callbacks.onReturnToLobby?.()
        this.emitSnapshot()
      },
      onError: (code, message) => {
        this.callbacks.onError?.(code, message, false)
      },
    })

    const peer: WebRtcStarPeer = new WebRtcStarPeer({
      iceServers: this.iceServers,
      rtcFactory: this.deps.rtcFactory,
      sendSignal: (to, data) => {
        this.signaling?.sendSignal(to, data)
      },
      onOpen: () => {
        this.reconnectAttempts = 0
        this.emitSnapshot()
      },
      onClose: () => {
        if (this.rtcPeer !== peer) return
        this.emitSnapshot()
        if (!this.intentionalLeave && !this.destroyed) {
          this.scheduleReconnect()
        }
      },
      onMessage: (msg) => {
        if (msg.type === 'roster' && !this.peerSession?.game) {
          this.lobbySeats = msg.payload.seats
          this.emitSnapshot()
          return
        }
        if (msg.type === 'clock') {
          this.callbacks.onClock?.(msg.payload)
          return
        }
        this.peerSession?.handleMessage(msg)
      },
    })
    this.rtcPeer = peer
  }

  private scheduleReconnect(): void {
    if (this.destroyed || this.intentionalLeave || !this.roomCode) return
    if (this.reconnectTimer !== null) return
    if (this.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
      this.status = 'error'
      this.errorCode = 'reconnect_failed'
      this.errorMessage = 'Lost connection to room'
      this.emitSnapshot()
      return
    }
    const delay = Math.min(8000, 600 * 2 ** this.reconnectAttempts)
    this.reconnectAttempts += 1
    this.status = 'reconnecting'
    this.emitSnapshot()
    this.reconnectTimer = this.deps.setTimeout(() => {
      this.reconnectTimer = null
      this.openSignaling(this.isHost ? 'create' : 'join')
    }, delay)
  }

  private openSignaling(mode: 'create' | 'join'): void {
    const previous = this.signaling
    this.signaling = null
    previous?.close()
    const edgeBase = getEdgeBase()
    const wsUrl = buildEdgeWsUrl(this.deps.origin, this.roomCode, edgeBase)
    const socket = this.deps.createSocket(wsUrl)

    // A socket we replaced reports its own closing later; only the current one may reconnect.
    const signaling: SignalingClient = new SignalingClient(socket, {
      onMessage: (msg) => {
        if (this.signaling === signaling) this.handleSignalingMessage(msg)
      },
      onClose: () => {
        if (this.signaling === signaling && !this.intentionalLeave && !this.destroyed) {
          this.scheduleReconnect()
        }
      },
    })
    this.signaling = signaling

    if (mode === 'create') {
      this.signaling.createRoom(this.displayName, this.peerId, this.peerSecret)
    } else {
      this.signaling.joinRoom(this.displayName, this.peerId, this.peerSecret)
    }
  }

  /** Someone else was promoted while our connection was down: come back as a guest. */
  private stepDown(): void {
    this.isHost = false
    this.hostPeerId = null
    this.clearTimers()
    this.replacedPeers.clear()
    this.hostSession = null
    this.rtcHost?.close()
    this.rtcHost = null
    this.status = 'reconnecting'
    this.emitSnapshot()
    this.openSignaling('join')
  }

  private handleSignalingMessage(msg: Message): void {
    switch (msg.type) {
      case 'room:joined': {
        this.isHost = msg.payload.isHost
        this.status = 'connected'
        this.errorCode = null
        this.errorMessage = null
        this.admitted = true
        // A guest is only back once the host is reachable, or retries would never run out.
        if (this.isHost || this.rtcPeer?.isOpen()) this.reconnectAttempts = 0
        // Preserve active WebRTC connections and sessions across signaling WS reconnects.
        if (this.isHost) {
          if (!this.rtcHost) this.setupRtcHost()
        } else {
          if (!this.rtcPeer || !this.peerSession) this.setupRtcPeer()
        }
        this.startMaintenanceTimers()
        this.emitSnapshot()
        return
      }
      case 'hostMigration': {
        const { newHostPeerId } = msg.payload
        // The link to the old host is gone for good: a retry still queued for it would drop our
        // own signaling, and the server would hand the room on again.
        if (this.reconnectTimer !== null) {
          this.deps.clearTimeout(this.reconnectTimer)
          this.reconnectTimer = null
        }
        this.reconnectAttempts = 0
        this.status = 'connected'
        const oldHostPeerId = this.hostPeerId
        const matchSeats = selectActiveSeats(
          this.hostSession?.seats,
          this.peerSession?.seats,
          this.lobbySeats,
          this.presenceSeats,
        )

        if (newHostPeerId === this.peerId) {
          const prevGame = this.peerSession?.game ?? this.lastGame
          this.isHost = true
          this.hostPeerId = this.peerId
          this.closeRtcPeer()
          this.peerSession = null
          this.setupRtcHost()
          this.startMaintenanceTimers()

          const presentIds = new Set(
            this.presenceSeats.map((s) => s.peerId).filter((id): id is string => id !== null),
          )
          // Ensure the newly promoted host is always treated as present.
          presentIds.add(this.peerId)

          const migratedSeats: NetSeat[] = matchSeats.map((s) => {
            if (s.peerId === this.peerId) {
              return { ...s, isHost: true, isBot: false }
            }
            if (s.peerId && (s.peerId === oldHostPeerId || !presentIds.has(s.peerId))) {
              // The peer id stays on the seat, so its owner can come back and take over again.
              this.replacedPeers.set(s.peerId, s.playerId ?? -1)
              return { ...s, isHost: false, isBot: true }
            }
            return { ...s, isHost: false }
          })

          this.lobbySeats = migratedSeats
          if (!prevGame) {
            this.replacedPeers.clear()
            this.resetLobbyLounge()
          }
          if (prevGame) {
            const reseeded = reseedAfterMigration(prevGame, Math.floor(Math.random() * 0x7fffffff))
            // Update departed human seats to bots so the new host keeps the match moving.
            for (const seat of migratedSeats) {
              const pl = seat.playerId === null ? undefined : reseeded.state.players[seat.playerId]
              if (pl) pl.isBot = seat.isBot
            }
            this.lastGame = reseeded
            this.openHostSession(reseeded, migratedSeats, this.rtcHost as unknown as WebRtcStarHost)
            this.callbacks.onGameState?.(reseeded, migratedSeats)
          }

          this.emitSnapshot()
          this.callbacks.onHostMigrated?.(this.displayName, true)
        } else {
          this.isHost = false
          this.hostPeerId = newHostPeerId
          if (!this.rtcPeer || !this.peerSession) this.setupRtcPeer()
          void this.rtcPeer?.connect(newHostPeerId)
          const nextHost =
            matchSeats.find((s) => s.peerId === newHostPeerId) ??
            this.presenceSeats.find((s) => s.peerId === newHostPeerId)
          this.emitSnapshot()
          this.callbacks.onHostMigrated?.(nextHost?.name ?? 'Host', false)
        }
        return
      }
      case 'roster': {
        this.presenceSeats = msg.payload.seats
        const host = this.presenceSeats.find((s) => s.isHost)
        if (this.isHost) {
          // Close connections for peers that left the room roster.
          const present = new Set(
            this.presenceSeats.map((s) => s.peerId).filter((id): id is string => id !== null),
          )
          for (const id of [...this.readyPeers]) {
            if (!present.has(id)) this.readyPeers.delete(id)
          }
          for (const id of [...this.seatAppearance.keys()]) {
            if (!present.has(id)) this.seatAppearance.delete(id)
          }
          for (const connected of this.rtcHost?.getConnectedPeerIds() ?? []) {
            if (!present.has(connected)) {
              this.rtcHost?.removePeer(connected)
            }
          }
          if (!this.hostSession) {
            this.syncLobbyRoster()
          } else {
            this.reconcileMatchPresence()
            this.emitSnapshot()
          }
        } else {
          if (
            host?.peerId &&
            host.peerId !== this.peerId &&
            (host.peerId !== this.hostPeerId || !this.rtcPeer?.isConnectingOrOpen())
          ) {
            this.hostPeerId = host.peerId
            void this.rtcPeer?.connect(host.peerId)
          }
          if (this.lobbySeats.length === 0) {
            this.lobbySeats = msg.payload.seats
          }
          this.emitSnapshot()
        }
        return
      }
      case 'signal': {
        const { from, data } = msg.payload
        if (!from) return
        if (this.isHost) {
          void this.rtcHost?.handleSignal(from, data)
        } else {
          void this.rtcPeer?.handleSignal(from, data)
        }
        return
      }
      case 'error': {
        const { code, message, fatal } = msg.payload
        if (this.admitted && code === 'room_exists' && this.isHost) {
          this.stepDown()
          return
        }
        if (this.admitted && code === 'room_not_found') {
          this.scheduleReconnect()
          return
        }
        this.errorCode = code
        this.errorMessage = message
        if (fatal) {
          this.intentionalLeave = true
          this.status = 'error'
          this.clearTimers()
          this.rtcHost?.close()
          this.rtcPeer?.close()
          this.signaling?.close()
        }
        this.callbacks.onError?.(code, message, Boolean(fatal))
        this.emitSnapshot()
        return
      }
      default:
        return
    }
  }

  async createRoom(name: string, code?: string): Promise<string> {
    this.intentionalLeave = false
    this.admitted = false
    this.destroyed = false
    this.roomCode = normalizeRoomCode(code ?? '') ?? generateRoomCode()
    this.displayName = name.trim() || 'Host'
    this.peerId = this.deps.getPeerId(this.roomCode)
    this.peerSecret = getOrCreatePeerSecret(this.roomCode)
    this.isHost = true
    this.status = 'connecting'
    this.errorCode = null
    this.errorMessage = null
    this.presenceSeats = []
    this.lobbySeats = []
    this.seatAppearance.clear()
    this.replacedPeers.clear()
    this.resetLobbyLounge()
    this.hostSession = null
    this.peerSession = null
    this.lastGame = null
    this.emitSnapshot()

    this.iceServers = await this.deps.fetchIce()
    if (this.destroyed || this.intentionalLeave) return this.roomCode
    this.openSignaling('create')
    return this.roomCode
  }

  async joinRoom(name: string, rawCode: string): Promise<boolean> {
    const code = normalizeRoomCode(rawCode)
    if (!code) {
      this.status = 'error'
      this.errorCode = 'invalid_room_code'
      this.errorMessage = 'Invalid room code'
      this.emitSnapshot()
      return false
    }
    this.intentionalLeave = false
    this.admitted = false
    this.destroyed = false
    this.roomCode = code
    this.displayName = name.trim() || 'Guest'
    this.peerId = this.deps.getPeerId(this.roomCode)
    this.peerSecret = getOrCreatePeerSecret(this.roomCode)
    this.isHost = false
    this.status = 'connecting'
    this.errorCode = null
    this.errorMessage = null
    this.presenceSeats = []
    this.lobbySeats = []
    this.seatAppearance.clear()
    this.replacedPeers.clear()
    this.resetLobbyLounge()
    this.hostSession = null
    this.peerSession = null
    this.hostPeerId = null
    this.lastGame = null
    this.emitSnapshot()

    this.iceServers = await this.deps.fetchIce()
    if (this.destroyed || this.intentionalLeave) return false
    this.openSignaling('join')
    return true
  }

  private openHostSession(game: Game, seats: NetSeat[], transport: WebRtcStarHost): HostSession {
    const session = new HostSession({
      game,
      seats,
      transport,
      onUpdate: (nextGame, events) => {
        const prev = this.lastGame
        this.lastGame = nextGame
        if (prev) this.callbacks.onEvents?.(events, prev, nextGame)
        // Seats change hands mid-match, so always report the session's current ones.
        this.callbacks.onGameState?.(nextGame, session.seats)
        this.emitSnapshot()
      },
      onChat: (payload) => this.callbacks.onChat?.(payload),
      onReaction: (payload) => this.callbacks.onReaction?.(payload),
      onLobbyActivity: (payload) => this.callbacks.onLobbyActivity?.(payload),
      onError: (_peerId, code, message) => this.callbacks.onError?.(code, message, false),
    })
    this.hostSession = session
    return session
  }

  startMatch(
    botSeats: LocalSeat[],
    settings: Settings,
    seed: number,
    modeId: string = classicMode.id,
    boardId: string = this.lobbyBoardId,
  ): Game | null {
    if (!this.isHost || !this.rtcHost) return null
    const matchSeats = buildOnlineMatchSeats(this.presenceSeats, botSeats, this.seatAppearance)
    if (matchSeats.length < 2) return null

    const board = getBoardById(boardId)
    const decks = getDecksForBoard(board.id)
    const step = createGame({
      modeId,
      board,
      decks,
      settings: resolveMatchSettings(settings, matchSeats.length),
      players: matchSeats.map((s, id) => ({
        id,
        name: s.name,
        isBot: s.isBot,
        ...(s.token ? { token: s.token } : {}),
        ...(s.color ? { color: s.color } : {}),
      })),
      seed,
    })

    this.lobbySeats = matchSeats
    this.replacedPeers.clear()
    for (const id of this.disconnectTimers.values()) this.deps.clearTimeout(id)
    this.disconnectTimers.clear()
    this.awayUntil.clear()
    this.lastClock = null
    this.resetLobbyLounge()
    this.lastGame = step.game
    this.openHostSession(step.game, matchSeats, this.rtcHost).broadcastSnapshot()
    this.callbacks.onGameState?.(step.game, matchSeats)
    this.emitSnapshot()
    return step.game
  }

  sendCommand(command: Command): void {
    if (this.isHost && this.hostSession) {
      try {
        this.hostSession.submitLocalCommand(command)
      } catch (err) {
        // A guest's command got in first, so this one no longer applies.
        if (!(err instanceof IllegalMoveError)) throw err
      }
    } else if (!this.isHost && this.peerSession) {
      this.peerSession.sendCommand(command)
    }
  }

  sendChat(text: string): void {
    const trimmed = text.trim()
    if (!trimmed) return
    if (this.isHost) {
      if (this.hostSession) {
        const me = this.hostSession.seats.find((s) => s.peerId === this.peerId)
        this.hostSession.sendChat(trimmed, me?.playerId ?? null)
      } else {
        const payload: ChatPayload = {
          from: this.displayName,
          text: trimmed.slice(0, 2000),
          ts: Date.now(),
        }
        this.rtcHost?.broadcast(makeMessage('chat', payload))
        this.callbacks.onChat?.(payload)
      }
    } else if (this.peerSession) {
      this.peerSession.sendChat(trimmed, this.displayName)
    }
  }

  sendReaction(kind: NetReactionKind): void {
    if (this.isHost) {
      if (this.hostSession) {
        const me = this.hostSession.seats.find((s) => s.peerId === this.peerId)
        this.hostSession.sendReaction(kind, me?.playerId ?? null)
      } else {
        const me = this.lobbySeats.find((s) => s.peerId === this.peerId)
        const payload: ReactionPayload = {
          from: this.displayName,
          playerId: me?.playerId ?? null,
          kind,
          ts: Date.now(),
        }
        this.rtcHost?.broadcast(makeMessage('reaction', payload))
        this.callbacks.onReaction?.(payload)
      }
    } else if (this.peerSession) {
      const me = this.lobbySeats.find((s) => s.peerId === this.peerId)
      this.peerSession.sendReaction(kind, this.displayName, me?.playerId ?? null)
    }
  }

  setLobbyReady(ready: boolean): void {
    const payload: LobbyActivityPayload = {
      kind: 'ready',
      fromPeerId: this.peerId || null,
      fromName: this.displayName || 'Player',
      ready,
      ts: Date.now(),
    }
    if (this.isHost) {
      if (!this.hostSession) {
        this.applyHostLobbyActivity(this.peerId, this.displayName || 'Host', payload)
      }
    } else if (this.peerSession) {
      this.peerSession.sendLobbyActivity(payload)
    }
  }

  sendLobbyInteract(targetKey: string, targetName: string, emote: LobbyEmoteKind): void {
    const payload: LobbyActivityPayload = {
      kind: 'interact',
      fromPeerId: this.peerId || null,
      fromName: this.displayName || 'Player',
      targetKey,
      targetName,
      emote,
      ts: Date.now(),
    }
    if (this.isHost) {
      if (!this.hostSession) {
        this.applyHostLobbyActivity(this.peerId, this.displayName || 'Host', payload)
      }
    } else if (this.peerSession) {
      this.peerSession.sendLobbyActivity(payload)
    }
  }

  rollLobbyDice(): void {
    const payload: LobbyActivityPayload = {
      kind: 'diceRoll',
      fromPeerId: this.peerId || null,
      fromName: this.displayName || 'Player',
      dice: [1, 1],
      ts: Date.now(),
    }
    if (this.isHost) {
      if (!this.hostSession) {
        this.applyHostLobbyActivity(this.peerId, this.displayName || 'Host', payload)
      }
    } else if (this.peerSession) {
      this.peerSession.sendLobbyActivity(payload)
    }
  }

  setLobbyRules(modeId: string, settings: Settings, boardId: string = this.lobbyBoardId): void {
    this.lobbyModeId = modeId
    this.lobbyBoardId = boardId
    this.lobbySettings = { ...settings }
    if (!this.isHost || this.hostSession || !this.rtcHost) return
    const payload: LobbyActivityPayload = {
      kind: 'rules',
      modeId: this.lobbyModeId,
      boardId: this.lobbyBoardId,
      settings: this.lobbySettings,
      ts: Date.now(),
    }
    this.rtcHost.broadcast(makeMessage('lobby:activity', payload))
    this.callbacks.onLobbyActivity?.(payload)
  }

  voteRematch(): void {
    const payload: LobbyActivityPayload = {
      kind: 'rematchVote',
      fromPeerId: this.peerId || null,
      fromName: this.displayName || 'Player',
      ts: Date.now(),
    }
    if (this.isHost && this.hostSession) {
      this.hostSession.broadcastLobbyActivity(payload)
    } else if (this.peerSession) {
      this.peerSession.sendLobbyActivity(payload)
    }
  }

  setLobbyAppearance(token: string, color: string): void {
    if (!isValidTokenId(token) || !isValidHexColor(color)) return
    const payload: LobbyActivityPayload = {
      kind: 'customize',
      fromPeerId: this.peerId || null,
      token,
      color,
      ts: Date.now(),
    }
    if (this.isHost) {
      if (!this.hostSession) {
        this.applyHostLobbyActivity(this.peerId, this.displayName || 'Host', payload)
      }
    } else if (this.peerSession) {
      this.peerSession.sendLobbyActivity(payload)
    }
  }

  kickPeer(peerId: string): void {
    if (!this.isHost) return
    this.signaling?.kickPeer(peerId)
    this.dropForGood(peerId)
  }

  returnToLobby(): void {
    if (this.isHost && this.hostSession) {
      this.hostSession.returnToLobby()
    }
    this.hostSession = null
    this.lastGame = null
    this.replacedPeers.clear()
    for (const id of this.disconnectTimers.values()) this.deps.clearTimeout(id)
    this.disconnectTimers.clear()
    this.awayUntil.clear()
    this.lastClock = null
    this.resetLobbyLounge()
    if (this.peerSession) {
      this.peerSession.game = null
    }
    this.emitSnapshot()
  }

  leaveRoom(): void {
    this.intentionalLeave = true
    this.clearTimers()
    // Someone who leaves on purpose is not waited for.
    if (!this.isHost && this.rtcPeer?.isOpen()) this.rtcPeer.send(makeMessage('room:leave', {}))
    try {
      this.signaling?.leaveRoom()
    } catch {
      // ignore if socket already closed
    }
    this.signaling?.close()
    this.signaling = null
    this.rtcHost?.close()
    this.rtcHost = null
    this.rtcPeer?.close()
    this.rtcPeer = null
    this.hostSession = null
    this.peerSession = null
    this.lastGame = null
    this.roomCode = ''
    this.presenceSeats = []
    this.lobbySeats = []
    this.seatAppearance.clear()
    this.replacedPeers.clear()
    this.resetLobbyLounge()
    this.hostPeerId = null
    this.status = 'idle'
    this.errorCode = null
    this.errorMessage = null
    this.emitSnapshot()
  }

  destroy(): void {
    this.destroyed = true
    this.leaveRoom()
  }
}
