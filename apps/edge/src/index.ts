import { DEFAULT_ICE_SERVERS, type RtcIceServer } from '@antitrust/net'
import { RoomSignalingDO } from './room'

export { RoomSignalingDO }

export interface Env {
  ROOMS: DurableObjectNamespace<RoomSignalingDO>
  ASSETS?: Fetcher
  TURN_KEY_ID?: string
  TURN_API_TOKEN?: string
  ALLOWED_ORIGINS?: string
}

const ROOM_CODE_RE = /^[A-Z0-9]{4,12}$/

function parseAllowedOrigins(env: Env): string[] | null {
  if (!env.ALLOWED_ORIGINS?.trim()) return null
  const list = env.ALLOWED_ORIGINS.split(',')
    .map((o) => o.trim())
    .filter(Boolean)
  return list.length > 0 ? list : null
}

function buildCorsHeaders(request: Request, env: Env): Record<string, string> {
  const allowed = parseAllowedOrigins(env)
  const origin = request.headers.get('Origin')
  const base: Record<string, string> = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  }
  if (!allowed) {
    return { ...base, 'Access-Control-Allow-Origin': '*' }
  }
  if (origin && allowed.includes(origin)) {
    return { ...base, 'Access-Control-Allow-Origin': origin, Vary: 'Origin' }
  }
  return base
}

function isTurnOriginAllowed(request: Request, env: Env, url: URL): boolean {
  if (!env.TURN_KEY_ID || !env.TURN_API_TOKEN) return true
  const origin = request.headers.get('Origin')
  const allowed = parseAllowedOrigins(env)
  if (allowed) {
    return origin !== null && allowed.includes(origin)
  }
  if (origin !== null) {
    return origin === url.origin
  }
  return true
}

function jsonResponse(
  body: unknown,
  status: number,
  corsHeaders: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders,
    },
  })
}

async function fetchIceServers(env: Env): Promise<RtcIceServer[]> {
  if (!env.TURN_KEY_ID || !env.TURN_API_TOKEN) {
    return DEFAULT_ICE_SERVERS
  }
  try {
    const endpoint = `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(env.TURN_KEY_ID)}/credentials/generate-ice-servers`
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.TURN_API_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ttl: 86400 }),
    })
    if (!res.ok) return DEFAULT_ICE_SERVERS
    const data = (await res.json()) as { iceServers?: RtcIceServer | RtcIceServer[] }
    if (Array.isArray(data.iceServers) && data.iceServers.length > 0) {
      return [...DEFAULT_ICE_SERVERS, ...data.iceServers]
    }
    if (data.iceServers && !Array.isArray(data.iceServers)) {
      return [...DEFAULT_ICE_SERVERS, data.iceServers]
    }
  } catch {
    // Fall back to public STUN if TURN credential generation fails.
  }
  return DEFAULT_ICE_SERVERS
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const corsHeaders = buildCorsHeaders(request, env)
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders })
    }

    const url = new URL(request.url)

    if (url.pathname === '/health') {
      return jsonResponse({ ok: true }, 200, corsHeaders)
    }

    if (url.pathname === '/turn') {
      if (!isTurnOriginAllowed(request, env, url)) {
        return jsonResponse({ error: 'forbidden_origin' }, 403, corsHeaders)
      }
      const iceServers = await fetchIceServers(env)
      return jsonResponse({ iceServers }, 200, corsHeaders)
    }

    const roomMatch = url.pathname.match(/^\/rooms\/([^/]+)$/)
    if (roomMatch) {
      const rawCode = decodeURIComponent(roomMatch[1] ?? '').toUpperCase()
      if (!ROOM_CODE_RE.test(rawCode)) {
        return jsonResponse({ error: 'invalid_room_code' }, 400, corsHeaders)
      }
      if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
        return new Response('Expected Upgrade: websocket', { status: 426, headers: corsHeaders })
      }
      const id = env.ROOMS.idFromName(rawCode)
      const stub = env.ROOMS.get(id)
      return stub.fetch(request)
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request)
    }

    return jsonResponse({ error: 'not_found' }, 404, corsHeaders)
  },
}
