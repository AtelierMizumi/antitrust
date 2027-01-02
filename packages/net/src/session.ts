import {
  apply,
  type Command,
  type Game,
  type GameEvent,
  hashState,
  IllegalMoveError,
  type PlayerId,
} from '@antitrust/engine'
import {
  type ChatPayload,
  type LobbyActivityPayload,
  type Message,
  makeMessage,
  type NetReactionKind,
  type ReactionPayload,
  type Seat,
} from './protocol'

export interface PeerTransport {
  send(peerId: string, message: Message): void
  broadcast(message: Message): void
}

export interface HostSessionOptions {
  game: Game
  seats: Seat[]
  transport: PeerTransport
  now?: () => number
  onUpdate?: (game: Game, events: GameEvent[]) => void
  onChat?: (payload: ChatPayload) => void
  onReaction?: (payload: ReactionPayload) => void
  onLobbyActivity?: (payload: LobbyActivityPayload) => void
  onPong?: (peerId: string, ts: number) => void
  onError?: (peerId: string, code: string, message: string) => void
}

const RATE_WINDOW_MS = 5_000
const CHAT_MAX_PER_WINDOW = 5
const REACTION_MAX_PER_WINDOW = 6

export class HostSession {
  game: Game
  seats: Seat[]
  private readonly transport: PeerTransport
  private readonly now: () => number
  private readonly onUpdate?: (game: Game, events: GameEvent[]) => void
  private readonly onChat?: (payload: ChatPayload) => void
  private readonly onReaction?: (payload: ReactionPayload) => void
  private readonly onLobbyActivity?: (payload: LobbyActivityPayload) => void
  private readonly onPong?: (peerId: string, ts: number) => void
  private readonly onError?: (peerId: string, code: string, message: string) => void
  private readonly chatTimestamps = new Map<string, number[]>()
  private readonly reactionTimestamps = new Map<string, number[]>()

  constructor(options: HostSessionOptions) {
    this.game = options.game
    this.seats = options.seats
    this.transport = options.transport
    this.now = options.now ?? (() => Date.now())
    this.onUpdate = options.onUpdate
    this.onChat = options.onChat
    this.onReaction = options.onReaction
    this.onLobbyActivity = options.onLobbyActivity
    this.onPong = options.onPong
    this.onError = options.onError
  }

  private allowRate(map: Map<string, number[]>, peerId: string, max: number): boolean {
    const t = this.now()
    const cutoff = t - RATE_WINDOW_MS
    const list = (map.get(peerId) ?? []).filter((ts) => ts > cutoff)
    if (list.length >= max) {
      map.set(peerId, list)
      return false
    }
    list.push(t)
    map.set(peerId, list)
    return true
  }

  broadcastLobbyActivity(payload: LobbyActivityPayload): void {
    this.transport.broadcast(makeMessage('lobby:activity', payload))
    this.onLobbyActivity?.(payload)
  }

  returnToLobby(): void {
    this.transport.broadcast(makeMessage('room:lobby', {}))
  }

  private seatForPeer(peerId: string): Seat | null {
    return this.seats.find((s) => s.peerId === peerId) ?? null
  }

  private playerIdForPeer(peerId: string): PlayerId | null {
    const seat = this.seats.find((s) => s.peerId === peerId && s.playerId !== null)
    return seat ? seat.playerId : null
  }

  updateSeats(seats: Seat[]): void {
    this.seats = seats
    this.transport.broadcast(makeMessage('roster', { seats: this.seats }))
  }

  sendChat(text: string, playerId: PlayerId | null = null): void {
    const trimmed = text.trim()
    if (!trimmed) return
    const seat =
      (playerId !== null ? this.seats.find((s) => s.playerId === playerId) : undefined) ??
      this.seats.find((s) => s.isHost)
    const payload: ChatPayload = {
      from: seat?.name ?? 'Host',
      text: trimmed.slice(0, 2000),
      ts: Date.now(),
    }
    this.transport.broadcast(makeMessage('chat', payload))
    this.onChat?.(payload)
  }

  sendReaction(kind: NetReactionKind, playerId: PlayerId | null = null): void {
    const seat =
      (playerId !== null ? this.seats.find((s) => s.playerId === playerId) : undefined) ??
      this.seats.find((s) => s.isHost)
    const payload: ReactionPayload = {
      from: seat?.name ?? 'Host',
      playerId: seat?.playerId ?? playerId,
      kind,
      ts: Date.now(),
    }
    this.transport.broadcast(makeMessage('reaction', payload))
    this.onReaction?.(payload)
  }

  sendPing(peerId: string, ts: number = Date.now()): void {
    this.transport.send(peerId, makeMessage('ping', { ts }))
  }

  sendSnapshot(peerId: string): void {
    const msg = makeMessage('snapshot', {
      seats: this.seats,
      state: this.game.state,
      board: this.game.board,
      decks: this.game.decks,
      hash: hashState(this.game.state),
      boardId: this.game.board.id,
      modeId: this.game.state.modeId,
    })
    this.transport.send(peerId, msg)
  }

