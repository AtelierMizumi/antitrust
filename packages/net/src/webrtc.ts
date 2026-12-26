import {
  decodeMessage,
  encodeMessage,
  iceCandidateSignal,
  type Message,
  type SignalData,
  sdpAnswerSignal,
  sdpOfferSignal,
} from './protocol'
import type { PeerTransport } from './session'
import type { SocketLike } from './signaling'

export interface RtcIceServer {
  urls: string | string[]
  username?: string
  credential?: string
}

export interface RtcConfiguration {
  iceServers?: RtcIceServer[]
}

export interface RtcSessionDescriptionInit {
  type: 'offer' | 'answer'
  sdp: string
}

export interface RtcIceCandidateInit {
  candidate: string
  sdpMid: string | null
  sdpMLineIndex: number | null
}

export interface RtcDataChannelLike {
  readonly label: string
  readonly readyState: 'connecting' | 'open' | 'closing' | 'closed'
  onopen: (() => void) | null
  onclose: (() => void) | null
  onerror: ((err: unknown) => void) | null
  onmessage: ((ev: { data: string }) => void) | null
  send(data: string): void
  close(): void
}

export interface RtcPeerConnectionLike {
  onicecandidate: ((ev: { candidate: RtcIceCandidateInit | null }) => void) | null
  ondatachannel: ((ev: { channel: RtcDataChannelLike }) => void) | null
  onconnectionstatechange: (() => void) | null
  readonly connectionState: string
  createDataChannel(label: string, options?: { ordered?: boolean }): RtcDataChannelLike
  createOffer(): Promise<RtcSessionDescriptionInit>
  createAnswer(): Promise<RtcSessionDescriptionInit>
  setLocalDescription(desc: RtcSessionDescriptionInit): Promise<void>
  setRemoteDescription(desc: RtcSessionDescriptionInit): Promise<void>
  addIceCandidate(candidate: RtcIceCandidateInit): Promise<void>
  close(): void
}

export type RtcFactory = (config: RtcConfiguration) => RtcPeerConnectionLike

export const DEFAULT_ICE_SERVERS: RtcIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
]

function defaultRtcFactory(config: RtcConfiguration): RtcPeerConnectionLike {
  const Ctor = (
    globalThis as unknown as {
      RTCPeerConnection?: new (cfg: RtcConfiguration) => RtcPeerConnectionLike
    }
  ).RTCPeerConnection
  if (!Ctor) {
    throw new Error('RTCPeerConnection is not available in this environment')
  }
  return new Ctor(config)
}

interface HostPeerEntry {
  pc: RtcPeerConnectionLike | null
  dc: RtcDataChannelLike | null
  remoteDescSet: boolean
  pendingCandidates: RtcIceCandidateInit[]
  open: boolean
  closedNotified: boolean
}

export interface WebRtcStarHostOptions {
  iceServers?: RtcIceServer[]
  sendSignal: (toPeerId: string, data: SignalData) => void
  onPeerOpen?: (peerId: string) => void
  onPeerClose?: (peerId: string) => void
  onMessage: (peerId: string, message: Message) => void
  onError?: (peerId: string, error: unknown) => void
  rtcFactory?: RtcFactory
}

export class WebRtcStarHost implements PeerTransport {
  private readonly peers = new Map<string, HostPeerEntry>()
  private readonly iceServers: RtcIceServer[]
  private readonly rtcFactory: RtcFactory
  private readonly sendSignal: (toPeerId: string, data: SignalData) => void
  private readonly onPeerOpen?: (peerId: string) => void
  private readonly onPeerClose?: (peerId: string) => void
  private readonly onMessage: (peerId: string, message: Message) => void
  private readonly onError?: (peerId: string, error: unknown) => void

  constructor(options: WebRtcStarHostOptions) {
    this.iceServers = options.iceServers ?? DEFAULT_ICE_SERVERS
    this.rtcFactory = options.rtcFactory ?? defaultRtcFactory
    this.sendSignal = options.sendSignal
    this.onPeerOpen = options.onPeerOpen
    this.onPeerClose = options.onPeerClose
    this.onMessage = options.onMessage
    this.onError = options.onError
  }

  private getOrCreateBufferEntry(peerId: string): HostPeerEntry {
    const existing = this.peers.get(peerId)
    if (existing) return existing
    const entry: HostPeerEntry = {
      pc: null,
      dc: null,
      remoteDescSet: false,
      pendingCandidates: [],
      open: false,
      closedNotified: false,
    }
    this.peers.set(peerId, entry)
    return entry
  }

