import { DurableObject } from 'cloudflare:workers'
import { decodeMessage, encodeMessage, type Message, makeMessage, type Seat } from '@antitrust/net'

const MAX_PEERS = 30
const MAX_MESSAGE_CHARS = 65_536
const RATE_WINDOW_MS = 10_000
const MAX_MESSAGES_PER_WINDOW = 60

interface PeerAttachment {
  peerId: string
  name: string
  isHost: boolean
}

function isPeerAttachment(value: unknown): value is PeerAttachment {
  if (!value || typeof value !== 'object') return false
  const rec = value as Record<string, unknown>
  return (
    typeof rec.peerId === 'string' &&
    typeof rec.name === 'string' &&
    typeof rec.isHost === 'boolean'
  )
}

function readAttachment(ws: WebSocket): PeerAttachment | null {
  try {
    const raw = ws.deserializeAttachment()
    return isPeerAttachment(raw) ? raw : null
  } catch {
    return null
  }
}

function sendJson(ws: WebSocket, message: Message): void {
  try {
    ws.send(encodeMessage(message))
  } catch {
    // Socket may already be closing; ignore send failure.
  }
}

function sendError(ws: WebSocket, code: string, message: string, fatal = false): void {
  sendJson(ws, makeMessage('error', { code, message, fatal }))
}

function closeSafe(ws: WebSocket, code = 1000, reason = 'closed'): void {
  try {
    ws.close(code, reason)
  } catch {
    // Ignore if already closed.
  }
}

export class RoomSignalingDO extends DurableObject {
  private readonly socketTimestamps = new WeakMap<WebSocket, number[]>()

  private allowMessage(ws: WebSocket): boolean {
    const now = Date.now()
    const cutoff = now - RATE_WINDOW_MS
    const list = (this.socketTimestamps.get(ws) ?? []).filter((ts) => ts > cutoff)
    if (list.length >= MAX_MESSAGES_PER_WINDOW) {
      this.socketTimestamps.set(ws, list)
      return false
    }
    list.push(now)
    this.socketTimestamps.set(ws, list)
    return true
  }

  private getPeers(): Array<{ ws: WebSocket; info: PeerAttachment }> {
    const out: Array<{ ws: WebSocket; info: PeerAttachment }> = []
    for (const ws of this.ctx.getWebSockets()) {
      const info = readAttachment(ws)
      if (info) out.push({ ws, info })
    }
    return out
  }

  private buildRoster(): Seat[] {
    const peers = this.getPeers()
    // Keep host first so clients see a stable seat ordering.
    peers.sort((a, b) => Number(b.info.isHost) - Number(a.info.isHost))
    return peers.map(({ info }) => ({
      peerId: info.peerId,
      name: info.name,
      isHost: info.isHost,
      isBot: false,
      playerId: null,
    }))
  }

  private broadcastRoster(): void {
    const msg = makeMessage('roster', { seats: this.buildRoster() })
    for (const { ws } of this.getPeers()) {
      sendJson(ws, msg)
    }
  }

