import { NextRequest, NextResponse } from 'next/server'
import { getAdminSession } from '@/lib/admin-auth'
import { listAllUsers, getUserSession, deleteUserAccount } from '@/lib/user-auth'
import { getRecentLoginActivity } from '@/lib/activity-log'
import { db } from '@/lib/db'
import { checkRateLimit } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

const ALLOWED_ROLES = ['MEMBER', 'LANDLORD', 'AGENT', 'ADMIN'] as const
const ALLOWED_STATUSES = ['ACTIVE', 'SUSPENDED', 'BANNED'] as const

async function limitAdminReq(req: NextRequest, prefix: string, max = 120): Promise<NextResponse | null> {
  const limit = await checkRateLimit(req, {
    prefix,
    maxAttempts: max,
    windowMs: 60 * 1000,
  })
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many requests. Please wait a moment.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
    )
  }
  return null
}

async function verifyIsAdmin(): Promise<{ isAuthorized: boolean; email?: string }> {
  const session = await getAdminSession()
  if (session) return { isAuthorized: true, email: session.email }

  const user = await getUserSession()
  if (user && user.role === 'ADMIN') return { isAuthorized: true, email: user.email }

  return { isAuthorized: false }
}

/**
 * GET /api/admin/users
 * Lists registered users from Supabase PostgreSQL with their roles, verification status, and login activity.
 */
export async function GET(req: NextRequest) {
  const limited = await limitAdminReq(req, 'admin-users-get')
  if (limited) return limited
  const auth = await verifyIsAdmin()
  if (!auth.isAuthorized) {
    return NextResponse.json({ error: 'Unauthorized — administrator privileges required' }, { status: 401 })
  }

  try {
    const users = await listAllUsers()
    const loginActivity = getRecentLoginActivity()
    return NextResponse.json({
      users,
      count: users.length,
      loginActivity,
    })
  } catch (err: any) {
    console.error('Failed to fetch users:', err)
    return NextResponse.json({ error: 'Failed to fetch users' }, { status: 500 })
  }
}

/**
 * PATCH /api/admin/users
 * Update user verification (NIN / BVN), role, or details directly in PostgreSQL via Prisma.
 */
export async function PATCH(req: NextRequest) {
  const limited = await limitAdminReq(req, 'admin-users-patch', 60)
  if (limited) return limited
  const auth = await verifyIsAdmin()
  if (!auth.isAuthorized) {
    return NextResponse.json({ error: 'Unauthorized — administrator privileges required' }, { status: 401 })
  }

  try {
    const body = await req.json()
    const { id, ninVerified, bvnVerified, role, status, suspensionReason } = body || {}

    if (!id || typeof id !== 'string') {
      return NextResponse.json({ error: 'Valid user ID is required' }, { status: 400 })
    }

    const targetUser = await db.user.findUnique({ where: { id } })
    if (!targetUser) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }

    const data: Record<string, any> = {}
    if (typeof ninVerified === 'boolean') data.ninVerified = ninVerified
    if (typeof bvnVerified === 'boolean') data.bvnVerified = bvnVerified
    if (role !== undefined) {
      if (typeof role !== 'string' || !ALLOWED_ROLES.includes(role as any)) {
        return NextResponse.json(
          { error: `Invalid role. Allowed roles: ${ALLOWED_ROLES.join(', ')}` },
          { status: 400 }
        )
      }
      if (targetUser.role === 'ADMIN' && role !== 'ADMIN') {
        return NextResponse.json(
          { error: 'Cannot change the role of an administrator account.' },
          { status: 400 }
        )
      }
      if (role === 'ADMIN' && targetUser.role !== 'ADMIN') {
        // Promoting an existing account to admin is a sensitive action; keep
        // it explicit and prevent self-promotion edge cases.
        return NextResponse.json(
          { error: 'Use the administrator onboarding flow to grant admin access.' },
          { status: 400 }
        )
      }
      data.role = role
    }

    if (status !== undefined) {
      if (typeof status !== 'string' || !ALLOWED_STATUSES.includes(status as any)) {
        return NextResponse.json(
          { error: `Invalid status. Allowed statuses: ${ALLOWED_STATUSES.join(', ')}` },
          { status: 400 }
        )
      }
      if (targetUser.role === 'ADMIN' && status !== 'ACTIVE') {
        return NextResponse.json(
          { error: 'Cannot ban or suspend an administrator account.' },
          { status: 400 }
        )
      }
      const reason =
        typeof suspensionReason === 'string' ? suspensionReason.trim().slice(0, 300) : ''
      data.status = status
      data.suspensionReason = status === 'ACTIVE' ? null : reason || 'Account sanctioned by Mapstar Trust & Safety'
    }

    if (Object.keys(data).length === 0) {
      return NextResponse.json({ error: 'No valid changes were provided' }, { status: 400 })
    }

    const updated = await db.user.update({
      where: { id },
      data: data as any,
    })
    const { passwordHash: _passwordHash, ...safeUser } = updated as any
    return NextResponse.json({
      success: true,
      user: safeUser,
      message: status ? `Account status updated to ${status}.` : 'User updated successfully.',
    })
  } catch (err: any) {
    console.error('Failed to update user:', err)
    return NextResponse.json(
      { error: 'Failed to update user' },
      { status: 500 }
    )
  }
}

/**
 * DELETE /api/admin/users
 * Delete user account and associated records directly from database.
 */
export async function DELETE(req: NextRequest) {
  const limited = await limitAdminReq(req, 'admin-users-delete', 30)
  if (limited) return limited
  const auth = await verifyIsAdmin()
  if (!auth.isAuthorized) {
    return NextResponse.json({ error: 'Unauthorized — administrator privileges required' }, { status: 401 })
  }

  try {
    const { searchParams } = new URL(req.url)
    const urlId = searchParams.get('id')
    const body = await req.json().catch(() => ({}))
    const id = urlId || body?.id

    if (!id || typeof id !== 'string') {
      return NextResponse.json({ error: 'Valid user ID is required' }, { status: 400 })
    }

    const target = await db.user.findFirst({
      where: {
        OR: [{ id }, { email: id.toLowerCase() }],
      },
      select: { id: true, email: true, role: true },
    })
    if (!target) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }

    // Safety: prevent deleting administrator accounts or the current admin.
    const authEmail = (auth.email || '').toLowerCase()
    if (target.role === 'ADMIN' || (authEmail && target.email.toLowerCase() === authEmail) || id === auth.email) {
      return NextResponse.json(
        { error: 'Cannot delete an administrator account.' },
        { status: 400 }
      )
    }

    const result = await deleteUserAccount(target.id)
    return NextResponse.json(result)
  } catch (err: any) {
    console.error('Failed to delete user account:', err)
    return NextResponse.json(
      { error: 'Failed to delete user account' },
      { status: 500 }
    )
  }
}
