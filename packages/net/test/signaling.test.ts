import { describe, expect, it } from 'vitest'
import {
  encodeMessage,
  makeMessage,
  SignalingClient,
  type SocketLike,
  sdpOfferSignal,
} from '../src'

class MockSocket implements SocketLike {
  sent: string[] = []
  private messageHandlers: Array<(data: string) => void> = []
  private closeHandlers: Array<() => void> = []
  closed = false

  send(data: string): void {
    this.sent.push(data)
  }

  close(): void {
    this.closed = true
    for (const h of this.closeHandlers) h()
  }

  onMessage(handler: (data: string) => void): void {
    this.messageHandlers.push(handler)
  }

  onClose(handler: () => void): void {
    this.closeHandlers.push(handler)
  }

  emitMessage(raw: string): void {
    for (const h of this.messageHandlers) h(raw)
  }
}

describe('SignalingClient', () => {
  it('sends room:create, room:join, signal, and dispatches incoming validated messages', () => {
    const ws = new MockSocket()
    const received: string[] = []
    const errors: unknown[] = []

    const client = new SignalingClient(ws, {
      onMessage(msg) {
        received.push(msg.type)
      },
      onError(err) {
        errors.push(err)
      },
    })

    client.createRoom('Host', 'peer_host_1')
    client.joinRoom('Guest', 'peer_guest_2')
    client.sendSignal('peer_guest_2', sdpOfferSignal('v=0\r\n'))
    client.leaveRoom()

    expect(ws.sent).toHaveLength(4)
    expect(JSON.parse(ws.sent[0] ?? '{}').type).toBe('room:create')
    expect(JSON.parse(ws.sent[1] ?? '{}').type).toBe('room:join')
    expect(JSON.parse(ws.sent[2] ?? '{}').type).toBe('signal')
    expect(JSON.parse(ws.sent[3] ?? '{}').type).toBe('room:leave')

    ws.emitMessage(
      encodeMessage(makeMessage('room:joined', { peerId: 'peer_guest_2', isHost: false })),
    )
    ws.emitMessage('not-json{{{')
    expect(received).toEqual(['room:joined'])
    expect(errors).toHaveLength(1)

    client.close()
    expect(ws.closed).toBe(true)
  })
})
