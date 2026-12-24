import crypto from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import {
  GroupApiError,
  displayName,
  enforceGroupRateLimit,
  handleGroupError,
  requireGroup,
  requireGroupUser,
  requireMembership,
} from '@/lib/group-auth'
import {
  getGroupMembers,
  groupMessageInclude,
  serializeGroupMessage,
} from '@/lib/group-serializers'
import { sendGroupNotifications } from '@/lib/group-notify'

export const dynamic = 'force-dynamic'

const LIVE_WINDOW_MS = 75 * 1000
const CALL_MAX_AGE_MS = 6 * 60 * 60 * 1000

const callInclude = {
  createdBy: { select: { id: true, fullName: true, email: true } },
  participants: {
    include: { user: { select: { id: true, fullName: true, email: true, avatarUrl: true } } },
    orderBy: { joinedAt: 'asc' as const },
  },
}

type CallWithRelations = Awaited<ReturnType<typeof loadCall>>

async function loadCall(callId: string) {
  return db.groupCall.findUnique({ where: { id: callId }, include: callInclude })
}

function serializeCall(call: NonNullable<CallWithRelations>, now = Date.now()) {
  const live = call.participants.filter(
    (p) => !p.leftAt && p.lastSeenAt.getTime() >= now - LIVE_WINDOW_MS
  )
  return {
    id: call.id,
    groupId: call.groupId,
    kind: call.kind,
    roomName: call.roomName,
    roomUrl: `https://meet.jit.si/${call.roomName}`,
    status: call.status,
    createdAt: call.createdAt,
    endedAt: call.endedAt,
    createdById: call.createdById,
    createdByName: (call.createdBy?.fullName || call.createdBy?.email || 'Group admin').trim(),
    participants: live.map((p) => ({
      userId: p.userId,
      name: (p.user?.fullName || p.user?.email || 'Member').trim(),
      avatarUrl: p.user?.avatarUrl || null,
      joinedAt: p.joinedAt,
      lastSeenAt: p.lastSeenAt,
    })),
    participantCount: live.length,
    allParticipants: call.participants.map((p) => ({
      userId: p.userId,
      name: (p.user?.fullName || p.user?.email || 'Member').trim(),
      joinedAt: p.joinedAt,
      leftAt: p.leftAt,
    })),
  }
}

async function findActiveCall(groupId: string) {
  const now = Date.now()
  const call = await db.groupCall.findFirst({
    where: { groupId, status: 'ACTIVE' },
    orderBy: { createdAt: 'desc' },
    include: callInclude,
  })
  if (!call) return null
  const isStale = now - call.createdAt.getTime() > CALL_MAX_AGE_MS
  const serialized = serializeCall(call, now)
  const noOneLiveLongEnough =
    serialized.participantCount === 0 && now - call.createdAt.getTime() > 3 * 60 * 1000
  if (isStale || noOneLiveLongEnough) {
    await db.groupCall
      .update({ where: { id: call.id }, data: { status: 'ENDED', endedAt: new Date() } })
      .catch(() => {})
    await db.groupCallParticipant
      .updateMany({ where: { callId: call.id, leftAt: null }, data: { leftAt: new Date() } })
      .catch(() => {})
    return null
  }
  return { call, serialized }
}

function buildRoomName(groupId: string) {
  const suffix = crypto.randomBytes(5).toString('hex')
  const safeGroup = groupId.replace(/[^a-zA-Z0-9]/g, '').slice(-8).toLowerCase() || 'room'
  return `mapstar-grp-${safeGroup}-${suffix}`
}