  private closeEntry(peerId: string, entry: HostPeerEntry, notify: boolean): void {
    const wasOpen = entry.open
    entry.open = false
    if (entry.dc) {
      entry.dc.onopen = null
      entry.dc.onclose = null
      entry.dc.onerror = null
      entry.dc.onmessage = null
      try {
        entry.dc.close()
      } catch {
        // ignore close errors on stale channels
      }
      entry.dc = null
    }
    if (entry.pc) {
      entry.pc.onicecandidate = null
      entry.pc.ondatachannel = null
      entry.pc.onconnectionstatechange = null
      try {
        entry.pc.close()
      } catch {
        // ignore close errors on stale connections
      }
      entry.pc = null
    }
    if (notify && wasOpen && !entry.closedNotified) {
      entry.closedNotified = true
      this.onPeerClose?.(peerId)
    }
  }

  private attachChannel(peerId: string, entry: HostPeerEntry, dc: RtcDataChannelLike): void {
    entry.dc = dc
    const handleOpen = () => {
      if (this.peers.get(peerId) !== entry) return
      if (entry.open) return
      entry.open = true
      this.onPeerOpen?.(peerId)
    }
    dc.onopen = handleOpen
    dc.onmessage = (ev) => {
      if (this.peers.get(peerId) !== entry) return
      try {
        this.onMessage(peerId, decodeMessage(String(ev.data)))
      } catch (err) {
        this.onError?.(peerId, err)
      }
    }
    dc.onerror = (err) => {
      if (this.peers.get(peerId) !== entry) return
      this.onError?.(peerId, err)
    }
    dc.onclose = () => {
      if (this.peers.get(peerId) !== entry) return
      const wasOpen = entry.open
      entry.open = false
      if (wasOpen && !entry.closedNotified) {
        entry.closedNotified = true
        this.onPeerClose?.(peerId)
      }
    }
    if (dc.readyState === 'open') {
      handleOpen()
    }
  }

  async handleSignal(fromPeerId: string, data: SignalData): Promise<void> {
    if (data.type === 'iceCandidate') {
      const entry = this.getOrCreateBufferEntry(fromPeerId)
      const candidate: RtcIceCandidateInit = {
        candidate: data.payload.candidate,
        sdpMid: data.payload.sdpMid,
        sdpMLineIndex: data.payload.sdpMLineIndex,
      }
      if (entry.pc && entry.remoteDescSet) {
        try {
          await entry.pc.addIceCandidate(candidate)
        } catch (err) {
          this.onError?.(fromPeerId, err)
        }
      } else {
        entry.pendingCandidates.push(candidate)
      }
      return
    }

    if (data.type !== 'sdpOffer') return

    // Preserve any early ICE candidates that arrived before the offer.
    const existing = this.peers.get(fromPeerId)
    const bufferedCandidates = existing && !existing.pc ? [...existing.pendingCandidates] : []
    if (existing) {
      this.closeEntry(fromPeerId, existing, false)
    }

    const pc = this.rtcFactory({ iceServers: this.iceServers })
    const entry: HostPeerEntry = {
      pc,
      dc: null,
      remoteDescSet: false,
      pendingCandidates: bufferedCandidates,
      open: false,
      closedNotified: false,
    }
    this.peers.set(fromPeerId, entry)

    pc.onicecandidate = (ev) => {
      if (this.peers.get(fromPeerId) !== entry) return
      const c = ev.candidate
      if (!c?.candidate) return
      this.sendSignal(
        fromPeerId,
        iceCandidateSignal(c.candidate, c.sdpMid ?? null, c.sdpMLineIndex ?? null),
      )
    }

    pc.ondatachannel = (ev) => {
      if (this.peers.get(fromPeerId) !== entry) return
      this.attachChannel(fromPeerId, entry, ev.channel)
    }

    pc.onconnectionstatechange = () => {
      if (this.peers.get(fromPeerId) !== entry) return
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        const wasOpen = entry.open
        entry.open = false
        if (wasOpen && !entry.closedNotified) {
          entry.closedNotified = true
          this.onPeerClose?.(fromPeerId)
        }
      }
    }

