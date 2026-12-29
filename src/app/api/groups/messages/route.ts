import { NextRequest, NextResponse, after } from 'next/server'
import { db } from '@/lib/db'
import { getGroupAdminPerms } from '@/lib/group-admin-perms'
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
  type GroupMessageWithRelations,
} from '@/lib/group-serializers'
import { broadcastGroupPoke } from '@/lib/group-realtime'
import { notifyNewGroupMessage, sendGroupNotifications } from '@/lib/group-notify'
import { copyGroupMediaToGroup, isInlineDataUrl, isValidGroupMediaUrl } from '@/lib/group-media'

export const dynamic = 'force-dynamic'

const globalForGroupMessages = globalThis as unknown as {
  __mapstarGroupExpirySweep?: Map<string, number>
}

const SENDABLE_TYPES = new Set(['TEXT', 'IMAGE', 'VIDEO', 'AUDIO', 'FILE', 'GIF', 'STICKER'])
const MEDIA_TYPES = new Set(['IMAGE', 'VIDEO', 'AUDIO', 'FILE', 'GIF'])
const EXTERNAL_GIF_HOSTS = new Set([
  'media.giphy.com',
  'media0.giphy.com',
  'media1.giphy.com',
  'media2.giphy.com',
  'media3.giphy.com',
  'media4.giphy.com',
  'i.giphy.com',
  'media.tenor.com',
  'c.tenor.com',
])

function isAllowedExternalGif(value: unknown): value is string {
  if (typeof value !== 'string') return false
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:') return false
    const host = url.hostname.toLowerCase()
    return (
      EXTERNAL_GIF_HOSTS.has(host) ||
      host === 'giphy.com' ||
      host.endsWith('.giphy.com') ||
      host === 'tenor.com' ||
      host.endsWith('.tenor.com')
    )
  } catch {
    return false
  }
}

function unexpiredFilter(now: Date) {
  return { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }
}

async function findLiveMessage(groupId: string, messageId: string) {
  const message = await db.groupMessage.findFirst({
    where: { id: messageId, groupId },
    include: groupMessageInclude,
  })
  if (!message) throw new GroupApiError('That message no longer exists.', 404)
  if (message.expiresAt && message.expiresAt.getTime() <= Date.now()) {
    throw new GroupApiError('That message has expired.', 410)
  }
  return message
}

async function serializeFor(message: GroupMessageWithRelations, groupId: string, userId: string) {
  const members = await getGroupMembers(groupId)
  return serializeGroupMessage(message, { userId, members })
}

