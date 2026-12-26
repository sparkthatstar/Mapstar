import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'

/**
 * GET /api/native/incoming?userId=...&token=...
 *
 * Polled by the Android app's PersistentCallService (specialUse foreground
 * service) so incoming calls ring even when FCM delivery is blocked by the
 * OEM. Authenticated by the per-device token minted at login via
 * POST /api/push-subscription {action:'mint-device-token'} — the token is
 * stored server-side alongside the user id and acts as the device credential.
 *
 * Returns the latest still-ringing incoming call for the user (started
 * within the last ~65s and not yet accepted/rejected/ended), or null.
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const userId = searchParams.get('userId') || ''
  const token = searchParams.get('token') || ''
  if (!userId || !token || !/^[A-Za-z0-9_-]{1,64}$/.test(userId)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const valid = await db.chatMessage
    .count({ where: { channelId: 'system-device-tokens', senderId: userId, content: token } })
    .catch(() => 0)
  if (!valid) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const since = new Date(Date.now() - 65000)
  const rows = await db.chatMessage
    .findMany({
      where: {
        channelId: `user-calls-${userId}`,
        content: { contains: '[INCOMING_CALL:' },
        createdAt: { gte: since },
      },
      orderBy: { createdAt: 'desc' },
      take: 3,
      select: { content: true },
    })
    .catch(() => [] as Array<{ content: string }>)

  for (const row of rows) {
    const m = row.content.match(/\[INCOMING_CALL:(\{.*\})\]/s)
    if (!m) continue
    let call: any
    try {
      call = JSON.parse(m[1])
    } catch {
      continue
    }
    if (!call?.callId) continue

    // Skip calls that already left RINGING (accepted/rejected/ended).
    let status = 'RINGING'
    const statusMsg = await db.chatMessage
      .findFirst({
        where: { channelId: `call-${call.callId}`, content: { contains: '[CALL_STATUS:' } },
        orderBy: { createdAt: 'desc' },
        select: { content: true },
      })
      .catch(() => null)
    if (statusMsg) {
      const sm = statusMsg.content.match(/\[CALL_STATUS:(\{.*\})\]/s)
      if (sm) {
        try {
          status = JSON.parse(sm[1]).status || status
        } catch {}
      }
    }
    if (status !== 'RINGING') continue

    return NextResponse.json({
      incomingCall: {
        callId: String(call.callId),
        callerId: String(call.callerId || ''),
        callerName: String(call.callerName || 'Mapstar User'),
        channelId: String(call.channelId || ''),
        video: Boolean(call.video),
      },
    })
  }

  return NextResponse.json({ incomingCall: null })
}
