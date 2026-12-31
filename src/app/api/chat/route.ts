import { NextRequest, NextResponse, after } from 'next/server'
import { db } from '@/lib/db'
import { getUserSession, verifyAppealToken } from '@/lib/user-auth'
import { getAdminSession } from '@/lib/admin-auth'
import { notifyUsersOutsideApp } from '@/lib/push-service'
import { getUserPhoneVisibility, hasUserInteraction } from '@/lib/phone-privacy'
import { getUserReadReceipts, getUsersReadReceiptsMap } from '@/lib/read-receipts-privacy'
import { checkRateLimit } from '@/lib/rate-limit'
import { broadcastGroupPoke, broadcastUserPoke } from '@/lib/group-realtime'

export const dynamic = 'force-dynamic'

const PUBLIC_CHANNEL_ID_RE = /^(group|channel)-[A-Za-z0-9_-]{1,90}$/
const MODERATION_STATUSES = new Set(['ACTIVE', 'SUSPENDED', 'BANNED', 'DELETED'])
const RESERVED_CHANNEL_IDS = new Set([
  'world-square',
  'channels-directory',
  'account-appeals',
  'support-tickets-registry',
  'agent-chats',
  'system-fcm-tokens',
  'system-password-resets',
  'system-phone-privacy',
  'system-phone-reveal-logs',
  'system-read-receipts',
  'system-session-revocation',
])

function cleanField(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function isSafePublicChannelId(value: unknown): value is string {
  return typeof value === 'string' && PUBLIC_CHANNEL_ID_RE.test(value) && !RESERVED_CHANNEL_IDS.has(value)
}

function isSafeDmChannelForUser(channelId: string, userId: string): boolean {
  if (!channelId.startsWith('dm-') || channelId.length > 120) return false
  return parseDmParticipants(channelId).includes(userId)
}

async function findChannelMeta(channelId: string): Promise<any | null> {
  try {
    const rows = await db.chatMessage.findMany({
      where: {
        channelId: 'channels-directory',
        content: { contains: '[CHANNEL_META:' },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: { content: true },
    })
    for (const row of rows) {
      const meta = extractBracketJson(row.content, 'CHANNEL_META')
      if (meta && meta.channelId === channelId) return meta
    }
  } catch {}
  return null
}

function extractBracketJson(content: string, tag: string): any | null {
  const prefix = `[${tag}:`
  const start = content.indexOf(prefix)
  if (start === -1) return null
  const end = content.lastIndexOf(']')
  if (end <= start + prefix.length) return null
  const jsonStr = content.slice(start + prefix.length, end)
  try {
    return JSON.parse(jsonStr)
  } catch {
    const match = content.match(new RegExp(`\\[${tag}:(\\{.*?\\})\\]`))
    if (match?.[1]) {
      try {
        return JSON.parse(match[1])
      } catch {}
    }
    return null
  }
}

function cleanChatPreview(content: string): string {
  if (content.startsWith('[CALL_LOG:')) {
    try {
      const match = content.match(/\[CALL_LOG:(.*?)\]/)
      if (match?.[1]) {
        const log = JSON.parse(match[1])
        if (log.status === 'COMPLETED') {
          const duration = Number(log.duration) || 0
          return `📞 Voice call · ${Math.floor(duration / 60)}m ${duration % 60}s`
        }
        return '📞 Missed voice call'
      }
    } catch {}
    return '📞 Voice call'
  }
  return content
    .replace(/\[LODGE:[^\]]+\]/g, '🏠 Listing attachment')
    .replace(/\[REPLY:.*?\]/g, '')
    .replace(/\[[^\]]*\]/g, '')
    .trim()
}

async function upsertDmReceipt(
  channelId: string,
  userId: string,
  mode: 'delivered' | 'read'
): Promise<void> {
  if (!channelId.startsWith('dm-') || !userId) return
  const receiptChannelId = `dmr-${channelId}`
  const receiptId = `${receiptChannelId}-${userId}`
  const nowIso = new Date().toISOString()
  const serializeReceipt = (deliveredAt: string, readAt: string | null) =>
    `[DM_RECEIPT:${JSON.stringify({ deliveredAt, readAt })}]`
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await db.$transaction(
          async (tx) => {
            let row = await tx.chatMessage.findFirst({
              where: { channelId: receiptChannelId, senderId: userId },
              select: { id: true, content: true },
            })
            if (!row) {
              // Deterministic id makes concurrent first receipts collapse into a
              // single row via the primary key instead of creating duplicates.
              await tx.chatMessage.upsert({
                where: { id: receiptId },
                create: {
                  id: receiptId,
                  channelId: receiptChannelId,
                  senderId: userId,
                  senderName: 'Receipt',
                  content: serializeReceipt(nowIso, mode === 'read' ? nowIso : null),
                },
                update: {},
              })
              row = await tx.chatMessage.findUnique({
                where: { id: receiptId },
                select: { id: true, content: true },
              })
            }
            if (!row) return
            const parsed = extractBracketJson(row.content, 'DM_RECEIPT')
            const readAt = mode === 'read' ? nowIso : parsed?.readAt || null
            await tx.chatMessage.update({
              where: { id: row.id },
              data: { content: serializeReceipt(nowIso, readAt) },
            })
          },
          { isolationLevel: 'Serializable' }
        )
        return
      } catch (err: any) {
        if ((err?.code === 'P2034' || err?.code === 'P2002') && attempt < 2) continue
        break
      }
    }
  } catch {
    // Non-fatal: receipt tracking should never break chat loading
  }
}

async function resolveValidAdminSenderId(user: any): Promise<string> {
  if (user?.id) return user.id
  const admin = await db.user.findFirst({
    where: { role: 'ADMIN' },
    select: { id: true },
  })
  if (admin) return admin.id
  const anyUser = await db.user.findFirst({ select: { id: true } })
  if (anyUser) return anyUser.id
  throw new Error('No valid sender account is available for this admin action.')
}

async function loadAllAppeals() {
  const appealMessages = await db.chatMessage.findMany({
    where: {
      OR: [
        { content: { contains: '[APPEAL_META:' } },
        { content: { contains: '[APPEAL_RESOLUTION:' } },
        { content: { contains: '[APPEAL_RESPONSE:' } },
      ],
    },
    orderBy: { createdAt: 'desc' },
    take: 500,
    select: { content: true, createdAt: true },
  })

  const resolutions = new Map<string, any>()
  const responsesMap = new Map<string, any[]>()

  appealMessages.forEach((m) => {
    if (m.content.includes('[APPEAL_RESOLUTION:')) {
      const res = extractBracketJson(m.content, 'APPEAL_RESOLUTION')
      if (res?.appealId && !resolutions.has(res.appealId)) {
        resolutions.set(res.appealId, res)
      }
    } else if (m.content.includes('[APPEAL_RESPONSE:')) {
      const resp = extractBracketJson(m.content, 'APPEAL_RESPONSE')
      if (resp?.appealId) {
        const list = responsesMap.get(resp.appealId) || []
        list.push(resp)
        responsesMap.set(resp.appealId, list)
      }
    }
  })

  // Sort each appeal's admin responses chronologically (oldest -> newest)
  responsesMap.forEach((list, id) => {
    list.sort((a, b) => new Date(a.respondedAt || 0).getTime() - new Date(b.respondedAt || 0).getTime())
    responsesMap.set(id, list)
  })

  const appealsMap = new Map<string, any>()
  appealMessages.forEach((m) => {
    if (m.content.includes('[APPEAL_META:')) {
      const appeal = extractBracketJson(m.content, 'APPEAL_META')
      if (appeal?.appealId && !appealsMap.has(appeal.appealId)) {
        const res = resolutions.get(appeal.appealId)
        const responses = responsesMap.get(appeal.appealId) || []
        appealsMap.set(appeal.appealId, {
          ...appeal,
          appealType: appeal.appealType || (appeal.channelId ? 'CHANNEL' : 'ACCOUNT'),
          status: res ? res.decision : appeal.status || 'PENDING',
          adminNotes: res?.adminNotes || null,
          resolvedAt: res?.resolvedAt || null,
          resolvedBy: res?.resolvedBy || null,
          responses,
        })
      }
    }
  })

  return Array.from(appealsMap.values())
}

function parseDmParticipants(channelId: string): string[] {
  if (!channelId.startsWith('dm-')) return []
  const clean = channelId.slice(3)
  if (clean.includes('__')) return clean.split('__').filter(Boolean)
  return clean.split('-').filter(Boolean)
}

async function getAdminRepliesEnabled(channelId: string): Promise<boolean> {
  const rows = await db.chatMessage
    .findMany({
      where: {
        channelId: 'system-admin-reply-settings',
        content: { contains: `"channelId":"${channelId}"` },
      },
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: { content: true },
    })
    .catch(() => [] as Array<{ content: string }>)
  for (const r of rows as Array<{ content: string }>) {
    try {
      const p = JSON.parse(r.content)
      if (p.channelId === channelId) return p.repliesEnabled === true
    } catch {}
  }
  return false
}

async function authorizeChannelAccess(params: {
  channelId: string
  userId?: string | null
  isAdmin: boolean
}): Promise<{ allowed: boolean; status?: number; error?: string }> {
  const { channelId, userId, isAdmin } = params
  if (isAdmin) return { allowed: true }
  if (!userId) {
    return { allowed: false, status: 401, error: 'Unauthorized: User session required' }
  }

  // Internal/system channels are strictly admin-only for direct read/post
  if (
    channelId === 'channels-directory' ||
    channelId === 'account-appeals' ||
    channelId === 'support-tickets-registry' ||
    channelId === 'system-fcm-tokens' ||
    channelId === 'system-session-revocation' ||
    channelId === 'system-password-resets' ||
    channelId === 'system-phone-privacy' ||
    channelId === 'system-phone-reveal-logs' ||
    channelId.startsWith('system-') ||
    channelId.startsWith('call-') ||
    channelId.startsWith('user-calls-')
  ) {
    return { allowed: false, status: 403, error: 'Forbidden: Internal channel access is restricted to administrators.' }
  }

  // Direct messages: only actual participants
  if (channelId.startsWith('dm-')) {
    const participants = parseDmParticipants(channelId)
    if (!participants.includes(userId)) {
      return { allowed: false, status: 403, error: 'Forbidden: You are not a participant in this direct message.' }
    }
    return { allowed: true }
  }

  // Agent support channel: only the relevant user
  if (channelId.startsWith('agent_support_')) {
    if (channelId !== `agent_support_${userId}`) {
      return { allowed: false, status: 403, error: 'Forbidden: You can only access your own support thread.' }
    }
    return { allowed: true }
  }

  // Support ticket channel: only the ticket owner
  if (channelId.startsWith('support-ticket-')) {
    const ticketId = channelId.slice('support-ticket-'.length)
    try {
      const ticketMsg = await db.chatMessage.findFirst({
        where: {
          channelId: 'support-tickets-registry',
          content: { contains: `"ticketId":"${ticketId}"` },
        },
        select: { senderId: true, content: true },
      })
      if (!ticketMsg) {
        return { allowed: false, status: 404, error: 'Support ticket not found.' }
      }
      const parsed = extractBracketJson(ticketMsg.content, 'COMPLAINT_TICKET')
      const ownerId = parsed?.userId || ticketMsg.senderId
      if (ownerId !== userId) {
        return { allowed: false, status: 403, error: 'Forbidden: You can only access your own support ticket.' }
      }
      return { allowed: true }
    } catch {
      return { allowed: false, status: 403, error: 'Forbidden: Unable to verify support ticket ownership.' }
    }
  }

  return { allowed: true }
}

/**
 * GET /api/chat
 * Query params:
 * - channelId: Fetch messages for a channel (default: world-square)
 * - stats=true: Fetch database chat space metrics (total messages, active channels)
 * - action=channels: Fetch user-created groups and channels with moderation status & membership
 * - action=search-users: Search registered accounts to start DMs
 * - action=my-dms: Discover logged-in user's direct message threads
 * - action=dms: Admin view of all direct message threads
 * - action=appeals: Admin view of all group sanction appeals
 * - action=all-threads: Admin master surveillance over all chats, DMs, groups, and channels
 */
