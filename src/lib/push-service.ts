// @ts-ignore
import webpush from 'web-push'
import { after } from 'next/server'
import { db } from '@/lib/db'

export function getVapidPublicKey(): string {
  // VAPID_PUBLIC_KEY (server-only) is read at runtime; NEXT_PUBLIC_* is baked
  // at build time — accept either so a missing rebuild doesn't strand push.
  const publicKey =
    process.env.VAPID_PUBLIC_KEY?.trim() || process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim()
  if (!publicKey) throw new Error('NEXT_PUBLIC_VAPID_PUBLIC_KEY environment variable is required')
  return publicKey
}

/** Non-throwing variant for public endpoints: null when VAPID isn't configured. */
export function getVapidPublicKeyOrNull(): string | null {
  try {
    return getVapidPublicKey()
  } catch {
    return null
  }
}

function getVapidConfig() {
  const publicKey = getVapidPublicKey()
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim()
  if (!publicKey) throw new Error('NEXT_PUBLIC_VAPID_PUBLIC_KEY environment variable is required')
  if (!privateKey) throw new Error('VAPID_PRIVATE_KEY environment variable is required')
  return {
    publicKey,
    privateKey,
    subject: process.env.VAPID_SUBJECT || 'mailto:support@mapstar.app',
  }
}

