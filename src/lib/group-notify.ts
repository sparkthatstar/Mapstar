import { db } from '@/lib/db'
import { notifyUsersOutsideApp } from '@/lib/push-service'
import { broadcastGroupPoke, broadcastUserPoke, type GroupPokeKind } from '@/lib/group-realtime'

type PrefMember = {
  userId: string
  notifications: string
  mutedUntil: Date | null
}

function previewText(input: string, max = 140) {
  const clean = input.replace(/\s+/g, ' ').trim()
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean
}

export async function resolveNotifiableMembers(
  groupId: string,
  recipientIds?: string[] | null,
  excludeUserId?: string | null,
  opts?: { allowMentionsOnly?: boolean; requireAll?: boolean }
): Promise<PrefMember[]> {
  const where: any = { groupId }
  if (Array.isArray(recipientIds)) {
    if (recipientIds.length === 0) return []
    where.userId = { in: Array.from(new Set(recipientIds.filter(Boolean))) }
  }
  if (excludeUserId) {
    where.userId = where.userId?.in
      ? { in: where.userId.in.filter((id: string) => id !== excludeUserId) }
      : { not: excludeUserId }
  }
  const members: PrefMember[] = await db.groupMember.findMany({
    where,
    select: { userId: true, notifications: true, mutedUntil: true },
  })
  const now = Date.now()
  return members.filter((m) => {
    if (m.mutedUntil && m.mutedUntil.getTime() > now) return false
    if (m.notifications === 'NONE') return false
    if (opts?.requireAll && m.notifications !== 'ALL') return false
    if (m.notifications === 'MENTIONS' && !opts?.allowMentionsOnly) return false
    return true
  })
}

export interface GroupNotificationInput {
  group: { id: string; name: string }
  type:
    | 'MESSAGE'
    | 'MENTION'
    | 'ANNOUNCEMENT'
    | 'POLL'
    | 'EVENT'
    | 'REMINDER'
    | 'CALL'
    | 'INVITE'
    | 'MEMBER_JOINED'
    | 'JOIN_REQUEST'
    | 'ROLE'
    | 'GROUP_UPDATE'
    | 'REMOVED'
  title: string
  body?: string
  data?: Record<string, any>
  actorId?: string | null
  actorName?: string | null
  recipientIds?: string[] | null
  excludeUserId?: string | null
  aggregate?: boolean
  allowMentionsOnly?: boolean
  requireAll?: boolean
  push?: boolean
  pushTitle?: string
  pushBody?: string
  pushUrl?: string
}

/**
 * Creates in-app notifications for eligible group members (honouring each
 * member's notification level and mute timer) and fans out an outside-the-app
 * push notification to the same eligible recipients.
 */
export async function sendGroupNotifications(input: GroupNotificationInput) {
  try {
    const targets = await resolveNotifiableMembers(
      input.group.id,
      input.recipientIds,
      input.excludeUserId,
      { allowMentionsOnly: input.allowMentionsOnly, requireAll: input.requireAll }
    )
    if (targets.length === 0) return

    // Instant realtime signal (no private content in the payload) before DB writes
    const pokeKind: GroupPokeKind =
      input.type === 'CALL'
        ? 'call'
        : input.type === 'INVITE' ||
          input.type === 'JOIN_REQUEST' ||
          input.type === 'ROLE' ||
          input.type === 'GROUP_UPDATE' ||
          input.type === 'MEMBER_JOINED' ||
          input.type === 'REMOVED'
        ? 'detail'
        : 'messages'
    await broadcastGroupPoke(input.group.id, pokeKind, targets.map((t) => t.userId))

    const body = previewText(input.body || '')
    for (const target of targets) {
      if (input.aggregate) {
        const existing = await db.groupNotification.findFirst({
          where: {
            userId: target.userId,
            groupId: input.group.id,
            type: input.type,
            readAt: null,
          },
          orderBy: { updatedAt: 'desc' },
          select: { id: true },
        })
        if (existing) {
          await db.groupNotification.update({
            where: { id: existing.id },
            data: {
              title: input.title,
              body,
              actorId: input.actorId || null,
              actorName: input.actorName || null,
              data: input.data || undefined,
              count: { increment: 1 },
              updatedAt: new Date(),
            },
          })
        } else {
          await db.groupNotification.create({
            data: {
              userId: target.userId,
              groupId: input.group.id,
              actorId: input.actorId || null,
              actorName: input.actorName || null,
              type: input.type,
              title: input.title,
              body,
              data: input.data || undefined,
            },
          })
        }
      } else {
        await db.groupNotification.create({
          data: {
            userId: target.userId,
            groupId: input.group.id,
            actorId: input.actorId || null,
            actorName: input.actorName || null,
            type: input.type,
            title: input.title,
            body,
            data: input.data || undefined,
          },
        })
      }
    }

    if (input.push !== false) {
      const pushIds = targets.map((t) => t.userId)
      notifyUsersOutsideApp(pushIds, {
        title: input.pushTitle || input.title,
        body: input.pushBody || body || 'Open Mapstar Socials to view.',
        url: input.pushUrl || `/?group=${input.group.id}`,
        tab: 'socials',
        type: input.type,
      }).catch(() => {})
    }
  } catch (err) {
    console.warn('[group-notify] Failed to dispatch notification:', err)
  }
}

