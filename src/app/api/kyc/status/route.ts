import { NextRequest, NextResponse } from 'next/server'
import { getUserSession } from '@/lib/user-auth'
import { db } from '@/lib/db'
import { getDiditConfig, getDiditKeyMode } from '@/lib/kyc/didit'
import { checkRateLimit } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

/**
 * GET /api/kyc/status
 * Returns the signed-in user's latest Didit verification status.
 */
export async function GET(req: NextRequest) {
  const user = await getUserSession()
  if (!user) {
    return NextResponse.json({ error: 'Please log in to view verification status' }, { status: 401 })
  }

  const limit = await checkRateLimit(req, {
    prefix: 'kyc-status',
    maxAttempts: 120,
    windowMs: 60 * 1000,
    identifier: user.id,
  })
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many requests. Please wait a moment.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
    )
  }

  try {
    const session = await db.kycSession.findFirst({
      where: { userId: user.id, provider: 'didit' },
      orderBy: { createdAt: 'desc' },
      select: { status: true, createdAt: true, updatedAt: true, providerSessionId: true },
    })

    return NextResponse.json({
      success: true,
      configured: Boolean(getDiditConfig()),
      mode: getDiditKeyMode(),
      webhookConfigured: Boolean((process.env.DIDIT_WEBHOOK_SECRET || '').trim()),
      verified: Boolean(user.ninVerified || user.bvnVerified),
      session: session
        ? {
            status: session.status,
            createdAt: session.createdAt.toISOString(),
            updatedAt: session.updatedAt.toISOString(),
          }
        : null,
    })
  } catch (err) {
    console.error('[API /api/kyc/status] Failed to fetch status:', err)
    return NextResponse.json({ error: 'Failed to fetch verification status' }, { status: 500 })
  }
}
