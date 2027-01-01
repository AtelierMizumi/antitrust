import { classicBoard, classicDecks, classicMode } from '@antitrust/content'
import { createGame, hashState } from '@antitrust/engine'
import { describe, expect, it } from 'vitest'
import {
  HostSession,
  PeerSession,
  type RtcDataChannelLike,
  type RtcFactory,
  type RtcIceCandidateInit,
  type RtcPeerConnectionLike,
  type RtcSessionDescriptionInit,
  type Seat,
  type SignalData,
  WebRtcStarHost,
  WebRtcStarPeer,
} from '../src'

class FakeDataChannel implements RtcDataChannelLike {
  readyState: 'connecting' | 'open' | 'closing' | 'closed' = 'connecting'
  onopen: (() => void) | null = null
  onclose: (() => void) | null = null
  onerror: ((err: unknown) => void) | null = null
  onmessage: ((ev: { data: string }) => void) | null = null
  private remote: FakeDataChannel | null = null

  constructor(readonly label: string) {}

  pair(other: FakeDataChannel): void {
    this.remote = other
  }

  openNow(): void {
    if (this.readyState !== 'connecting') return
    this.readyState = 'open'
    this.onopen?.()
  }

  send(data: string): void {
    if (this.readyState !== 'open') throw new Error('channel not open')
    const remote = this.remote
    if (remote?.readyState !== 'open') return
    remote.onmessage?.({ data })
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

class FakePeerConnection implements RtcPeerConnectionLike {
  onicecandidate: ((ev: { candidate: RtcIceCandidateInit | null }) => void) | null = null
  ondatachannel: ((ev: { channel: RtcDataChannelLike }) => void) | null = null
  onconnectionstatechange: (() => void) | null = null
  connectionState = 'new'
  remoteDescription: RtcSessionDescriptionInit | null = null
  localDescription: RtcSessionDescriptionInit | null = null
  readonly addedCandidates: RtcIceCandidateInit[] = []
  closed = false

  private peer: FakePeerConnection | null = null
  private localChannel: FakeDataChannel | null = null

  constructor(
    private readonly id: string,
    private readonly onOffer?: (pc: FakePeerConnection) => void,
    private readonly emitEarlyCandidate?: boolean,
  ) {}

  link(other: FakePeerConnection): void {
    this.peer = other
  }

  createDataChannel(label: string): RtcDataChannelLike {
    const ch = new FakeDataChannel(label)
    this.localChannel = ch
    return ch
  }

  async createOffer(): Promise<RtcSessionDescriptionInit> {
    this.onOffer?.(this)
    return { type: 'offer', sdp: `v=0\r\no=${this.id}\r\n` }
  }

  async createAnswer(): Promise<RtcSessionDescriptionInit> {
    return { type: 'answer', sdp: `v=0\r\na=${this.id}\r\n` }
  }

  async setLocalDescription(desc: RtcSessionDescriptionInit): Promise<void> {
    this.localDescription = desc
    if (this.emitEarlyCandidate) {
      this.onicecandidate?.({
        candidate: {
          candidate: `candidate:${this.id}`,
          sdpMid: '0',
          sdpMLineIndex: 0,
        },
      })
    }
  }

  async setRemoteDescription(desc: RtcSessionDescriptionInit): Promise<void> {
    this.remoteDescription = desc
    if (desc.type === 'answer' && this.localChannel && this.peer) {
      const remoteCh = new FakeDataChannel(this.localChannel.label)
      this.localChannel.pair(remoteCh)
      remoteCh.pair(this.localChannel)
      this.connectionState = 'connected'
      this.peer.connectionState = 'connected'
      this.peer.ondatachannel?.({ channel: remoteCh })
      this.localChannel.openNow()
      remoteCh.openNow()
      this.onconnectionstatechange?.()
      this.peer.onconnectionstatechange?.()
    }
  }

  async addIceCandidate(candidate: RtcIceCandidateInit): Promise<void> {
    if (!this.remoteDescription) {
      throw new Error('remote description not set')
    }
    this.addedCandidates.push(candidate)
  }

  close(): void {
    if (this.closed) return
    this.closed = true
    this.connectionState = 'closed'
    this.localChannel?.close()
    this.onconnectionstatechange?.()
  }
}

async function flushMicrotasks(rounds = 10): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await Promise.resolve()
  }
}

