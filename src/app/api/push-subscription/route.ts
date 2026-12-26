import { NextRequest, NextResponse } from 'next/server'
import { randomBytes } from 'crypto'
import {
  getVapidPublicKeyOrNull,
  getFirebaseProjectId,
  isFirebaseConfigParseable,
  savePushSubscription,
  removePushSubscription,
  sendPushNotification,
  notifyUsersOutsideApp,
} from '@/lib/push-service'
import { getUserSession } from '@/lib/user-auth'
import { db } from '@/lib/db'
import { checkRateLimit } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

function isAllowedPushEndpoint(endpoint: string): boolean {
  try {
    const parsed = new URL(endpoint)
    if (parsed.protocol !== 'https:') return false
    if (parsed.username || parsed.password) return false
    if (parsed.port && parsed.port !== '443') return false
    const host = parsed.hostname.toLowerCase()
    return (
      host === 'fcm.googleapis.com' ||
      host === 'updates.push.services.mozilla.com' ||
      host === 'web.push.apple.com' ||
      host.endsWith('.notify.windows.com') ||
      host.endsWith('.push.services.mozilla.com')
    )
  } catch {
    return false
  }
}

function normalizePushSubscription(subscription: any): {
  endpoint: string
  keys: { p256dh: string; auth: string }
} | null {
  if (!subscription || typeof subscription !== 'object' || Array.isArray(subscription)) return null
  if (typeof subscription.endpoint !== 'string' || !subscription.endpoint.trim()) return null
  const endpoint = subscription.endpoint.trim()
  if (endpoint.length > 600 || !isAllowedPushEndpoint(endpoint)) return null
  if (!subscription.keys || typeof subscription.keys !== 'object') return null
  const { p256dh, auth } = subscription.keys
  if (typeof p256dh !== 'string' || !p256dh || p256dh.length > 400) return null
  if (typeof auth !== 'string' || !auth || auth.length > 200) return null
  return { endpoint, keys: { p256dh, auth } }
}

