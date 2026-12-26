import { NextRequest, NextResponse } from 'next/server'
import { findUserByEmail } from '@/lib/user-auth'
import {
  issueEmailOtp,
  EmailOtpCooldownError,
  EMAIL_OTP_RESEND_COOLDOWN_SECONDS,
} from '@/lib/email-otp'
import { checkRateLimit } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// Always return the same body so this endpoint cannot be used to enumerate
// registered or unverified accounts.
const GENERIC_RESPONSE = {
  ok: true,
  cooldownSeconds: EMAIL_OTP_RESEND_COOLDOWN_SECONDS,
  message: 'If this email is awaiting verification, a new 6-digit code has been sent.',
}

/**
 * POST /api/auth/resend-verification
 * Body: { email }
 *
 * Re-sends the signup verification OTP to unverified accounts only, with
 * per-IP + per-email rate limiting and a per-account resend cooldown.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}))
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''

    if (!email || email.length > 254 || !EMAIL_REGEX.test(email)) {
      return NextResponse.json(
        { error: 'A valid email address is required' },
        { status: 400 }
      )
    }

    const limit = await checkRateLimit(req, {
      prefix: 'resend-verification',
      maxAttempts: 3,
      windowMs: 15 * 60 * 1000,
      identifier: email,
    })

    if (!limit.allowed) {
      return NextResponse.json(
        {
          error: `Too many verification email requests. Please wait ${limit.retryAfterSeconds} seconds before trying again.`,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(limit.retryAfterSeconds) },
        }
      )
    }

    const user = await findUserByEmail(email).catch(() => null)
    if (!user || user.emailVerified !== false) {
      return NextResponse.json(GENERIC_RESPONSE)
    }

    try {
      await issueEmailOtp({
        email,
        purpose: 'SIGNUP_VERIFY',
        name: user.fullName,
        enforceCooldown: true,
      })
    } catch (err) {
      if (!(err instanceof EmailOtpCooldownError)) {
        console.error(
          'Resend verification email failed:',
          err instanceof Error ? err.message : 'unknown error'
        )
      }
    }

    return NextResponse.json(GENERIC_RESPONSE)
  } catch (error) {
    console.error(
      'Resend verification error:',
      error instanceof Error ? error.message : 'unknown error'
    )
    return NextResponse.json(GENERIC_RESPONSE)
  }
}
