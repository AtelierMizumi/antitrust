import { BoardSchema, DecksSchema, SettingsSchema } from '@antitrust/content'
import type { Command, GameEvent, GameState } from '@antitrust/engine'
import { z } from 'zod'

/**
 * Wire protocol for Antitrust: one JSON envelope per message,
 * `{ v, type, payload }`, sent verbatim over the signaling WebSocket (edge
 * relay) or the WebRTC data channel. Every message must survive a JSON
 * round-trip (structured-clone safe). The same envelope format is reused for
 * the SDP/ICE payloads nested inside `signal` messages.
 */
export const PROTOCOL_VERSION = 1

// ---------------------------------------------------------------------------
// Primitives
// ---------------------------------------------------------------------------

export const PlayerIdSchema = z.number().int().nonnegative()
export type PlayerIdSchema = z.infer<typeof PlayerIdSchema>

/** Peer identifiers are client-generated and validated by the edge room. */
export const PeerIdSchema = z.string().regex(/^[A-Za-z0-9_-]{4,64}$/)

/**
 * Proves ownership of a peer id to the edge room. Peer ids are public (they are in every roster);
 * the secret goes client → edge only and must never be relayed or logged.
 */
export const PeerSecretSchema = z.string().regex(/^[A-Za-z0-9_-]{16,128}$/)

