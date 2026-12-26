import { NextRequest, NextResponse } from 'next/server'
import {
  authenticateUser,
  AccountSanctionedError,
  createAppealToken,
  createUserSessionCookie,
  USER_COOKIE_NAME,
  USER_COOKIE_OPTIONS,
} from '@/lib/user-auth'
import {
  createSessionCookie as createAdminSessionCookie,
  ADMIN_COOKIE_NAME,
  ADMIN_COOKIE_OPTIONS,
} from '@/lib/admin-auth'
import { checkRateLimit } from '@/lib/rate-limit'
import { recordLoginActivity } from '@/lib/activity-log'
import { issueEmailOtp, EmailOtpCooldownError } from '@/lib/email-otp'

export const dynamic = 'force-dynamic'

/**
 * POST /api/auth/login
 * Body: { email, password }
 */
export async function POST(req: NextRequest) {
  try {
    const limit = await checkRateLimit(req, {
      prefix: 'user-login',
      maxAttempts: 10,
      windowMs: 15 * 60 * 1000,
    })

    if (!limit.allowed) {
      return NextResponse.json(
        {
          error: `Too many login attempts. Please wait ${limit.retryAfterSeconds} seconds before trying again.`,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(limit.retryAfterSeconds) },
        }
      )
    }

    const body = await req.json().catch(() => ({}))
    const email = body?.email
    const password = body?.password
    const trimmedEmail = typeof email === 'string' ? email.trim().toLowerCase() : ''

    if (!trimmedEmail || typeof password !== 'string' || !password || trimmedEmail.length > 254 || password.length > 200) {
      return NextResponse.json(
        { error: 'Email and password are required' },
        { status: 400 }
      )
    }

    const user = await authenticateUser(trimmedEmail, password)

    if (!user) {
      recordLoginActivity({
        email: trimmedEmail,
        status: 'FAILED',
        details: 'Incorrect password attempt',
      })
      // Artificial delay to prevent timing attacks
      await new Promise((r) => setTimeout(r, 400))
      return NextResponse.json(
        { error: 'Invalid email or password' },
        { status: 401 }
      )
    }

    // Password was correct, but the account must still verify its email.
    // Send (or reuse the cooldown for) a signup verification OTP and do not
    // issue a session cookie yet.
    if (user.emailVerified === false) {
      try {
        await issueEmailOtp({
          email: user.email,
          purpose: 'SIGNUP_VERIFY',
          name: user.fullName,
          enforceCooldown: true,
        })
      } catch (err) {
        if (!(err instanceof EmailOtpCooldownError)) {
          console.error(
            'Login verification email failed:',
            err instanceof Error ? err.message : 'unknown error'
          )
          return NextResponse.json(
            { error: 'Could not send the verification email. Please try again later.' },
            { status: 502 }
          )
        }
      }

      return NextResponse.json(
        {
          ok: false,
          requiresEmailVerification: true,
          email: user.email,
          message: 'Please verify your email address to finish signing in. We sent a 6-digit code.',
        },
        { status: 403 }
      )
    }

    recordLoginActivity({
      userId: user.id,
      email: user.email,
      fullName: user.fullName || undefined,
      role: user.role,
      status: 'SUCCESS',
      details: 'Authenticated successfully',
    })

    const sessionCookie = createUserSessionCookie(user)
    const response = NextResponse.json({ ok: true, user })

    response.cookies.set(USER_COOKIE_NAME, sessionCookie, USER_COOKIE_OPTIONS)

    // If user is ADMIN, also grant full admin portal access seamlessly
    if (user.role === 'ADMIN') {
      const adminCookie = createAdminSessionCookie(user.email)
      response.cookies.set(ADMIN_COOKIE_NAME, adminCookie, ADMIN_COOKIE_OPTIONS)
    }

    return response
  } catch (error: any) {
    if (error instanceof AccountSanctionedError) {
      const sanctioned = error.user
      recordLoginActivity({
        userId: sanctioned.id,
        email: sanctioned.email,
        fullName: sanctioned.fullName || undefined,
        role: sanctioned.role,
        status: 'FAILED',
        details: `Account ${sanctioned.status || 'SANCTIONED'} — directed to appeal portal`,
      })
      return NextResponse.json(
        {
          error: error.message,
          accountSanctioned: true,
          accountStatus: sanctioned.status || 'BANNED',
          suspensionReason: sanctioned.suspensionReason || 'Terms of Service violation',
          appealToken: createAppealToken({ id: sanctioned.id, email: sanctioned.email }),
          sanctionedUser: {
            id: sanctioned.id,
            email: sanctioned.email,
            fullName: sanctioned.fullName,
            phone: sanctioned.phone || null,
            role: sanctioned.role,
            status: sanctioned.status || 'BANNED',
            suspensionReason: sanctioned.suspensionReason || null,
          },
        },
        { status: 403 }
      )
    }
    console.error('Login error:', error)
    return NextResponse.json(
      { error: 'Login failed' },
      { status: 500 }
    )
  }
}
