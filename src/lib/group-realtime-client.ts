'use client'

import { createClient, type SupabaseClient } from '@supabase/supabase-js'

let cachedClient: SupabaseClient | null | undefined

function envUsable(value: string) {
  return Boolean(value) && !/your-|<<<|placeholder|example/i.test(value)
}

/** Lazily creates a single browser Realtime client (null when not configured). */
export function getGroupRealtimeClient(): SupabaseClient | null {
  if (cachedClient !== undefined) return cachedClient
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '')
  const key = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim()
  if (!url || !key || !envUsable(url) || !envUsable(key)) {
    cachedClient = null
    return cachedClient
  }
  try {
    cachedClient = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      realtime: { params: { eventsPerSecond: 20 } },
    })
  } catch {
    cachedClient = null
  }
  return cachedClient
}

export function groupRealtimeTopic(groupId: string) {
  return `mapstar-group-${groupId}`
}

export function userRealtimeTopic(userId: string) {
  return `mapstar-user-${userId}`
}

/**
 * Subscribes to lightweight group "poke" signals. The payload only says which
 * kind of data changed; the client then reloads through the authenticated API.
 *
 * `onStatus` reports whether the realtime socket is currently subscribed so
 * callers can fall back to faster polling when realtime is unavailable.
 */
export function subscribeRealtimePokes(
  topics: string[],
  onPoke: (payload: { kind?: string; groupId?: string | null }) => void,
  onStatus?: (connected: boolean) => void
): () => void {
  const client = getGroupRealtimeClient()
  const cleanTopics = Array.from(new Set(topics.filter(Boolean)))
  if (!client || cleanTopics.length === 0) {
    onStatus?.(false)
    return () => {}
  }

  let active = true
  const channels = cleanTopics.map((topic) => {
    const channel = client.channel(topic, { config: { broadcast: { self: false } } })
    channel.on('broadcast', { event: 'poke' }, (event: any) => {
      if (!active) return
      const payload = (event && (event.payload || event)) || {}
      try {
        onPoke({
          kind: typeof payload.kind === 'string' ? payload.kind : undefined,
          groupId: payload.groupId || null,
        })
      } catch {}
    })
    channel.subscribe((status: string) => {
      if (!active) return
      if (status === 'SUBSCRIBED') onStatus?.(true)
      else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        onStatus?.(false)
      }
    })
    return channel
  })

  return () => {
    active = false
    for (const channel of channels) {
      try {
        client.removeChannel(channel).catch(() => {})
      } catch {}
    }
  }
}