// Always read the VAPID key at request time, never a build-time cached GET.
export async function GET(req: NextRequest) {
  // Diagnostic (signed-in users only, own data only): ?status=1 reports
  // whether server push is configured and how many devices this account has
  // registered — used to debug closed-app call ringing. Never returns secrets.
  const params = new URL(req.url).searchParams
  if (params.get('status') === '1') {
    let user = null
    try {
      user = await getUserSession()
    } catch {}
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized: User session required' }, { status: 401 })
    }
    // Optional one-shot diagnostic: send a fake incoming-call push to this
    // account's own devices to test the closed-app path end to end.
    let testSent = false
    if (params.get('sendTest') === '1') {
      await notifyUsersOutsideApp([user.id], {
        title: '📞 Mapstar diagnostic call',
        body: 'Tap Answer to speak or Decline.',
        isCall: true,
        callId: `diag-${Date.now()}`,
        callerName: 'Mapstar diagnostic',
        video: false,
        channelId: '',
        tab: 'dms',
      }).catch(() => {})
      testSent = true
    }
    const [fcmTokens, webSubscriptions, voipTokens] = await Promise.all([
      db.chatMessage.count({ where: { channelId: 'system-fcm-tokens', senderId: user.id } }).catch(() => 0),
      db.chatMessage.count({ where: { channelId: 'system-push-subscriptions', senderId: user.id } }).catch(() => 0),
      db.chatMessage.count({ where: { channelId: 'system-voip-tokens', senderId: user.id } }).catch(() => 0),
    ])
    let lastFcmAttempt: unknown = null
    try {
      const row = await db.chatMessage.findFirst({
        where: { channelId: 'system-fcm-diagnostics', senderId: user.id },
        orderBy: { createdAt: 'desc' },
        select: { content: true },
      })
      if (row) lastFcmAttempt = JSON.parse(row.content)
    } catch {}
    return NextResponse.json({
      ok: true,
      testSent,
      firebaseConfigured: Boolean(process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim()),
      firebaseParseOk: isFirebaseConfigParseable(),
      firebaseProjectId: getFirebaseProjectId(),
      vapidConfigured: getVapidPublicKeyOrNull() !== null,
      fcmTokens,
      webSubscriptions,
      voipTokens,
      lastFcmAttempt,
    })
  }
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

    if (!user?.id) {
      return NextResponse.json(
        { error: 'Unauthorized: User session required' },
        { status: 401 }
      )
    }
    const targetUserId = user.id

    const body = await req.json().catch(() => ({}))

    const limit = await checkRateLimit(req, {
      prefix: 'push-subscription',
      maxAttempts: 60,
      windowMs: 10 * 60 * 1000,
      identifier: targetUserId,
    })
    if (!limit.allowed) {
      return NextResponse.json(
        { error: 'Too many push requests. Please wait a moment.' },
        { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
      )
    }

    // Action: Test push notification
    if (body.action === 'test-push') {
      const testLimit = await checkRateLimit(req, {
        prefix: 'push-test',
        maxAttempts: 10,
        windowMs: 10 * 60 * 1000,
        identifier: targetUserId,
      })
      if (!testLimit.allowed) {
        return NextResponse.json(
          { error: 'Too many test notifications. Please wait a moment.' },
          { status: 429, headers: { 'Retry-After': String(testLimit.retryAfterSeconds) } }
        )
      }

      const subscription = normalizePushSubscription(body.subscription)
      if (body.subscription) {
        if (!subscription) {
          return NextResponse.json({ error: 'Invalid push subscription object' }, { status: 400 })
        }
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

    // Persistent native watcher credential: minted for the Capacitor shell
    // so PersistentCallService can poll for incoming calls without relying
    // on FCM delivery. Replaces any previous token for this user.
    if (body.action === 'mint-device-token') {
      const token = randomBytes(32).toString('hex')
      try {
        await db.chatMessage.deleteMany({ where: { channelId: 'system-device-tokens', senderId: targetUserId } }).catch(() => {})
        await db.chatMessage.create({
          data: {
            channelId: 'system-device-tokens',
            senderId: targetUserId,
            senderName: 'Device token',
            senderRole: 'MEMBER' as any,
            content: token,
          },
        })
      } catch {}
      return NextResponse.json({ success: true, deviceToken: token })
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
    if (body.fcmToken !== undefined && body.fcmToken !== null) {
      if (typeof body.fcmToken !== 'string') {
        return NextResponse.json({ error: 'Invalid FCM token' }, { status: 400 })
      }
      const fcmToken = body.fcmToken.trim()
      if (!fcmToken || fcmToken.length > 4096) {
        return NextResponse.json({ error: 'Invalid FCM token' }, { status: 400 })
      }
      try {
        await db.chatMessage.deleteMany({
          where: { channelId: 'system-fcm-tokens', senderId: targetUserId, content: fcmToken },
        }).catch(() => {})
        await db.chatMessage.create({
          data: {
            channelId: 'system-fcm-tokens',
            senderId: targetUserId,
            senderName: 'FCM',
            senderRole: 'MEMBER' as any,
            content: fcmToken,
          },
        })
      } catch {}
      return NextResponse.json({ success: true, fcm: true })
    }

    const subscription = normalizePushSubscription(body.subscription)
    if (!subscription) {
      return NextResponse.json(
        { error: 'Invalid push subscription object' },
        { status: 400 }
      )
    }

    const result = await savePushSubscription(targetUserId, subscription as any)
    return NextResponse.json({ success: true, ...result })
  } catch (err: any) {
    console.error('[API /api/push-subscription POST] Error:', err)
    return NextResponse.json(
      { error: 'Failed to register push subscription' },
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

    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized: User session required' }, { status: 401 })
    }
    const targetUserId = user.id

    const limit = await checkRateLimit(req, {
      prefix: 'push-subscription-delete',
      maxAttempts: 60,
      windowMs: 10 * 60 * 1000,
      identifier: targetUserId,
    })
    if (!limit.allowed) {
      return NextResponse.json(
        { error: 'Too many requests. Please wait a moment.' },
        { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
      )
    }

    const body = await req.json().catch(() => ({}))
    const endpoint = typeof body?.endpoint === 'string' ? body.endpoint.trim() : ''
    if (!endpoint || endpoint.length > 600) {
      return NextResponse.json({ error: 'Valid endpoint is required' }, { status: 400 })
    }

    await removePushSubscription(targetUserId, endpoint)
    return NextResponse.json({ success: true, message: 'Unsubscribed from push' })
  } catch (err: any) {
    console.error('[API /api/push-subscription DELETE] Error:', err)
    return NextResponse.json(
      { error: 'Failed to remove push subscription' },
      { status: 500 }
    )
  }
}
