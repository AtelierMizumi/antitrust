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
})