export const TokenIdSchema = z.string().min(1).max(32)
export const HexColorSchema = z.string().regex(/^#[0-9A-Fa-f]{6}$/)

export const CreditorSchema = z.union([PlayerIdSchema, z.literal('bank')])

/**
 * One seat in the room. The edge room fills presence fields (`peerId`, `name`,
 * `isHost`) and leaves `playerId`/`isBot` empty; the host later broadcasts the
 * authoritative seat table (playerId ↔ peerId ↔ name ↔ isBot) via `roster`
 * and `snapshot` messages.
 */
export const SeatSchema = z.object({
  peerId: z.string().nullable(),
  name: z.string().min(1).max(80),
  isHost: z.boolean(),
  isBot: z.boolean(),
  playerId: PlayerIdSchema.nullable(),
  token: TokenIdSchema.optional(),
  color: HexColorSchema.optional(),
})
export type Seat = z.infer<typeof SeatSchema>

// ---------------------------------------------------------------------------
// Engine mirrors — zod validation for the frozen @antitrust/engine contracts.
// Unknown keys are preserved (loose objects) so replicas never lose fields the
// schema does not know about.
// ---------------------------------------------------------------------------

const PlayerStateSchema = z.looseObject({
  id: PlayerIdSchema,
  name: z.string(),
  color: z.string(),
  token: z.string(),
  isBot: z.boolean(),
  cash: z.number().int(),
  pos: z.number().int().nonnegative(),
  inJail: z.boolean(),
  jailAttempts: z.number().int().nonnegative(),
  jailCards: z.number().int().nonnegative(),
  doubles: z.number().int().nonnegative(),
  laps: z.number().int().nonnegative(),
  status: z.enum(['active', 'bankrupt']),
})

const TileStateSchema = z.looseObject({
  owner: PlayerIdSchema.nullable(),
  mortgaged: z.boolean(),
  houses: z.number().int().min(0).max(5),
})

const TradeBundleSchema = z.object({
  cash: z.number().int().nonnegative(),
  tiles: z.array(z.number().int().nonnegative()),
  jailCards: z.number().int().nonnegative(),
})

const PendingSchema = z.discriminatedUnion('kind', [
  z.object({ id: z.number().int(), kind: z.literal('roll'), player: PlayerIdSchema }),
  z.object({ id: z.number().int(), kind: z.literal('jail'), player: PlayerIdSchema }),
  z.object({
    id: z.number().int(),
    kind: z.literal('buy'),
    player: PlayerIdSchema,
    tile: z.number().int().nonnegative(),
    price: z.number().int(),
  }),
  z.object({
    id: z.number().int(),
    kind: z.literal('buyout'),
    player: PlayerIdSchema,
    owner: PlayerIdSchema,
    tile: z.number().int().nonnegative(),
    price: z.number().int(),
  }),
  z.object({
    id: z.number().int(),
    kind: z.literal('auction'),
    tile: z.number().int().nonnegative(),
    minBid: z.number().int(),
    eligible: z.array(PlayerIdSchema),
    responses: z.record(z.string(), z.union([z.number().int(), z.literal('pass')])),
  }),
  z.object({
    id: z.number().int(),
    kind: z.literal('liveAuction'),
    tile: z.number().int().nonnegative(),
    eligible: z.array(PlayerIdSchema),
    highBid: z.number().int().nonnegative(),
    leader: PlayerIdSchema.nullable(),
    out: z.array(PlayerIdSchema),
  }),
  z.object({ id: z.number().int(), kind: z.literal('manage'), player: PlayerIdSchema }),
  z.object({
    id: z.number().int(),
    kind: z.literal('debt'),
    player: PlayerIdSchema,
    creditor: CreditorSchema,
    amount: z.number().int(),
    splitTo: z.array(PlayerIdSchema).optional(),
  }),
  z.object({
    id: z.number().int(),
    kind: z.literal('trade'),
    player: PlayerIdSchema,
    from: PlayerIdSchema,
    to: PlayerIdSchema,
    offer: TradeBundleSchema,
    request: TradeBundleSchema,
  }),
])

const RawGameStateSchema = z.looseObject({
  v: z.literal(1),
  modeId: z.string(),
  boardId: z.string(),
  settings: SettingsSchema,
  rng: z.array(z.number().int()),
  epoch: z.number().int().nonnegative(),
  players: z.array(PlayerStateSchema),
  tiles: z.array(TileStateSchema),
  turn: z.object({ player: PlayerIdSchema, index: z.number().int().nonnegative() }),
  turnOrder: z.array(PlayerIdSchema).optional(),
  pending: z.array(PendingSchema),
  resume: z.object({ player: PlayerIdSchema, moveBy: z.number().int() }).nullable(),
  decks: z.object({ luck: z.array(z.number().int()), market: z.array(z.number().int()) }),
  pot: z.number().int(),
  bank: z.number().int(),
  seq: z.number().int().nonnegative(),
  nextId: z.number().int().nonnegative(),
  winner: PlayerIdSchema.nullable(),
  lastRoll: z
    .object({ player: PlayerIdSchema, dice: z.tuple([z.number().int(), z.number().int()]) })
    .nullable(),
  turnTrades: z.number().int().nonnegative().optional(),
  refusedTrades: z
    .array(
      z.object({
        from: PlayerIdSchema,
        to: PlayerIdSchema,
        tile: z.number().int().nonnegative(),
        turn: z.number().int().nonnegative(),
        times: z.number().int().positive(),
      }),
    )
    .optional(),
}) satisfies z.ZodType<GameState>

/** Loose validation keeps unknown keys at runtime while exposing the exact GameState type. */
export const GameStateSchema: z.ZodType<GameState> =
  RawGameStateSchema as unknown as z.ZodType<GameState>

export const CommandSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('roll'), player: PlayerIdSchema }),
  z.object({ type: z.literal('buy'), player: PlayerIdSchema }),
  z.object({ type: z.literal('decline'), player: PlayerIdSchema }),
  z.object({ type: z.literal('buyout'), player: PlayerIdSchema }),
  z.object({ type: z.literal('declineBuyout'), player: PlayerIdSchema }),
  z.object({ type: z.literal('bid'), player: PlayerIdSchema, amount: z.number().int() }),
  z.object({ type: z.literal('pass'), player: PlayerIdSchema }),
  z.object({ type: z.literal('hammer'), player: PlayerIdSchema, amount: z.number().int() }),
  z.object({ type: z.literal('payJailFine'), player: PlayerIdSchema }),
  z.object({ type: z.literal('useJailCard'), player: PlayerIdSchema }),
  z.object({
    type: z.literal('build'),
    player: PlayerIdSchema,
    tile: z.number().int().nonnegative(),
  }),
  z.object({
    type: z.literal('sellHouses'),
    player: PlayerIdSchema,
    tile: z.number().int().nonnegative(),
  }),
  z.object({
    type: z.literal('mortgage'),
    player: PlayerIdSchema,
    tile: z.number().int().nonnegative(),
  }),
  z.object({
    type: z.literal('unmortgage'),
    player: PlayerIdSchema,
    tile: z.number().int().nonnegative(),
  }),
  z.object({ type: z.literal('payDebt'), player: PlayerIdSchema }),
  z.object({ type: z.literal('bankrupt'), player: PlayerIdSchema }),
  z.object({ type: z.literal('endTurn'), player: PlayerIdSchema }),
  z.object({
    type: z.literal('proposeTrade'),
    player: PlayerIdSchema,
    to: PlayerIdSchema,
    offer: TradeBundleSchema,
    request: TradeBundleSchema,
  }),
  z.object({
    type: z.literal('acceptTrade'),
    player: PlayerIdSchema,
    tradeId: z.number().int(),
  }),
  z.object({
    type: z.literal('rejectTrade'),
    player: PlayerIdSchema,
    tradeId: z.number().int(),
  }),
  z.object({
    type: z.literal('cancelTrade'),
    player: PlayerIdSchema,
    tradeId: z.number().int(),
  }),
  z.object({
    type: z.literal('counterTrade'),
    player: PlayerIdSchema,
    tradeId: z.number().int(),
    offer: TradeBundleSchema,
    request: TradeBundleSchema,
  }),
]) satisfies z.ZodType<Command>

