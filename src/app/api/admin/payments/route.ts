import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getAdminSession } from '@/lib/admin-auth'
import { getUserSession } from '@/lib/user-auth'
import { checkRateLimit } from '@/lib/rate-limit'
import {
  isFlutterwaveConfigured,
  isFlutterwaveWebhookConfigured,
} from '@/lib/payments/flutterwave'
import {
  refundEscrowPayment,
  releaseEscrowPayment,
  verifyPendingPayment,
} from '@/lib/payments/store'

export const dynamic = 'force-dynamic'

async function getAdminActor(): Promise<{ email: string } | null> {
  const session = await getAdminSession()
  if (session) return { email: session.email }

  const user = await getUserSession().catch(() => null)
  if (
    user &&
    user.role === 'ADMIN' &&
    user.status !== 'BANNED' &&
    user.status !== 'SUSPENDED'
  ) {
    return { email: user.email }
  }
  return null
}

async function limitAdminReq(req: NextRequest, email: string) {
  const limit = await checkRateLimit(req, {
    prefix: 'admin-payments',
    maxAttempts: 120,
    windowMs: 60 * 1000,
    identifier: email,
  })
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many requests. Please wait a moment.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
    )
  }
  return null
}

/**
 * GET /api/admin/payments
 * Admin-only: lists tenancy escrow payments with deal/listing/buyer/seller
 * context for the Payments & Escrow control panel.
 */
export async function GET(req: NextRequest) {
  const actor = await getAdminActor()
  if (!actor) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const limited = await limitAdminReq(req, actor.email)
  if (limited) return limited

  try {
    const payments = await db.payment.findMany({
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: {
        id: true,
        reference: true,
        dealId: true,
        provider: true,
        amountNaira: true,
        currency: true,
        status: true,
        breakdown: true,
        checkoutUrl: true,
        providerTransactionId: true,
        providerRef: true,
        paidAt: true,
        releasedAt: true,
        releasedBy: true,
        refundedAt: true,
        refundedBy: true,
        providerRefundId: true,
        failureReason: true,
        createdAt: true,
        updatedAt: true,
        deal: {
          select: {
            id: true,
            status: true,
            category: true,
            agreedPrice: true,
            listingId: true,
            listing: {
              select: {
                id: true,
                annualRent: true,
                cautionFee: true,
                property: { select: { title: true, city: true, area: true } },
              },
            },
            buyer: { select: { id: true, fullName: true, email: true } },
            seller: { select: { id: true, fullName: true, email: true } },
          },
        },
      },
    })

    return NextResponse.json({
      ok: true,
      payments,
      configured: {
        secretKey: isFlutterwaveConfigured(),
        webhookSecret: isFlutterwaveWebhookConfigured(),
      },
    })
  } catch (err) {
    console.error(
      '[API /api/admin/payments] GET error:',
      err instanceof Error ? err.name : 'unknown'
    )
    return NextResponse.json({ error: 'Failed to load payments' }, { status: 500 })
  }
}

/**
 * POST /api/admin/payments
 * Body: { action: 'RELEASE' | 'REFUND' | 'VERIFY', paymentId: string }
 *
 * Phase 1 payouts are admin-managed: release moves HELD -> RELEASED and
 * marks the deal completed; refund calls Flutterwave (HELD -> REFUNDING ->
 * REFUNDED) and cancels the deal; verify re-checks a PENDING payment.
 */
export async function POST(req: NextRequest) {
  const actor = await getAdminActor()
  if (!actor) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const limited = await limitAdminReq(req, actor.email)
  if (limited) return limited

  try {
    const body = await req.json().catch(() => ({}))
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
    }
    const action = typeof body.action === 'string' ? body.action : ''
    const paymentId = typeof body.paymentId === 'string' ? body.paymentId.trim().slice(0, 100) : ''
    if (!paymentId) {
      return NextResponse.json({ error: 'paymentId is required' }, { status: 400 })
    }
    if (!['RELEASE', 'REFUND', 'VERIFY'].includes(action)) {
      return NextResponse.json({ error: 'Invalid action' }, { status: 400 })
    }

    let result
    if (action === 'RELEASE') {
      result = await releaseEscrowPayment({ paymentId, adminEmail: actor.email })
    } else if (action === 'REFUND') {
      result = await refundEscrowPayment({ paymentId, adminEmail: actor.email })
    } else {
      result = await verifyPendingPayment({ paymentId })
    }

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status })
    }
    return NextResponse.json({
      ok: true,
      payment: result.payment,
      message: result.message,
    })
  } catch (err) {
    console.error(
      '[API /api/admin/payments] POST error:',
      err instanceof Error ? err.name : 'unknown'
    )
    return NextResponse.json({ error: 'Failed to process payment action' }, { status: 500 })
  }
}
