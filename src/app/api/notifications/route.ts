import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getUserSession } from '@/lib/user-auth'

export const dynamic = 'force-dynamic'

async function resolveUser(req: NextRequest, body?: any) {
  let user: any = null
  try {
    user = await getUserSession()
  } catch {}

  const { searchParams } = new URL(req.url)
  const userIdQuery = searchParams.get('userId') || body?.userId
  if (!user && userIdQuery) {
    try {
      const u = await db.user.findFirst({
        where: {
          OR: [
            { id: userIdQuery },
            { email: userIdQuery },
            { phone: userIdQuery },
          ],
        },
        select: { id: true, email: true, fullName: true, role: true, phone: true },
      })
      if (u) user = u
    } catch {}
  }
  return user
}

/**
 * GET /api/notifications
 * - action=prefs: Retrieves user notification preferences
 * - action=check-unseen: Real-time background query for new unseen messages directed to this user
 */
export async function GET(req: NextRequest) {
  try {
    const user = await resolveUser(req)
    if (!user) {
      return NextResponse.json({ mutedChannels: [], notifications: [] })
    }

    const { searchParams } = new URL(req.url)
    const action = searchParams.get('action') || 'prefs'

    // Real-time check for unseen messages across DMs, joined groups, and subscribed channels
    if (action === 'check-unseen') {
      const sinceParam = searchParams.get('since')
      const sinceDate = sinceParam ? new Date(parseInt(sinceParam, 10)) : new Date(Date.now() - 35000)
      const joinedParam = searchParams.get('joined') || ''
      const clientJoinedList = joinedParam.split(',').filter(Boolean)

      // 1. Gather all channels that concern this user
      // A. DMs: Find recent DMs involving this user
      const dmRecords = await db.chatMessage.findMany({
        where: {
          channelId: { startsWith: 'dm-', contains: user.id },
          createdAt: { gt: sinceDate },
          senderId: { not: user.id },
        },
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: {
          id: true,
          channelId: true,
          senderId: true,
          senderName: true,
          senderRole: true,
          content: true,
          createdAt: true,
        },
      }).catch(() => [])

      // B. Joined Groups & Subscribed Channels
      const targetChannels = Array.from(new Set([
        ...clientJoinedList,
      ]))

      // Also find channels/groups created by this user
      try {
        const myCreated = await db.chatMessage.findMany({
          where: {
            channelId: 'channels-directory',
            senderId: user.id,
          },
          select: { content: true },
          take: 30,
        })
        for (const item of myCreated) {
          if (item.content.includes('[CREATE_CHANNEL:') || item.content.includes('[CREATE_GROUP:')) {
            const m = item.content.match(/\[(?:CREATE_CHANNEL|CREATE_GROUP):(.*?)(?:\]|$)/)
            if (m && m[1]) {
              try {
                const parsed = JSON.parse(m[1])
                if (parsed.id) targetChannels.push(parsed.id)
              } catch {}
            }
          }
        }
      } catch {}

      // Query public/group/channel messages
      const groupRecords = targetChannels.length > 0
        ? await db.chatMessage.findMany({
            where: {
              channelId: { in: targetChannels },
              createdAt: { gt: sinceDate },
              senderId: { not: user.id },
            },
            orderBy: { createdAt: 'desc' },
            take: 30,
            select: {
              id: true,
              channelId: true,
              senderId: true,
              senderName: true,
              senderRole: true,
              content: true,
              createdAt: true,
            },
          }).catch(() => [])
        : []

      const combined = [...dmRecords, ...groupRecords]

      // Filter out internal system messages (like [CALL_INITIATE, [CALL_SIGNAL, etc.)
      const validMessages = combined.filter((m) => {
        return (
          !m.content.startsWith('[CALL_INITIATE:') &&
          !m.content.startsWith('[CALL_SIGNAL:') &&
          !m.content.startsWith('[CALL_STATUS:') &&
          !m.content.startsWith('[INCOMING_CALL:') &&
          !m.content.startsWith('[USER_NOTIFICATION_PREF:') &&
          !m.content.startsWith('[PUSH_SUBSCRIPTION:') &&
          !m.content.startsWith('[CHANNEL_MODERATION:')
        )
      })

      // Fetch channel directory names for clean titles
      const directoryItems = await db.chatMessage.findMany({
        where: { channelId: 'channels-directory' },
        orderBy: { createdAt: 'desc' },
        take: 50,
        select: { content: true },
      }).catch(() => [])

      const nameMap = new Map<string, { name: string; type: string }>()
      for (const item of directoryItems) {
        const match = item.content.match(/\[(?:CREATE_GROUP|CREATE_CHANNEL):(.*?)(?:\]|$)/)
        if (match && match[1]) {
          try {
            const parsed = JSON.parse(match[1])
            if (parsed.id && parsed.name) {
              nameMap.set(parsed.id, { name: parsed.name, type: parsed.type || 'group' })
            }
          } catch {}
        }
      }

      const notifs = validMessages.map((m) => {
        let type = 'world'
        let title = `World Square: ${m.senderName}`

        if (m.channelId.startsWith('dm-')) {
          type = 'dms'
          title = `${m.senderName} sent you a message`
        } else if (nameMap.has(m.channelId)) {
          const info = nameMap.get(m.channelId)!
          type = info.type === 'channel' ? 'channels' : 'groups'
          title = `${info.name}: ${m.senderName}`
        } else if (m.channelId.startsWith('group-')) {
          type = 'groups'
          title = `Community Group: ${m.senderName}`
        } else if (m.channelId.startsWith('channel-')) {
          type = 'channels'
          title = `Channel Broadcast: ${m.senderName}`
        }

        const cleanPreview = m.content
          .replace(/\[REPLY:.*?\]/g, '')
          .replace(/\[CALL_LOG:.*?\]/g, 'Voice call')
          .replace(/\[.*?\]/g, '')
          .trim()
          .slice(0, 120) || 'New message'

        return {
          id: m.id,
          channelId: m.channelId,
          senderId: m.senderId,
          senderName: m.senderName,
          senderRole: m.senderRole,
          createdAt: m.createdAt.getTime(),
          type,
          title,
          body: cleanPreview,
        }
      })

      // Deduplicate notifications by message id
      const uniqueMap = new Map<string, any>()
      for (const n of notifs) {
        if (!uniqueMap.has(n.id)) uniqueMap.set(n.id, n)
      }

      return NextResponse.json({
        ok: true,
        notifications: Array.from(uniqueMap.values()),
        serverTime: Date.now(),
      })
    }

    // Retrieve user's muted channels stored in channels-directory as user preference
    const prefMsg = await db.chatMessage.findFirst({
      where: {
        channelId: 'channels-directory',
        senderId: user.id,
        content: { contains: '[USER_NOTIFICATION_PREF:' },
      },
      orderBy: { createdAt: 'desc' },
      select: { content: true },
    }).catch(() => null)

    let mutedChannels: string[] = []
    if (prefMsg) {
      const match = prefMsg.content.match(/\[USER_NOTIFICATION_PREF:(.*?)\]/)
      if (match && match[1]) {
        try {
          const parsed = JSON.parse(match[1])
          mutedChannels = parsed.mutedChannels || []
        } catch {}
      }
    }

    return NextResponse.json({ mutedChannels })
  } catch (error: any) {
    console.error('[API /api/notifications GET error]', error)
    return NextResponse.json({ mutedChannels: [], notifications: [] })
  }
}

