import { db } from './db'

export const DEFAULT_READ_RECEIPTS = true
const READ_RECEIPTS_CHANNEL = 'system-read-receipts'

/**
 * Returns whether the given user has read receipts enabled (defaults to true).
 */
export async function getUserReadReceipts(userId: string): Promise<boolean> {
  if (!userId) return DEFAULT_READ_RECEIPTS
  try {
    const row = await db.chatMessage.findFirst({
      where: {
        channelId: READ_RECEIPTS_CHANNEL,
        senderId: userId,
        content: { startsWith: '[READ_RECEIPTS:' },
      },
      orderBy: { createdAt: 'desc' },
      select: { content: true },
    })
    if (row) {
      const m = row.content.match(/\[READ_RECEIPTS:(.*?)\]/)
      if (m?.[1]) {
        const parsed = JSON.parse(m[1])
        if (typeof parsed?.enabled === 'boolean') {
          return parsed.enabled
        }
      }
    }
  } catch {}
  return DEFAULT_READ_RECEIPTS
}

/**
 * Batch-fetches read receipt preferences for a set of user IDs.
 */
export async function getUsersReadReceiptsMap(userIds: string[]): Promise<Map<string, boolean>> {
  const result = new Map<string, boolean>()
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)))
  for (const id of uniqueIds) result.set(id, DEFAULT_READ_RECEIPTS)
  if (uniqueIds.length === 0) return result

  try {
    const rows = await db.chatMessage.findMany({
      where: {
        channelId: READ_RECEIPTS_CHANNEL,
        senderId: { in: uniqueIds },
        content: { startsWith: '[READ_RECEIPTS:' },
      },
      orderBy: { createdAt: 'desc' },
      select: { senderId: true, content: true },
    })
    const seen = new Set<string>()
    for (const row of rows) {
      if (seen.has(row.senderId)) continue
      seen.add(row.senderId)
      try {
        const m = row.content.match(/\[READ_RECEIPTS:(.*?)\]/)
        if (m?.[1]) {
          const parsed = JSON.parse(m[1])
          if (typeof parsed?.enabled === 'boolean') {
            result.set(row.senderId, parsed.enabled)
          }
        }
      } catch {}
    }
  } catch {}
  return result
}

/**
 * Persists the user's read receipts preference.
 */
export async function setUserReadReceipts(userId: string, enabled: boolean): Promise<boolean> {
  await db.chatMessage.create({
    data: {
      channelId: READ_RECEIPTS_CHANNEL,
      senderId: userId,
      senderName: 'System',
      senderRole: 'MEMBER' as any,
      content: `[READ_RECEIPTS:${JSON.stringify({
        userId,
        enabled,
        updatedAt: new Date().toISOString(),
      })}]`,
    },
  })
  return enabled
}
