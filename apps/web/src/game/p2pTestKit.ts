import {
  decodeMessage,
  encodeMessage,
  KEEPALIVE_PING,
  type Message,
  makeMessage,
  type Seat as NetSeat,
  type RtcDataChannelLike,
  type RtcFactory,
  type RtcIceCandidateInit,
  type RtcPeerConnectionLike,
  type RtcSessionDescriptionInit,
  type SocketLike,
} from '@antitrust/net'

// ---------------------------------------------------------------------------
// In-memory signaling hub + paired WebRTC mock for P2pRoomClient tests
// ---------------------------------------------------------------------------

export class HubSocket implements SocketLike {
  peerId: string | null = null
  name = ''
  isHost = false
  closed = false
  onRaw: ((data: string) => void) | null = null
  private msgHandlers: Array<(data: string) => void> = []
  private closeHandlers: Array<() => void> = []

  constructor(private readonly hub: InMemoryHub) {}

  send(data: string): void {
    if (this.closed) return
    this.onRaw?.(data)
    if (data === KEEPALIVE_PING) return
    this.hub.handleClientMessage(this, decodeMessage(data))
  }

  close(): void {
    if (this.closed) return
    this.closed = true
    this.hub.handleDisconnect(this)
    for (const h of this.closeHandlers) h()
  }

  deliver(message: Message): void {
    if (this.closed) return
    const raw = encodeMessage(message)
    for (const h of this.msgHandlers) h(raw)
  }

  onMessage(handler: (data: string) => void): void {
    this.msgHandlers.push(handler)
  }

  onClose(handler: () => void): void {
    this.closeHandlers.push(handler)
  }
}

export class InMemoryHub {
  sockets = new Set<HubSocket>()

  createSocket(): HubSocket {
    const s = new HubSocket(this)
    this.sockets.add(s)
    return s
  }

  roster(): NetSeat[] {
    return [...this.sockets]
      .filter((s) => s.peerId !== null && !s.closed)
      .sort((a, b) => Number(b.isHost) - Number(a.isHost))
      .map((s) => ({
        peerId: s.peerId,
        name: s.name,
        isHost: s.isHost,
        isBot: false,
        playerId: null,
      }))
  }

  broadcastRoster(): void {
    const msg = makeMessage('roster', { seats: this.roster() })
    for (const s of this.sockets) {
      if (s.peerId && !s.closed) s.deliver(msg)
    }
  }

  handleClientMessage(sender: HubSocket, msg: Message): void {
    if (msg.type === 'room:create') {
      sender.peerId = msg.payload.peerId
      sender.name = msg.payload.name
      sender.isHost = true
      sender.deliver(makeMessage('room:joined', { peerId: sender.peerId, isHost: true }))
      this.broadcastRoster()
    } else if (msg.type === 'room:join') {
      sender.peerId = msg.payload.peerId
      sender.name = msg.payload.name
      sender.isHost = false
      sender.deliver(makeMessage('room:joined', { peerId: sender.peerId, isHost: false }))
      this.broadcastRoster()
    } else if (msg.type === 'room:leave') {
      sender.close()
    } else if (msg.type === 'signal' && sender.peerId && msg.payload.to) {
      for (const s of this.sockets) {
        if (s.peerId === msg.payload.to && !s.closed) {
          s.deliver(makeMessage('signal', { from: sender.peerId, data: msg.payload.data }))
        }
      }
    }
  }

  handleDisconnect(socket: HubSocket): void {
    this.sockets.delete(socket)
    if (socket.peerId) {
      this.broadcastRoster()
    }
  }
}

class MockDataChannel implements RtcDataChannelLike {
  readyState: 'connecting' | 'open' | 'closing' | 'closed' = 'connecting'
  onopen: (() => void) | null = null
  onclose: (() => void) | null = null
  onerror: ((err: unknown) => void) | null = null
  onmessage: ((ev: { data: string }) => void) | null = null
  remote: MockDataChannel | null = null

  constructor(readonly label: string) {}

  openNow(): void {
    if (this.readyState !== 'connecting') return
    this.readyState = 'open'
    this.onopen?.()
  }

  send(data: string): void {
    if (this.readyState !== 'open') return
    if (this.remote?.readyState === 'open') {
      this.remote.onmessage?.({ data })
    }
  }

  close(): void {
    if (this.readyState === 'closed') return
    this.readyState = 'closed'
    this.onclose?.()
    if (this.remote && this.remote.readyState !== 'closed') {
      this.remote.readyState = 'closed'
      this.remote.onclose?.()
    }
  }
}

