import { NextRequest, NextResponse } from 'next/server'
import { registerUser, findUserByEmail } from '@/lib/user-auth'
import { issueEmailOtp } from '@/lib/email-otp'
import { db } from '@/lib/db'
import { checkRateLimit } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

const EMAIL_REGEX = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/
const PHONE_REGEX = /^\+?[0-9\s\-()]{7,20}$/

/**
 * POST /api/auth/signup
 * Body: { fullName, email, password, phone }
 * Strict input validation, rate limiting, and secure user creation.
 */
export async function POST(req: NextRequest) {
  try {
    // 1. Rate limiting: 6 signup attempts per 30 minutes per IP
    const limit = await checkRateLimit(req, {
      prefix: 'signup',
      maxAttempts: 6,
      windowMs: 30 * 60 * 1000,
    })

    if (!limit.allowed) {
      return NextResponse.json(
        {
          error: `Too many registration attempts. Please wait ${limit.retryAfterSeconds} seconds before trying again.`,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(limit.retryAfterSeconds) },
        }
      )
    }

    const body = await req.json().catch(() => ({}))
    const { fullName, email, password, phone } = body || {}

    // 2. Full name validation
    if (!fullName || typeof fullName !== 'string' || fullName.trim().length < 2) {
      return NextResponse.json(
        { error: 'Full name is required (minimum 2 characters)' },
        { status: 400 }
      )
    }

    if (fullName.trim().length > 100) {
      return NextResponse.json(
        { error: 'Full name cannot exceed 100 characters' },
        { status: 400 }
      )
    }

    // 3. Email validation
    const trimmedEmail = typeof email === 'string' ? email.trim().toLowerCase() : ''
    if (!trimmedEmail || trimmedEmail.length > 254 || !EMAIL_REGEX.test(trimmedEmail)) {
      return NextResponse.json(
        { error: 'A valid email address is required (e.g. user@example.com)' },
        { status: 400 }
      )
    }

    // 4. Password strength validation (minimum 8 characters)
    if (!password || typeof password !== 'string' || password.length < 8 || password.length > 200) {
      return NextResponse.json(
        { error: 'Password must be 8–200 characters long' },
        { status: 400 }
      )
    }

    // 5. Optional phone validation
    let sanitizedPhone: string | null = null
    if (phone && typeof phone === 'string' && phone.trim()) {
      const trimmedPhone = phone.trim()
      if (!PHONE_REGEX.test(trimmedPhone)) {
        return NextResponse.json(
          { error: 'Invalid phone number format' },
          { status: 400 }
        )
      }
      sanitizedPhone = trimmedPhone
    }

    // Default regular user role is MEMBER (cannot self-assign ADMIN)
    const registration = {
      fullName: fullName.trim(),
      email: trimmedEmail,
      password,
      phone: sanitizedPhone || undefined,
      role: 'MEMBER' as const,
    }
    let user: Awaited<ReturnType<typeof registerUser>>
    try {
      user = await registerUser(registration)
    } catch (firstError: any) {
      if (firstError?.message !== 'An account with this email already exists') throw firstError
      // A previous signup attempt may have died after creating the
      // unverified account but before OTP delivery/rollback (e.g. a
      // serverless timeout during SMTP). No session is ever issued to
      // unverified accounts, so clear the stale row and retry once
      // instead of blocking this email forever with a 409.
      const stale = await findUserByEmail(trimmedEmail).catch(() => null)
      if (!stale || stale.emailVerified !== false) throw firstError
      await db.user.deleteMany({ where: { id: stale.id, emailVerified: false } })
      user = await registerUser(registration)
    }

    // Send the email OTP before returning. The account remains unverified and
    // no session cookie is issued until the code is entered.
    try {
      await issueEmailOtp({
        email: trimmedEmail,
        purpose: 'SIGNUP_VERIFY',
        name: user.fullName,
      })
    } catch (sendError) {
      const detail = sendError instanceof Error ? sendError.message : 'unknown error'
      console.error('Signup verification email failed:', detail)
      // Roll back the brand-new unverified account so the user can retry
      // instead of being blocked by "email already exists".
      await db.user
        .deleteMany({ where: { id: user.id, emailVerified: false } })
        .catch(() => {})

      let clientMessage = 'Could not send the verification email. Please try again.'
      if (detail.includes('Email delivery is not configured')) {
        clientMessage =
          'SMTP email is not configured on the server. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and SMTP_FROM in Vercel Environment Variables.'
      } else if (detail.includes('Failed to send email via SMTP')) {
        clientMessage = `${detail} Please check your SMTP credentials and port settings.`
      } else if (detail.includes('OTP signing secret is not configured')) {
        clientMessage = 'Server OTP signing secret is not configured.'
      } else if (detail.includes('does not exist') || detail.includes('EmailOtp')) {
        clientMessage =
          'Server email verification storage is not migrated yet. Run prisma/sql/email_otp.sql in Supabase, then try again.'
      }

      return NextResponse.json(
        { error: clientMessage },
        { status: 502 }
      )
    }

    return NextResponse.json({
      ok: true,
      requiresEmailVerification: true,
      email: user.email,
      message: 'We sent a 6-digit verification code to your email address.',
    })
  } catch (error: any) {
    console.error('Signup error:', error)
    const message = typeof error?.message === 'string' ? error.message : ''
    const safeMessages = [
      'An account with this email already exists',
      'An account with this phone number already exists',
      'An account with this email or phone number already exists',
    ]
    return NextResponse.json(
      { error: safeMessages.includes(message) ? message : 'Signup failed' },
      { status: safeMessages.includes(message) ? 409 : 400 }
    )
  }
}
