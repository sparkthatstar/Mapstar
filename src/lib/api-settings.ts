import { db } from './db'

/**
 * Global API-management settings (Star Power → API Management), stored as
 * latest-wins rows in the chatMessage system channel — the same pattern as
 * push subscriptions/device tokens. No migration required.
 *
 * Reads are cached per instance for 30s, so a toggle written by an admin
 * takes effect on other instances within half a minute; the writing
 * instance updates its cache immediately. If the DB read fails, callers
 * should fail open (TURN stays enabled) so calls never break.
 */
export interface ProviderFeeRate {
  /** Percentage of the transaction amount charged by the provider. */
  percent: number
  /** Fixed naira charged by the provider per transaction. */
  fixedNaira: number
  /** Optional cap in naira on the total provider fee (0 = uncapped). */
  capNaira: number
}

export type ProviderFeeRates = Record<string, ProviderFeeRate>

export const DEFAULT_PROVIDER_FEE_RATES: ProviderFeeRates = {
  FLUTTERWAVE: { percent: 1.4, fixedNaira: 100, capNaira: 2000 },
  PAYSTACK: { percent: 1.5, fixedNaira: 100, capNaira: 2000 },
  ESCROW_PAY: { percent: 0, fixedNaira: 0, capNaira: 0 },
  KETA_PAY: { percent: 0, fixedNaira: 0, capNaira: 0 },
}

/** Mapstar's OWN per-provider transaction fee (admin-configured percent
 *  and/or fixed ₦ collected from the payer on top of the deal amount and
 *  credited to the super wallet). Defaults to zero — no collection until
 *  the admin sets a rate. Distinct from FeeConfig.successFeePercent, which
 *  remains the landlord-side commission. */
export const DEFAULT_MAPSTAR_FEE_RATES: ProviderFeeRates = {
  FLUTTERWAVE: { percent: 0, fixedNaira: 0, capNaira: 0 },
  PAYSTACK: { percent: 0, fixedNaira: 0, capNaira: 0 },
  ESCROW_PAY: { percent: 0, fixedNaira: 0, capNaira: 0 },
  KETA_PAY: { percent: 0, fixedNaira: 0, capNaira: 0 },
}

/** Expected provider/Mapstar fee for a transaction amount. */
export function computeProviderFeeNaira(
  rate: ProviderFeeRate | undefined | null,
  amountNaira: number
): number {
  if (!rate || !Number.isFinite(amountNaira) || amountNaira <= 0) return 0
  const percent = Number(rate.percent) || 0
  const fixed = Number(rate.fixedNaira) || 0
  const cap = Number(rate.capNaira) || 0
  let fee = Math.round((amountNaira * percent) / 100) + Math.max(0, Math.round(fixed))
  if (cap > 0) fee = Math.min(fee, Math.round(cap))
  return Math.max(0, fee)
}

function sanitizeProviderFeeRates(
  raw: any,
  defaults: ProviderFeeRates = DEFAULT_PROVIDER_FEE_RATES
): ProviderFeeRates {
  const out: ProviderFeeRates = {}
  for (const [key, def] of Object.entries(defaults)) {
    out[key] = { ...def }
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [key, value] of Object.entries(raw)) {
      if (!value || typeof value !== 'object') continue
      const v: any = value as any
      const percentRaw = Number(v.percent)
      const fixedRaw = Number(v.fixedNaira)
      const capRaw = Number(v.capNaira)
      out[key] = {
        percent:
          Number.isFinite(percentRaw) && percentRaw >= 0 && percentRaw <= 100
            ? percentRaw
            : out[key]?.percent ?? 0,
        fixedNaira:
          Number.isFinite(fixedRaw) && fixedRaw >= 0 ? Math.round(fixedRaw) : out[key]?.fixedNaira ?? 0,
        capNaira:
          Number.isFinite(capRaw) && capRaw >= 0 ? Math.round(capRaw) : out[key]?.capNaira ?? 0,
      }
    }
  }
  return out
}

export interface ApiSettings {
  turnEnabled: boolean
  flutterwaveEnabled: boolean
  firebaseEnabled: boolean
  checkpointGb: number[]
  billingPeriodStart: string
  providerFeeRates: ProviderFeeRates
  mapstarFeeRates: ProviderFeeRates
  updatedAt: string
  updatedBy: string
}

export const DEFAULT_CHECKPOINTS_GB = [1, 5, 10, 25]

const SETTINGS_CHANNEL = 'system-api-settings'
const USAGE_CHANNEL = 'system-turn-usage'
const CACHE_TTL_MS = 30_000

let cache: { settings: ApiSettings; expiresAt: number } | null = null

function defaults(): ApiSettings {
  return {
    turnEnabled: true,
    flutterwaveEnabled: true,
    firebaseEnabled: true,
    checkpointGb: [...DEFAULT_CHECKPOINTS_GB],
    billingPeriodStart: '',
    providerFeeRates: sanitizeProviderFeeRates(null),
    mapstarFeeRates: sanitizeProviderFeeRates(null, DEFAULT_MAPSTAR_FEE_RATES),
    updatedAt: '',
    updatedBy: '',
  }
}