export async function GET(req: NextRequest) {
  try {
    const user = await requireGroupUser()
    await enforceGroupRateLimit(req, user, 'group-calls-get', 240)
    const { searchParams } = new URL(req.url)
    const action = searchParams.get('action') || 'active'
    const groupId = searchParams.get('groupId') || ''
    await requireMembership(groupId, user.id)

    if (action === 'active') {
      const requestedCallId = searchParams.get('callId')
      if (requestedCallId) {
        const call = await db.groupCall.findFirst({
          where: { id: requestedCallId, groupId },
          include: callInclude,
        })
        if (!call) throw new GroupApiError('Call not found.', 404)
        if (call.status !== 'ACTIVE') {
          return NextResponse.json({ call: null, ended: true })
        }
        const now = Date.now()
        if (now - call.createdAt.getTime() > CALL_MAX_AGE_MS) {
          await db.groupCall.update({ where: { id: call.id }, data: { status: 'ENDED', endedAt: new Date() } })
          return NextResponse.json({ call: null, ended: true })
        }
        return NextResponse.json({ call: serializeCall(call, now) })
      }
      const active = await findActiveCall(groupId)
      return NextResponse.json({ call: active?.serialized || null })
    }

    if (action === 'history') {
      const calls = await db.groupCall.findMany({
        where: { groupId },
        orderBy: { createdAt: 'desc' },
        take: 30,
        include: callInclude,
      })
      return NextResponse.json({ calls: calls.map((c) => serializeCall(c)) })
    }

    throw new GroupApiError('Unknown action.', 404)
  } catch (error) {
    return handleGroupError(error)
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireGroupUser()
    await enforceGroupRateLimit(req, user, 'group-calls-post', 60)
    const userId = user.id
    const userName = displayName(user)
    const body = await req.json().catch(() => ({}))
    const action = typeof body?.action === 'string' ? body.action : ''
    const groupId = String(body?.groupId || '')
    const membership = await requireMembership(groupId, userId)
    const group = await requireGroup(groupId)
    const now = new Date()

    // ------------------------------------------------------------------
    // START CALL
    // ------------------------------------------------------------------
    if (action === 'start') {
      if (membership.role !== 'ADMIN' && !group.allowMemberCalls) {
        throw new GroupApiError('Only group admins can start calls in this group.', 403)
      }
      const kind = String(body.kind || 'VOICE').toUpperCase() === 'VIDEO' ? 'VIDEO' : 'VOICE'

      // End any old active call for this group first.
      const existingActive = await db.groupCall.findFirst({
        where: { groupId, status: 'ACTIVE' },
        orderBy: { createdAt: 'desc' },
        include: callInclude,
      })
      if (existingActive) {
        const live = serializeCall(existingActive)
        // If someone is still live in an existing active call, return it so
        // members join the same room instead of spawning duplicate calls.
        if (live.participantCount > 0 && existingActive.kind === kind) {
          return NextResponse.json({ call: live, existing: true })
        }
        await db.groupCall.update({
          where: { id: existingActive.id },
          data: { status: 'ENDED', endedAt: now },
        })
        await db.groupCallParticipant.updateMany({
          where: { callId: existingActive.id, leftAt: null },
          data: { leftAt: now },
        })
      }

      let roomName = buildRoomName(groupId)
      let call: any = null
      for (let attempt = 0; attempt < 4 && !call; attempt++) {
        try {
          call = await db.groupCall.create({
            data: {
              groupId,
              createdById: userId,
              kind,
              roomName,
              status: 'ACTIVE',
              participants: {
                create: { userId, joinedAt: now, lastSeenAt: now },
              },
            },
            include: callInclude,
          })
        } catch (err: any) {
          if (err?.code === 'P2002') {
            roomName = buildRoomName(groupId)
            continue
          }
          throw err
        }
      }
      if (!call) throw new GroupApiError('Could not create the call room. Please try again.', 500)

      const label = kind === 'VIDEO' ? 'video' : 'voice'
      const roomUrl = `https://meet.jit.si/${call.roomName}`
      const message = await db.groupMessage.create({
        data: {
          groupId,
          senderId: userId,
          senderName: userName,
          senderRole: user.role as any,
          type: 'CALL',
          content: `${userName} started a group ${label} call`,
          metadata: {
            callId: call.id,
            callKind: kind,
            roomName: call.roomName,
            roomUrl,
            status: 'ACTIVE',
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
        type: 'CALL',
        title: `📞 ${userName} started a group ${label} call in ${group.name}`,
        body: 'Tap to join the call room.',
        data: { groupId, callId: call.id, roomName: call.roomName, messageId: message.id },
        actorId: userId,
        actorName: userName,
        excludeUserId: userId,
        pushTitle: `📞 ${userName} is calling ${group.name}`,
        pushBody: `Group ${label} call started · Tap to join`,
        pushUrl: `/?group=${groupId}&groupCall=${call.id}`,
      })

      const members = await getGroupMembers(groupId)
      return NextResponse.json({
        call: serializeCall(call),
        message: serializeGroupMessage(message, { userId, members }),
      })
    }

    // ------------------------------------------------------------------
    // JOIN CALL
    // ------------------------------------------------------------------
    if (action === 'join') {
      const callId = String(body.callId || '')
      const call = await db.groupCall.findFirst({ where: { id: callId, groupId }, include: callInclude })
      if (!call) throw new GroupApiError('Call not found.', 404)
      if (call.status !== 'ACTIVE') throw new GroupApiError('This call has already ended.', 410)
      if (Date.now() - call.createdAt.getTime() > CALL_MAX_AGE_MS) {
        await db.groupCall.update({ where: { id: call.id }, data: { status: 'ENDED', endedAt: now } })
        throw new GroupApiError('This call has already ended.', 410)
      }
      await db.groupCallParticipant.upsert({
        where: { callId_userId: { callId: call.id, userId } },
        create: { callId: call.id, userId, joinedAt: now, lastSeenAt: now },
        update: { leftAt: null, lastSeenAt: now },
      })
      const fresh = await loadCall(call.id)
      return NextResponse.json({
        call: fresh ? serializeCall(fresh) : null,
      })
    }

    // ------------------------------------------------------------------
    // HEARTBEAT
    // ------------------------------------------------------------------
    if (action === 'heartbeat') {
      const callId = String(body.callId || '')
      const call = await db.groupCall.findFirst({ where: { id: callId, groupId }, select: { id: true, status: true } })
      if (!call) throw new GroupApiError('Call not found.', 404)
      if (call.status !== 'ACTIVE') return NextResponse.json({ active: false, call: null })
      await db.groupCallParticipant.upsert({
        where: { callId_userId: { callId: call.id, userId } },
        create: { callId: call.id, userId, joinedAt: now, lastSeenAt: now },
        update: { leftAt: null, lastSeenAt: now },
      })
      const fresh = await loadCall(call.id)
      return NextResponse.json({ active: true, call: fresh ? serializeCall(fresh) : null })
    }

    // ------------------------------------------------------------------
    // LEAVE CALL
    // ------------------------------------------------------------------
    if (action === 'leave') {
      const callId = String(body.callId || '')
      await db.groupCallParticipant
        .updateMany({
          where: { callId, userId, leftAt: null },
          data: { leftAt: now },
        })
        .catch(() => {})
      return NextResponse.json({ success: true })
    }

    // ------------------------------------------------------------------
    // END CALL (creator or admin)
    // ------------------------------------------------------------------
    if (action === 'end') {
      const callId = String(body.callId || '')
      const call = await db.groupCall.findFirst({ where: { id: callId, groupId } })
      if (!call) throw new GroupApiError('Call not found.', 404)
      if (call.createdById !== userId && membership.role !== 'ADMIN') {
        throw new GroupApiError('Only the call starter or a group admin can end this call.', 403)
      }
      if (call.status === 'ACTIVE') {
        await db.$transaction(async (tx) => {
          await tx.groupCall.update({ where: { id: call.id }, data: { status: 'ENDED', endedAt: now } })
          await tx.groupCallParticipant.updateMany({
            where: { callId: call.id, leftAt: null },
            data: { leftAt: now },
          })
          await tx.groupMessage.create({
            data: {
              groupId,
              senderId: userId,
              senderName: userName,
              senderRole: user.role as any,
              type: 'SYSTEM',
              content: `${userName} ended the group call.`,
            },
          })
          await tx.groupChat.update({ where: { id: groupId }, data: { updatedAt: now } })
        })
      }
      return NextResponse.json({ success: true, ended: true })
    }

    throw new GroupApiError('Unknown action.', 404)
  } catch (error) {
    return handleGroupError(error)
  }
}