const CashReasonSchema = z.enum([
  'salary',
  'buy',
  'buyout',
  'auction',
  'rent',
  'tax',
  'card',
  'fine',
  'jackpot',
  'mortgage',
  'unmortgage',
  'build',
  'sell',
  'transfer',
  'trade',
  'bonus',
])

export const GameEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('gameStarted') }),
  z.object({ type: z.literal('turnStarted'), player: PlayerIdSchema, index: z.number().int() }),
  z.object({
    type: z.literal('diceRolled'),
    player: PlayerIdSchema,
    dice: z.tuple([z.number().int(), z.number().int()]),
    doubles: z.boolean(),
  }),
  z.object({
    type: z.literal('moved'),
    player: PlayerIdSchema,
    from: z.number().int().nonnegative(),
    to: z.number().int().nonnegative(),
    passedGo: z.boolean(),
  }),
  z.object({
    type: z.literal('cash'),
    player: PlayerIdSchema,
    amount: z.number().int(),
    reason: CashReasonSchema,
  }),
  z.object({
    type: z.literal('bought'),
    player: PlayerIdSchema,
    tile: z.number().int().nonnegative(),
    price: z.number().int(),
    via: z.enum(['buy', 'auction']),
  }),
  z.object({
    type: z.literal('boughtOut'),
    buyer: PlayerIdSchema,
    seller: PlayerIdSchema,
    tile: z.number().int().nonnegative(),
    price: z.number().int(),
  }),
  z.object({
    type: z.literal('rentPaid'),
    from: PlayerIdSchema,
    to: PlayerIdSchema,
    tile: z.number().int().nonnegative(),
    amount: z.number().int(),
  }),
  z.object({
    type: z.literal('mortgaged'),
    player: PlayerIdSchema,
    tile: z.number().int().nonnegative(),
  }),
  z.object({
    type: z.literal('unmortgaged'),
    player: PlayerIdSchema,
    tile: z.number().int().nonnegative(),
  }),
  z.object({
    type: z.literal('built'),
    player: PlayerIdSchema,
    tile: z.number().int().nonnegative(),
    houses: z.number().int().min(0).max(5),
  }),
  z.object({
    type: z.literal('soldHouses'),
    player: PlayerIdSchema,
    tile: z.number().int().nonnegative(),
    houses: z.number().int().min(0).max(5),
  }),
  z.object({
    type: z.literal('cardDrawn'),
    player: PlayerIdSchema,
    deck: z.enum(['luck', 'market']),
    card: z.string(),
  }),
  z.object({
    type: z.literal('jailed'),
    player: PlayerIdSchema,
    reason: z.enum(['tile', 'card', 'doubles']),
  }),
  z.object({
    type: z.literal('jailReleased'),
    player: PlayerIdSchema,
    reason: z.enum(['fine', 'card', 'doubles', 'served']),
  }),
  z.object({
    type: z.literal('auctionStarted'),
    tile: z.number().int().nonnegative(),
    eligible: z.array(PlayerIdSchema),
  }),
  z.object({
    type: z.literal('bid'),
    player: PlayerIdSchema,
    amount: z.union([z.number().int(), z.literal('pass')]),
  }),
  z.object({
    type: z.literal('auctionWon'),
    player: PlayerIdSchema,
    tile: z.number().int().nonnegative(),
    amount: z.number().int(),
  }),
  z.object({
    type: z.literal('auctionEnded'),
    tile: z.number().int().nonnegative(),
    winner: PlayerIdSchema.nullable(),
  }),
  z.object({
    type: z.literal('debt'),
    player: PlayerIdSchema,
    creditor: CreditorSchema,
    amount: z.number().int(),
  }),
  z.object({
    type: z.literal('debtPaid'),
    player: PlayerIdSchema,
    creditor: CreditorSchema,
    amount: z.number().int(),
  }),
  z.object({
    type: z.literal('bankrupt'),
    player: PlayerIdSchema,
    creditor: CreditorSchema,
  }),
  z.object({ type: z.literal('turnEnded'), player: PlayerIdSchema }),
  z.object({
    type: z.literal('gameEnded'),
    winner: PlayerIdSchema,
    reason: z.enum(['lastStanding', 'turnLimit', 'bankruptcyLimit', 'monopolyWin']),
  }),
  z.object({
    type: z.literal('tradeProposed'),
    tradeId: z.number().int(),
    from: PlayerIdSchema,
    to: PlayerIdSchema,
    offer: TradeBundleSchema,
    request: TradeBundleSchema,
  }),
  z.object({
    type: z.literal('tradeCountered'),
    tradeId: z.number().int(),
    previousTradeId: z.number().int(),
    from: PlayerIdSchema,
    to: PlayerIdSchema,
    offer: TradeBundleSchema,
    request: TradeBundleSchema,
  }),
  z.object({
    type: z.literal('tradeAccepted'),
    tradeId: z.number().int(),
    from: PlayerIdSchema,
    to: PlayerIdSchema,
    offer: TradeBundleSchema,
    request: TradeBundleSchema,
  }),
  z.object({
    type: z.literal('tradeRejected'),
    tradeId: z.number().int(),
    from: PlayerIdSchema,
    to: PlayerIdSchema,
  }),
  z.object({
    type: z.literal('tradeCancelled'),
    tradeId: z.number().int(),
    from: PlayerIdSchema,
    to: PlayerIdSchema,
  }),
]) satisfies z.ZodType<GameEvent>

