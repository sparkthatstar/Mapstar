import { NextRequest, NextResponse } from 'next/server'
import { getUserSession } from '@/lib/user-auth'
import { checkRateLimit } from '@/lib/rate-limit'
import {
  ALLOWED_PHONE_VISIBILITIES,
  getUserPhoneVisibility,
  setUserPhoneVisibility,
  type PhoneVisibility,
} from '@/lib/phone-privacy'

export const dynamic = 'force-dynamic'

async function limitPhonePrivacyReq(
  req: NextRequest,
  prefix: string,
  userId: string,
  maxAttempts: number
): Promise<NextResponse | null> {
  const limit = await checkRateLimit(req, {
    prefix,
    maxAttempts,
    windowMs: 60 * 1000,
    identifier: userId,
  })
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many requests. Please wait a moment.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
    )
  }
  return null
}

/**
 * GET /api/privacy/phone
 * Returns the authenticated user's current phone visibility setting.
 */
export async function GET(req: NextRequest) {
  const user = await getUserSession().catch(() => null)
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
  }
  const limited = await limitPhonePrivacyReq(req, 'privacy-phone-get', user.id, 240)
  if (limited) return limited
  const visibility = await getUserPhoneVisibility(user.id)
  return NextResponse.json({ ok: true, visibility })
}

/**
 * PATCH /api/privacy/phone
 * Updates the authenticated user's phone visibility setting.
 */
export async function PATCH(req: NextRequest) {
  const user = await getUserSession().catch(() => null)
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
  }
  const limited = await limitPhonePrivacyReq(req, 'privacy-phone-patch', user.id, 60)
  if (limited) return limited

  const body = await req.json().catch(() => ({}))
  const visibility = typeof body.visibility === 'string' ? body.visibility.toUpperCase() : ''

  if (!ALLOWED_PHONE_VISIBILITIES.has(visibility)) {
    return NextResponse.json(
      { error: 'Invalid visibility option. Allowed: EVERYONE, REGISTERED, CONNECTIONS, PRIVATE' },
      { status: 400 }
    )
  }

  const saved = await setUserPhoneVisibility(user.id, visibility as PhoneVisibility)
  return NextResponse.json({ ok: true, visibility: saved })
}
