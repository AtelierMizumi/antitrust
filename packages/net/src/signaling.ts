import {
  decodeMessage,
  encodeMessage,
  type Message,
  makeMessage,
  type SignalData,
} from './protocol'

/** Plain text, not an envelope: the room server answers it without waking up. */
export const KEEPALIVE_PING = 'ping'
export const KEEPALIVE_PONG = 'pong'

/** Minimal WebSocket-shaped interface so signaling is easy to mock in tests. */
export interface SocketLike {
  send(data: string): void
  close(): void
  onMessage(handler: (data: string) => void): void
  onClose(handler: () => void): void
}

export interface SignalingClientOptions {
  onMessage: (message: Message) => void
  onClose?: () => void
  onError?: (error: unknown) => void
}

export class SignalingClient {
  constructor(
    private readonly socket: SocketLike,
    private readonly options: SignalingClientOptions,
  ) {
    this.socket.onMessage((raw) => {
      if (raw === KEEPALIVE_PONG) return
      try {
        this.options.onMessage(decodeMessage(raw))
      } catch (err) {
        this.options.onError?.(err)
      }
    })
    this.socket.onClose(() => {
      this.options.onClose?.()
    })
  }

  send(message: Message): void {
    this.socket.send(encodeMessage(message))
  }

  keepAlive(): void {
    this.socket.send(KEEPALIVE_PING)
  }

  createRoom(name: string, peerId: string, secret?: string): void {
    this.send(makeMessage('room:create', { name, peerId, secret }))
  }

  joinRoom(name: string, peerId: string, secret?: string): void {
    this.send(makeMessage('room:join', { name, peerId, secret }))
  }

  leaveRoom(): void {
    this.send(makeMessage('room:leave', {}))
  }

  kickPeer(peerId: string): void {
    this.send(makeMessage('room:kick', { peerId }))
  }

  sendSignal(to: string, data: SignalData): void {
    this.send(makeMessage('signal', { to, data }))
  }

  close(): void {
    this.socket.close()
  }
}