  private findPeer(peerId: string): { ws: WebSocket; info: PeerAttachment } | null {
    for (const entry of this.getPeers()) {
      if (entry.info.peerId === peerId) return entry
    }
    return null
  }

  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected Upgrade: websocket', { status: 426 })
    }

    const pair = new WebSocketPair()
    const [client, server] = Object.values(pair) as [WebSocket, WebSocket]
    this.ctx.acceptWebSocket(server)
    server.serializeAttachment(null)

    return new Response(null, { status: 101, webSocket: client })
  }

  override async webSocketMessage(ws: WebSocket, rawMessage: string | ArrayBuffer): Promise<void> {
    if (typeof rawMessage !== 'string') {
      sendError(ws, 'bad_message', 'binary messages are not supported', false)
      return
    }
    if (rawMessage.length > MAX_MESSAGE_CHARS) {
      sendError(ws, 'bad_message', 'message too large', false)
      return
    }
    if (!this.allowMessage(ws)) {
      sendError(ws, 'rate_limited', 'too many signaling messages', false)
      return
    }

    let message: Message
    try {
      message = decodeMessage(rawMessage)
    } catch {
      sendError(ws, 'bad_message', 'invalid protocol envelope', false)
      return
    }

    switch (message.type) {
      case 'room:create': {
        const { name, peerId } = message.payload
        const peers = this.getPeers()
        const existingSame = peers.find((p) => p.info.peerId === peerId)
        const existingHost = peers.find((p) => p.info.isHost && p.info.peerId !== peerId)

        if (existingHost) {
          sendError(ws, 'room_exists', 'room already exists', true)
          return
        }

        if (existingSame && existingSame.ws !== ws) {
          existingSame.ws.serializeAttachment(null)
          closeSafe(existingSame.ws, 1000, 'replaced')
        }

        const isHost = existingSame ? existingSame.info.isHost : true
        ws.serializeAttachment({ peerId, name, isHost } satisfies PeerAttachment)
        sendJson(ws, makeMessage('room:joined', { peerId, isHost }))
        this.broadcastRoster()
        return
      }

      case 'room:join': {
        const { name, peerId } = message.payload
        const peers = this.getPeers()
        const existingSame = peers.find((p) => p.info.peerId === peerId)
        const hasHost = peers.some((p) => p.info.isHost)
        if (peers.length === 0 || (!hasHost && !existingSame)) {
          sendError(ws, 'room_not_found', 'room not found', true)
          return
        }

        if (!existingSame && peers.length >= MAX_PEERS) {
          sendError(ws, 'room_full', 'room is full', true)
          return
        }

        const isHost = existingSame ? existingSame.info.isHost : false
        if (existingSame && existingSame.ws !== ws) {
          existingSame.ws.serializeAttachment(null)
          closeSafe(existingSame.ws, 1000, 'replaced')
        }

        ws.serializeAttachment({ peerId, name, isHost } satisfies PeerAttachment)
        sendJson(ws, makeMessage('room:joined', { peerId, isHost }))
        this.broadcastRoster()
        return
      }

      case 'room:leave': {
        const hadAttachment = readAttachment(ws) !== null
        ws.serializeAttachment(null)
        closeSafe(ws, 1000, 'left')
        if (hadAttachment) {
          this.broadcastRoster()
        }
        return
      }

      case 'room:kick': {
        const sender = readAttachment(ws)
        if (!sender?.isHost) {
          sendError(ws, 'forbidden', 'only the host can kick peers', false)
          return
        }
        const target = this.findPeer(message.payload.peerId)
        if (!target || target.info.peerId === sender.peerId) {
          return
        }
        target.ws.serializeAttachment(null)
        sendError(target.ws, 'kicked', 'removed by host', true)
        closeSafe(target.ws, 1000, 'kicked')
        this.broadcastRoster()
        return
      }

      case 'signal': {
        const sender = readAttachment(ws)
        if (!sender) {
          sendError(ws, 'not_joined', 'join a room before signaling', false)
          return
        }
        const targetPeerId = message.payload.to
        if (!targetPeerId) {
          sendError(ws, 'bad_message', 'signal must specify target peerId', false)
          return
        }
        const target = this.findPeer(targetPeerId)
        if (!target) {
          sendError(ws, 'peer_not_found', 'target peer not in room', false)
          return
        }
        // Always stamp `from` server-side and strip `to`.
        sendJson(
          target.ws,
          makeMessage('signal', {
            from: sender.peerId,
            data: message.payload.data,
          }),
        )
        return
      }

      case 'ping': {
        sendJson(ws, makeMessage('pong', { ts: message.payload.ts }))
        return
      }

      default: {
        // Strictly reject game-state envelopes on the stateless signaling edge.
        sendError(ws, 'bad_message', `message type "${message.type}" is not allowed on edge`, false)
        return
      }
    }
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    const hadAttachment = readAttachment(ws) !== null
    ws.serializeAttachment(null)
    if (hadAttachment) {
      this.broadcastRoster()
    }
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    const hadAttachment = readAttachment(ws) !== null
    ws.serializeAttachment(null)
    closeSafe(ws, 1011, 'socket_error')
    if (hadAttachment) {
      this.broadcastRoster()
    }
  }
}
