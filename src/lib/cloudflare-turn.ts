/**
 * Official Cloudflare Calls TURN credentials via the account API:
 *   POST /accounts/{accountId}/calls/turn/credentials  { ttl }
 *
 * Requires CLOUDFLARE_ACCOUNT_ID plus either CLOUDFLARE_API_TOKEN (Bearer,
 * Calls:Edit permission) or the legacy CLOUDFLARE_AUTH_EMAIL +
 * CLOUDFLARE_API_KEY pair. Credentials are cached until shortly before
 * their TTL expires. Any failure returns [] — callers fall through to the
 * next relay source — and records a diagnostic surfaced in Star Power →
 * API Management (HTTP status/message only, never secrets).
 */

export interface IceServerLike {
  urls: string | string[]
  username?: string
  credential?: string
}

export interface CloudflareApiDiagnostics {
  configured: boolean
  accountIdSet: boolean
  authSet: boolean
  lastError: string | null
  lastSuccessAt: string | null
}

let cached: { servers: IceServerLike[]; expiresAt: number } | null = null
let lastError: string | null = null
let lastSuccessAt: string | null = null

export function getCloudflareApiDiagnostics(): CloudflareApiDiagnostics {
  const accountIdSet = Boolean(process.env.CLOUDFLARE_ACCOUNT_ID?.trim())
  const authSet = Boolean(
    process.env.CLOUDFLARE_API_TOKEN?.trim() ||
      (process.env.CLOUDFLARE_AUTH_EMAIL?.trim() && process.env.CLOUDFLARE_API_KEY?.trim())
  )
  return {
    configured: accountIdSet && authSet,
    accountIdSet,
    authSet,
    lastError,
    lastSuccessAt,
  }
}

export async function getCloudflareApiTurnServers(): Promise<IceServerLike[]> {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim()
  if (!accountId) return []
  if (cached && cached.expiresAt > Date.now()) {
    return cached.servers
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
      const text = await res.text().catch(() => '')
      let detail = text.slice(0, 180)
      try {
        const parsed = JSON.parse(text)
        const msgs = (parsed?.errors || [])
          .map((e: any) => `${e.code ?? ''} ${e.message ?? ''}`.trim())
          .filter(Boolean)
        if (msgs.length) detail = msgs.join('; ').slice(0, 180)
      } catch {}
      lastError = `HTTP ${res.status}${detail ? `: ${detail}` : ''}`
      console.warn('[cloudflare-turn] Calls API HTTP', res.status, detail)
      return []
    }
    const data = await res.json()
    const ice = data?.result?.iceServers
    const urls = Array.isArray(ice?.urls) ? ice.urls : ice?.urls ? [ice.urls] : []
    const username = data?.result?.username || ice?.username
    const credential = data?.result?.credential || ice?.credential
    if (urls.length === 0 || !username || !credential) {
      lastError = 'API responded without usable credentials'
      console.warn('[cloudflare-turn] Calls API returned no usable credentials')
      return []
    }
    const servers: IceServerLike[] = [{ urls, username, credential }]
    const ttlSec = Number(data?.result?.ttl) || requestedTtl
    cached = {
      servers,
      expiresAt: Date.now() + Math.max(60_000, (ttlSec - 300) * 1000),
    }
    lastError = null
    lastSuccessAt = new Date().toISOString()
    return servers
  } catch (err) {
    lastError = String(err).slice(0, 180)
    console.warn('[cloudflare-turn] Calls API failed:', err)
    return []
  }
}
