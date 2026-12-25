# ADR 0001: P2P Star Topology with Stateless Edge Signaling

- **Status**: Accepted
- **Scope**: `packages/net`, `apps/edge`, `apps/web`

## Context

Antitrust is a turn-based board game for 2–30 players where the entire rules engine is deterministic and small enough to run inside every browser tab. Hosting authoritative game state in a central server database adds operational cost, latency, and privacy surface we do not need.

## Decision

1. **Star topology**: One player acts as the authoritative **host**; every other player connects to the host over a WebRTC data channel (star topology, not full mesh, so bandwidth stays bounded at 30 players).
2. **Authoritative validation**: Peers submit `command` envelopes; the host verifies `peerId -> playerId` seat ownership, calls `@antitrust/engine`'s `apply`, and broadcasts `commandAccepted` with the resulting `seq`, `hash`, `events`, and accepted command.
3. **Deterministic replicas & drift detection**: Each peer seeds its replica from a `snapshot`, replays each accepted command locally, and compares `hashState(state)`. `hashCheck`/`hashReport` detect drift; on mismatch the host sends a fresh `snapshot`.
4. **Stateless edge**: `apps/edge` (Cloudflare Worker) only serves static assets, relays WebSocket signaling messages (`room:create`, `room:join`, `roster`, `signal` SDP/ICE), and issues TURN credentials. It never stores game state.

## Consequences

- Zero game-state persistence or server-side rule duplication.
- Host disconnect requires migration in v1 (`hostMigration` envelope is already reserved in `packages/net/src/protocol.ts`).
- Wire envelopes are validated strictly with Zod on both ends via `packages/net/src/protocol.ts`.
