import { NextRequest, NextResponse } from 'next/server'
import {
  VAPID_PUBLIC_KEY,
  savePushSubscription,
  removePushSubscription,
  sendPushNotification,
  notifyUsersOutsideApp,
} from '@/lib/push-service'
import { getUserSession } from '@/lib/user-auth'

export async function GET() {
  return NextResponse.json({
    vapidPublicKey: VAPID_PUBLIC_KEY,
  })
}

export async function POST(req: NextRequest) {
  try {
    let user = null
    try {
      user = await getUserSession()
    } catch {}

    const body = await req.json()
    const targetUserId = body.userId || user?.id

    if (!targetUserId) {
      return NextResponse.json(
        { error: 'User ID is required to register push subscription' },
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
    const targetUserId = body.userId || user?.id
    const endpoint = body.endpoint

    if (!targetUserId) {
      return NextResponse.json({ error: 'User ID is required' }, { status: 400 })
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
