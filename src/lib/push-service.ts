// @ts-ignore
import webpush from 'web-push'
import { db } from '@/lib/db'

export const VAPID_PUBLIC_KEY =
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ||
  'BDWcbuU0QtoTIfXix4XPrGxLVEr2KbEpXJUiM8xyiGCQGmVkZuTDzXxIf1YqRXW9bMG8hGsVGUHITqHnR5d8Ec0'

export const VAPID_PRIVATE_KEY =
  process.env.VAPID_PRIVATE_KEY ||
  'OyLjA3ihz-OOqlrmOpAbtONWLLjJsQXObR3FZdMFgNE'

export const VAPID_SUBJECT =
  process.env.VAPID_SUBJECT || 'mailto:support@mapstar.app'

// Configure web-push details
try {
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY)
} catch (err) {
  console.warn('[PushService] setVapidDetails error:', err)
}

export interface PushPayload {
  title: string
  body: string
  url?: string
  channelId?: string
  tab?: string
  icon?: string
  badge?: string
  type?: string
  isCall?: boolean
  callId?: string
  callerName?: string
}

/**
 * Save or update a Web Push subscription for a user.
 */
export async function savePushSubscription(userId: string, subscription: any) {
  if (!userId || !subscription || !subscription.endpoint) {
    throw new Error('Invalid subscription data')
  }

  const endpoint = subscription.endpoint
  const contentStr = JSON.stringify(subscription)

  // Look for existing subscription record with same endpoint for this user
  const existing = await db.chatMessage.findMany({
    where: {
      channelId: 'system-push-subscriptions',
      senderId: userId,
    },
    take: 10,
  }).catch(() => [])

  const match = existing.find((m) => {
    try {
      const parsed = JSON.parse(m.content)
      return parsed.endpoint === endpoint
    } catch {
      return false
    }
  })

  if (match) {
    // Already saved, refresh content
    await db.chatMessage.update({
      where: { id: match.id },
      data: {
        content: contentStr,
        updatedAt: new Date(),
      },
    }).catch(() => {})
    return { id: match.id, updated: true }
  }

  // Create new subscription entry
  const record = await db.chatMessage.create({
    data: {
      channelId: 'system-push-subscriptions',
      senderId: userId,
      senderName: 'Web Push Device',
      senderRole: 'TENANT',
      content: contentStr,
    },
  })

  return { id: record.id, created: true }
}

/**
 * Remove a specific Web Push subscription or all for a user.
 */
export async function removePushSubscription(userId: string, endpoint?: string) {
  if (!userId) return

  const existing = await db.chatMessage.findMany({
    where: {
      channelId: 'system-push-subscriptions',
      senderId: userId,
    },
    take: 20,
  }).catch(() => [])

  for (const m of existing) {
    if (!endpoint) {
      await db.chatMessage.delete({ where: { id: m.id } }).catch(() => {})
    } else {
      try {
        const parsed = JSON.parse(m.content)
        if (parsed.endpoint === endpoint) {
          await db.chatMessage.delete({ where: { id: m.id } }).catch(() => {})
        }
      } catch {}
    }
  }
}

/**
 * Send push notification to a single PushSubscription object.
 */
export async function sendPushNotification(
  subscription: any,
  payload: PushPayload
): Promise<{ success: boolean; expired?: boolean; error?: string }> {
  try {
    const dataString = JSON.stringify({
      title: payload.title,
      body: payload.body,
      url: payload.url || `/?tab=chat&channelId=${payload.channelId || ''}`,
      channelId: payload.channelId,
      tab: payload.tab || 'dms',
      icon: payload.icon || '/icon.svg',
      badge: payload.badge || '/icon.svg',
      type: payload.type || (payload.isCall ? 'INCOMING_CALL' : 'NOTIFICATION'),
      isCall: Boolean(payload.isCall),
      callId: payload.callId,
      callerName: payload.callerName,
    })

    await webpush.sendNotification(subscription, dataString, {
      TTL: 60 * 60 * 24, // 24 hours
      urgency: 'high',
    })

    return { success: true }
  } catch (err: any) {
    const status = err?.statusCode
    if (status === 404 || status === 410) {
      return { success: false, expired: true }
    }
    console.warn('[PushService] sendNotification error:', status, err?.message)
    return { success: false, error: err?.message }
  }
}

/**
 * Send Web Push notifications to multiple users even when they are completely outside the app.
 */
export async function notifyUsersOutsideApp(userIds: string[], payload: PushPayload) {
  if (!userIds || userIds.length === 0) return

  const distinctIds = Array.from(new Set(userIds))

  try {
    // 1. Fetch push subscriptions for all target users
    const records = await db.chatMessage.findMany({
      where: {
        channelId: 'system-push-subscriptions',
        senderId: { in: distinctIds },
      },
      take: 100,
    }).catch(() => [])

    if (records.length === 0) return

    // 2. Dispatch push to each subscription
    const dispatchPromises = records.map(async (record) => {
      try {
        const sub: any = JSON.parse(record.content)
        if (!sub || !sub.endpoint || !sub.keys) return

        const result = await sendPushNotification(sub, payload)
        if (result.expired) {
          // Clean up dead subscription
          await db.chatMessage.delete({ where: { id: record.id } }).catch(() => {})
        }
      } catch (err) {
        console.warn('[PushService] Failed to parse/send subscription record:', record.id, err)
      }
    })

    await Promise.allSettled(dispatchPromises)
  } catch (err) {
    console.warn('[PushService] notifyUsersOutsideApp error:', err)
  }
}

/**
 * Automatically dismiss the active incoming call banner/notification from devices when a call ends or is rejected.
 */
export async function dismissCallNotificationOnDevices(userIds: string[], callId: string) {
  if (!userIds || userIds.length === 0 || !callId) return
  await notifyUsersOutsideApp(userIds, {
    title: 'Call Ended',
    body: 'Call ended.',
    type: 'DISMISS_CALL',
    callId,
  }).catch(() => {})
}
