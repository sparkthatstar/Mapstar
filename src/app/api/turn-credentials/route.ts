import { NextRequest, NextResponse } from 'next/server'
import { getUserSession } from '@/lib/user-auth'
import { checkRateLimit } from '@/lib/rate-limit'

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
 * Configuration order:
 *   1. TURN_URLS + TURN_USERNAME + TURN_CREDENTIAL (static provider)
 *   2. TURN_CREDENTIALS_URL (provider endpoint returning iceServers)
 *   3. Cloudflare's public short-lived TURN credentials (default fallback)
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

  const iceServers: IceServer[] = []

  const urls = (process.env.TURN_URLS || process.env.NEXT_PUBLIC_TURN_URLS || '')
    .split(',')
    .map((url) => url.trim())
    .filter(Boolean)
  const username = process.env.TURN_USERNAME || process.env.NEXT_PUBLIC_TURN_USERNAME || ''
  const credential = process.env.TURN_CREDENTIAL || process.env.NEXT_PUBLIC_TURN_CREDENTIAL || ''

  if (urls.length > 0 && username && credential) {
    iceServers.push({ urls, username, credential })
  }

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
        for (const server of list) {
          if (server && server.urls) {
            iceServers.push({
              urls: server.urls,
              username: server.username,
              credential: server.credential,
            })
          }
        }
      }
    } catch {
      // A missing relay must never break the call endpoint.
    }
  }

  // Always append the Cloudflare relay as a fallback path too: if the custom
  // TURN server is unreachable from a carrier network, candidates from the
  // second relay often still connect. Deduped against identical URLs above.
  const cloudflareServers = await getCloudflareTurnServers()
  for (const server of cloudflareServers) {
    const firstUrl = Array.isArray(server.urls) ? server.urls[0] : server.urls
    const alreadyPresent = iceServers.some((s) => {
      const existing = Array.isArray(s.urls) ? s.urls[0] : s.urls
      return existing === firstUrl
    })
    if (!alreadyPresent) iceServers.push(server)
  }

  return NextResponse.json(
    { iceServers },
    { headers: { 'Cache-Control': 'no-store, max-age=0' } }
  )
}
