import { NextRequest, NextResponse } from 'next/server'
import { getUserSession } from '@/lib/user-auth'
import { db } from '@/lib/db'
import { createDiditSession, getDiditConfig } from '@/lib/kyc/didit'

export const dynamic = 'force-dynamic'

/**
 * POST /api/kyc/start
 * Creates a Didit hosted KYC session for the signed-in user and returns the
 * hosted verification URL to redirect to.
 */
export async function POST(req: NextRequest) {
  const user = await getUserSession()
  if (!user) {
    return NextResponse.json({ error: 'Please log in to verify your identity' }, { status: 401 })
  }

  const config = getDiditConfig()
  if (!config) {
    return NextResponse.json(
      { error: 'Identity verification is not configured yet.' },
      { status: 503 }
    )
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
    return NextResponse.json({ error: 'Could not determine app URL for verification callback.' }, { status: 500 })
  }
  const callbackUrl = `${origin}/api/kyc/callback`

  try {
    const created = await createDiditSession({
      config,
      userId: user.id,
      email: user.email,
      callbackUrl,
    })

    await db.kycSession.upsert({
      where: { providerSessionId: created.sessionId },
      update: {
        status: created.status,
        environment: created.environment || null,
        url: created.url,
        workflowId: config.workflowId,
      },
      create: {
        userId: user.id,
        provider: 'didit',
        providerSessionId: created.sessionId,
        workflowId: config.workflowId,
        status: created.status,
        environment: created.environment || null,
        url: created.url,
      },
    })

    return NextResponse.json({
      success: true,
      sessionId: created.sessionId,
      url: created.url,
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not start identity verification'
    return NextResponse.json({ error: message }, { status: 502 })
  }
}
