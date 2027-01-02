import { DurableObject } from 'cloudflare:workers'
import {
  decodeMessage,
  encodeMessage,
  KEEPALIVE_PING,
  KEEPALIVE_PONG,
  type Message,
  makeMessage,
  type Seat,
} from '@antitrust/net'
import type { Env } from './index'

const MAX_PEERS = 30
const MAX_MESSAGE_CHARS = 65_536
const RATE_WINDOW_MS = 10_000
/** A newly promoted host answers up to 29 guests at once, each with several ICE candidates. */
const MAX_MESSAGES_PER_WINDOW = 600
/** Clients ping every 10 s; one this quiet has lost its network without closing the socket. */
const SILENT_PEER_MS = 45_000
/** How long an empty room remembers its peers, so a seat stays reserved across a full outage. */
const EMPTY_ROOM_TTL_MS = 24 * 60 * 60 * 1000

/** Persisted per peer id. `secret` is null for clients that sent none: that id can't be reused. */
interface PeerClaim {
  secret: string | null
  kicked: boolean
}

const claimKey = (peerId: string): string => `peer:${peerId}`

interface PeerAttachment {
  peerId: string
  name: string
  isHost: boolean
  joinOrder: number
}

function isPeerAttachment(value: unknown): value is PeerAttachment {
  if (!value || typeof value !== 'object') return false
  const rec = value as Record<string, unknown>
  return (
    typeof rec.peerId === 'string' &&
    typeof rec.name === 'string' &&
    typeof rec.isHost === 'boolean' &&
    typeof rec.joinOrder === 'number'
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

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    // Answered by the runtime, so keep-alives never wake a sleeping room.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(KEEPALIVE_PING, KEEPALIVE_PONG))
  }

  /** Peers that vanished without a goodbye would otherwise keep the host role or a seat. */
  private dropSilentPeers(except: WebSocket): void {
    const silent = this.getPeers().filter(({ ws }) => {
      const seen = this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime()
      return ws !== except && seen !== undefined && Date.now() - seen >= SILENT_PEER_MS
    })
    if (silent.length === 0) return
    // Remove all of them before electing, or the host role could pass to another silent peer.
    for (const { ws } of silent) {
      ws.serializeAttachment(null)
      closeSafe(ws, 1001, 'silent')
    }
    this.settleRoom()
  }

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

  private nextJoinOrder(existing?: PeerAttachment): number {
    if (existing) return existing.joinOrder
    let max = 0
    for (const p of this.getPeers()) {
      if (p.info.joinOrder > max) max = p.info.joinOrder
    }
    return max + 1
  }

  /**
   * Peer ids are public, so reusing one needs the secret it was first claimed with.
   * Returns false after telling the socket why it was refused.
   */
  private async authorizePeer(
    ws: WebSocket,
    peerId: string,
    secret: string | undefined,
  ): Promise<boolean> {
    const claim = await this.ctx.storage.get<PeerClaim>(claimKey(peerId))
    const current = readAttachment(ws)
    if (current) {
      if (current.peerId === peerId) return true
      sendError(ws, 'already_joined', 'this socket already has a peer id', false)
      return false
    }
    if (claim && (claim.secret === null || claim.secret !== secret)) {
      sendError(ws, 'peer_id_taken', 'peer id belongs to another client', true)
      return false
    }
    if (claim?.kicked) {
      sendError(ws, 'kicked', 'removed by host', true)
      return false
    }
    return true
  }

  private async claimPeer(peerId: string, secret: string | undefined): Promise<void> {
    const key = claimKey(peerId)
    if (await this.ctx.storage.get<PeerClaim>(key)) return
    await this.ctx.storage.put<PeerClaim>(key, { secret: secret ?? null, kicked: false })
  }

  private async scheduleCleanupIfEmpty(): Promise<void> {
    if (this.getPeers().length > 0) return
    await this.ctx.storage.setAlarm(Date.now() + EMPTY_ROOM_TTL_MS)
  }

  override async alarm(): Promise<void> {
    // A populated room schedules a new alarm when its last peer leaves.
    if (this.getPeers().length > 0) return
    await this.ctx.storage.deleteAll()
  }

  private handlePeerRemoved(removed: PeerAttachment | null): void {
    if (removed) this.settleRoom()
  }

  /** After any departure: a room with peers always has a host, and everyone gets the roster. */
  private settleRoom(): void {
    const remaining = this.getPeers()
    if (!remaining.some((p) => p.info.isHost)) {
      remaining.sort((a, b) => a.info.joinOrder - b.info.joinOrder)
      const promoted = remaining[0]
      if (promoted) {
        promoted.info = { ...promoted.info, isHost: true }
        promoted.ws.serializeAttachment(promoted.info)
        const migMsg = makeMessage('hostMigration', { newHostPeerId: promoted.info.peerId })
        for (const { ws } of remaining) {
          sendJson(ws, migMsg)
        }
      }
    }
    this.broadcastRoster()
  }

  private buildRoster(): Seat[] {
    const peers = this.getPeers()
    // Keep host first, then ascending joinOrder for stable seat ordering.
    peers.sort(
      (a, b) =>
        Number(b.info.isHost) - Number(a.info.isHost) || a.info.joinOrder - b.info.joinOrder,
    )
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
        const { name, peerId, secret } = message.payload
        if (!(await this.authorizePeer(ws, peerId, secret))) return
        this.dropSilentPeers(ws)
        const peers = this.getPeers()
        const existingSame = peers.find((p) => p.info.peerId === peerId)
        const existingHost = peers.find((p) => p.info.isHost && p.info.peerId !== peerId)

        if (existingHost) {
          sendError(ws, 'room_exists', 'room already exists', true)
          return
        }

        if (existingSame && existingSame.ws !== ws) {
          existingSame.ws.serializeAttachment(null)
          sendError(existingSame.ws, 'replaced', 'room opened in another tab', true)
          closeSafe(existingSame.ws, 1000, 'replaced')
        }

        const isHost = existingSame ? existingSame.info.isHost : true
        const joinOrder = this.nextJoinOrder(existingSame?.info)
        ws.serializeAttachment({ peerId, name, isHost, joinOrder } satisfies PeerAttachment)
        await this.claimPeer(peerId, secret)
        sendJson(ws, makeMessage('room:joined', { peerId, isHost }))
        this.broadcastRoster()
        return
      }

      case 'room:join': {
        const { name, peerId, secret } = message.payload
        if (!(await this.authorizePeer(ws, peerId, secret))) return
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
        const joinOrder = this.nextJoinOrder(existingSame?.info)
        if (existingSame && existingSame.ws !== ws) {
          existingSame.ws.serializeAttachment(null)
          sendError(existingSame.ws, 'replaced', 'room opened in another tab', true)
          closeSafe(existingSame.ws, 1000, 'replaced')
        }

        ws.serializeAttachment({ peerId, name, isHost, joinOrder } satisfies PeerAttachment)
        await this.claimPeer(peerId, secret)
        sendJson(ws, makeMessage('room:joined', { peerId, isHost }))
        this.broadcastRoster()
        // Only now: if the host is the silent one, this peer may have to take over.
        this.dropSilentPeers(ws)
        return
      }

      case 'room:leave': {
        const removed = readAttachment(ws)
        ws.serializeAttachment(null)
        closeSafe(ws, 1000, 'left')
        this.handlePeerRemoved(removed)
        await this.scheduleCleanupIfEmpty()
        return
      }

      case 'room:kick': {
        const sender = readAttachment(ws)
        if (!sender?.isHost) {
          sendError(ws, 'forbidden', 'only the host can kick peers', false)
          return
        }
        const { peerId } = message.payload
        if (peerId === sender.peerId) return
        const claim = await this.ctx.storage.get<PeerClaim>(claimKey(peerId))
        if (claim) {
          await this.ctx.storage.put<PeerClaim>(claimKey(peerId), { ...claim, kicked: true })
        }
        const target = this.findPeer(peerId)
        if (!target) return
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
    const removed = readAttachment(ws)
    ws.serializeAttachment(null)
    this.handlePeerRemoved(removed)
    await this.scheduleCleanupIfEmpty()
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    const removed = readAttachment(ws)
    ws.serializeAttachment(null)
    closeSafe(ws, 1011, 'socket_error')
    this.handlePeerRemoved(removed)
    await this.scheduleCleanupIfEmpty()
  }
}
