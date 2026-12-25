import {
  apply,
  type Command,
  type Game,
  type GameEvent,
  hashState,
  IllegalMoveError,
  type PlayerId,
} from '@antitrust/engine'
import { type Message, makeMessage, type Seat } from './protocol'

export interface PeerTransport {
  send(peerId: string, message: Message): void
  broadcast(message: Message): void
}

export interface HostSessionOptions {
  game: Game
  seats: Seat[]
  transport: PeerTransport
  onUpdate?: (game: Game, events: GameEvent[]) => void
  onError?: (peerId: string, code: string, message: string) => void
}

export class HostSession {
  game: Game
  seats: Seat[]
  private readonly transport: PeerTransport
  private readonly onUpdate?: (game: Game, events: GameEvent[]) => void
  private readonly onError?: (peerId: string, code: string, message: string) => void

  constructor(options: HostSessionOptions) {
    this.game = options.game
    this.seats = options.seats
    this.transport = options.transport
    this.onUpdate = options.onUpdate
    this.onError = options.onError
  }

  private playerIdForPeer(peerId: string): PlayerId | null {
    const seat = this.seats.find((s) => s.peerId === peerId && s.playerId !== null)
    return seat ? seat.playerId : null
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
        const { seq, hash } = message.payload
        if (seq === this.game.state.seq && hash !== hashState(this.game.state)) {
          this.sendSnapshot(peerId)
        }
        return
      }
      case 'ping':
        this.transport.send(peerId, makeMessage('pong', { ts: message.payload.ts }))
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
  private readonly onDesync?: (info: DesyncInfo) => void
  private readonly onError?: (code: string, message: string) => void

  constructor(options: PeerSessionOptions) {
    this.sendFn = options.send
    this.onState = options.onState
    this.onEvents = options.onEvents
    this.onDesync = options.onDesync
    this.onError = options.onError
  }

  sendCommand(command: Command): void {
    this.clientSeq += 1
    this.sendFn(makeMessage('command', { clientSeq: this.clientSeq, command }))
  }

  handleMessage(message: Message): void {
    switch (message.type) {
      case 'snapshot': {
        const { board, decks, state, seats, hash } = message.payload
        this.seats = seats
        this.game = { board, decks, state }
        const actual = hashState(state)
        if (actual !== hash) {
          this.onDesync?.({ seq: state.seq, expected: hash, actual })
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
          this.onDesync?.({
            seq,
            expected: hash,
            actual: this.game ? hashState(this.game.state) : 'none',
          })
          return
        }
        try {
          const step = apply(this.game, command)
          this.game = step.game
          const actual = hashState(this.game.state)
          if (actual !== hash || this.game.state.seq !== seq) {
            this.onDesync?.({ seq, expected: hash, actual })
          }
          this.onEvents?.(events)
          this.onState?.(this.game, this.seats)
        } catch {
          this.onDesync?.({ seq, expected: hash, actual: hashState(this.game.state) })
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
      case 'ping':
        this.sendFn(makeMessage('pong', { ts: message.payload.ts }))
        return
      case 'error':
        this.onError?.(message.payload.code, message.payload.message)
        return
      default:
        return
    }
  }
}