export async function GET(req: NextRequest) {
  try {
    const getLimit = await checkRateLimit(req, {
      prefix: 'chat-get',
      maxAttempts: 1500,
      windowMs: 60 * 1000,
    })
    if (!getLimit.allowed) {
      return NextResponse.json(
        { error: 'Too many requests. Please wait a moment.' },
        { status: 429, headers: { 'Retry-After': String(getLimit.retryAfterSeconds) } }
      )
    }

    const { searchParams } = new URL(req.url)

    let adminSession = null
    let currentUser = null
    try { adminSession = await getAdminSession() } catch {}
    try { currentUser = await getUserSession() } catch {}

    if (!currentUser && !adminSession) {
      return NextResponse.json({ error: 'Unauthorized: User session required' }, { status: 401 })
    }
    const isAdmin = Boolean(adminSession || (currentUser && currentUser.role === 'ADMIN'))

    // 1. Stats endpoint for Star Power database space management
    if (searchParams.get('stats') === 'true') {
      if (!isAdmin) {
        return NextResponse.json({ error: 'Unauthorized: Admin privileges required.' }, { status: 403 })
      }
      const totalCount = await db.chatMessage.count()
      const dmCount = await db.chatMessage.count({
        where: { channelId: { startsWith: 'dm-' } },
      })
      const oldestMessage = await db.chatMessage.findFirst({
        orderBy: { createdAt: 'asc' },
        select: { createdAt: true },
      })

      const channels = await db.chatMessage.groupBy({
        by: ['channelId'],
        _count: { id: true },
      })

      return NextResponse.json({
        totalCount,
        dmCount,
        channelCount: channels.length,
        channels: channels.map((c) => ({
          channelId: c.channelId,
          count: c._count.id,
        })),
        oldestCreatedAt: oldestMessage?.createdAt || null,
        isAdmin,
      })
    }

    // 1b. Admin DM reply permission for a conversation (admin-controlled)
    if (searchParams.get('action') === 'admin-reply-settings') {
      const channelId = searchParams.get('channelId') || ''
      if (!channelId.startsWith('dm-')) {
        return NextResponse.json({ error: 'Valid dm channelId is required' }, { status: 400 })
      }
      if (!isAdmin) {
        const participants = parseDmParticipants(channelId)
        if (!currentUser || !participants.includes(currentUser.id)) {
          return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
        }
      }
      const repliesEnabled = await getAdminRepliesEnabled(channelId).catch(() => false)
      return NextResponse.json({ channelId, repliesEnabled })
    }

    // 2. Discover public channels and groups with live moderation and membership counts
    if (searchParams.get('action') === 'channels') {
      // All channel definitions, moderation and membership rows are stored in
      // the channels-directory channel. Scoping by channelId lets the
      // (channelId, createdAt) index do the work instead of scanning all chat.
      const metaMessages = await db.chatMessage.findMany({
        where: { channelId: 'channels-directory' },
        orderBy: { createdAt: 'desc' },
        take: 300,
        select: {
          id: true,
          channelId: true,
          content: true,
          senderName: true,
          senderId: true,
          createdAt: true,
        },
      })

      const channelsMap = new Map<string, any>()
      const moderationMap = new Map<string, any>()
      const channelMembersMap = new Map<string, Set<string>>()
      const processedMembership = new Set<string>()

      // Process moderation and membership events first (latest events first)
      metaMessages.forEach((m) => {
        try {
          if (m.content.includes('[MODERATION_META:')) {
            const match = m.content.match(/\[MODERATION_META:(.*?)\]/)
            if (match && match[1]) {
              const mod = JSON.parse(match[1])
              if (mod.channelId && !moderationMap.has(mod.channelId)) {
                let effectiveStatus = mod.status
                if (effectiveStatus === 'SUSPENDED' && mod.suspendedUntil) {
                  if (new Date(mod.suspendedUntil).getTime() <= Date.now()) {
                    effectiveStatus = 'ACTIVE'
                  }
                }
                moderationMap.set(mod.channelId, {
                  status: effectiveStatus,
                  originalStatus: mod.status,
                  reason: mod.reason,
                  suspendedUntil: mod.suspendedUntil || null,
                  moderatedBy: mod.moderatedBy,
                  moderatedAt: mod.moderatedAt || m.createdAt,
                })
              }
            }
          }

          if (m.content.includes('[MEMBERSHIP_META:')) {
            const match = m.content.match(/\[MEMBERSHIP_META:(.*?)\]/)
            if (match && match[1]) {
              const mem = JSON.parse(match[1])
              if (mem.channelId && mem.userId) {
                const memKey = `${mem.channelId}:${mem.userId}`
                if (!processedMembership.has(memKey)) {
                  processedMembership.add(memKey)
                  if (!channelMembersMap.has(mem.channelId)) {
                    channelMembersMap.set(mem.channelId, new Set<string>())
                  }
                  if (mem.action === 'join') {
                    channelMembersMap.get(mem.channelId)!.add(mem.userId)
                  }
                }
              }
            }
          }
        } catch {}
      })

      // Process channel definitions
      metaMessages.forEach((m) => {
        try {
          if (m.content.includes('[CHANNEL_META:')) {
            const match = m.content.match(/\[CHANNEL_META:(.*?)\]/)
            if (match && match[1]) {
              const meta = JSON.parse(match[1])
              const targetChannelId = meta.channelId || m.channelId
              if (targetChannelId && !channelsMap.has(targetChannelId) && targetChannelId !== 'channels-directory') {
                const mod = moderationMap.get(targetChannelId) || {}
                const currentStatus = mod.status || meta.status || 'ACTIVE'

                // Filter out DELETED channels for non-admins
                if (currentStatus === 'DELETED' && !isAdmin) {
                  return
                }

                const joinedUsers = channelMembersMap.get(targetChannelId) || new Set<string>()
                const totalMembers = Math.max(1, (meta.membersCount || 1) + joinedUsers.size)
                const creatorId = meta.creatorId || m.senderId

                channelsMap.set(targetChannelId, {
                  id: targetChannelId,
                  ...meta,
                  status: currentStatus,
                  moderationReason: mod.reason || null,
                  suspendedUntil: mod.suspendedUntil || null,
                  moderatedAt: mod.moderatedAt || null,
                  isPublic: true,
                  createdAt: m.createdAt,
                  creatorName: m.senderName,
                  creatorId,
                  membersCount: totalMembers,
                  hasJoined: currentUser ? joinedUsers.has(currentUser.id) || creatorId === currentUser.id : false,
                  hasSubscribed: currentUser ? joinedUsers.has(currentUser.id) || creatorId === currentUser.id : false,
                  subscribers: `${totalMembers} ${totalMembers === 1 ? 'member' : 'members'}`,
                })
              }
            }
          }
        } catch {}
      })

      const allPublicChannels = Array.from(channelsMap.values())
      return NextResponse.json({
        channels: allPublicChannels,
        groups: allPublicChannels.filter((c) => c.type === 'group'),
        broadcasts: allPublicChannels.filter((c) => c.type === 'channel'),
      })
    }

    // 3. Appeals endpoint: Admin view of all appeals (Account Bans + Group/Channel Sanctions), or user/channel-filtered view
    if (searchParams.get('action') === 'appeals') {
      const targetChannelId = searchParams.get('channelId')
      let appealsList = await loadAllAppeals()

      if (targetChannelId) {
        appealsList = appealsList.filter((a) => a.channelId === targetChannelId)
      }
      if (!isAdmin) {
        const appealToken = req.headers.get('x-appeal-token')
        const tokenUser = verifyAppealToken(appealToken)
        const scopedUserId = currentUser?.id || tokenUser?.userId
        appealsList = scopedUserId
          ? appealsList.filter((a) => a.userId === scopedUserId || a.ownerId === scopedUserId)
          : []
      }

      return NextResponse.json({ appeals: appealsList, count: appealsList.length, isAdmin })
    }

    // 3a. Personal appeals endpoint (for signed-in users OR banned users authenticated via x-appeal-token)
    if (searchParams.get('action') === 'my-appeals') {
      const appealToken = req.headers.get('x-appeal-token')
      const tokenData = verifyAppealToken(appealToken)

      let targetUser: any = currentUser
      if (!targetUser && tokenData?.userId) {
        targetUser = await db.user.findUnique({
          where: { id: tokenData.userId },
          select: {
            id: true,
            email: true,
            fullName: true,
            phone: true,
            role: true,
            status: true,
            suspensionReason: true,
          },
        }).catch(() => null)
      }

      if (!targetUser) {
        return NextResponse.json({ error: 'Authentication required to view appeals.' }, { status: 401 })
      }

      const allAppeals = await loadAllAppeals()
      const myAppeals = allAppeals.filter(
        (a) =>
          a.userId === targetUser.id ||
          a.ownerId === targetUser.id ||
          (targetUser.email && a.ownerEmail && a.ownerEmail.toLowerCase() === targetUser.email.toLowerCase() && a.appealType === 'ACCOUNT')
      )

      return NextResponse.json({
        appeals: myAppeals,
        count: myAppeals.length,
        accountStatus: (targetUser as any).status || 'ACTIVE',
        suspensionReason: (targetUser as any).suspensionReason || null,
      })
    }

    // 3b. Channel Reports endpoint: Admin view of all reported channels
    if (searchParams.get('action') === 'channel-reports') {
      if (!isAdmin) {
        return NextResponse.json({ error: 'Unauthorized: Admin privileges required.' }, { status: 403 })
      }

      const reportMessages = await db.chatMessage.findMany({
        where: {
          channelId: 'channels-directory',
          OR: [
            { content: { contains: '[CHANNEL_REPORT:' } },
            { content: { contains: '[REPORT_RESOLUTION:' } },
          ],
        },
        orderBy: { createdAt: 'desc' },
        take: 300,
        select: { content: true, createdAt: true },
      })

      const resolutions = new Map<string, any>()
      reportMessages.forEach((m) => {
        try {
          if (m.content.includes('[REPORT_RESOLUTION:')) {
            const match = m.content.match(/\[REPORT_RESOLUTION:(.*?)\]/)
            if (match && match[1]) {
              const res = JSON.parse(match[1])
              if (res.reportId && !resolutions.has(res.reportId)) {
                resolutions.set(res.reportId, res)
              }
            }
          }
        } catch {}
      })

      const reportsMap = new Map<string, any>()
      reportMessages.forEach((m) => {
        try {
          if (m.content.includes('[CHANNEL_REPORT:')) {
            const match = m.content.match(/\[CHANNEL_REPORT:(.*?)\]/)
            if (match && match[1]) {
              const rep = JSON.parse(match[1])
              if (rep.reportId && !reportsMap.has(rep.reportId)) {
                const res = resolutions.get(rep.reportId)
                reportsMap.set(rep.reportId, {
                  ...rep,
                  status: res ? res.resolution : rep.status || 'OPEN',
                  resolutionNotes: res?.notes || null,
                  resolvedAt: res?.resolvedAt || null,
                  resolvedBy: res?.resolvedBy || null,
                })
              }
            }
          }
        } catch {}
      })

      return NextResponse.json({ reports: Array.from(reportsMap.values()) })
    }

    // 3c. User Reports endpoint: Admin view of all reported user accounts
    if (searchParams.get('action') === 'user-reports') {
      if (!isAdmin) {
        return NextResponse.json({ error: 'Unauthorized: Admin privileges required.' }, { status: 403 })
      }

      const reportMessages = await db.chatMessage.findMany({
        where: {
          channelId: 'channels-directory',
          OR: [
            { content: { contains: '[USER_REPORT:' } },
            { content: { contains: '[USER_REPORT_RESOLUTION:' } },
          ],
        },
        orderBy: { createdAt: 'desc' },
        take: 300,
        select: { content: true, createdAt: true },
      })

      const resolutions = new Map<string, any>()
      reportMessages.forEach((m) => {
        try {
          if (m.content.includes('[USER_REPORT_RESOLUTION:')) {
            const match = m.content.match(/\[USER_REPORT_RESOLUTION:(.*?)\]/)
            if (match && match[1]) {
              const res = JSON.parse(match[1])
              if (res.reportId && !resolutions.has(res.reportId)) {
                resolutions.set(res.reportId, res)
              }
            }
          }
        } catch {}
      })

      const reportsMap = new Map<string, any>()
      reportMessages.forEach((m) => {
        try {
          if (m.content.includes('[USER_REPORT:')) {
            const match = m.content.match(/\[USER_REPORT:(.*?)\]/)
            if (match && match[1]) {
              const rep = JSON.parse(match[1])
              if (rep.reportId && !reportsMap.has(rep.reportId)) {
                const res = resolutions.get(rep.reportId)
                reportsMap.set(rep.reportId, {
                  ...rep,
                  status: res ? res.resolution : rep.status || 'OPEN',
                  resolutionNotes: res?.notes || null,
                  resolvedAt: res?.resolvedAt || null,
                  resolvedBy: res?.resolvedBy || null,
                })
              }
            }
          }
        } catch {}
      })

      return NextResponse.json({ reports: Array.from(reportsMap.values()) })
    }

    // 4. Omni-Chat Surveillance: Admin master oversight of EVERY chat, DM, group, and broadcast
    if (searchParams.get('action') === 'all-threads') {
      if (!isAdmin) {
        return NextResponse.json({ error: 'Unauthorized: Admin required for chat surveillance.' }, { status: 403 })
      }

      // Group by channelId to find all active threads
      const channelCounts = await db.chatMessage.groupBy({
        by: ['channelId'],
        _count: { id: true },
        _max: { createdAt: true },
        orderBy: { _max: { createdAt: 'desc' } },
        take: 100,
      })

      // Fetch directory metadata for groups/channels
      const dirMessages = await db.chatMessage.findMany({
        where: {
          channelId: 'channels-directory',
          OR: [
            { content: { contains: '[CHANNEL_META:' } },
            { content: { contains: '[MODERATION_META:' } },
          ],
        },
        orderBy: { createdAt: 'desc' },
        take: 200,
        select: { content: true },
      })

      const channelMetaMap = new Map<string, any>()
      const modMap = new Map<string, any>()

      dirMessages.forEach((m) => {
        try {
          if (m.content.includes('[MODERATION_META:')) {
            const match = m.content.match(/\[MODERATION_META:(.*?)\]/)
            if (match && match[1]) {
              const mod = JSON.parse(match[1])
              if (mod.channelId && !modMap.has(mod.channelId)) modMap.set(mod.channelId, mod)
            }
          }
          if (m.content.includes('[CHANNEL_META:')) {
            const match = m.content.match(/\[CHANNEL_META:(.*?)\]/)
            if (match && match[1]) {
              const meta = JSON.parse(match[1])
              const cid = meta.channelId
              if (cid && !channelMetaMap.has(cid)) channelMetaMap.set(cid, meta)
            }
          }
        } catch {}
      })

      // Fetch the latest message for each thread
      const threads: any[] = []
      let totalDMs = 0
      let totalGroups = 0
      let totalChannels = 0
      let totalWorld = 0

      for (const item of channelCounts) {
        const cid = item.channelId
        if (cid === 'channels-directory' || cid === 'account-appeals') continue

        const latestMsg = await db.chatMessage.findFirst({
          where: { channelId: cid },
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            content: true,
            senderName: true,
            senderRole: true,
            senderId: true,
            createdAt: true,
          },
        })

        let type: 'world' | 'dm' | 'group' | 'channel' = 'world'
        let title = cid
        let subtitle = `${item._count.id} messages`
        let status = 'ACTIVE'

        if (cid === 'world-square') {
          type = 'world'
          title = 'World Square (Main Forum)'
          subtitle = 'Public community live stream'
          totalWorld++
        } else if (cid.startsWith('dm-')) {
          type = 'dm'
          title = `Direct Message: ${latestMsg?.senderName || 'Members'}`
          subtitle = `Private DM thread`
          totalDMs++
        } else {
          const meta = channelMetaMap.get(cid)
          const mod = modMap.get(cid)
          status = mod?.status || 'ACTIVE'

          if (meta?.type === 'channel') {
            type = 'channel'
            title = meta.name || cid
            subtitle = `Broadcast Channel · ${meta.badgeText || 'Official'}`
            totalChannels++
          } else {
            type = 'group'
            title = meta?.name || cid
            subtitle = `Community Group · ${meta?.category || 'General'}`
            totalGroups++
          }
        }

        threads.push({
          channelId: cid,
          type,
          title,
          subtitle,
          status,
          messageCount: item._count.id,
          lastMessage: latestMsg?.content || 'No messages',
          lastSenderName: latestMsg?.senderName || 'System',
          lastTime: latestMsg?.createdAt || item._max.createdAt,
        })
      }

      return NextResponse.json({
        threads,
        metrics: {
          totalMessages: channelCounts.reduce((acc, curr) => acc + curr._count.id, 0),
          totalThreads: threads.length,
          totalDMs,
          totalGroups,
          totalChannels,
          totalWorld,
        },
      })
    }

    // 4b. Admin Agent & Landlord Support Chats
    if (searchParams.get('action') === 'agent-chats') {
      if (!isAdmin) {
        return NextResponse.json({ error: 'Unauthorized: Admin privileges required.' }, { status: 403 })
      }

      const agentMsgs = await db.chatMessage.findMany({
        where: {
          channelId: { startsWith: 'agent_support_' },
        },
        orderBy: { createdAt: 'desc' },
      })

      const channelMap = new Map<string, any>()
      for (const msg of agentMsgs) {
        if (!channelMap.has(msg.channelId)) {
          channelMap.set(msg.channelId, {
            channelId: msg.channelId,
            userId: msg.channelId.replace('agent_support_', ''),
            lastMessage: msg.content,
            lastSenderName: msg.senderName,
            lastSenderRole: msg.senderRole,
            lastTime: msg.createdAt,
            count: 1,
          })
        } else {
          channelMap.get(msg.channelId).count++
        }
      }

      const rawThreads = Array.from(channelMap.values())

      const enrichedThreads = await Promise.all(
        rawThreads.map(async (t) => {
          const targetUser = await db.user.findUnique({
            where: { id: t.userId },
            select: {
              id: true,
              fullName: true,
              email: true,
              phone: true,
              role: true,
              ninVerified: true,
              bvnVerified: true,
            },
          })

          const listings = await db.listing.findMany({
            where: {
              property: {
                OR: [
                  { landlord: { userId: t.userId } },
                  { agent: { userId: t.userId } },
                ],
              },
            },
            include: {
              property: true,
            },
            take: 10,
          })

          return {
            ...t,
            user: targetUser,
            listings: listings.map((l: any) => ({
              id: l.id,
              title: l.property?.title,
              area: l.property?.area,
              city: l.property?.city,
              annualRent: l.annualRent,
              physicallyVerified: l.physicallyVerified,
              grade: l.physicallyVerified
                ? 'GRADE_III'
                : (targetUser?.ninVerified || targetUser?.bvnVerified)
                ? 'GRADE_II'
                : 'GRADE_I',
            })),
          }
        })
      )

      return NextResponse.json({
        success: true,
        threads: enrichedThreads,
      })
    }

    // 5. Search real existing registered accounts to direct message (DM)
    if (searchParams.get('action') === 'search-users') {
      const currentUserId = currentUser?.id
      const q = (searchParams.get('q') || '').trim()

      const where: any = {}
      if (currentUserId) {
        where.id = { not: currentUserId }
      }
      // Only Admins can start a direct conversation with Mapstar Admin.
      if (!isAdmin) {
        where.role = { not: 'ADMIN' }
      }
      if (q) {
        where.OR = isAdmin
          ? [
              { fullName: { contains: q, mode: 'insensitive' } },
              { email: { contains: q, mode: 'insensitive' } },
              { phone: { contains: q } },
            ]
          : [
              { fullName: { contains: q, mode: 'insensitive' } },
            ]
      }

      let users: any[] = []
      try {
        users = await db.user.findMany({
          where,
          take: 30,
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
            role: true,
            status: true,
            suspensionReason: true,
            avatarUrl: true,
            ninVerified: true,
            bvnVerified: true,
            createdAt: true,
          },
        })
      } catch (dbErr) {
        console.warn('[API /api/chat search-users] Prisma error, trying REST fallback', dbErr)
        const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
        const apiKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
        if (supabaseUrl && apiKey) {
          // Strip PostgREST filter-syntax characters so spaces/commas/parens
          // in a name or email can't break the or() filter. Non-admins may
          // only search by display name, matching the Prisma path.
          const safeQ = q.replace(/[*%,()'\"\\]/g, '').trim()
          const filter = !safeQ
            ? ''
            : isAdmin
              ? `&or=(fullName.ilike.*${encodeURIComponent(safeQ)}*,email.ilike.*${encodeURIComponent(safeQ)}*,phone.ilike.*${encodeURIComponent(safeQ)}*)`
              : `&fullName=ilike.*${encodeURIComponent(safeQ)}*`
          const res = await fetch(`${supabaseUrl}/rest/v1/User?select=id,fullName,email,phone,role,avatarUrl,ninVerified,bvnVerified,createdAt${filter}&order=createdAt.desc&limit=30`, {
            headers: { apikey: apiKey, Authorization: `Bearer ${apiKey}` },
          })
          if (res.ok) {
            const data = await res.json()
            users = (Array.isArray(data) ? data : []).filter(
              (u: any) => u.id !== currentUserId && (isAdmin || u.role !== 'ADMIN'),
            )
          }
        }
      }

      return NextResponse.json({
        users: users.map((u: any) => {
          const identityVerified = Boolean(u.ninVerified || u.bvnVerified)
          if (isAdmin) {
            return { ...u, identityVerified }
          }
          return {
            id: u.id,
            fullName: u.fullName,
            role: u.role,
            avatarUrl: u.avatarUrl,
            identityVerified,
            createdAt: u.createdAt,
          }
        }),
      })
    }

    // 5.4. Admin directory: landlords and agents with their listings
    if (searchParams.get('action') === 'landlords-agents') {
      if (!isAdmin) {
        return NextResponse.json({ error: 'Unauthorized: Admin privileges required.' }, { status: 403 })
      }

      const users = await db.user.findMany({
        where: { role: { in: ['LANDLORD', 'AGENT'] } },
        take: 150,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          fullName: true,
          email: true,
          phone: true,
          role: true,
          status: true,
          avatarUrl: true,
          ninVerified: true,
          bvnVerified: true,
          createdAt: true,
        },
      })

      const listers = await Promise.all(
        users.map(async (u) => {
          try {
            const listings = await db.listing.findMany({
              where: {
                property: {
                  OR: [
                    { landlord: { userId: u.id } },
                    { agent: { userId: u.id } },
                  ],
                },
              },
              take: 5,
              orderBy: { createdAt: 'desc' },
              select: {
                id: true,
                annualRent: true,
                status: true,
                property: { select: { title: true, area: true, city: true } },
              },
            })
            return {
              ...u,
              listingsCount: listings.length,
              listings: listings.map((l) => ({
                id: l.id,
                title: l.property?.title || 'Listing',
                area: l.property?.area || '',
                city: l.property?.city || '',
                annualRent: l.annualRent,
                status: l.status,
              })),
            }
          } catch {
            return { ...u, listingsCount: 0, listings: [] }
          }
        })
      )

      return NextResponse.json({ listers })
    }

    // 5.5. WhatsApp-Style User Profile fetch for card modal
    if (searchParams.get('action') === 'user-profile') {
      const targetUserId = searchParams.get('targetUserId')
      if (!targetUserId) {
        return NextResponse.json({ error: 'targetUserId is required' }, { status: 400 })
      }
      try {
        const targetUser = await db.user.findUnique({
          where: { id: targetUserId },
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
            role: true,
            status: true,
            suspensionReason: true,
            avatarUrl: true,
            ninVerified: true,
            bvnVerified: true,
            createdAt: true,
          },
        })
        if (!targetUser) {
          return NextResponse.json({ error: 'User not found' }, { status: 404 })
        }

        const listingsCount = await db.listing.count({
          where: {
            property: {
              OR: [
                { landlord: { userId: targetUserId } },
                { agent: { userId: targetUserId } },
              ],
            },
          },
        }).catch(() => 0)

        const includePrivate = isAdmin || currentUser?.id === targetUserId
        const phoneVisibility = await getUserPhoneVisibility(targetUser.id)
        const hasPhone = Boolean(targetUser.phone)
        let canRevealPhone = includePrivate
        if (!canRevealPhone && hasPhone) {
          if (phoneVisibility === 'EVERYONE') canRevealPhone = true
          else if (phoneVisibility === 'REGISTERED' && currentUser) canRevealPhone = true
          else if (phoneVisibility === 'CONNECTIONS' && currentUser) {
            canRevealPhone = await hasUserInteraction(currentUser.id, targetUser.id)
          }
        }
        return NextResponse.json({
          user: includePrivate
            ? {
                ...targetUser,
                identityVerified: Boolean(targetUser.ninVerified || targetUser.bvnVerified),
                hasPhone,
                phoneVisibility,
                canRevealPhone: hasPhone,
                listingsCount,
              }
            : {
                id: targetUser.id,
                fullName: targetUser.fullName,
                role: targetUser.role,
                status: targetUser.status,
                avatarUrl: targetUser.avatarUrl,
                identityVerified: Boolean(targetUser.ninVerified || targetUser.bvnVerified),
                createdAt: targetUser.createdAt,
                hasPhone,
                phoneVisibility,
                canRevealPhone,
                listingsCount,
              },
        })
      } catch (err: any) {
        // Pre-migration fallback (legacy enum values in DB): read role as text
        // so profile taps still work until the enum migration is applied.
        try {
          const rows = await db.$queryRaw<any[]>`
            SELECT "id", "fullName", "email", "phone", "role"::text AS "role",
                   "status", "suspensionReason", "avatarUrl", "ninVerified", "bvnVerified", "createdAt"
            FROM "User"
            WHERE "id" = ${targetUserId}
            LIMIT 1
          `
          const raw = rows?.[0]
          if (raw) {
            const includePrivate = isAdmin || currentUser?.id === targetUserId
            return NextResponse.json({
              user: includePrivate
                ? {
                    ...raw,
                    role: raw.role === 'TENANT' ? 'MEMBER' : raw.role,
                    identityVerified: Boolean(raw.ninVerified || raw.bvnVerified),
                    hasPhone: Boolean(raw.phone),
                    listingsCount: 0,
                  }
                : {
                    id: raw.id,
                    fullName: raw.fullName,
                    role: raw.role === 'TENANT' ? 'MEMBER' : raw.role,
                    status: raw.status,
                    avatarUrl: raw.avatarUrl,
                    identityVerified: Boolean(raw.ninVerified || raw.bvnVerified),
                    createdAt: raw.createdAt,
                    hasPhone: Boolean(raw.phone),
                    listingsCount: 0,
                  },
            })
          }
        } catch {}
        return NextResponse.json({ error: 'Failed to load user contacts' }, { status: 500 })
      }
    }

    // 5.6. Admin DM Surveillance: View all user direct messages on Mapstar
    if (searchParams.get('action') === 'dms') {
      if (!isAdmin) {
        return NextResponse.json({ error: 'Unauthorized: Admin privileges required.' }, { status: 403 })
      }

      try {
        const dmMessages = await db.chatMessage.findMany({
          where: {
            channelId: { startsWith: 'dm-' },
          },
          orderBy: { createdAt: 'desc' },
          take: 1000,
          select: {
            id: true,
            channelId: true,
            senderId: true,
            senderName: true,
            senderRole: true,
            content: true,
            createdAt: true,
          },
        })

        const channelMap = new Map<string, any>()
        const allUserIds = new Set<string>()

        for (const msg of dmMessages) {
          // Hide signaling/control rows from surveillance previews and counts.
          if (
            msg.content.startsWith('[INCOMING_CALL:') ||
            msg.content.startsWith('[CALL_INITIATE:') ||
            msg.content.startsWith('[CALL_SIGNAL:') ||
            msg.content.startsWith('[CALL_STATUS:')
          ) {
            continue
          }

          if (!channelMap.has(msg.channelId)) {
            const clean = msg.channelId.replace('dm-', '')
            const parts = clean.includes('__') ? clean.split('__') : clean.split('-')
            const user1Id = parts[0]
            const user2Id = parts[1] || parts[0]
            if (user1Id) allUserIds.add(user1Id)
            if (user2Id) allUserIds.add(user2Id)

            channelMap.set(msg.channelId, {
              channelId: msg.channelId,
              user1Id,
              user2Id,
              latestMessage: msg,
              count: 1,
            })
          } else {
            const existing = channelMap.get(msg.channelId)
            existing.count += 1
          }
        }

        const usersList = allUserIds.size > 0
          ? await db.user.findMany({
              where: { id: { in: Array.from(allUserIds) } },
              select: {
                id: true,
                fullName: true,
                email: true,
                phone: true,
                role: true,
                avatarUrl: true,
                ninVerified: true,
                bvnVerified: true,
                createdAt: true,
              },
            })
          : []

        const userMap = new Map(usersList.map((u) => [u.id, u]))

        const adminDMs = Array.from(channelMap.values()).map((item) => {
          const u1 = userMap.get(item.user1Id)
          const u2 = userMap.get(item.user2Id)
          const latest = item.latestMessage

          const name1 = u1?.fullName || u1?.email || item.user1Id
          const name2 = u2?.fullName || u2?.email || item.user2Id

          return {
            id: item.channelId,
            channelId: item.channelId,
            user1: u1 || { id: item.user1Id, fullName: name1, role: 'MEMBER' },
            user2: u2 || { id: item.user2Id, fullName: name2, role: 'MEMBER' },
            title: `${name1} ↔ ${name2}`,
            lastMessage: cleanChatPreview(latest.content),
            lastTime: latest.createdAt,
            messageCount: item.count,
            senderName: latest.senderName,
            senderRole: latest.senderRole,
          }
        })

        return NextResponse.json({ dms: adminDMs })
      } catch (err: any) {
        console.error('[API /api/chat admin dms error]', err)
        return NextResponse.json({ dms: [] })
      }
    }

    // 6. Discover logged-in user's direct messages (DMs)
    if (searchParams.get('action') === 'my-dms') {
      if (!currentUser) {
        return NextResponse.json({ dms: [] })
      }

      try {
        const dmMessages = await db.chatMessage.findMany({
          where: {
            channelId: { startsWith: 'dm-', contains: currentUser.id },
          },
          orderBy: { createdAt: 'desc' },
          take: 400,
          select: {
            id: true,
            channelId: true,
            senderId: true,
            senderName: true,
            senderRole: true,
            content: true,
            createdAt: true,
          },
        })

        const channelMap = new Map<string, any>()
        const otherUserIds = new Set<string>()

        for (const msg of dmMessages) {
          // Skip signaling/control rows so an incoming-call record never shows
          // up as a DM preview or creates a phantom conversation.
          if (
            msg.content.startsWith('[INCOMING_CALL:') ||
            msg.content.startsWith('[CALL_INITIATE:') ||
            msg.content.startsWith('[CALL_SIGNAL:') ||
            msg.content.startsWith('[CALL_STATUS:')
          ) {
            continue
          }

          if (!channelMap.has(msg.channelId)) {
            const clean = msg.channelId.replace('dm-', '')
            const parts = clean.includes('__') ? clean.split('__') : clean.split('-')
            const otherId = parts.find((p) => p !== currentUser.id) || (parts[0] === currentUser.id ? parts[1] : parts[0])
            if (otherId) otherUserIds.add(otherId)

            channelMap.set(msg.channelId, {
              channelId: msg.channelId,
              otherUserId: otherId,
              latestMessage: msg,
              incomingTimestamps:
                msg.senderId !== currentUser.id ? [new Date(msg.createdAt).getTime()] : [],
            })
          } else if (msg.senderId !== currentUser.id) {
            channelMap.get(msg.channelId).incomingTimestamps.push(new Date(msg.createdAt).getTime())
          }
        }

        const otherUsers = otherUserIds.size > 0
          ? await db.user.findMany({
              where: { id: { in: Array.from(otherUserIds) } },
              select: {
                id: true,
                fullName: true,
                email: true,
                phone: true,
                role: true,
                avatarUrl: true,
                ninVerified: true,
                bvnVerified: true,
              },
            })
          : []

        const userMap = new Map(otherUsers.map((u) => [u.id, u]))

        // Mark DMs with incoming messages as delivered for the current user, and
        // load receipt rows so we can show WhatsApp-style ticks in the DM list.
        // Read receipts first so we only write when the peer sent something new
        // since our last delivered acknowledgement (polling must not write rows).
        const dmItems = Array.from(channelMap.values())
        const receiptRows =
          dmItems.length > 0
            ? await db.chatMessage
                .findMany({
                  where: {
                    channelId: { in: dmItems.map((i) => `dmr-${i.channelId}`) },
                  },
                  select: { channelId: true, senderId: true, content: true },
                })
                .catch(() => [])
            : []

        const receiptMap = new Map<string, { deliveredAt?: string | null; readAt?: string | null }>()
        for (const row of receiptRows) {
          const parsed = extractBracketJson(row.content, 'DM_RECEIPT')
          if (parsed) {
            receiptMap.set(`${row.channelId}:${row.senderId}`, parsed)
          }
        }

        const needsDeliveredMark = dmItems.filter((item) => {
          if (item.latestMessage.senderId === currentUser.id) return false
          const myReceipt = receiptMap.get(`dmr-${item.channelId}:${currentUser.id}`)
          if (!myReceipt?.deliveredAt) return true
          const deliveredMs = new Date(myReceipt.deliveredAt).getTime()
          if (Number.isNaN(deliveredMs)) return true
          return deliveredMs < new Date(item.latestMessage.createdAt).getTime()
        })
        if (needsDeliveredMark.length > 0) {
          await Promise.allSettled(
            needsDeliveredMark.map((item) =>
              upsertDmReceipt(item.channelId, currentUser.id, 'delivered')
            )
          )
        }

        const readReceiptsMap = await getUsersReadReceiptsMap([
          currentUser.id,
          ...dmItems.map((i) => i.otherUserId).filter(Boolean) as string[],
        ])
        const myReceiptsEnabled = readReceiptsMap.get(currentUser.id) !== false

        const myDms = dmItems.map((item) => {
          const u = item.otherUserId ? userMap.get(item.otherUserId) : null
          const latest = item.latestMessage
          const fromMe = latest.senderId === currentUser.id
          const peerReceipt = item.otherUserId
            ? receiptMap.get(`dmr-${item.channelId}:${item.otherUserId}`)
            : undefined
          const myReceipt = receiptMap.get(`dmr-${item.channelId}:${currentUser.id}`)
          const latestTime = new Date(latest.createdAt).getTime()
          const peerReceiptsEnabled = item.otherUserId
            ? readReceiptsMap.get(item.otherUserId) !== false
            : true

          let lastMessageStatus: 'read' | 'delivered' | 'sent' | undefined
          if (fromMe) {
            const peerReadMs = peerReceipt?.readAt ? new Date(peerReceipt.readAt).getTime() : 0
            const peerDeliveredMs = peerReceipt?.deliveredAt
              ? new Date(peerReceipt.deliveredAt).getTime()
              : 0
            if (myReceiptsEnabled && peerReceiptsEnabled && peerReadMs >= latestTime) lastMessageStatus = 'read'
            else if (peerDeliveredMs >= latestTime) lastMessageStatus = 'delivered'
            else lastMessageStatus = 'sent'
          }

          const myReadMs = myReceipt?.readAt ? new Date(myReceipt.readAt).getTime() : 0
          const unreadCount = (item.incomingTimestamps || []).filter((ts: number) => ts > myReadMs).length
          const isUnread = unreadCount > 0

          return {
            id: item.channelId,
            channelId: item.channelId,
            otherUserId: item.otherUserId,
            name: u?.fullName || u?.email || (latest.senderId !== currentUser.id ? latest.senderName : 'User'),
            role: u?.role || latest.senderRole || 'MEMBER',
            avatarUrl: u?.avatarUrl,
            verified: Boolean(u?.ninVerified || u?.bvnVerified),
            lastMessage: cleanChatPreview(latest.content),
            lastTime: latest.createdAt,
            unread: isUnread,
            unreadCount,
            lastMessageFromMe: fromMe,
            lastMessageStatus,
          }
        })

        return NextResponse.json({ dms: myDms })
      } catch (err: any) {
        console.error('[API /api/chat my-dms error]', err)
        return NextResponse.json({ dms: [] })
      }
    }

    // 7. Regular channel messages fetch
    const channelId = searchParams.get('channelId') || 'world-square'
    const accessCheck = await authorizeChannelAccess({
      channelId,
      userId: currentUser?.id,
      isAdmin,
    })
    if (!accessCheck.allowed) {
      return NextResponse.json({ error: accessCheck.error }, { status: accessCheck.status || 403 })
    }

    const limit = parseInt(searchParams.get('limit') || '100', 10)
    const latestOnly = searchParams.get('latest') === '1'

    const rawMessages = await db.chatMessage.findMany({
      where: { channelId },
      orderBy: { createdAt: latestOnly ? 'desc' : 'asc' },
      take: latestOnly ? 10 : Math.min(limit, 300),
      select: {
        id: true,
        channelId: true,
        senderId: true,
        senderName: true,
        senderRole: true,
        content: true,
        createdAt: true,
      },
    })

    // Never expose internal signaling/control rows as chat bubbles. Call logs
    // are kept so the "Voice call" card still renders after a call.
    const visibleMessages = rawMessages.filter(
      (m) =>
        !m.content.startsWith('[INCOMING_CALL:') &&
        !m.content.startsWith('[CALL_INITIATE:') &&
        !m.content.startsWith('[CALL_SIGNAL:') &&
        !m.content.startsWith('[CALL_STATUS:')
    )
    const messages = latestOnly ? visibleMessages.slice(0, 1).reverse() : visibleMessages

    // Fetch channel metadata & moderation info if applicable
    let channelMeta: any = null
    if (channelId !== 'world-square' && !channelId.startsWith('dm-')) {
      const channelDirectoryMsgs = await db.chatMessage.findMany({
        where: {
          channelId: 'channels-directory',
          content: { contains: channelId },
        },
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: { content: true, senderId: true, senderName: true },
      }).catch(() => [])

      let status = 'ACTIVE'
      let reason: string | null = null
      let suspendedUntil: string | null = null
      let creatorId: string | null = null
      let channelType = channelId.startsWith('channel-') ? 'channel' : 'group'

      for (const m of channelDirectoryMsgs) {
        if (!reason && m.content.includes('[MODERATION_META:')) {
          try {
            const match = m.content.match(/\[MODERATION_META:(.*?)\]/)
            if (match && match[1]) {
              const mod = JSON.parse(match[1])
              if (mod.channelId === channelId) {
                if (mod.status === 'SUSPENDED' && mod.suspendedUntil && new Date(mod.suspendedUntil).getTime() <= Date.now()) {
                  status = 'ACTIVE'
                } else {
                  status = mod.status
                  reason = mod.reason
                  suspendedUntil = mod.suspendedUntil || null
                }
              }
            }
          } catch {}
        }
        if (!creatorId && m.content.includes('[CHANNEL_META:')) {
          try {
            const match = m.content.match(/\[CHANNEL_META:(.*?)\]/)
            if (match && match[1]) {
              const metaData = JSON.parse(match[1])
              if (metaData.channelId === channelId || metaData.id === channelId) {
                creatorId = metaData.creatorId || m.senderId
                channelType = metaData.type || (channelId.startsWith('channel-') ? 'channel' : 'group')
              }
            }
          } catch {}
        }
      }
      channelMeta = { status, reason, suspendedUntil, creatorId, channelType }
    }

    let dmReceipt: { peerDeliveredAt: string | null; peerReadAt: string | null } | null = null
    if (channelId.startsWith('dm-') && currentUser && !latestOnly) {
      // Only advance our read receipt when there is actually a newer incoming
      // message. Previously every poll rewrote the receipt in a serializable
      // transaction, making an idle open chat hammer the database.
      const [peerRow, myReceiptRow, myReceiptsEnabled] = await Promise.all([
        db.chatMessage
          .findFirst({
            where: {
              channelId: `dmr-${channelId}`,
              senderId: { not: currentUser.id },
            },
            select: { senderId: true, content: true },
          })
          .catch(() => null),
        db.chatMessage
          .findFirst({
            where: {
              channelId: `dmr-${channelId}`,
              senderId: currentUser.id,
            },
            select: { content: true },
          })
          .catch(() => null),
        getUserReadReceipts(currentUser.id),
      ])
      let latestIncomingMs = 0
      for (const m of rawMessages) {
        if (m.senderId === currentUser.id) continue
        if (
          m.content.startsWith('[INCOMING_CALL:') ||
          m.content.startsWith('[CALL_INITIATE:') ||
          m.content.startsWith('[CALL_SIGNAL:') ||
          m.content.startsWith('[CALL_STATUS:')
        ) {
          continue
        }
        const ms = new Date(m.createdAt).getTime()
        if (ms > latestIncomingMs) latestIncomingMs = ms
      }
      const parsedMine = myReceiptRow
        ? extractBracketJson(myReceiptRow.content, 'DM_RECEIPT')
        : null
      const myReadMs = parsedMine?.readAt ? new Date(parsedMine.readAt).getTime() : 0
      if (latestIncomingMs > myReadMs) {
        await upsertDmReceipt(channelId, currentUser.id, 'read')
      }
      if (peerRow) {
        const parsed = extractBracketJson(peerRow.content, 'DM_RECEIPT')
        if (parsed) {
          const peerReceiptsEnabled = peerRow.senderId
            ? await getUserReadReceipts(peerRow.senderId)
            : true
          dmReceipt = {
            peerDeliveredAt: parsed.deliveredAt || null,
            peerReadAt: myReceiptsEnabled && peerReceiptsEnabled ? parsed.readAt || null : null,
          }
        }
      }
    }

    return NextResponse.json({ messages, channelMeta, dmReceipt })
  } catch (error: any) {
    console.error('[API /api/chat GET error]', error)
    return NextResponse.json({ error: 'Failed to fetch messages' }, { status: 500 })
  }
}

