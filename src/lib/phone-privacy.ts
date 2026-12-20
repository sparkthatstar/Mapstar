import { createHash } from 'crypto'
import { db } from './db'

export type PhoneVisibility = 'EVERYONE' | 'REGISTERED' | 'CONNECTIONS' | 'PRIVATE'

export const ALLOWED_PHONE_VISIBILITIES: ReadonlySet<string> = new Set([
  'EVERYONE',
  'REGISTERED',
  'CONNECTIONS',
  'PRIVATE',
])

export const DEFAULT_PHONE_VISIBILITY: PhoneVisibility = 'PRIVATE'

const PRIVACY_CHANNEL = 'system-phone-privacy'
const REVEAL_LOG_CHANNEL = 'system-phone-reveal-logs'

// In-memory anti-scraping trackers (supplemented by checkRateLimit)
const distinctRevealTracker = new Map<string, Array<{ targetId: string; ts: number }>>()
const blockedRequesters = new Map<string, number>()

export function hashIdentifier(val: string): string {
  return createHash('sha256').update(val).digest('hex').slice(0, 16)
}

export async function getUserPhoneVisibility(userId: string): Promise<PhoneVisibility> {
  try {
    const row = await db.chatMessage.findFirst({
      where: {
        channelId: PRIVACY_CHANNEL,
        senderId: userId,
        content: { startsWith: '[PHONE_PRIVACY:' },
      },
      orderBy: { createdAt: 'desc' },
      select: { content: true },
    })
    if (row) {
      const m = row.content.match(/\[PHONE_PRIVACY:(.*?)\]/)
      if (m?.[1]) {
        const parsed = JSON.parse(m[1])
        if (parsed?.visibility && ALLOWED_PHONE_VISIBILITIES.has(parsed.visibility)) {
          return parsed.visibility as PhoneVisibility
        }
      }
    }
  } catch {}
  return DEFAULT_PHONE_VISIBILITY
}

export async function setUserPhoneVisibility(
  userId: string,
  visibility: PhoneVisibility
): Promise<PhoneVisibility> {
  await db.chatMessage.create({
    data: {
      channelId: PRIVACY_CHANNEL,
      senderId: userId,
      senderName: 'System',
      senderRole: 'MEMBER' as any,
      content: `[PHONE_PRIVACY:${JSON.stringify({
        userId,
        visibility,
        updatedAt: new Date().toISOString(),
      })}]`,
    },
  })
  return visibility
}

export async function hasUserInteraction(userA: string, userB: string): Promise<boolean> {
  if (!userA || !userB || userA === userB) return false
  try {
    const dmChannel1 = `dm-${[userA, userB].sort().join('__')}`
    const [dmMsg, deal] = await Promise.all([
      db.chatMessage.findFirst({
        where: {
          OR: [
            { channelId: dmChannel1 },
            {
              AND: [
                { channelId: { startsWith: 'dm-' } },
                { channelId: { contains: userA } },
                { channelId: { contains: userB } },
              ],
            },
          ],
        },
        select: { id: true },
      }),
      db.deal.findFirst({
        where: {
          OR: [
            { buyerId: userA, sellerId: userB },
            { buyerId: userB, sellerId: userA },
          ],
        },
        select: { id: true },
      }),
    ])
    return Boolean(dmMsg || deal)
  } catch {
    return false
  }
}

export function checkAntiScrapingLimits(params: {
  actorKey: string
  targetUserId: string
}): { allowed: boolean; retryAfterSeconds?: number; reason?: string } {
  const { actorKey, targetUserId } = params
  const now = Date.now()

  const blockedUntil = blockedRequesters.get(actorKey)
  if (blockedUntil && blockedUntil > now) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((blockedUntil - now) / 1000)),
      reason: 'Temporarily throttled due to suspicious phone reveal activity.',
    }
  }

  const oneHourAgo = now - 60 * 60 * 1000
  const oneMinAgo = now - 60 * 1000
  const history = (distinctRevealTracker.get(actorKey) || []).filter((e) => e.ts > oneHourAgo)

  // Burst detection: >= 5 distinct profiles in 60 seconds -> 30-min block
  const recentDistinct = new Set(history.filter((e) => e.ts > oneMinAgo).map((e) => e.targetId))
  if (!recentDistinct.has(targetUserId) && recentDistinct.size >= 5) {
    const blockMs = 30 * 60 * 1000
    blockedRequesters.set(actorKey, now + blockMs)
    return {
      allowed: false,
      retryAfterSeconds: 1800,
      reason: 'Automated reveal pattern detected. Access temporarily restricted.',
    }
  }

  // Hourly distinct-profile cap: max 10 distinct profiles per hour
  const hourlyDistinct = new Set(history.map((e) => e.targetId))
  if (!hourlyDistinct.has(targetUserId) && hourlyDistinct.size >= 10) {
    return {
      allowed: false,
      retryAfterSeconds: 900,
      reason: 'Hourly limit on distinct phone number reveals reached.',
    }
  }

  history.push({ targetId: targetUserId, ts: now })
  distinctRevealTracker.set(actorKey, history)
  return { allowed: true }
}

export async function logPhoneRevealEvent(params: {
  requesterId: string | null
  ipHash: string
  targetUserId: string
  allowed: boolean
  reason: string
}): Promise<void> {
  try {
    await db.chatMessage.create({
      data: {
        channelId: REVEAL_LOG_CHANNEL,
        senderId: params.requesterId || 'anonymous',
        senderName: 'PrivacyAudit',
        senderRole: 'MEMBER' as any,
        content: `[PHONE_REVEAL_LOG:${JSON.stringify({
          requesterId: params.requesterId,
          ipHash: params.ipHash,
          targetUserId: params.targetUserId,
          allowed: params.allowed,
          reason: params.reason,
          timestamp: new Date().toISOString(),
        })}]`,
      },
    })
  } catch {}
}