function sanitize(parsed: any): ApiSettings | null {
  if (!parsed || typeof parsed !== 'object') return null
  const checkpoints = Array.isArray(parsed.checkpointGb)
    ? parsed.checkpointGb
        .map((n: any) => Number(n))
        .filter((n: number) => Number.isFinite(n) && n > 0)
        .sort((a: number, b: number) => a - b)
        .filter((n: number, i: number, arr: number[]) => i === 0 || n !== arr[i - 1])
        .slice(0, 10)
    : []
  const billingPeriodStart =
    typeof parsed.billingPeriodStart === 'string' &&
    Number.isFinite(new Date(parsed.billingPeriodStart).getTime())
      ? parsed.billingPeriodStart
      : ''
  return {
    turnEnabled: parsed.turnEnabled !== false,
    flutterwaveEnabled: parsed.flutterwaveEnabled !== false,
    firebaseEnabled: parsed.firebaseEnabled !== false,
    checkpointGb: checkpoints.length ? checkpoints : [...DEFAULT_CHECKPOINTS_GB],
    billingPeriodStart,
    providerFeeRates: sanitizeProviderFeeRates(parsed.providerFeeRates),
    mapstarFeeRates: sanitizeProviderFeeRates(
      parsed.mapstarFeeRates,
      DEFAULT_MAPSTAR_FEE_RATES
    ),
    updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
    updatedBy: typeof parsed.updatedBy === 'string' ? parsed.updatedBy : '',
  }
}

export async function getApiSettings(force = false): Promise<ApiSettings> {
  if (!force && cache && cache.expiresAt > Date.now()) return cache.settings
  try {
    const row = await db.chatMessage.findFirst({
      where: { channelId: SETTINGS_CHANNEL },
      orderBy: { createdAt: 'desc' },
      select: { content: true },
    })
    const parsed = row ? sanitize(JSON.parse(row.content)) : null
    const settings = parsed ?? defaults()
    cache = { settings, expiresAt: Date.now() + CACHE_TTL_MS }
    return settings
  } catch {
    return cache?.settings ?? defaults()
  }
}

export async function setApiSettings(
  patch: Partial<
    Pick<
      ApiSettings,
      | 'turnEnabled'
      | 'flutterwaveEnabled'
      | 'firebaseEnabled'
      | 'checkpointGb'
      | 'billingPeriodStart'
      | 'providerFeeRates'
      | 'mapstarFeeRates'
    >
  >,
  updatedBy: string
): Promise<ApiSettings> {
  const current = await getApiSettings(true).catch(() => defaults())
  const next: ApiSettings = {
    turnEnabled:
      patch.turnEnabled !== undefined ? Boolean(patch.turnEnabled) : current.turnEnabled,
    flutterwaveEnabled:
      patch.flutterwaveEnabled !== undefined
        ? Boolean(patch.flutterwaveEnabled)
        : current.flutterwaveEnabled,
    firebaseEnabled:
      patch.firebaseEnabled !== undefined
        ? Boolean(patch.firebaseEnabled)
        : current.firebaseEnabled,
    checkpointGb: patch.checkpointGb
      ? sanitize({ checkpointGb: patch.checkpointGb })?.checkpointGb ?? current.checkpointGb
      : current.checkpointGb,
    billingPeriodStart:
      patch.billingPeriodStart !== undefined
        ? (sanitize({ billingPeriodStart: patch.billingPeriodStart })?.billingPeriodStart ?? '')
        : current.billingPeriodStart,
    providerFeeRates: patch.providerFeeRates
      ? sanitize({ providerFeeRates: patch.providerFeeRates })?.providerFeeRates ??
        current.providerFeeRates
      : current.providerFeeRates,
    mapstarFeeRates: patch.mapstarFeeRates
      ? sanitize({ mapstarFeeRates: patch.mapstarFeeRates })?.mapstarFeeRates ??
        current.mapstarFeeRates
      : current.mapstarFeeRates,
    updatedAt: new Date().toISOString(),
    updatedBy: updatedBy || 'admin',
  }
  // ChatMessage.senderId references User.id — admin labels are emails/names,
  // which previously violated the FK and made every settings save fail with
  // "Failed to update API settings" when signed in via the admin session.
  // Resolve a real admin user id for the row's sender (audit label preserved
  // inside the JSON content itself).
  let senderId = next.updatedBy
  const senderExists = senderId
    ? await db.user
        .findUnique({ where: { id: senderId }, select: { id: true } })
        .catch(() => null)
    : null
  if (!senderExists) {
    const firstAdmin = await db.user
      .findFirst({ where: { role: 'ADMIN' }, orderBy: { createdAt: 'asc' }, select: { id: true } })
      .catch(() => null)
    if (firstAdmin) senderId = firstAdmin.id
  }
  await db.chatMessage.create({
    data: {
      channelId: SETTINGS_CHANNEL,
      senderId,
      senderName: 'API management',
      senderRole: 'ADMIN' as any,
      content: JSON.stringify(next),
    },
  })
  cache = { settings: next, expiresAt: Date.now() + CACHE_TTL_MS }
  return next
}

