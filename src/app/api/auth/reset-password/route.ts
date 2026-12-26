import { NextRequest, NextResponse } from 'next/server'
import {
  resetPasswordWithCode,
  createUserSessionCookie,
  USER_COOKIE_NAME,
  USER_COOKIE_OPTIONS,
} from '@/lib/user-auth'
import { checkRateLimit } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

/**
 * POST /api/auth/reset-password
 * Body: { email, code, newPassword }
 * Validates inputs, rate limits attempts, updates password in Supabase,
 * and issues a fresh session while invalidating stale tokens.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}))
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
    const code = typeof body?.code === 'string' ? body.code.trim() : ''
    const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : ''

    if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: 'A valid email address is required' }, { status: 400 })
    }

    // Rate limiting: 5 attempts per 15 minutes per IP + email
    const limit = await checkRateLimit(req, {
      prefix: 'reset-password',
      maxAttempts: 5,
      windowMs: 15 * 60 * 1000,
      identifier: email,
    })

    if (!limit.allowed) {
      return NextResponse.json(
        {
          error: `Too many password reset attempts. Please wait ${limit.retryAfterSeconds} seconds before trying again.`,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(limit.retryAfterSeconds) },
        }
      )
    }

    if (!email || !code || !newPassword) {
      return NextResponse.json(
        { error: 'Email, verification code, and new password are required' },
        { status: 400 }
      )
    }

    if (code.length > 128) {
      return NextResponse.json({ error: 'Invalid or expired reset code' }, { status: 400 })
    }

    if (typeof newPassword !== 'string' || newPassword.length < 8) {
      return NextResponse.json(
        { error: 'New password must be at least 8 characters long' },
        { status: 400 }
      )
    }

    if (newPassword.length > 256) {
      return NextResponse.json(
        { error: 'New password is too long' },
        { status: 400 }
      )
    }

    let user
    try {
      user = await resetPasswordWithCode(email, code, newPassword)
    } catch (err: any) {
      if (err?.message === 'Invalid or expired reset code. Please request a new one.') {
        return NextResponse.json({ error: 'Invalid or expired reset code' }, { status: 400 })
      }
      if (err?.message === 'Too many incorrect reset attempts. Please request a new code.') {
        return NextResponse.json(
          { error: 'Too many incorrect attempts. Please request a new code.' },
          { status: 400 }
        )
      }
      if (err?.message === 'New password must be at least 8 characters.') {
        return NextResponse.json(
          { error: 'New password must be at least 8 characters long' },
          { status: 400 }
        )
      }
      throw err
    }

    // Automatically establish a fresh session for the user upon successful reset
    const sessionCookie = createUserSessionCookie(user)
    const response = NextResponse.json({
      ok: true,
      message: 'Password reset successful. You are now logged in with your new password.',
      user,
    })

    response.cookies.set(USER_COOKIE_NAME, sessionCookie, USER_COOKIE_OPTIONS)

    return response
  } catch (error) {
    console.error('Reset password error:', error)
    return NextResponse.json({ error: 'Password reset failed' }, { status: 500 })
  }
}
