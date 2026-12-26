import { NextRequest, NextResponse, after } from 'next/server'
import { getUserSession } from '@/lib/user-auth'
import { checkRateLimit } from '@/lib/rate-limit'
import { getApiSettings, recordTurnCredentialIssuance } from '@/lib/api-settings'

export const dynamic = 'force-dynamic'

interface IceServer {
  urls: string | string[]
  username?: string
  credential?: string
}

// Cloudflare publishes short-lived TURN credentials for its speed test at this
// endpoint. They require no account, work on the user's mobile network, and are
// a good default relay while a dedicated TURN provider is not configured.
const CLOUDFLARE_TURN_CREDENTIALS_URL = 'https://speed.cloudflare.com/turn-creds'

let cachedCloudflare: { servers: IceServer[]; expiresAt: number } | null = null
let cachedCloudflareApi: { servers: IceServer[]; expiresAt: number } | null = null

/**
 * Official Cloudflare Calls TURN credentials via the account API:
 *   POST /accounts/{accountId}/calls/turn/credentials  { ttl }
 * Requires CLOUDFLARE_ACCOUNT_ID plus either CLOUDFLARE_API_TOKEN (Bearer,
 * Calls:Edit permission) or the legacy CLOUDFLARE_AUTH_EMAIL +
 * CLOUDFLARE_API_KEY pair. Credentials are cached until shortly before their
 * TTL expires. Any failure returns [] — callers fall through to the next
 * relay source.
 */
