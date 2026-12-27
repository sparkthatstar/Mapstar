import crypto from 'crypto'
import { Prisma } from '@prisma/client'
import { db } from '@/lib/db'
import { getGroupAdminPerms } from '@/lib/group-admin-perms'

export const groupMessageInclude = {
  sender: {
    select: { id: true, fullName: true, email: true, avatarUrl: true, role: true },
  },
  replyTo: {
    select: {
      id: true,
      senderName: true,
      content: true,
      type: true,
      isDeleted: true,
      mediaName: true,
      mediaMime: true,
      senderId: true,
    },
  },
  reactions: { select: { emoji: true, userId: true } },
  poll: {
    include: {
      votes: { select: { userId: true, optionId: true } },
      createdBy: { select: { id: true, fullName: true, email: true, avatarUrl: true } },
    },
  },
  event: {
    include: {
      rsvps: {
        include: {
          user: {
            select: { id: true, fullName: true, email: true, avatarUrl: true },
          },
        },
      },
      createdBy: { select: { id: true, fullName: true, email: true } },
    },
  },
} satisfies Prisma.GroupMessageInclude

export type GroupMessageWithRelations = Prisma.GroupMessageGetPayload<{
  include: typeof groupMessageInclude
}>

export type ReadStateMember = {
  userId: string
  lastReadAt: Date | null
  lastDeliveredAt: Date | null
}

export function onlineWindowStart() {
  return new Date(Date.now() - 45 * 1000)
}