// ---------------------------------------------------------------------------
// Envelope helper
// ---------------------------------------------------------------------------

function envelope<K extends string, P extends z.ZodType>(type: K, payload: P) {
  return z.object({ v: z.literal(PROTOCOL_VERSION), type: z.literal(type), payload })
}

// ---------------------------------------------------------------------------
// Signaling relay data (nested inside `signal` payloads, edge → addressed peer)
// ---------------------------------------------------------------------------

export const SignalDataSchema = z.discriminatedUnion('type', [
  envelope('sdpOffer', z.object({ sdp: z.string().min(1) })),
  envelope('sdpAnswer', z.object({ sdp: z.string().min(1) })),
  envelope(
    'iceCandidate',
    z.object({
      candidate: z.string().min(1),
      sdpMid: z.string().nullable(),
      sdpMLineIndex: z.number().int().nullable(),
    }),
  ),
])
export type SignalData = z.infer<typeof SignalDataSchema>

export function sdpOfferSignal(sdp: string): SignalData {
  return { v: PROTOCOL_VERSION, type: 'sdpOffer', payload: { sdp } }
}

export function sdpAnswerSignal(sdp: string): SignalData {
  return { v: PROTOCOL_VERSION, type: 'sdpAnswer', payload: { sdp } }
}

export function iceCandidateSignal(
  candidate: string,
  sdpMid: string | null,
  sdpMLineIndex: number | null,
): SignalData {
  return {
    v: PROTOCOL_VERSION,
    type: 'iceCandidate',
    payload: { candidate, sdpMid, sdpMLineIndex },
  }
}

