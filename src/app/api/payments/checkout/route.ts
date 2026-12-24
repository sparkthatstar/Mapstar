import { NextRequest, NextResponse } from 'next/server'
import { getUserSession } from '@/lib/user-auth'
import { checkRateLimit } from '@/lib/rate-limit'
import { resolveAppOrigin } from '@/lib/payments/url'
import { initiateTenancyCheckout } from '@/lib/payments/store'

export const dynamic = 'force-dynamic'

/**
 * POST /api/payments/checkout
 * Body: { dealId: string }
 *
 * Starts (or safely reuses a recent) Flutterwave Standard Checkout for a
 * real-estate tenancy deal owned by the signed-in buyer. The total and fee
 * breakdown are computed server-side from the listing and current FeeConfig.
 */
export async function POST(req: NextRequest) {
  const user = await getUserSession().catch(() => null)
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
  }
  if (user.status === 'BANNED' || user.status === 'SUSPENDED') {
    return NextResponse.json({ error: 'Account is not eligible for payments' }, { status: 403 })
  }

  const limit = await checkRateLimit(req, {
    prefix: 'payments-checkout',
    maxAttempts: 20,
    windowMs: 15 * 60 * 1000,
    identifier: user.id,
  })
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many payment attempts. Please wait before trying again.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
    )
  }

  const body = await req.json().catch(() => null)
  const dealId =
    body && typeof body === 'object' && typeof (body as any).dealId === 'string'
      ? (body as any).dealId.trim().slice(0, 100)
      : ''
  if (!dealId) {
    return NextResponse.json({ error: 'dealId is required' }, { status: 400 })
  }

  const appOrigin = resolveAppOrigin(req.url)
  if (!appOrigin) {
    return NextResponse.json({ error: 'Could not determine app URL for payment callback.' }, { status: 500 })
  }

  try {
    const result = await initiateTenancyCheckout({
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        phone: user.phone,
      },
      dealId,
      appOrigin,
    })

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status })
    }

    return NextResponse.json({
      ok: true,
      paymentId: result.paymentId,
      reference: result.reference,
      checkoutUrl: result.checkoutUrl,
      amountNaira: result.amountNaira,
      breakdown: result.breakdown,
      reused: result.reused,
    })
  } catch (err) {
    console.error(
      '[API /api/payments/checkout] unexpected error:',
      err instanceof Error ? err.name : 'unknown'
    )
    return NextResponse.json({ error: 'Failed to start online payment' }, { status: 500 })
  }
}