    try {
      await pc.setRemoteDescription({ type: 'offer', sdp: data.payload.sdp })
      if (this.peers.get(fromPeerId) !== entry) return
      entry.remoteDescSet = true
      const queued = entry.pendingCandidates.splice(0)
      for (const candidate of queued) {
        await pc.addIceCandidate(candidate)
      }
      const answer = await pc.createAnswer()
      if (this.peers.get(fromPeerId) !== entry) return
      await pc.setLocalDescription(answer)
      this.sendSignal(fromPeerId, sdpAnswerSignal(answer.sdp))
    } catch (err) {
      this.onError?.(fromPeerId, err)
    }
  }

  send(peerId: string, message: Message): void {
    const entry = this.peers.get(peerId)
    if (entry?.dc?.readyState !== 'open') return
    try {
      entry.dc.send(encodeMessage(message))
    } catch (err) {
      this.onError?.(peerId, err)
    }
  }

  broadcast(message: Message): void {
    const encoded = encodeMessage(message)
    for (const [peerId, entry] of this.peers) {
      if (entry.dc?.readyState !== 'open') continue
      try {
        entry.dc.send(encoded)
      } catch (err) {
        this.onError?.(peerId, err)
      }
    }
  }

  getConnectedPeerIds(): string[] {
    const ids: string[] = []
    for (const [peerId, entry] of this.peers) {
      if (entry.open && entry.dc?.readyState === 'open') ids.push(peerId)
    }
    return ids
  }

  removePeer(peerId: string): void {
    const entry = this.peers.get(peerId)
    if (!entry) return
    this.peers.delete(peerId)
    this.closeEntry(peerId, entry, true)
  }

  close(): void {
    for (const [peerId, entry] of [...this.peers.entries()]) {
      this.peers.delete(peerId)
      this.closeEntry(peerId, entry, true)
    }
  }
}

export interface WebRtcStarPeerOptions {
  iceServers?: RtcIceServer[]
  sendSignal: (toPeerId: string, data: SignalData) => void
  onOpen?: () => void
  onClose?: () => void
  onMessage: (message: Message) => void
  onError?: (error: unknown) => void
  rtcFactory?: RtcFactory
}

export class WebRtcStarPeer {
  private hostPeerId: string | null = null
  private pc: RtcPeerConnectionLike | null = null
  private dc: RtcDataChannelLike | null = null
  private remoteDescSet = false
  private pendingCandidates: RtcIceCandidateInit[] = []
  private outboundQueue: string[] = []
  private open = false
  private closedNotified = false
  private readonly iceServers: RtcIceServer[]
  private readonly rtcFactory: RtcFactory
  private readonly sendSignal: (toPeerId: string, data: SignalData) => void
  private readonly onOpen?: () => void
  private readonly onClose?: () => void
  private readonly onMessage: (message: Message) => void
  private readonly onError?: (error: unknown) => void

  constructor(options: WebRtcStarPeerOptions) {
    this.iceServers = options.iceServers ?? DEFAULT_ICE_SERVERS
    this.rtcFactory = options.rtcFactory ?? defaultRtcFactory
    this.sendSignal = options.sendSignal
    this.onOpen = options.onOpen
    this.onClose = options.onClose
    this.onMessage = options.onMessage
    this.onError = options.onError
  }

  private tearDown(notifyClose: boolean): void {
    const wasOpen = this.open
    this.open = false
    this.remoteDescSet = false
    if (this.dc) {
      this.dc.onopen = null
      this.dc.onclose = null
      this.dc.onerror = null
      this.dc.onmessage = null
      try {
        this.dc.close()
      } catch {
        // ignore close errors
      }
      this.dc = null
    }
    if (this.pc) {
      this.pc.onicecandidate = null
      this.pc.ondatachannel = null
      this.pc.onconnectionstatechange = null
      try {
        this.pc.close()
      } catch {
        // ignore close errors
      }
      this.pc = null
    }
    if (notifyClose && wasOpen && !this.closedNotified) {
      this.closedNotified = true
      this.onClose?.()
    }
  }

  async connect(hostPeerId: string): Promise<void> {
    this.tearDown(false)
    this.hostPeerId = hostPeerId
    this.pendingCandidates = []
    this.closedNotified = false

    const pc = this.rtcFactory({ iceServers: this.iceServers })
    this.pc = pc

    const dc = pc.createDataChannel('antitrust', { ordered: true })
    this.dc = dc

    pc.onicecandidate = (ev) => {
      if (this.pc !== pc) return
      const c = ev.candidate
      if (!c?.candidate) return
      this.sendSignal(
        hostPeerId,
        iceCandidateSignal(c.candidate, c.sdpMid ?? null, c.sdpMLineIndex ?? null),
      )
    }

    pc.onconnectionstatechange = () => {
      if (this.pc !== pc) return
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        const wasOpen = this.open
        this.open = false
        if (wasOpen && !this.closedNotified) {
          this.closedNotified = true
          this.onClose?.()
        }
      }
    }

