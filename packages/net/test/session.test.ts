import { classicBoard, classicDecks, classicMode } from '@antitrust/content'
import { createGame, hashState } from '@antitrust/engine'
import { describe, expect, it } from 'vitest'
import { HostSession, type Message, makeMessage, PeerSession, type Seat } from '../src'

function createInMemoryBus() {
  const peerInbox: Array<{ peerId: string; msg: Message }> = []
  const hostInbox: Array<{ peerId: string; msg: Message }> = []
  return { peerInbox, hostInbox }
}

describe('HostSession and PeerSession', () => {
  it('syncs snapshot, validates peer seat ownership, replays commands, and detects hash desync', () => {
    const init = createGame({
      modeId: classicMode.id,
      board: classicBoard,
      decks: classicDecks,
      settings: classicMode.settings,
      players: [
        { id: 0, name: 'Host' },
        { id: 1, name: 'Guest' },
      ],
      seed: 77,
    })

    const seats: Seat[] = [
      { peerId: 'peer_host_1', name: 'Host', isHost: true, isBot: false, playerId: 0 },
      { peerId: 'peer_guest_2', name: 'Guest', isHost: false, isBot: false, playerId: 1 },
    ]

    const bus = createInMemoryBus()
    const hostSent: Array<{ peerId: string; msg: Message }> = []
    const peerSent: Message[] = []
    const desyncs: Array<{ seq: number; expected: string; actual: string }> = []
    const hostErrors: Array<{ peerId: string; code: string }> = []

    const host = new HostSession({
      game: init.game,
      seats,
      transport: {
        send(peerId, message) {
          hostSent.push({ peerId, msg: message })
          bus.peerInbox.push({ peerId, msg: message })
        },
        broadcast(message) {
          for (const seat of seats) {
            if (seat.peerId && !seat.isHost) {
              hostSent.push({ peerId: seat.peerId, msg: message })
              bus.peerInbox.push({ peerId: seat.peerId, msg: message })
            }
          }
        },
      },
      onError(peerId, code) {
        hostErrors.push({ peerId, code })
      },
    })

    const peer = new PeerSession({
      send(message) {
        peerSent.push(message)
        bus.hostInbox.push({ peerId: 'peer_guest_2', msg: message })
      },
      onDesync(info) {
        desyncs.push(info)
      },
    })

    const flush = () => {
      while (bus.peerInbox.length > 0 || bus.hostInbox.length > 0) {
        const toPeer = bus.peerInbox.shift()
        if (toPeer) peer.handleMessage(toPeer.msg)
        const toHost = bus.hostInbox.shift()
        if (toHost) host.handleMessage(toHost.peerId, toHost.msg)
      }
    }

    const requirePeerGame = () => {
      if (!peer.game) throw new Error('expected peer game snapshot')
      return peer.game
    }

    // Host sends initial snapshot to guest
    host.sendSnapshot('peer_guest_2')
    flush()
    expect(peer.game).not.toBeNull()
    expect(hashState(requirePeerGame().state)).toBe(hashState(host.game.state))

    // Guest tries to spoof host's playerId 0 -> rejected
    host.handleMessage(
      'peer_guest_2',
      makeMessage('command', { clientSeq: 1, command: { type: 'roll', player: 0 } }),
    )
    flush()
    expect(hostErrors.some((e) => e.peerId === 'peer_guest_2' && e.code === 'forbidden')).toBe(true)
    expect(host.game.state.seq).toBe(0)

    // Host executes its own roll
    host.submitLocalCommand({ type: 'roll', player: 0 })
    flush()
    expect(host.game.state.seq).toBe(1)
    expect(requirePeerGame().state.seq).toBe(1)
    expect(hashState(requirePeerGame().state)).toBe(hashState(host.game.state))

    // Hash check matches
    host.requestHashCheck()
    flush()
    expect(desyncs).toHaveLength(0)

    // Force a mismatch on peer -> detected on commandAccepted
    host.handleMessage(
      'peer_guest_2',
      makeMessage('hashReport', { seq: 1, hash: 'deadbeefdeadbeef', lastSeq: 1 }),
    )
    peer.handleMessage(
      makeMessage('commandAccepted', {
        seq: 2,
        hash: '0000000000000000',
        events: [],
        playerId: null,
        command: null,
      }),
    )
    expect(desyncs).toHaveLength(1)

    // Re-sync with snapshot clears drift
    host.sendSnapshot('peer_guest_2')
    flush()
    expect(hashState(requirePeerGame().state)).toBe(hashState(host.game.state))
  })

  it('relays stamped chat and reactions, self-heals stale seq, supports ping/pong and updateSeats', () => {
    const init = createGame({
      modeId: classicMode.id,
      board: classicBoard,
      decks: classicDecks,
      settings: classicMode.settings,
      players: [
        { id: 0, name: 'Host' },
        { id: 1, name: 'Guest' },
        { id: 2, name: 'Other' },
      ],
      seed: 99,
    })

    const seats: Seat[] = [
      { peerId: 'peer_host_1', name: 'Host', isHost: true, isBot: false, playerId: 0 },
      { peerId: 'peer_guest_2', name: 'Guest', isHost: false, isBot: false, playerId: 1 },
      { peerId: 'peer_guest_3', name: 'Other', isHost: false, isBot: false, playerId: 2 },
    ]

    const guest2Inbox: Message[] = []
    const guest3Inbox: Message[] = []
    const hostInbox: Array<{ peerId: string; msg: Message }> = []
    const hostChats: Array<{ from: string | null; text: string }> = []
    const hostReactions: Array<{ from: string | null; playerId: number | null; kind: string }> = []
    const peer2Chats: Array<{ from: string | null; text: string }> = []
    const peer2Reactions: Array<{ from: string | null; playerId: number | null; kind: string }> = []
    const peer3Chats: Array<{ from: string | null; text: string }> = []
    const peer2Pongs: number[] = []
    const hostPongs: Array<{ peerId: string; ts: number }> = []
    const desyncs: number[] = []

    const host = new HostSession({
      game: init.game,
      seats,
      transport: {
        send(peerId, message) {
          if (peerId === 'peer_guest_2') guest2Inbox.push(message)
          if (peerId === 'peer_guest_3') guest3Inbox.push(message)
        },
        broadcast(message) {
          guest2Inbox.push(message)
          guest3Inbox.push(message)
        },
      },
      onChat(payload) {
        hostChats.push({ from: payload.from, text: payload.text })
      },
      onReaction(payload) {
        hostReactions.push({ from: payload.from, playerId: payload.playerId, kind: payload.kind })
      },
      onPong(peerId, ts) {
        hostPongs.push({ peerId, ts })
      },
    })

    const peer2 = new PeerSession({
      send(message) {
        hostInbox.push({ peerId: 'peer_guest_2', msg: message })
      },
      onChat(payload) {
        peer2Chats.push({ from: payload.from, text: payload.text })
      },
      onReaction(payload) {
        peer2Reactions.push({ from: payload.from, playerId: payload.playerId, kind: payload.kind })
      },
      onPong(ts) {
        peer2Pongs.push(ts)
      },
      onDesync(info) {
        desyncs.push(info.seq)
      },
    })

    const peer3 = new PeerSession({
      send(message) {
        hostInbox.push({ peerId: 'peer_guest_3', msg: message })
      },
      onChat(payload) {
        peer3Chats.push({ from: payload.from, text: payload.text })
      },
    })

    const flush = () => {
      while (guest2Inbox.length > 0 || guest3Inbox.length > 0 || hostInbox.length > 0) {
        const m2 = guest2Inbox.shift()
        if (m2) peer2.handleMessage(m2)
        const m3 = guest3Inbox.shift()
        if (m3) peer3.handleMessage(m3)
        const mh = hostInbox.shift()
        if (mh) host.handleMessage(mh.peerId, mh.msg)
      }
    }

    host.broadcastSnapshot()
    flush()

    // Guest tries to spoof sender name/playerId on chat and reaction -> host stamps from seat table
    peer2.sendChat('hello table', 'SpoofedName')
    peer2.sendReaction('wave', 'SpoofedName', 0)
    flush()
    expect(hostChats).toEqual([{ from: 'Guest', text: 'hello table' }])
    expect(peer3Chats).toEqual([{ from: 'Guest', text: 'hello table' }])
    expect(hostReactions).toEqual([{ from: 'Guest', playerId: 1, kind: 'wave' }])
    expect(peer2Reactions).toEqual([{ from: 'Guest', playerId: 1, kind: 'wave' }])

    // Host sends its own chat and reaction
    host.sendChat('welcome!', 0)
    host.sendReaction('celebrate', 0)
    flush()
    expect(peer2Chats.at(-1)).toEqual({ from: 'Host', text: 'welcome!' })
    expect(peer2Reactions.at(-1)).toEqual({ from: 'Host', playerId: 0, kind: 'celebrate' })

    // Bidirectional heartbeat ping/pong
    host.sendPing('peer_guest_2', 123)
    peer2.sendPing(456)
    flush()
    expect(hostPongs).toEqual([{ peerId: 'peer_guest_2', ts: 123 }])
    expect(peer2Pongs).toEqual([456])

    // Advance host while peer2 misses the command -> peer2 detects desync, sends hashReport, host auto-resyncs
    host.submitLocalCommand({ type: 'roll', player: 0 })
    // Clear guest2Inbox so peer2 misses seq 1
    guest2Inbox.length = 0
    guest3Inbox.length = 0
    expect(peer2.game?.state.seq).toBe(0)
    expect(host.game.state.seq).toBe(1)

    peer2.handleMessage(
      makeMessage('commandAccepted', {
        seq: 2,
        hash: 'deadbeefdeadbeef',
        events: [],
        playerId: null,
        command: null,
      }),
    )
    flush()
    expect(desyncs).toContain(2)
    expect(peer2.game?.state.seq).toBe(1)
    expect(peer2.game ? hashState(peer2.game.state) : '').toBe(hashState(host.game.state))

    // updateSeats updates host seats and broadcasts roster
    const updatedSeats: Seat[] = seats.map((s) =>
      s.playerId === 2 ? { ...s, name: 'Renamed' } : s,
    )
    host.updateSeats(updatedSeats)
    flush()
    expect(host.seats[2]?.name).toBe('Renamed')
    expect(peer2.seats[2]?.name).toBe('Renamed')
    expect(peer3.seats[2]?.name).toBe('Renamed')
  })

  it('broadcasts room:lobby to peers and rate-limits chat/reaction bursts per peer', () => {
    const init = createGame({
      modeId: classicMode.id,
      board: classicBoard,
      decks: classicDecks,
      settings: classicMode.settings,
      players: [
        { id: 0, name: 'Host' },
        { id: 1, name: 'Guest' },
      ],
      seed: 101,
    })

    const seats: Seat[] = [
      { peerId: 'peer_host_1', name: 'Host', isHost: true, isBot: false, playerId: 0 },
      { peerId: 'peer_guest_2', name: 'Guest', isHost: false, isBot: false, playerId: 1 },
    ]

    let clock = 1000
    const peerInbox: Message[] = []
    const hostErrors: Array<{ peerId: string; code: string }> = []
    const chatCount = { n: 0 }
    const reactionCount = { n: 0 }
    let returnedToLobby = 0

    const host = new HostSession({
      game: init.game,
      seats,
      now: () => clock,
      transport: {
        send(peerId, message) {
          if (peerId === 'peer_guest_2') peerInbox.push(message)
        },
        broadcast(message) {
          peerInbox.push(message)
        },
      },
      onChat() {
        chatCount.n += 1
      },
      onReaction() {
        reactionCount.n += 1
      },
      onError(peerId, code) {
        hostErrors.push({ peerId, code })
      },
    })

    const peer = new PeerSession({
      send() {},
      onReturnToLobby() {
        returnedToLobby += 1
      },
    })

    const flushPeer = () => {
      while (peerInbox.length > 0) {
        const msg = peerInbox.shift()
        if (msg) peer.handleMessage(msg)
      }
    }

    host.broadcastSnapshot()
    flushPeer()
    expect(peer.game).not.toBeNull()

    // Burst 7 chats within 5s -> only first 5 pass, 2 rate_limited
    for (let i = 0; i < 7; i += 1) {
      host.handleMessage(
        'peer_guest_2',
        makeMessage('chat', { from: 'Guest', text: `msg ${i}`, ts: clock }),
      )
    }
    expect(chatCount.n).toBe(5)
    expect(hostErrors.filter((e) => e.code === 'rate_limited')).toHaveLength(2)

    // Burst 8 reactions within 5s -> only first 6 pass, 2 rate_limited
    for (let i = 0; i < 8; i += 1) {
      host.handleMessage(
        'peer_guest_2',
        makeMessage('reaction', { from: 'Guest', playerId: 1, kind: 'wave', ts: clock }),
      )
    }
    expect(reactionCount.n).toBe(6)
    expect(hostErrors.filter((e) => e.code === 'rate_limited')).toHaveLength(4)

    // After 5s window elapses, messages pass again
    clock += 5001
    host.handleMessage(
      'peer_guest_2',
      makeMessage('chat', { from: 'Guest', text: 'after window', ts: clock }),
    )
    host.handleMessage(
      'peer_guest_2',
      makeMessage('reaction', { from: 'Guest', playerId: 1, kind: 'gg', ts: clock }),
    )
    expect(chatCount.n).toBe(6)
    expect(reactionCount.n).toBe(7)

    // returnToLobby clears peer game and invokes callback
    host.returnToLobby()
    flushPeer()
    expect(peer.game).toBeNull()
    expect(returnedToLobby).toBe(1)
  })

  it('syncs player-to-player trade between host and peer and rejects forged responses', () => {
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

    const tileA = classicBoard.tiles.findIndex((t) => t.kind === 'property')
    const st = JSON.parse(JSON.stringify(init.game.state)) as typeof init.game.state
    st.pending = [{ id: 10, kind: 'manage', player: 0 }]
    st.tiles[tileA] = { owner: 0, mortgaged: false, houses: 0 }
    const startGame = { ...init.game, state: st }
    const startHostCash = st.players[0]?.cash ?? 0
    const startGuestCash = st.players[1]?.cash ?? 0

    const seats: Seat[] = [
      { peerId: 'peer_host_1', name: 'Host', isHost: true, isBot: false, playerId: 0 },
      { peerId: 'peer_guest_2', name: 'Guest', isHost: false, isBot: false, playerId: 1 },
    ]

    const bus = createInMemoryBus()
    const hostErrors: Array<{ peerId: string; code: string }> = []

    const host = new HostSession({
      game: startGame,
      seats,
      transport: {
        send(peerId, message) {
          bus.peerInbox.push({ peerId, msg: message })
        },
        broadcast(message) {
          bus.peerInbox.push({ peerId: 'peer_guest_2', msg: message })
        },
      },
      onError(peerId, code) {
        hostErrors.push({ peerId, code })
      },
    })

    const peer = new PeerSession({
      send(message) {
        bus.hostInbox.push({ peerId: 'peer_guest_2', msg: message })
      },
    })

    const flush = () => {
      while (bus.peerInbox.length > 0 || bus.hostInbox.length > 0) {
        const toPeer = bus.peerInbox.shift()
        if (toPeer) peer.handleMessage(toPeer.msg)
        const toHost = bus.hostInbox.shift()
        if (toHost) host.handleMessage(toHost.peerId, toHost.msg)
      }
    }

    host.sendSnapshot('peer_guest_2')
    flush()

    // Host proposes tileA for $200 cash
    host.submitLocalCommand({
      type: 'proposeTrade',
      player: 0,
      to: 1,
      offer: { cash: 0, tiles: [tileA], jailCards: 0 },
      request: { cash: 200, tiles: [], jailCards: 0 },
    })
    flush()

    const pend = host.game.state.pending[0]
    expect(pend?.kind).toBe('trade')
    if (pend?.kind !== 'trade') throw new Error('expected pending trade')
    expect(peer.game ? hashState(peer.game.state) : '').toBe(hashState(host.game.state))

    // Guest tries to forge Host's cancelTrade -> forbidden
    host.handleMessage(
      'peer_guest_2',
      makeMessage('command', {
        clientSeq: 1,
        command: { type: 'cancelTrade', player: 0, tradeId: pend.id },
      }),
    )
    expect(hostErrors.some((e) => e.code === 'forbidden')).toBe(true)

    // Host tries to forge Guest's acceptTrade (via direct apply) is blocked by engine player check too;
    // Guest accepts cleanly -> both replicas match hash and swap assets.
    peer.sendCommand({ type: 'acceptTrade', player: 1, tradeId: pend.id })
    flush()

    expect(host.game.state.tiles[tileA]?.owner).toBe(1)
    expect(host.game.state.players[0]?.cash).toBe(startHostCash + 200)
    expect(host.game.state.players[1]?.cash).toBe(startGuestCash - 200)
    expect(peer.game ? hashState(peer.game.state) : '').toBe(hashState(host.game.state))
  })

  it('sends and receives lobby:activity messages through PeerSession', () => {
    const sent: Message[] = []
    const received: unknown[] = []
    const peer = new PeerSession({
      send(message) {
        sent.push(message)
      },
      onLobbyActivity(payload) {
        received.push(payload)
      },
    })

    const readyPayload = {
      kind: 'ready' as const,
      fromPeerId: 'peer_guest_2',
      fromName: 'Guest',
      ready: true,
      ts: 5000,
    }
    peer.sendLobbyActivity(readyPayload)
    expect(sent).toHaveLength(1)
    expect(sent[0]).toEqual(makeMessage('lobby:activity', readyPayload))

    const rollMsg = makeMessage('lobby:activity', {
      kind: 'diceRoll',
      fromPeerId: 'peer_host_1',
      fromName: 'Host',
      dice: [6, 6],
      ts: 5005,
    })
    peer.handleMessage(rollMsg)
    expect(received).toHaveLength(1)
    expect(received[0]).toEqual({
      kind: 'diceRoll',
      fromPeerId: 'peer_host_1',
      fromName: 'Host',
      dice: [6, 6],
      ts: 5005,
    })
  })

  it('relays stamped rematchVote lobby:activity messages inside HostSession', () => {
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
    const broadcasts: Message[] = []
    const hostSeen: unknown[] = []
    const host = new HostSession({
      game: init.game,
      seats,
      now: () => 9999,
      transport: {
        send() {},
        broadcast(msg) {
          broadcasts.push(msg)
        },
      },
      onLobbyActivity(payload) {
        hostSeen.push(payload)
      },
    })

    host.handleMessage(
      'peer_guest_2',
      makeMessage('lobby:activity', {
        kind: 'rematchVote',
        fromPeerId: 'spoofed',
        fromName: 'Fake',
        ts: 1,
      }),
    )

    expect(hostSeen).toEqual([
      { kind: 'rematchVote', fromPeerId: 'peer_guest_2', fromName: 'Guest', ts: 9999 },
    ])
    expect(broadcasts).toEqual([
      makeMessage('lobby:activity', {
        kind: 'rematchVote',
        fromPeerId: 'peer_guest_2',
        fromName: 'Guest',
        ts: 9999,
      }),
    ])
  })

  it('lets only the host clock drop the hammer on a live auction', () => {
    const init = createGame({
      board: classicBoard,
      decks: classicDecks,
      settings: { ...classicMode.settings, auctionStyle: 'live' },
      players: [
        { id: 0, name: 'Host' },
        { id: 1, name: 'Guest' },
      ],
      seed: 3,
    })
    init.game.state.pending = [
      {
        id: 9,
        kind: 'liveAuction',
        tile: 3,
        eligible: [0, 1],
        highBid: 2,
        leader: 1,
        out: [],
      },
    ]
    const replies: Message[] = []
    const host = new HostSession({
      game: init.game,
      seats: [
        { peerId: 'peer_host_1', name: 'Host', isHost: true, isBot: false, playerId: 0 },
        { peerId: 'peer_guest_2', name: 'Guest', isHost: false, isBot: false, playerId: 1 },
      ],
      transport: { send: (_id, msg) => replies.push(msg), broadcast: () => {} },
    })
    const hammer = { type: 'hammer', player: 1, amount: 2 } as const
    host.handleMessage('peer_guest_2', makeMessage('command', { clientSeq: 1, command: hammer }))
    expect(replies.at(-1)).toMatchObject({ type: 'error', payload: { code: 'forbidden' } })
    expect(host.game.state.tiles[3]?.owner).toBeNull()

    host.submitLocalCommand({ ...hammer, player: 0 })
    expect(host.game.state.tiles[3]?.owner).toBe(1)
  })
})
