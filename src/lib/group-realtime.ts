import { getSupabaseConfig, supabaseStorageReady } from '@/lib/group-media'

export type GroupPokeKind = 'messages' | 'detail' | 'call' | 'group'

export function groupRealtimeTopic(groupId: string) {
  return `mapstar-group-${groupId}`
}

export function userRealtimeTopic(userId: string) {
  return `mapstar-user-${userId}`
}

async function sendRealtimeBroadcast(messages: Array<Record<string, any>>) {
  if (!messages.length || !supabaseStorageReady()) return
  const { url, key } = getSupabaseConfig()
  if (!url || !key) return
  try {
    const res = await fetch(`${url}/realtime/v1/api/broadcast`, {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ messages }),
    })
    if (!res.ok) {
      const text = await res.text().catch(() => '')
      console.warn('[group-realtime] broadcast failed:', res.status, text.slice(0, 200))
    }
  } catch (err: any) {
    console.warn('[group-realtime] broadcast error:', err?.message || err)
  }
}

/**
 * Sends a tiny "poke" (no message content, so nothing private is broadcast)
 * to the group channel and optionally each affected member's personal channel.
 * Clients react by fetching fresh data through the authenticated API.
 */
export async function broadcastGroupPoke(
  groupId: string,
  kind: GroupPokeKind = 'messages',
  userIds?: string[]
) {
  if (!groupId) return
  const now = Date.now()
  const messages: Array<Record<string, any>> = [
    { topic: groupRealtimeTopic(groupId), event: 'poke', payload: { kind, groupId, at: now }, private: false },
  ]
  const uniqueUsers = Array.from(new Set((userIds || []).filter((id) => typeof id === 'string' && id.length > 0)))
  for (const uid of uniqueUsers.slice(0, 200)) {
    messages.push({
      topic: userRealtimeTopic(uid),
      event: 'poke',
      payload: { kind: 'group', groupId, at: now },
      private: false,
    })
  }
  await sendRealtimeBroadcast(messages)
}

/** Pokes a set of users' personal channels (directory + notifications refresh). */
export async function broadcastUserPoke(
  userIds: string[],
  groupId?: string,
  kind: GroupPokeKind = 'detail'
) {
  const now = Date.now()
  const uniqueUsers = Array.from(new Set((userIds || []).filter((id) => typeof id === 'string' && id.length > 0)))
  const messages = uniqueUsers.slice(0, 200).map((uid) => ({
    topic: userRealtimeTopic(uid),
    event: 'poke',
    payload: { kind: 'group', groupId: groupId || null, at: now },
    private: false,
  }))
  await sendRealtimeBroadcast(messages)
}
