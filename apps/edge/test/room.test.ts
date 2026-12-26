import { SELF } from 'cloudflare:test'
import {
  decodeMessage,
  encodeMessage,
  type Message,
  makeMessage,
  sdpOfferSignal,
} from '@antitrust/net'
import { describe, expect, it } from 'vitest'
import worker, { type Env } from '../src/index'

async function openRoomSocket(code: string): Promise<WebSocket> {
  const res = await SELF.fetch(`https://edge.local/rooms/${code}`, {
    headers: { Upgrade: 'websocket' },
  })
  expect(res.status).toBe(101)
  const ws = res.webSocket
  if (!ws) throw new Error('expected webSocket on 101 response')
  ws.accept()
  return ws
}

function createReader(ws: WebSocket) {
  const queue: Message[] = []
  const waiters: Array<(msg: Message) => void> = []

  ws.addEventListener('message', (ev) => {
    const msg = decodeMessage(String(ev.data))
    const waiter = waiters.shift()
    if (waiter) {
      waiter(msg)
    } else {
      queue.push(msg)
    }
  })

  return {
    next(timeoutMs = 2000): Promise<Message> {
      const queued = queue.shift()
      if (queued) return Promise.resolve(queued)
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          const idx = waiters.indexOf(onMsg)
          if (idx >= 0) waiters.splice(idx, 1)
          reject(new Error(`timed out waiting for WS message after ${timeoutMs}ms`))
        }, timeoutMs)
        const onMsg = (msg: Message) => {
          clearTimeout(timer)
          resolve(msg)
        }
        waiters.push(onMsg)
      })
    },
  }
}

function waitForClose(ws: WebSocket, timeoutMs = 2000): Promise<CloseEvent> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`timed out waiting for WS close after ${timeoutMs}ms`)),
      timeoutMs,
    )
    ws.addEventListener(
      'close',
      (ev) => {
        clearTimeout(timer)
        resolve(ev)
      },
      { once: true },
    )
  })
}