/**
 * POST /api/chat
 * Handles message posting, channel creation, moderation, membership, and appeals.
 */
export async function POST(req: NextRequest) {
  try {
    let adminSession = null
    let user = null
    try { adminSession = await getAdminSession() } catch {}
    try { user = await getUserSession() } catch {}

    const body = await req.json().catch(() => ({}))
    const action = typeof body?.action === 'string' ? body.action : ''

    const postLimit = await checkRateLimit(req, {
      prefix: 'chat-post',
      maxAttempts: 120,
      windowMs: 60 * 1000,
    })
    if (!postLimit.allowed) {
      return NextResponse.json(
        { error: 'Too many chat requests. Please wait a moment.' },
        { status: 429, headers: { 'Retry-After': String(postLimit.retryAfterSeconds) } }
      )
    }

    if (!user && action === 'submit-appeal') {
      const appealToken = req.headers.get('x-appeal-token')
      const tokenData = verifyAppealToken(appealToken)
      if (tokenData?.userId) {
        try {
          const u = await db.user.findUnique({
            where: { id: tokenData.userId },
            select: { id: true, email: true, fullName: true, phone: true, role: true, status: true, suspensionReason: true },
          })
          if (u) user = u
        } catch {}
      }
    }

    if (!user && !adminSession) {
      return NextResponse.json({ error: 'Unauthorized: User session required' }, { status: 401 })
    }
    const isAdmin = Boolean(adminSession || (user && user.role === 'ADMIN'))

    // Safety: Enforce account-level moderation (Personal account ban or suspension)
    // Exception: sanctioned users MUST be able to submit an appeal!
    if (action !== 'submit-appeal' && user && !isAdmin && ((user as any).status === 'BANNED' || (user as any).status === 'SUSPENDED')) {
      const isBanned = (user as any).status === 'BANNED'
      const reason = (user as any).suspensionReason || 'Terms of Service violation'
      return NextResponse.json(
        {
          error: isBanned
            ? `Your personal account has been permanently banned by Mapstar Trust & Safety. Reason: ${reason}`
            : `Your personal account has been temporarily suspended by Mapstar Trust & Safety. Reason: ${reason}`,
          accountStatus: (user as any).status,
          suspensionReason: reason,
        },
        { status: 403 }
      )
    }

    // 0a. Admin broadcast: write an official announcement into each target
    // user's DM thread and fan it out as a push notification.
    if (action === 'admin-broadcast') {
      if (!isAdmin) {
        return NextResponse.json({ error: 'Unauthorized: Admin privileges required.' }, { status: 403 })
      }
      const message = typeof body.message === 'string' ? body.message.trim() : ''
      if (!message) {
        return NextResponse.json({ error: 'Broadcast message is required.' }, { status: 400 })
      }
      if (message.length > 2000) {
        return NextResponse.json({ error: 'Broadcast message is too long (max 2000 characters).' }, { status: 400 })
      }
      const audience = ['ALL', 'MEMBER', 'LANDLORD', 'AGENT'].includes(body.audience)
        ? body.audience
        : 'ALL'

      const adminId = await resolveValidAdminSenderId(user)
      let safeAdminId = adminId
      try {
        const exists = await db.user.findUnique({ where: { id: adminId }, select: { id: true } })
        if (!exists) safeAdminId = await resolveValidAdminSenderId(null)
      } catch {}
      const adminName =
        (user && (user.fullName || user.email)) || 'Mapstar Admin'

      const recipients = await db.user.findMany({
        where:
          audience === 'ALL'
            ? { role: { not: 'ADMIN' } }
            : { role: audience as any },
        select: { id: true },
      })

      if (recipients.length === 0) {
        return NextResponse.json({ success: true, count: 0 })
      }

      const data = recipients.map((r) => ({
        channelId: `dm-${[safeAdminId, r.id].sort().join('__')}`,
        senderId: safeAdminId,
        senderName: adminName,
        senderRole: 'ADMIN' as any,
        content: message,
      }))

      // Chunk the insert so a broadcast to a large user base never exceeds the
      // database's bound-parameter limit.
      for (let i = 0; i < data.length; i += 500) {
        await db.chatMessage.createMany({ data: data.slice(i, i + 500) })
      }

      after(async () => {
        await notifyUsersOutsideApp(recipients.map((r) => r.id), {
          title: '📢 Mapstar Announcement',
          body: message.slice(0, 160),
          url: '/?tab=chat',
          tab: 'dms',
        }).catch(() => {})
      })

      return NextResponse.json({ success: true, count: recipients.length })
    }

    // 0. Create Announcement Channel or Community Group
    if (action === 'create-channel' || action === 'create-group') {
      if (!user) {
        return NextResponse.json({ error: 'You must be signed in to create a channel or group.' }, { status: 401 })
      }
      const { channelId, name, badgeText, category, desc } = body
      const channelType = action === 'create-channel' ? 'channel' : 'group'
      if (body.type !== undefined && body.type !== channelType) {
        return NextResponse.json({ error: 'Channel type does not match the requested creation action.' }, { status: 400 })
      }
      if (!isSafePublicChannelId(channelId) || !channelId.startsWith(`${channelType}-`)) {
        return NextResponse.json(
          { error: `Channel ID must start with ${channelType}- and contain only letters, numbers, hyphens or underscores.` },
          { status: 400 }
        )
      }
      const cleanName = cleanField(name, 80)
      if (cleanName.length < 2) {
        return NextResponse.json({ error: 'Channel name must be at least 2 characters.' }, { status: 400 })
      }
      const cleanDesc = cleanField(desc, 500) || (channelType === 'channel' ? 'Official broadcast channel' : 'Public community group')
      const cleanBadge = cleanField(badgeText, 30) || (channelType === 'channel' ? 'BROADCAST' : 'Community')
      const cleanCategory = cleanField(category, 40) || 'General'

      if (await findChannelMeta(channelId)) {
        return NextResponse.json({ error: 'A channel or group with that ID already exists.' }, { status: 409 })
      }

      const welcomeContent = channelType === 'channel'
        ? `[PUBLIC BROADCAST CHANNEL] Welcome to "${cleanName}"! Official vacancy drops, verified notices, and property updates will be broadcasted here.`
        : `[PUBLIC GROUP CREATED] Welcome to "${cleanName}"! This is a public community group open to all members on Mapstar.`

      // 1. Write the metadata entry to channels-directory
      await db.chatMessage.create({
        data: {
          channelId: 'channels-directory',
          senderId: user.id,
          senderName: user.fullName || user.email,
          senderRole: user.role,
          content: `[CHANNEL_META:${JSON.stringify({
            channelId,
            type: channelType,
            name: cleanName,
            badgeText: cleanBadge,
            category: cleanCategory,
            desc: cleanDesc,
            creatorId: user.id,
            creatorName: user.fullName || user.email,
            isPublic: true,
            status: 'ACTIVE',
            createdAt: new Date().toISOString(),
          })}]`,
        },
      })

      // 2. Write the initial welcome message in the channel itself
      await db.chatMessage.create({
        data: {
          channelId,
          senderId: user.id,
          senderName: user.fullName || user.email,
          senderRole: user.role,
          content: welcomeContent,
        },
      })

      // 3. Automatically record the creator as a joined member
      await db.chatMessage.create({
        data: {
          channelId: 'channels-directory',
          senderId: user.id,
          senderName: user.fullName || user.email,
          senderRole: user.role,
          content: `[MEMBERSHIP_META:${JSON.stringify({
            userId: user.id,
            userName: user.fullName || user.email,
            channelId,
            action: 'join',
            updatedAt: new Date().toISOString(),
          })}]`,
        },
      })

      return NextResponse.json({
        success: true,
        channelId,
        channel: {
          id: channelId,
          name: cleanName,
          badgeText: cleanBadge,
          category: cleanCategory,
          desc: cleanDesc,
          createdBy: user.fullName || user.email,
          creatorId: user.id,
          createdAt: new Date().toISOString(),
          subscribers: '1 subscriber',
          membersCount: 1,
          hasJoined: true,
          hasSubscribed: true,
          status: 'ACTIVE',
        },
        message: `${channelType === 'channel' ? 'Announcement channel' : 'Community group'} "${cleanName}" created successfully!`,
      })
    }

    // 1. Join / Leave Group or Subscribe / Unsubscribe Channel
    if (action === 'join' || action === 'leave') {
      if (!user) {
        return NextResponse.json({ error: 'You must be signed in to join or leave a group.' }, { status: 401 })
      }
      const { channelId } = body
      if (!isSafePublicChannelId(channelId)) {
        return NextResponse.json({ error: 'A valid channel or group ID is required' }, { status: 400 })
      }
      if (!(await findChannelMeta(channelId))) {
        return NextResponse.json({ error: 'Channel or group not found.' }, { status: 404 })
      }

      // Check if channel is banned or suspended - interactions locked
      const modCheck = await db.chatMessage.findMany({
        where: {
          channelId: 'channels-directory',
          content: { contains: channelId },
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: { content: true },
      }).catch(() => [])

      for (const m of modCheck) {
        if (m.content.includes('[MODERATION_META:')) {
          try {
            const match = m.content.match(/\[MODERATION_META:(.*?)\]/)
            if (match && match[1]) {
              const mod = JSON.parse(match[1])
              if (mod.channelId === channelId) {
                if (mod.status === 'BANNED') {
                  return NextResponse.json({ error: 'This channel has been banned by Trust & Safety. Interactions are disabled.' }, { status: 403 })
                }
                if (mod.status === 'SUSPENDED') {
                  if (!mod.suspendedUntil || new Date(mod.suspendedUntil).getTime() > Date.now()) {
                    return NextResponse.json({ error: 'This channel is currently suspended. Interactions are disabled.' }, { status: 403 })
                  }
                }
                if (mod.status === 'DELETED') {
                  return NextResponse.json({ error: 'This channel has been deleted.' }, { status: 404 })
                }
              }
            }
          } catch {}
        }
      }

      await db.chatMessage.create({
        data: {
          channelId: 'channels-directory',
          senderId: user.id,
          senderName: user.fullName || user.email,
          senderRole: user.role,
          content: `[MEMBERSHIP_META:${JSON.stringify({
            userId: user.id,
            userName: user.fullName || user.email,
            channelId,
            action,
            updatedAt: new Date().toISOString(),
          })}]`,
        },
      })

      return NextResponse.json({
        success: true,
        action,
        channelId,
        message: action === 'join' ? 'Joined successfully!' : 'Left group successfully.',
      })
    }

    // 2. Admin Moderation: Ban, Suspend, Reinstate, or Delete a group
    if (action === 'moderate-channel') {
      if (!isAdmin) {
        return NextResponse.json({ error: 'Unauthorized: Admin privileges required to moderate groups.' }, { status: 403 })
      }
      const { channelId, status, reason, suspendedUntil, durationDays } = body // status: 'ACTIVE' | 'SUSPENDED' | 'BANNED' | 'DELETED'
      if (typeof channelId !== 'string' || !channelId.trim() || channelId.length > 120) {
        return NextResponse.json({ error: 'Valid Channel ID is required' }, { status: 400 })
      }
      if (typeof status !== 'string' || !MODERATION_STATUSES.has(status)) {
        return NextResponse.json({ error: 'Invalid moderation status' }, { status: 400 })
      }

      let finalSuspendedUntil: string | null = null
      if (status === 'SUSPENDED') {
        if (suspendedUntil) {
          const parsed = new Date(suspendedUntil)
          if (Number.isNaN(parsed.getTime())) {
            return NextResponse.json({ error: 'Invalid suspension expiry.' }, { status: 400 })
          }
          finalSuspendedUntil = parsed.toISOString()
        } else if (durationDays !== undefined) {
          const days = Number(durationDays)
          if (!Number.isFinite(days) || days <= 0 || days > 3650) {
            return NextResponse.json({ error: 'Invalid suspension duration.' }, { status: 400 })
          }
          finalSuspendedUntil = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString()
        }
      }

      const adminSenderId = await resolveValidAdminSenderId(user)
      await db.chatMessage.create({
        data: {
          channelId: 'channels-directory',
          senderId: adminSenderId,
          senderName: user?.fullName || 'Mapstar Trust & Safety',
          senderRole: 'ADMIN',
          content: `[MODERATION_META:${JSON.stringify({
            channelId,
            status,
            reason: reason || 'Trust & Safety policy enforcement',
            suspendedUntil: finalSuspendedUntil,
            moderatedBy: user?.email || 'admin',
            moderatedAt: new Date().toISOString(),
          })}]`,
        },
      })

      // If action is delete, optionally purge all messages in that channel
      if (status === 'DELETED') {
        await db.chatMessage.deleteMany({
          where: { channelId },
        }).catch(() => {})
      }

      return NextResponse.json({
        success: true,
        channelId,
        status,
        message: `Group ${channelId} has been set to ${status}.`,
      })
    }

    // 3. Creator & Personal Account Appeals
    if (action === 'submit-appeal') {
      if (!user) {
        return NextResponse.json({ error: 'You must be signed in (or verified via login) to submit an appeal.' }, { status: 401 })
      }
      const {
        appealType,
        channelId,
        channelName,
        channelType,
        explanation,
        contactPhone,
        contactEmail,
        sanctionType,
        sanctionReason,
      } = body

      const explanationText = cleanField(explanation, 5000)
      if (!explanationText) {
        return NextResponse.json({ error: 'Appeal explanation is required.' }, { status: 400 })
      }
      const safeContactPhone = cleanField(contactPhone, 40)
      const safeContactEmail = cleanField(contactEmail, 254)
      const safeSanctionReason = cleanField(sanctionReason, 500)
      const safeChannelNameInput = cleanField(channelName, 80)
      const safeAppealType = appealType === 'ACCOUNT' ? 'ACCOUNT' : 'CHANNEL'

      // 3a. Personal Account Ban / Suspension Appeal
      if (safeAppealType === 'ACCOUNT') {
        const dbUser = await db.user.findUnique({
          where: { id: user.id },
          select: { id: true, email: true, fullName: true, phone: true, role: true, status: true, suspensionReason: true },
        })
        if (!dbUser) {
          return NextResponse.json({ error: 'Account record not found.' }, { status: 404 })
        }
        const currentStatus = ((dbUser as any).status || 'ACTIVE') as string
        if (currentStatus !== 'BANNED' && currentStatus !== 'SUSPENDED') {
          return NextResponse.json(
            { error: 'Your account is currently active and does not require an appeal.' },
            { status: 400 }
          )
        }

        const appealId = `app_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`
        const now = new Date().toISOString()
        await db.chatMessage.create({
          data: {
            channelId: 'account-appeals',
            senderId: dbUser.id,
            senderName: dbUser.fullName || dbUser.email,
            senderRole: dbUser.role,
            content: `[APPEAL_META:${JSON.stringify({
              appealId,
              appealType: 'ACCOUNT',
              userId: dbUser.id,
              userRole: dbUser.role,
              ownerId: dbUser.id,
              ownerName: dbUser.fullName || dbUser.email,
              ownerEmail: safeContactEmail || dbUser.email || '',
              ownerPhone: safeContactPhone || dbUser.phone || '',
              sanctionType: currentStatus === 'SUSPENDED' ? 'SUSPENDED' : 'BANNED',
              sanctionReason: (dbUser as any).suspensionReason || safeSanctionReason || 'Terms of Service violation',
              explanation: explanationText,
              status: 'PENDING',
              createdAt: now,
              updatedAt: now,
            })}]`,
          },
        })

        return NextResponse.json({
          success: true,
          appealId,
          appealType: 'ACCOUNT',
          message: 'Your account appeal has been received in Star Power for Admin review.',
        })
      }

      // 3b. Group / Channel Appeal
      if (typeof channelId !== 'string' || !channelId.trim() || channelId.length > 120) {
        return NextResponse.json({ error: 'A valid Channel ID and appeal explanation are required.' }, { status: 400 })
      }
      const appealChannelId = channelId.trim()

      // Verify the channel exists and that the caller is its original creator.
      const meta = await findChannelMeta(appealChannelId)
      if (!meta) {
        return NextResponse.json({ error: 'Channel or group not found.' }, { status: 404 })
      }
      const creatorId = typeof meta.creatorId === 'string' ? meta.creatorId : null
      const creatorEmail = typeof meta.creatorEmail === 'string' ? meta.creatorEmail.toLowerCase() : null
      const verifiedCreator =
        user.role === 'ADMIN' ||
        (creatorId && creatorId === user.id) ||
        (creatorEmail && user.email && creatorEmail === user.email.toLowerCase())
      if (!verifiedCreator) {
        return NextResponse.json(
          { error: 'Unauthorized: Only the creator of this group or channel can submit an appeal to the Admin Review Board.' },
          { status: 403 }
        )
      }

      const appealId = `app_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`
      await db.chatMessage.create({
        data: {
          channelId: 'channels-directory',
          senderId: user.id,
          senderName: user.fullName || user.email,
          senderRole: user.role,
          content: `[APPEAL_META:${JSON.stringify({
            appealId,
            appealType: 'CHANNEL',
            channelId: appealChannelId,
            channelName: safeChannelNameInput || meta.name || appealChannelId,
            channelType: meta.type === 'channel' ? 'channel' : 'group',
            ownerId: user.id,
            ownerName: user.fullName || user.email,
            ownerEmail: safeContactEmail || user.email,
            ownerPhone: safeContactPhone || user.phone || '',
            sanctionType: sanctionType === 'BANNED' ? 'BANNED' : 'SUSPENDED',
            sanctionReason: safeSanctionReason || 'Terms violation',
            explanation: explanationText,
            status: 'PENDING',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          })}]`,
        },
      })

      return NextResponse.json({
        success: true,
        appealId,
        appealType: 'CHANNEL',
        message: 'Your appeal has been submitted to the Admin Review Board.',
      })
    }

    // 3c. Admin Respond to Appeal (send a visible response message to the user without necessarily closing the appeal)
    if (action === 'respond-appeal') {
      if (!isAdmin) {
        return NextResponse.json({ error: 'Unauthorized: Admin privileges required to respond to appeals.' }, { status: 403 })
      }
      const { appealId: rawAppealId, message } = body
      const safeAppealId = cleanField(rawAppealId, 100)
      const safeMessage = cleanField(message, 2000)
      if (!/^app_[A-Za-z0-9_-]+$/.test(safeAppealId) || !safeMessage) {
        return NextResponse.json({ error: 'Valid Appeal ID and response message are required.' }, { status: 400 })
      }

      const appealRecord = await db.chatMessage.findFirst({
        where: {
          content: { contains: `"appealId":"${safeAppealId}"` },
        },
        select: { channelId: true, content: true },
      }).catch(() => null)

      const senderId = await resolveValidAdminSenderId(user)
      const responseId = `resp_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`
      const responseObj = {
        responseId,
        appealId: safeAppealId,
        message: safeMessage,
        respondedBy: adminSession?.email || user?.email || 'admin',
        respondedByName: user?.fullName || 'Mapstar Trust & Safety',
        respondedAt: new Date().toISOString(),
      }

      await db.chatMessage.create({
        data: {
          channelId: appealRecord?.channelId || 'channels-directory',
          senderId,
          senderName: responseObj.respondedByName,
          senderRole: 'ADMIN',
          content: `[APPEAL_RESPONSE:${JSON.stringify(responseObj)}]`,
        },
      })

      return NextResponse.json({
        success: true,
        response: responseObj,
        message: 'Response sent to user.',
      })
    }

    // 4. Admin Resolve Appeal: Approve or Reject an appeal (supports both Account Bans & Group/Channel Appeals)
    if (action === 'resolve-appeal') {
      if (!isAdmin) {
        return NextResponse.json({ error: 'Unauthorized: Admin privileges required to resolve appeals.' }, { status: 403 })
      }
      const { appealId: rawAppealId, channelId, decision, adminNotes } = body // decision: 'APPROVE' | 'REJECT'
      const safeAppealId = cleanField(rawAppealId, 100)
      if (!/^app_[A-Za-z0-9_-]+$/.test(safeAppealId) || (decision !== 'APPROVE' && decision !== 'REJECT')) {
        return NextResponse.json({ error: 'Valid Appeal ID and decision (APPROVE/REJECT) are required' }, { status: 400 })
      }
      const appealId = safeAppealId
      const safeAdminNotes = cleanField(adminNotes, 2000)
      const safeChannelId = cleanField(channelId, 120)

      const appealRecord = await db.chatMessage.findFirst({
        where: {
          AND: [
            { content: { contains: '[APPEAL_META:' } },
            { content: { contains: `"appealId":"${safeAppealId}"` } },
          ],
        },
        select: { channelId: true, content: true },
      }).catch(() => null)

      const meta = appealRecord ? extractBracketJson(appealRecord.content, 'APPEAL_META') : null
      const appealType = meta?.appealType || (safeChannelId || meta?.channelId ? 'CHANNEL' : 'ACCOUNT')
      const targetChannelId = safeChannelId || meta?.channelId
      const targetUserId = meta?.userId || meta?.ownerId

      const senderId = await resolveValidAdminSenderId(user)
      const resolvedBy = adminSession?.email || user?.email || 'admin'
      const defaultNotes =
        decision === 'APPROVE'
          ? appealType === 'ACCOUNT'
            ? 'Appeal approved and your Mapstar account has been reinstated.'
            : 'Appeal approved and group reinstated.'
          : 'Appeal rejected after Trust & Safety review.'

      // Record appeal resolution
      await db.chatMessage.create({
        data: {
          channelId: appealRecord?.channelId || 'channels-directory',
          senderId,
          senderName: user?.fullName || 'Mapstar Trust & Safety',
          senderRole: 'ADMIN',
          content: `[APPEAL_RESOLUTION:${JSON.stringify({
            appealId,
            appealType,
            channelId: targetChannelId || null,
            userId: targetUserId || null,
            decision: decision === 'APPROVE' ? 'APPROVED' : 'REJECTED',
            adminNotes: safeAdminNotes || defaultNotes,
            resolvedBy,
            resolvedAt: new Date().toISOString(),
          })}]`,
        },
      })

      // If approved, automatically reinstate the account OR channel back to ACTIVE
      if (decision === 'APPROVE') {
        if (appealType === 'ACCOUNT' && targetUserId) {
          await db.user.update({
            where: { id: targetUserId },
            data: {
              status: 'ACTIVE',
              suspensionReason: null,
            },
          })
        } else if (targetChannelId) {
          await db.chatMessage.create({
            data: {
              channelId: 'channels-directory',
              senderId,
              senderName: user?.fullName || 'Mapstar Trust & Safety',
              senderRole: 'ADMIN',
              content: `[MODERATION_META:${JSON.stringify({
                channelId: targetChannelId,
                status: 'ACTIVE',
                reason: `Reinstated following approved appeal #${appealId}`,
                moderatedBy: resolvedBy,
                moderatedAt: new Date().toISOString(),
              })}]`,
            },
          })
        }
      }

      return NextResponse.json({
        success: true,
        appealId,
        appealType,
        decision,
        message:
          decision === 'APPROVE'
            ? appealType === 'ACCOUNT'
              ? `Appeal ${appealId} approved and user account reinstated.`
              : `Appeal ${appealId} approved and group reinstated.`
            : `Appeal ${appealId} rejected.`,
      })
    }

    // 4b. Channel Reporting System: Report a channel (Feature 3)
    if (action === 'report-channel') {
      if (!user) {
        return NextResponse.json({ error: 'You must be signed in to report a channel.' }, { status: 401 })
      }
      const { channelId, channelName, reason, details } = body
      if (!channelId || !reason) {
        return NextResponse.json({ error: 'Channel ID and reason are required.' }, { status: 400 })
      }

      // Prevent spam / duplicate reports in last 24h
      const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000)
      const existingReports = await db.chatMessage.findMany({
        where: {
          channelId: 'channels-directory',
          senderId: user.id,
          content: { contains: '[CHANNEL_REPORT:' },
          createdAt: { gte: oneDayAgo },
        },
        take: 10,
        select: { content: true },
      }).catch(() => [])

      const alreadyReported = existingReports.some((m) => {
        try {
          const match = m.content.match(/\[CHANNEL_REPORT:(.*?)\]/)
          if (match && match[1]) {
            const data = JSON.parse(match[1])
            return data.channelId === channelId
          }
        } catch {}
        return false
      })

      if (alreadyReported) {
        return NextResponse.json(
          { error: 'You have already submitted a report for this channel. Our moderation team is actively reviewing it.' },
          { status: 429 }
        )
      }

      const reportId = `rep_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`
      await db.chatMessage.create({
        data: {
          channelId: 'channels-directory',
          senderId: user.id,
          senderName: user.fullName || user.email,
          senderRole: user.role,
          content: `[CHANNEL_REPORT:${JSON.stringify({
            reportId,
            channelId,
            channelName: channelName || channelId,
            reporterId: user.id,
            reporterName: user.fullName || user.email,
            reporterEmail: user.email,
            reporterRole: user.role,
            reason: reason.trim(),
            details: (details || '').trim(),
            status: 'OPEN',
            createdAt: new Date().toISOString(),
          })}]`,
        },
      })

      return NextResponse.json({
        success: true,
        reportId,
        message: 'Channel report submitted successfully. Mapstar Trust & Safety will review it promptly.',
      })
    }

    // 4c. Admin Resolve Channel Report (Feature 3)
    if (action === 'resolve-channel-report') {
      if (!isAdmin) {
        return NextResponse.json({ error: 'Unauthorized: Admin privileges required.' }, { status: 403 })
      }
      const { reportId, channelId, resolution, notes, banOrSuspend } = body
      if (!reportId || !resolution) {
        return NextResponse.json({ error: 'Report ID and resolution are required.' }, { status: 400 })
      }

      const adminSenderId = await resolveValidAdminSenderId(user)
      await db.chatMessage.create({
        data: {
          channelId: 'channels-directory',
          senderId: adminSenderId,
          senderName: user?.fullName || 'Mapstar Trust & Safety',
          senderRole: 'ADMIN',
          content: `[REPORT_RESOLUTION:${JSON.stringify({
            reportId,
            channelId,
            resolution,
            notes: notes || '',
            resolvedBy: user?.email || 'admin',
            resolvedAt: new Date().toISOString(),
          })}]`,
        },
      })

      // If resolution involves banning or suspending the channel
      if (channelId && (banOrSuspend === 'BANNED' || banOrSuspend === 'SUSPENDED' || resolution === 'BANNED' || resolution === 'SUSPENDED')) {
        const targetStatus = banOrSuspend || resolution
        await db.chatMessage.create({
          data: {
            channelId: 'channels-directory',
            senderId: user?.id || 'admin-system',
            senderName: user?.fullName || 'Mapstar Trust & Safety',
            senderRole: 'ADMIN',
            content: `[MODERATION_META:${JSON.stringify({
              channelId,
              status: targetStatus,
              reason: `Action taken from report #${reportId}: ${notes || 'Policy violation'}`,
              moderatedBy: user?.email || 'admin',
              moderatedAt: new Date().toISOString(),
            })}]`,
          },
        })
      }

      return NextResponse.json({
        success: true,
        reportId,
        resolution,
        message: `Report ${reportId} marked as ${resolution}.`,
      })
    }

    // 4d. User Account Reporting System: Report a user account
    if (action === 'report-user') {
      if (!user) {
        return NextResponse.json({ error: 'You must be signed in to report a user account.' }, { status: 401 })
      }
      const { targetUserId, targetUserName, targetUserEmail, targetUserRole, reason, details } = body
      if (!targetUserId || !reason) {
        return NextResponse.json({ error: 'Target user ID and reason are required.' }, { status: 400 })
      }
      if (targetUserId === user.id) {
        return NextResponse.json({ error: 'You cannot report your own account.' }, { status: 400 })
      }

      // Prevent spam / duplicate reports against the same user in last 24h
      const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000)
      const existingReports = await db.chatMessage.findMany({
        where: {
          channelId: 'channels-directory',
          senderId: user.id,
          content: { contains: '[USER_REPORT:' },
          createdAt: { gte: oneDayAgo },
        },
        take: 10,
        select: { content: true },
      }).catch(() => [])

      const alreadyReported = existingReports.some((m) => {
        try {
          const match = m.content.match(/\[USER_REPORT:(.*?)\]/)
          if (match && match[1]) {
            const data = JSON.parse(match[1])
            return data.targetUserId === targetUserId
          }
        } catch {}
        return false
      })

      if (alreadyReported) {
        return NextResponse.json(
          { error: 'You have already submitted a report for this user. Our moderation team is actively reviewing it.' },
          { status: 429 }
        )
      }

      // Fetch target user info from DB if available to ensure accurate details
      const dbTarget = await db.user.findUnique({
        where: { id: targetUserId },
        select: { id: true, fullName: true, email: true, role: true },
      }).catch(() => null)

      const reportId = `urep_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`
      await db.chatMessage.create({
        data: {
          channelId: 'channels-directory',
          senderId: user.id,
          senderName: user.fullName || user.email,
          senderRole: user.role,
          content: `[USER_REPORT:${JSON.stringify({
            reportId,
            targetUserId,
            targetUserName: dbTarget?.fullName || targetUserName || 'Mapstar User',
            targetUserEmail: dbTarget?.email || targetUserEmail || '',
            targetUserRole: dbTarget?.role || targetUserRole || 'MEMBER',
            reporterId: user.id,
            reporterName: user.fullName || user.email,
            reporterEmail: user.email,
            reporterRole: user.role,
            reason: reason.trim(),
            details: (details || '').trim(),
            status: 'OPEN',
            createdAt: new Date().toISOString(),
          })}]`,
        },
      })

      return NextResponse.json({
        success: true,
        reportId,
        message: 'User report submitted successfully. Mapstar Trust & Safety will review this account.',
      })
    }

    // 4e. Admin Resolve User Report
    if (action === 'resolve-user-report') {
      if (!isAdmin) {
        return NextResponse.json({ error: 'Unauthorized: Admin privileges required.' }, { status: 403 })
      }
      const { reportId, targetUserId, resolution, notes, banOrSuspend } = body
      if (!reportId || !resolution) {
        return NextResponse.json({ error: 'Report ID and resolution are required.' }, { status: 400 })
      }

      const adminSenderId = await resolveValidAdminSenderId(user)
      await db.chatMessage.create({
        data: {
          channelId: 'channels-directory',
          senderId: adminSenderId,
          senderName: user?.fullName || 'Mapstar Trust & Safety',
          senderRole: 'ADMIN',
          content: `[USER_REPORT_RESOLUTION:${JSON.stringify({
            reportId,
            targetUserId,
            resolution,
            notes: notes || '',
            resolvedBy: user?.email || 'admin',
            resolvedAt: new Date().toISOString(),
          })}]`,
        },
      })

      // If resolution involves banning or suspending the user account directly in DB
      if (targetUserId && (banOrSuspend === 'BANNED' || banOrSuspend === 'SUSPENDED' || resolution === 'BANNED' || resolution === 'SUSPENDED')) {
        const targetStatus = banOrSuspend || resolution
        const dbTarget = await db.user.findUnique({ where: { id: targetUserId } }).catch(() => null)
        if (dbTarget && dbTarget.role !== 'ADMIN') {
          await db.user.update({
            where: { id: targetUserId },
            data: {
              status: targetStatus,
              suspensionReason: notes || `Account ${targetStatus.toLowerCase()} following user report #${reportId}`,
            } as any,
          })
        }
      }

      return NextResponse.json({
        success: true,
        reportId,
        resolution,
        message: `User report ${reportId} marked as ${resolution}.`,
      })
    }

    // 5. Default Message Post
    if (!user) {
      return NextResponse.json({ error: 'You must be signed in to post in chat.' }, { status: 401 })
    }

    const { channelId, content, meta, replyTo } = body
    if (!channelId || typeof channelId !== 'string' || channelId.length > 120) {
      return NextResponse.json({ error: 'Valid Channel ID is required' }, { status: 400 })
    }
    const postAccessCheck = await authorizeChannelAccess({
      channelId,
      userId: user.id,
      isAdmin,
    })
    if (!postAccessCheck.allowed) {
      return NextResponse.json({ error: postAccessCheck.error }, { status: postAccessCheck.status || 403 })
    }
    if (!content || typeof content !== 'string' || !content.trim()) {
      return NextResponse.json({ error: 'Message content cannot be empty' }, { status: 400 })
    }
    if (content.length > 5000) {
      return NextResponse.json({ error: 'Message content is too long (max 5000 characters).' }, { status: 400 })
    }

    // Only Admins can send into an Admin DM. Everyone else can read official
    // admin announcements but cannot reply.
    if (channelId.startsWith('dm-') && !isAdmin) {
      try {
        const clean = channelId.replace('dm-', '')
        const parts = clean.includes('__') ? clean.split('__') : clean.split('-')
        const otherId = parts.find((p) => p !== user.id) || (parts[0] === user.id ? parts[1] : parts[0])
        if (otherId) {
          const other = await db.user.findUnique({
            where: { id: otherId },
            select: { role: true },
          })
          if (other?.role === 'ADMIN') {
            const repliesEnabled = await getAdminRepliesEnabled(channelId).catch(() => false)
            if (!repliesEnabled) {
              return NextResponse.json(
                { error: 'You cannot message Mapstar Admin. Please use Help & Support.' },
                { status: 403 }
              )
            }
          }
        }
      } catch {}
    }

    // 1. Check Channel Moderation Status (Bans & Suspensions apply to EVERYONE including creator)
    if (!isAdmin && channelId !== 'world-square' && !channelId.startsWith('dm-') && !channelId.startsWith('agent_support_')) {
      const channelModMsgs = await db.chatMessage.findMany({
        where: {
          channelId: 'channels-directory',
          content: { contains: channelId },
        },
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: { content: true, senderId: true },
      }).catch(() => [])

      let isBanned = false
      let isSuspended = false
      let suspensionMessage = 'This channel is currently suspended by Mapstar Trust & Safety.'
      let isDeleted = false
      let channelCreatorId: string | null = null
      let channelCreatorName: string | null = null
      let channelCreatorEmail: string | null = null
      let channelType = channelId.startsWith('channel-') ? 'channel' : 'group'

      for (const m of channelModMsgs) {
        if (!isBanned && !isSuspended && !isDeleted && m.content.includes('[MODERATION_META:')) {
          try {
            const match = m.content.match(/\[MODERATION_META:(.*?)\]/)
            if (match && match[1]) {
              const mod = JSON.parse(match[1])
              if (mod.channelId === channelId) {
                if (mod.status === 'BANNED') {
                  isBanned = true
                  suspensionMessage = `This channel has been permanently banned by Mapstar Trust & Safety. Reason: ${mod.reason || 'Terms of Service violation'}`
                } else if (mod.status === 'SUSPENDED') {
                  if (mod.suspendedUntil && new Date(mod.suspendedUntil).getTime() <= Date.now()) {
                    isSuspended = false // Suspension expired, automatically active!
                  } else {
                    isSuspended = true
                    const untilText = mod.suspendedUntil ? ` until ${new Date(mod.suspendedUntil).toLocaleDateString()}` : ''
                    suspensionMessage = `This channel is currently suspended${untilText} by Mapstar Trust & Safety. Reason: ${mod.reason || 'Pending review'}`
                  }
                } else if (mod.status === 'DELETED') {
                  isDeleted = true
                }
              }
            }
          } catch {}
        }

        if (!channelCreatorId && m.content.includes('[CHANNEL_META:')) {
          try {
            const match = m.content.match(/\[CHANNEL_META:(.*?)\]/)
            if (match && match[1]) {
              const metaData = JSON.parse(match[1])
              if (metaData.channelId === channelId || metaData.id === channelId) {
                channelCreatorId = metaData.creatorId || m.senderId
                channelCreatorName = metaData.creatorName || m.senderName || null
                channelCreatorEmail = metaData.creatorEmail || null
                channelType = metaData.type || (channelId.startsWith('channel-') ? 'channel' : 'group')
              }
            }
          } catch {}
        }
      }

      if (isBanned || isDeleted) {
        return NextResponse.json({ error: suspensionMessage }, { status: 403 })
      }
      if (isSuspended) {
        return NextResponse.json({ error: suspensionMessage }, { status: 403 })
      }

      // 2. Enforce Channel Messaging Permissions (Feature 1)
      // Broadcast channels: ONLY the creator/owner can post announcements. Regular members/subscribers cannot.
      const isBroadcast = channelType === 'channel' || channelId.startsWith('channel-')
      if (isBroadcast) {
        const isOwner =
          user.id === channelCreatorId ||
          (channelCreatorEmail && user.email && channelCreatorEmail.toLowerCase() === user.email.toLowerCase())
        if (!isOwner && !isAdmin) {
          return NextResponse.json(
            { error: 'Broadcast Channel: Only the channel owner/creator is authorized to post announcements in this channel.' },
            { status: 403 }
          )
        }
      }
    }

    // Channel metadata is only created through the dedicated, validated
    // create-channel / create-group actions. Never index arbitrary client meta.

    // Format message with WhatsApp-style reply reference (Feature 6)
    let formattedContent = content.trim()
    if (replyTo && typeof replyTo === 'object' && typeof replyTo.id === 'string' && replyTo.id.trim()) {
      const cleanSnippet = (typeof replyTo.text === 'string' ? replyTo.text : '')
        .replace(/\[REPLY:.*?\]/g, '')
        .slice(0, 150)
      const replyMeta = {
        id: replyTo.id.trim().slice(0, 100),
        senderName: (typeof replyTo.senderName === 'string' ? replyTo.senderName.trim() : '').slice(0, 80) || 'User',
        text: cleanSnippet,
      }
      formattedContent = `[REPLY:${JSON.stringify(replyMeta)}]${formattedContent}`
    }

    const message = await db.chatMessage.create({
      data: {
        channelId,
        senderId: user.id,
        senderName: user.fullName || user.email,
        senderRole: user.role,
        content: formattedContent,
      },
      select: {
        id: true,
        channelId: true,
        senderId: true,
        senderName: true,
        senderRole: true,
        content: true,
        createdAt: true,
      },
    })

    // Trigger outside-the-app Web Push notification to recipients (even if app is closed / screen locked)
    try {
      const cleanSnippet = formattedContent
        .replace(/\[REPLY:.*?\]/g, '')
        .replace(/\[MEDIA:.*?\]/g, '📷 Photo')
        .slice(0, 150)

      if (channelId.startsWith('dm-')) {
        // Direct Message: find recipient ID
        const dmParts = parseDmParticipants(channelId)
        const recipientId = dmParts.find((id) => id !== user.id)
        if (recipientId) {
          // after(): a floating promise can be frozen/killed on serverless
          // once the response is sent, silently dropping the outside-app push.
          after(async () => {
            await Promise.allSettled([
              broadcastUserPoke([recipientId], channelId, 'messages'),
              notifyUsersOutsideApp([recipientId], {
                title: `${user.fullName || user.email || 'Someone'} sent you a message`,
                body: cleanSnippet,
                channelId,
                tab: 'dms',
                url: `/?tab=chat&channelId=${channelId}`,
              }).catch((err) => console.warn('[Push Dispatch Error]', err)),
            ])
          })
        }
      } else if (channelId.startsWith('group-') || channelId.startsWith('channel-')) {
        // Community Group or Announcement Channel: wake realtime clients and
        // send outside-the-app pushes after the response has been sent.
        after(async () => {
          try {
            const memberships = await db.chatMessage.findMany({
              where: {
                channelId: 'channels-directory',
                content: { contains: channelId },
              },
              take: 50,
              select: { content: true },
            })
            const recipientIds = new Set<string>()
            memberships.forEach((m) => {
              if (m.content.includes('[MEMBERSHIP_META:')) {
                try {
                  const match = m.content.match(/\[MEMBERSHIP_META:(.*?)\]/)
                  if (match && match[1]) {
                    const mem = JSON.parse(match[1])
                    if (mem.channelId === channelId && mem.userId && mem.userId !== user.id) {
                      recipientIds.add(mem.userId)
                    }
                  }
                } catch {}
              }
            })
            const tasks: Array<Promise<unknown>> = [
              broadcastGroupPoke(channelId, 'messages', Array.from(recipientIds)),
            ]
            if (recipientIds.size > 0) {
              const isBroadcast = channelId.startsWith('channel-')
              tasks.push(
                notifyUsersOutsideApp(Array.from(recipientIds), {
                  title: isBroadcast ? 'New Channel Announcement 📢' : 'New Group Message 👥',
                  body: `${user.fullName || user.email}: ${cleanSnippet}`,
                  channelId,
                  tab: isBroadcast ? 'channels' : 'groups',
                  url: `/?tab=chat&channelId=${channelId}`,
                }).catch((err) => console.warn('[Push Group Error]', err))
              )
            }
            await Promise.allSettled(tasks)
          } catch {}
        })
      } else if (channelId === 'world-square') {
        after(async () => {
          await broadcastGroupPoke('world-square', 'messages').catch(() => {})
        })
      }
    } catch (pushErr) {
      console.warn('[Push Dispatcher Warning]', pushErr)
    }

    return NextResponse.json({ message }, { status: 201 })
  } catch (error: any) {
    console.error('[API /api/chat POST error]', error)
    return NextResponse.json({ error: 'Failed to post message' }, { status: 500 })
  }
}

