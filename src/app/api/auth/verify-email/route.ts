import { NextRequest, NextResponse } from 'next/server'
import {
  markEmailVerified,
  findUserByEmail,
  createUserSessionCookie,
  USER_COOKIE_NAME,
  USER_COOKIE_OPTIONS,
} from '@/lib/user-auth'
import {
  createSessionCookie as createAdminSessionCookie,
  ADMIN_COOKIE_NAME,
  ADMIN_COOKIE_OPTIONS,
} from '@/lib/admin-auth'
import { verifyEmailOtp } from '@/lib/email-otp'
import { checkRateLimit } from '@/lib/rate-limit'
import { recordLoginActivity } from '@/lib/activity-log'

export const dynamic = 'force-dynamic'

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * POST /api/auth/verify-email
 * Body: { email, code }
 *
 * Verifies a signup email OTP, marks the account verified and establishes a
 * session. Attempts are rate-limited per IP + email and capped per code.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}))
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
    const code = typeof body?.code === 'string' ? body.code.trim() : ''

    if (!email || email.length > 254 || !EMAIL_REGEX.test(email)) {
      return NextResponse.json(
        { error: 'A valid email address is required' },
        { status: 400 }
      )
    }

    const limit = await checkRateLimit(req, {
      prefix: 'verify-email',
      maxAttempts: 10,
      windowMs: 15 * 60 * 1000,
      identifier: email,
    })

    if (!limit.allowed) {
      return NextResponse.json(
        {
          error: `Too many verification attempts. Please wait ${limit.retryAfterSeconds} seconds before trying again.`,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(limit.retryAfterSeconds) },
        }
      )
    }

    if (!/^\d{6}$/.test(code)) {
      return NextResponse.json(
        { error: 'Enter the 6-digit verification code from your email' },
        { status: 400 }
      )
    }

    // Keep all non-verified outcomes identical so this endpoint cannot be
    // used to enumerate registered, verified or unverified accounts.
    const existing = await findUserByEmail(email).catch(() => null)
    if (!existing || existing.emailVerified !== false) {
      return NextResponse.json(
        { error: 'Invalid or expired verification code' },
        { status: 400 }
      )
    }

    const verdict = await verifyEmailOtp({
      email,
      purpose: 'SIGNUP_VERIFY',
      code,
    })

    if (!verdict.ok) {
      const message =
        verdict.reason === 'locked' || verdict.attemptsRemaining === 0
          ? 'Invalid or expired verification code. Please request a new code.'
          : 'Invalid or expired verification code'
      return NextResponse.json({ error: message }, { status: 400 })
    }

    if (existing.status === 'BANNED' || existing.status === 'SUSPENDED') {
      return NextResponse.json(
        { error: 'This account is currently unavailable. Please contact support.' },
        { status: 403 }
      )
    }

    const user = await markEmailVerified(email)
    if (!user) {
      return NextResponse.json(
        { error: 'Invalid or expired verification code' },
        { status: 400 }
      )
    }

    recordLoginActivity({
      userId: user.id,
      email: user.email,
      fullName: user.fullName || undefined,
      role: user.role,
      status: 'SUCCESS',
      details: 'Email verified via OTP',
    })

    const sessionCookie = createUserSessionCookie(user)
    const response = NextResponse.json({ ok: true, user })

    response.cookies.set(USER_COOKIE_NAME, sessionCookie, USER_COOKIE_OPTIONS)

    if (user.role === 'ADMIN') {
      const adminCookie = createAdminSessionCookie(user.email)
      response.cookies.set(ADMIN_COOKIE_NAME, adminCookie, ADMIN_COOKIE_OPTIONS)
    }

    return response
  } catch (error) {
    console.error(
      'Email verification error:',
      error instanceof Error ? error.message : 'unknown error'
    )
    return NextResponse.json(
      { error: 'Unable to verify email right now. Please try again.' },
      { status: 500 }
    )
  }
}
