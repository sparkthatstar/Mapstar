'use client'

import { getGroupRealtimeClient } from './group-realtime-client'

/**
 * Lightweight Supabase Realtime broadcast helpers for WebRTC call signaling.
 * All call state, auth, and SDP/ICE payloads remain durably persisted via /api/call;
 * Realtime broadcasts simply wake the peer immediately instead of waiting for the next poll.
 */

export function callSignalTopic(callId: string): string {
  return `mapstar-call-${callId}`
}

export function userIncomingCallTopic(userId: string): string {
  return `mapstar-user-calls-${userId}`
}

export function broadcastCallEvent(topic: string, event: string, payload: Record<string, any> = {}): void {
  const client = getGroupRealtimeClient()
  if (!client || !topic) return
  try {
    const channel = client.channel(topic, { config: { broadcast: { self: false } } })
    channel.subscribe((status: string) => {
      if (status === 'SUBSCRIBED') {
        channel
          .send({ type: 'broadcast', event, payload })
          .catch(() => {})
          .finally(() => {
            setTimeout(() => {
              try {
                client.removeChannel(channel).catch(() => {})
              } catch {}
            }, 300)
          })
      }
    })
  } catch {}
}

export function subscribeCallTopic(
  topic: string,
  event: string,
  onEvent: (payload: Record<string, any>) => void
): () => void {
  const client = getGroupRealtimeClient()
  if (!client || !topic) return () => {}

  let active = true
  const channel = client.channel(topic, { config: { broadcast: { self: false } } })
  channel.on('broadcast', { event }, (msg: any) => {
    if (!active) return
    try {
      onEvent((msg && (msg.payload || msg)) || {})
    } catch {}
  })
  channel.subscribe()

  return () => {
    active = false
    try {
      client.removeChannel(channel).catch(() => {})
    } catch {}
  }
}
