# AGENTS.md — Antitrust

Read this file before modifying anything in this repository.

## Core invariants

- **Frozen engine contracts**: Do not break exported shapes in `packages/engine/src/types.ts` or `packages/engine/src/api.ts` without updating `docs/specs/engine-rules-v0.md`, `packages/net/src/protocol.ts`, and `apps/web`.
- **Pure engine**: `packages/engine` must never use `Math.random`, `Date`, timers, network, or filesystem I/O. All randomness comes from `state.rng` (xoshiro128\*\*).
- **Money conservation**: After every `apply`, `sum(players.cash) + state.pot + state.bank === 0`. Use exact integer math (for example `Math.ceil((price * 11) / 20)` for unmortgage cost, never `* 1.1`).
- **Immutability**: `apply(game, command)` never mutates input `game` or `game.state`.
- **Stateless edge**: No authoritative game state lives in `apps/edge`.
- **Visual direction**: Read `docs/specs/visual-direction.md` before changing `apps/web` UI so the client moves toward the tactile _Living Tabletop_ aesthetic (no dark-SaaS AI slop).

## Workflow

- **TDD required**: Write failing tests first (confirm RED), implement the smallest change to GREEN, then refactor. Never weaken or skip assertions to fake a green build.
- **Verification**: Run `pnpm check` (`biome check . && turbo run typecheck test`) and `pnpm build` before reporting completion.
- **Data hygiene**: Do not commit binaries (`*.pdf`, `*.docx`, `*.zip`), `.env`, credentials, or temporary scratch files.