/** Global Flutterwave gate (Star Power → API Management). Fail-open: a
 *  settings-read error leaves payments enabled rather than blocking
 *  checkouts on a transient DB hiccup. Gates NEW checkout/refund initiation
 *  only — webhook/callback settlement of already-paid transactions is
 *  deliberately never gated, so funds can't strand mid-flight. */
export async function isFlutterwaveEnabled(): Promise<boolean> {
  const settings = await getApiSettings().catch(() => null)
  return settings ? settings.flutterwaveEnabled : true
}

/** Global Firebase (FCM) gate — same fail-open semantics as the others.
 *  Disabling stops native push sends server-side; the persistent watcher
 *  and Web Push paths are unaffected. */
export async function isFirebaseEnabled(): Promise<boolean> {
  const settings = await getApiSettings().catch(() => null)
  return settings ? settings.firebaseEnabled : true
}

/** Record one TURN credential issuance (usage proxy until the Cloudflare
 *  Calls analytics API is connected for real bandwidth figures). */
export async function recordTurnCredentialIssuance(): Promise<void> {
  await db.chatMessage.create({
    data: {
      channelId: USAGE_CHANNEL,
      senderId: 'system',
      senderName: 'TURN usage',
      senderRole: 'MEMBER' as any,
      content: JSON.stringify({ at: new Date().toISOString() }),
    },
  })
}

export async function getTurnUsageCounts(): Promise<{ last24h: number; last7d: number }> {
  const now = Date.now()
  const since24h = new Date(now - 24 * 60 * 60 * 1000)
  const since7d = new Date(now - 7 * 24 * 60 * 60 * 1000)
  const [last24h, last7d] = await Promise.all([
    db.chatMessage
      .count({ where: { channelId: USAGE_CHANNEL, createdAt: { gte: since24h } } })
      .catch(() => 0),
    db.chatMessage
      .count({ where: { channelId: USAGE_CHANNEL, createdAt: { gte: since7d } } })
      .catch(() => 0),
  ])
  return { last24h, last7d }
}

/**
 * Relayed-bandwidth aggregates from client-reported getStats() deltas
 * (system-turn-usage rows carrying totalBytes). Credential-issuance rows
 * written before byte reporting existed contribute 0 bytes. Sums are
 * computed over at most 10k most-recent rows per window — ample at current
 * call volumes; revisit with a rollup table if usage grows by orders of
 * magnitude.
 */
export async function getTurnBandwidth(): Promise<{ monthGb: number; last30dGb: number }> {
  const GB = 1024 * 1024 * 1024
  const now = new Date()
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
  const since30d = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)

  const sumSince = async (since: Date): Promise<number> => {
    const rows = await db.chatMessage
      .findMany({
        where: { channelId: USAGE_CHANNEL, createdAt: { gte: since } },
        select: { content: true },
        take: 10000,
      })
      .catch(() => [] as Array<{ content: string }>)
    let bytes = 0
    for (const row of rows) {
      try {
        const p = JSON.parse(row.content)
        bytes += Number(p.totalBytes) || (Number(p.bytesSent) || 0) + (Number(p.bytesReceived) || 0)
      } catch {}
    }
    return bytes
  }

  const [monthBytes, b30Bytes] = await Promise.all([sumSince(monthStart), sumSince(since30d)])
  return { monthGb: monthBytes / GB, last30dGb: b30Bytes / GB }
}

function addMonth(d: Date): Date {
  const x = new Date(d)
  x.setUTCMonth(x.getUTCMonth() + 1)
  return x
}

/**
 * Effective billing period: anchored at billingPeriodStart (or the current
 * calendar month when unset / after a manual reset the anchor is the reset
 * moment), auto-rolled forward monthly so the counter resets itself at each
 * period boundary without any stored-state writes.
 */
export function resolveBillingPeriod(
  settings: ApiSettings,
  now: Date = new Date()
): { start: Date; end: Date } {
  const parsed = settings.billingPeriodStart ? new Date(settings.billingPeriodStart) : null
  let start =
    parsed && Number.isFinite(parsed.getTime())
      ? parsed
      : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
  let end = addMonth(start)
  while (now >= end) {
    start = end
    end = addMonth(start)
  }
  return { start, end }
}

/** Relayed GB accumulated since the given instant (billing-period usage). */
export async function getTurnBandwidthSince(since: Date): Promise<number> {
  const GB = 1024 * 1024 * 1024
  const rows = await db.chatMessage
    .findMany({
      where: { channelId: USAGE_CHANNEL, createdAt: { gte: since } },
      select: { content: true },
      take: 10000,
    })
    .catch(() => [] as Array<{ content: string }>)
  let bytes = 0
  for (const row of rows) {
    try {
      const p = JSON.parse(row.content)
      bytes += Number(p.totalBytes) || (Number(p.bytesSent) || 0) + (Number(p.bytesReceived) || 0)
    } catch {}
  }
  return bytes / GB
}
