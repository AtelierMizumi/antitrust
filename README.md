# Antitrust

[![CI](https://github.com/AtelierMizumi/antitrust/actions/workflows/ci.yml/badge.svg)](https://github.com/AtelierMizumi/antitrust/actions/workflows/ci.yml)

**Play live:** [https://antitrust.minhthuan.dev](https://antitrust.minhthuan.dev)

Antitrust is a deterministic multiplayer property-trading board game for **2–30 players** that runs right in your browser — no downloads, no sign-ups, and no authoritative server storing your match. Pull up a chair around a sunlit 3D tabletop in **Hồ Hoàn Kiếm Park**, switch mid-match to an **Old Quarter Café** at night or a **Red River Rooftop** at sunset, shake physical 3D dice, peel cards to reveal them, bid in sealed or live auctions, and trade deeds with friends or smart bots.

## Features (v1.2.0)

- **Living Tabletop 3D UI (`apps/web`)**: Full-viewport Three.js tabletop with smooth pan/zoom/orbit camera, automatic 2D fallback if WebGL is unavailable, and three live-switchable scenes (**Công viên Hồ Hoàn Kiếm**, **Cà phê Phố Cổ**, **Sân thượng Sông Hồng**).
- **Physical dice & street effects**: Rigid-body dice you can grab and throw (or hold `Space` to shake), one continuous table from lobby to match, and an effect for each big moment — a name seal stamped on a bought tile, a food cover dropped over a jailed pawn, a red envelope for passing Start. Plus drag-to-peel Luck/Market cards, floating cash deltas (`+$200` / `-$450`), a net-worth podium, inline SVG reaction bubbles, and full Vietnamese / English (`vi`/`en`) support.
- **Original synthesized sound**: Every event sound and scene ambience is generated in code with Web Audio, with no samples. Each pawn step plays a t'rưng note, and each scene has its own scale and reverb. Effects and ambience can be muted separately.
- **Boards, modes & custom rules**: Three boards (Hà Nội, Sài Gòn, and a 24-tile mini board), four presets (Classic, Quick Match, House Rules, Hardcore), and a rules customizer synced live to everyone in the lobby ([custom-rules-v2.md](./docs/specs/custom-rules-v2.md)).
- **Anti-stall pacing**: Configurable online turn timer (`Tắt`/`30s`/`45s`/`60s`) with safe deterministic fallback, and inline quick actions (`Xây`/`Bán nhà`/`Cầm cố`/`Chuộc lại`/`Gạ đổi ô này`) right inside the 3D tile popover.
- **Pure deterministic rules engine (`@antitrust/engine`)**: Supports 2–30 players with seeded xoshiro128\*\* PRNG, exact integer money conservation (`sum(cash) + pot + bank === 0`), sealed-bid or live auctions, even building, mortgages, jail, and **player-to-player trading with counter-offers** (`proposeTrade` / `counterTrade` / `acceptTrade` / `rejectTrade` / `cancelTrade`).
- **Smart bots (`@antitrust/bots`)**: `easy`, `normal`, and `hard` policies with color-group ROI valuation, 2d6 threat-based cash reserves, sealed auction bidding, smart debt liquidation, and **trade negotiation**.
- **Serverless P2P multiplayer with Host Migration (`@antitrust/net` + `@antitrust/edge`)**: Create a room and share `?room=CODE` — peers connect directly via WebRTC star DataChannels with replica hash verification, desync self-healing, automatic host migration on disconnect (`RoomSignalingDO` + `P2pRoomClient`), seats protected by a per-tab secret, rate-limited chat & reactions, and a Cloudflare Worker + Durable Object signaling relay that never stores game state.

## Architecture

pnpm + Turborepo monorepo:

| Package            | Responsibility                                                                                                                                                                      |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/content` | Zod schemas, boards (`hanoi`, `saigon`, `mini-24`), `luck`/`market` decks, and mode presets                                                                                         |
| `packages/engine`  | Pure, I/O-free deterministic engine ([engine-rules-v0.md](./docs/specs/engine-rules-v0.md), [engine-rules-v1.md](./docs/specs/engine-rules-v1.md))                                  |
| `packages/bots`    | Smart bot policies (`easy` / `normal` / `hard`) and trade evaluation                                                                                                                |
| `packages/net`     | Wire protocol envelopes, `WebRtcStarHost`/`WebRtcStarPeer`, `HostSession`, and `PeerSession` ([0001-p2p-star.md](./docs/adr/0001-p2p-star.md))                                      |
| `apps/web`         | React 19 + Tailwind CSS v4 + Vite 8 + Three.js client ([visual-direction.md](./docs/specs/visual-direction.md))                                                                     |
| `apps/edge`        | Single-origin Cloudflare Worker serving static assets, WebSocket signaling (`RoomSignalingDO`), and optional TURN credentials ([deploy-cloudflare.md](./docs/deploy-cloudflare.md)) |

## Local Development

Requires **Node.js ≥ 26** and **pnpm**.

```bash
pnpm install

pnpm dev       # signaling Worker (:8787) + web client (:5173), this machine only
pnpm dev:lan   # same, open to other devices on your network
```

With `dev:lan`, copied room links use the machine's LAN address. If a firewall is on, allow TCP 5173 from your network.

## Quality Checks & Build

```bash
pnpm check   # Biome check + typecheck + tests across all 6 packages
pnpm build   # Production Vite build (apps/web/dist)
```

## Deploy & CI/CD

Antitrust deploys as a single-origin Cloudflare Worker (`antitrust-edge`) bundling `apps/web/dist` alongside the signaling Durable Object:

```bash
pnpm build
pnpm --filter @antitrust/edge run deploy
```

> Use `run deploy` (not bare `deploy`) so pnpm runs the package script instead of pnpm's built-in `deploy` command.

- **CI** ([`.github/workflows/ci.yml`](./.github/workflows/ci.yml)): Runs `pnpm check`, `pnpm build`, and `wrangler deploy --dry-run` on every push and PR to `main`.
- **CD & Releases** ([`.github/workflows/deploy.yml`](./.github/workflows/deploy.yml)): Automatically deploys on pushes to `main` and `v*.*.*` tags (when `CLOUDFLARE_API_TOKEN` & `CLOUDFLARE_ACCOUNT_ID` secrets are configured) and publishes a GitHub Release with generated notes on version tags.

See [docs/deploy-cloudflare.md](./docs/deploy-cloudflare.md) for TURN/CORS secrets and setup details.

## Versioning & Releases

1. Bump `"version"` across the root and workspace `package.json` files.
2. Commit and tag:

   ```bash
   git tag -a v1.x.y -m "Release v1.x.y — <summary>"
   git push origin v1.x.y
   ```

3. The `Deploy` workflow validates, deploys to Cloudflare, and creates the GitHub Release.

## Roadmap

- **v0** — Local play vs bots on the deterministic engine, wire protocol + host/peer session core, initial static web client.
- **v1.0.0** — _Living Tabletop_ 3D UI with 3 switchable scenes, smart `@antitrust/bots`, live WebRTC star P2P rooms on stateless Cloudflare Workers, player-to-player trading, automated CI/CD, and single-origin Cloudflare deploy.
- **v1.1.0 (live)** — Custom domain (`antitrust.minhthuan.dev`), Quick Match mode with net-worth podium & confetti, procedural Web Audio scene ambience, configurable online turn timer (AFK guard), floating cash deltas (`+$200` / `-$450`), direct quick actions on tile popover, trade counter-offers, and automatic host migration on disconnect.
- **v1.2.0** — Rebuilt 3D table with physical dice and street effects, original synthesized sound, custom rules with four presets, Sài Gòn and mini boards, sealed bids hidden in the log until an auction ends, and protection against seat takeover in online rooms.
- **v2** — Balance simulation harness, custom mode/board editor.
