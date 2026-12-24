import { NextRequest, NextResponse } from 'next/server'
import {
  getVapidPublicKeyOrNull,
  savePushSubscription,
  removePushSubscription,
  sendPushNotification,
  notifyUsersOutsideApp,
} from '@/lib/push-service'
import { getUserSession } from '@/lib/user-auth'
import { db } from '@/lib/db'

// Always read the VAPID key at request time, never a build-time cached GET.
export const dynamic = 'force-dynamic'

export async function GET() {
  // Never 500 on missing env: clients treat null as "push not configured".
  return NextResponse.json({
    vapidPublicKey: getVapidPublicKeyOrNull(),
  })
}

export async function POST(req: NextRequest) {
  try {
    let user = null
    try {
      user = await getUserSession()
    } catch {}

    const body = await req.json()
    const targetUserId = user?.id

    if (!targetUserId) {
      return NextResponse.json(
        { error: 'Unauthorized: User session required' },
        { status: 401 }
      )
    }

    // Action: Test push notification
    if (body.action === 'test-push') {
      const { subscription } = body
      if (subscription && subscription.endpoint) {
        const res = await sendPushNotification(subscription, {
          title: 'Mapstar Alerts Active 🔔',
          body: 'Success! You will receive phone notifications even when the app is closed.',
          url: '/?tab=chat',
          tab: 'world',
        })
        return NextResponse.json({ success: res.success, result: res })
      } else {
        await notifyUsersOutsideApp([targetUserId], {
          title: 'Mapstar Alerts Active 🔔',
          body: 'Success! You will receive phone notifications even when the app is closed.',
          url: '/?tab=chat',
          tab: 'world',
        })
        return NextResponse.json({ success: true, message: 'Dispatched test push' })
      }
    }

    // iOS PushKit VoIP token registration (uploaded via NativeCall.getVoipToken).
    if (body.voipToken && typeof body.voipToken === 'string') {
      try {
        await db.chatMessage.deleteMany({
          where: { channelId: 'system-voip-tokens', senderId: targetUserId, content: body.voipToken },
        }).catch(() => {})
        await db.chatMessage.create({
          data: {
            channelId: 'system-voip-tokens',
            senderId: targetUserId,
            senderName: 'VoIP',
            senderRole: 'MEMBER' as any,
            content: body.voipToken,
          },
        })
      } catch {}
      return NextResponse.json({ success: true, voip: true })
    }

    // Native (Capacitor/FCM) device token registration. Stored alongside web
    // subscriptions; a future FCM sender reads tokens from this channel.
    if (body.fcmToken && typeof body.fcmToken === 'string') {
      try {
        await db.chatMessage.deleteMany({
          where: { channelId: 'system-fcm-tokens', senderId: targetUserId, content: body.fcmToken },
        }).catch(() => {})
        await db.chatMessage.create({
          data: {
            channelId: 'system-fcm-tokens',
            senderId: targetUserId,
            senderName: 'FCM',
            senderRole: 'MEMBER' as any,
            content: body.fcmToken,
          },
        })
      } catch {}
      return NextResponse.json({ success: true, fcm: true })
    }

    const { subscription } = body
    if (!subscription || !subscription.endpoint || !subscription.keys) {
      return NextResponse.json(
        { error: 'Invalid push subscription object' },
        { status: 400 }
      )
    }

    const result = await savePushSubscription(targetUserId, subscription)
    return NextResponse.json({ success: true, ...result })
  } catch (err: any) {
    console.error('[API /api/push-subscription POST] Error:', err)
    return NextResponse.json(
      { error: err?.message || 'Failed to register push subscription' },
      { status: 500 }
    )
  }
}

export async function DELETE(req: NextRequest) {
  try {
    let user = null
    try {
      user = await getUserSession()
    } catch {}

    const body = await req.json().catch(() => ({}))
    const targetUserId = user?.id
    const endpoint = body.endpoint

    if (!targetUserId) {
      return NextResponse.json({ error: 'Unauthorized: User session required' }, { status: 401 })
    }

    await removePushSubscription(targetUserId, endpoint)
    return NextResponse.json({ success: true, message: 'Unsubscribed from push' })
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to remove push subscription' },
      { status: 500 }
    )
  }
}
