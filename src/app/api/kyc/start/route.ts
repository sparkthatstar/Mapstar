import { NextRequest, NextResponse } from 'next/server'
import { getUserSession } from '@/lib/user-auth'
import { db } from '@/lib/db'
import { createDiditSession, getDiditConfig } from '@/lib/kyc/didit'
import { checkRateLimit } from '@/lib/rate-limit'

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

  const limit = await checkRateLimit(req, {
    prefix: 'kyc-start',
    maxAttempts: 10,
    windowMs: 15 * 60 * 1000,
    identifier: user.id,
  })
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many verification attempts. Please wait before trying again.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
    )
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
    console.error('[API /api/kyc/start] Failed to start verification:', err)
    return NextResponse.json({ error: 'Could not start identity verification' }, { status: 502 })
  }
}