// ---------------------------------------------------------------------------
// Message kinds
// ---------------------------------------------------------------------------

const RoomCreateSchema = envelope(
  'room:create',
  z.object({
    name: z.string().min(1).max(80),
    peerId: PeerIdSchema,
    secret: PeerSecretSchema.optional(),
  }),
)
const RoomJoinSchema = envelope(
  'room:join',
  z.object({
    name: z.string().min(1).max(80),
    peerId: PeerIdSchema,
    secret: PeerSecretSchema.optional(),
  }),
)
const RoomLeaveSchema = envelope('room:leave', z.object({}))
const RoomLobbySchema = envelope('room:lobby', z.object({}))
const RoomKickSchema = envelope('room:kick', z.object({ peerId: PeerIdSchema }))
const RoomJoinedSchema = envelope(
  'room:joined',
  z.object({ peerId: PeerIdSchema, isHost: z.boolean() }),
)

/** Presence roster (edge) and seat assignment roster (host) share this shape. */
const RosterSchema = envelope('roster', z.object({ seats: z.array(SeatSchema) }))

/**
 * Signaling relay. Client → edge carries `to`; edge → peer carries `from`
 * (stamped by the edge, never trusted from the client).
 */
const SignalSchema = envelope(
  'signal',
  z.object({ to: PeerIdSchema.optional(), from: PeerIdSchema.optional(), data: SignalDataSchema }),
)

const ChatSchema = envelope(
  'chat',
  z.object({ from: z.string().nullable(), text: z.string().min(1).max(2000), ts: z.number() }),
)

export const ReactionKindSchema = z.enum([
  'ouch',
  'celebrate',
  'jail',
  'free',
  'bankrupt',
  'jackpot',
  'crown',
  'wave',
  'gg',
])
export type NetReactionKind = z.infer<typeof ReactionKindSchema>

export const LobbyEmoteKindSchema = z.enum(['cheers', 'poke', 'wave', 'applause'])
export type LobbyEmoteKind = z.infer<typeof LobbyEmoteKindSchema>

export const DieValueSchema = z.number().int().min(1).max(6)

export const WarmupScoreSchema = z.object({
  actorKey: z.string().min(1).max(80),
  name: z.string().min(1).max(80),
  bestTotal: z.number().int().min(2).max(12),
  lastDice: z.tuple([DieValueSchema, DieValueSchema]),
  rolls: z.number().int().min(1),
  doublesCount: z.number().int().min(0),
  streak: z.number().int().min(0),
})
export type WarmupScore = z.infer<typeof WarmupScoreSchema>

export const LobbyActivityPayloadSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('ready'),
    fromPeerId: PeerIdSchema.nullable(),
    fromName: z.string().min(1).max(80),
    ready: z.boolean(),
    ts: z.number(),
  }),
  z.object({
    kind: z.literal('interact'),
    fromPeerId: PeerIdSchema.nullable(),
    fromName: z.string().min(1).max(80),
    targetKey: z.string().min(1).max(80),
    targetName: z.string().min(1).max(80),
    emote: LobbyEmoteKindSchema,
    ts: z.number(),
  }),
  z.object({
    kind: z.literal('diceRoll'),
    fromPeerId: PeerIdSchema.nullable(),
    fromName: z.string().min(1).max(80),
    dice: z.tuple([DieValueSchema, DieValueSchema]),
    ts: z.number(),
  }),
  z.object({
    kind: z.literal('sync'),
    readyPeers: z.array(PeerIdSchema),
    diceScores: z.array(WarmupScoreSchema),
    modeId: z.string().min(1).max(64).optional(),
    boardId: z.string().min(1).max(64).optional(),
    settings: SettingsSchema.optional(),
    ts: z.number(),
  }),
  z.object({
    kind: z.literal('rules'),
    modeId: z.string().min(1).max(64),
    boardId: z.string().min(1).max(64).optional(),
    settings: SettingsSchema,
    ts: z.number(),
  }),
  z.object({
    kind: z.literal('rematchVote'),
    fromPeerId: PeerIdSchema.nullable(),
    fromName: z.string().min(1).max(80),
    ts: z.number(),
  }),
  z.object({
    kind: z.literal('customize'),
    fromPeerId: PeerIdSchema.nullable(),
    token: TokenIdSchema,
    color: HexColorSchema,
    ts: z.number(),
  }),
])
export type LobbyActivityPayload = z.infer<typeof LobbyActivityPayloadSchema>

