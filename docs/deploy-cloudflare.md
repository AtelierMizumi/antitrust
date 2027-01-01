# Deploying Antitrust on Cloudflare

Antitrust ships as a **single-origin Cloudflare Worker** (`@antitrust/edge`):

- **Live URL**: [https://antitrust.minhthuan.dev](https://antitrust.minhthuan.dev) (`workers.dev` and preview URLs are disabled by default when custom domain `routes` are configured without `workers_dev = true`).
- **Custom domain**: Configured via `routes = [{ pattern = "antitrust.minhthuan.dev", custom_domain = true }]` in `apps/edge/wrangler.toml`.
- **Static SPA assets** (`apps/web/dist`) are served from `[assets]` with `not_found_handling = "single-page-application"`.
- **API & WebSocket signaling routes** (`/health`, `/turn`, `/rooms/*`) run the Worker first via `run_worker_first`.
- **Room signaling** uses a SQLite-backed Durable Object (`RoomSignalingDO`) with WebSocket Hibernation. **No authoritative `GameState` lives on the server.** It stores only peer ids, their reconnect secrets, and kicks, and deletes them once a room has been empty for 24 hours.

## Local development

Run the signaling Worker and Vite dev server side by side (Vite proxies `/rooms`, `/turn`, and `/health` to `http://127.0.0.1:8787`):

```bash
# Terminal 1 — stateless signaling Worker
pnpm --filter @antitrust/edge exec wrangler dev --port 8787 --local

# Terminal 2 — web client
pnpm --filter @antitrust/web exec vite --port 5173
```

## Production deploy

1. Authenticate Wrangler once:

   ```bash
   pnpm --filter @antitrust/edge exec wrangler login
   ```

2. Build the web client and deploy the Worker + static assets together:

   ```bash
   pnpm check
   pnpm build
   pnpm --filter @antitrust/edge run deploy
   ```

   > Always include `run` (`run deploy`) — bare `pnpm --filter @antitrust/edge deploy` invokes pnpm's built-in `deploy` command instead of the Wrangler script.

3. Verify the deployed endpoints:
   - `GET /health` → `{"ok":true}`
   - `GET /turn` → `{"iceServers":[...]}`
   - `GET /` → serves the React SPA (`?room=CODE` invite links route cleanly).

## Automated CI/CD (GitHub Actions)

- **[`.github/workflows/ci.yml`](../.github/workflows/ci.yml)** runs `pnpm check`, `pnpm build`, and `wrangler deploy --dry-run` on PRs and pushes to `main`.
- **[`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml)** runs on pushes to `main`, `v*.*.*` version tags, and manual dispatch.
  - To enable automatic Cloudflare deploys from GitHub Actions, add these two **Repository secrets** (`Settings → Secrets and variables → Actions`):
    - `CLOUDFLARE_API_TOKEN` — Cloudflare API token with _Edit Cloudflare Workers_ permissions.
    - `CLOUDFLARE_ACCOUNT_ID` — your Cloudflare account ID.
  - If `CLOUDFLARE_API_TOKEN` is unset, the deploy step logs a notice and exits cleanly without failing the workflow.
  - Pushing a `v*.*.*` tag automatically creates a GitHub Release with generated notes.

## Optional secrets (TURN & CORS)

Without TURN credentials, `/turn` returns public STUN servers (`DEFAULT_ICE_SERVERS`), which works on most networks. For stricter NAT/symmetric firewalls, configure Cloudflare Calls TURN and origin restriction:

```bash
pnpm --filter @antitrust/edge exec wrangler secret put TURN_KEY_ID
pnpm --filter @antitrust/edge exec wrangler secret put TURN_API_TOKEN
pnpm --filter @antitrust/edge exec wrangler secret put ALLOWED_ORIGINS
```

- **`TURN_KEY_ID` / `TURN_API_TOKEN`**: Cloudflare Calls TURN key credentials used to mint short-lived (24h) ICE server credentials.
- **`ALLOWED_ORIGINS`**: Comma-separated origin allowlist for `/turn` CORS and `Origin` checks (for example `https://antitrust.minhthuan.dev`). When TURN credentials are configured and `ALLOWED_ORIGINS` is unset, `/turn` accepts same-origin requests only.

## Tests & dry-run

The edge test suite runs against `apps/edge/wrangler.test.toml` (without `[assets]`) so `pnpm check` passes even on a clean checkout before `apps/web/dist` is built:

```bash
pnpm --filter @antitrust/edge test
pnpm build && pnpm --filter @antitrust/edge exec wrangler deploy --dry-run --outdir /tmp/antitrust-edge-dry-run
```
