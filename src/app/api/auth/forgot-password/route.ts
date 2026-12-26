import { NextRequest, NextResponse } from 'next/server'
import { createPasswordResetRequest } from '@/lib/user-auth'
import { checkRateLimit } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

const GENERIC_RESPONSE = {
  ok: true,
  message: 'If an account exists for that email, reset instructions have been sent.',
}

/**
 * POST /api/auth/forgot-password
 * Body: { email }
 *
 * Always responds identically whether or not an account exists for the email
 * so this endpoint cannot be used to enumerate registered accounts.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}))
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''

    if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: 'A valid email address is required' }, { status: 400 })
    }

    const limit = await checkRateLimit(req, {
      prefix: 'forgot-password',
      maxAttempts: 5,
      windowMs: 15 * 60 * 1000,
      identifier: email,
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

    // Unknown emails intentionally resolve without sending anything. The
    // caller always receives the same generic success response.
    await createPasswordResetRequest(email).catch((error) => {
      console.error(
        'Forgot password error:',
        error instanceof Error ? error.message : 'unknown error'
      )
    })

    return NextResponse.json(GENERIC_RESPONSE)
  } catch (error) {
    console.error(
      'Forgot password error:',
      error instanceof Error ? error.message : 'unknown error'
    )
    return NextResponse.json({ error: 'Unable to process password reset request' }, { status: 500 })
  }
}
