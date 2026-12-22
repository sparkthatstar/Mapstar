import { NextRequest, NextResponse } from 'next/server'
import { reconcileDiditSession } from '@/lib/kyc/store'
import { checkRateLimit } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

/**
 * GET /api/kyc/callback
 * Didit redirects the browser here after the hosted flow with
 * ?verificationSessionId=...&status=... We reconcile against the decision API
 * (so the result is correct even if the webhook is delayed) and send the user
 * back to the app. This endpoint is a convenience, not a trust boundary: the
 * webhook and the decision API are the source of truth.
 */
export async function GET(req: NextRequest) {
  const limit = await checkRateLimit(req, {
    prefix: 'kyc-callback',
    maxAttempts: 60,
    windowMs: 60 * 1000,
  }).catch(() => ({ allowed: true }))
  if (!limit.allowed) {
    return NextResponse.json({ error: 'Too many requests.' }, { status: 429 })
  }

  const rawSessionId = req.nextUrl.searchParams.get('verificationSessionId')
  // Didit session IDs are UUID-like; ignore junk so the callback cannot be
  // used to trigger pointless outbound decision lookups.
  const sessionId =
    rawSessionId && /^[A-Za-z0-9-]{8,100}$/.test(rawSessionId) ? rawSessionId : null
  if (sessionId) {
    try {
      await reconcileDiditSession(sessionId)
    } catch {
      // Webhook remains the source of truth; never block the user's redirect.
    }
  }

  const configuredOrigin = (process.env.NEXT_PUBLIC_APP_URL || '').trim().replace(/\/+$/, '')
  let origin = configuredOrigin
  if (!origin) {
    try {
      origin = new URL(req.url).origin
    } catch {
      origin = ''
    }
  }

  if (!origin) {
    return NextResponse.json({ success: true, message: 'Verification returned. You can close this tab.' })
  }

  const target = new URL('/', origin)
  target.searchParams.set('verification', 'return')
  return NextResponse.redirect(target)
}
