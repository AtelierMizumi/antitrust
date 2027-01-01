import { classicMode } from '@antitrust/content'
import { type Game, hashState } from '@antitrust/engine'
import {
  decodeMessage,
  encodeMessage,
  type LobbyActivityPayload,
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
import { describe, expect, it } from 'vitest'
import {
  buildEdgeWsUrl,
  buildInviteUrl,
  buildOnlineMatchSeats,
  generateRoomCode,
  P2pRoomClient,
  type P2pRoomDeps,
  type P2pRoomSnapshot,
  parseRoomCodeFromSearch,
  resolveMatchSettings,
  selectActiveSeats,
} from './p2pRoom'

describe('p2pRoom pure helpers', () => {
  it('generates a 6-character unambiguous uppercase room code', () => {
    const code = generateRoomCode()
    expect(code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/)
  })

  it('parses room code from URL search string and rejects invalid codes', () => {
    expect(parseRoomCodeFromSearch('?room=ab12cd')).toBe('AB12CD')
    expect(parseRoomCodeFromSearch('?foo=1&room=hk99')).toBe('HK99')
    expect(parseRoomCodeFromSearch('?room=bad!!')).toBeNull()
    expect(parseRoomCodeFromSearch('?room=ab')).toBeNull()
    expect(parseRoomCodeFromSearch('?other=123')).toBeNull()
    expect(parseRoomCodeFromSearch('')).toBeNull()
  })

  it('builds invite URLs and edge WebSocket URLs correctly', () => {
    expect(buildInviteUrl('https://antitrust.app', '/', 'ab12cd')).toBe(
      'https://antitrust.app/?room=AB12CD',
    )
    expect(buildInviteUrl('http://localhost:5173', '/play', 'XYZ789')).toBe(
      'http://localhost:5173/play?room=XYZ789',
    )
    expect(buildEdgeWsUrl('https://antitrust.app', 'ab12cd')).toBe(
      'wss://antitrust.app/rooms/AB12CD',
    )
    expect(buildEdgeWsUrl('http://localhost:5173', 'HK2345')).toBe(
      'ws://localhost:5173/rooms/HK2345',
    )
    expect(buildEdgeWsUrl('http://localhost:5173', 'HK2345', 'https://edge.example.com/')).toBe(
      'wss://edge.example.com/rooms/HK2345',
    )
  })

  it('merges presence roster with host bots cleanly and caps at 30 seats', () => {
    const presence = [
      { peerId: 'peer_guest_2', name: 'Guest', isHost: false, isBot: false, playerId: null },
      { peerId: 'peer_host_1', name: 'Host', isHost: true, isBot: false, playerId: null },
    ]
    const bots = [
      { kind: 'bot' as const, name: 'Bot A', difficulty: 'easy' as const },
      { kind: 'bot' as const, name: 'Bot B', difficulty: 'hard' as const },
      { kind: 'human' as const, name: 'Ignored', difficulty: 'normal' as const },
    ]
    const merged = buildOnlineMatchSeats(presence, bots)
    expect(merged).toEqual([
      {
        peerId: 'peer_host_1',
        name: 'Host',
        isHost: true,
        isBot: false,
        playerId: 0,
        token: 'crown',
        color: '#DC2626',
      },
      {
        peerId: 'peer_guest_2',
        name: 'Guest',
        isHost: false,
        isBot: false,
        playerId: 1,
        token: 'rocket',
        color: '#EA580C',
      },
      {
        peerId: null,
        name: 'Bot A',
        isHost: false,
        isBot: true,
        playerId: 2,
        token: 'rook',
        color: '#D97706',
      },
      {
        peerId: null,
        name: 'Bot B',
        isHost: false,
        isBot: true,
        playerId: 3,
        token: 'gem',
        color: '#15803D',
      },
    ])

    // Explicit human choices & bot choices are preserved and avoid collisions
    const customMap = new Map([['peer_guest_2', { token: 'crown', color: '#0F766E' }]])
    const customBots = [
      {
        kind: 'bot' as const,
        name: 'Bot X',
        difficulty: 'normal' as const,
        token: 'ship',
        color: '#2563EB',
      },
    ]
    const withCustom = buildOnlineMatchSeats(presence, customBots, customMap)
    expect(withCustom[1]?.token).toBe('crown')
    expect(withCustom[1]?.color).toBe('#0F766E')
    expect(withCustom[0]?.token).not.toBe('crown')
    expect(withCustom[0]?.color).not.toBe('#0F766E')
    expect(withCustom[2]?.token).toBe('ship')
    expect(withCustom[2]?.color).toBe('#2563EB')

    const manyBots = Array.from({ length: 35 }, (_, i) => ({
      kind: 'bot' as const,
      name: `Bot ${i}`,
      difficulty: 'normal' as const,
    }))
    const capped = buildOnlineMatchSeats(presence, manyBots)
    expect(capped).toHaveLength(30)
    expect(capped[29]?.playerId).toBe(29)
  })

  it('falls back to lobby/presence seats when PeerSession.seats is still empty', () => {
    const lobby = [
      { peerId: 'peer_host_1', name: 'Host', isHost: true, isBot: false, playerId: 0 },
      { peerId: 'peer_guest_2', name: 'Guest', isHost: false, isBot: false, playerId: 1 },
    ]
    const presence = [
      { peerId: 'peer_host_1', name: 'Host', isHost: true, isBot: false, playerId: null },
    ]
    const match = [
      { peerId: 'peer_host_1', name: 'Host', isHost: true, isBot: false, playerId: 0 },
      { peerId: 'peer_guest_2', name: 'Guest', isHost: false, isBot: false, playerId: 1 },
    ]
    expect(selectActiveSeats(undefined, [], lobby, presence)).toEqual(lobby)
    expect(selectActiveSeats(undefined, [], [], presence)).toEqual(presence)
    expect(selectActiveSeats(undefined, match, lobby, presence)).toEqual(match)
    expect(selectActiveSeats(match, [], lobby, presence)).toEqual(match)
  })

  it('expands maxPlayers to fit online rooms larger than classic default (up to 30)', () => {
    expect(resolveMatchSettings(classicMode.settings, 4).maxPlayers).toBe(4)
    expect(resolveMatchSettings(classicMode.settings, 5).maxPlayers).toBe(5)
    expect(resolveMatchSettings(classicMode.settings, 35).maxPlayers).toBe(30)
  })

  it('deduplicates identical human and bot names case-insensitively while preserving distinct names', () => {
    const presence = [
      { peerId: 'peer_host_1', name: 'Bạn', isHost: true, isBot: false, playerId: null },
      { peerId: 'peer_guest_2', name: 'Bạn', isHost: false, isBot: false, playerId: null },
      { peerId: 'peer_guest_3', name: 'bạn', isHost: false, isBot: false, playerId: null },
      { peerId: 'peer_guest_4', name: 'An', isHost: false, isBot: false, playerId: null },
    ]
    const bots = [
      { kind: 'bot' as const, name: 'Bot 1', difficulty: 'normal' as const },
      { kind: 'bot' as const, name: 'Bot 1', difficulty: 'hard' as const },
      { kind: 'bot' as const, name: 'Lan', difficulty: 'easy' as const },
    ]
    const merged = buildOnlineMatchSeats(presence, bots)
    expect(merged.map((s) => s.name)).toEqual([
      'Bạn',
      'Bạn 2',
      'bạn 3',
      'An',
      'Bot 1',
      'Bot 1 2',
      'Lan',
    ])
  })
})

// ---------------------------------------------------------------------------
// In-memory signaling hub + paired WebRTC mock for P2pRoomClient tests
// ---------------------------------------------------------------------------

class HubSocket implements SocketLike {
  peerId: string | null = null
  name = ''
  isHost = false
  closed = false
  private msgHandlers: Array<(data: string) => void> = []
  private closeHandlers: Array<() => void> = []

  constructor(private readonly hub: InMemoryHub) {}

  send(data: string): void {
    if (this.closed) return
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

class InMemoryHub {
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

function createPairedRtcPool() {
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
  const rtcFactory: RtcFactory = () => {
    const pc = new MockPeerConnection()
    const origOffer = pc.createOffer.bind(pc)
    pc.createOffer = async () => {
      offerAttempts += 1
      return origOffer()
    }
    return pc
  }

  return { rtcFactory, getOfferAttempts: () => offerAttempts }
}

async function flush(rounds = 12): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await Promise.resolve()
  }
}

describe('P2pRoomClient state machine', () => {
  it('survives host signaling reconnect, avoids offer thrashing on roster bursts, relays returnToLobby, and exposes hostPresent', async () => {
    const hub = new InMemoryHub()
    const pool = createPairedRtcPool()
    const hostSockets: HubSocket[] = []

    const makeDeps = (peerId: string, recordHostSocket = false): P2pRoomDeps => ({
      origin: 'http://localhost:5173',
      createSocket: () => {
        const s = hub.createSocket()
        if (recordHostSocket) hostSockets.push(s)
        return s
      },
      rtcFactory: pool.rtcFactory,
      fetchIce: async () => [],
      getPeerId: () => peerId,
      setTimeout: (fn, ms) => Number(globalThis.setTimeout(fn, Math.min(ms, 5))),
      clearTimeout: (id) => globalThis.clearTimeout(id),
      setInterval: () => 1,
      clearInterval: () => {},
    })

    const state: {
      hostSnap: P2pRoomSnapshot | null
      guestSnap: P2pRoomSnapshot | null
      guestGame: Game | null
      guestReturned: number
    } = {
      hostSnap: null,
      guestSnap: null,
      guestGame: null,
      guestReturned: 0,
    }

    const host = new P2pRoomClient(
      {
        onSnapshot: (s) => {
          state.hostSnap = s
        },
      },
      makeDeps('peer_host_1', true),
    )

    const guest = new P2pRoomClient(
      {
        onSnapshot: (s) => {
          state.guestSnap = s
        },
        onGameState: (g) => {
          state.guestGame = g
        },
        onReturnToLobby: () => {
          state.guestReturned += 1
          state.guestGame = null
        },
      },
      makeDeps('peer_guest_2'),
    )

    await host.createRoom('Host', 'ROOM12')
    await flush()
    await guest.joinRoom('Guest', 'ROOM12')
    await flush()

    expect(state.hostSnap?.p2pOpen).toBe(true)
    expect(state.guestSnap?.p2pOpen).toBe(true)
    expect(state.guestSnap?.hostPresent).toBe(true)
    expect(pool.getOfferAttempts()).toBe(1)

    // Burst of roster updates while connected must NOT trigger new WebRTC offers
    hub.broadcastRoster()
    hub.broadcastRoster()
    await flush()
    expect(pool.getOfferAttempts()).toBe(1)

    // Start match -> Guest receives matching snapshot
    const started = host.startMatch([], classicMode.settings, 42)
    await flush()
    expect(started).not.toBeNull()
    expect(state.guestGame).not.toBeNull()
    expect(state.guestGame ? hashState(state.guestGame.state) : '').toBe(
      started ? hashState(started.state) : '',
    )

    // Simulate Host signaling WS drop + reconnect delivering room:joined again
    const latestHostWs = hostSockets.at(-1)
    latestHostWs?.deliver(makeMessage('room:joined', { peerId: 'peer_host_1', isHost: true }))
    await flush()

    // Live DataChannel and HostSession must remain intact!
    host.sendCommand({ type: 'roll', player: 0 })
    await flush()
    expect(state.guestGame?.state.seq).toBe(1)

    // Host clicks Return to Lobby -> Guest returns cleanly
    host.returnToLobby()
    await flush()
    expect(state.guestReturned).toBe(1)
    expect(state.guestGame).toBeNull()

    // Host leaves -> Guest sees hostPresent === false
    host.leaveRoom()
    await flush()
    expect(state.guestSnap?.hostPresent).toBe(false)

    guest.destroy()
    host.destroy()
  })

  it('promotes guest to host on hostMigration mid-match, bumps epoch, converts departed host to bot, and applies commands', async () => {
    const hub = new InMemoryHub()
    const pool = createPairedRtcPool()
    const guestSockets: HubSocket[] = []

    const makeDeps = (peerId: string, recordGuest = false): P2pRoomDeps => ({
      origin: 'http://localhost:5173',
      createSocket: () => {
        const s = hub.createSocket()
        if (recordGuest) guestSockets.push(s)
        return s
      },
      rtcFactory: pool.rtcFactory,
      fetchIce: async () => [],
      getPeerId: () => peerId,
      setTimeout: (fn, ms) => Number(globalThis.setTimeout(fn, Math.min(ms, 5))),
      clearTimeout: (id) => globalThis.clearTimeout(id),
      setInterval: () => 1,
      clearInterval: () => {},
    })

    const state: {
      guestSnap: P2pRoomSnapshot | null
      guestGame: Game | null
      migrated: Array<{ name: string; isMe: boolean }>
    } = {
      guestSnap: null,
      guestGame: null,
      migrated: [],
    }

    const host = new P2pRoomClient({ onSnapshot: () => {} }, makeDeps('peer_host_1'))
    const guest = new P2pRoomClient(
      {
        onSnapshot: (s) => {
          state.guestSnap = s
        },
        onGameState: (g) => {
          state.guestGame = g
        },
        onHostMigrated: (name, isMe) => {
          state.migrated.push({ name, isMe })
        },
      },
      makeDeps('peer_guest_2', true),
    )

    await host.createRoom('Host', 'MIG123')
    await flush()
    await guest.joinRoom('Guest', 'MIG123')
    await flush()

    host.startMatch([], classicMode.settings, 77)
    await flush()
    const initialEpoch = state.guestGame?.state.epoch ?? 0

    // Simulate Host departing and edge broadcasting hostMigration + updated roster
    host.leaveRoom()
    await flush()
    const guestWs = guestSockets.at(-1)
    guestWs?.deliver(
      makeMessage('roster', {
        seats: [
          { peerId: 'peer_guest_2', name: 'Guest', isHost: true, isBot: false, playerId: null },
        ],
      }),
    )
    guestWs?.deliver(makeMessage('hostMigration', { newHostPeerId: 'peer_guest_2' }))
    await flush()

    expect(state.guestSnap?.isHost).toBe(true)
    expect(state.guestSnap?.hostPresent).toBe(true)
    expect(state.migrated).toEqual([{ name: 'Guest', isMe: true }])
    expect(state.guestGame?.state.epoch).toBe(initialEpoch + 1)
    // Departed host player (id 0) becomes a bot so the match continues seamlessly!
    expect(state.guestGame?.state.players[0]?.isBot).toBe(true)

    // Newly promoted host can immediately apply commands locally
    guest.sendCommand({ type: 'roll', player: 0 })
    await flush()
    expect(state.guestGame?.state.seq).toBe(1)

    guest.destroy()
    host.destroy()
  })

  it('relays lobby ready, interact, authoritative dice rolls, late-join sync, pruning, and match reset', async () => {
    const hub = new InMemoryHub()
    const pool = createPairedRtcPool()
    const rolls: Array<[number, number]> = [
      [5, 6],
      [3, 3],
    ]
    let rollIdx = 0

    const makeDeps = (peerId: string): P2pRoomDeps => ({
      origin: 'http://localhost:5173',
      createSocket: () => hub.createSocket(),
      rtcFactory: pool.rtcFactory,
      fetchIce: async () => [],
      getPeerId: () => peerId,
      rollDice: () => rolls[rollIdx++] ?? [2, 4],
      setTimeout: (fn, ms) => Number(globalThis.setTimeout(fn, Math.min(ms, 5))),
      clearTimeout: (id) => globalThis.clearTimeout(id),
      setInterval: () => 1,
      clearInterval: () => {},
    })

    const hostLog: LobbyActivityPayload[] = []
    const guest1Log: LobbyActivityPayload[] = []
    const guest2Log: LobbyActivityPayload[] = []

    const host = new P2pRoomClient(
      { onSnapshot: () => {}, onLobbyActivity: (p) => hostLog.push(p) },
      makeDeps('peer_host_1'),
    )
    const guest1 = new P2pRoomClient(
      { onSnapshot: () => {}, onLobbyActivity: (p) => guest1Log.push(p) },
      makeDeps('peer_guest_1'),
    )
    const guest2 = new P2pRoomClient(
      { onSnapshot: () => {}, onLobbyActivity: (p) => guest2Log.push(p) },
      makeDeps('peer_guest_2'),
    )

    await host.createRoom('Host', 'LNG123')
    await flush()
    await guest1.joinRoom('Lan', 'LNG123')
    await flush()

    // 1. Ready toggle stamped by host
    guest1.setLobbyReady(true)
    await flush()
    expect(hostLog.at(-1)).toMatchObject({
      kind: 'ready',
      fromPeerId: 'peer_guest_1',
      fromName: 'Lan',
      ready: true,
    })
    expect(guest1Log.at(-1)).toMatchObject({
      kind: 'ready',
      fromPeerId: 'peer_guest_1',
      fromName: 'Lan',
      ready: true,
    })

    // 2. Seat interaction relayed to all
    guest1.sendLobbyInteract('peer_host_1', 'Host', 'poke')
    await flush()
    expect(hostLog.at(-1)).toMatchObject({
      kind: 'interact',
      fromPeerId: 'peer_guest_1',
      fromName: 'Lan',
      targetKey: 'peer_host_1',
      targetName: 'Host',
      emote: 'poke',
    })
    expect(guest1Log.at(-1)).toMatchObject({ kind: 'interact', emote: 'poke' })

    // 3. Authoritative dice roll on host ignores guest values
    guest1.rollLobbyDice()
    await flush()
    expect(hostLog.at(-1)).toMatchObject({
      kind: 'diceRoll',
      fromPeerId: 'peer_guest_1',
      fromName: 'Lan',
      dice: [5, 6],
    })
    expect(guest1Log.at(-1)).toMatchObject({
      kind: 'diceRoll',
      fromPeerId: 'peer_guest_1',
      dice: [5, 6],
    })

    // 4. Late-joining guest2 immediately receives sync with readyPeers + diceScores
    await guest2.joinRoom('Minh', 'LNG123')
    await flush()
    const syncEvent = guest2Log.find((e) => e.kind === 'sync')
    expect(syncEvent).toBeDefined()
    if (syncEvent?.kind === 'sync') {
      expect(syncEvent.readyPeers).toEqual(['peer_guest_1'])
      expect(syncEvent.diceScores).toHaveLength(1)
      expect(syncEvent.diceScores[0]?.actorKey).toBe('peer_guest_1')
      expect(syncEvent.diceScores[0]?.bestTotal).toBe(11)
    }

    // 5. Guest1 leaving prunes them from readyPeers
    guest1.leaveRoom()
    await flush()
    const guest3Log: LobbyActivityPayload[] = []
    const guest3 = new P2pRoomClient(
      { onSnapshot: () => {}, onLobbyActivity: (p) => guest3Log.push(p) },
      makeDeps('peer_guest_4'),
    )
    await guest3.joinRoom('An', 'LNG123')
    await flush()
    const syncAfterLeave = guest3Log.find((e) => e.kind === 'sync')
    if (syncAfterLeave?.kind === 'sync') {
      expect(syncAfterLeave.readyPeers).toEqual([])
    } else {
      throw new Error('expected sync event after peer leave')
    }

    // 6. Starting match resets lobby ready/warmup state
    host.setLobbyReady(true)
    await flush()
    host.startMatch([], classicMode.settings, 99)
    await flush()
    host.returnToLobby()
    await flush()
    const guest5Log: LobbyActivityPayload[] = []
    const guest5 = new P2pRoomClient(
      { onSnapshot: () => {}, onLobbyActivity: (p) => guest5Log.push(p) },
      makeDeps('peer_guest_5'),
    )
    await guest5.joinRoom('Binh', 'LNG123')
    await flush()
    // Should not send stale readyPeers or diceScores
    expect(guest5Log.find((e) => e.kind === 'sync')).toBeUndefined()

    guest5.destroy()
    guest3.destroy()
    guest2.destroy()
    guest1.destroy()
    host.destroy()
  })

  it('syncs custom token shape & color across lobby roster and into match GameState', async () => {
    const hub = new InMemoryHub()
    const pool = createPairedRtcPool()

    const makeDeps = (peerId: string): P2pRoomDeps => ({
      origin: 'http://localhost:5173',
      createSocket: () => hub.createSocket(),
      rtcFactory: pool.rtcFactory,
      fetchIce: async () => [],
      getPeerId: () => peerId,
      setTimeout: (fn, ms) => Number(globalThis.setTimeout(fn, Math.min(ms, 5))),
      clearTimeout: (id) => globalThis.clearTimeout(id),
      setInterval: () => 1,
      clearInterval: () => {},
    })

    let hostSnap: P2pRoomSnapshot | null = null
    let guestSnap: P2pRoomSnapshot | null = null
    let hostGame: Game | null = null
    let guestGame: Game | null = null

    const host = new P2pRoomClient(
      {
        onSnapshot: (s) => {
          hostSnap = s
        },
        onGameState: (g) => {
          hostGame = g
        },
      },
      makeDeps('peer_host_1'),
    )
    const guest = new P2pRoomClient(
      {
        onSnapshot: (s) => {
          guestSnap = s
        },
        onGameState: (g) => {
          guestGame = g
        },
      },
      makeDeps('peer_guest_2'),
    )

    await host.createRoom('Host', 'TOK123')
    await flush()
    await guest.joinRoom('Lan', 'TOK123')
    await flush()

    guest.setLobbyAppearance('ship', '#0F766E')
    await flush()
    host.setLobbyAppearance('tower', '#D97706')
    await flush()

    // Invalid customization must be ignored safely
    guest.setLobbyAppearance('nonexistent', 'not-a-hex')
    await flush()

    const findSeat = (snap: P2pRoomSnapshot | null, peerId: string) =>
      snap?.seats.find((s) => s.peerId === peerId)

    expect(findSeat(hostSnap, 'peer_guest_2')).toMatchObject({
      token: 'ship',
      color: '#0F766E',
    })
    expect(findSeat(guestSnap, 'peer_host_1')).toMatchObject({
      token: 'tower',
      color: '#D97706',
    })

    host.startMatch([], classicMode.settings, 55)
    await flush()

    const hg = hostGame as Game | null
    const gg = guestGame as Game | null
    expect(hg?.state.players[0]).toMatchObject({ token: 'tower', color: '#D97706' })
    expect(hg?.state.players[1]).toMatchObject({ token: 'ship', color: '#0F766E' })
    expect(gg?.state.players[0]).toMatchObject({ token: 'tower', color: '#D97706' })
    expect(gg?.state.players[1]).toMatchObject({ token: 'ship', color: '#0F766E' })

    guest.destroy()
    host.destroy()
  })

  it('replaces a disconnected guest with a bot after grace, lets them reclaim on reconnect, and respects modeId', async () => {
    const hub = new InMemoryHub()
    const pool = createPairedRtcPool()

    const makeDeps = (peerId: string): P2pRoomDeps => ({
      origin: 'http://localhost:5173',
      createSocket: () => hub.createSocket(),
      rtcFactory: pool.rtcFactory,
      fetchIce: async () => [],
      getPeerId: () => peerId,
      disconnectBotGraceMs: 20,
      setTimeout: (fn, ms) => Number(globalThis.setTimeout(fn, ms)),
      clearTimeout: (id) => globalThis.clearTimeout(id),
      setInterval: () => 1,
      clearInterval: () => {},
    })

    let hostGame: Game | null = null
    const replaced: string[] = []
    const reclaimed: string[] = []

    const host = new P2pRoomClient(
      {
        onSnapshot: () => {},
        onGameState: (g) => {
          hostGame = g
        },
        onPeerReplacedByBot: (name) => replaced.push(name),
        onPeerReclaimed: (name) => reclaimed.push(name),
      },
      makeDeps('peer_host_1'),
    )
    const guest = new P2pRoomClient({ onSnapshot: () => {} }, makeDeps('peer_guest_2'))

    await host.createRoom('Host', 'DCG123')
    await flush()
    await guest.joinRoom('Lan', 'DCG123')
    await flush()

    host.startMatch([], classicMode.settings, 88, 'quick')
    await flush()
    expect((hostGame as Game | null)?.state.modeId).toBe('quick')
    expect((hostGame as Game | null)?.state.players[1]?.isBot).toBe(false)

    // Guest drops mid-match -> after 20ms grace, host hands seat to bot
    guest.leaveRoom()
    await new Promise((r) => globalThis.setTimeout(r, 60))
    await flush()

    expect(replaced).toEqual(['Lan'])
    expect((hostGame as Game | null)?.state.players[1]?.isBot).toBe(true)

    // Same guest rejoins -> host restores human control and invokes onPeerReclaimed
    const guestBack = new P2pRoomClient({ onSnapshot: () => {} }, makeDeps('peer_guest_2'))
    await guestBack.joinRoom('Lan', 'DCG123')
    await flush()

    expect(reclaimed).toEqual(['Lan'])
    expect((hostGame as Game | null)?.state.players[1]?.isBot).toBe(false)

    guestBack.destroy()
    guest.destroy()
    host.destroy()
  })

  it('syncs live lobby rules from host to existing and newly joined guests and ignores guest spoofing', async () => {
    const hub = new InMemoryHub()
    const pool = createPairedRtcPool()

    const makeDeps = (peerId: string): P2pRoomDeps => ({
      origin: 'http://localhost:5173',
      createSocket: () => hub.createSocket(),
      rtcFactory: pool.rtcFactory,
      fetchIce: async () => [],
      getPeerId: () => peerId,
      setTimeout: (fn, ms) => Number(globalThis.setTimeout(fn, Math.min(ms, 5))),
      clearTimeout: (id) => globalThis.clearTimeout(id),
      setInterval: () => 1,
      clearInterval: () => {},
    })

    const hostLog: LobbyActivityPayload[] = []
    const guest1Log: LobbyActivityPayload[] = []
    const guest2Log: LobbyActivityPayload[] = []

    const host = new P2pRoomClient(
      { onSnapshot: () => {}, onLobbyActivity: (p) => hostLog.push(p) },
      makeDeps('peer_host_1'),
    )
    const guest1 = new P2pRoomClient(
      { onSnapshot: () => {}, onLobbyActivity: (p) => guest1Log.push(p) },
      makeDeps('peer_guest_2'),
    )

    await host.createRoom('Host', 'RUL123')
    await flush()
    await guest1.joinRoom('Lan', 'RUL123')
    await flush()

    const customSettings = {
      ...classicMode.settings,
      allowMortgage: false,
      noRentInJail: true,
      snakeEyesBonus: 200,
    }
    host.setLobbyRules('hardcore', customSettings)
    await flush()

    expect(guest1Log).toContainEqual(
      expect.objectContaining({
        kind: 'rules',
        modeId: 'hardcore',
        settings: customSettings,
      }),
    )

    // Guest attempting to spoof rules must be ignored by the host
    guest1.setLobbyRules('classic', classicMode.settings)
    await flush()
    expect(hostLog.filter((e) => e.kind === 'rules')).toHaveLength(1)
    expect(hostLog[0]).toMatchObject({ modeId: 'hardcore', settings: customSettings })

    // Newly joined guest2 immediately receives the active rules from host
    const guest2 = new P2pRoomClient(
      { onSnapshot: () => {}, onLobbyActivity: (p) => guest2Log.push(p) },
      makeDeps('peer_guest_3'),
    )
    await guest2.joinRoom('Minh', 'RUL123')
    await flush()
    expect(guest2Log).toContainEqual(
      expect.objectContaining({
        kind: 'rules',
        modeId: 'hardcore',
        settings: customSettings,
      }),
    )

    guest2.destroy()
    guest1.destroy()
    host.destroy()
  })

  it('syncs boardId across lobby rules, starts match on mini-24, and relays rematchVote during match', async () => {
    const hub = new InMemoryHub()
    const pool = createPairedRtcPool()

    const makeDeps = (peerId: string): P2pRoomDeps => ({
      origin: 'http://localhost:5173',
      createSocket: () => hub.createSocket(),
      rtcFactory: pool.rtcFactory,
      fetchIce: async () => [],
      getPeerId: () => peerId,
      setTimeout: (fn, ms) => Number(globalThis.setTimeout(fn, Math.min(ms, 5))),
      clearTimeout: (id) => globalThis.clearTimeout(id),
      setInterval: () => 1,
      clearInterval: () => {},
    })

    const hostLog: LobbyActivityPayload[] = []
    const guestLog: LobbyActivityPayload[] = []
    let hostGame: Game | null = null
    let guestGame: Game | null = null

    const host = new P2pRoomClient(
      {
        onSnapshot: () => {},
        onLobbyActivity: (p) => hostLog.push(p),
        onGameState: (g) => {
          hostGame = g
        },
      },
      makeDeps('peer_host_1'),
    )
    const guest = new P2pRoomClient(
      {
        onSnapshot: () => {},
        onLobbyActivity: (p) => guestLog.push(p),
        onGameState: (g) => {
          guestGame = g
        },
      },
      makeDeps('peer_guest_2'),
    )

    await host.createRoom('Host', 'MAP123')
    await flush()
    await guest.joinRoom('Lan', 'MAP123')
    await flush()

    host.setLobbyRules('quick', classicMode.settings, 'mini-24')
    await flush()
    expect(guestLog).toContainEqual(
      expect.objectContaining({ kind: 'rules', modeId: 'quick', boardId: 'mini-24' }),
    )

    host.startMatch([], classicMode.settings, 77, 'quick', 'mini-24')
    await flush()
    expect((hostGame as Game | null)?.board.id).toBe('mini-24')
    expect((hostGame as Game | null)?.board.tiles).toHaveLength(24)
    expect((guestGame as Game | null)?.board.id).toBe('mini-24')
    expect((guestGame as Game | null)?.board.tiles).toHaveLength(24)

    guest.voteRematch()
    await flush()
    expect(hostLog).toContainEqual(
      expect.objectContaining({ kind: 'rematchVote', fromPeerId: 'peer_guest_2', fromName: 'Lan' }),
    )
    expect(guestLog).toContainEqual(
      expect.objectContaining({ kind: 'rematchVote', fromPeerId: 'peer_guest_2', fromName: 'Lan' }),
    )

    guest.destroy()
    host.destroy()
  })

  const migrationRoom = async (code: string) => {
    const hub = new InMemoryHub()
    const pool = createPairedRtcPool()
    const guestSockets: HubSocket[] = []
    const makeDeps = (peerId: string): P2pRoomDeps => ({
      origin: 'http://localhost:5173',
      createSocket: () => {
        const s = hub.createSocket()
        if (peerId === 'peer_guest_2') guestSockets.push(s)
        return s
      },
      rtcFactory: pool.rtcFactory,
      fetchIce: async () => [],
      getPeerId: () => peerId,
      setTimeout: (fn, ms) => Number(globalThis.setTimeout(fn, Math.min(ms, 5))),
      clearTimeout: (id) => globalThis.clearTimeout(id),
      setInterval: () => 1,
      clearInterval: () => {},
    })
    const guestLog: LobbyActivityPayload[] = []
    const host = new P2pRoomClient({ onSnapshot: () => {} }, makeDeps('peer_host_1'))
    const guest = new P2pRoomClient(
      { onSnapshot: () => {}, onLobbyActivity: (p) => guestLog.push(p) },
      makeDeps('peer_guest_2'),
    )
    await host.createRoom('Host', code)
    await flush()
    await guest.joinRoom('Guest', code)
    await flush()
    const migrate = async () => {
      host.leaveRoom()
      await flush()
      const ws = guestSockets.at(-1)
      if (ws) ws.isHost = true
      hub.broadcastRoster()
      ws?.deliver(makeMessage('hostMigration', { newHostPeerId: 'peer_guest_2' }))
      await flush()
    }
    return { host, guest, guestLog, migrate, makeDeps }
  }

  it('still reports rematch votes after the host role has moved to a guest', async () => {
    const { host, guest, guestLog, migrate } = await migrationRoom('VOT234')
    host.startMatch([], classicMode.settings, 77)
    await flush()
    await migrate()

    guest.voteRematch()
    await flush()

    expect(guestLog).toContainEqual(
      expect.objectContaining({ kind: 'rematchVote', fromPeerId: 'peer_guest_2' }),
    )
    guest.destroy()
    host.destroy()
  })

  it('hands the chosen rules and board to late joiners after a lobby host migration', async () => {
    const { host, guest, migrate, makeDeps } = await migrationRoom('LAW234')
    const settings = { ...classicMode.settings, noRentInJail: true }
    host.setLobbyRules('quick', settings, 'mini-24')
    await flush()
    await migrate()

    const lateLog: LobbyActivityPayload[] = []
    const late = new P2pRoomClient(
      { onSnapshot: () => {}, onLobbyActivity: (p) => lateLog.push(p) },
      makeDeps('peer_guest_3'),
    )
    await late.joinRoom('Late', 'LAW234')
    await flush()

    expect(lateLog).toContainEqual(
      expect.objectContaining({ kind: 'rules', modeId: 'quick', boardId: 'mini-24', settings }),
    )
    late.destroy()
    guest.destroy()
    host.destroy()
  })
})

describe('buildOnlineMatchSeats name limits', () => {
  it('keeps de-duplicated names unique and within the 80 character protocol limit', () => {
    const long = 'A'.repeat(80)
    const presence = ['p1', 'p2', 'p3'].map((peerId, i) => ({
      peerId,
      name: long,
      isHost: i === 0,
      isBot: false,
      playerId: null,
    }))
    const names = buildOnlineMatchSeats(presence, []).map((seat) => seat.name)
    expect(names).toEqual([long, `${'A'.repeat(78)} 2`, `${'A'.repeat(78)} 3`])
  })
})

describe('peer secret', () => {
  it('sends the same secret on join and on every reconnect, and a different one per tab', async () => {
    const hub = new InMemoryHub()
    const sent: Array<{ peerId: string; secret?: string }> = []
    const original = hub.handleClientMessage.bind(hub)
    hub.handleClientMessage = (sender, msg) => {
      if (msg.type === 'room:create' || msg.type === 'room:join') sent.push(msg.payload)
      original(sender, msg)
    }
    const sockets: HubSocket[] = []
    const retries: Array<() => void> = []
    const open = (peerId: string) =>
      new P2pRoomClient(
        { onSnapshot: () => {} },
        {
          createSocket: () => {
            const s = hub.createSocket()
            sockets.push(s)
            return s
          },
          getPeerId: () => peerId,
          fetchIce: async () => [],
          setTimeout: (fn: () => void) => {
            retries.push(fn)
            return retries.length as never
          },
        },
      )
    const host = open('peer_host_1')
    await host.createRoom('Host', 'ROOM12')
    const other = open('peer_other_2')
    await other.createRoom('Other', 'ROOM34')
    await flush()
    sockets[0]?.close()
    for (const retry of retries.splice(0)) retry()
    await flush()

    const mine = sent.filter((p) => p.peerId === 'peer_host_1').map((p) => p.secret)
    expect(mine).toHaveLength(2)
    expect(mine[0]).toMatch(/^[0-9a-f]{32}$/)
    expect(mine[1]).toBe(mine[0])
    expect(sent.find((p) => p.peerId === 'peer_other_2')?.secret).not.toBe(mine[0])
    host.destroy()
    other.destroy()
  })
})