export function serializeGroupMessage(
  message: GroupMessageWithRelations,
  ctx: { userId: string; members: ReadStateMember[] }
) {
  const { userId, members } = ctx
  const own = message.senderId === userId
  const others = members.filter((m) => m.userId !== message.senderId)
  const deliveredCount = others.filter(
    (m) => m.lastDeliveredAt && m.lastDeliveredAt.getTime() >= message.createdAt.getTime()
  ).length
  const readCount = others.filter(
    (m) => m.lastReadAt && m.lastReadAt.getTime() >= message.createdAt.getTime()
  ).length

  // Reactions grouped by emoji
  const reactionMap = new Map<string, { emoji: string; count: number; userIds: string[]; reactedByMe: boolean }>()
  for (const r of message.reactions || []) {
    const entry = reactionMap.get(r.emoji) || {
      emoji: r.emoji,
      count: 0,
      userIds: [],
      reactedByMe: false,
    }
    entry.count += 1
    entry.userIds.push(r.userId)
    if (r.userId === userId) entry.reactedByMe = true
    reactionMap.set(r.emoji, entry)
  }

  let poll: any = null
  if (message.poll) {
    const rawOptions = Array.isArray(message.poll.options) ? (message.poll.options as any[]) : []
    const options = rawOptions.map((o: any) =>
      typeof o === 'string'
        ? { id: o, text: o }
        : { id: String(o.id ?? o.value ?? ''), text: String(o.text ?? o.label ?? '') }
    )
    const votes = message.poll.votes || []
    const voters = new Set(votes.map((v) => v.userId))
    const now = Date.now()
    poll = {
      id: message.poll.id,
      question: message.poll.question,
      options: options.map((opt) => {
        const optionVotes = votes.filter((v) => v.optionId === opt.id)
        return {
          ...opt,
          votes: optionVotes.length,
          voters: optionVotes.map((v) => v.userId),
        }
      }),
      allowsMultiple: message.poll.allowsMultiple,
      closesAt: message.poll.closesAt,
      closedAt: message.poll.closedAt,
      closed:
        Boolean(message.poll.closedAt) ||
        (message.poll.closesAt ? message.poll.closesAt.getTime() <= now : false),
      totalVotes: voters.size,
      myVotes: votes.filter((v) => v.userId === userId).map((v) => v.optionId),
      createdById: message.poll.createdById,
      createdByName:
        message.poll.createdBy?.fullName || message.poll.createdBy?.email || 'Group member',
    }
  }

  let event: any = null
  if (message.event) {
    const rsvps = message.event.rsvps || []
    const counts = { GOING: 0, MAYBE: 0, NOT_GOING: 0 } as Record<string, number>
    for (const r of rsvps) counts[r.status] = (counts[r.status] || 0) + 1
    event = {
      id: message.event.id,
      title: message.event.title,
      description: message.event.description,
      location: message.event.location,
      startsAt: message.event.startsAt,
      endsAt: message.event.endsAt,
      reminderMinutes: message.event.reminderMinutes,
      reminderSentAt: message.event.reminderSentAt,
      createdById: message.event.createdById,
      counts,
      checkedInCount: rsvps.filter((r) => Boolean(r.checkedInAt)).length,
      myRsvp: rsvps.find((r) => r.userId === userId)?.status || null,
      myCheckedIn: Boolean(rsvps.find((r) => r.userId === userId)?.checkedInAt),
      rsvps: rsvps.map((r) => ({
        userId: r.userId,
        name: (r.user?.fullName || r.user?.email || 'Member').trim(),
        avatarUrl: r.user?.avatarUrl || null,
        status: r.status,
        checkedIn: Boolean(r.checkedInAt),
        checkedInAt: r.checkedInAt,
      })),
    }
  }

  const deleted = message.isDeleted
  return {
    id: message.id,
    groupId: message.groupId,
    senderId: message.senderId,
    senderName: message.senderName,
    senderRole: message.senderRole,
    senderAvatarUrl: message.sender?.avatarUrl || null,
    type: message.type,
    content: deleted ? '' : message.content,
    mediaUrl: deleted ? null : message.mediaUrl,
    mediaMime: deleted ? null : message.mediaMime,
    mediaName: deleted ? null : message.mediaName,
    mediaSize: deleted ? null : message.mediaSize,
    durationSec: message.durationSec,
    replyToId: message.replyToId,
    replyTo: message.replyTo
      ? {
          id: message.replyTo.id,
          senderId: message.replyTo.senderId,
          senderName: message.replyTo.senderName,
          content: message.replyTo.isDeleted ? '' : message.replyTo.content,
          type: message.replyTo.type,
          mediaName: message.replyTo.mediaName,
          mediaMime: message.replyTo.mediaMime,
          isDeleted: message.replyTo.isDeleted,
        }
      : null,
    forwardedFrom: message.forwardedFrom,
    mentions: message.mentions || [],
    isDeleted: deleted,
    editedAt: message.editedAt,
    pinnedAt: message.pinnedAt,
    pinnedById: message.pinnedById,
    isAnnouncement: message.isAnnouncement,
    metadata: message.metadata || null,
    expiresAt: message.expiresAt,
    createdAt: message.createdAt,
    updatedAt: message.updatedAt,
    reactions: Array.from(reactionMap.values()),
    poll,
    event,
    own,
    deliveredCount,
    readCount,
    totalOthers: others.length,
    delivered: deliveredCount >= others.length && others.length > 0,
    readByAll: readCount >= others.length && others.length > 0,
  }
}

export async function getGroupMembers(groupId: string) {
  return db.groupMember.findMany({
    where: { groupId },
    select: {
      userId: true,
      lastReadAt: true,
      lastDeliveredAt: true,
      lastSeenAt: true,
      typingUntil: true,
    },
  })
}