let vapidConfigured = false
function ensureVapidConfigured() {
  if (vapidConfigured) return
  const { publicKey, privateKey, subject } = getVapidConfig()
  webpush.setVapidDetails(subject, publicKey, privateKey)
  vapidConfigured = true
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
  video?: boolean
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
      senderRole: 'MEMBER',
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
      // PNG only: Android notification icons must be raster images — an SVG
      // icon can make Chrome drop the sound/vibration treatment for the alert.
      icon: payload.icon || '/icon-192.png',
      badge: payload.badge || '/icon-192.png',
      type: payload.type || (payload.isCall ? 'INCOMING_CALL' : 'NOTIFICATION'),
      isCall: Boolean(payload.isCall),
      callId: payload.callId,
      callerName: payload.callerName,
      video: Boolean(payload.video),
    })

    ensureVapidConfigured()
    await webpush.sendNotification(subscription, dataString, {
      // Ringing pushes must not arrive stale: short TTL for calls, long for chat.
      TTL: payload.isCall ? 60 : 60 * 60 * 24,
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

let firebaseMessagingInstance: any = null
let firebaseInitAttempted = false

/**
 * Parse FIREBASE_SERVICE_ACCOUNT_JSON tolerantly: strips optional wrapping
 * quotes and un-escapes literal "\\n" sequences in the private key (a common
 * paste artifact from .env files). Returns null when unparseable.
 */
function repairJsonStringControls(text: string): string {
  // Escape raw control characters inside string literals (a common paste
  // artifact when a PEM block is flattened into an env var) so JSON.parse
  // can succeed.
  let out = ''
  let inStr = false
  let esc = false
  for (const ch of text) {
    if (esc) { out += ch; esc = false; continue }
    if (ch === '\\') { out += ch; esc = true; continue }
    if (ch === '"') { inStr = !inStr; out += ch; continue }
    if (inStr && ch === '\n') { out += '\\n'; continue }
    if (inStr && ch === '\r') { out += '\\r'; continue }
    if (inStr && ch === '\t') { out += '\\t'; continue }
    out += ch
  }
  return out
}

function parseServiceAccount(raw: string): any | null {
  try {
    const text = raw.trim().replace(/^\uFEFF/, '')
    const candidates = [text]
    if (
      (text.startsWith('"') && text.endsWith('"')) ||
      (text.startsWith("'") && text.endsWith("'"))
    ) {
      candidates.push(text.slice(1, -1))
    }
    candidates.push(repairJsonStringControls(text))
    let parsed: any
    let parsedOk = false
    for (const candidate of candidates) {
      try {
        parsed = JSON.parse(candidate)
        parsedOk = true
        break
      } catch {}
    }
    if (!parsedOk) return null
    if (typeof parsed === 'string') {
      parsed = JSON.parse(parsed)
    }
    if (parsed && typeof parsed.private_key === 'string' && parsed.private_key.includes('\\n')) {
      parsed.private_key = parsed.private_key.replace(/\\n/g, '\n')
    }
    return parsed
  } catch {
    return null
  }
}

/** Whether FIREBASE_SERVICE_ACCOUNT_JSON parses as service-account JSON.
 *  Diagnostic only (boolean, no values exposed). */
export function isFirebaseConfigParseable(): boolean {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim()
  if (!raw) return false
  return parseServiceAccount(raw) !== null
}

/**
 * Lazily initialize Firebase Admin messaging from FIREBASE_SERVICE_ACCOUNT_JSON
 * (full service-account JSON as a single env var). Returns null when not
 * configured — native FCM delivery is then skipped and Web Push still works.
 * A failed init does NOT latch: the next send retries initialization, so a
 * corrected env var (or transient import failure) recovers without waiting
 * for the instance to recycle.
 */
async function getFirebaseMessaging() {
  if (firebaseMessagingInstance) return firebaseMessagingInstance
  if (firebaseInitAttempted) return null
  firebaseInitAttempted = true
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim()
  if (!raw) return null
  const serviceAccount = parseServiceAccount(raw)
  if (!serviceAccount) {
    console.warn('[FCM] FIREBASE_SERVICE_ACCOUNT_JSON could not be parsed as JSON service-account data')
    firebaseInitAttempted = false
    return null
  }
  try {
    const admin = await import('firebase-admin/app')
    const { getMessaging } = await import('firebase-admin/messaging')
    const existing = admin.getApps()[0]
    const app = existing ?? admin.initializeApp({ credential: admin.cert(serviceAccount) })
    firebaseMessagingInstance = getMessaging(app)
    return firebaseMessagingInstance
  } catch (err) {
    console.warn('[FCM] initialization failed:', err)
    firebaseInitAttempted = false
    return null
  }
}

/**
 * Send to native (Capacitor) devices via FCM. Call pushes are data-only
 * HIGH-priority messages (Android: wakes the FCM service → Telecom/FGS ring;
 * iOS: VoIP push type → CallKit). Invalid tokens are pruned.
 */
async function sendFcmToUsers(userIds: string[], payload: PushPayload) {
  const messaging = await getFirebaseMessaging()
  if (userIds.length === 0) return
  if (!messaging) {
    // Record init failures too — previously they were invisible (no attempt
    // row), which made "FCM never sends" indistinguishable from "never tried".
    console.warn('[FCM] messaging unavailable (unconfigured or unparseable service account) — skipping native send')
    for (const uid of userIds) {
      await db.chatMessage
        .create({
          data: {
            channelId: 'system-fcm-diagnostics',
            senderId: uid,
            senderName: 'FCM diagnostic',
            senderRole: 'MEMBER',
            content: JSON.stringify({
              at: new Date().toISOString(),
              isCall: Boolean(payload.isCall || payload.type === 'INCOMING_CALL'),
              tokens: 0,
              results: ['firebase-not-initialized'],
            }),
          },
        })
        .catch(() => {})
    }
    return
  }

  const rows = await db.chatMessage
    .findMany({
      where: { channelId: 'system-fcm-tokens', senderId: { in: userIds } },
      select: { content: true },
    })
    .catch(() => [] as Array<{ content: string }>)
  const tokens = [...new Set(rows.map((r) => r.content).filter(Boolean))]
  if (tokens.length === 0) return

  const isCall = Boolean(payload.isCall || payload.type === 'INCOMING_CALL' || payload.type === 'DISMISS_CALL')
  const data: Record<string, string> = {
    title: payload.title,
    body: payload.body,
    type: payload.type || (isCall ? 'INCOMING_CALL' : 'NOTIFICATION'),
    isCall: String(isCall),
    callId: payload.callId || '',
    callerName: payload.callerName || '',
    video: String(Boolean(payload.video)),
    channelId: payload.channelId || '',
    url: payload.url || '',
  }

  const message: any = {
    tokens,
    data,
    android: {
      priority: isCall ? 'high' : 'normal',
      ttl: isCall ? 60 * 1000 : 24 * 60 * 60 * 1000,
    },
    apns: {
      headers: {
        'apns-priority': '10',
        'apns-push-type': isCall ? 'voip' : 'alert',
      },
    },
  }
  if (!isCall) {
    message.notification = { title: payload.title, body: payload.body }
  }

  let res = await messaging.sendEachForMulticast(message).catch(() => null)

  // One retry for transient per-token failures (Google-side hiccups),
  // which otherwise silently drop a ringing push.
  if (res) {
    const transientIdx = res.responses
      .map((r, i) => ({ r, i }))
      .filter(({ r }) => !r.success && ['messaging/internal-error', 'messaging/server-unavailable'].includes(r.error?.code || ''))
      .map(({ i }) => i)
    if (transientIdx.length > 0) {
      await new Promise((resolve) => setTimeout(resolve, 1000))
      const retryRes = await messaging
        .sendEachForMulticast({ ...message, tokens: transientIdx.map((i) => tokens[i]) })
        .catch(() => null)
      if (retryRes) {
        transientIdx.forEach((origIdx, j) => {
          res!.responses[origIdx] = retryRes.responses[j]
        })
      }
    }
  }

  // Record a compact delivery diagnostic per recipient (result codes only,
  // no token values) so closed-app ringing can be debugged from the
  // push-status endpoint instead of guessing at silent failures.
  const results = res
    ? res.responses.map((r) => (r.success ? 'ok' : r.error?.code || 'error'))
    : ['send-failed']
  console.warn('[FCM] send summary', { users: userIds, tokens: tokens.length, isCall, results: results.slice(0, 10) })
  for (const uid of userIds) {
    await db.chatMessage
      .create({
        data: {
          channelId: 'system-fcm-diagnostics',
          senderId: uid,
          senderName: 'FCM diagnostic',
          senderRole: 'MEMBER',
          content: JSON.stringify({
            at: new Date().toISOString(),
            isCall,
            tokens: tokens.length,
            results: results.slice(0, 10),
          }),
        },
      })
      .catch(() => {})
  }

  if (res) {
    const invalidTokens = tokens.filter((_, i) => {
      const r = res.responses[i]
      return (
        r && !r.success &&
        ['messaging/registration-token-not-registered', 'messaging/invalid-registration-token', 'messaging/invalid-argument'].includes(r.error?.code || '')
      )
    })
    if (invalidTokens.length > 0) {
      await db.chatMessage
        .deleteMany({ where: { channelId: 'system-fcm-tokens', content: { in: invalidTokens } } })
        .catch(() => {})
    }
  }
}

/** Firebase project id from the configured service account, if any.
 *  Safe to expose (not a secret) — used to verify the service account
 *  matches the app's google-services.json project. */
export function getFirebaseProjectId(): string | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim()
  if (!raw) return null
  const parsed = parseServiceAccount(raw)
  if (typeof parsed?.project_id === 'string') return parsed.project_id
  // Last resort: even an otherwise-unparseable paste usually still contains
  // the project_id field verbatim — surfacing it makes wrong-project and
  // truncated pastes diagnosable from the status endpoint.
  const m = raw.match(/"project_id"\s*:\s*"([^"]+)"/)
  return m ? m[1] : null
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

    // 2. Dispatch push to each subscription (empty for native-only users)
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

  // 3. Native devices (Capacitor/FCM) receive the same payload natively.
  await sendFcmToUsers(distinctIds, payload).catch(() => {})
}

/**
 * Schedule an outside-app push to run after the response is sent. Floating
 * promises can be frozen/killed by serverless once the response ends, which
 * silently drops ringing/message pushes. Falls back to a plain dispatch when
 * called outside a request context (after() unavailable).
 */
export function scheduleNotifyUsersOutsideApp(userIds: string[], payload: PushPayload) {
  const run = async () => {
    await notifyUsersOutsideApp(userIds, payload).catch(() => {})
  }
  try {
    after(run)
  } catch {
    void run()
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