    dc.onopen = () => {
      if (this.dc !== dc) return
      this.open = true
      const queued = this.outboundQueue.splice(0)
      for (const raw of queued) {
        dc.send(raw)
      }
      this.onOpen?.()
    }

    dc.onmessage = (ev) => {
      if (this.dc !== dc) return
      try {
        this.onMessage(decodeMessage(String(ev.data)))
      } catch (err) {
        this.onError?.(err)
      }
    }

    dc.onerror = (err) => {
      if (this.dc !== dc) return
      this.onError?.(err)
    }

    dc.onclose = () => {
      if (this.dc !== dc) return
      const wasOpen = this.open
      this.open = false
      if (wasOpen && !this.closedNotified) {
        this.closedNotified = true
        this.onClose?.()
      }
    }

    try {
      const offer = await pc.createOffer()
      if (this.pc !== pc) return
      await pc.setLocalDescription(offer)
      this.sendSignal(hostPeerId, sdpOfferSignal(offer.sdp))
    } catch (err) {
      this.onError?.(err)
    }
  }

  async handleSignal(fromPeerId: string, data: SignalData): Promise<void> {
    if (!this.hostPeerId || fromPeerId !== this.hostPeerId || !this.pc) return

    if (data.type === 'iceCandidate') {
      const candidate: RtcIceCandidateInit = {
        candidate: data.payload.candidate,
        sdpMid: data.payload.sdpMid,
        sdpMLineIndex: data.payload.sdpMLineIndex,
      }
      if (this.remoteDescSet) {
        try {
          await this.pc.addIceCandidate(candidate)
        } catch (err) {
          this.onError?.(err)
        }
      } else {
        this.pendingCandidates.push(candidate)
      }
      return
    }

    if (data.type !== 'sdpAnswer') return

    try {
      const pc = this.pc
      await pc.setRemoteDescription({ type: 'answer', sdp: data.payload.sdp })
      if (this.pc !== pc) return
      this.remoteDescSet = true
      const queued = this.pendingCandidates.splice(0)
      for (const candidate of queued) {
        await pc.addIceCandidate(candidate)
      }
    } catch (err) {
      this.onError?.(err)
    }
  }

  send(message: Message): void {
    const encoded = encodeMessage(message)
    if (this.dc?.readyState === 'open') {
      this.dc.send(encoded)
      return
    }
    if (this.dc?.readyState === 'connecting') {
      this.outboundQueue.push(encoded)
    }
  }

  isOpen(): boolean {
    return this.open && this.dc?.readyState === 'open'
  }

  isConnectingOrOpen(): boolean {
    return this.dc?.readyState === 'connecting' || this.dc?.readyState === 'open'
  }

  close(): void {
    this.outboundQueue = []
    this.pendingCandidates = []
    this.hostPeerId = null
    this.tearDown(true)
  }
}

interface BrowserWebSocketLike {
  readonly readyState: number
  onopen: (() => void) | null
  onmessage: ((ev: { data: unknown }) => void) | null
  onclose: (() => void) | null
  send(data: string): void
  close(): void
}

const WS_CONNECTING = 0
const WS_OPEN = 1

export function createBrowserSocket(url: string): SocketLike {
  const WsCtor = (
    globalThis as unknown as {
      WebSocket?: new (target: string) => BrowserWebSocketLike
    }
  ).WebSocket
  if (!WsCtor) {
    throw new Error('WebSocket is not available in this environment')
  }

  const ws = new WsCtor(url)
  const queue: string[] = []
  const messageHandlers: Array<(data: string) => void> = []
  const closeHandlers: Array<() => void> = []

  ws.onopen = () => {
    const pending = queue.splice(0)
    for (const item of pending) {
      ws.send(item)
    }
  }

  ws.onmessage = (ev) => {
    const raw = typeof ev.data === 'string' ? ev.data : String(ev.data)
    for (const handler of messageHandlers) handler(raw)
  }

  ws.onclose = () => {
    for (const handler of closeHandlers) handler()
  }

  return {
    send(data: string) {
      if (ws.readyState === WS_OPEN) {
        ws.send(data)
      } else if (ws.readyState === WS_CONNECTING) {
        queue.push(data)
      }
    },
    close() {
      queue.length = 0
      ws.close()
    },
    onMessage(handler) {
      messageHandlers.push(handler)
    },
    onClose(handler) {
      closeHandlers.push(handler)
    },
  }
}