export async function getGroupDetail(groupId: string, userId: string, membership: { role: string; label?: string | null; notifications?: string; mutedUntil?: Date | null; lastReadAt?: Date | null }) {
  const [group, adminPerms] = await Promise.all([
    db.groupChat.findUnique({
      where: { id: groupId },
      include: {
        members: {
          include: {
            user: {
              select: { id: true, fullName: true, email: true, phone: true, avatarUrl: true, role: true, status: true },
            },
          },
          orderBy: [{ role: 'asc' }, { joinedAt: 'asc' }],
        },
        joinRequests: {
          where: { status: 'PENDING' },
          orderBy: { createdAt: 'desc' },
          include: {
            user: { select: { id: true, fullName: true, email: true, avatarUrl: true, role: true } },
          },
        },
        invites: {
          where: { revokedAt: null },
          orderBy: { createdAt: 'desc' },
          include: {
            createdBy: { select: { id: true, fullName: true, email: true } },
          },
        },
        _count: { select: { members: true } },
      },
    }),
    getGroupAdminPerms(groupId),
  ])
  if (!group) return null
  const isAdmin = membership.role === 'ADMIN'
  const onlineThreshold = onlineWindowStart().getTime()
  const now = Date.now()

  // Only expose active (non-revoked) invites that are still usable to admins.
  let invites = isAdmin
    ? group.invites
        .filter((inv) => {
          if (inv.expiresAt && inv.expiresAt.getTime() <= now) return false
          if (inv.maxUses !== null && inv.uses >= inv.maxUses) return false
          return true
        })
        .map((inv) => ({
          id: inv.id,
          token: inv.token,
          createdAt: inv.createdAt,
          expiresAt: inv.expiresAt,
          maxUses: inv.maxUses,
          uses: inv.uses,
          revokedAt: inv.revokedAt,
          createdById: inv.createdById,
          createdByName: inv.createdBy?.fullName || inv.createdBy?.email || 'Admin',
          url: `/?groupInvite=${inv.token}`,
        }))
    : []

  // Ensure every group has a constant invite link by default (unless an admin explicitly revoked it).
  if (isAdmin && invites.length === 0) {
    const totalInvites = await db.groupInvite.count({ where: { groupId } })
    if (totalInvites === 0) {
      const created = await db.groupInvite.create({
        data: {
          groupId,
          token: crypto.randomBytes(18).toString('base64url'),
          createdById: userId,
          expiresAt: null,
          maxUses: null,
        },
        include: {
          createdBy: { select: { id: true, fullName: true, email: true } },
        },
      })
      invites = [
        {
          id: created.id,
          token: created.token,
          createdAt: created.createdAt,
          expiresAt: created.expiresAt,
          maxUses: created.maxUses,
          uses: created.uses,
          revokedAt: created.revokedAt,
          createdById: created.createdById,
          createdByName: created.createdBy?.fullName || created.createdBy?.email || 'Admin',
          url: `/?groupInvite=${created.token}`,
        },
      ]
    }
  }

  return {
    id: group.id,
    name: group.name,
    description: group.description,
    avatarUrl: group.avatarUrl,
    createdById: group.createdById,
    createdAt: group.createdAt,
    updatedAt: group.updatedAt,
    maxMembers: group.maxMembers,
    memberCount: group._count.members,
    requireApproval: group.requireApproval,
    isPrivate: group.isPrivate,
    allowMemberInvites: group.allowMemberInvites,
    allowMemberPolls: group.allowMemberPolls,
    allowMemberEvents: group.allowMemberEvents,
    allowMemberMedia: group.allowMemberMedia,
    allowMemberPins: group.allowMemberPins,
    allowMemberCalls: group.allowMemberCalls,
    allowMemberMessages: adminPerms.allowMemberMessages,
    allowMemberEdit: adminPerms.allowMemberEdit,
    disappearingSeconds: group.disappearingSeconds,
    myRole: membership.role,
    myLabel: membership.label || null,
    myNotifications: membership.notifications || 'ALL',
    myMutedUntil: membership.mutedUntil || null,
    myLastReadAt: membership.lastReadAt || null,
    isAdmin,
    members: group.members.map((m) => ({
      id: m.id,
      userId: m.userId,
      name: (m.user?.fullName || m.user?.email || 'Mapstar user').trim(),
      email: m.user?.email || null,
      avatarUrl: m.user?.avatarUrl || null,
      platformRole: m.user?.role || 'MEMBER',
      role: m.role,
      label: m.label || null,
      joinedAt: m.joinedAt,
      online: Boolean(m.lastSeenAt && m.lastSeenAt.getTime() >= onlineThreshold),
      lastSeenAt: m.lastSeenAt,
      typing: Boolean(m.typingUntil && m.typingUntil.getTime() > now),
      isMe: m.userId === userId,
    })),
    pendingRequests: isAdmin
      ? group.joinRequests.map((r) => ({
          id: r.id,
          userId: r.userId,
          name: (r.user?.fullName || r.user?.email || 'Mapstar user').trim(),
          email: r.user?.email || null,
          avatarUrl: r.user?.avatarUrl || null,
          message: r.message || null,
          createdAt: r.createdAt,
        }))
      : [],
    invites,
  }
}
