import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import {
  GroupApiError,
  cleanText,
  displayName,
  enforceGroupRateLimit,
  handleGroupError,
  optionalDate,
  requireGroup,
  requireGroupUser,
  requireMembership,
} from '@/lib/group-auth'
import {
  getGroupMembers,
  groupMessageInclude,
  serializeGroupMessage,
} from '@/lib/group-serializers'
import { broadcastGroupPoke } from '@/lib/group-realtime'
import { sendGroupNotifications } from '@/lib/group-notify'
import { processDueEventReminders } from '@/lib/group-reminders'

export const dynamic = 'force-dynamic'

const RSVP_STATUSES = new Set(['GOING', 'MAYBE', 'NOT_GOING'])

function parseReminder(value: unknown): number {
  if (value === undefined || value === null || value === '') return 15
  const mins = Math.floor(Number(value))
  if (!Number.isFinite(mins) || mins < 0 || mins > 7 * 24 * 60) {
    throw new GroupApiError('Reminder must be between 0 and 10080 minutes before the event.', 400)
  }
  return mins
}

function formatWhen(date: Date) {
  return date.toLocaleString('en-NG', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

async function serializeEventMessage(messageId: string, groupId: string, userId: string) {
  const message = await db.groupMessage.findUnique({
    where: { id: messageId },
    include: groupMessageInclude,
  })
  if (!message) return null
  const members = await getGroupMembers(groupId)
  return serializeGroupMessage(message, { userId, members })
}

export async function GET(req: NextRequest) {
  try {
    const user = await requireGroupUser()
    await enforceGroupRateLimit(req, user, 'group-events-get', 240)
    const { searchParams } = new URL(req.url)
    const groupId = searchParams.get('groupId') || ''
    await requireMembership(groupId, user.id)
    await processDueEventReminders([groupId])
    const now = Date.now()

    const events = await db.groupEvent.findMany({
      where: { groupId },
      orderBy: { startsAt: 'asc' },
      include: {
        rsvps: {
          include: { user: { select: { id: true, fullName: true, email: true, avatarUrl: true } } },
        },
        message: { select: { id: true, isDeleted: true, expiresAt: true } },
      },
    })

    const data = events
      .filter((ev) => !ev.message || (!ev.message.isDeleted && (!ev.message.expiresAt || ev.message.expiresAt.getTime() > now)))
      .map((ev) => {
        const counts = { GOING: 0, MAYBE: 0, NOT_GOING: 0 } as Record<string, number>
        for (const r of ev.rsvps) counts[r.status] = (counts[r.status] || 0) + 1
        const mine = ev.rsvps.find((r) => r.userId === user.id)
        return {
          id: ev.id,
          messageId: ev.messageId,
          groupId: ev.groupId,
          title: ev.title,
          description: ev.description,
          location: ev.location,
          startsAt: ev.startsAt,
          endsAt: ev.endsAt,
          reminderMinutes: ev.reminderMinutes,
          reminderSentAt: ev.reminderSentAt,
          createdById: ev.createdById,
          counts,
          checkedInCount: ev.rsvps.filter((r) => Boolean(r.checkedInAt)).length,
          myRsvp: mine?.status || null,
          myCheckedIn: Boolean(mine?.checkedInAt),
          rsvps: ev.rsvps.map((r) => ({
            userId: r.userId,
            name: (r.user?.fullName || r.user?.email || 'Member').trim(),
            avatarUrl: r.user?.avatarUrl || null,
            status: r.status,
            checkedIn: Boolean(r.checkedInAt),
            checkedInAt: r.checkedInAt,
          })),
        }
      })

    return NextResponse.json({
      upcoming: data.filter((e) => new Date(e.startsAt).getTime() >= now),
      past: data.filter((e) => new Date(e.startsAt).getTime() < now).reverse(),
    })
  } catch (error) {
    return handleGroupError(error)
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireGroupUser()
    await enforceGroupRateLimit(req, user, 'group-events-post', 60)
    const userId = user.id
    const userName = displayName(user)
    const body = await req.json().catch(() => ({}))
    const action = typeof body?.action === 'string' ? body.action : ''
    const groupId = String(body?.groupId || '')
    const membership = await requireMembership(groupId, userId)
    const group = await requireGroup(groupId)
    const now = new Date()

    // ------------------------------------------------------------------
    // CREATE EVENT
    // ------------------------------------------------------------------
    if (action === 'create') {
      if (membership.role !== 'ADMIN' && !group.allowMemberEvents) {
        throw new GroupApiError('Only group admins can create events in this group.', 403)
      }
      const title = cleanText(body.title, 140, 'Event title')
      if (title.length < 2) throw new GroupApiError('Write an event title.', 400)
      const description = cleanText(body.description, 1000, 'Event description') || null
      const location = cleanText(body.location, 180, 'Location') || null
      const startsAt = optionalDate(body.startsAt, 'Start time')
      if (!startsAt) throw new GroupApiError('Choose when the event starts.', 400)
      const endsAt = optionalDate(body.endsAt, 'End time')
      if (endsAt && endsAt.getTime() <= startsAt.getTime()) {
        throw new GroupApiError('End time must be after the start time.', 400)
      }
      const reminderMinutes = parseReminder(body.reminderMinutes)
      const expiresAt = group.disappearingSeconds > 0 ? new Date(now.getTime() + group.disappearingSeconds * 1000) : null

      const message = await db.groupMessage.create({
        data: {
          groupId,
          senderId: userId,
          senderName: userName,
          senderRole: user.role as any,
          type: 'EVENT',
          content: title,
          expiresAt,
          event: {
            create: {
              groupId,
              createdById: userId,
              title,
              description,
              location,
              startsAt,
              endsAt,
              reminderMinutes,
            },
          },
        },
        include: groupMessageInclude,
      })

      await Promise.all([
        db.groupChat.update({ where: { id: groupId }, data: { updatedAt: now } }),
        db.groupMember.update({
          where: { id: membership.id },
          data: { lastReadAt: now, lastDeliveredAt: now, typingUntil: null },
        }),
      ])

      await sendGroupNotifications({
        group: { id: group.id, name: group.name },
        type: 'EVENT',
        title: `📅 New event in ${group.name}: ${title}`,
        body: `${formatWhen(startsAt)}${location ? ` · ${location}` : ''}`,
        data: { groupId, messageId: message.id, eventId: message.event?.id },
        actorId: userId,
        actorName: userName,
        excludeUserId: userId,
        pushTitle: `📅 ${title}`,
        pushBody: `${group.name} · ${formatWhen(startsAt)}`,
        pushUrl: `/?group=${groupId}&message=${message.id}`,
      })

      await broadcastGroupPoke(groupId, 'messages')
      const members = await getGroupMembers(groupId)
      return NextResponse.json({
        message: serializeGroupMessage(message, { userId, members }),
      })
    }

    // ------------------------------------------------------------------
    // UPDATE EVENT
    // ------------------------------------------------------------------
    if (action === 'update') {
      const eventId = String(body.eventId || '')
      const event = await db.groupEvent.findFirst({ where: { id: eventId, groupId } })
      if (!event) throw new GroupApiError('Event not found.', 404)
      if (event.createdById !== userId && membership.role !== 'ADMIN') {
        throw new GroupApiError('Only the event creator or a group admin can edit this event.', 403)
      }
      const data: any = {}
      if (body.title !== undefined) {
        const title = cleanText(body.title, 140, 'Event title')
        if (title.length < 2) throw new GroupApiError('Write an event title.', 400)
        data.title = title
      }
      if (body.description !== undefined) data.description = cleanText(body.description, 1000, 'Description') || null
      if (body.location !== undefined) data.location = cleanText(body.location, 180, 'Location') || null
      const startsAt = body.startsAt !== undefined ? optionalDate(body.startsAt, 'Start time') : event.startsAt
      if (!startsAt) throw new GroupApiError('Choose when the event starts.', 400)
      let endsAt = body.endsAt !== undefined ? optionalDate(body.endsAt, 'End time') : event.endsAt
      if (endsAt && endsAt.getTime() <= startsAt.getTime()) {
        throw new GroupApiError('End time must be after the start time.', 400)
      }
      if (body.startsAt !== undefined && startsAt.getTime() !== event.startsAt.getTime()) {
        data.startsAt = startsAt
        data.reminderSentAt = null
      }
      if (body.endsAt !== undefined) data.endsAt = endsAt
      if (body.reminderMinutes !== undefined) data.reminderMinutes = parseReminder(body.reminderMinutes)
      if (Object.keys(data).length === 0) throw new GroupApiError('No changes were provided.', 400)

      await db.groupEvent.update({ where: { id: event.id }, data })
      if (data.title && event.messageId) {
        await db.groupMessage.update({
          where: { id: event.messageId },
          data: { content: data.title, updatedAt: new Date() },
        })
      } else if (event.messageId) {
        await db.groupMessage.update({ where: { id: event.messageId }, data: { updatedAt: new Date() } })
      }
      const message = event.messageId ? await serializeEventMessage(event.messageId, groupId, userId) : null
      await broadcastGroupPoke(groupId, 'messages')
      return NextResponse.json({ success: true, message })
    }

    // ------------------------------------------------------------------
    // RSVP
    // ------------------------------------------------------------------
    if (action === 'rsvp') {
      const eventId = String(body.eventId || '')
      const status = String(body.status || '').toUpperCase()
      if (!RSVP_STATUSES.has(status)) throw new GroupApiError('Choose Going, Maybe or Not going.', 400)
      const event = await db.groupEvent.findFirst({ where: { id: eventId, groupId } })
      if (!event) throw new GroupApiError('Event not found.', 404)

      const existing = await db.groupEventRsvp.findUnique({
        where: { eventId_userId: { eventId: event.id, userId } },
      })
      if (existing) {
        await db.groupEventRsvp.update({
          where: { id: existing.id },
          data: {
            status: status as any,
            ...(status === 'NOT_GOING' ? { checkedInAt: null } : {}),
          },
        })
      } else {
        await db.groupEventRsvp.create({
          data: { eventId: event.id, userId, status: status as any },
        })
      }
      if (event.messageId) {
        await db.groupMessage.update({ where: { id: event.messageId }, data: { updatedAt: new Date() } })
      }
      const message = event.messageId ? await serializeEventMessage(event.messageId, groupId, userId) : null
      await broadcastGroupPoke(groupId, 'messages')
      return NextResponse.json({ success: true, rsvp: status, message })
    }

    // ------------------------------------------------------------------
    // ATTENDANCE CHECK-IN
    // ------------------------------------------------------------------
    if (action === 'checkin') {
      const eventId = String(body.eventId || '')
      const targetUserId = body.userId ? String(body.userId) : userId
      const checkedIn = body.checkedIn !== false
      const event = await db.groupEvent.findFirst({ where: { id: eventId, groupId } })
      if (!event) throw new GroupApiError('Event not found.', 404)
      if (targetUserId !== userId && membership.role !== 'ADMIN') {
        throw new GroupApiError('Only group admins can update attendance for other members.', 403)
      }
      const targetMembership = await requireMembership(groupId, targetUserId).catch(() => null)
      if (!targetMembership) throw new GroupApiError('That person is not a member of this group.', 404)
      const existing = await db.groupEventRsvp.findUnique({
        where: { eventId_userId: { eventId: event.id, userId: targetUserId } },
      })
      if (!checkedIn && !existing) {
        return NextResponse.json({ success: true, message: event.messageId ? await serializeEventMessage(event.messageId, groupId, userId) : null })
      }
      if (existing) {
        await db.groupEventRsvp.update({
          where: { id: existing.id },
          data: {
            checkedInAt: checkedIn ? new Date() : null,
            checkedInById: checkedIn ? userId : null,
            status: existing.status === 'NOT_GOING' ? 'GOING' : existing.status,
          },
        })
      } else {
        await db.groupEventRsvp.create({
          data: {
            eventId: event.id,
            userId: targetUserId,
            status: 'GOING',
            checkedInAt: new Date(),
            checkedInById: userId,
          },
        })
      }
      if (event.messageId) {
        await db.groupMessage.update({ where: { id: event.messageId }, data: { updatedAt: new Date() } })
      }
      const message = event.messageId ? await serializeEventMessage(event.messageId, groupId, userId) : null
      await broadcastGroupPoke(groupId, 'messages')
      return NextResponse.json({ success: true, message })
    }

    // ------------------------------------------------------------------
    // DELETE EVENT
    // ------------------------------------------------------------------
    if (action === 'delete') {
      const eventId = String(body.eventId || '')
      const event = await db.groupEvent.findFirst({ where: { id: eventId, groupId } })
      if (!event) throw new GroupApiError('Event not found.', 404)
      if (event.createdById !== userId && membership.role !== 'ADMIN') {
        throw new GroupApiError('Only the event creator or a group admin can delete this event.', 403)
      }
      await db.$transaction(async (tx) => {
        await tx.groupEvent.delete({ where: { id: event.id } })
        if (event.messageId) {
          await tx.groupMessage.update({
            where: { id: event.messageId },
            data: {
              isDeleted: true,
              content: '',
              pinnedAt: null,
              pinnedById: null,
              isAnnouncement: false,
              mentions: [],
            },
          })
          await tx.groupChat.update({ where: { id: groupId }, data: { updatedAt: new Date() } })
        }
      })
      await broadcastGroupPoke(groupId, 'messages')
      return NextResponse.json({ success: true, deleted: true })
    }

    throw new GroupApiError('Unknown action.', 404)
  } catch (error) {
    return handleGroupError(error)
  }
}
