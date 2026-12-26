import { NextRequest, NextResponse } from 'next/server'
import {
  verifyCredentials,
  createSessionCookie,
  ADMIN_COOKIE_NAME,
  ADMIN_COOKIE_OPTIONS,
} from '@/lib/admin-auth'
import { checkRateLimit } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

/**
 * POST /api/admin/login
 * Body: { email, password }
 * Sets HTTP-only session cookie on success with brute-force rate limiting.
 */
export async function POST(req: NextRequest) {
  try {
    // 1. Rate limiting: 25 attempts per 15 minutes per IP
    const limit = await checkRateLimit(req, {
      prefix: 'admin-login',
      maxAttempts: 25,
      windowMs: 15 * 60 * 1000,
    })

    if (!limit.allowed) {
      return NextResponse.json(
        {
          error: `Too many login attempts. Please try again in ${limit.retryAfterSeconds} seconds.`,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(limit.retryAfterSeconds) },
        }
      )
    }

    const body = await req.json().catch(() => ({}))
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
    const password = typeof body?.password === 'string' ? body.password : ''
    if (!email || !password || email.length > 254 || password.length > 200) {
      return NextResponse.json({ error: 'Email and password required' }, { status: 400 })
    }
    const ok = await verifyCredentials(email, password)
    if (!ok) {
      await new Promise((r) => setTimeout(r, 500))
      return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 })
    }
    const cookie = createSessionCookie(email)
    const res = NextResponse.json({ ok: true, email })
    res.cookies.set(ADMIN_COOKIE_NAME, cookie, ADMIN_COOKIE_OPTIONS)
    return res
  } catch (e: any) {
    console.error('[API /api/admin/login] error:', e)
    return NextResponse.json({ error: 'Login failed' }, { status: 500 })
  }
}