describe('antitrust edge signaling worker', () => {
  it('serves /health, validates /rooms/:code, and returns fallback STUN from /turn', async () => {
    const healthRes = await SELF.fetch('https://edge.local/health')
    expect(healthRes.status).toBe(200)
    expect(await healthRes.json()).toEqual({ ok: true })

    const noUpgrade = await SELF.fetch('https://edge.local/rooms/ABCD12')
    expect(noUpgrade.status).toBe(426)

    const badCode = await SELF.fetch('https://edge.local/rooms/bad!!', {
      headers: { Upgrade: 'websocket' },
    })
    expect(badCode.status).toBe(400)

    const turnRes = await SELF.fetch('https://edge.local/turn')
    expect(turnRes.status).toBe(200)
    const turnBody = (await turnRes.json()) as { iceServers: Array<{ urls: string | string[] }> }
    expect(Array.isArray(turnBody.iceServers)).toBe(true)
    expect(turnBody.iceServers.length).toBeGreaterThan(0)
  })

  it('handles room create/join lifecycle, conflict, and missing room errors', async () => {
    const hostWs = await openRoomSocket('ROOM01')
    const conflictWs = await openRoomSocket('ROOM01')
    const emptyWs = await openRoomSocket('EMPTY1')
    const guestWs = await openRoomSocket('ROOM01')
    try {
      const hostRead = createReader(hostWs)
      const conflictRead = createReader(conflictWs)
      const emptyRead = createReader(emptyWs)
      const guestRead = createReader(guestWs)

      // Joining an empty room fails with room_not_found
      emptyWs.send(
        encodeMessage(makeMessage('room:join', { name: 'Guest', peerId: 'peer_empty_1' })),
      )
      const missing = await emptyRead.next()
      expect(missing.type).toBe('error')
      if (missing.type === 'error') {
        expect(missing.payload.code).toBe('room_not_found')
        expect(missing.payload.fatal).toBe(true)
      }

      // Host creates room
      hostWs.send(
        encodeMessage(makeMessage('room:create', { name: 'Host', peerId: 'peer_host_1' })),
      )
      const hostJoined = await hostRead.next()
      expect(hostJoined).toEqual(
        makeMessage('room:joined', { peerId: 'peer_host_1', isHost: true }),
      )
      const hostRoster1 = await hostRead.next()
      expect(hostRoster1.type).toBe('roster')
      if (hostRoster1.type === 'roster') {
        expect(hostRoster1.payload.seats).toEqual([
          { peerId: 'peer_host_1', name: 'Host', isHost: true, isBot: false, playerId: null },
        ])
      }

      // Second create by another peer fails with room_exists
      conflictWs.send(
        encodeMessage(makeMessage('room:create', { name: 'Other', peerId: 'peer_other_9' })),
      )
      const conflictErr = await conflictRead.next()
      expect(conflictErr.type).toBe('error')
      if (conflictErr.type === 'error') {
        expect(conflictErr.payload.code).toBe('room_exists')
        expect(conflictErr.payload.fatal).toBe(true)
      }

      // Guest joins
      guestWs.send(
        encodeMessage(makeMessage('room:join', { name: 'Guest', peerId: 'peer_guest_2' })),
      )
      const guestJoined = await guestRead.next()
      expect(guestJoined).toEqual(
        makeMessage('room:joined', { peerId: 'peer_guest_2', isHost: false }),
      )

      const hostRoster2 = await hostRead.next()
      const guestRoster2 = await guestRead.next()
      expect(hostRoster2.type).toBe('roster')
      expect(guestRoster2).toEqual(hostRoster2)
      if (guestRoster2.type === 'roster') {
        expect(guestRoster2.payload.seats).toHaveLength(2)
        expect(guestRoster2.payload.seats.every((s) => s.playerId === null && !s.isBot)).toBe(true)
      }
    } finally {
      hostWs.close()
      conflictWs.close()
      emptyWs.close()
      guestWs.close()
    }
  })

  it('stamps signal.from server-side, enforces host-only kick, rejects game envelopes, handles ping and leave', async () => {
    const hostWs = await openRoomSocket('SIG001')
    const guestWs = await openRoomSocket('SIG001')
    try {
      const hostRead = createReader(hostWs)
      const guestRead = createReader(guestWs)

      hostWs.send(
        encodeMessage(makeMessage('room:create', { name: 'Host', peerId: 'peer_host_1' })),
      )
      await hostRead.next()
      await hostRead.next()

      guestWs.send(
        encodeMessage(makeMessage('room:join', { name: 'Guest', peerId: 'peer_guest_2' })),
      )
      await guestRead.next()
      await guestRead.next()
      await hostRead.next()

      // Guest spoofs `from` -> edge must overwrite with real peerId and strip `to`
      guestWs.send(
        encodeMessage(
          makeMessage('signal', {
            to: 'peer_host_1',
            from: 'spoofed_attacker',
            data: sdpOfferSignal('v=0\r\n'),
          }),
        ),
      )
      const relayed = await hostRead.next()
      expect(relayed.type).toBe('signal')
      if (relayed.type === 'signal') {
        expect(relayed.payload.from).toBe('peer_guest_2')
        expect(relayed.payload.to).toBeUndefined()
      }

      // ping -> pong
      guestWs.send(encodeMessage(makeMessage('ping', { ts: 4242 })))
      expect(await guestRead.next()).toEqual(makeMessage('pong', { ts: 4242 }))

      // Invalid JSON and disallowed game envelopes return bad_message without crashing
      guestWs.send('not-valid-json{{{')
      const badJsonErr = await guestRead.next()
      expect(badJsonErr.type).toBe('error')
      if (badJsonErr.type === 'error') {
        expect(badJsonErr.payload.code).toBe('bad_message')
        expect(badJsonErr.payload.fatal).toBe(false)
      }

      guestWs.send(
        encodeMessage(
          makeMessage('command', { clientSeq: 1, command: { type: 'roll', player: 0 } }),
        ),
      )
      const disallowedErr = await guestRead.next()
      expect(disallowedErr.type).toBe('error')
      if (disallowedErr.type === 'error') {
        expect(disallowedErr.payload.code).toBe('bad_message')
        expect(disallowedErr.payload.fatal).toBe(false)
      }

      // Guest trying to kick host is forbidden
      guestWs.send(encodeMessage(makeMessage('room:kick', { peerId: 'peer_host_1' })))
      const kickDenied = await guestRead.next()
      expect(kickDenied.type).toBe('error')
      if (kickDenied.type === 'error') {
        expect(kickDenied.payload.code).toBe('forbidden')
      }

      // Host kicks guest
      const closedPromise = waitForClose(guestWs)
      hostWs.send(encodeMessage(makeMessage('room:kick', { peerId: 'peer_guest_2' })))
      const kickedMsg = await guestRead.next()
      expect(kickedMsg.type).toBe('error')
      if (kickedMsg.type === 'error') {
        expect(kickedMsg.payload.code).toBe('kicked')
        expect(kickedMsg.payload.fatal).toBe(true)
      }
      await closedPromise

      const afterKickRoster = await hostRead.next()
      expect(afterKickRoster.type).toBe('roster')
      if (afterKickRoster.type === 'roster') {
        expect(afterKickRoster.payload.seats).toHaveLength(1)
        expect(afterKickRoster.payload.seats[0]?.peerId).toBe('peer_host_1')
      }
    } finally {
      hostWs.close()
      try {
        guestWs.close()
      } catch {
        // already closed by kick
      }
    }
  })

  it('updates roster when a peer sends room:leave', async () => {
    const hostWs = await openRoomSocket('LEV001')
    const guestWs = await openRoomSocket('LEV001')
    try {
      const hostRead = createReader(hostWs)
      const guestRead = createReader(guestWs)

      hostWs.send(
        encodeMessage(makeMessage('room:create', { name: 'Host', peerId: 'peer_host_1' })),
      )
      await hostRead.next()
      await hostRead.next()

      guestWs.send(
        encodeMessage(makeMessage('room:join', { name: 'Guest', peerId: 'peer_guest_2' })),
      )
      await guestRead.next()
      await guestRead.next()
      await hostRead.next()

      const guestClosed = waitForClose(guestWs)
      guestWs.send(encodeMessage(makeMessage('room:leave', {})))
      await guestClosed

      const rosterAfterLeave = await hostRead.next()
      expect(rosterAfterLeave.type).toBe('roster')
      if (rosterAfterLeave.type === 'roster') {
        expect(rosterAfterLeave.payload.seats).toHaveLength(1)
        expect(rosterAfterLeave.payload.seats[0]?.peerId).toBe('peer_host_1')
      }
    } finally {
      hostWs.close()
      try {
        guestWs.close()
      } catch {
        // already closed
      }
    }
  })

  it('migrates host to earliest-joined guest on host leave and allows new joins', async () => {
    const hostWs = await openRoomSocket('MIG001')
    const guest1Ws = await openRoomSocket('MIG001')
    const guest2Ws = await openRoomSocket('MIG001')
    const lateWs = await openRoomSocket('MIG001')
    try {
      const hostRead = createReader(hostWs)
      const g1Read = createReader(guest1Ws)
      const g2Read = createReader(guest2Ws)
      const lateRead = createReader(lateWs)

      hostWs.send(
        encodeMessage(makeMessage('room:create', { name: 'Host', peerId: 'peer_host_1' })),
      )
      await hostRead.next()
      await hostRead.next()

      guest1Ws.send(
        encodeMessage(makeMessage('room:join', { name: 'Guest1', peerId: 'peer_guest_1' })),
      )
      await g1Read.next()
      await g1Read.next()
      await hostRead.next()

      guest2Ws.send(
        encodeMessage(makeMessage('room:join', { name: 'Guest2', peerId: 'peer_guest_2' })),
      )
      await g2Read.next()
      await g2Read.next()
      await g1Read.next()
      await hostRead.next()

      // Host leaves -> Guest1 (earliest) is promoted to host
      const hostClosed = waitForClose(hostWs)
      hostWs.send(encodeMessage(makeMessage('room:leave', {})))
      await hostClosed

      const g1Mig = await g1Read.next()
      const g2Mig = await g2Read.next()
      expect(g1Mig).toEqual(makeMessage('hostMigration', { newHostPeerId: 'peer_guest_1' }))
      expect(g2Mig).toEqual(makeMessage('hostMigration', { newHostPeerId: 'peer_guest_1' }))

      const g1Roster = await g1Read.next()
      const g2Roster = await g2Read.next()
      expect(g1Roster.type).toBe('roster')
      expect(g2Roster).toEqual(g1Roster)
      if (g1Roster.type === 'roster') {
        expect(g1Roster.payload.seats[0]?.peerId).toBe('peer_guest_1')
        expect(g1Roster.payload.seats[0]?.isHost).toBe(true)
        expect(g1Roster.payload.seats[1]?.peerId).toBe('peer_guest_2')
        expect(g1Roster.payload.seats[1]?.isHost).toBe(false)
      }

      // Late joiner can now join the migrated room
      lateWs.send(encodeMessage(makeMessage('room:join', { name: 'Late', peerId: 'peer_late_3' })))
      const lateJoined = await lateRead.next()
      expect(lateJoined).toEqual(
        makeMessage('room:joined', { peerId: 'peer_late_3', isHost: false }),
      )
      await lateRead.next()
      await g1Read.next()
      await g2Read.next()

      // When ALL peers leave, room becomes empty and rejects joins with room_not_found
      const c1 = waitForClose(guest1Ws)
      const c2 = waitForClose(guest2Ws)
      const c3 = waitForClose(lateWs)
      guest1Ws.send(encodeMessage(makeMessage('room:leave', {})))
      guest2Ws.send(encodeMessage(makeMessage('room:leave', {})))
      lateWs.send(encodeMessage(makeMessage('room:leave', {})))
      await Promise.all([c1, c2, c3])

      const afterEmptyWs = await openRoomSocket('MIG001')
      try {
        const afterEmptyRead = createReader(afterEmptyWs)
        afterEmptyWs.send(
          encodeMessage(makeMessage('room:join', { name: 'After', peerId: 'peer_after_4' })),
        )
        const err = await afterEmptyRead.next()
        expect(err.type).toBe('error')
        if (err.type === 'error') {
          expect(err.payload.code).toBe('room_not_found')
          expect(err.payload.fatal).toBe(true)
        }
      } finally {
        afterEmptyWs.close()
      }
    } finally {
      for (const s of [hostWs, guest1Ws, guest2Ws, lateWs]) {
        try {
          s.close()
        } catch {
          // already closed
        }
      }
    }
  })

  it('rejects oversized signaling payloads and enforces ALLOWED_ORIGINS on /turn', async () => {
    const ws = await openRoomSocket('OVS001')
    try {
      const read = createReader(ws)
      ws.send('x'.repeat(70_000))
      const err = await read.next()
      expect(err.type).toBe('error')
      if (err.type === 'error') {
        expect(err.payload.code).toBe('bad_message')
        expect(err.payload.fatal).toBe(false)
      }
    } finally {
      ws.close()
    }

    const fakeEnv = {
      ROOMS: {} as Env['ROOMS'],
      TURN_KEY_ID: 'k',
      TURN_API_TOKEN: 't',
      ALLOWED_ORIGINS: 'https://antitrust.app',
    }
    const denied = await worker.fetch(
      new Request('https://edge.local/turn', {
        headers: { Origin: 'https://evil.example.com' },
      }),
      fakeEnv,
    )
    expect(denied.status).toBe(403)
  })

  it('delegates non-API routes to env.ASSETS when bound and returns 404 when absent', async () => {
    const called: string[] = []
    const envWithAssets: Env = {
      ROOMS: {} as Env['ROOMS'],
      ASSETS: {
        fetch: async (req: RequestInfo | URL) => {
          const url = typeof req === 'string' ? req : req instanceof URL ? req.toString() : req.url
          called.push(url)
          return new Response('<html>spa</html>', {
            status: 200,
            headers: { 'Content-Type': 'text/html' },
          })
        },
      } as Fetcher,
    }

    const spaRes = await worker.fetch(new Request('https://edge.local/'), envWithAssets)
    expect(spaRes.status).toBe(200)
    expect(await spaRes.text()).toBe('<html>spa</html>')
    expect(called).toEqual(['https://edge.local/'])

    const notFound = await worker.fetch(new Request('https://edge.local/missing'), {
      ROOMS: {} as Env['ROOMS'],
    })
    expect(notFound.status).toBe(404)
    expect(await notFound.json()).toEqual({ error: 'not_found' })
  })
})
