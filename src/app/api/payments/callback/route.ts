import { NextRequest, NextResponse } from 'next/server'
import { checkRateLimit } from '@/lib/rate-limit'
import { resolveAppOrigin } from '@/lib/payments/url'
import { reconcilePaymentByReference } from '@/lib/payments/store'

export const dynamic = 'force-dynamic'

function appReturnUrl(req: NextRequest): string | null {
  const origin = resolveAppOrigin(req.url)
  if (!origin) return null
  const url = new URL('/', origin)
  url.searchParams.set('tab', 'me')
  url.searchParams.set('payment', 'return')
  return url.toString()
}

/**
 * GET /api/payments/callback
 *
 * Flutterwave redirects the customer here after hosted checkout. The query
 * string (status, tx_ref, transaction_id) is not trusted: we re-verify the
 * transaction with Flutterwave by reference/id, apply the result
 * idempotently, then send the browser back to My Deals where it polls briefly
 * for the final status.
 */
export async function GET(req: NextRequest) {
  const fallback = appReturnUrl(req)

  const limit = await checkRateLimit(req, {
    prefix: 'payments-callback',
    maxAttempts: 60,
    windowMs: 60 * 1000,
  })
  if (!limit.allowed) {
    if (fallback) return NextResponse.redirect(fallback, { status: 303 })
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 })
  }

  const txRef = (req.nextUrl.searchParams.get('tx_ref') || '').trim().slice(0, 100)
  const transactionId = (req.nextUrl.searchParams.get('transaction_id') || '').trim().slice(0, 100)

  if (txRef) {
    try {
      await reconcilePaymentByReference({
        reference: txRef,
        providerTransactionId: transactionId || null,
      })
    } catch (err) {
      // Do not fail the browser redirect; webhook retries / Me Deals polling
      // can still settle the payment once Flutterwave responds.
      console.error(
        '[API /api/payments/callback] reconciliation error:',
        err instanceof Error ? err.name : 'unknown'
      )
    }
  }

  if (fallback) {
    return NextResponse.redirect(fallback, { status: 303 })
  }
  return NextResponse.json({ ok: true })
}
