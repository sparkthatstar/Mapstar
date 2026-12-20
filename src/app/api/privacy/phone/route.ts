import { NextRequest, NextResponse } from 'next/server'
import { getUserSession } from '@/lib/user-auth'
import {
  ALLOWED_PHONE_VISIBILITIES,
  getUserPhoneVisibility,
  setUserPhoneVisibility,
  type PhoneVisibility,
} from '@/lib/phone-privacy'

export const dynamic = 'force-dynamic'

/**
 * GET /api/privacy/phone
 * Returns the authenticated user's current phone visibility setting.
 */
export async function GET() {
  const user = await getUserSession().catch(() => null)
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
  }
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