export async function notifyNewGroupMessage(params: {
  group: { id: string; name: string }
  sender: { id: string; name: string }
  skipPoke?: boolean
  message: {
    id: string
    type: string
    content: string
    mediaName?: string | null
    mentions?: string[]
    isAnnouncement?: boolean
  }
}) {
  const { group, sender, message } = params
  try {
    const members = await db.groupMember.findMany({
      where: { groupId: group.id, userId: { not: sender.id } },
      select: { userId: true, notifications: true, mutedUntil: true },
    })
    // Deliver the poke before any notification preference filtering so muted
    // members with the conversation open still get the message instantly.
    if (!params.skipPoke) {
      await broadcastGroupPoke(group.id, 'messages', members.map((m) => m.userId))
    }
    if (members.length === 0) return
    const now = Date.now()
    const mentionIds = new Set(message.mentions || [])
    const preview =
      message.content?.trim() ||
      (message.mediaName ? `Shared ${message.mediaName}` : message.type === 'POLL' ? 'New poll' : message.type === 'EVENT' ? 'New event' : 'New message')
    const body = previewText(preview)
    const mentionTargets = members.filter(
      (m) =>
        mentionIds.has(m.userId) &&
        m.notifications !== 'NONE' &&
        !(m.mutedUntil && m.mutedUntil.getTime() > now)
    )
    const regularTargets = members.filter(
      (m) =>
        !mentionIds.has(m.userId) &&
        m.notifications === 'ALL' &&
        !(m.mutedUntil && m.mutedUntil.getTime() > now)
    )
    const pushTargets = members.filter(
      (m) =>
        (mentionIds.has(m.userId) || m.notifications === 'ALL') &&
        m.notifications !== 'NONE' &&
        !(m.mutedUntil && m.mutedUntil.getTime() > now)
    )

    // Mention notifications (aggregated per unread mention thread)
    if (mentionTargets.length > 0) {
      const title = `${sender.name} mentioned you in ${group.name}`
      for (const target of mentionTargets) {
        const existing = await db.groupNotification.findFirst({
          where: { userId: target.userId, groupId: group.id, type: 'MENTION', readAt: null },
          orderBy: { updatedAt: 'desc' },
          select: { id: true },
        })
        if (existing) {
          await db.groupNotification.update({
            where: { id: existing.id },
            data: {
              title,
              body,
              actorId: sender.id,
              actorName: sender.name,
              data: { messageId: message.id },
              count: { increment: 1 },
              updatedAt: new Date(),
            },
          })
        } else {
          await db.groupNotification.create({
            data: {
              userId: target.userId,
              groupId: group.id,
              actorId: sender.id,
              actorName: sender.name,
              type: 'MENTION',
              title,
              body,
              data: { messageId: message.id },
            },
          })
        }
      }
    }

    // Regular message / announcement notifications
    if (regularTargets.length > 0 && message.type !== 'SYSTEM') {
      const isAnnouncement = Boolean(message.isAnnouncement)
      const title = isAnnouncement
        ? `Announcement in ${group.name}`
        : `${sender.name} in ${group.name}`
      for (const target of regularTargets) {
        if (isAnnouncement) {
          await db.groupNotification.create({
            data: {
              userId: target.userId,
              groupId: group.id,
              actorId: sender.id,
              actorName: sender.name,
              type: 'ANNOUNCEMENT',
              title,
              body,
              data: { messageId: message.id },
            },
          })
        } else {
          const existing = await db.groupNotification.findFirst({
            where: { userId: target.userId, groupId: group.id, type: 'MESSAGE', readAt: null },
            orderBy: { updatedAt: 'desc' },
            select: { id: true },
          })
          if (existing) {
            await db.groupNotification.update({
              where: { id: existing.id },
              data: {
                title,
                body,
                actorId: sender.id,
                actorName: sender.name,
                data: { messageId: message.id },
                count: { increment: 1 },
                updatedAt: new Date(),
              },
            })
          } else {
            await db.groupNotification.create({
              data: {
                userId: target.userId,
                groupId: group.id,
                actorId: sender.id,
                actorName: sender.name,
                type: 'MESSAGE',
                title,
                body,
                data: { messageId: message.id },
              },
            })
          }
        }
      }
    }

    if (pushTargets.length > 0) {
      const hasMention = pushTargets.some((m) => mentionIds.has(m.userId))
      const pushTitle = message.isAnnouncement
        ? `📢 ${group.name} announcement`
        : hasMention
        ? `${sender.name} mentioned you in ${group.name}`
        : `${sender.name} · ${group.name}`
      notifyUsersOutsideApp(
        pushTargets.map((m) => m.userId),
        {
          title: pushTitle,
          body,
          url: `/?group=${group.id}`,
          tab: 'socials',
          type: 'GROUP_MESSAGE',
        }
      ).catch(() => {})
    }
  } catch (err) {
    console.warn('[group-notify] Failed to notify message:', err)
  }
}

export async function pushUsersDirectly(
  userIds: string[],
  payload: { title: string; body: string; url?: string; type?: string }
) {
  if (!userIds || userIds.length === 0) return
  try {
    await broadcastUserPoke(userIds)
    await notifyUsersOutsideApp(userIds, {
      title: payload.title,
      body: payload.body,
      url: payload.url,
      tab: 'socials',
      type: payload.type || 'GROUP_NOTIFICATION',
    })
  } catch {}
}
