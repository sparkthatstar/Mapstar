import { NextRequest, NextResponse } from 'next/server'
import crypto from 'node:crypto'
import { Prisma } from '@prisma/client'
import { db } from '@/lib/db'
import {
  GroupApiError,
  cleanText,
  displayName,
  enforceGroupRateLimit,
  getMembership,
  handleGroupError,
  optionalDate,
  requireGroup,
  requireGroupAdmin,
  requireGroupUser,
  requireMembership,
} from '@/lib/group-auth'
import { getGroupDetail, onlineWindowStart } from '@/lib/group-serializers'
import { getGroupAdminPerms, setGroupAdminPerms } from '@/lib/group-admin-perms'
import { pushUsersDirectly, sendGroupNotifications } from '@/lib/group-notify'
import { processDueEventReminders } from '@/lib/group-reminders'
import { broadcastGroupPoke } from '@/lib/group-realtime'
import { parseGroupMediaUrl } from '@/lib/group-media'

export const dynamic = 'force-dynamic'

function booleanOr(value: unknown, fallback: boolean) {
  return typeof value === 'boolean' ? value : fallback
}

const AVATAR_DATA_URL_RE =
  /^data:image\/(png|jpe?g|webp|gif|avif);base64,([A-Za-z0-9+/]+={0,2})$/i

function safeAvatarUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed) return null
  if (parseGroupMediaUrl(trimmed)) return trimmed
  if (trimmed.startsWith('data:')) {
    const match = AVATAR_DATA_URL_RE.exec(trimmed)
    if (!match) {
      throw new GroupApiError('Invalid group photo. Please upload a PNG, JPEG, WebP, AVIF or GIF image.', 400)
    }
    const base64 = match[2]
    const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0
    const bytes = Math.floor((base64.length * 3) / 4) - padding
    if (bytes <= 0 || bytes > 6 * 1024 * 1024) {
      throw new GroupApiError('Group photo must be 6 MB or smaller.', 413)
    }
    return trimmed
  }
  throw new GroupApiError('Invalid group photo. Please upload the image again.', 400)
}

function systemMessageData(groupId: string, userId: string, userName: string, content: string, userRole: any) {
  return {
    groupId,
    senderId: userId,
    senderName: userName,
    senderRole: userRole as any,
    type: 'SYSTEM' as const,
    content,
  }
}

async function pokeGroupDetail(groupId: string, extraUserIds: string[] = []) {
  try {
    const members = await db.groupMember.findMany({
      where: { groupId },
      select: { userId: true },
    })
    await broadcastGroupPoke(groupId, 'detail', [
      ...members.map((m) => m.userId),
      ...extraUserIds,
    ])
  } catch {}
}