  broadcastSnapshot(): void {
    const msg = makeMessage('snapshot', {
      seats: this.seats,
      state: this.game.state,
      board: this.game.board,
      decks: this.game.decks,
      hash: hashState(this.game.state),
      boardId: this.game.board.id,
      modeId: this.game.state.modeId,
    })
    this.transport.broadcast(msg)
  }

  requestHashCheck(): void {
    this.transport.broadcast(makeMessage('hashCheck', { seq: this.game.state.seq }))
  }

  submitLocalCommand(command: Command): GameEvent[] {
    const step = apply(this.game, command)
    this.game = step.game
    const hash = hashState(this.game.state)
    this.transport.broadcast(
      makeMessage('commandAccepted', {
        seq: this.game.state.seq,
        hash,
        events: step.events,
        playerId: command.player,
        command,
      }),
    )
    this.onUpdate?.(this.game, step.events)
    return step.events
  }

  handleMessage(peerId: string, message: Message): void {
    switch (message.type) {
      case 'command': {
        const assigned = this.playerIdForPeer(peerId)
        if (assigned === null || message.payload.command.player !== assigned) {
          this.onError?.(peerId, 'forbidden', 'peer does not control that player')
          this.transport.send(
            peerId,
            makeMessage('error', {
              code: 'forbidden',
              message: 'peer does not control that player',
              fatal: false,
            }),
          )
          return
        }
        // Time is kept by the host alone; a guest's clock must not end an auction.
        if (message.payload.command.type === 'hammer') {
          this.transport.send(
            peerId,
            makeMessage('error', {
              code: 'forbidden',
              message: 'only the host closes an auction',
              fatal: false,
            }),
          )
          return
        }
        try {
          this.submitLocalCommand(message.payload.command)
        } catch (err) {
          const text = err instanceof IllegalMoveError ? err.message : 'command failed'
          this.onError?.(peerId, 'illegal_move', text)
          this.transport.send(
            peerId,
            makeMessage('error', { code: 'illegal_move', message: text, fatal: false }),
          )
        }
        return
      }
      case 'hashReport': {
        const { seq, hash, lastSeq } = message.payload
        if (
          lastSeq !== this.game.state.seq ||
          seq !== this.game.state.seq ||
          hash !== hashState(this.game.state)
        ) {
          this.sendSnapshot(peerId)
        }
        return
      }
      case 'chat': {
        const seat = this.seatForPeer(peerId)
        if (!seat) return
        if (!this.allowRate(this.chatTimestamps, peerId, CHAT_MAX_PER_WINDOW)) {
          this.onError?.(peerId, 'rate_limited', 'too many chat messages')
          this.transport.send(
            peerId,
            makeMessage('error', {
              code: 'rate_limited',
              message: 'too many chat messages',
              fatal: false,
            }),
          )
          return
        }
        const text = message.payload.text.trim()
        if (!text) return
        const payload: ChatPayload = {
          from: seat.name,
          text: text.slice(0, 2000),
          ts: this.now(),
        }
        this.transport.broadcast(makeMessage('chat', payload))
        this.onChat?.(payload)
        return
      }
      case 'reaction': {
        const seat = this.seatForPeer(peerId)
        if (!seat) return
        if (!this.allowRate(this.reactionTimestamps, peerId, REACTION_MAX_PER_WINDOW)) {
          this.onError?.(peerId, 'rate_limited', 'too many reactions')
          this.transport.send(
            peerId,
            makeMessage('error', {
              code: 'rate_limited',
              message: 'too many reactions',
              fatal: false,
            }),
          )
          return
        }
        const payload: ReactionPayload = {
          from: seat.name,
          playerId: seat.playerId,
          kind: message.payload.kind,
          ts: this.now(),
        }
        this.transport.broadcast(makeMessage('reaction', payload))
        this.onReaction?.(payload)
        return
      }
      case 'lobby:activity': {
        if (message.payload.kind !== 'rematchVote') return
        const seat = this.seatForPeer(peerId)
        if (!seat) return
        if (!this.allowRate(this.reactionTimestamps, peerId, REACTION_MAX_PER_WINDOW)) {
          this.onError?.(peerId, 'rate_limited', 'too many rematch votes')
          this.transport.send(
            peerId,
            makeMessage('error', {
              code: 'rate_limited',
              message: 'too many rematch votes',
              fatal: false,
            }),
          )
          return
        }
        const payload: LobbyActivityPayload = {
          kind: 'rematchVote',
          fromPeerId: peerId,
          fromName: seat.name,
          ts: this.now(),
        }
        this.broadcastLobbyActivity(payload)
        return
      }
      case 'ping':
        this.transport.send(peerId, makeMessage('pong', { ts: message.payload.ts }))
        return
      case 'pong':
        this.onPong?.(peerId, message.payload.ts)
        return
      default:
        return
    }
  }
}

