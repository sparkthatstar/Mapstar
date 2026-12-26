import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { GroupApiError, enforceGroupRateLimit, handleGroupError, requireGroupUser } from '@/lib/group-auth'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  try {
    const user = await requireGroupUser()
    await enforceGroupRateLimit(req, user, 'group-notifications-get', 240)
    const { searchParams } = new URL(req.url)
    const groupId = searchParams.get('groupId')
    const unreadOnly = searchParams.get('unread') === '1'
    const takeRaw = Number(searchParams.get('limit') || 60)
    const take = Math.min(100, Math.max(1, Number.isFinite(takeRaw) ? Math.floor(takeRaw) : 60))

    const where: any = { userId: user.id }
    if (groupId) where.groupId = groupId
    if (unreadOnly) where.readAt = null

    const [rows, unreadCount] = await Promise.all([
      db.groupNotification.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        take,
        include: {
          group: { select: { id: true, name: true, avatarUrl: true } },
        },
      }),
      db.groupNotification.count({ where: { userId: user.id, readAt: null } }),
    ])

    return NextResponse.json({
      notifications: rows.map((n) => ({
        id: n.id,
        groupId: n.groupId,
        groupName: n.group?.name || 'Group',
        groupAvatarUrl: n.group?.avatarUrl || null,
        actorId: n.actorId,
        actorName: n.actorName,
        type: n.type,
        title: n.title,
        body: n.body,
        data: n.data || null,
        count: n.count,
        readAt: n.readAt,
        createdAt: n.createdAt,
        updatedAt: n.updatedAt,
      })),
      unreadCount,
    })
  } catch (error) {
    return handleGroupError(error)
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireGroupUser()
    await enforceGroupRateLimit(req, user, 'group-notifications-post', 120)
    const body = await req.json().catch(() => ({}))
    const action = typeof body?.action === 'string' ? body.action : ''
    const now = new Date()

    if (action === 'mark-read') {
      const where: any = { userId: user.id, readAt: null }
      if (Array.isArray(body.ids) && body.ids.length > 0) {
        where.id = { in: body.ids.filter((v: any) => typeof v === 'string') }
      } else if (body.groupId) {
        where.groupId = String(body.groupId)
      }
      await db.groupNotification.updateMany({ where, data: { readAt: now } })
      const unreadCount = await db.groupNotification.count({ where: { userId: user.id, readAt: null } })
      return NextResponse.json({ success: true, unreadCount })
    }

    if (action === 'dismiss') {
      const id = String(body.id || '')
      if (!id) throw new GroupApiError('Notification ID is required.', 400)
      await db.groupNotification.deleteMany({ where: { id, userId: user.id } })
      const unreadCount = await db.groupNotification.count({ where: { userId: user.id, readAt: null } })
      return NextResponse.json({ success: true, unreadCount })
    }

    if (action === 'clear-read') {
      await db.groupNotification.deleteMany({ where: { userId: user.id, readAt: { not: null } } })
      const unreadCount = await db.groupNotification.count({ where: { userId: user.id, readAt: null } })
      return NextResponse.json({ success: true, unreadCount })
    }

    if (action === 'clear-all') {
      await db.groupNotification.deleteMany({ where: { userId: user.id } })
      return NextResponse.json({ success: true, unreadCount: 0 })
    }

    throw new GroupApiError('Unknown action.', 404)
  } catch (error) {
    return handleGroupError(error)
  }
}
