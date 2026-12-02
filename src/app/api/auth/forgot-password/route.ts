import { NextRequest, NextResponse } from 'next/server'
import { createPasswordResetRequest } from '@/lib/user-auth'
import { checkRateLimit } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

/**
 * POST /api/auth/forgot-password
 * Body: { email }
 *
 * Always responds with the same generic message, whether or not the account
 * exists, so this endpoint cannot be used to enumerate users. The reset code
 * is delivered by email only — it is never part of the HTTP response.
 */
export async function POST(req: NextRequest) {
  const genericResponse = NextResponse.json({
    ok: true,
    message: 'If an account exists for that email, a 6-digit reset code has been sent.',
  })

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
      return NextResponse.json({ error: 'A valid email address is required' }, { status: 400 })
    }

    // createPasswordResetRequest throws for unknown accounts and sends the
    // email itself for known ones. Either way the client sees the same answer.
    await createPasswordResetRequest(email)

    return genericResponse
  } catch (error: any) {
    console.error('Forgot password error:', error)
    return genericResponse
  }
}
