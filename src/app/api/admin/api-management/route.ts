import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getAdminSession } from '@/lib/admin-auth'
import {
  isFlutterwaveConfigured,
  isFlutterwaveWebhookConfigured,
  getFlutterwaveConfig,
  getFlutterwaveBalances,
} from '@/lib/payments/flutterwave'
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
import { getFirebaseProjectId, isFirebaseConfigParseable } from '@/lib/push-service'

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

  // Flutterwave money tracking: aggregates over the most recent 1000
  // Flutterwave payments (held/released volume, Flutterwave's own app fees
  // recorded at verification, Mapstar-retained fees, stamp duty, caution
  // still held, landlord receivable) + latest transactions with the full
  // stored cost breakdown per payment.
  const paymentRows = await db.payment
    .findMany({
      where: { provider: 'flutterwave' },
      orderBy: { createdAt: 'desc' },
      take: 1000,
      select: {
        id: true,
        reference: true,
        dealId: true,
        amountNaira: true,
        status: true,
        breakdown: true,
        providerTransactionId: true,
        providerRef: true,
        paidAt: true,
        releasedAt: true,
        refundedAt: true,
        createdAt: true,
        deal: { select: { buyerId: true, sellerId: true, listingId: true } },
      },
    })
    .catch(() => [] as any[])

  const num = (v: any) => {
    const n = Number(v)
    return Number.isFinite(n) ? n : 0
  }
  let totalVolumeNaira = 0
  let flutterwaveFeesNaira = 0
  let platformFeesNaira = 0
  let stampDutyNaira = 0
  let cautionHeldNaira = 0
  let landlordReceivableNaira = 0
  let successfulCount = 0
  let refundedCount = 0
  let pendingCount = 0
  for (const p of paymentRows as any[]) {
    const b: any = p.breakdown || {}
    const pf: any = b.providerFees || {}
    if (p.status === 'HELD' || p.status === 'RELEASED') {
      successfulCount++
      totalVolumeNaira += num(p.amountNaira)
      flutterwaveFeesNaira += num(pf.appFee)
      platformFeesNaira += num(b.successFee) + num(b.memberServiceFee) + num(b.agreementFee)
      stampDutyNaira += num(b.stampDuty)
    }
    if (p.status === 'HELD') {
      cautionHeldNaira += num(b.cautionFee)
      landlordReceivableNaira += num(b.totalLandlordReceives)
    }
    if (p.status === 'REFUNDED') refundedCount++
    if (p.status === 'PENDING') pendingCount++
  }
  const recentTransactions = (paymentRows as any[]).slice(0, 15).map((p) => ({
    id: p.id,
    reference: p.reference,
    providerTransactionId: p.providerTransactionId,
    providerRef: p.providerRef,
    status: p.status,
    amountNaira: p.amountNaira,
    paidAt: p.paidAt,
    releasedAt: p.releasedAt,
    refundedAt: p.refundedAt,
    createdAt: p.createdAt,
    dealId: p.dealId,
    buyerId: p.deal?.buyerId ?? null,
    sellerId: p.deal?.sellerId ?? null,
    listingId: p.deal?.listingId ?? null,
    breakdown: p.breakdown ?? null,
  }))

  const envSet = (n: string) => Boolean(process.env[n]?.trim())
  const firebaseTotalTokens = await db.chatMessage
    .count({ where: { channelId: 'system-fcm-tokens' } })
    .catch(() => 0)
  let firebaseLastAttempt: any = null
  try {
    const row = await db.chatMessage.findFirst({
      where: { channelId: 'system-fcm-diagnostics' },
      orderBy: { createdAt: 'desc' },
      select: { content: true },
    })
    if (row) firebaseLastAttempt = JSON.parse(row.content)
  } catch {}

  // Live Flutterwave wallet balances (available = payout-ready, ledger =
  // total incl. unsettled) — fetched fresh server-side on each request so
  // admins see the merchant account's actual NGN position.
  let flutterwaveBalances: Array<{
    currency: string
    availableBalance: number | null
    ledgerBalance: number | null
  }> | null = null
  const flwConfigForBalances = getFlutterwaveConfig()
  if (flwConfigForBalances) {
    try {
      flutterwaveBalances = await getFlutterwaveBalances(flwConfigForBalances)
    } catch {}
  }

  return NextResponse.json({
    ok: true,
    turnEnabled: settings ? settings.turnEnabled : true,
    firebaseEnabled: settings ? settings.firebaseEnabled : true,
    firebaseConfigured: envSet('FIREBASE_SERVICE_ACCOUNT_JSON'),
    firebaseParseOk: isFirebaseConfigParseable(),
    firebaseProjectId: getFirebaseProjectId(),
    firebaseTotalTokens,
    firebaseLastAttempt,
    diditConfigured: envSet('DIDIT_API_KEY') && envSet('DIDIT_WORKFLOW_ID'),
    resendConfigured: envSet('RESEND_API_KEY'),
    mapboxConfigured: envSet('NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN'),
    upstashConfigured: envSet('UPSTASH_REDIS_REST_URL') && envSet('UPSTASH_REDIS_REST_TOKEN'),
    flutterwaveEnabled: settings ? settings.flutterwaveEnabled : true,
    providerFeeRates: settings?.providerFeeRates ?? {},
    mapstarFeeRates: settings?.mapstarFeeRates ?? {},
    flutterwaveConfigured: isFlutterwaveConfigured(),
    flutterwaveWebhookConfigured: isFlutterwaveWebhookConfigured(),
    flutterwaveBalances,
    flutterwaveStats: {
      totalVolumeNaira,
      flutterwaveFeesNaira,
      platformFeesNaira,
      stampDutyNaira,
      cautionHeldNaira,
      landlordReceivableNaira,
      successfulCount,
      refundedCount,
      pendingCount,
      sampledTransactions: paymentRows.length,
    },
    recentTransactions,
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

    if (action === 'set-flutterwave-enabled') {
      if (typeof body.enabled !== 'boolean') {
        return NextResponse.json({ error: 'enabled (boolean) is required' }, { status: 400 })
      }
      const settings = await setApiSettings({ flutterwaveEnabled: body.enabled }, admin.label)
      return NextResponse.json({ success: true, settings })
    }

    if (action === 'set-firebase-enabled') {
      if (typeof body.enabled !== 'boolean') {
        return NextResponse.json({ error: 'enabled (boolean) is required' }, { status: 400 })
      }
      const settings = await setApiSettings({ firebaseEnabled: body.enabled }, admin.label)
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

    if (action === 'set-provider-fee-rates') {
      const rates = body?.rates
      if (!rates || typeof rates !== 'object' || Array.isArray(rates)) {
        return NextResponse.json({ error: 'rates (object) is required' }, { status: 400 })
      }
      const settings = await setApiSettings({ providerFeeRates: rates }, admin.label)
      return NextResponse.json({ success: true, settings })
    }

    if (action === 'set-mapstar-fee-rates') {
      const rates = body?.rates
      if (!rates || typeof rates !== 'object' || Array.isArray(rates)) {
        return NextResponse.json({ error: 'rates (object) is required' }, { status: 400 })
      }
      const settings = await setApiSettings({ mapstarFeeRates: rates }, admin.label)
      return NextResponse.json({ success: true, settings })
    }

    if (action === 'set-admin-reply-enabled') {
      const channelId = typeof body?.channelId === 'string' ? body.channelId.trim() : ''
      if (!channelId.startsWith('dm-') || channelId.length > 120) {
        return NextResponse.json({ error: 'Valid dm channelId is required' }, { status: 400 })
      }
      const repliesEnabled = Boolean(body?.enabled)
      await db.chatMessage.create({
        data: {
          channelId: 'system-admin-reply-settings',
          senderId: admin.label,
          senderName: 'Admin reply settings',
          senderRole: 'ADMIN' as any,
          content: JSON.stringify({
            channelId,
            repliesEnabled,
            at: new Date().toISOString(),
          }),
        },
      })
      return NextResponse.json({ success: true, channelId, repliesEnabled })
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