export interface DesyncInfo {
  seq: number
  expected: string
  actual: string
}

export interface PeerSessionOptions {
  send: (message: Message) => void
  onState?: (game: Game, seats: Seat[]) => void
  onEvents?: (events: GameEvent[]) => void
  onChat?: (payload: ChatPayload) => void
  onReaction?: (payload: ReactionPayload) => void
  onLobbyActivity?: (payload: LobbyActivityPayload) => void
  onReturnToLobby?: () => void
  onPong?: (ts: number) => void
  onDesync?: (info: DesyncInfo) => void
  onError?: (code: string, message: string) => void
}

export class PeerSession {
  game: Game | null = null
  seats: Seat[] = []
  private clientSeq = 0
  private readonly sendFn: (message: Message) => void
  private readonly onState?: (game: Game, seats: Seat[]) => void
  private readonly onEvents?: (events: GameEvent[]) => void
  private readonly onChat?: (payload: ChatPayload) => void
  private readonly onReaction?: (payload: ReactionPayload) => void
  private readonly onLobbyActivity?: (payload: LobbyActivityPayload) => void
  private readonly onReturnToLobby?: () => void
  private readonly onPong?: (ts: number) => void
  private readonly onDesync?: (info: DesyncInfo) => void
  private readonly onError?: (code: string, message: string) => void

  constructor(options: PeerSessionOptions) {
    this.sendFn = options.send
    this.onState = options.onState
    this.onEvents = options.onEvents
    this.onChat = options.onChat
    this.onReaction = options.onReaction
    this.onLobbyActivity = options.onLobbyActivity
    this.onReturnToLobby = options.onReturnToLobby
    this.onPong = options.onPong
    this.onDesync = options.onDesync
    this.onError = options.onError
  }

  sendCommand(command: Command): void {
    this.clientSeq += 1
    this.sendFn(makeMessage('command', { clientSeq: this.clientSeq, command }))
  }

  sendChat(text: string, from: string | null = null): void {
    const trimmed = text.trim()
    if (!trimmed) return
    this.sendFn(makeMessage('chat', { from, text: trimmed.slice(0, 2000), ts: Date.now() }))
  }

  sendReaction(
    kind: NetReactionKind,
    from: string | null = null,
    playerId: PlayerId | null = null,
  ): void {
    this.sendFn(makeMessage('reaction', { from, playerId, kind, ts: Date.now() }))
  }

  sendLobbyActivity(payload: LobbyActivityPayload): void {
    this.sendFn(makeMessage('lobby:activity', payload))
  }

  sendPing(ts: number = Date.now()): void {
    this.sendFn(makeMessage('ping', { ts }))
  }

  private reportDesync(seq: number, expected: string, actual: string): void {
    this.onDesync?.({ seq, expected, actual })
    this.sendFn(
      makeMessage('hashReport', {
        seq,
        hash: actual,
        lastSeq: this.game ? this.game.state.seq : 0,
      }),
    )
  }

  handleMessage(message: Message): void {
    switch (message.type) {
      case 'snapshot': {
        const { board, decks, state, seats, hash } = message.payload
        this.seats = seats
        this.game = { board, decks, state }
        const actual = hashState(state)
        if (actual !== hash) {
          this.reportDesync(state.seq, hash, actual)
        }
        this.onState?.(this.game, this.seats)
        return
      }
      case 'roster': {
        this.seats = message.payload.seats
        if (this.game) {
          this.onState?.(this.game, this.seats)
        }
        return
      }
      case 'commandAccepted': {
        const { seq, hash, events, command } = message.payload
        if (!this.game || !command) {
          this.reportDesync(seq, hash, this.game ? hashState(this.game.state) : 'none')
          return
        }
        try {
          const step = apply(this.game, command)
          this.game = step.game
          const actual = hashState(this.game.state)
          if (actual !== hash || this.game.state.seq !== seq) {
            this.reportDesync(seq, hash, actual)
          }
          this.onEvents?.(events)
          this.onState?.(this.game, this.seats)
        } catch {
          this.reportDesync(seq, hash, hashState(this.game.state))
        }
        return
      }
      case 'hashCheck': {
        if (!this.game) return
        this.sendFn(
          makeMessage('hashReport', {
            seq: message.payload.seq,
            hash: hashState(this.game.state),
            lastSeq: this.game.state.seq,
          }),
        )
        return
      }
      case 'chat':
        this.onChat?.(message.payload)
        return
      case 'reaction':
        this.onReaction?.(message.payload)
        return
      case 'lobby:activity':
        this.onLobbyActivity?.(message.payload)
        return
      case 'room:lobby':
        this.game = null
        this.onReturnToLobby?.()
        return
      case 'ping':
        this.sendFn(makeMessage('pong', { ts: message.payload.ts }))
        return
      case 'pong':
        this.onPong?.(message.payload.ts)
        return
      case 'error':
        this.onError?.(message.payload.code, message.payload.message)
        return
      default:
        return
    }
  }
}