const LobbyActivitySchema = envelope('lobby:activity', LobbyActivityPayloadSchema)

const ReactionSchema = envelope(
  'reaction',
  z.object({
    from: z.string().nullable(),
    playerId: PlayerIdSchema.nullable(),
    kind: ReactionKindSchema,
    ts: z.number(),
  }),
)

/** Host → peer: full replica seed. */
const SnapshotSchema = envelope(
  'snapshot',
  z.object({
    seats: z.array(SeatSchema),
    state: GameStateSchema,
    board: BoardSchema,
    decks: DecksSchema,
    hash: z.string(),
    boardId: z.string(),
    modeId: z.string(),
  }),
)

/** Peer → host: one engine command with a per-peer monotonic sequence number. */
const CommandMsgSchema = envelope(
  'command',
  z.object({ clientSeq: z.number().int().nonnegative(), command: CommandSchema }),
)

/**
 * Host → all: a command was applied. `command`/`playerId` identify the origin
 * so peers can replay it against their replica; when they are `null` the peer
 * must treat its replica as stale (and should request a fresh snapshot).
 */
const CommandAcceptedSchema = envelope(
  'commandAccepted',
  z.object({
    seq: z.number().int().nonnegative(),
    hash: z.string(),
    events: z.array(GameEventSchema),
    playerId: PlayerIdSchema.nullable(),
    command: CommandSchema.nullable(),
  }),
)

/** Host → peer: request a replica fingerprint at the given state seq. */
const HashCheckSchema = envelope('hashCheck', z.object({ seq: z.number().int().nonnegative() }))

/** Peer → host: the answer to a `hashCheck`. */
const HashReportSchema = envelope(
  'hashReport',
  z.object({
    seq: z.number().int().nonnegative(),
    hash: z.string(),
    lastSeq: z.number().int().nonnegative(),
  }),
)

/** Reserved for v1 host migration; never sent in v0. */
const HostMigrationSchema = envelope('hostMigration', z.object({ newHostPeerId: PeerIdSchema }))

const MsSchema = z.number().int().nonnegative()

/** The decision clock kept by the host. Durations only, so screens need not agree on the time. */
export const TableClockSchema = z.object({
  turn: z.number().int().nonnegative(),
  rollId: z.number().int(),
  key: z.string().max(64),
  kind: z.enum(['turn', 'reply', 'auction', 'hold']),
  player: PlayerIdSchema.nullable(),
  left: MsSchema,
  limit: MsSchema,
  held: MsSchema,
  overdue: MsSchema,
  seq: z.number().int().nonnegative(),
  gifts: z.number().int().nonnegative(),
  toppedUp: z.boolean(),
  struck: z.boolean(),
  used: z.record(z.string(), z.number().int().nonnegative()),
  strikes: z.record(z.string(), z.number().int().nonnegative()),
})
export type TableClock = z.infer<typeof TableClockSchema>

/** Host → all: the clock, and who dropped out with how long until a bot plays for them. */
const ClockSchema = envelope(
  'clock',
  z.object({
    clock: TableClockSchema.nullable(),
    paused: z.boolean(),
    away: z.array(z.object({ player: PlayerIdSchema, left: MsSchema })).max(30),
  }),
)

/** Peer → host: more time for whoever is on the clock. The host decides if and how much. */
const ClockRequestSchema = envelope('clock:request', z.object({}))

const PingSchema = envelope('ping', z.object({ ts: z.number() }))
const PongSchema = envelope('pong', z.object({ ts: z.number() }))

