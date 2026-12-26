import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import {
  GroupApiError,
  cleanText,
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
import { broadcastGroupPoke } from '@/lib/group-realtime'
import { sendGroupNotifications } from '@/lib/group-notify'

export const dynamic = 'force-dynamic'

function extractOptions(raw: unknown): { id: string; text: string }[] {
  if (!Array.isArray(raw)) throw new GroupApiError('Add at least two poll options.', 400)
  const cleaned: { id: string; text: string }[] = []
  const seen = new Set<string>()
  for (let i = 0; i < raw.length; i++) {
    const text = cleanText(typeof raw[i] === 'string' ? raw[i] : '', 100, 'Poll option')
    if (!text) continue
    const key = text.toLowerCase()
    if (seen.has(key)) throw new GroupApiError('Poll options must be unique.', 400)
    seen.add(key)
    cleaned.push({ id: `opt_${i + 1}_${Math.random().toString(36).slice(2, 7)}`, text })
  }
  if (cleaned.length < 2) throw new GroupApiError('Add at least two poll options.', 400)
  if (cleaned.length > 10) throw new GroupApiError('A poll can have at most 10 options.', 400)
  return cleaned
}

function pollOptions(poll: { options: any }): { id: string; text: string }[] {
  const raw = Array.isArray(poll.options) ? (poll.options as any[]) : []
  return raw.map((o: any) =>
    typeof o === 'string'
      ? { id: o, text: o }
      : { id: String(o.id ?? o.value ?? ''), text: String(o.text ?? o.label ?? '') }
  )
}

function isPollClosed(poll: { closesAt: Date | null; closedAt: Date | null }) {
  return Boolean(poll.closedAt) || Boolean(poll.closesAt && poll.closesAt.getTime() <= Date.now())
}

export async function GET(req: NextRequest) {
  try {
    const user = await requireGroupUser()
    await enforceGroupRateLimit(req, user, 'group-polls-get', 240)
    const { searchParams } = new URL(req.url)
    const groupId = searchParams.get('groupId') || ''
    await requireMembership(groupId, user.id)
    const polls = await db.groupPoll.findMany({
      where: { groupId },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        votes: { select: { userId: true, optionId: true } },
        message: { select: { id: true, expiresAt: true, isDeleted: true } },
      },
    })
    const now = Date.now()
    const data = polls
      .filter((p) => !p.message || (!p.message.isDeleted && (!p.message.expiresAt || p.message.expiresAt.getTime() > now)))
      .map((p) => {
        const options = pollOptions(p)
        const voters = new Set(p.votes.map((v) => v.userId))
        return {
          id: p.id,
          messageId: p.messageId,
          question: p.question,
          options: options.map((opt) => {
            const optionVotes = p.votes.filter((v) => v.optionId === opt.id)
            return { ...opt, votes: optionVotes.length, voters: optionVotes.map((v) => v.userId) }
          }),
          allowsMultiple: p.allowsMultiple,
          closesAt: p.closesAt,
          closedAt: p.closedAt,
          closed: isPollClosed(p),
          totalVotes: voters.size,
          myVotes: p.votes.filter((v) => v.userId === user.id).map((v) => v.optionId),
          createdById: p.createdById,
          createdAt: p.createdAt,
        }
      })
    return NextResponse.json({ polls: data })
  } catch (error) {
    return handleGroupError(error)
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireGroupUser()
    await enforceGroupRateLimit(req, user, 'group-polls-post', 60)
    const userId = user.id
    const userName = displayName(user)
    const body = await req.json().catch(() => ({}))
    const action = typeof body?.action === 'string' ? body.action : ''
    const groupId = String(body?.groupId || '')
    const membership = await requireMembership(groupId, userId)
    const group = await requireGroup(groupId)

    // ------------------------------------------------------------------
    // CREATE POLL
    // ------------------------------------------------------------------
    if (action === 'create') {
      if (membership.role !== 'ADMIN' && !group.allowMemberPolls) {
        throw new GroupApiError('Only group admins can create polls in this group.', 403)
      }
      const question = cleanText(body.question, 240, 'Poll question')
      if (question.length < 2) throw new GroupApiError('Write a poll question.', 400)
      const options = extractOptions(body.options)
      const allowsMultiple = Boolean(body.allowsMultiple)
      let closesAt: Date | null = null
      if (body.closesAt) {
        const date = new Date(body.closesAt)
        if (Number.isNaN(date.getTime())) throw new GroupApiError('Invalid poll closing time.', 400)
        if (date.getTime() <= Date.now()) throw new GroupApiError('Poll closing time must be in the future.', 400)
        closesAt = date
      } else if (body.closesInMinutes) {
        const mins = Number(body.closesInMinutes)
        if (Number.isFinite(mins) && mins > 0) closesAt = new Date(Date.now() + mins * 60 * 1000)
      }
      const now = new Date()
      const expiresAt = group.disappearingSeconds > 0 ? new Date(now.getTime() + group.disappearingSeconds * 1000) : null

      const message = await db.groupMessage.create({
        data: {
          groupId,
          senderId: userId,
          senderName: userName,
          senderRole: user.role as any,
          type: 'POLL',
          content: question,
          expiresAt,
          poll: {
            create: {
              groupId,
              createdById: userId,
              question,
              options: options as any,
              allowsMultiple,
              closesAt,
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
        type: 'POLL',
        title: `📊 New poll in ${group.name}`,
        body: question,
        data: { groupId, messageId: message.id, pollId: message.poll?.id },
        actorId: userId,
        actorName: userName,
        excludeUserId: userId,
        pushTitle: `📊 Poll in ${group.name}`,
        pushBody: question.slice(0, 140),
        pushUrl: `/?group=${groupId}&message=${message.id}`,
      })

      await broadcastGroupPoke(groupId, 'messages')
      const members = await getGroupMembers(groupId)
      return NextResponse.json({
        message: serializeGroupMessage(message, { userId, members }),
      })
    }

    // ------------------------------------------------------------------
    // VOTE
    // ------------------------------------------------------------------
    if (action === 'vote') {
      const pollId = String(body.pollId || '')
      const poll = await db.groupPoll.findFirst({ where: { id: pollId, groupId } })
      if (!poll) throw new GroupApiError('Poll not found.', 404)
      if (isPollClosed(poll)) throw new GroupApiError('This poll is closed.', 410)

      let optionIds: string[] = []
      if (Array.isArray(body.optionIds)) {
        optionIds = Array.from(new Set(body.optionIds.filter((v: any) => typeof v === 'string')))
      } else if (typeof body.optionId === 'string') {
        optionIds = [body.optionId]
      }
      if (!poll.allowsMultiple && optionIds.length > 1) {
        throw new GroupApiError('This poll only allows one choice.', 400)
      }
      if (!poll.allowsMultiple) optionIds = optionIds.slice(0, 1)
      const validIds = new Set(pollOptions(poll).map((o) => o.id))
      for (const id of optionIds) {
        if (!validIds.has(id)) throw new GroupApiError('That poll option no longer exists.', 400)
      }
      await db.$transaction(async (tx) => {
        await tx.groupPollVote.deleteMany({ where: { pollId: poll.id, userId } })
        if (optionIds.length > 0) {
          await tx.groupPollVote.createMany({
            data: optionIds.map((optionId) => ({ pollId: poll.id, userId, optionId })),
          })
        }
        if (poll.messageId) {
          await tx.groupMessage.update({ where: { id: poll.messageId }, data: { updatedAt: new Date() } })
        }
      })

      await broadcastGroupPoke(groupId, 'messages')
      if (!poll.messageId) {
        return NextResponse.json({ success: true })
      }
      const message = await db.groupMessage.findUnique({
        where: { id: poll.messageId },
        include: groupMessageInclude,
      })
      if (!message) return NextResponse.json({ success: true })
      const members = await getGroupMembers(groupId)
      return NextResponse.json({ message: serializeGroupMessage(message, { userId, members }) })
    }

    // ------------------------------------------------------------------
    // CLOSE / REOPEN? (close only)
    // ------------------------------------------------------------------
    if (action === 'close') {
      const pollId = String(body.pollId || '')
      const poll = await db.groupPoll.findFirst({ where: { id: pollId, groupId } })
      if (!poll) throw new GroupApiError('Poll not found.', 404)
      if (poll.createdById !== userId && membership.role !== 'ADMIN') {
        throw new GroupApiError('Only the poll creator or a group admin can close this poll.', 403)
      }
      if (isPollClosed(poll)) return NextResponse.json({ success: true, alreadyClosed: true })
      await db.groupPoll.update({ where: { id: poll.id }, data: { closedAt: new Date() } })
      await broadcastGroupPoke(groupId, 'messages')
      if (poll.messageId) {
        await db.groupMessage.update({ where: { id: poll.messageId }, data: { updatedAt: new Date() } })
        const message = await db.groupMessage.findUnique({
          where: { id: poll.messageId },
          include: groupMessageInclude,
        })
        if (message) {
          const members = await getGroupMembers(groupId)
          return NextResponse.json({
            success: true,
            message: serializeGroupMessage(message, { userId, members }),
          })
        }
      }
      return NextResponse.json({ success: true })
    }

    throw new GroupApiError('Unknown action.', 404)
  } catch (error) {
    return handleGroupError(error)
  }
}
