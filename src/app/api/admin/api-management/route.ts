import { NextRequest, NextResponse } from 'next/server'
import { getAdminSession } from '@/lib/admin-auth'
import { getUserSession } from '@/lib/user-auth'
import { checkRateLimit } from '@/lib/rate-limit'
import {
  getApiSettings,
  setApiSettings,
  getTurnUsageCounts,
  getTurnBandwidth,
  getTurnBandwidthSince,
  resolveBillingPeriod,
} from '@/lib/api-settings'
import { getCloudflareApiDiagnostics } from '@/lib/cloudflare-turn'

export const dynamic = 'force-dynamic'

async function requireAdmin(): Promise<{ id: string; label: string } | null> {
  const session = await getAdminSession().catch(() => null)
  if (session) return { id: session.email, label: session.email }
  const user = await getUserSession().catch(() => null)
  if (user && user.role === 'ADMIN') {
    return { id: user.id, label: user.fullName || user.email || 'Admin' }
  }
  return null
}

function sourceConfigured() {
  const cloudflareApiConfigured = Boolean(
    process.env.CLOUDFLARE_ACCOUNT_ID?.trim() &&
      (process.env.CLOUDFLARE_API_TOKEN?.trim() ||
        (process.env.CLOUDFLARE_AUTH_EMAIL?.trim() &&
          process.env.CLOUDFLARE_API_KEY?.trim()))
  )
  const staticTurnConfigured = Boolean(
    (process.env.TURN_URLS || process.env.NEXT_PUBLIC_TURN_URLS || '').trim() &&
      (process.env.TURN_USERNAME || process.env.NEXT_PUBLIC_TURN_USERNAME || '').trim() &&
      (process.env.TURN_CREDENTIAL || process.env.NEXT_PUBLIC_TURN_CREDENTIAL || '').trim()
  )
  return { cloudflareApiConfigured, staticTurnConfigured }
}

/**
 * GET /api/admin/api-management
 * Current API-management state: TURN toggle, relay source configuration
 * (booleans only), bandwidth checkpoint thresholds, and TURN credential
 * issuance counts (usage proxy until Calls analytics is connected).
 */
export async function GET(req: NextRequest) {
  const limit = await checkRateLimit(req, {
    prefix: 'admin-api-management-get',
    maxAttempts: 60,
    windowMs: 60 * 1000,
  })
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many requests. Please wait a moment.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
    )
  }

  const admin = await requireAdmin()
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized — administrator privileges required' }, { status: 401 })
  }

  const [settings, usage, bandwidth] = await Promise.all([
    getApiSettings(true).catch(() => null),
    getTurnUsageCounts().catch(() => ({ last24h: 0, last7d: 0 })),
    getTurnBandwidth().catch(() => ({ monthGb: 0, last30dGb: 0 })),
  ])

  const checkpoints = settings?.checkpointGb ?? [1, 5, 10, 25]
  const period = resolveBillingPeriod(
    settings ?? {
      turnEnabled: true,
      checkpointGb: checkpoints,
      billingPeriodStart: '',
      updatedAt: '',
      updatedBy: '',
    }
  )
  const bandwidthGbPeriod = await getTurnBandwidthSince(period.start).catch(() => 0)
  const crossedCheckpoints = checkpoints.filter((t) => bandwidthGbPeriod >= t)
  const warning = crossedCheckpoints.length
    ? `Bandwidth checkpoint reached: ${Math.max(...crossedCheckpoints)} GB (${bandwidthGbPeriod.toFixed(2)} GB relayed this billing period)`
    : null

  return NextResponse.json({
    ok: true,
    turnEnabled: settings ? settings.turnEnabled : true,
    checkpointGb: checkpoints,
    updatedAt: settings?.updatedAt ?? '',
    updatedBy: settings?.updatedBy ?? '',
    ...sourceConfigured(),
    credentialsIssued24h: usage.last24h,
    credentialsIssued7d: usage.last7d,
    bandwidthGbMonth: bandwidth.monthGb,
    bandwidthGb30d: bandwidth.last30dGb,
    bandwidthGbPeriod,
    billingPeriodStart: period.start.toISOString(),
    billingPeriodEnd: period.end.toISOString(),
    billingScaleMaxGb: Math.max(1000, Math.ceil(bandwidthGbPeriod / 100) * 100),
    crossedCheckpoints,
    warning,
    cloudflareApiDiagnostics: getCloudflareApiDiagnostics(),
  })
}

/**
 * POST /api/admin/api-management
 * Actions:
 *  - 'set-turn-enabled' { enabled: boolean } — globally enable/disable TURN
 *    relay credential issuance (STUN/direct paths remain either way).
 *  - 'set-checkpoints' { thresholds: number[] } — bandwidth warning
 *    checkpoints in GB for the upcoming analytics connection.
 */
export async function POST(req: NextRequest) {
  const limit = await checkRateLimit(req, {
    prefix: 'admin-api-management-post',
    maxAttempts: 20,
    windowMs: 60 * 1000,
  })
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many requests. Please wait a moment.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
    )
  }

  const admin = await requireAdmin()
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized — administrator privileges required' }, { status: 401 })
  }

  try {
    const body = await req.json().catch(() => ({}))
    const { action } = body

    if (action === 'set-turn-enabled') {
      if (typeof body.enabled !== 'boolean') {
        return NextResponse.json({ error: 'enabled (boolean) is required' }, { status: 400 })
      }
      const settings = await setApiSettings({ turnEnabled: body.enabled }, admin.label)
      return NextResponse.json({ success: true, settings })
    }

    if (action === 'reset-billing-period') {
      // Manual reset: a new billing period starts now (usage before this
      // moment no longer counts toward the period total). The period then
      // auto-rolls monthly from this anchor.
      const settings = await setApiSettings(
        { billingPeriodStart: new Date().toISOString() },
        admin.label
      )
      return NextResponse.json({ success: true, settings })
    }

    if (action === 'set-checkpoints') {
      if (!Array.isArray(body.thresholds)) {
        return NextResponse.json({ error: 'thresholds (array) is required' }, { status: 400 })
      }
      const settings = await setApiSettings({ checkpointGb: body.thresholds }, admin.label)
      return NextResponse.json({ success: true, settings })
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  } catch (err: any) {
    console.error('[admin/api-management] POST failed:', err)
    return NextResponse.json({ error: 'Failed to update API settings' }, { status: 500 })
  }
}
