import { NextResponse } from 'next/server'
import { USER_COOKIE_NAME, getUserSession, revokeUserSessions } from '@/lib/user-auth'
import { ADMIN_COOKIE_NAME } from '@/lib/admin-constants'

export const dynamic = 'force-dynamic'

/**
 * POST /api/auth/logout
 * Revokes active server-side session window and clears user & admin session cookies
 */
export async function POST() {
  try {
    const user = await getUserSession().catch(() => null)
    if (user?.id) {
      await revokeUserSessions(user.id)
    }
  } catch {}

  const response = NextResponse.json({ ok: true })
  
  response.cookies.set(USER_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  })

  response.cookies.set(ADMIN_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  })

  return response
}
