import { classicMode } from '@antitrust/content'
import type { Game } from '@antitrust/engine'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { P2pRoomClient, type P2pRoomSnapshot } from './p2pRoom'
import { createPairedRtcPool, flush, type HubSocket, StrictHub } from './p2pTestKit'

interface Player {
  client: P2pRoomClient
  sockets: HubSocket[]
  /** While true, the player's network is down and every new socket dies at once. */
  offline: boolean
  snap: P2pRoomSnapshot | null
  game: Game | null
  seatsSeen: Array<{ playerId: number | null; isBot: boolean }>
}

const SETTLE_MS = 60_000

describe('online room resilience', () => {
  let hub: StrictHub
  let pool: ReturnType<typeof createPairedRtcPool>
  let everyone: Player[]

  beforeEach(() => {
    vi.useFakeTimers()
    hub = new StrictHub()
    pool = createPairedRtcPool()
    everyone = []
  })
  afterEach(() => {
    for (const p of everyone) p.client.destroy()
    vi.useRealTimers()
  })

  const settle = async (ms = SETTLE_MS) => {
    for (let t = 0; t < ms; t += 200) {
      await vi.advanceTimersByTimeAsync(200)
      await flush()
    }
  }

  const player = (peerId: string): Player => {
    const p = {
      sockets: [],
      offline: false,
      snap: null,
      game: null,
      seatsSeen: [],
    } as unknown as Player
    p.client = new P2pRoomClient(
      {
        onSnapshot: (s) => {
          p.snap = s
        },
        onGameState: (g, seats) => {
          p.game = g
          p.seatsSeen = seats.map(({ playerId, isBot }) => ({ playerId, isBot }))
        },
      },
      {
        origin: 'http://localhost:5173',
        createSocket: () => {
          const s = hub.createSocket()
          p.sockets.push(s)
          if (p.offline) setTimeout(() => s.close(), 1)
          return p.offline ? Object.assign(s, { send: () => {} }) : s
        },
        rtcFactory: pool.rtcFactory,
        fetchIce: async () => [],
        getPeerId: () => peerId,
      },
    )
    everyone.push(p)
    return p
  }

  const startedRoom = async () => {
    const host = player('peer_host_1')
    const lan = player('peer_guest_2')
    const mai = player('peer_guest_3')
    await host.client.createRoom('Host', 'ROOM12')
    await flush()
    await lan.client.joinRoom('Lan', 'ROOM12')
    await flush()
    await mai.client.joinRoom('Mai', 'ROOM12')
    await flush()
    host.client.startMatch([], classicMode.settings, 42)
    await flush()
    return { host, lan, mai }
  }

  it('lets a host whose network blinked come back to their own seat', async () => {
    const { host, lan, mai } = await startedRoom()

    host.sockets.at(-1)?.close()
    await flush()
    expect(lan.snap?.isHost).toBe(true)
    await settle()

    expect(host.snap).toMatchObject({ status: 'connected', isHost: false, myPlayerId: 0 })
    expect(lan.game?.state.players.map((p) => p.isBot)).toEqual([false, false, false])
    expect(mai.snap).toMatchObject({ status: 'connected', p2pOpen: true })

    host.client.sendCommand({ type: 'roll', player: 0 })
    await flush()
    expect(lan.game?.state.seq).toBe(1)
    expect(mai.game?.state.seq).toBe(1)
  })

  it('keeps trying while the whole room is down, and resumes when it is back', async () => {
    const { host, lan, mai } = await startedRoom()
    const all = [host, lan, mai]
    for (const p of all) p.offline = true
    for (const p of [mai, lan, host]) p.sockets.at(-1)?.close()
    await settle(1000)
    for (const p of all) p.offline = false
    await settle()

    expect(all.map((p) => p.snap?.status)).toEqual(['connected', 'connected', 'connected'])
    expect(all.filter((p) => p.snap?.isHost)).toHaveLength(1)
    expect(all.map((p) => p.snap?.myPlayerId)).toEqual([0, 1, 2])
  })

  it('opens one new connection after the direct link drops, not an endless stream', async () => {
    const { lan } = await startedRoom()
    const before = lan.sockets.length

    pool.dropGuestLink(0)
    await settle()

    expect(lan.snap).toMatchObject({ status: 'connected', p2pOpen: true })
    expect(lan.sockets.length - before).toBeLessThanOrEqual(2)
  })

  it('gives up with an error when a direct connection can never be made', async () => {
    const host = player('peer_host_1')
    const lan = player('peer_guest_2')
    await host.client.createRoom('Host', 'ROOM12')
    await flush()
    pool.blockLinks()
    await lan.client.joinRoom('Lan', 'ROOM12')
    await settle(120_000)

    expect(lan.snap).toMatchObject({ status: 'error', errorCode: 'reconnect_failed' })
  })

  it('tells the host table which seats are bots right after a hand-over, on every move', async () => {
    const { host, lan } = await startedRoom()
    lan.client.leaveRoom()
    await settle(10_000)
    expect(host.seatsSeen[1]?.isBot).toBe(true)

    host.client.sendCommand({ type: 'roll', player: 0 })
    await flush()
    expect(host.seatsSeen[1]?.isBot).toBe(true)
  })

  it('plays a bot for a guest who is listed in the room but unreachable, until they return', async () => {
    const { host } = await startedRoom()
    pool.blockLinks()
    pool.dropGuestLink(0)
    await settle(9000)
    expect(host.game?.state.players[1]?.isBot).toBe(true)

    pool.unblockLinks()
    await settle(30_000)
    expect(host.game?.state.players[1]?.isBot).toBe(false)
  })

  it('pings the room server, so a dead host can be told from a quiet one', async () => {
    const { host, lan } = await startedRoom()
    const sent: string[] = []
    for (const p of [host, lan]) {
      const ws = p.sockets.at(-1)
      if (ws) ws.onRaw = (raw) => sent.push(raw)
    }
    await settle(11_000)
    expect(sent.filter((raw) => raw === 'ping')).toHaveLength(2)
  })

  it('shrugs off a host command that lost a race instead of crashing the table', async () => {
    const { host } = await startedRoom()
    host.client.sendCommand({ type: 'roll', player: 0 })
    expect(() => host.client.sendCommand({ type: 'bid', player: 0, amount: 2 })).not.toThrow()
    expect(host.game?.state.seq).toBe(1)
  })
})