async function getCloudflareApiTurnServers(): Promise<IceServer[]> {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim()
  if (!accountId) return []
  if (cachedCloudflareApi && cachedCloudflareApi.expiresAt > Date.now()) {
    return cachedCloudflareApi.servers
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  const apiToken = process.env.CLOUDFLARE_API_TOKEN?.trim()
  const authEmail = process.env.CLOUDFLARE_AUTH_EMAIL?.trim()
  const authKey = process.env.CLOUDFLARE_API_KEY?.trim()
  if (apiToken) {
    headers.Authorization = `Bearer ${apiToken}`
  } else if (authEmail && authKey) {
    headers['X-Auth-Email'] = authEmail
    headers['X-Auth-Key'] = authKey
  } else {
    return []
  }

  const requestedTtlRaw = Number(process.env.CLOUDFLARE_TURN_TTL || 86400)
  const requestedTtl = Number.isFinite(requestedTtlRaw)
    ? Math.min(604800, Math.max(60, Math.floor(requestedTtlRaw)))
    : 86400

  try {
    const res = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/calls/turn/credentials`,
      {
        method: 'POST',
        cache: 'no-store',
        headers,
        body: JSON.stringify({ ttl: requestedTtl }),
        signal: AbortSignal.timeout(8000),
      }
    )
    if (!res.ok) {
      console.warn('[turn-credentials] Cloudflare Calls API HTTP', res.status)
      return []
    }
    const data = await res.json()
    const ice = data?.result?.iceServers
    const urls = Array.isArray(ice?.urls) ? ice.urls : ice?.urls ? [ice.urls] : []
    const username = data?.result?.username || ice?.username
    const credential = data?.result?.credential || ice?.credential
    if (urls.length === 0 || !username || !credential) {
      console.warn('[turn-credentials] Cloudflare Calls API returned no usable credentials')
      return []
    }
    const servers: IceServer[] = [{ urls, username, credential }]
    const ttlSec = Number(data?.result?.ttl) || requestedTtl
    cachedCloudflareApi = {
      servers,
      expiresAt: Date.now() + Math.max(60_000, (ttlSec - 300) * 1000),
    }
    return servers
  } catch (err) {
    console.warn('[turn-credentials] Cloudflare Calls API failed:', err)
    return []
  }
}

async function getCloudflareTurnServers(): Promise<IceServer[]> {
  if (cachedCloudflare && cachedCloudflare.expiresAt > Date.now()) {
    return cachedCloudflare.servers
  }

  try {
    const res = await fetch(CLOUDFLARE_TURN_CREDENTIALS_URL, {
      cache: 'no-store',
      headers: {
        'User-Agent': 'Mozilla/5.0',
        Origin: 'https://speed.cloudflare.com',
        Referer: 'https://speed.cloudflare.com/',
      },
    })
    if (!res.ok) return []

    const data = await res.json()
    const urls = Array.isArray(data?.urls) ? data.urls : data?.urls ? [data.urls] : []
    if (urls.length === 0 || !data?.username || !data?.credential) return []

    const servers: IceServer[] = [
      { urls, username: data.username, credential: data.credential },
    ]
    // Cloudflare credentials are valid for a while; refresh well before expiry.
    cachedCloudflare = { servers, expiresAt: Date.now() + 10 * 60 * 1000 }
    return servers
  } catch {
    return []
  }
}

/**
 * GET /api/turn-credentials
 *
 * Returns the ICE servers used by the in-app voice call client. TURN is what
 * lets two phones on different mobile carriers connect when both are behind
 * symmetric carrier-grade NAT.
 *
 * Configuration order (all sources are merged, deduped by first URL):
 *   1. Cloudflare Calls API (CLOUDFLARE_ACCOUNT_ID + token) — ephemeral creds
 *   2. TURN_URLS + TURN_USERNAME + TURN_CREDENTIAL (static provider)
 *   3. TURN_CREDENTIALS_URL (provider endpoint returning iceServers)
 *   4. Cloudflare speed-test short-lived TURN credentials (default fallback)
 *
 * Credentials are read on the server so they are never committed to the client
 * bundle.
 */
export async function GET(req: NextRequest) {
  // TURN relay credentials are only handed to signed-in users of the app;
  // never let anonymous scrapers burn the relay quota.
  const user = await getUserSession().catch(() => null)
  if (!user) {
    return NextResponse.json(
      { error: 'Please log in to use calling.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    )
  }

  const limit = await checkRateLimit(req, {
    prefix: 'turn-credentials',
    maxAttempts: 60,
    windowMs: 60 * 1000,
    identifier: user.id,
  })
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many requests. Please wait a moment.' },
      {
        status: 429,
        headers: {
          'Retry-After': String(limit.retryAfterSeconds),
          'Cache-Control': 'no-store',
        },
      }
    )
  }

  // Global admin toggle (Star Power → API Management). Fail-open: if the
  // settings read fails, TURN stays enabled so calls never break.
  const apiSettings = await getApiSettings().catch(() => null)
  if (apiSettings && !apiSettings.turnEnabled) {
    return NextResponse.json(
      { iceServers: [], sources: [], turnEnabled: false },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    )
  }

  const iceServers: IceServer[] = []
  const sources: string[] = []
  const seenFirstUrls = new Set<string>()
  const appendServers = (list: IceServer[], sourceName: string) => {
    let added = false
    for (const server of list) {
      const firstUrl = Array.isArray(server.urls) ? server.urls[0] : server.urls
      if (firstUrl && !seenFirstUrls.has(firstUrl)) {
        seenFirstUrls.add(firstUrl)
        iceServers.push(server)
        added = true
      }
    }
    if (added) sources.push(sourceName)
  }

  // 1. Official Cloudflare Calls TURN (when account credentials configured):
  //    fresh ephemeral credentials per TTL window, cached server-side.
  appendServers(await getCloudflareApiTurnServers(), 'cloudflare-api')

  // 2. Static provider TURN from env.
  const urls = (process.env.TURN_URLS || process.env.NEXT_PUBLIC_TURN_URLS || '')
    .split(',')
    .map((url) => url.trim())
    .filter(Boolean)
  const username = process.env.TURN_USERNAME || process.env.NEXT_PUBLIC_TURN_USERNAME || ''
  const credential = process.env.TURN_CREDENTIAL || process.env.NEXT_PUBLIC_TURN_CREDENTIAL || ''
  if (urls.length > 0 && username && credential) {
    appendServers([{ urls, username, credential }], 'static-env')
  }

  // 3. Upstream credentials endpoint, if configured.
  const upstream = process.env.TURN_CREDENTIALS_URL
  if (upstream) {
    try {
      const res = await fetch(upstream, { cache: 'no-store' })
      if (res.ok) {
        const data = await res.json()
        const list = Array.isArray(data)
          ? data
          : Array.isArray(data?.iceServers)
            ? data.iceServers
            : []
        appendServers(
          list
            .filter((server: any) => server && server.urls)
            .map((server: any) => ({
              urls: server.urls,
              username: server.username,
              credential: server.credential,
            })),
          'upstream'
        )
      }
    } catch {
      // A missing relay must never break the call endpoint.
    }
  }

  // 4. Cloudflare speed-test ephemeral relay as last-resort fallback: if the
  // primary relays are unreachable from a carrier network, candidates from
  // another relay often still connect.
  appendServers(await getCloudflareTurnServers(), 'cloudflare-ephemeral')

  // Usage proxy for the API-management dashboard: count issuances that
  // actually handed out relay candidates (bandwidth analytics connects here
  // later; credential volume is the interim tracking signal).
  const servedTurn = iceServers.some((s) => {
    const list = Array.isArray(s.urls) ? s.urls : [s.urls]
    return list.some((u) => typeof u === 'string' && (u.startsWith('turn:') || u.startsWith('turns:')))
  })
  if (servedTurn) {
    after(() => {
      recordTurnCredentialIssuance().catch(() => {})
    })
  }

  return NextResponse.json(
    { iceServers, sources, turnEnabled: true },
    { headers: { 'Cache-Control': 'no-store, max-age=0' } }
  )
}