export async function GET(req: NextRequest) {
  try {
    const user = await requireGroupUser()
    await enforceGroupRateLimit(req, user, 'groups-get', 240)
    const { searchParams } = new URL(req.url)
    const action = searchParams.get('action') || 'list'
    const userId = user.id
    const now = new Date()

    // ------------------------------------------------------------------
    // List my groups (WhatsApp-style chat directory)
    // ------------------------------------------------------------------
    if (action === 'list') {
      // Presence heartbeat for my groups. Only write when the stored heartbeat
      // is stale so rapid refreshes don't hammer the database with writes.
      await db.groupMember
        .updateMany({
          where: {
            userId,
            OR: [{ lastSeenAt: null }, { lastSeenAt: { lt: new Date(now.getTime() - 15000) } }],
          },
          data: { lastSeenAt: now },
        })
        .catch(() => {})

      const memberships = await db.groupMember.findMany({
        where: { userId },
        include: {
          group: {
            include: {
              _count: { select: { members: true } },
            },
          },
        },
        orderBy: { joinedAt: 'desc' },
      })
      if (memberships.length === 0) {
        return NextResponse.json({ groups: [] })
      }
      const groupIds = memberships.map((m) => m.groupId)

      await processDueEventReminders(groupIds)

      const [recentMessages, onlineMembers] = await Promise.all([
        db.groupMessage.findMany({
          where: {
            groupId: { in: groupIds },
            isDeleted: false,
            OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
          },
          orderBy: { createdAt: 'desc' },
          take: 400,
          select: {
            id: true,
            groupId: true,
            senderId: true,
            senderName: true,
            type: true,
            content: true,
            mediaName: true,
            isAnnouncement: true,
            createdAt: true,
          },
        }),
        db.groupMember.findMany({
          where: { groupId: { in: groupIds }, lastSeenAt: { gte: onlineWindowStart() } },
          select: { groupId: true, userId: true },
        }),
      ])

      const lastByGroup = new Map<string, (typeof recentMessages)[number]>()
      for (const m of recentMessages) {
        if (!lastByGroup.has(m.groupId)) lastByGroup.set(m.groupId, m)
      }
      const onlineByGroup = new Map<string, number>()
      for (const m of onlineMembers) {
        onlineByGroup.set(m.groupId, (onlineByGroup.get(m.groupId) || 0) + 1)
      }

      // Single aggregate query for all per-group unread counts instead of one
      // COUNT query per membership (N+1).
      const unreadCountMap = new Map<string, number>()
      if (groupIds.length > 0) {
        try {
          const unreadRows = await db.$queryRaw<Array<{ groupId: string; unread: number | bigint }>>(
            Prisma.sql`
              SELECT gm."groupId" AS "groupId", COUNT(*)::int AS "unread"
              FROM "GroupMessage" gm
              JOIN "GroupMember" mem
                ON mem."groupId" = gm."groupId" AND mem."userId" = ${userId}
              WHERE gm."groupId" IN (${Prisma.join(groupIds)})
                AND gm."senderId" <> ${userId}
                AND gm."isDeleted" = false
                AND (gm."expiresAt" IS NULL OR gm."expiresAt" > ${now})
                AND (mem."lastReadAt" IS NULL OR gm."createdAt" > mem."lastReadAt")
              GROUP BY gm."groupId"
            `
          )
          for (const row of unreadRows) {
            unreadCountMap.set(row.groupId, Number(row.unread) || 0)
          }
        } catch (err) {
          console.warn('[groups list] unread aggregate failed:', err)
        }
      }

      const groups = memberships.map((mem) => {
        const last = lastByGroup.get(mem.groupId)
        const lastText = last
          ? last.type === 'SYSTEM'
            ? last.content
            : `${last.senderId === userId ? 'You' : last.senderName}: ${
                last.isAnnouncement
                  ? `📢 ${last.content}`
                  : last.content ||
                    (last.mediaName
                      ? `Shared ${last.mediaName}`
                      : last.type === 'POLL'
                      ? '📊 Poll'
                      : last.type === 'EVENT'
                      ? '📅 Event'
                      : last.type === 'CALL'
                      ? '📞 Group call'
                      : 'Attachment')
              }`
          : 'No messages yet'
        return {
          id: mem.groupId,
          name: mem.group.name,
          description: mem.group.description,
          avatarUrl: mem.group.avatarUrl,
          memberCount: mem.group._count.members,
          lastMessage: lastText,
          lastMessageAt: last?.createdAt || mem.group.updatedAt,
          unreadCount: unreadCountMap.get(mem.groupId) || 0,
          myRole: mem.role,
          isAdmin: mem.role === 'ADMIN',
          notifications: mem.notifications,
          mutedUntil: mem.mutedUntil,
          lastSeenAt: mem.lastSeenAt,
          typing: Boolean(mem.typingUntil && mem.typingUntil.getTime() > now.getTime()),
          onlineCount: onlineByGroup.get(mem.groupId) || 0,
          disappearingSeconds: mem.group.disappearingSeconds,
          requireApproval: mem.group.requireApproval,
          isPrivate: mem.group.isPrivate,
          createdById: mem.group.createdById,
        }
      })

      return NextResponse.json({ groups })
    }

    // ------------------------------------------------------------------
    // Discover public groups (anyone on Mapstar can browse & join)
    // ------------------------------------------------------------------
    if (action === 'discover-public') {
      const q = (searchParams.get('q') || '').trim().slice(0, 100)
      const publicGroups = await db.groupChat.findMany({
        where: {
          isPrivate: false,
          ...(q
            ? {
                OR: [
                  { name: { contains: q, mode: 'insensitive' as const } },
                  { description: { contains: q, mode: 'insensitive' as const } },
                ],
              }
            : {}),
        },
        orderBy: { updatedAt: 'desc' },
        take: 100,
        include: {
          _count: { select: { members: true } },
          members: {
            where: { userId },
            select: { id: true, role: true },
          },
        },
      })
      return NextResponse.json({
        groups: publicGroups.map((g) => ({
          id: g.id,
          name: g.name,
          description: g.description,
          avatarUrl: g.avatarUrl,
          memberCount: g._count.members,
          maxMembers: g.maxMembers,
          requireApproval: g.requireApproval,
          isPrivate: g.isPrivate,
          isMember: g.members.length > 0,
          createdAt: g.createdAt,
          updatedAt: g.updatedAt,
        })),
      })
    }

    // ------------------------------------------------------------------
    // Group detail / member management
    // ------------------------------------------------------------------
    if (action === 'detail') {
      const groupId = searchParams.get('groupId') || ''
      const membership = await requireMembership(groupId, userId)
      await db.groupMember.update({ where: { id: membership.id }, data: { lastSeenAt: now } }).catch(() => {})
      await processDueEventReminders([groupId])
      const detail = await getGroupDetail(groupId, userId, membership)
      if (!detail) throw new GroupApiError('This group no longer exists.', 404)
      return NextResponse.json({ group: detail })
    }

    // ------------------------------------------------------------------
    // Invite link preview (for logged-in users; no message content exposed)
    // ------------------------------------------------------------------
    if (action === 'invite-info') {
      const token = (searchParams.get('token') || '').trim()
      if (!token) throw new GroupApiError('Invite token is required.', 400)
      const invite = await db.groupInvite.findUnique({
        where: { token },
        include: {
          group: { include: { _count: { select: { members: true } } } },
          createdBy: { select: { id: true, fullName: true, email: true } },
        },
      })
      if (!invite) throw new GroupApiError('This invite link is invalid.', 404)
      if (invite.revokedAt) throw new GroupApiError('This invite link has been revoked.', 410)
      if (invite.expiresAt && invite.expiresAt.getTime() <= now.getTime()) {
        throw new GroupApiError('This invite link has expired.', 410)
      }
      if (invite.maxUses !== null && invite.uses >= invite.maxUses) {
        throw new GroupApiError('This invite link has reached its usage limit.', 410)
      }
      const membership = await getMembership(invite.groupId, userId)
      const pending = await db.groupJoinRequest.findUnique({
        where: { groupId_userId: { groupId: invite.groupId, userId } },
        select: { status: true },
      })
      return NextResponse.json({
        invite: {
          token: invite.token,
          expiresAt: invite.expiresAt,
          maxUses: invite.maxUses,
          uses: invite.uses,
          createdByName: invite.createdBy?.fullName || invite.createdBy?.email || 'Mapstar member',
        },
        group: {
          id: invite.group.id,
          name: invite.group.name,
          description: invite.group.description,
          avatarUrl: invite.group.avatarUrl,
          memberCount: invite.group._count.members,
          maxMembers: invite.group.maxMembers,
          requireApproval: invite.group.requireApproval,
          createdAt: invite.group.createdAt,
        },
        alreadyMember: Boolean(membership),
        pendingRequest: pending?.status === 'PENDING',
      })
    }

    throw new GroupApiError('Unknown action.', 404)
  } catch (error) {
    return handleGroupError(error)
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireGroupUser()
    await enforceGroupRateLimit(req, user, 'groups-post', 120)
    const userId = user.id
    const userName = displayName(user)
    const body = await req.json().catch(() => ({}))
    const action = typeof body?.action === 'string' ? body.action : ''

    // ------------------------------------------------------------------
    // CREATE GROUP
    // ------------------------------------------------------------------
    if (action === 'create') {
      const name = cleanText(body.name, 80, 'Group name')
      if (name.length < 2) throw new GroupApiError('Group name must be at least 2 characters.', 400)
      const description = cleanText(body.description, 500, 'Description') || null
      const avatarUrl = safeAvatarUrl(body.avatarUrl)
      const maxMembersRaw = Number(body.maxMembers ?? 256)
      const maxMembers = Number.isFinite(maxMembersRaw) ? Math.min(1024, Math.max(2, Math.floor(maxMembersRaw))) : 256
      const initialIds = Array.isArray(body.memberIds)
        ? Array.from(new Set(body.memberIds.filter((v: any) => typeof v === 'string' && v && v !== userId)))
        : []
      const validUsers = initialIds.length
        ? await db.user.findMany({
            where: { id: { in: initialIds as string[] }, status: { notIn: ['BANNED', 'SUSPENDED'] } },
            select: { id: true },
          })
        : []
      const chosenIds = validUsers.slice(0, maxMembers - 1).map((u) => u.id)

      const isPrivate = booleanOr(body.isPrivate, true)
      const group = await db.groupChat.create({
        data: {
          name,
          description,
          avatarUrl,
          createdById: userId,
          maxMembers,
          isPrivate,
          requireApproval: booleanOr(body.requireApproval, isPrivate),
          allowMemberInvites: booleanOr(body.allowMemberInvites, true),
          allowMemberPolls: booleanOr(body.allowMemberPolls, true),
          allowMemberEvents: booleanOr(body.allowMemberEvents, true),
          allowMemberMedia: booleanOr(body.allowMemberMedia, true),
          allowMemberPins: booleanOr(body.allowMemberPins, false),
          allowMemberCalls: booleanOr(body.allowMemberCalls, true),
          disappearingSeconds: Math.min(
            7776000,
            Math.max(0, Math.floor(Number(body.disappearingSeconds) || 0))
          ),
          members: {
            create: [
              {
                userId,
                role: 'ADMIN',
                lastSeenAt: new Date(),
                lastDeliveredAt: new Date(),
                lastReadAt: new Date(),
              },
              ...chosenIds.map((id) => ({
                userId: id,
                role: 'MEMBER' as const,
                invitedById: userId,
              })),
            ],
          },
          messages: {
            create: {
              senderId: userId,
              senderName: userName,
              senderRole: user.role as any,
              type: 'SYSTEM',
              content: `${userName} created the group${description ? ` — ${description}` : ''}`,
            },
          },
          invites: {
            create: {
              token: crypto.randomBytes(18).toString('base64url'),
              createdById: userId,
              expiresAt: null,
              maxUses: null,
            },
          },
        },
        include: { members: { select: { userId: true } } },
      })

      if (chosenIds.length > 0) {
        await sendGroupNotifications({
          group,
          type: 'INVITE',
          title: `${userName} added you to "${name}"`,
          body: description || 'You are now a member of this group on Mapstar Socials.',
          data: { groupId: group.id },
          actorId: userId,
          actorName: userName,
          recipientIds: chosenIds,
          pushTitle: `You were added to ${name}`,
          pushBody: `${userName} added you to a Mapstar group.`,
        })
      }

      const membership = await getMembership(group.id, userId)
      const detail = await getGroupDetail(group.id, userId, membership!)
      return NextResponse.json({ group: detail })
    }

    // ------------------------------------------------------------------
    // UPDATE GROUP INFO / SETTINGS / PERMISSIONS
    // ------------------------------------------------------------------
    if (action === 'update') {
      const groupId = String(body.groupId || '')
      const membership = await requireMembership(groupId, userId)
      const group = await requireGroup(groupId)
      const prevPerms = await getGroupAdminPerms(groupId)
      const isAdmin = membership.role === 'ADMIN'

      const adminOnlyKeys = [
        'isPrivate',
        'maxMembers',
        'requireApproval',
        'allowMemberInvites',
        'allowMemberPolls',
        'allowMemberEvents',
        'allowMemberMedia',
        'allowMemberPins',
        'allowMemberCalls',
        'allowMemberMessages',
        'allowMemberEdit',
      ]
      const touchesAdminOnly = adminOnlyKeys.some((k) => body[k] !== undefined)
      if (!isAdmin && (touchesAdminOnly || !prevPerms.allowMemberEdit)) {
        throw new GroupApiError('Only group admins can change group settings.', 403)
      }

      const data: any = {}

      if (body.name !== undefined) {
        const name = cleanText(body.name, 80, 'Group name')
        if (name.length < 2) throw new GroupApiError('Group name must be at least 2 characters.', 400)
        data.name = name
      }
      if (body.description !== undefined) {
        const description = cleanText(body.description, 500, 'Description')
        data.description = description || null
      }
      if (body.avatarUrl !== undefined) {
        data.avatarUrl = safeAvatarUrl(body.avatarUrl)
      }
      if (body.isPrivate !== undefined) {
        data.isPrivate = Boolean(body.isPrivate)
      }
      if (body.maxMembers !== undefined) {
        const maxMembers = Math.floor(Number(body.maxMembers))
        if (!Number.isFinite(maxMembers) || maxMembers < 2 || maxMembers > 1024) {
          throw new GroupApiError('Member limit must be between 2 and 1024.', 400)
        }
        const currentCount = await db.groupMember.count({ where: { groupId } })
        if (maxMembers < currentCount) {
          throw new GroupApiError(`You already have ${currentCount} members. Choose a limit of at least ${currentCount}.`, 400)
        }
        data.maxMembers = maxMembers
      }
      const boolFields = [
        'requireApproval',
        'allowMemberInvites',
        'allowMemberPolls',
        'allowMemberEvents',
        'allowMemberMedia',
        'allowMemberPins',
        'allowMemberCalls',
      ]
      for (const field of boolFields) {
        if (typeof body[field] === 'boolean') data[field] = body[field]
      }
      if (body.disappearingSeconds !== undefined) {
        const seconds = Math.floor(Number(body.disappearingSeconds))
        const allowed = [0, 60, 300, 3600, 86400, 604800, 7776000]
        if (!allowed.includes(seconds)) {
          throw new GroupApiError('Invalid disappearing messages duration.', 400)
        }
        data.disappearingSeconds = seconds
      }
      const nextPermPatch: { allowMemberMessages?: boolean; allowMemberEdit?: boolean } = {}
      if (typeof body.allowMemberMessages === 'boolean') nextPermPatch.allowMemberMessages = body.allowMemberMessages
      if (typeof body.allowMemberEdit === 'boolean') nextPermPatch.allowMemberEdit = body.allowMemberEdit
      const hasPermChanges = Object.keys(nextPermPatch).length > 0

      if (Object.keys(data).length === 0 && !hasPermChanges) {
        throw new GroupApiError('No changes were provided.', 400)
      }
      if (Object.keys(data).length > 0) {
        await db.groupChat.update({ where: { id: groupId }, data })
      }
      if (hasPermChanges) {
        await setGroupAdminPerms(groupId, userId, nextPermPatch)
      }

      // Announce meaningful changes in the thread
      const labels: string[] = []
      if (data.name && data.name !== group.name) labels.push(`renamed the group to "${data.name}"`)
      if (data.description !== undefined && data.description !== group.description) labels.push('updated the group description')
      if (data.avatarUrl !== undefined && data.avatarUrl !== group.avatarUrl) labels.push('updated the group photo')
      if (data.isPrivate !== undefined && data.isPrivate !== group.isPrivate) {
        labels.push(data.isPrivate ? 'set group privacy to Private' : 'set group privacy to Public')
      }
      if (
        nextPermPatch.allowMemberMessages !== undefined &&
        nextPermPatch.allowMemberMessages !== prevPerms.allowMemberMessages
      ) {
        labels.push(
          nextPermPatch.allowMemberMessages
            ? 'allowed all members to send messages'
            : 'restricted sending messages to admins only'
        )
      }
      if (
        nextPermPatch.allowMemberEdit !== undefined &&
        nextPermPatch.allowMemberEdit !== prevPerms.allowMemberEdit
      ) {
        labels.push(
          nextPermPatch.allowMemberEdit
            ? 'allowed all members to edit group settings'
            : 'restricted editing group settings to admins only'
        )
      }
      if (data.disappearingSeconds !== undefined && data.disappearingSeconds !== group.disappearingSeconds) {
        labels.push(
          data.disappearingSeconds === 0
            ? 'turned off disappearing messages'
            : `set disappearing messages to ${
                data.disappearingSeconds >= 86400
                  ? `${Math.round(data.disappearingSeconds / 86400)} day(s)`
                  : data.disappearingSeconds >= 3600
                  ? `${Math.round(data.disappearingSeconds / 3600)} hour(s)`
                  : `${Math.round(data.disappearingSeconds / 60)} minute(s)`
              }`
        )
      }
      if (data.requireApproval !== undefined && data.requireApproval !== group.requireApproval) {
        labels.push(data.requireApproval ? 'turned on admin approval for new members' : 'turned off admin approval for new members')
      }
      if (labels.length > 0) {
        await db.groupMessage.create({
          data: systemMessageData(groupId, userId, userName, `${userName} ${labels.join(', ')}.`, user.role),
        })
        await db.groupChat.update({ where: { id: groupId }, data: { updatedAt: new Date() } })
      } else if (Object.keys(data).some((k) => !['description'].includes(k))) {
        await db.groupChat.update({ where: { id: groupId }, data: { updatedAt: new Date() } })
      }

      const freshMembership = await requireMembership(groupId, userId)
      const detail = await getGroupDetail(groupId, userId, freshMembership)
      await pokeGroupDetail(groupId)
      return NextResponse.json({ group: detail })
    }

    // ------------------------------------------------------------------
    // DELETE GROUP (admins)
    // ------------------------------------------------------------------
    if (action === 'delete') {
      const groupId = String(body.groupId || '')
      await requireGroupAdmin(groupId, userId)
      const group = await requireGroup(groupId)
      const members = await db.groupMember.findMany({ where: { groupId }, select: { userId: true } })
      await db.groupChat.delete({ where: { id: groupId } })
      await pushUsersDirectly(
        members.map((m) => m.userId).filter((id) => id !== userId),
        {
          title: `"${group.name}" was deleted`,
          body: `${userName} deleted this group.`,
          url: '/?tab=socials',
          type: 'GROUP_DELETED',
        }
      )
      return NextResponse.json({ success: true, deleted: true })
    }

    // ------------------------------------------------------------------
    // LEAVE GROUP
    // ------------------------------------------------------------------
    if (action === 'leave') {
      const groupId = String(body.groupId || '')
      const membership = await requireMembership(groupId, userId)
      const group = await requireGroup(groupId)
      const memberCount = await db.groupMember.count({ where: { groupId } })
      if (membership.role === 'ADMIN') {
        const adminCount = await db.groupMember.count({ where: { groupId, role: 'ADMIN' } })
        if (adminCount <= 1 && memberCount > 1) {
          throw new GroupApiError(
            'You are the only admin. Promote another member to admin before leaving the group.',
            400
          )
        }
        if (memberCount <= 1) {
          await db.groupChat.delete({ where: { id: groupId } })
          return NextResponse.json({ success: true, left: true, deleted: true })
        }
      }
      await db.groupMember.delete({ where: { id: membership.id } })
      await db.groupMessage
        .create({
          data: systemMessageData(groupId, userId, userName, `${userName} left the group.`, user.role),
        })
        .catch(() => {})
      const admins = await db.groupMember.findMany({
        where: { groupId, role: 'ADMIN' },
        select: { userId: true },
      })
      await sendGroupNotifications({
        group,
        type: 'MEMBER_JOINED',
        title: `${userName} left "${group.name}"`,
        body: 'A member left the group.',
        data: { leftUserId: userId },
        actorId: userId,
        actorName: userName,
        recipientIds: admins.map((a) => a.userId),
        push: false,
      })
      await pokeGroupDetail(groupId)
      return NextResponse.json({ success: true, left: true })
    }

    // ------------------------------------------------------------------
    // ADD MEMBER DIRECTLY (admin)
    // ------------------------------------------------------------------
    if (action === 'add-member') {
      const groupId = String(body.groupId || '')
      const targetUserId = String(body.userId || '')
      await requireGroupAdmin(groupId, userId)
      if (!targetUserId) throw new GroupApiError('Choose a member to add.', 400)
      if (targetUserId === userId) throw new GroupApiError('You are already in this group.', 400)
      const group = await requireGroup(groupId)
      const existing = await getMembership(groupId, targetUserId)
      if (existing) throw new GroupApiError('That person is already a member of this group.', 409)
      const memberCount = await db.groupMember.count({ where: { groupId } })
      if (memberCount >= group.maxMembers) {
        throw new GroupApiError(`This group has reached its member limit (${group.maxMembers}).`, 400)
      }
      const target = await db.user.findUnique({
        where: { id: targetUserId },
        select: { id: true, fullName: true, email: true, status: true },
      })
      if (!target) throw new GroupApiError('That user account could not be found.', 404)
      if (target.status === 'BANNED' || target.status === 'SUSPENDED') {
        throw new GroupApiError('That account is currently restricted and cannot be added.', 400)
      }
      const targetName = displayName(target)
      await db.groupMember.create({
        data: { groupId, userId: targetUserId, role: 'MEMBER', invitedById: userId },
      })
      await db.groupJoinRequest
        .updateMany({
          where: { groupId, userId: targetUserId, status: 'PENDING' },
          data: { status: 'APPROVED', reviewedAt: new Date(), reviewedById: userId },
        })
        .catch(() => {})
      await db.groupMessage.create({
        data: systemMessageData(groupId, userId, userName, `${userName} added ${targetName} to the group.`, user.role),
      })
      await db.groupChat.update({ where: { id: groupId }, data: { updatedAt: new Date() } })
      await sendGroupNotifications({
        group,
        type: 'INVITE',
        title: `${userName} added you to "${group.name}"`,
        body: group.description || 'Open Mapstar Socials to say hello.',
        data: { groupId },
        actorId: userId,
        actorName: userName,
        recipientIds: [targetUserId],
        pushTitle: `You were added to ${group.name}`,
        pushBody: `${userName} added you to a group.`,
      })
      const others = await db.groupMember.findMany({
        where: { groupId, userId: { notIn: [userId, targetUserId] } },
        select: { userId: true },
      })
      await sendGroupNotifications({
        group,
        type: 'MEMBER_JOINED',
        title: `${targetName} joined "${group.name}"`,
        body: `${userName} added ${targetName} to the group.`,
        data: { userId: targetUserId },
        actorId: userId,
        actorName: userName,
        recipientIds: others.map((o) => o.userId),
        push: false,
      })
      const detail = await getGroupDetail(groupId, userId, await requireMembership(groupId, userId))
      return NextResponse.json({ group: detail })
    }

    // ------------------------------------------------------------------
    // TRANSFER GROUP OWNERSHIP
    // ------------------------------------------------------------------
    if (action === 'transfer-ownership') {
      const groupId = String(body.groupId || '')
      const targetUserId = String(body.userId || '')
      await requireGroupAdmin(groupId, userId)
      if (!targetUserId || targetUserId === userId) {
        throw new GroupApiError('Choose another group member to transfer ownership to.', 400)
      }
      const group = await requireGroup(groupId)
      if (group.createdById && group.createdById !== userId) {
        const ownerMembership = await getMembership(groupId, group.createdById)
        if (ownerMembership && ownerMembership.role === 'ADMIN') {
          throw new GroupApiError('Only the current group owner can transfer ownership.', 403)
        }
      }
      const targetMembership = await getMembership(groupId, targetUserId)
      if (!targetMembership) {
        throw new GroupApiError('That person is not a member of this group.', 404)
      }
      const target = await db.user.findUnique({
        where: { id: targetUserId },
        select: { fullName: true, email: true },
      })
      const targetName = target?.fullName || target?.email || 'Member'
      if (targetMembership.role !== 'ADMIN') {
        await db.groupMember.update({ where: { id: targetMembership.id }, data: { role: 'ADMIN' } })
      }
      await db.groupChat.update({
        where: { id: groupId },
        data: { createdById: targetUserId, updatedAt: new Date() },
      })
      await db.groupMessage.create({
        data: systemMessageData(
          groupId,
          userId,
          userName,
          `${userName} transferred group ownership to ${targetName}.`,
          user.role
        ),
      })
      await sendGroupNotifications({
        group,
        type: 'ROLE',
        title: `You are now the owner of "${group.name}"`,
        body: `${userName} transferred ownership of the group to you.`,
        data: { groupId, ownerId: targetUserId },
        actorId: userId,
        actorName: userName,
        recipientIds: [targetUserId],
      })
      await pokeGroupDetail(groupId)
      const detail = await getGroupDetail(groupId, userId, await requireMembership(groupId, userId))
      return NextResponse.json({ group: detail })
    }

    // ------------------------------------------------------------------
    // JOIN PUBLIC GROUP DIRECTLY
    // ------------------------------------------------------------------
    if (action === 'join-public') {
      const groupId = String(body.groupId || '')
      if (!groupId) throw new GroupApiError('Group ID is required.', 400)
      const group = await requireGroup(groupId)
      if (group.isPrivate) {
        throw new GroupApiError('This group is private. You need an invite link to join.', 403)
      }
      const existing = await getMembership(groupId, userId)
      if (existing) {
        const detail = await getGroupDetail(groupId, userId, existing)
        return NextResponse.json({ status: 'MEMBER', group: detail })
      }
      const count = await db.groupMember.count({ where: { groupId } })
      if (count >= group.maxMembers) {
        throw new GroupApiError('This group has reached its member limit.', 400)
      }
      if (group.requireApproval) {
        const request = await db.groupJoinRequest.upsert({
          where: { groupId_userId: { groupId, userId } },
          update: { status: 'PENDING', reviewedAt: null, reviewedById: null },
          create: { groupId, userId, status: 'PENDING' },
        })
        const admins = await db.groupMember.findMany({
          where: { groupId, role: 'ADMIN' },
          select: { userId: true },
        })
        await sendGroupNotifications({
          group,
          type: 'JOIN_REQUEST',
          title: `${userName} requested to join "${group.name}"`,
          body: `${userName} wants to join the public group and is waiting for admin approval.`,
          data: { requestId: request.id, groupId },
          actorId: userId,
          actorName: userName,
          recipientIds: admins.map((a) => a.userId),
          pushTitle: `Join request for ${group.name}`,
          pushBody: `${userName} wants to join the group.`,
        })
        return NextResponse.json({ status: 'PENDING' })
      }
      const membership = await db.groupMember.create({
        data: {
          groupId,
          userId,
          role: 'MEMBER',
          lastSeenAt: new Date(),
          lastDeliveredAt: new Date(),
          lastReadAt: new Date(),
        },
      })
      await db.groupMessage.create({
        data: systemMessageData(groupId, userId, userName, `${userName} joined the public group.`, user.role),
      })
      await db.groupChat.update({ where: { id: groupId }, data: { updatedAt: new Date() } })
      const others = await db.groupMember.findMany({
        where: { groupId, userId: { not: userId } },
        select: { userId: true },
      })
      await sendGroupNotifications({
        group,
        type: 'MEMBER_JOINED',
        title: `${userName} joined "${group.name}"`,
        body: `${userName} joined via the public group directory.`,
        data: { userId },
        actorId: userId,
        actorName: userName,
        recipientIds: others.map((o) => o.userId),
      })
      const detail = await getGroupDetail(groupId, userId, membership)
      return NextResponse.json({ status: 'JOINED', group: detail })
    }

    // ------------------------------------------------------------------
    // REMOVE MEMBER (admin)
    // ------------------------------------------------------------------
    if (action === 'remove-member') {
      const groupId = String(body.groupId || '')
      const targetUserId = String(body.userId || '')
      await requireGroupAdmin(groupId, userId)
      if (!targetUserId || targetUserId === userId) {
        throw new GroupApiError('Use "Leave group" to leave the group yourself.', 400)
      }
      const targetMembership = await getMembership(groupId, targetUserId)
      if (!targetMembership) throw new GroupApiError('That person is not a member of this group.', 404)
      if (targetMembership.role === 'ADMIN') {
        const adminCount = await db.groupMember.count({ where: { groupId, role: 'ADMIN' } })
        if (adminCount <= 1) throw new GroupApiError('You cannot remove the last group admin.', 400)
      }
      const group = await requireGroup(groupId)
      const target = await db.user.findUnique({
        where: { id: targetUserId },
        select: { fullName: true, email: true },
      })
      const targetName = target?.fullName || target?.email || 'Member'
      await db.groupMember.delete({ where: { id: targetMembership.id } })
      await db.groupMessage.create({
        data: systemMessageData(groupId, userId, userName, `${userName} removed ${targetName} from the group.`, user.role),
      })
      await db.groupChat.update({ where: { id: groupId }, data: { updatedAt: new Date() } })
      await pushUsersDirectly([targetUserId], {
        title: `Removed from "${group.name}"`,
        body: `${userName} removed you from the group.`,
        url: '/?tab=socials',
        type: 'GROUP_REMOVED',
      })
      await pokeGroupDetail(groupId, [targetUserId])
      const detail = await getGroupDetail(groupId, userId, await requireMembership(groupId, userId))
      return NextResponse.json({ group: detail })
    }

    // ------------------------------------------------------------------
    // PROMOTE / DEMOTE ADMIN
    // ------------------------------------------------------------------
    if (action === 'set-role') {
      const groupId = String(body.groupId || '')
      const targetUserId = String(body.userId || '')
      const role = body.role === 'ADMIN' ? 'ADMIN' : body.role === 'MEMBER' ? 'MEMBER' : null
      await requireGroupAdmin(groupId, userId)
      if (!targetUserId || !role) throw new GroupApiError('Choose a member and a valid role.', 400)
      const targetMembership = await getMembership(groupId, targetUserId)
      if (!targetMembership) throw new GroupApiError('That person is not a member of this group.', 404)
      if (targetMembership.role === role) {
        return NextResponse.json({ success: true, unchanged: true })
      }
      if (role === 'MEMBER' && targetMembership.role === 'ADMIN') {
        const adminCount = await db.groupMember.count({ where: { groupId, role: 'ADMIN' } })
        if (adminCount <= 1) throw new GroupApiError('A group needs at least one admin.', 400)
      }
      const group = await requireGroup(groupId)
      const target = await db.user.findUnique({
        where: { id: targetUserId },
        select: { fullName: true, email: true },
      })
      const targetName = target?.fullName || target?.email || 'Member'
      await db.groupMember.update({ where: { id: targetMembership.id }, data: { role } })
      await db.groupMessage.create({
        data: systemMessageData(
          groupId,
          userId,
          userName,
          role === 'ADMIN' ? `${targetName} is now a group admin.` : `${targetName} is no longer a group admin.`,
          user.role
        ),
      })
      await db.groupChat.update({ where: { id: groupId }, data: { updatedAt: new Date() } })
      await sendGroupNotifications({
        group,
        type: 'ROLE',
        title: role === 'ADMIN' ? `You are now an admin of "${group.name}"` : `Admin role removed in "${group.name}"`,
        body: `${userName} ${role === 'ADMIN' ? 'promoted you to admin' : 'changed you to a member'}.`,
        data: { groupId, role },
        actorId: userId,
        actorName: userName,
        recipientIds: [targetUserId],
      })
      await pokeGroupDetail(groupId)
      const detail = await getGroupDetail(groupId, userId, await requireMembership(groupId, userId))
      return NextResponse.json({ group: detail })
    }

    // ------------------------------------------------------------------
    // CUSTOM MEMBER LABEL
    // ------------------------------------------------------------------
    if (action === 'set-label') {
      const groupId = String(body.groupId || '')
      const membership = await requireMembership(groupId, userId)
      const targetUserId = body.userId ? String(body.userId) : userId
      if (targetUserId !== userId && membership.role !== 'ADMIN') {
        throw new GroupApiError('Only group admins can change another member’s label.', 403)
      }
      const targetMembership = await getMembership(groupId, targetUserId)
      if (!targetMembership) throw new GroupApiError('That person is not a member of this group.', 404)
      const rawLabel = typeof body.label === 'string' ? body.label.trim() : ''
      const label = rawLabel ? cleanText(rawLabel, 24, 'Label') : null
      await db.groupMember.update({ where: { id: targetMembership.id }, data: { label } })
      await pokeGroupDetail(groupId)
      return NextResponse.json({ success: true, userId: targetUserId, label })
    }

    // ------------------------------------------------------------------
    // INVITE LINKS
    // ------------------------------------------------------------------
    if (action === 'create-invite') {
      const groupId = String(body.groupId || '')
      const membership = await requireMembership(groupId, userId)
      await requireGroup(groupId)
      if (membership.role !== 'ADMIN') {
        throw new GroupApiError('Only group admins can create or change the group invite link.', 403)
      }
      // Keep a single constant group link: revoke any prior active link when admin creates/changes it.
      await db.groupInvite.updateMany({
        where: { groupId, revokedAt: null },
        data: { revokedAt: new Date() },
      })
      const token = crypto.randomBytes(18).toString('base64url')
      const invite = await db.groupInvite.create({
        data: {
          groupId,
          token,
          createdById: userId,
          expiresAt: null,
          maxUses: null,
        },
      })
      return NextResponse.json({
        invite: {
          id: invite.id,
          token: invite.token,
          createdAt: invite.createdAt,
          expiresAt: invite.expiresAt,
          maxUses: invite.maxUses,
          uses: invite.uses,
          createdById: invite.createdById,
          createdByName: userName,
          url: `/?groupInvite=${invite.token}`,
        },
      })
    }

    if (action === 'revoke-invite') {
      const inviteId = String(body.inviteId || '')
      const invite = await db.groupInvite.findUnique({ where: { id: inviteId } })
      if (!invite) throw new GroupApiError('Invite link not found.', 404)
      const membership = await requireMembership(invite.groupId, userId)
      if (membership.role !== 'ADMIN') {
        throw new GroupApiError('Only group admins can revoke the group invite link.', 403)
      }
      await db.groupInvite.update({ where: { id: inviteId }, data: { revokedAt: new Date() } })
      return NextResponse.json({ success: true })
    }

    // ------------------------------------------------------------------
    // JOIN VIA INVITE LINK (approval-aware)
    // ------------------------------------------------------------------
    if (action === 'join') {
      const token = String(body.token || '').trim()
      if (!token) throw new GroupApiError('Invite token is required.', 400)
      const invite = await db.groupInvite.findUnique({
        where: { token },
        include: { group: true },
      })
      if (!invite) throw new GroupApiError('This invite link is invalid.', 404)
      if (invite.revokedAt) throw new GroupApiError('This invite link has been revoked.', 410)
      if (invite.expiresAt && invite.expiresAt.getTime() <= Date.now()) {
        throw new GroupApiError('This invite link has expired.', 410)
      }
      if (invite.maxUses !== null && invite.uses >= invite.maxUses) {
        throw new GroupApiError('This invite link has reached its usage limit.', 410)
      }
      const group = invite.group
      const existing = await getMembership(group.id, userId)
      if (existing) {
        return NextResponse.json({ joined: true, alreadyMember: true, groupId: group.id })
      }
      const memberCount = await db.groupMember.count({ where: { groupId: group.id } })
      if (memberCount >= group.maxMembers) {
        throw new GroupApiError(`This group is full (limit ${group.maxMembers} members).`, 400)
      }

      const existingRequest = await db.groupJoinRequest.findUnique({
        where: { groupId_userId: { groupId: group.id, userId } },
      })

      if (group.requireApproval) {
        if (existingRequest?.status === 'PENDING') {
          return NextResponse.json({ joined: false, pending: true, groupId: group.id })
        }
        const request = await db.groupJoinRequest.upsert({
          where: { groupId_userId: { groupId: group.id, userId } },
          create: {
            groupId: group.id,
            userId,
            status: 'PENDING',
            inviteId: invite.id,
            message: typeof body.message === 'string' ? cleanText(body.message, 200, 'Message') : null,
          },
          update: {
            status: 'PENDING',
            inviteId: invite.id,
            reviewedAt: null,
            reviewedById: null,
            createdAt: new Date(),
          },
        })
        await db.groupInvite.update({ where: { id: invite.id }, data: { uses: { increment: 1 } } })
        const admins = await db.groupMember.findMany({
          where: { groupId: group.id, role: 'ADMIN' },
          select: { userId: true },
        })
        await sendGroupNotifications({
          group,
          type: 'JOIN_REQUEST',
          title: `${userName} requested to join "${group.name}"`,
          body: `${userName} used an invite link and is waiting for admin approval.`,
          data: { requestId: request.id, groupId: group.id },
          actorId: userId,
          actorName: userName,
          recipientIds: admins.map((a) => a.userId),
          pushTitle: `Join request for ${group.name}`,
          pushBody: `${userName} wants to join the group.`,
        })
        return NextResponse.json({ joined: false, pending: true, groupId: group.id })
      }

      await db.$transaction(async (tx) => {
        await tx.groupMember.create({
          data: { groupId: group.id, userId, role: 'MEMBER' },
        })
        await tx.groupInvite.update({ where: { id: invite.id }, data: { uses: { increment: 1 } } })
        if (existingRequest && existingRequest.status !== 'APPROVED') {
          await tx.groupJoinRequest.update({
            where: { id: existingRequest.id },
            data: { status: 'APPROVED', reviewedAt: new Date() },
          })
        }
        await tx.groupMessage.create({
          data: {
            groupId: group.id,
            senderId: userId,
            senderName: userName,
            senderRole: user.role as any,
            type: 'SYSTEM',
            content: `${userName} joined via invite link.`,
          },
        })
        await tx.groupChat.update({ where: { id: group.id }, data: { updatedAt: new Date() } })
      })
      const otherMembers = await db.groupMember.findMany({
        where: { groupId: group.id, userId: { not: userId } },
        select: { userId: true },
      })
      await sendGroupNotifications({
        group,
        type: 'MEMBER_JOINED',
        title: `${userName} joined "${group.name}"`,
        body: `${userName} joined via an invite link.`,
        data: { userId },
        actorId: userId,
        actorName: userName,
        recipientIds: otherMembers.map((m) => m.userId),
      })
      return NextResponse.json({ joined: true, groupId: group.id })
    }

    // ------------------------------------------------------------------
    // APPROVE / REJECT JOIN REQUEST (admin)
    // ------------------------------------------------------------------
    if (action === 'respond-join-request') {
      const requestId = String(body.requestId || '')
      const approve = Boolean(body.approve)
      const request = await db.groupJoinRequest.findUnique({
        where: { id: requestId },
        include: {
          group: true,
          user: { select: { id: true, fullName: true, email: true, status: true } },
        },
      })
      if (!request) throw new GroupApiError('Join request not found.', 404)
      await requireGroupAdmin(request.groupId, userId)
      if (request.status !== 'PENDING') {
        throw new GroupApiError('This join request was already handled.', 409)
      }
      const requesterName = displayName(request.user)
      if (!approve) {
        await db.groupJoinRequest.update({
          where: { id: requestId },
          data: { status: 'REJECTED', reviewedAt: new Date(), reviewedById: userId },
        })
        await pushUsersDirectly([request.userId], {
          title: `Request declined for "${request.group.name}"`,
          body: `${userName} declined your request to join.`,
          url: '/?tab=socials',
          type: 'GROUP_JOIN_REJECTED',
        })
        return NextResponse.json({ success: true, approved: false })
      }
      const group = request.group
      const existing = await getMembership(group.id, request.userId)
      if (!existing) {
        const memberCount = await db.groupMember.count({ where: { groupId: group.id } })
        if (memberCount >= group.maxMembers) {
          throw new GroupApiError(`This group is full (limit ${group.maxMembers}).`, 400)
        }
        if (request.user.status === 'BANNED' || request.user.status === 'SUSPENDED') {
          throw new GroupApiError('This account is currently restricted and cannot join.', 400)
        }
        await db.$transaction(async (tx) => {
          await tx.groupMember.create({
            data: { groupId: group.id, userId: request.userId, role: 'MEMBER', invitedById: userId },
          })
          await tx.groupJoinRequest.update({
            where: { id: requestId },
            data: { status: 'APPROVED', reviewedAt: new Date(), reviewedById: userId },
          })
          await tx.groupMessage.create({
            data: {
              groupId: group.id,
              senderId: userId,
              senderName: userName,
              senderRole: user.role as any,
              type: 'SYSTEM',
              content: `${userName} approved ${requesterName}'s request to join.`,
            },
          })
          await tx.groupChat.update({ where: { id: group.id }, data: { updatedAt: new Date() } })
        })
      } else {
        await db.groupJoinRequest.update({
          where: { id: requestId },
          data: { status: 'APPROVED', reviewedAt: new Date(), reviewedById: userId },
        })
      }
      await sendGroupNotifications({
        group,
        type: 'INVITE',
        title: `Welcome to "${group.name}"`,
        body: `${userName} approved your request to join.`,
        data: { groupId: group.id },
        actorId: userId,
        actorName: userName,
        recipientIds: [request.userId],
        pushTitle: `You joined ${group.name}`,
        pushBody: `${userName} approved your request.`,
      })
      const others = await db.groupMember.findMany({
        where: { groupId: group.id, userId: { notIn: [userId, request.userId] } },
        select: { userId: true },
      })
      await sendGroupNotifications({
        group,
        type: 'MEMBER_JOINED',
        title: `${requesterName} joined "${group.name}"`,
        body: `${requesterName}'s request was approved.`,
        data: { userId: request.userId },
        actorId: userId,
        actorName: userName,
        recipientIds: others.map((o) => o.userId),
        push: false,
      })
      const detail = await getGroupDetail(group.id, userId, await requireMembership(group.id, userId))
      return NextResponse.json({ success: true, approved: true, group: detail })
    }

    // ------------------------------------------------------------------
    // PER-GROUP NOTIFICATION PREFERENCES
    // ------------------------------------------------------------------
    if (action === 'update-prefs') {
      const groupId = String(body.groupId || '')
      const membership = await requireMembership(groupId, userId)
      const data: any = {}
      if (body.notifications !== undefined) {
        if (!['ALL', 'MENTIONS', 'NONE'].includes(body.notifications)) {
          throw new GroupApiError('Invalid notification level.', 400)
        }
        data.notifications = body.notifications
      }
      if (body.mutedHours !== undefined) {
        const hours = Number(body.mutedHours)
        if (!Number.isFinite(hours) || hours < 0 || hours > 24 * 365) {
          throw new GroupApiError('Invalid mute duration.', 400)
        }
        data.mutedUntil = hours === 0 ? null : new Date(Date.now() + hours * 3600 * 1000)
      } else if (body.mutedUntil !== undefined) {
        data.mutedUntil = optionalDate(body.mutedUntil, 'Mute expiry')
      }
      if (Object.keys(data).length === 0) throw new GroupApiError('No preferences provided.', 400)
      await db.groupMember.update({ where: { id: membership.id }, data })
      return NextResponse.json({
        success: true,
        notifications: data.notifications ?? membership.notifications,
        mutedUntil: data.mutedUntil !== undefined ? data.mutedUntil : membership.mutedUntil,
      })
    }

    throw new GroupApiError('Unknown action.', 404)
  } catch (error) {
    return handleGroupError(error)
  }
}
