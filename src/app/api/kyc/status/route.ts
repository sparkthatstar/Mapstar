import { NextResponse } from 'next/server'
import { getUserSession } from '@/lib/user-auth'
import { db } from '@/lib/db'
import { getDiditConfig, getDiditKeyMode } from '@/lib/kyc/didit'

export const dynamic = 'force-dynamic'

/**
 * GET /api/kyc/status
 * Returns the signed-in user's latest Didit verification status.
 */
export async function GET() {
  const user = await getUserSession()
  if (!user) {
    return NextResponse.json({ error: 'Please log in to view verification status' }, { status: 401 })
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
    const message = err instanceof Error ? err.message : 'Failed to fetch verification status'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
