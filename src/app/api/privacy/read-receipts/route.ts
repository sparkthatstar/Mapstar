import { NextRequest, NextResponse } from 'next/server'
import { getUserSession } from '@/lib/user-auth'
import { checkRateLimit } from '@/lib/rate-limit'
import { getUserReadReceipts, setUserReadReceipts } from '@/lib/read-receipts-privacy'

export const dynamic = 'force-dynamic'

async function limitReadReceiptsReq(
  req: NextRequest,
  prefix: string,
  userId: string,
  maxAttempts: number
): Promise<NextResponse | null> {
  const limit = await checkRateLimit(req, {
    prefix,
    maxAttempts,
    windowMs: 60 * 1000,
    identifier: userId,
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
 * GET /api/privacy/read-receipts
 * Returns the authenticated user's current read receipts setting.
 */
export async function GET(req: NextRequest) {
  const user = await getUserSession().catch(() => null)
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
  }
  const limited = await limitReadReceiptsReq(req, 'privacy-read-receipts-get', user.id, 240)
  if (limited) return limited
  const enabled = await getUserReadReceipts(user.id)
  return NextResponse.json({ ok: true, enabled })
}

/**
 * PATCH /api/privacy/read-receipts
 * Updates the authenticated user's read receipts setting.
 */
export async function PATCH(req: NextRequest) {
  const user = await getUserSession().catch(() => null)
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
  }
  const limited = await limitReadReceiptsReq(req, 'privacy-read-receipts-patch', user.id, 60)
  if (limited) return limited

  const body = await req.json().catch(() => ({}))
  if (typeof body.enabled !== 'boolean') {
    return NextResponse.json({ error: 'enabled must be a boolean' }, { status: 400 })
  }

  const saved = await setUserReadReceipts(user.id, body.enabled)
  return NextResponse.json({ ok: true, enabled: saved })
}
