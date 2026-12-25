# Antitrust

A deterministic multiplayer property-trading board game for 2–30 players, playable right in the browser with customizable modes.

## Architecture

pnpm + Turborepo monorepo:

- `packages/content` — Zod schemas, default Hanoi board (40 tiles), `luck`/`market` decks, and `classic` mode.
- `packages/engine` — Pure, I/O-free deterministic rules engine (`createGame`, `apply`, `legalMoves`, `hashState`) with seeded xoshiro128\*\* PRNG. See [engine-rules-v0.md](./docs/specs/engine-rules-v0.md).
- `packages/net` — Wire protocol envelopes, `SignalingClient`, `HostSession`, and `PeerSession` for replica-verified P2P play. See [0001-p2p-star.md](./docs/adr/0001-p2p-star.md).
- `packages/bots` — Bot policy package (placeholder; web currently uses a local fallback policy).
- `apps/web` — React 19 + Tailwind CSS v4 + Vite 8 static client (bilingual `vi`/`en`). Target visual direction: [visual-direction.md](./docs/specs/visual-direction.md).
- `apps/edge` — Cloudflare Worker entry for static hosting, WebSocket signaling relay, and TURN credentials (no game state stored on the server).

## Commands

```bash
pnpm install
pnpm dev         # Start workspace dev tasks via Turbo
pnpm check       # Biome check + typecheck + test across all packages
pnpm build       # Build apps/web
```

## Roadmap

- **v0 (current)** — Local play vs bots on the real deterministic engine, wire protocol + host/peer session core, initial static web client.
- **v1** — **Living Tabletop UI overhaul** (see [visual-direction.md](./docs/specs/visual-direction.md): _Hồ Hoàn Kiếm Park_ scenery, tactile bevel controls, hop motion, reaction pops), live WebRTC star rooms through the Cloudflare Worker signaling relay, player-to-player trading, host migration.
- **v2** — Dedicated `@antitrust/bots` heuristics, additional tabletop scenes (_Phố Cổ Café_, _Sông Hồng Rooftop_), balance simulation harness, custom mode/board editor.