/**
 * DELETE /api/chat
 * Query parameters:
 * - id: Delete single message (Admin or message author)
 * - channelId & purge=true: Purge all messages in a channel (Admin)
 * - purge=true: Purge all chat messages in the database (Admin / Star Power)
 * - olderThanDays=N: Delete messages older than N days to preserve database space (Admin / Star Power)
 * - scope=dms: Clear all direct messages
 */
export async function DELETE(req: NextRequest) {
  try {
    const deleteLimit = await checkRateLimit(req, {
      prefix: 'chat-delete',
      maxAttempts: 60,
      windowMs: 60 * 1000,
    })
    if (!deleteLimit.allowed) {
      return NextResponse.json(
        { error: 'Too many requests. Please wait a moment.' },
        { status: 429, headers: { 'Retry-After': String(deleteLimit.retryAfterSeconds) } }
      )
    }

    let adminSession = null
    let user = null
    try { adminSession = await getAdminSession() } catch {}
    try { user = await getUserSession() } catch {}
    const isAdmin = Boolean(adminSession || (user && user.role === 'ADMIN'))

    const { searchParams } = new URL(req.url)
    const messageId = searchParams.get('id')
    const purge = searchParams.get('purge') === 'true'
    const channelId = searchParams.get('channelId')
    const olderThanDays = searchParams.get('olderThanDays')
    const scope = searchParams.get('scope')

    // 1. Delete single message: allowed for message author OR Admin
    if (messageId && !purge && !olderThanDays && !scope) {
      const existing = await db.chatMessage.findUnique({
        where: { id: messageId },
        select: { id: true, senderId: true },
      })

      if (!existing) {
        return NextResponse.json({ success: true, message: 'Message not found or already deleted.' })
      }

      if (!isAdmin && (!user || existing.senderId !== user.id)) {
        return NextResponse.json({ error: 'Unauthorized: You can only delete your own messages.' }, { status: 403 })
      }

      await db.chatMessage.delete({
        where: { id: messageId },
      })
      return NextResponse.json({ success: true, message: 'Message permanently deleted.' })
    }

    // 2. Admin & Star Power operations to preserve database storage
    if (!isAdmin) {
      return NextResponse.json({ error: 'Unauthorized: Admin privileges required to purge chat storage.' }, { status: 403 })
    }

    // Purge/Clear all DMs (Direct Messages) to save database storage
    if (scope === 'dms') {
      let whereClause: any = { channelId: { startsWith: 'dm-' } }
      if (olderThanDays) {
        const days = parseInt(olderThanDays, 10)
        if (!isNaN(days) && days > 0) {
          const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000)
          whereClause = { channelId: { startsWith: 'dm-' }, createdAt: { lt: cutoff } }
        }
      }

      const result = await db.chatMessage.deleteMany({
        where: whereClause,
      })
      return NextResponse.json({
        success: true,
        message: `Permanently cleared all text from ${result.count} direct messages (DMs) to preserve database space.`,
        deletedCount: result.count,
      })
    }

    // Purge messages older than N days
    if (olderThanDays) {
      const days = parseInt(olderThanDays, 10)
      if (!isNaN(days) && days > 0) {
        const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000)
        const result = await db.chatMessage.deleteMany({
          where: {
            createdAt: { lt: cutoff },
          },
        })
        return NextResponse.json({
          success: true,
          message: `Cleared ${result.count} messages older than ${days} days to preserve database space.`,
          deletedCount: result.count,
        })
      }
    }

    // Purge specific channel
    if (purge && channelId) {
      const result = await db.chatMessage.deleteMany({
        where: { channelId },
      })
      return NextResponse.json({
        success: true,
        message: `Permanently deleted all ${result.count} messages from ${channelId}.`,
        deletedCount: result.count,
      })
    }

    // Purge all chat messages in entire database
    if (purge && !channelId) {
      const result = await db.chatMessage.deleteMany({})
      return NextResponse.json({
        success: true,
        message: `Permanently wiped all ${result.count} chat messages from database.`,
        deletedCount: result.count,
      })
    }

    return NextResponse.json({ error: 'Invalid parameters for chat deletion.' }, { status: 400 })
  } catch (error: any) {
    console.error('[API /api/chat DELETE error]', error)
    return NextResponse.json({ error: 'Failed to delete chat data' }, { status: 500 })
  }
}
