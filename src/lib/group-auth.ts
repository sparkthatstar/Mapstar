import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getUserSession, type AuthedUser } from '@/lib/user-auth'
import { checkRateLimit } from '@/lib/rate-limit'
import type { GroupChat, GroupMember } from '@prisma/client'

export class GroupApiError extends Error {
  status: number
  constructor(message: string, status = 400) {
    super(message)
    this.name = 'GroupApiError'
    this.status = status
  }
}

export function handleGroupError(error: any) {
  if (error instanceof GroupApiError) {
    return NextResponse.json({ error: error.message }, { status: error.status })
  }
  const message = typeof error?.message === 'string' ? error.message : 'Something went wrong.'

  // Friendly handling for the rare case where a deployment happens before the
  // database schema migration ran.
  if (
    error?.code === 'P2021' ||
    /does not exist in the current database/i.test(message) ||
    /relation .* does not exist/i.test(message)
  ) {
    console.error('[Group Chat API] Schema missing:', message)
    return NextResponse.json(
      { error: 'Group chat is being set up on this server. Please try again in a moment.' },
      { status: 503 }
    )
  }
  if (error?.code === 'P2002') {
    return NextResponse.json({ error: 'That action was already completed.' }, { status: 409 })
  }
  if (error?.code === 'P2025') {
    return NextResponse.json({ error: 'That item no longer exists.' }, { status: 404 })
  }

  console.error('[Group Chat API error]', error)
  return NextResponse.json({ error: 'Unable to complete the request right now.' }, { status: 500 })
}

export async function enforceGroupRateLimit(
  req: NextRequest,
  user: { id: string },
  prefix: string,
  maxAttempts = 120,
  windowMs = 60 * 1000
): Promise<void> {
  const limit = await checkRateLimit(req, {
    prefix,
    maxAttempts,
    windowMs,
    identifier: user.id,
  })
  if (!limit.allowed) {
    throw new GroupApiError(
      `Too many requests. Please wait ${limit.retryAfterSeconds} seconds and try again.`,
      429
    )
  }
}

export async function requireGroupUser(): Promise<AuthedUser> {
  let user: AuthedUser | null = null
  try {
    user = await getUserSession()
  } catch (err: any) {
    if (err?.status === 403 || /banned|suspended|sanction/i.test(String(err?.message || ''))) {
      throw new GroupApiError(String(err?.message || 'Your account is restricted.'), 403)
    }
    user = null
  }
  if (!user) throw new GroupApiError('You must be signed in to use group chat.', 401)
  if (user.status === 'BANNED' || user.status === 'SUSPENDED') {
    throw new GroupApiError(
      `Your account is currently ${String(user.status).toLowerCase()}. Contact Mapstar support to restore messaging.`,
      403
    )
  }
  return user
}

export async function requireGroup(groupId: string): Promise<GroupChat> {
  if (!groupId || typeof groupId !== 'string') {
    throw new GroupApiError('Group ID is required.', 400)
  }
  const group = await db.groupChat.findUnique({ where: { id: groupId } })
  if (!group) throw new GroupApiError('This group no longer exists.', 404)
  return group
}

export async function getMembership(groupId: string, userId: string): Promise<GroupMember | null> {
  if (!groupId || !userId) return null
  return db.groupMember.findUnique({
    where: { groupId_userId: { groupId, userId } },
  })
}

export async function requireMembership(groupId: string, userId: string): Promise<GroupMember> {
  if (!groupId || typeof groupId !== 'string') {
    throw new GroupApiError('Group ID is required.', 400)
  }
  const membership = await getMembership(groupId, userId)
  if (!membership) {
    throw new GroupApiError('You are not a member of this group.', 403)
  }
  return membership
}

export async function requireGroupAdmin(groupId: string, userId: string): Promise<GroupMember> {
  const membership = await requireMembership(groupId, userId)
  if (membership.role !== 'ADMIN') {
    throw new GroupApiError('Only group admins can do that.', 403)
  }
  return membership
}

export function isAdminMember(membership?: { role?: string | null } | null) {
  return membership?.role === 'ADMIN'
}

export function displayName(user?: { fullName?: string | null; email?: string | null; name?: string | null } | null) {
  return (user?.fullName || user?.name || user?.email || 'Mapstar user').trim()
}

export function cleanText(value: unknown, max: number, fieldLabel = 'Text') {
  if (typeof value !== 'string') return ''
  const trimmed = value.trim()
  if (trimmed.length > max) {
    throw new GroupApiError(`${fieldLabel} is too long (max ${max} characters).`, 400)
  }
  return trimmed
}

export function optionalDate(value: unknown, fieldLabel = 'Date'): Date | null {
  if (value === undefined || value === null || value === '') return null
  const date = new Date(value as string)
  if (Number.isNaN(date.getTime())) {
    throw new GroupApiError(`${fieldLabel} is not a valid date.`, 400)
  }
  return date
}

export function publicUserName(user: { id: string; fullName?: string | null; email?: string | null; avatarUrl?: string | null; role?: string | null }) {
  return {
    id: user.id,
    name: (user.fullName || user.email || 'Mapstar user').trim(),
    avatarUrl: user.avatarUrl || null,
    role: user.role || 'MEMBER',
  }
}