export async function GET(req: NextRequest) {
  try {
    const user = await requireGroupUser()
    await enforceGroupRateLimit(req, user, 'group-messages-get', 240)
    const userId = user.id
    const { searchParams } = new URL(req.url)
    const action = searchParams.get('action') || 'list'
    const groupId = searchParams.get('groupId') || ''
    const membership = await requireMembership(groupId, userId)
    const now = new Date()
    const members = await getGroupMembers(groupId)

    // Touch presence + delivery receipt for this member (throttled writes) and
    // purge expired disappearing messages at most once every 30s per group.
    const presenceStale =
      now.getTime() - (membership.lastSeenAt?.getTime() || 0) > 15000 ||
      now.getTime() - (membership.lastDeliveredAt?.getTime() || 0) > 15000
    const sweeps =
      globalForGroupMessages.__mapstarGroupExpirySweep ||
      (globalForGroupMessages.__mapstarGroupExpirySweep = new Map<string, number>())
    const lastSweep = sweeps.get(groupId) || 0
    const shouldSweep = now.getTime() - lastSweep > 30000
    if (shouldSweep) sweeps.set(groupId, now.getTime())

    const sideEffects: Array<Promise<unknown>> = []
    if (presenceStale) {
      sideEffects.push(
        db.groupMember
          .update({
            where: { id: membership.id },
            data: { lastSeenAt: now, lastDeliveredAt: now },
          })
          .catch(() => {})
      )
    }
    if (shouldSweep) {
      sideEffects.push(
        db.groupMessage
          .deleteMany({
            where: { groupId, expiresAt: { lte: now } },
          })
          .catch(() => {})
      )
    }
    if (sideEffects.length > 0) await Promise.all(sideEffects)

    if (action === 'list') {
      const around = searchParams.get('around')
      const before = searchParams.get('before')
      const since = searchParams.get('since')
      const limitRaw = Number(searchParams.get('limit') || 40)
      const limit = Math.min(80, Math.max(1, Number.isFinite(limitRaw) ? Math.floor(limitRaw) : 40))

      if (around) {
        const anchor = await db.groupMessage.findFirst({
          where: { id: around, groupId },
          select: { createdAt: true },
        })
        if (!anchor) throw new GroupApiError('That message no longer exists.', 404)
        const [older, newer] = await Promise.all([
          db.groupMessage.findMany({
            where: { groupId, createdAt: { lte: anchor.createdAt }, ...unexpiredFilter(now) },
            include: groupMessageInclude,
            orderBy: { createdAt: 'desc' },
            take: 26,
          }),
          db.groupMessage.findMany({
            where: { groupId, createdAt: { gt: anchor.createdAt }, ...unexpiredFilter(now) },
            include: groupMessageInclude,
            orderBy: { createdAt: 'asc' },
            take: 26,
          }),
        ])
        const combined = [...older.reverse(), ...newer]
        const unique = Array.from(new Map(combined.map((m) => [m.id, m])).values())
        return NextResponse.json({
          messages: unique.map((m) => serializeGroupMessage(m, { userId, members })),
          members,
          hasMore: true,
          around,
          serverNow: now.toISOString(),
        })
      }

      if (since) {
        const sinceDate = new Date(since)
        if (Number.isNaN(sinceDate.getTime())) throw new GroupApiError('Invalid sync timestamp.', 400)
        const changed = await db.groupMessage.findMany({
          where: {
            groupId,
            OR: [{ createdAt: { gt: sinceDate } }, { updatedAt: { gt: sinceDate } }],
          },
          include: groupMessageInclude,
          orderBy: { createdAt: 'asc' },
          take: 200,
        })
        const messages = changed
          .filter((m) => m.isDeleted || !m.expiresAt || m.expiresAt.getTime() > now.getTime())
          .map((m) => serializeGroupMessage(m, { userId, members }))
        return NextResponse.json({ messages, members, serverNow: now.toISOString() })
      }

      let cursorDate: Date | null = null
      if (before) {
        const cursor = await db.groupMessage.findFirst({
          where: { id: before, groupId },
          select: { createdAt: true },
        })
        if (cursor) cursorDate = cursor.createdAt
      }

      const rows = await db.groupMessage.findMany({
        where: {
          groupId,
          ...(cursorDate ? { createdAt: { lt: cursorDate } } : {}),
          ...unexpiredFilter(now),
        },
        include: groupMessageInclude,
        orderBy: { createdAt: 'desc' },
        take: limit + 1,
      })
      const hasMore = rows.length > limit
      const page = rows.slice(0, limit).reverse()
      return NextResponse.json({
        messages: page.map((m) => serializeGroupMessage(m, { userId, members })),
        members,
        hasMore,
        serverNow: now.toISOString(),
      })
    }

    if (action === 'pinned') {
      const rows = await db.groupMessage.findMany({
        where: {
          groupId,
          pinnedAt: { not: null },
          isDeleted: false,
          ...unexpiredFilter(now),
        },
        include: groupMessageInclude,
        orderBy: { pinnedAt: 'desc' },
        take: 100,
      })
      return NextResponse.json({
        messages: rows.map((m) => serializeGroupMessage(m, { userId, members })),
      })
    }

    if (action === 'search') {
      const q = cleanText(searchParams.get('q') || '', 120, 'Search')
      if (q.length < 1) return NextResponse.json({ messages: [] })
      const rows = await db.groupMessage.findMany({
        where: {
          groupId,
          isDeleted: false,
          ...unexpiredFilter(now),
          OR: [
            { content: { contains: q, mode: 'insensitive' } },
            { mediaName: { contains: q, mode: 'insensitive' } },
            { senderName: { contains: q, mode: 'insensitive' } },
          ],
        },
        include: groupMessageInclude,
        orderBy: { createdAt: 'desc' },
        take: 50,
      })
      return NextResponse.json({
        messages: rows.map((m) => serializeGroupMessage(m, { userId, members })),
      })
    }

    if (action === 'media') {
      const rows = await db.groupMessage.findMany({
        where: {
          groupId,
          type: { in: ['IMAGE', 'VIDEO', 'AUDIO', 'FILE', 'GIF'] },
          mediaUrl: { not: null },
          isDeleted: false,
          ...unexpiredFilter(now),
        },
        orderBy: { createdAt: 'desc' },
        take: 160,
        select: {
          id: true,
          type: true,
          content: true,
          mediaUrl: true,
          mediaName: true,
          mediaMime: true,
          mediaSize: true,
          durationSec: true,
          senderId: true,
          senderName: true,
          createdAt: true,
        },
      })
      const items = rows.map((m) => ({
        id: m.id,
        type: m.type,
        content: m.content,
        mediaUrl: m.mediaUrl,
        mediaName: m.mediaName,
        mediaMime: m.mediaMime,
        mediaSize: m.mediaSize,
        durationSec: m.durationSec,
        senderId: m.senderId,
        senderName: m.senderName,
        createdAt: m.createdAt,
      }))
      return NextResponse.json({
        media: items.filter((m) => m.type === 'IMAGE' || m.type === 'VIDEO' || m.type === 'GIF'),
        files: items.filter((m) => m.type === 'FILE'),
        audio: items.filter((m) => m.type === 'AUDIO'),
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
    await enforceGroupRateLimit(req, user, 'group-messages-post', 120)
    const userId = user.id
    const userName = displayName(user)
    const body = await req.json().catch(() => ({}))
    const action = typeof body?.action === 'string' ? body.action : ''
    const groupId = String(body?.groupId || '')
    const membership = await requireMembership(groupId, userId)
    const group = await requireGroup(groupId)
    const now = new Date()

    await db.groupMember.update({ where: { id: membership.id }, data: { lastSeenAt: now } }).catch(() => {})

    // ------------------------------------------------------------------
    // SEND MESSAGE
    // ------------------------------------------------------------------
    if (action === 'send') {
      const adminPerms = await getGroupAdminPerms(groupId)
      if (membership.role !== 'ADMIN' && !adminPerms.allowMemberMessages) {
        throw new GroupApiError('Only group admins can send messages in this group.', 403)
      }
      let type = String(body.type || 'TEXT').toUpperCase()
      if (!SENDABLE_TYPES.has(type)) {
        throw new GroupApiError('Unsupported message type.', 400)
      }
      if (membership.role !== 'ADMIN' && !group.allowMemberMedia && (MEDIA_TYPES.has(type) || type === 'STICKER')) {
        throw new GroupApiError('Only group admins can share media in this group.', 403)
      }

      let content = typeof body.content === 'string' ? cleanText(body.content, 4096, 'Message') : ''
      let mediaUrl: string | null = typeof body.mediaUrl === 'string' ? body.mediaUrl.trim() : null
      let mediaMime: string | null = typeof body.mediaMime === 'string' ? cleanText(body.mediaMime, 100, 'Media type') : null
      let mediaName: string | null = typeof body.mediaName === 'string' ? cleanText(body.mediaName, 180, 'File name') : null
      let mediaSize: number | null = null
      if (body.mediaSize !== undefined && body.mediaSize !== null) {
        const size = Number(body.mediaSize)
        if (Number.isFinite(size) && size >= 0) mediaSize = Math.floor(size)
      }
      let durationSec: number | null = null
      if (body.durationSec !== undefined && body.durationSec !== null) {
        const dur = Number(body.durationSec)
        if (Number.isFinite(dur) && dur >= 0) durationSec = Math.min(3600, Math.round(dur * 10) / 10)
      }

      if (!body.forwardMessageId) {
        if (type === 'TEXT') {
          if (!content) throw new GroupApiError('Write a message first.', 400)
          if (mediaUrl) throw new GroupApiError('Text messages cannot include media.', 400)
        } else if (type === 'STICKER') {
          if (!mediaUrl && !content) throw new GroupApiError('Choose a sticker.', 400)
          if (mediaUrl) {
            if (isAllowedExternalGif(mediaUrl)) {
              // external sticker/gif url allowed
            } else if (!isValidGroupMediaUrl(mediaUrl)) {
              throw new GroupApiError('Invalid sticker.', 400)
            }
            if (!mediaMime) mediaMime = 'image/gif'
          }
        } else {
          if (!mediaUrl) throw new GroupApiError('Missing media. Upload the file again.', 400)
          if (type === 'GIF') {
            if (!isValidGroupMediaUrl(mediaUrl) && !isAllowedExternalGif(mediaUrl)) {
              throw new GroupApiError('Invalid GIF.', 400)
            }
            if (!mediaMime) mediaMime = 'image/gif'
          } else if (!isValidGroupMediaUrl(mediaUrl)) {
            throw new GroupApiError('Invalid media attachment.', 400)
          }
          if (content.length > 2048) {
            throw new GroupApiError('Caption is too long (max 2048 characters).', 400)
          }
          if (type === 'AUDIO' && content.length > 0 && !mediaName) mediaName = 'Voice note'
        }
      }

      // Mentions: only actual group members can be mentioned.
      const rawMentions = Array.isArray(body.mentions)
        ? Array.from(new Set(body.mentions.filter((v: any) => typeof v === 'string' && v)))
        : []
      let mentions: string[] = []
      if (rawMentions.length > 0) {
        const valid = await db.groupMember.findMany({
          where: { groupId, userId: { in: rawMentions.slice(0, 30) as string[] } },
          select: { userId: true },
        })
        mentions = valid.map((v) => v.userId).filter((id) => id !== userId)
      }

      // Reply target must live in the same group.
      let replyToId: string | null = null
      if (body.replyToId) {
        const reply = await db.groupMessage.findFirst({
          where: { id: String(body.replyToId), groupId },
          select: { id: true },
        })
        replyToId = reply?.id || null
      }

      // Forwarding: copy media server-side into the destination group's folder.
      let forwardedFrom: string | null = null
      if (body.forwardMessageId) {
        const original = await db.groupMessage.findFirst({
          where: { id: String(body.forwardMessageId) },
          select: {
            id: true,
            groupId: true,
            senderName: true,
            type: true,
            content: true,
            mediaUrl: true,
            mediaMime: true,
            mediaName: true,
            mediaSize: true,
            durationSec: true,
            isDeleted: true,
            expiresAt: true,
          },
        })
        if (!original || original.isDeleted) throw new GroupApiError('The original message is no longer available.', 404)
        await requireMembership(original.groupId, userId)
        if (original.expiresAt && original.expiresAt.getTime() <= now.getTime()) {
          throw new GroupApiError('The original message has expired.', 410)
        }
        if (!SENDABLE_TYPES.has(original.type)) {
          throw new GroupApiError('Polls, events, calls and system notices cannot be forwarded.', 400)
        }
        if (
          membership.role !== 'ADMIN' &&
          !group.allowMemberMedia &&
          (MEDIA_TYPES.has(original.type) || original.type === 'STICKER')
        ) {
          throw new GroupApiError('Only group admins can share media in this group.', 403)
        }
        forwardedFrom = original.senderName
        type = original.type
        content = original.content
        mediaUrl = original.mediaUrl
        mediaMime = original.mediaMime
        mediaName = original.mediaName
        mediaSize = original.mediaSize
        durationSec = original.durationSec
        if (mediaUrl && !isInlineDataUrl(mediaUrl) && !isAllowedExternalGif(mediaUrl)) {
          const copied = await copyGroupMediaToGroup(mediaUrl, groupId)
          if (!copied) throw new GroupApiError('Could not forward this media. Please try again.', 502)
          mediaUrl = copied.url
        }
      }

      const expiresAt =
        group.disappearingSeconds > 0
          ? new Date(now.getTime() + group.disappearingSeconds * 1000)
          : null

      const message = await db.groupMessage.create({
        data: {
          groupId,
          senderId: userId,
          senderName: userName,
          senderRole: user.role as any,
          type: type as any,
          content,
          mediaUrl,
          mediaMime,
          mediaName,
          mediaSize,
          durationSec,
          replyToId,
          forwardedFrom,
          mentions,
          expiresAt,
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

      const members = await getGroupMembers(groupId)
      const payload = serializeGroupMessage(message, { userId, members })

      if (type !== 'SYSTEM') {
        // Wake every member's open conversation immediately. The poke carries
        // no content; clients fetch the message through the authenticated API.
        await broadcastGroupPoke(
          groupId,
          'messages',
          members.filter((m) => m.userId !== userId).map((m) => m.userId)
        ).catch(() => {})

        // Notification rows + push fan-out happen after the response is sent so
        // sending stays instant even in large groups.
        after(() =>
          notifyNewGroupMessage({
            skipPoke: true,
            group: { id: group.id, name: group.name },
            sender: { id: userId, name: userName },
            message: {
              id: message.id,
              type: message.type,
              content: message.content,
              mediaName: message.mediaName,
              mentions,
              isAnnouncement: message.isAnnouncement,
            },
          })
        )
      }

      return NextResponse.json({ message: payload })
    }

    // ------------------------------------------------------------------
    // EDIT MESSAGE (sender only)
    // ------------------------------------------------------------------
    if (action === 'edit') {
      const messageId = String(body.messageId || '')
      const message = await findLiveMessage(groupId, messageId)
      if (message.isDeleted) throw new GroupApiError('Deleted messages cannot be edited.', 410)
      if (message.senderId !== userId) {
        throw new GroupApiError('You can only edit your own messages.', 403)
      }
      if (!['TEXT', 'IMAGE', 'VIDEO', 'FILE', 'GIF', 'STICKER'].includes(message.type)) {
        throw new GroupApiError('This type of message cannot be edited.', 400)
      }
      const content = typeof body.content === 'string' ? cleanText(body.content, 4096, 'Message') : ''
      if (message.type === 'TEXT' && !content) throw new GroupApiError('Message cannot be empty.', 400)
      const updated = await db.groupMessage.update({
        where: { id: message.id },
        data: { content, editedAt: new Date() },
        include: groupMessageInclude,
      })
      await broadcastGroupPoke(groupId, 'messages')
      return NextResponse.json({ message: await serializeFor(updated, groupId, userId) })
    }

    // ------------------------------------------------------------------
    // DELETE MESSAGE (sender or admin)
    // ------------------------------------------------------------------
    if (action === 'delete') {
      const messageId = String(body.messageId || '')
      const message = await findLiveMessage(groupId, messageId)
      if (message.senderId !== userId && membership.role !== 'ADMIN') {
        throw new GroupApiError('You can only delete your own messages.', 403)
      }
      if (message.isDeleted) {
        return NextResponse.json({ success: true, message: await serializeFor(message, groupId, userId) })
      }
      await db.$transaction(async (tx) => {
        await tx.groupReaction.deleteMany({ where: { messageId: message.id } })
        await tx.groupPoll.deleteMany({ where: { messageId: message.id } })
        await tx.groupEvent.deleteMany({ where: { messageId: message.id } })
        await tx.groupMessage.update({
          where: { id: message.id },
          data: {
            isDeleted: true,
            content: '',
            mediaUrl: null,
            mediaMime: null,
            mediaName: null,
            mediaSize: null,
            durationSec: null,
            mentions: [],
            pinnedAt: null,
            pinnedById: null,
            isAnnouncement: false,
            replyToId: null,
          },
        })
        await tx.groupChat.update({ where: { id: groupId }, data: { updatedAt: new Date() } })
      })
      const fresh = await db.groupMessage.findUnique({
        where: { id: message.id },
        include: groupMessageInclude,
      })
      await broadcastGroupPoke(groupId, 'messages')
      return NextResponse.json({
        success: true,
        message: fresh ? await serializeFor(fresh, groupId, userId) : null,
      })
    }

    // ------------------------------------------------------------------
    // REACTIONS (toggle emoji)
    // ------------------------------------------------------------------
    if (action === 'react') {
      const messageId = String(body.messageId || '')
      const emoji = typeof body.emoji === 'string' ? body.emoji.trim() : ''
      if (!emoji || emoji.length > 24) throw new GroupApiError('Choose a valid emoji reaction.', 400)
      const message = await findLiveMessage(groupId, messageId)
      if (message.isDeleted) throw new GroupApiError('Deleted messages cannot be reacted to.', 410)
      const existing = await db.groupReaction.findUnique({
        where: { messageId_userId_emoji: { messageId: message.id, userId, emoji } },
        select: { id: true },
      })
      if (existing) {
        await db.groupReaction.delete({ where: { id: existing.id } })
      } else {
        // One reaction per member per message (WhatsApp-style): replace any prior emoji.
        await db.groupReaction.deleteMany({ where: { messageId: message.id, userId, emoji: { not: emoji } } })
        await db.groupReaction.create({ data: { messageId: message.id, userId, emoji } })
      }
      await db.groupMessage.update({ where: { id: message.id }, data: { updatedAt: new Date() } })
      const fresh = await findLiveMessage(groupId, message.id)
      await broadcastGroupPoke(groupId, 'messages')
      return NextResponse.json({ message: await serializeFor(fresh, groupId, userId) })
    }

    // ------------------------------------------------------------------
    // PIN / UNPIN
    // ------------------------------------------------------------------
    if (action === 'pin') {
      const messageId = String(body.messageId || '')
      const pinned = body.pinned !== false
      if (membership.role !== 'ADMIN' && !group.allowMemberPins) {
        throw new GroupApiError('Only group admins can pin messages in this group.', 403)
      }
      const message = await findLiveMessage(groupId, messageId)
      if (message.isDeleted) throw new GroupApiError('Deleted messages cannot be pinned.', 410)
      await db.groupMessage.update({
        where: { id: message.id },
        data: pinned
          ? { pinnedAt: new Date(), pinnedById: userId }
          : { pinnedAt: null, pinnedById: null },
      })
      const fresh = await findLiveMessage(groupId, message.id)
      await broadcastGroupPoke(groupId, 'messages')
      return NextResponse.json({ message: await serializeFor(fresh, groupId, userId) })
    }

    // ------------------------------------------------------------------
    // ANNOUNCEMENT (admin only)
    // ------------------------------------------------------------------
    if (action === 'announce') {
      if (membership.role !== 'ADMIN') {
        throw new GroupApiError('Only group admins can post announcements.', 403)
      }
      const messageId = String(body.messageId || '')
      const announcement = body.announcement !== false
      const message = await findLiveMessage(groupId, messageId)
      if (message.isDeleted) throw new GroupApiError('Deleted messages cannot be announced.', 410)
      await db.groupMessage.update({
        where: { id: message.id },
        data: announcement
          ? { isAnnouncement: true, pinnedAt: message.pinnedAt || new Date(), pinnedById: userId }
          : { isAnnouncement: false },
      })
      if (announcement) {
        await sendGroupNotifications({
          group: { id: group.id, name: group.name },
          type: 'ANNOUNCEMENT',
          title: `📢 Announcement in ${group.name}`,
          body: message.content || message.mediaName || 'An announcement was posted.',
          data: { groupId, messageId: message.id },
          actorId: userId,
          actorName: userName,
          excludeUserId: userId,
          pushTitle: `📢 ${group.name} announcement`,
          pushBody: (message.content || message.mediaName || 'Open the group to view it.').slice(0, 140),
          pushUrl: `/?group=${groupId}&message=${message.id}`,
        })
      }
      const fresh = await findLiveMessage(groupId, message.id)
      await broadcastGroupPoke(groupId, 'messages')
      return NextResponse.json({ message: await serializeFor(fresh, groupId, userId) })
    }

    // ------------------------------------------------------------------
    // READ / DELIVERED RECEIPTS
    // ------------------------------------------------------------------
    if (action === 'read') {
      await db.groupMember.update({
        where: { id: membership.id },
        data: { lastReadAt: now, lastDeliveredAt: now },
      })
      await broadcastGroupPoke(groupId, 'messages')
      return NextResponse.json({ success: true, lastReadAt: now.toISOString() })
    }

    if (action === 'delivered') {
      await db.groupMember.update({
        where: { id: membership.id },
        data: { lastDeliveredAt: now },
      })
      return NextResponse.json({ success: true })
    }

    // ------------------------------------------------------------------
    // TYPING INDICATOR
    // ------------------------------------------------------------------
    if (action === 'typing') {
      const typing = body.typing !== false
      await db.groupMember.update({
        where: { id: membership.id },
        data: { typingUntil: typing ? new Date(Date.now() + 6000) : null },
      })
      await broadcastGroupPoke(groupId, 'detail')
      return NextResponse.json({ success: true })
    }

    throw new GroupApiError('Unknown action.', 404)
  } catch (error) {
    return handleGroupError(error)
  }
}
