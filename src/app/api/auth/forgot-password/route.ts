import { NextRequest, NextResponse } from 'next/server'
import { createPasswordResetRequest } from '@/lib/user-auth'
import { checkRateLimit } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

/**
 * POST /api/auth/forgot-password
 * Body: { email }
 */
export async function POST(req: NextRequest) {
  try {
    const limit = await checkRateLimit(req, {
      prefix: 'forgot-password',
      maxAttempts: 5,
      windowMs: 15 * 60 * 1000,
    })

    if (!limit.allowed) {
      return NextResponse.json(
        {
          error: `Too many password reset requests. Please wait ${limit.retryAfterSeconds} seconds before requesting again.`,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(limit.retryAfterSeconds) },
        }
      )
    }

    const { email } = await req.json()

    if (!email || typeof email !== 'string' || !email.includes('@')) {
      return NextResponse.json(
        { error: 'A valid email address is required' },
        { status: 400 }
      )
    }

    // TODO: Move password reset tokens to DB in Phase 1
    await createPasswordResetRequest(email)

    return NextResponse.json({
      ok: true,
      message: 'If an account exists for that email, reset instructions have been sent.',
    })
  } catch (error: any) {
    console.error('Forgot password error:', error)
    return NextResponse.json(
      { error: error.message || 'Unable to process password reset request' },
      { status: 400 }
    )
  }
}
