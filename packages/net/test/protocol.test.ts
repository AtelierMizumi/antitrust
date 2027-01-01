import { classicBoard, classicDecks, classicMode } from '@antitrust/content'
import { createGame, hashState } from '@antitrust/engine'
import { describe, expect, it } from 'vitest'
import {
  decodeMessage,
  encodeMessage,
  iceCandidateSignal,
  makeMessage,
  PROTOCOL_VERSION,
  ProtocolError,
  safeParseMessage,
  sdpAnswerSignal,
  sdpOfferSignal,
} from '../src/protocol'

describe('protocol envelopes', () => {
  it('round-trips every message type through encode/decode', () => {
    const init = createGame({
      modeId: classicMode.id,
      board: classicBoard,
      decks: classicDecks,
      settings: classicMode.settings,
      players: [
        { id: 0, name: 'Host' },
        { id: 1, name: 'Guest' },
      ],
      seed: 42,
    })

    const seats = [
      { peerId: 'peer_host_1', name: 'Host', isHost: true, isBot: false, playerId: 0 },
      { peerId: 'peer_guest_2', name: 'Guest', isHost: false, isBot: false, playerId: 1 },
    ]

    const samples = [
      makeMessage('room:create', { name: 'Host', peerId: 'peer_host_1' }),
      makeMessage('room:join', { name: 'Guest', peerId: 'peer_guest_2' }),
      makeMessage('room:leave', {}),
      makeMessage('room:lobby', {}),
      makeMessage('room:kick', { peerId: 'peer_guest_2' }),
      makeMessage('room:joined', { peerId: 'peer_guest_2', isHost: false }),
      makeMessage('roster', { seats }),
      makeMessage('roster', {
        seats: [
          {
            peerId: 'peer_host_1',
            name: 'Host',
            isHost: true,
            isBot: false,
            playerId: 0,
            token: 'rocket',
            color: '#2563EB',
          },
          { peerId: 'peer_guest_2', name: 'Guest', isHost: false, isBot: false, playerId: 1 },
        ],
      }),
      makeMessage('signal', { to: 'peer_guest_2', data: sdpOfferSignal('v=0\r\n') }),
      makeMessage('signal', { from: 'peer_guest_2', data: sdpAnswerSignal('v=0\r\n') }),
      makeMessage('signal', {
        from: 'peer_host_1',
        data: iceCandidateSignal('candidate:1', '0', 0),
      }),
      makeMessage('chat', { from: 'Host', text: 'hi', ts: 12345 }),
      makeMessage('reaction', { from: 'Host', playerId: 0, kind: 'wave', ts: 12346 }),
      makeMessage('reaction', { from: 'Guest', playerId: 1, kind: 'gg', ts: 12347 }),
      makeMessage('snapshot', {
        seats,
        state: init.game.state,
        board: classicBoard,
        decks: classicDecks,
        hash: hashState(init.game.state),
        boardId: classicBoard.id,
        modeId: classicMode.id,
      }),
      makeMessage('command', { clientSeq: 1, command: { type: 'roll', player: 0 } }),
      makeMessage('commandAccepted', {
        seq: 1,
        hash: hashState(init.game.state),
        events: init.events,
        playerId: 0,
        command: { type: 'roll', player: 0 },
      }),
      makeMessage('hashCheck', { seq: 1 }),
      makeMessage('hashReport', { seq: 1, hash: '0123456789abcdef', lastSeq: 1 }),
      makeMessage('command', {
        clientSeq: 2,
        command: {
          type: 'proposeTrade',
          player: 0,
          to: 1,
          offer: { cash: 100, tiles: [1], jailCards: 0 },
          request: { cash: 0, tiles: [3], jailCards: 1 },
        },
      }),
      makeMessage('command', {
        clientSeq: 3,
        command: { type: 'acceptTrade', player: 1, tradeId: 5 },
      }),
      makeMessage('command', {
        clientSeq: 4,
        command: { type: 'rejectTrade', player: 1, tradeId: 5 },
      }),
      makeMessage('command', {
        clientSeq: 5,
        command: { type: 'cancelTrade', player: 0, tradeId: 5 },
      }),
      makeMessage('command', {
        clientSeq: 6,
        command: {
          type: 'counterTrade',
          player: 1,
          tradeId: 5,
          offer: { cash: 50, tiles: [3], jailCards: 0 },
          request: { cash: 150, tiles: [1], jailCards: 0 },
        },
      }),
      makeMessage('command', {
        clientSeq: 7,
        command: { type: 'buyout', player: 0 },
      }),
      makeMessage('command', {
        clientSeq: 8,
        command: { type: 'declineBuyout', player: 0 },
      }),
      makeMessage('snapshot', {
        seats,
        state: {
          ...init.game.state,
          settings: { ...init.game.state.settings, allowBuyout: true },
          turnTrades: 2,
          pending: [
            {
              id: 5,
              kind: 'trade',
              player: 1,
              from: 0,
              to: 1,
              offer: { cash: 100, tiles: [1], jailCards: 0 },
              request: { cash: 0, tiles: [3], jailCards: 1 },
            },
            {
              id: 6,
              kind: 'debt',
              player: 0,
              creditor: 'bank',
              amount: 150,
              splitTo: [1, 2],
            },
            {
              id: 9,
              kind: 'buyout',
              player: 0,
              owner: 1,
              tile: 3,
              price: 220,
            },
          ],
        },
        board: classicBoard,
        decks: classicDecks,
        hash: hashState(init.game.state),
        boardId: classicBoard.id,
        modeId: classicMode.id,
      }),
      makeMessage('commandAccepted', {
        seq: 2,
        hash: hashState(init.game.state),
        events: [
          {
            type: 'tradeProposed',
            tradeId: 5,
            from: 0,
            to: 1,
            offer: { cash: 100, tiles: [1], jailCards: 0 },
            request: { cash: 0, tiles: [3], jailCards: 1 },
          },
          { type: 'cash', player: 0, amount: -100, reason: 'trade' },
          {
            type: 'tradeAccepted',
            tradeId: 5,
            from: 0,
            to: 1,
            offer: { cash: 100, tiles: [1], jailCards: 0 },
            request: { cash: 0, tiles: [3], jailCards: 1 },
          },
          { type: 'tradeRejected', tradeId: 6, from: 0, to: 1 },
          { type: 'tradeCancelled', tradeId: 7, from: 0, to: 1 },
          {
            type: 'tradeCountered',
            tradeId: 8,
            previousTradeId: 5,
            from: 1,
            to: 0,
            offer: { cash: 50, tiles: [3], jailCards: 0 },
            request: { cash: 150, tiles: [1], jailCards: 0 },
          },
          { type: 'cash', player: 0, amount: 200, reason: 'bonus' },
          { type: 'cash', player: 0, amount: -220, reason: 'buyout' },
          { type: 'cash', player: 1, amount: 220, reason: 'buyout' },
          { type: 'boughtOut', buyer: 0, seller: 1, tile: 3, price: 220 },
          { type: 'gameEnded', winner: 0, reason: 'turnLimit' },
          { type: 'gameEnded', winner: 1, reason: 'bankruptcyLimit' },
          { type: 'gameEnded', winner: 0, reason: 'monopolyWin' },
        ],
        playerId: 1,
        command: { type: 'acceptTrade', player: 1, tradeId: 5 },
      }),
      makeMessage('hostMigration', { newHostPeerId: 'peer_guest_2' }),
      makeMessage('lobby:activity', {
        kind: 'ready',
        fromPeerId: 'peer_guest_2',
        fromName: 'Guest',
        ready: true,
        ts: 12400,
      }),
      makeMessage('lobby:activity', {
        kind: 'interact',
        fromPeerId: 'peer_host_1',
        fromName: 'Host',
        targetKey: 'peer_guest_2',
        targetName: 'Guest',
        emote: 'cheers',
        ts: 12401,
      }),
      makeMessage('lobby:activity', {
        kind: 'diceRoll',
        fromPeerId: 'peer_guest_2',
        fromName: 'Guest',
        dice: [3, 6],
        ts: 12402,
      }),
      makeMessage('lobby:activity', {
        kind: 'sync',
        readyPeers: ['peer_guest_2'],
        diceScores: [
          {
            actorKey: 'peer_guest_2',
            name: 'Guest',
            bestTotal: 9,
            lastDice: [3, 6],
            rolls: 2,
            doublesCount: 1,
            streak: 1,
          },
        ],
        modeId: 'house-rules',
        boardId: 'mini-24',
        settings: classicMode.settings,
        ts: 12403,
      }),
      makeMessage('lobby:activity', {
        kind: 'rules',
        modeId: 'hardcore',
        boardId: 'saigon',
        settings: { ...classicMode.settings, allowMortgage: false, bankruptcyAssets: 'bank' },
        ts: 12405,
      }),
      makeMessage('lobby:activity', {
        kind: 'rematchVote',
        fromPeerId: 'peer_guest_2',
        fromName: 'Guest',
        ts: 12406,
      }),
      makeMessage('lobby:activity', {
        kind: 'customize',
        fromPeerId: 'peer_guest_2',
        token: 'lantern',
        color: '#D97706',
        ts: 12404,
      }),
      makeMessage('ping', { ts: 10 }),
      makeMessage('pong', { ts: 10 }),
      makeMessage('error', { code: 'bad_cmd', message: 'nope', fatal: false }),
    ]

    for (const msg of samples) {
      const encoded = encodeMessage(msg)
      const decoded = decodeMessage(encoded)
      expect(decoded).toEqual(msg)
      const safe = safeParseMessage(JSON.parse(encoded))
      expect(safe.ok).toBe(true)
    }

    const debtSnap = makeMessage('snapshot', {
      seats,
      state: {
        ...init.game.state,
        turnOrder: [1, 0],
        turnTrades: 2,
        pending: [
          { id: 6, kind: 'debt', player: 0, creditor: 'bank', amount: 150, splitTo: [1, 2] },
        ],
      },
      board: classicBoard,
      decks: classicDecks,
      hash: hashState(init.game.state),
      boardId: classicBoard.id,
      modeId: classicMode.id,
    })
    expect(debtSnap.type).toBe('snapshot')
    if (debtSnap.type === 'snapshot') {
      expect(debtSnap.payload.state.turnOrder).toEqual([1, 0])
      expect(debtSnap.payload.state.turnTrades).toBe(2)
      const d = debtSnap.payload.state.pending[0]
      expect(d?.kind === 'debt' ? d.splitTo : undefined).toEqual([1, 2])
    }
  })

  it('rejects wrong protocol version or invalid payloads with ProtocolError', () => {
    expect(() =>
      decodeMessage(JSON.stringify({ v: PROTOCOL_VERSION + 1, type: 'ping', payload: { ts: 1 } })),
    ).toThrow(ProtocolError)
    const bad = safeParseMessage({
      v: PROTOCOL_VERSION,
      type: 'command',
      payload: { clientSeq: -1 },
    })
    expect(bad.ok).toBe(false)
    if (!bad.ok) {
      expect(bad.error).toBeInstanceOf(ProtocolError)
    }

    const badEmote = safeParseMessage({
      v: PROTOCOL_VERSION,
      type: 'lobby:activity',
      payload: {
        kind: 'interact',
        fromPeerId: 'peer_host_1',
        fromName: 'Host',
        targetKey: 'peer_guest_2',
        targetName: 'Guest',
        emote: 'slap',
        ts: 1,
      },
    })
    expect(badEmote.ok).toBe(false)

    const dieZero = safeParseMessage({
      v: PROTOCOL_VERSION,
      type: 'lobby:activity',
      payload: {
        kind: 'diceRoll',
        fromPeerId: 'peer_guest_2',
        fromName: 'Guest',
        dice: [0, 4],
        ts: 1,
      },
    })
    expect(dieZero.ok).toBe(false)

    const dieSeven = safeParseMessage({
      v: PROTOCOL_VERSION,
      type: 'lobby:activity',
      payload: {
        kind: 'diceRoll',
        fromPeerId: 'peer_guest_2',
        fromName: 'Guest',
        dice: [2, 7],
        ts: 1,
      },
    })
    expect(dieSeven.ok).toBe(false)

    const badColorWord = safeParseMessage({
      v: PROTOCOL_VERSION,
      type: 'lobby:activity',
      payload: {
        kind: 'customize',
        fromPeerId: 'peer_guest_2',
        token: 'lantern',
        color: 'red',
        ts: 1,
      },
    })
    expect(badColorWord.ok).toBe(false)

    const badColorShort = safeParseMessage({
      v: PROTOCOL_VERSION,
      type: 'lobby:activity',
      payload: {
        kind: 'customize',
        fromPeerId: 'peer_guest_2',
        token: 'lantern',
        color: '#123',
        ts: 1,
      },
    })
    expect(badColorShort.ok).toBe(false)

    const emptyToken = safeParseMessage({
      v: PROTOCOL_VERSION,
      type: 'lobby:activity',
      payload: {
        kind: 'customize',
        fromPeerId: 'peer_guest_2',
        token: '',
        color: '#D97706',
        ts: 1,
      },
    })
    expect(emptyToken.ok).toBe(false)
  })
})
