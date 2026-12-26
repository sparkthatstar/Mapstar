import crypto from 'node:crypto'

/**
 * Didit identity verification (KYC) adapter.
 *
 * Server-only: never import from a client component. The API key is sent only
 * to https://verification.didit.me from this module.
 *
 * Docs: https://docs.didit.me/sessions-api/create-session
 *       https://docs.didit.me/integration/webhooks
 */

const DIDIT_API_BASE = 'https://verification.didit.me'
/** Reject webhook timestamps older/newer than 5 minutes (replay protection). */
const WEBHOOK_TOLERANCE_SECONDS = 300

export type DiditStatus =
  | 'Not Started'
  | 'In Progress'
  | 'Awaiting User'
  | 'In Review'
  | 'Approved'
  | 'Declined'
  | 'Abandoned'
  | 'Expired'
  | 'Kyc Expired'
  | 'Resubmitted'

export interface DiditConfig {
  apiKey: string
  workflowId: string
}

export type DiditKeyMode = 'live' | 'sandbox' | 'unknown'

/**
 * Which Didit environment the configured API key belongs to, inferred from
 * the documented key prefixes. Never returns or logs the key itself.
 * `sk_live_` = live application, `sk_test_` = sandbox application.
 */
export function getDiditKeyMode(): DiditKeyMode {
  const apiKey = (process.env.DIDIT_API_KEY || '').trim()
  if (!apiKey) return 'unknown'
  if (apiKey.startsWith('sk_test_')) return 'sandbox'
  if (apiKey.startsWith('sk_live_')) return 'live'
  return 'unknown'
}

/**
 * Returns Didit credentials from env, or null when not configured yet.
 * Required env vars: DIDIT_API_KEY, DIDIT_WORKFLOW_ID
 * Optional: DIDIT_WEBHOOK_SECRET (required for webhook delivery)
 */
export function getDiditConfig(): DiditConfig | null {
  const apiKey = (process.env.DIDIT_API_KEY || '').trim()
  const workflowId = (process.env.DIDIT_WORKFLOW_ID || '').trim()
  if (!apiKey || !workflowId) return null
  return { apiKey, workflowId }
}

export interface DiditSession {
  sessionId: string
  url: string
  status: DiditStatus | string
  environment?: string | null
  sessionToken?: string | null
  raw: Record<string, unknown>
}

function diditErrorMessage(status: number, data: unknown): string {
  if (data && typeof data === 'object') {
    const record = data as Record<string, unknown>
    if (typeof record.detail === 'string') return record.detail
    if (typeof record.message === 'string') return record.message
    const firstKey = Object.keys(record)[0]
    if (firstKey) {
      const value = record[firstKey]
      if (typeof value === 'string') return value
      if (Array.isArray(value) && typeof value[0] === 'string') return value[0]
      try {
        return JSON.stringify(value)
      } catch {
        // fall through
      }
    }
  }
  if (status === 401) return 'Didit API key was rejected. Check DIDIT_API_KEY.'
  if (status === 403) return 'Didit API key lacks permission (needs write:sessions).'
  if (status === 429) return 'Didit rate limit reached. Please try again shortly.'
  if (status === 402) return 'Didit account is out of credits.'
  return `Didit request failed (${status}).`
}

/**
 * POST /v3/session/ — creates a hosted KYC session.
 * For an unfinished session with the same workflow_id + vendor_data, Didit
 * returns the existing session instead of creating a duplicate.
 */