export function createPairedRtcPool() {
  const offers = new Map<string, MockPeerConnection>()
  let seq = 0

  class MockPeerConnection implements RtcPeerConnectionLike {
    onicecandidate: ((ev: { candidate: RtcIceCandidateInit | null }) => void) | null = null
    ondatachannel: ((ev: { channel: RtcDataChannelLike }) => void) | null = null
    onconnectionstatechange: (() => void) | null = null
    connectionState = 'new'
    localChannel: MockDataChannel | null = null
    id: string
    peer: MockPeerConnection | null = null

    constructor() {
      seq += 1
      this.id = `pc_${seq}`
    }

    createDataChannel(label: string): RtcDataChannelLike {
      const ch = new MockDataChannel(label)
      this.localChannel = ch
      return ch
    }

    async createOffer(): Promise<RtcSessionDescriptionInit> {
      offers.set(this.id, this)
      return { type: 'offer', sdp: this.id }
    }

    async createAnswer(): Promise<RtcSessionDescriptionInit> {
      return { type: 'answer', sdp: this.id }
    }

    async setLocalDescription(): Promise<void> {}

    async setRemoteDescription(desc: RtcSessionDescriptionInit): Promise<void> {
      if (desc.type === 'offer') {
        const offerPc = offers.get(desc.sdp)
        if (offerPc) {
          this.peer = offerPc
          offerPc.peer = this
        }
      } else if (desc.type === 'answer' && this.localChannel && this.peer) {
        const remoteCh = new MockDataChannel(this.localChannel.label)
        this.localChannel.remote = remoteCh
        remoteCh.remote = this.localChannel
        this.connectionState = 'connected'
        this.peer.connectionState = 'connected'
        this.peer.ondatachannel?.({ channel: remoteCh })
        this.localChannel.openNow()
        remoteCh.openNow()
      }
    }

    async addIceCandidate(): Promise<void> {}

    close(): void {
      this.connectionState = 'closed'
      this.localChannel?.close()
    }
  }

  let offerAttempts = 0
  let blocked = false
  const guestPcs: MockPeerConnection[] = []
  const rtcFactory: RtcFactory = () => {
    const pc = new MockPeerConnection()
    const origOffer = pc.createOffer.bind(pc)
    pc.createOffer = async () => {
      offerAttempts += 1
      guestPcs.push(pc)
      if (blocked) {
        // What ICE reports, some seconds later, when no route between two networks exists.
        globalThis.setTimeout(() => {
          if (pc.connectionState === 'closed') return
          pc.connectionState = 'failed'
          pc.onconnectionstatechange?.()
        }, 3000)
        return { type: 'offer', sdp: 'unreachable' }
      }
      return origOffer()
    }
    return pc
  }

  return {
    rtcFactory,
    getOfferAttempts: () => offerAttempts,
    blockLinks: () => {
      blocked = true
    },
    unblockLinks: () => {
      blocked = false
    },
    /** Cuts the nth guest connection that was ever opened, leaving signaling alive. */
    dropGuestLink: (n: number) => guestPcs[n]?.localChannel?.close(),
  }
}

export async function flush(rounds = 12): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await Promise.resolve()
  }
}

/** Follows the real room server's rules for host hand-over, taken rooms and empty rooms. */
export class StrictHub extends InMemoryHub {
  private order: string[] = []

  private live(): HubSocket[] {
    return [...this.sockets].filter((s) => s.peerId !== null && !s.closed)
  }

  override handleClientMessage(sender: HubSocket, msg: Message): void {
    if (msg.type !== 'room:create' && msg.type !== 'room:join') {
      super.handleClientMessage(sender, msg)
      return
    }
    const { peerId, name } = msg.payload
    const same = this.live().find((s) => s.peerId === peerId)
    const others = this.live().filter((s) => s.peerId !== peerId)
    const refuse = (code: string) =>
      sender.deliver(makeMessage('error', { code, message: code, fatal: true }))
    if (msg.type === 'room:create' && others.some((s) => s.isHost)) {
      refuse('room_exists')
      return
    }
    if (msg.type === 'room:join' && !same && !others.some((s) => s.isHost)) {
      refuse('room_not_found')
      return
    }
    const isHost = same ? same.isHost : msg.type === 'room:create'
    if (same && same !== sender) {
      same.peerId = null
      same.close()
    }
    if (!same) this.order.push(peerId)
    sender.peerId = peerId
    sender.name = name
    sender.isHost = isHost
    sender.deliver(makeMessage('room:joined', { peerId, isHost }))
    this.broadcastRoster()
  }

  override handleDisconnect(socket: HubSocket): void {
    this.sockets.delete(socket)
    if (!socket.peerId) return
    this.order = this.order.filter((id) => id !== socket.peerId)
    const next = this.live().find((s) => s.peerId === this.order[0])
    if (socket.isHost && next?.peerId) {
      next.isHost = true
      for (const s of this.live())
        s.deliver(makeMessage('hostMigration', { newHostPeerId: next.peerId }))
    }
    this.broadcastRoster()
  }
}