const ErrorSchema = envelope(
  'error',
  z.object({ code: z.string().min(1), message: z.string(), fatal: z.boolean().optional() }),
)

export const MessageSchema = z.discriminatedUnion('type', [
  RoomCreateSchema,
  RoomJoinSchema,
  RoomLeaveSchema,
  RoomLobbySchema,
  RoomKickSchema,
  RoomJoinedSchema,
  RosterSchema,
  SignalSchema,
  ChatSchema,
  ReactionSchema,
  SnapshotSchema,
  CommandMsgSchema,
  CommandAcceptedSchema,
  HashCheckSchema,
  HashReportSchema,
  HostMigrationSchema,
  LobbyActivitySchema,
  ClockSchema,
  ClockRequestSchema,
  PingSchema,
  PongSchema,
  ErrorSchema,
])

export type Message = z.infer<typeof MessageSchema>
export type RoomCreatePayload = z.infer<typeof RoomCreateSchema>['payload']
export type RoomJoinPayload = z.infer<typeof RoomJoinSchema>['payload']
export type RoomKickPayload = z.infer<typeof RoomKickSchema>['payload']
export type RoomJoinedPayload = z.infer<typeof RoomJoinedSchema>['payload']
export type RosterPayload = z.infer<typeof RosterSchema>['payload']
export type SignalPayload = z.infer<typeof SignalSchema>['payload']
export type ChatPayload = z.infer<typeof ChatSchema>['payload']
export type ReactionPayload = z.infer<typeof ReactionSchema>['payload']
export type SnapshotPayload = z.infer<typeof SnapshotSchema>['payload']
export type CommandMessagePayload = z.infer<typeof CommandMsgSchema>['payload']
export type CommandAcceptedPayload = z.infer<typeof CommandAcceptedSchema>['payload']
export type HashCheckPayload = z.infer<typeof HashCheckSchema>['payload']
export type HashReportPayload = z.infer<typeof HashReportSchema>['payload']
export type HostMigrationPayload = z.infer<typeof HostMigrationSchema>['payload']
export type ClockPayload = z.infer<typeof ClockSchema>['payload']
export type PingPayload = z.infer<typeof PingSchema>['payload']
export type PongPayload = z.infer<typeof PongSchema>['payload']
export type ErrorPayload = z.infer<typeof ErrorSchema>['payload']

/** Convenience: map a message kind to its payload type. */
export type MessagePayloadOf<K extends Message['type']> = Extract<Message, { type: K }>['payload']

// ---------------------------------------------------------------------------
// Encode / decode
// ---------------------------------------------------------------------------

export class ProtocolError extends Error {
  constructor(
    message: string,
    readonly issues: readonly unknown[] = [],
  ) {
    super(message)
    this.name = 'ProtocolError'
  }
}

/** Build a typed, validated message envelope. Throws ProtocolError on bugs. */
export function makeMessage<K extends Message['type']>(
  type: K,
  payload: MessagePayloadOf<K>,
): Message {
  const result = MessageSchema.safeParse({ v: PROTOCOL_VERSION, type, payload })
  if (!result.success) {
    throw new ProtocolError(`invalid ${type} payload`, result.error.issues)
  }
  return result.data
}

/** Parse any JSON-ish input into a message; throws ProtocolError if invalid. */
export function parseMessage(input: unknown): Message {
  const result = MessageSchema.safeParse(input)
  if (!result.success) {
    throw new ProtocolError('invalid protocol envelope', result.error.issues)
  }
  return result.data
}

export type SafeParseResult = { ok: true; message: Message } | { ok: false; error: ProtocolError }

export function safeParseMessage(input: unknown): SafeParseResult {
  const result = MessageSchema.safeParse(input)
  if (result.success) return { ok: true, message: result.data }
  return { ok: false, error: new ProtocolError('invalid protocol envelope', result.error.issues) }
}

/** JSON string → typed message. Throws SyntaxError or ProtocolError. */
export function decodeMessage(raw: string): Message {
  return parseMessage(JSON.parse(raw))
}

/** Typed message → JSON string (must stay structured-clone safe). */
export function encodeMessage(message: Message): string {
  return JSON.stringify(message)
}