describe('WebRtcStarHost and WebRtcStarPeer', () => {
  it('negotiates SDP/ICE (buffering early candidates), drives HostSession <-> PeerSession, reconnects, and cleans up', async () => {
    const createdPcs: FakePeerConnection[] = []
    let counter = 0
    const makeFactory =
      (emitEarlyCandidate: boolean): RtcFactory =>
      () => {
        counter += 1
        const pc = new FakePeerConnection(`pc${counter}`, undefined, emitEarlyCandidate)
        createdPcs.push(pc)
        return pc
      }

    const hostOpened: string[] = []
    const hostClosed: string[] = []
    let peerOpened = 0
    let peerClosed = 0

    let hostSession: HostSession | null = null
    let peerSession: PeerSession | null = null
    const hostChats: string[] = []
    const peerReactions: string[] = []

    const host = new WebRtcStarHost({
      sendSignal(to, data: SignalData) {
        if (to === 'peer_guest_2') {
          // Pair latest host PC with latest guest PC for datachannel handoff
          const guestPc = [...createdPcs].find(
            (p) => p.localDescription?.type === 'offer' && !p.closed,
          )
          const hostPc = [...createdPcs].reverse().find((p) => !p.closed && p !== guestPc)
          if (guestPc && hostPc) {
            guestPc.link(hostPc)
            hostPc.link(guestPc)
          }
          // Deliver early ICE before answer arrives to exercise buffering
          if (data.type === 'sdpAnswer') {
            peer.handleSignal('peer_host_1', {
              v: 1,
              type: 'iceCandidate',
              payload: { candidate: 'candidate:early-for-peer', sdpMid: '0', sdpMLineIndex: 0 },
            })
          }
          peer.handleSignal('peer_host_1', data)
        }
      },
      onPeerOpen(peerId) {
        hostOpened.push(peerId)
        hostSession?.sendSnapshot(peerId)
      },
      onPeerClose(peerId) {
        hostClosed.push(peerId)
      },
      onMessage(peerId, msg) {
        hostSession?.handleMessage(peerId, msg)
      },
      rtcFactory: makeFactory(true),
    })

    const peer = new WebRtcStarPeer({
      sendSignal(to, data: SignalData) {
        if (to === 'peer_host_1') {
          if (data.type === 'sdpOffer') {
            // Deliver early ICE before offer arrives to exercise host buffering
            host.handleSignal('peer_guest_2', {
              v: 1,
              type: 'iceCandidate',
              payload: { candidate: 'candidate:early-for-host', sdpMid: '0', sdpMLineIndex: 0 },
            })
          }
          host.handleSignal('peer_guest_2', data)
        }
      },
      onOpen() {
        peerOpened += 1
      },
      onClose() {
        peerClosed += 1
      },
      onMessage(msg) {
        peerSession?.handleMessage(msg)
      },
      rtcFactory: makeFactory(true),
    })

    const init = createGame({
      modeId: classicMode.id,
      board: classicBoard,
      decks: classicDecks,
      settings: classicMode.settings,
      players: [
        { id: 0, name: 'Host' },
        { id: 1, name: 'Guest' },
      ],
      seed: 123,
    })

    const seats: Seat[] = [
      { peerId: 'peer_host_1', name: 'Host', isHost: true, isBot: false, playerId: 0 },
      { peerId: 'peer_guest_2', name: 'Guest', isHost: false, isBot: false, playerId: 1 },
    ]

    hostSession = new HostSession({
      game: init.game,
      seats,
      transport: host,
      onChat(payload) {
        hostChats.push(`${payload.from}: ${payload.text}`)
      },
    })

    peerSession = new PeerSession({
      send(msg) {
        peer.send(msg)
      },
      onReaction(payload) {
        peerReactions.push(`${payload.from}:${payload.kind}`)
      },
    })

    expect(peer.isConnectingOrOpen()).toBe(false)
    const connectPromise = peer.connect('peer_host_1')
    expect(peer.isConnectingOrOpen()).toBe(true)
    await connectPromise
    await flushMicrotasks()

    expect(peerOpened).toBe(1)
    expect(hostOpened).toEqual(['peer_guest_2'])
    expect(peer.isOpen()).toBe(true)
    expect(peer.isConnectingOrOpen()).toBe(true)
    expect(host.getConnectedPeerIds()).toEqual(['peer_guest_2'])
    expect(peerSession.game ? hashState(peerSession.game.state) : '').toBe(
      hashState(hostSession.game.state),
    )

    // Verify buffered early candidates were added after remote description was set
    const hostPc = createdPcs.find((p) => p.remoteDescription?.type === 'offer')
    expect(hostPc?.addedCandidates.some((c) => c.candidate === 'candidate:early-for-host')).toBe(
      true,
    )
    const guestPc = createdPcs.find((p) => p.remoteDescription?.type === 'answer')
    expect(guestPc?.addedCandidates.some((c) => c.candidate === 'candidate:early-for-peer')).toBe(
      true,
    )

    // Drive commands, chat, reaction, hashCheck over the WebRTC star transport
    hostSession.submitLocalCommand({ type: 'roll', player: 0 })
    peerSession.sendChat('hello over webrtc')
    hostSession.sendReaction('gg', 0)
    hostSession.requestHashCheck()
    expect(peerSession.game?.state.seq).toBe(1)
    expect(peerSession.game ? hashState(peerSession.game.state) : '').toBe(
      hashState(hostSession.game.state),
    )
    expect(hostChats).toEqual(['Guest: hello over webrtc'])
    expect(peerReactions).toEqual(['Host:gg'])

    // Guest reconnect replaces stale PC and receives fresh snapshot
    await peer.connect('peer_host_1')
    await flushMicrotasks()
    expect(hostOpened).toEqual(['peer_guest_2', 'peer_guest_2'])
    expect(peer.isOpen()).toBe(true)
    expect(peerSession.game?.state.seq).toBe(1)

    // removePeer & close clean up cleanly
    host.removePeer('peer_guest_2')
    expect(host.getConnectedPeerIds()).toEqual([])
    expect(hostClosed).toContain('peer_guest_2')
    expect(peerClosed).toBeGreaterThanOrEqual(1)

    peer.close()
    host.close()
    expect(peer.isOpen()).toBe(false)
    expect(peer.isConnectingOrOpen()).toBe(false)
  })
})