export async function createDiditSession(input: {
  config: DiditConfig
  userId: string
  email?: string | null
  callbackUrl: string
}): Promise<DiditSession> {
  const body: Record<string, unknown> = {
    workflow_id: input.config.workflowId,
    vendor_data: input.userId,
    callback: input.callbackUrl,
    callback_method: 'both',
    metadata: { source: 'mapstar' },
  }
  if (input.email) {
    body.contact_details = { email: input.email, send_notification_emails: false }
  }

  const res = await fetch(`${DIDIT_API_BASE}/v3/session/`, {
    method: 'POST',
    headers: {
      'x-api-key': input.config.apiKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(body),
    cache: 'no-store',
  })

  let data: unknown = null
  try {
    data = await res.json()
  } catch {
    data = null
  }

  if (!res.ok) {
    throw new Error(diditErrorMessage(res.status, data))
  }

  const record = (data || {}) as Record<string, unknown>
  const sessionId = typeof record.session_id === 'string' ? record.session_id : ''
  const url = typeof record.url === 'string' ? record.url : ''
  if (!sessionId || !url) {
    throw new Error('Didit returned a session without a verification URL.')
  }

  return {
    sessionId,
    url,
    status: typeof record.status === 'string' ? record.status : 'Not Started',
    environment: typeof record.environment === 'string' ? record.environment : null,
    sessionToken: typeof record.session_token === 'string' ? record.session_token : null,
    raw: record,
  }
}

/**
 * GET /v3/session/{session_id}/decision/ — fetches the authoritative decision
 * (used to reconcile when a webhook is delayed or missing).
 */
export async function getDiditDecision(
  config: DiditConfig,
  sessionId: string
): Promise<Record<string, unknown>> {
  const res = await fetch(
    `${DIDIT_API_BASE}/v3/session/${encodeURIComponent(sessionId)}/decision/`,
    {
      headers: { 'x-api-key': config.apiKey, Accept: 'application/json' },
      cache: 'no-store',
    }
  )

  let data: unknown = null
  try {
    data = await res.json()
  } catch {
    data = null
  }

  if (!res.ok) {
    throw new Error(diditErrorMessage(res.status, data))
  }
  return (data || {}) as Record<string, unknown>
}

/* ------------------------------------------------------------------------- */
/* Webhook signature verification                                            */
/* ------------------------------------------------------------------------- */

/**
 * Canonical JSON: recursively sorted keys, compact separators, Unicode
 * preserved — matches Didit's X-Signature-V2 canonical form
 * (Python json.dumps(sort_keys=True, separators=(",", ":"), ensure_ascii=False)).
 */
function canonicalJson(value: unknown): string {
  if (value === null) return 'null'
  if (Array.isArray(value)) {
    return `[${value.map((item) => (item === undefined ? 'null' : canonicalJson(item))).join(',')}]`
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>
    const keys = Object.keys(record)
      .filter((key) => record[key] !== undefined)
      .sort()
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(',')}}`
  }
  if (typeof value === 'number' && !Number.isFinite(value)) return 'null'
  const serialized = JSON.stringify(value)
  return serialized === undefined ? 'null' : serialized
}

function hmacHex(secret: string, payload: string): string {
  return crypto.createHmac('sha256', secret).update(payload, 'utf8').digest('hex')
}

function constantTimeEqualHex(expectedHex: string, providedHex: string): boolean {
  if (!providedHex || !/^[0-9a-f]+$/i.test(providedHex)) return false
  const expected = Buffer.from(expectedHex, 'hex')
  const provided = Buffer.from(providedHex, 'hex')
  if (expected.length !== provided.length) return false
  return crypto.timingSafeEqual(expected, provided)
}

export interface DiditWebhookVerification {
  valid: boolean
  reason?: string
  payload?: Record<string, unknown>
  /** Which signature variant matched, useful for metadata-only logging. */
  variant?: 'v2' | 'raw'
}

/**
 * Verifies a Didit webhook delivery:
 *  1. Fresh X-Timestamp (within 5 minutes).
 *  2. X-Signature-V2: HMAC-SHA256 over the sorted canonical JSON payload.
 *  3. Falls back to X-Signature: HMAC-SHA256 over the exact raw body bytes.
 * Both accept the sibling "-Previous" header so rotations stay verified.
 * Never logs the body (it contains identity decisions).
 */
export function verifyDiditWebhook(input: {
  rawBody: string
  headers: Headers
  secret: string
  nowSeconds?: number
}): DiditWebhookVerification {
  const { rawBody, headers, secret } = input
  if (!secret) return { valid: false, reason: 'webhook secret not configured' }

  const timestampHeader = headers.get('x-timestamp')
  const timestamp = timestampHeader ? Number(timestampHeader) : NaN
  const now = input.nowSeconds ?? Math.floor(Date.now() / 1000)
  if (!Number.isFinite(timestamp) || Math.abs(now - timestamp) > WEBHOOK_TOLERANCE_SECONDS) {
    return { valid: false, reason: 'stale or missing timestamp' }
  }

  let payload: Record<string, unknown>
  try {
    payload = JSON.parse(rawBody) as Record<string, unknown>
  } catch {
    return { valid: false, reason: 'invalid JSON body' }
  }
  if (!payload || typeof payload !== 'object') {
    return { valid: false, reason: 'invalid payload shape' }
  }

  const canonical = canonicalJson(payload)
  const expectedV2 = hmacHex(secret, canonical)
  for (const headerName of ['x-signature-v2', 'x-signature-v2-previous']) {
    const provided = headers.get(headerName)
    if (provided && constantTimeEqualHex(expectedV2, provided.trim())) {
      return { valid: true, payload, variant: 'v2' }
    }
  }

  const expectedRaw = hmacHex(secret, rawBody)
  for (const headerName of ['x-signature', 'x-signature-previous']) {
    const provided = headers.get(headerName)
    if (provided && constantTimeEqualHex(expectedRaw, provided.trim())) {
      return { valid: true, payload, variant: 'raw' }
    }
  }

  return { valid: false, reason: 'signature mismatch' }
}