/**
 * POST /api/notifications
 * Updates user notification preferences and Web Push subscriptions
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const user = await resolveUser(req, body)
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { action, channelId, subscription } = body

    if (action === 'mute' || action === 'unmute') {
      if (!channelId) {
        return NextResponse.json({ error: 'Channel ID required' }, { status: 400 })
      }

      // Fetch existing preferences
      const existing = await db.chatMessage.findFirst({
        where: {
          channelId: 'channels-directory',
          senderId: user.id,
          content: { contains: '[USER_NOTIFICATION_PREF:' },
        },
        orderBy: { createdAt: 'desc' },
        select: { content: true },
      }).catch(() => null)

      let mutedList: string[] = []
      if (existing) {
        const match = existing.content.match(/\[USER_NOTIFICATION_PREF:(.*?)\]/)
        if (match && match[1]) {
          try {
            const parsed = JSON.parse(match[1])
            mutedList = parsed.mutedChannels || []
          } catch {}
        }
      }

      if (action === 'mute') {
        if (!mutedList.includes(channelId)) mutedList.push(channelId)
      } else {
        mutedList = mutedList.filter((id) => id !== channelId)
      }

      await db.chatMessage.create({
        data: {
          channelId: 'channels-directory',
          senderId: user.id,
          senderName: user.fullName || user.email,
          senderRole: user.role,
          content: `[USER_NOTIFICATION_PREF:${JSON.stringify({
            userId: user.id,
            mutedChannels: mutedList,
            updatedAt: new Date().toISOString(),
          })}]`,
        },
      })

      return NextResponse.json({
        success: true,
        action,
        channelId,
        mutedChannels: mutedList,
        message: action === 'mute' ? 'Notifications muted for this thread.' : 'Notifications unmuted.',
      })
    }

    if (action === 'subscribe-push' && subscription) {
      // Store web push subscription
      await db.chatMessage.create({
        data: {
          channelId: 'channels-directory',
          senderId: user.id,
          senderName: user.fullName || user.email,
          senderRole: user.role,
          content: `[PUSH_SUBSCRIPTION:${JSON.stringify({
            userId: user.id,
            subscription,
            createdAt: new Date().toISOString(),
          })}]`,
        },
      })

      return NextResponse.json({ success: true, message: 'Push subscription registered.' })
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 })
  } catch (error: any) {
    console.error('[API /api/notifications POST error]', error)
    return NextResponse.json({ error: error.message || 'Notification update failed' }, { status: 500 })
  }
}
