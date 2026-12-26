import { NextRequest, NextResponse, after } from 'next/server'
import { randomBytes } from 'crypto'
import { db } from '@/lib/db'
import { getUserSession } from '@/lib/user-auth'
import { getAdminSession } from '@/lib/admin-auth'
import { notifyUsersOutsideApp, dismissCallNotificationOnDevices } from '@/lib/push-service'
import { checkRateLimit } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

const CALL_ID_RE = /^[A-Za-z0-9_-]{5,120}$/
const SIGNAL_TYPES = new Set(['offer', 'answer', 'candidate'])
const MAX_PAYLOAD_BYTES = 100 * 1024 // 100 KB cap per signaling payload

function safeCallId(value: unknown): string {
  return typeof value === 'string' && CALL_ID_RE.test(value) ? value : ''
}

function parseDmParticipants(channelId: string): string[] {
  if (!channelId.startsWith('dm-')) return []
  const clean = channelId.slice(3)
  if (clean.includes('__')) return clean.split('__').filter(Boolean)
  return clean.split('-').filter(Boolean)
}

function isSafeDmForCall(channelId: string, callerId: string, calleeId: string): boolean {
  if (!channelId.startsWith('dm-') || channelId.length > 160) return false
  const participants = parseDmParticipants(channelId)
  return participants.includes(callerId) && participants.includes(calleeId) && participants.length === 2
}

function userCallTopic(userId: string): string {
  return `mapstar-user-calls-${userId}`
}

/** Fire-and-forget Supabase Realtime broadcast (public channels, same
 *  topics the web overlay subscribes to). Wakes peers instantly instead of
 *  waiting for their next poll; failures are silent by design. */
async function broadcastCallRealtime(topic: string, event: string, payload: Record<string, any>) {
  try {
    const base = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '')
    const key = (
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      ''
    ).trim()
    if (!base || !key) return
    await fetch(`${base}/realtime/v1/broadcast`, {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ messages: [{ topic, event, payload }] }),
      signal: AbortSignal.timeout(5000),
    })
  } catch {}
}

async function getAuthenticatedCallUser() {
  try {
    const sessionUser = await getUserSession()
    if (sessionUser) return sessionUser
  } catch {}

  try {
    const admin = await getAdminSession()
    if (admin?.email) {
      // Resolve the admin cookie to a real, active User row. Never fabricate a
      // synthetic sender id (e.g. "admin") because ChatMessage.senderId is a
      // foreign key and would break call-log ownership.
      const dbUser = await db.user.findUnique({
        where: { email: admin.email.trim().toLowerCase() },
        select: {
          id: true,
          email: true,
          fullName: true,
          phone: true,
          role: true,
          status: true,
          ninVerified: true,
          bvnVerified: true,
        },
      })
      if (
        dbUser &&
        dbUser.role === 'ADMIN' &&
        dbUser.status !== 'BANNED' &&
        dbUser.status !== 'SUSPENDED'
      ) {
        return {
          ...dbUser,
          fullName: dbUser.fullName || 'Administrator',
        }
      }
    }
  } catch {}

  return null
}

interface CallSignal {
  id?: string
  senderId: string
  type: 'offer' | 'answer' | 'candidate' | 'end'
  payload: any
  timestamp: number
}

interface ActiveCallSession {
  callId: string
  callerId: string
  callerName: string
  calleeId: string
  calleeName: string
  channelId: string
  status: 'RINGING' | 'CONNECTED' | 'REJECTED' | 'ENDED' | 'MISSED' | 'BUSY'
  video?: boolean
  createdAt: number
  connectedAt?: number
  endedAt?: number
  duration?: number
  lastSeenAt?: number
  signals: CallSignal[]
}

// In-memory accelerator cache (complemented by Supabase PostgreSQL durable storage)
const memCalls: Map<string, ActiveCallSession> =
  (globalThis as any).__mapstar_active_calls ||
  ((globalThis as any).__mapstar_active_calls = new Map())

// A call can be rejected by the callee and ended by the caller at nearly the
// same moment. Keep a single "Voice call" card per call in the chat thread.
async function hasCallLog(channelId: string, callId: string): Promise<boolean> {
  try {
    const existing = await db.chatMessage.findFirst({
      where: {
        channelId,
        AND: [
          { content: { contains: '[CALL_LOG:' } },
          { content: { contains: callId } },
        ],
      },
      select: { id: true },
    })
    return Boolean(existing)
  } catch {
    return false
  }
}

// Synthetic GET calls are rejected unless the signer maps to a real admin row.
function isCallParticipantOrAdmin(
  user: { id: string; email?: string | null; phone?: string | null; role?: string },
  info: { callerId?: string | null; calleeId?: string | null } | null | undefined
): boolean {
  if (user.role === 'ADMIN') return true
  if (!info) return false
  if (info.callerId && info.callerId === user.id) return true
  if (info.calleeId) {
    if (info.calleeId === user.id) return true
    if (user.email && info.calleeId.toLowerCase() === user.email.toLowerCase()) return true
    if (user.phone && info.calleeId === user.phone) return true
  }
  return false
}

async function resolveCallParticipants(callId: string): Promise<{ callerId: string; calleeId: string } | null> {
  const mem = memCalls.get(callId)
  if (mem) {
    return { callerId: mem.callerId, calleeId: mem.calleeId }
  }
  try {
    const initMsg = await db.chatMessage.findFirst({
      where: {
        channelId: `call-${callId}`,
        content: { contains: '[CALL_INITIATE:' },
      },
      select: { content: true },
    })
    if (initMsg) {
      const match = initMsg.content.match(/\[CALL_INITIATE:(.*?)\]/)
      if (match?.[1]) {
        const parsed = JSON.parse(match[1])
        return {
          callerId: String(parsed.callerId || ''),
          calleeId: String(parsed.calleeId || ''),
        }
      }
    }
  } catch {}
  return null
}

/**
 * GET /api/call
 * Query params:
 * - action=incoming: Checks for incoming ringing calls for the current user (backed by database)
 * - action=poll&callId=...&since=...: Checks call state and signals for an active call (backed by database)
 */
export async function GET(req: NextRequest) {
  try {
    const limit = await checkRateLimit(req, {
      prefix: 'call-get',
      maxAttempts: 300,
      windowMs: 60 * 1000,
    })
    if (!limit.allowed) {
      return NextResponse.json(
        { error: 'Too many call requests. Please wait a moment.' },
        { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
      )
    }

    const { searchParams } = new URL(req.url)
    const action = searchParams.get('action') || 'incoming'
    const rawCallId = searchParams.get('callId')
    const callId = rawCallId ? safeCallId(rawCallId) : null
    const parsedSince = parseInt(searchParams.get('since') || '0', 10)
    const since = Number.isFinite(parsedSince) && parsedSince > 0 ? parsedSince : 0

    if (rawCallId && !callId) {
      return NextResponse.json({ error: 'Invalid Call ID' }, { status: 400 })
    }
    if (!['incoming', 'poll', 'history', 'all'].includes(action)) {
      return NextResponse.json({ error: 'Invalid action' }, { status: 400 })
    }

    const user = await getAuthenticatedCallUser()

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized: User session required' }, { status: 401 })
    }

    // 1. Check for incoming ringing calls for the current user
    if (action === 'incoming') {
      const now = Date.now()

      // Quick check: In-memory cache first for instant sub-millisecond signaling
      for (const call of memCalls.values()) {
        const isMemTarget =
          call.callerId !== user.id &&
          (call.calleeId === user.id ||
            (user.email && call.calleeId?.toLowerCase() === user.email.toLowerCase()) ||
            (user.phone && call.calleeId === user.phone) ||
            (call.channelId && call.channelId.startsWith('dm-') && call.channelId.includes(user.id)))

        if (isMemTarget && call.status === 'RINGING' && now - call.createdAt < 60000) {
          return NextResponse.json({
            incomingCall: {
              callId: call.callId,
              callerId: call.callerId,
              callerName: call.callerName,
              channelId: call.channelId,
              status: call.status,
              video: Boolean(call.video),
              createdAt: call.createdAt,
            },
          })
        }
      }

      const sixtySecondsAgo = new Date(Date.now() - 60000)

      const targetChannels: string[] = [`user-calls-${user.id}`]
      if (user.email) {
        targetChannels.push(`user-calls-${user.email}`)
        targetChannels.push(`user-calls-${user.email.toLowerCase()}`)
      }
      if (user.phone) {
        targetChannels.push(`user-calls-${user.phone}`)
      }

      // Query database for recent incoming call notifications directed to this user
      const incomingMsgs = await db.chatMessage.findMany({
        where: {
          OR: [
            { channelId: { in: targetChannels } },
            {
              channelId: { startsWith: 'call-' },
              content: { contains: '[CALL_INITIATE:' },
            },
            {
              channelId: { startsWith: 'dm-', contains: user.id },
              content: { contains: '[INCOMING_CALL:' },
            },
          ],
          createdAt: { gte: sixtySecondsAgo },
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
        select: { content: true, createdAt: true, channelId: true },
      }).catch(() => [])

      for (const m of incomingMsgs) {
        let callData: any = null
        if (m.content.includes('[INCOMING_CALL:')) {
          const match = m.content.match(/\[INCOMING_CALL:(.*?)\]/)
          if (match && match[1]) {
            try { callData = JSON.parse(match[1]) } catch {}
          }
        } else if (m.content.includes('[CALL_INITIATE:')) {
          const match = m.content.match(/\[CALL_INITIATE:(.*?)\]/)
          if (match && match[1]) {
            try { callData = JSON.parse(match[1]) } catch {}
          }
        }

        const isTargetUser =
          callData &&
          callData.callerId !== user.id &&
          (callData.calleeId === user.id ||
            (user.email && callData.calleeId?.toLowerCase() === user.email.toLowerCase()) ||
            (user.phone && callData.calleeId === user.phone) ||
            (callData.channelId && callData.channelId.startsWith('dm-') && callData.channelId.includes(user.id)))

        if (isTargetUser) {
          const targetCallId = callData.callId

          // Check if call was already ended, rejected, or answered
          const statusMsg = await db.chatMessage.findFirst({
            where: {
              channelId: `call-${targetCallId}`,
              content: { contains: '[CALL_STATUS:' },
            },
            orderBy: { createdAt: 'desc' },
            select: { content: true },
          }).catch(() => null)

          let currentStatus = 'RINGING'
          if (statusMsg) {
            const sm = statusMsg.content.match(/\[CALL_STATUS:(.*?)\]/)
            if (sm && sm[1]) {
              try {
                const parsed = JSON.parse(sm[1])
                currentStatus = parsed.status || 'RINGING'
              } catch {}
            }
          }

          const callAge = Date.now() - (callData.createdAt || m.createdAt.getTime())
          if (currentStatus === 'RINGING' && callAge < 60000 && callAge > -15000) {
            return NextResponse.json({
              incomingCall: {
                callId: targetCallId,
                callerId: callData.callerId,
                callerName: callData.callerName,
                channelId: callData.channelId,
                status: 'RINGING',
                video: Boolean(callData.video),
                createdAt: callData.createdAt || m.createdAt.getTime(),
              },
            })
          }
        }
      }

      return NextResponse.json({ incomingCall: null })
    }

    // 2. Poll active call status & WebRTC signals from database
    if (action === 'poll') {
      if (!callId) {
        return NextResponse.json({ error: 'Call ID required' }, { status: 400 })
      }

      // Check in-memory session first for instant sub-millisecond updates
      const mem = memCalls.get(callId)
      if (mem) mem.lastSeenAt = Date.now()

      // Query latest call status from DB (isolated from candidate messages)
      const latestStatusMsg = await db.chatMessage.findFirst({
        where: {
          channelId: `call-${callId}`,
          content: { contains: '[CALL_STATUS:' },
        },
        orderBy: { createdAt: 'desc' },
        select: { content: true },
      }).catch(() => null)

      let callStatus = mem?.status || 'RINGING'
      let connectedAt = mem?.connectedAt
      let endedAt = mem?.endedAt
      let duration = mem?.duration || 0

      if (latestStatusMsg) {
        const match = latestStatusMsg.content.match(/\[CALL_STATUS:(.*?)\]/)
        if (match && match[1]) {
          try {
            const st = JSON.parse(match[1])
            if (st.status) callStatus = st.status
            if (st.connectedAt) connectedAt = st.connectedAt
            if (st.endedAt) endedAt = st.endedAt
            if (st.duration !== undefined) duration = st.duration
          } catch {}
        }
      }

      // If mem says ENDED or REJECTED, enforce it (takes precedence over DB lag)
      if (mem && (mem.status === 'ENDED' || mem.status === 'REJECTED')) {
        callStatus = mem.status
        if (mem.endedAt) endedAt = mem.endedAt
        if (mem.duration !== undefined) duration = mem.duration
      }

      // Find call initiation info
      let callInfo = mem
        ? {
            callId: mem.callId,
            callerId: mem.callerId,
            callerName: mem.callerName,
            calleeId: mem.calleeId,
            calleeName: mem.calleeName,
            channelId: mem.channelId,
            createdAt: mem.createdAt,
          }
        : null

      if (!callInfo) {
        const initMsg = await db.chatMessage.findFirst({
          where: {
            channelId: `call-${callId}`,
            content: { contains: '[CALL_INITIATE:' },
          },
          select: { content: true },
        }).catch(() => null)

        if (initMsg) {
          const match = initMsg.content.match(/\[CALL_INITIATE:(.*?)\]/)
          if (match && match[1]) {
            try {
              callInfo = JSON.parse(match[1])
            } catch {}
          }
        }
      }

      if (!callInfo && callStatus !== 'ENDED') {
        callStatus = 'ENDED'
      }

      if (callInfo && !isCallParticipantOrAdmin(user, callInfo)) {
        return NextResponse.json({ error: 'Forbidden: You are not a participant in this call.' }, { status: 403 })
      }
      if (!callInfo && user.role !== 'ADMIN') {
        return NextResponse.json({ error: 'Call not found or unauthorized.' }, { status: 404 })
      }

      // Fetch signals since timestamp. Filter by sender in SQL so our own
      // (potentially many) ICE candidates can never crowd out the peer's
      // offer/answer from the result window.
      const newSignals: CallSignal[] = []
      const seenSignalKeys = new Set<string>()
      const signalKey = (sig: any) =>
        String(sig?.id || sig?.signalId || `${sig?.senderId || ''}:${sig?.type || ''}:${sig?.timestamp || 0}`)

      // In-memory signals first
      if (mem && mem.signals) {
        for (const sig of mem.signals) {
          if (sig.senderId === user.id || sig.timestamp < since) continue
          const key = signalKey(sig)
          if (seenSignalKeys.has(key)) continue
          seenSignalKeys.add(key)
          newSignals.push(sig)
        }
      }

      // Database signals (ascending, so the offer is always delivered before
      // the candidates that were generated after it). Filtering by createdAt
      // in SQL keeps the bounded window focused on the requested time range,
      // so a long call's newest signals can never fall outside the result.
      const dbSignals = await db.chatMessage.findMany({
        where: {
          channelId: `call-${callId}`,
          content: { contains: '[CALL_SIGNAL:' },
          senderId: { not: user.id },
          createdAt: { gte: new Date(since) },
        },
        orderBy: { createdAt: 'asc' },
        take: 500,
        select: { id: true, content: true },
      }).catch(() => [])

      for (const m of dbSignals) {
        const match = m.content.match(/\[CALL_SIGNAL:(.*?)\]/)
        if (match && match[1]) {
          try {
            const sig = JSON.parse(match[1])
            if (sig.timestamp < since) continue
            const key = signalKey(sig)
            if (seenSignalKeys.has(key)) continue
            seenSignalKeys.add(key)
            newSignals.push(sig)
          } catch {}
        }
      }

      newSignals.sort((a, b) => a.timestamp - b.timestamp)

      // Automatic ring timeout (45 seconds)
      if (callStatus === 'RINGING' && callInfo && Date.now() - (callInfo.createdAt || 0) > 45000) {
        callStatus = 'MISSED'
      }

      return NextResponse.json({
        call: {
          callId: callInfo?.callId || callId,
          callerId: callInfo?.callerId || '',
          callerName: callInfo?.callerName || '',
          calleeId: callInfo?.calleeId || '',
          calleeName: callInfo?.calleeName || '',
          channelId: callInfo?.channelId || '',
          status: callStatus,
          createdAt: callInfo?.createdAt || Date.now(),
          connectedAt,
          endedAt,
          duration,
        },
        signals: newSignals,
      })
    }

    // 3. Get Call History Tracker data (for Star Power and Call Logs)
    if (action === 'history' || action === 'all') {
      const isAdmin = user.role === 'ADMIN'
      const onlyUser = searchParams.get('onlyUser') === 'true'

      // Fetch call initiation events from database
      const initiateMsgs = await db.chatMessage.findMany({
        where: {
          channelId: { startsWith: 'call-' },
          content: { contains: '[CALL_INITIATE:' },
        },
        orderBy: { createdAt: 'desc' },
        take: 300,
        select: {
          id: true,
          channelId: true,
          content: true,
          createdAt: true,
        },
      }).catch(() => [])

      const historyItems: any[] = []
      const seenCallIds = new Set<string>()

      // 1. Process active/recent in-memory calls first
      for (const mem of memCalls.values()) {
        if (isAdmin || mem.callerId === user.id || mem.calleeId === user.id) {
          seenCallIds.add(mem.callId)
          let displayStatus: 'COMPLETED' | 'MISSED' | 'DECLINED' | 'IN_PROGRESS' | 'RINGING' = 'RINGING'
          if (mem.status === 'CONNECTED') displayStatus = 'IN_PROGRESS'
          else if (mem.status === 'ENDED') displayStatus = (mem.duration && mem.duration > 0) ? 'COMPLETED' : 'MISSED'
          else if (mem.status === 'REJECTED') displayStatus = 'DECLINED'
          else if (mem.status === 'MISSED') displayStatus = 'MISSED'

          historyItems.push({
            callId: mem.callId,
            callerId: mem.callerId,
            callerName: mem.callerName || 'Caller',
            ...(isAdmin ? { callerEmail: (mem as any).callerEmail } : {}),
            callerRole: (mem as any).callerRole || 'MEMBER',
            calleeId: mem.calleeId,
            calleeName: mem.calleeName || 'User',
            ...(isAdmin ? { calleeEmail: (mem as any).calleeEmail } : {}),
            calleeRole: (mem as any).calleeRole || 'MEMBER',
            channelId: mem.channelId,
            status: displayStatus,
            rawStatus: mem.status,
            duration: mem.duration || 0,
            createdAt: mem.createdAt,
            endedAt: mem.endedAt,
          })
        }
      }

      // Batch fetch all call status records in a single query (prevents N+1 database timeouts)
      const statusMsgs = await db.chatMessage.findMany({
        where: {
          channelId: { startsWith: 'call-' },
          content: { contains: '[CALL_STATUS:' },
        },
        orderBy: { createdAt: 'desc' },
        take: 300,
        select: { channelId: true, content: true },
      }).catch(() => [])

      const statusMap = new Map<string, any>()
      for (const sm of statusMsgs) {
        if (!statusMap.has(sm.channelId)) {
          const match = sm.content.match(/\[CALL_STATUS:(.*?)\]/)
          if (match && match[1]) {
            try {
              statusMap.set(sm.channelId, JSON.parse(match[1]))
            } catch {}
          }
        }
      }

      // 2. Process database records
      for (const msg of initiateMsgs) {
        try {
          const match = msg.content.match(/\[CALL_INITIATE:(.*?)\]/)
          if (!match || !match[1]) continue
          const initData = JSON.parse(match[1])
          const callId = initData.callId
          if (!callId || seenCallIds.has(callId)) continue
          seenCallIds.add(callId)

          // Non-admins can only ever view their own call history
          if (!isAdmin && initData.callerId !== user.id && initData.calleeId !== user.id) {
            continue
          }

          // Read status from batch map
          const parsedStatus = statusMap.get(`call-${callId}`)

          let rawStatus = initData.status || 'RINGING'
          let duration = initData.duration || 0
          let endedAt: number | undefined

          if (parsedStatus) {
            rawStatus = parsedStatus.status || rawStatus
            if (parsedStatus.duration !== undefined) duration = parsedStatus.duration
            if (parsedStatus.endedAt) endedAt = parsedStatus.endedAt
          }

          // If still marked RINGING after 2 minutes, classify as MISSED
          const callAge = Date.now() - (initData.createdAt || msg.createdAt.getTime())
          if (rawStatus === 'RINGING' && callAge > 120000) {
            rawStatus = 'MISSED'
          }

          let displayStatus: 'COMPLETED' | 'MISSED' | 'DECLINED' | 'IN_PROGRESS' | 'RINGING' = 'RINGING'
          if (rawStatus === 'CONNECTED') displayStatus = 'IN_PROGRESS'
          else if (rawStatus === 'ENDED') displayStatus = duration > 0 ? 'COMPLETED' : 'MISSED'
          else if (rawStatus === 'REJECTED') displayStatus = 'DECLINED'
          else if (rawStatus === 'MISSED') displayStatus = 'MISSED'

          historyItems.push({
            callId,
            callerId: initData.callerId,
            callerName: initData.callerName || 'Caller',
            ...(isAdmin ? { callerEmail: initData.callerEmail } : {}),
            callerRole: initData.callerRole || 'MEMBER',
            calleeId: initData.calleeId,
            calleeName: initData.calleeName || 'User',
            ...(isAdmin ? { calleeEmail: initData.calleeEmail } : {}),
            calleeRole: initData.calleeRole || 'MEMBER',
            channelId: initData.channelId,
            status: displayStatus,
            rawStatus,
            duration,
            createdAt: initData.createdAt || msg.createdAt.getTime(),
            endedAt,
          })
        } catch {}
      }

      // Sort newest first
      historyItems.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))

      // Compute aggregates
      const totalCalls = historyItems.length
      const completedCalls = historyItems.filter((c) => c.status === 'COMPLETED').length
      const missedCalls = historyItems.filter((c) => c.status === 'MISSED').length
      const declinedCalls = historyItems.filter((c) => c.status === 'DECLINED').length
      const activeCalls = historyItems.filter((c) => c.status === 'IN_PROGRESS' || c.status === 'RINGING').length
      const totalDuration = historyItems.reduce((acc, c) => acc + (c.duration || 0), 0)
      const avgDuration = completedCalls > 0 ? Math.round(totalDuration / completedCalls) : 0

      return NextResponse.json({
        success: true,
        calls: historyItems,
        stats: {
          totalCalls,
          completedCalls,
          missedCalls,
          declinedCalls,
          activeCalls,
          totalDuration,
          avgDuration,
        },
      })
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 })
  } catch (error: any) {
    console.error('[API /api/call GET error]', error)
    return NextResponse.json({ error: 'Call query failed' }, { status: 500 })
  }
}

/**
 * POST /api/call
 * Actions: initiate, accept, reject, end, signal
 * All actions are durably written to Supabase PostgreSQL so that any serverless container sees them immediately.
 */
export async function POST(req: NextRequest) {
  try {
    const limit = await checkRateLimit(req, {
      prefix: 'call-post',
      maxAttempts: 300,
      windowMs: 60 * 1000,
    })
    if (!limit.allowed) {
      return NextResponse.json(
        { error: 'Too many call requests. Please wait a moment.' },
        { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
      )
    }

    const body = await req.json().catch(() => ({}))
    const user = await getAuthenticatedCallUser()

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized: User session required' }, { status: 401 })
    }

    const { action, callId: rawCallId, calleeId, calleeName, channelId, type, payload, duration, video } = body

    if (!['initiate', 'signal', 'accept', 'reject', 'end'].includes(action)) {
      return NextResponse.json({ error: 'Invalid action' }, { status: 400 })
    }

    // 1. INITIATE CALL
    if (action === 'initiate') {
      if (typeof calleeId !== 'string' || !calleeId.trim() || calleeId.length > 200) {
        return NextResponse.json({ error: 'Callee ID is required to start a call.' }, { status: 400 })
      }
      if (channelId !== undefined && channelId !== null && (typeof channelId !== 'string' || channelId.length > 160)) {
        return NextResponse.json({ error: 'Invalid channel ID.' }, { status: 400 })
      }

      const normalizedCalleeId = calleeId.trim()
      // Resolve calleeId to real User id if provided as email, phone, or raw ID
      let resolvedCalleeId: string = normalizedCalleeId
      let resolvedCalleeName = typeof calleeName === 'string' ? calleeName.trim().slice(0, 100) || 'User' : 'User'

      // If calleeId was inadvertently passed as a dm- channel ID (e.g. dm-userA__userB), parse out the target user ID!
      if (resolvedCalleeId.startsWith('dm-')) {
        const clean = resolvedCalleeId.replace('dm-', '')
        const parts = clean.includes('__') ? clean.split('__') : clean.split('-')
        const other = parts.find((p) => p && p !== user.id) || (parts[0] === user.id ? parts[1] : parts[0])
        if (other) {
          resolvedCalleeId = other
        }
      }

      // If resolvedCalleeId is the current user or still invalid, try resolving from channelId
      if ((!resolvedCalleeId || resolvedCalleeId === user.id) && typeof channelId === 'string' && channelId.startsWith('dm-')) {
        const clean = channelId.replace('dm-', '')
        const parts = clean.includes('__') ? clean.split('__') : clean.split('-')
        const other = parts.find((p) => p && p !== user.id)
        if (other) {
          resolvedCalleeId = other
        }
      }

      if (!resolvedCalleeId || resolvedCalleeId.length > 200) {
        return NextResponse.json({ error: 'A valid callee is required to start a call.' }, { status: 400 })
      }

      let calleeUser: any = null
      try {
        calleeUser = await db.user.findFirst({
          where: {
            OR: [
              { id: resolvedCalleeId },
              { email: resolvedCalleeId.toLowerCase() },
              { phone: resolvedCalleeId },
            ],
          },
          select: { id: true, fullName: true, email: true, phone: true, role: true, status: true },
        })
        if (calleeUser) {
          resolvedCalleeId = calleeUser.id
          resolvedCalleeName = calleeUser.fullName || calleeUser.email || resolvedCalleeName
        }
      } catch {}

      // Recipient must exist as a real account so we never write call records to
      // attacker-controlled channel names or non-existent user streams.
      if (!calleeUser) {
        return NextResponse.json({ error: 'Recipient not found.' }, { status: 404 })
      }
      if (calleeUser.id === user.id) {
        return NextResponse.json({ error: 'You cannot call yourself.' }, { status: 400 })
      }
      if (calleeUser.status === 'BANNED' || calleeUser.status === 'SUSPENDED') {
        return NextResponse.json({ error: 'This account is not available to call.' }, { status: 403 })
      }

      // Only Admins can call other Admins. Non-admin users cannot call Mapstar
      // Admin at all; they should use Help & Support instead.
      if (calleeUser.role === 'ADMIN' && user.role !== 'ADMIN') {
        return NextResponse.json(
          { error: 'You cannot call Mapstar Admin. Please use Help & Support.' },
          { status: 403 }
        )
      }

      let targetChannelId = ''
      if (typeof channelId === 'string' && channelId.trim()) {
        const requestedChannel = channelId.trim()
        if (!isSafeDmForCall(requestedChannel, user.id, resolvedCalleeId)) {
          return NextResponse.json(
            { error: 'Invalid DM channel for this call.' },
            { status: 400 }
          )
        }
        targetChannelId = requestedChannel
      }

      const newCallId = `call_${Date.now()}_${randomBytes(4).toString('hex')}`
      if (!targetChannelId) targetChannelId = `call-${newCallId}`
      const now = Date.now()

      const callData = {
        callId: newCallId,
        callerId: user.id,
        callerName: user.fullName || (user.email || '').split('@')[0] || 'Mapstar User',
        callerRole: user.role || 'MEMBER',
        calleeId: resolvedCalleeId,
        calleeName: resolvedCalleeName,
        calleeRole: calleeUser.role || 'MEMBER',
        channelId: targetChannelId,
        status: 'RINGING' as const,
        video: Boolean(video),
        createdAt: now,
      }

      // Busy management: one ringing/active call per user at a time. Memory
      // entries are only *candidates* — serverless instances keep stale
      // CONNECTED/RINGING entries forever when a call ends on another
      // instance, so every candidate is verified against the durable
      // CALL_STATUS stream before it can busy-block anyone (users were
      // getting false "busy" with no call actually ongoing). Stale entries
      // are corrected/evicted in place.
      let busyReason: string | null = null
      const durableInfoOf = async (cid: string): Promise<{ status: string; lastActivityAt: number }> => {
        const [st, lastSignal, lastUsage] = await Promise.all([
          db.chatMessage.findFirst({
            where: { channelId: `call-${cid}`, content: { contains: '[CALL_STATUS:' } },
            orderBy: { createdAt: 'desc' },
            select: { content: true, createdAt: true },
          }).catch(() => null),
          db.chatMessage.findFirst({
            where: { channelId: `call-${cid}`, content: { contains: '[CALL_SIGNAL:' } },
            orderBy: { createdAt: 'desc' },
            select: { createdAt: true },
          }).catch(() => null),
          db.chatMessage.findFirst({
            where: { channelId: 'system-turn-usage', content: { contains: `"callId":"${cid}"` } },
            orderBy: { createdAt: 'desc' },
            select: { createdAt: true },
          }).catch(() => null),
        ])
        let status = 'RINGING'
        if (st) {
          const sm = st.content.match(/\[CALL_STATUS:(\{.*\})\]/s)
          if (sm) { try { status = JSON.parse(sm[1]).status || status } catch {} }
        }
        return {
          status,
          lastActivityAt: Math.max(
            st?.createdAt?.getTime() || 0,
            lastSignal?.createdAt?.getTime() || 0,
            lastUsage?.createdAt?.getTime() || 0
          ),
        }
      }
      const expireStaleCall = async (cid: string) => {
        await db.chatMessage.create({
          data: {
            channelId: `call-${cid}`,
            senderId: user.id,
            senderName: user.fullName || user.email || 'System',
            senderRole: (user.role as any) || 'MEMBER',
            content: `[CALL_STATUS:${JSON.stringify({ callId: cid, status: 'ENDED', endedAt: Date.now(), reason: 'stale' })}]`,
          },
        }).catch(() => null)
        const m = memCalls.get(cid)
        if (m) m.status = 'ENDED'
      }
      for (const [cid, existing] of memCalls.entries()) {
        if (now - existing.createdAt > 2 * 60 * 60 * 1000) { memCalls.delete(cid); continue }
        const involvesCallee = existing.calleeId === resolvedCalleeId
        const involvesCaller = existing.callerId === user.id || existing.calleeId === user.id
        if (!involvesCallee && !involvesCaller) continue
        if (existing.status === 'ENDED' || existing.status === 'REJECTED' || existing.status === 'MISSED' || existing.status === 'BUSY') continue
        const age = now - existing.createdAt
        if (existing.status === 'RINGING' && age >= 45000) { existing.status = 'MISSED'; continue }
        const info = await durableInfoOf(cid).catch(() => ({
          status: existing.status,
          lastActivityAt: existing.lastSeenAt || existing.createdAt,
        }))
        const durable = info.status
        if (durable === 'ENDED' || durable === 'REJECTED' || durable === 'MISSED' || durable === 'BUSY') {
          existing.status = durable as typeof existing.status
          continue
        }
        if (durable === 'CONNECTED' || durable === 'RINGING') {
          if (durable === 'RINGING' && age >= 45000) { existing.status = 'MISSED'; continue }
          if (durable === 'CONNECTED') {
            const lastActivity = Math.max(
              info.lastActivityAt,
              existing.lastSeenAt || 0,
              existing.connectedAt || existing.createdAt
            )
            if (now - lastActivity > 180000) {
              // Orphaned CONNECTED record (a peer vanished without ending):
              // expire it server-side so busy checks and the peer's UI converge.
              await expireStaleCall(cid)
              continue
            }
          }
          busyReason = involvesCallee && existing.callerId !== user.id
            ? 'User is busy on another call.'
            : 'You are already in a call.'
          break
        }
      }
      if (!busyReason) {
        // Cross-instance check via the callee's durable call stream.
        const recent = await db.chatMessage.findMany({
          where: {
            channelId: `user-calls-${resolvedCalleeId}`,
            content: { contains: '[INCOMING_CALL:' },
            createdAt: { gte: new Date(now - 45000) },
          },
          orderBy: { createdAt: 'desc' },
          take: 3,
          select: { content: true, createdAt: true },
        }).catch(() => [] as Array<{ content: string; createdAt: Date }>)
        for (const row of recent) {
          const m = row.content.match(/\[INCOMING_CALL:(\{.*\})\]/s)
          if (!m) continue
          let prev: any
          try { prev = JSON.parse(m[1]) } catch { continue }
          if (!prev?.callId || prev.callId === newCallId) continue
          const prevInfo = await durableInfoOf(prev.callId).catch(() => ({
            status: 'RINGING',
            lastActivityAt: row.createdAt.getTime(),
          }))
          const prevAge = now - row.createdAt.getTime()
          if (prevInfo.status === 'CONNECTED') {
            if (now - prevInfo.lastActivityAt > 180000) {
              await expireStaleCall(prev.callId)
              continue
            }
            busyReason = 'User is busy on another call.'
            break
          }
          if (prevInfo.status === 'RINGING' && prevAge < 40000) {
            busyReason = 'User is busy on another call.'
            break
          }
        }
      }
      if (busyReason) {
        return NextResponse.json({ success: false, status: 'BUSY', error: busyReason }, { status: 409 })
      }

      // Memory cache immediately for instantaneous same-container lookups
      memCalls.set(newCallId, {
        ...callData,
        status: 'RINGING',
        signals: [],
      })

      const safeSenderRole = (user.role as any) || 'MEMBER'

      // A. Write initiation event to call stream in DB
      try {
        await db.chatMessage.create({
          data: {
            channelId: `call-${newCallId}`,
            senderId: user.id,
            senderName: user.fullName || user.email,
            senderRole: safeSenderRole,
            content: `[CALL_INITIATE:${JSON.stringify(callData)}]`,
          },
        })
      } catch (err) {
        console.warn('[Call Initiate stream write warning]', err)
      }

      // F (scheduled early). Ringing push goes out as soon as the initiate
      // record exists — before the secondary channel writes below — so the
      // callee's phone starts ringing seconds sooner. after(): on serverless
      // the instance can be frozen once the response is sent, which silently
      // kills a fire-and-forget promise.
      after(async () => {
        await Promise.allSettled([
          broadcastCallRealtime(userCallTopic(resolvedCalleeId), 'incoming-call', {
            callId: newCallId,
            callerId: user.id,
            callerName: user.fullName || user.email || 'Mapstar User',
            channelId: targetChannelId,
            video: Boolean(video),
          }),
          notifyUsersOutsideApp([resolvedCalleeId], {
          title: `📞 Incoming Call from ${user.fullName || user.email || 'Mapstar User'}`,
          body: 'Tap Answer to speak or Decline.',
          url: `/?tab=chat&channelId=${encodeURIComponent(targetChannelId)}&callId=${encodeURIComponent(newCallId)}`,
          channelId: targetChannelId,
          tab: 'dms',
          isCall: true,
          callId: newCallId,
          callerName: user.fullName || user.email || 'Mapstar User',
          video: Boolean(video),
          }).catch(() => {}),
        ])
      })

      // B+C+E. Secondary delivery channels (resolved-id stream, email/phone
      // streams, DM thread) written in parallel — sequential awaits here used
      // to delay the response (and thus the after() ringing push) by seconds.
      // D note: deliver via the resolved user's account id only (the raw
      // calleeId may be an email/phone supplied by the caller; never write to
      // arbitrary channel names derived from unvalidated input).
      const secondaryWrites: Promise<unknown>[] = [
        db.chatMessage.create({
          data: {
            channelId: `user-calls-${resolvedCalleeId}`,
            senderId: user.id,
            senderName: user.fullName || user.email,
            senderRole: safeSenderRole,
            content: `[INCOMING_CALL:${JSON.stringify(callData)}]`,
          },
        }).catch((err) => console.warn('[Call Initiate user-channel write warning]', err)),
      ]
      if (calleeUser?.email) {
        secondaryWrites.push(
          db.chatMessage.create({
            data: {
              channelId: `user-calls-${calleeUser.email.toLowerCase()}`,
              senderId: user.id,
              senderName: user.fullName || user.email,
              senderRole: safeSenderRole,
              content: `[INCOMING_CALL:${JSON.stringify(callData)}]`,
            },
          }).catch(() => {})
        )
      }
      if (calleeUser?.phone) {
        secondaryWrites.push(
          db.chatMessage.create({
            data: {
              channelId: `user-calls-${calleeUser.phone}`,
              senderId: user.id,
              senderName: user.fullName || user.email,
              senderRole: safeSenderRole,
              content: `[INCOMING_CALL:${JSON.stringify(callData)}]`,
            },
          }).catch(() => {})
        )
      }
      if (targetChannelId.startsWith('dm-')) {
        secondaryWrites.push(
          db.chatMessage.create({
            data: {
              channelId: targetChannelId,
              senderId: user.id,
              senderName: user.fullName || user.email,
              senderRole: safeSenderRole,
              content: `[INCOMING_CALL:${JSON.stringify(callData)}]`,
            },
          }).catch(() => {})
        )
      }
      await Promise.allSettled(secondaryWrites)

      return NextResponse.json({
        success: true,
        callId: newCallId,
        status: 'RINGING',
        call: callData,
      })
    }

    const callId = safeCallId(rawCallId)
    if (!callId) {
      return NextResponse.json({ error: 'Valid Call ID required' }, { status: 400 })
    }

    const participants = await resolveCallParticipants(callId)
    if (!participants && user.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Call not found' }, { status: 404 })
    }
    if (!isCallParticipantOrAdmin(user, participants)) {
      return NextResponse.json({ error: 'Forbidden: You are not a participant in this call.' }, { status: 403 })
    }

    // 1b. TURN USAGE REPORT (client getStats relay-pair byte deltas, used
    // for bandwidth tracking against admin checkpoints)
    if (action === 'turn-usage') {
      const clampBytes = (v: any) => {
        const n = Number(v)
        return Number.isFinite(n) && n > 0 ? Math.min(n, 1e12) : 0
      }
      const bytesSent = clampBytes((body as any).bytesSent)
      const bytesReceived = clampBytes((body as any).bytesReceived)
      const totalBytes = bytesSent + bytesReceived
      {
        await db.chatMessage.create({
          data: {
            channelId: 'system-turn-usage',
            senderId: user.id,
            senderName: user.fullName || user.email || 'User',
            senderRole: (user.role as any) || 'MEMBER',
            content: JSON.stringify({
              at: new Date().toISOString(),
              callId,
              bytesSent,
              bytesReceived,
              totalBytes,
              heartbeat: Boolean((body as any).heartbeat),
            }),
          },
        }).catch(() => null)
      }
      return NextResponse.json({ success: true })
    }

    // 2. SEND WEBRTC SIGNAL (Offer, Answer, ICE Candidate)
    if (action === 'signal') {
      if (typeof type !== 'string' || !SIGNAL_TYPES.has(type)) {
        return NextResponse.json({ error: 'Invalid signal type' }, { status: 400 })
      }
      if (payload === undefined || payload === null) {
        return NextResponse.json({ error: 'Signal type and payload required' }, { status: 400 })
      }
      let serializedPayload = ''
      try {
        serializedPayload = JSON.stringify(payload)
      } catch {
        return NextResponse.json({ error: 'Invalid signal payload' }, { status: 400 })
      }
      if (!serializedPayload || serializedPayload.length > MAX_PAYLOAD_BYTES) {
        return NextResponse.json({ error: 'Signal payload is too large or invalid' }, { status: 400 })
      }

      const signalNow = Date.now()
      const signalData = {
        id: `sig_${signalNow}_${randomBytes(4).toString('hex')}`,
        callId,
        senderId: user.id,
        type: type as 'offer' | 'answer' | 'candidate',
        payload,
        timestamp: signalNow,
      }

      // Write signal directly to the call stream in PostgreSQL. A transient DB
      // failure must not break an in-progress call: the in-memory stream below
      // still carries signaling for peers on the same instance.
      try {
        await db.chatMessage.create({
          data: {
            channelId: `call-${callId}`,
            senderId: user.id,
            senderName: user.fullName || user.email,
            senderRole: user.role,
            content: `[CALL_SIGNAL:${JSON.stringify(signalData)}]`,
          },
        })
      } catch (err) {
        console.warn('[Call signal write warning]', err)
      }

      // Update memory cache if present
      const mem = memCalls.get(callId)
      if (mem) {
        mem.signals.push(signalData)
        mem.lastSeenAt = Date.now()
      }

      return NextResponse.json({ success: true })
    }

    // 3. ACCEPT CALL
    if (action === 'accept') {
      const now = Date.now()

      try {
        await db.chatMessage.create({
          data: {
            channelId: `call-${callId}`,
            senderId: user.id,
            senderName: user.fullName || user.email,
            senderRole: user.role,
            content: `[CALL_STATUS:${JSON.stringify({
              callId,
              status: 'CONNECTED',
              connectedAt: now,
            })}]`,
          },
        })
      } catch (err) {
        console.warn('[Call accept status write warning]', err)
      }

      const mem = memCalls.get(callId)
      if (mem) {
        mem.status = 'CONNECTED'
        mem.connectedAt = now
      }

      return NextResponse.json({ success: true, status: 'CONNECTED' })
    }

    // 4. REJECT CALL
    if (action === 'reject') {
      const now = Date.now()

      // A. Write status to DB
      await db.chatMessage.create({
        data: {
          channelId: `call-${callId}`,
          senderId: user.id,
          senderName: user.fullName || user.email,
          senderRole: user.role,
          content: `[CALL_STATUS:${JSON.stringify({
            callId,
            status: 'REJECTED',
            endedAt: now,
          })}]`,
        },
      }).catch(() => null)

      // B. Write instant END signal to call stream
      await db.chatMessage.create({
        data: {
          channelId: `call-${callId}`,
          senderId: user.id,
          senderName: user.fullName || user.email,
          senderRole: user.role,
          content: `[CALL_SIGNAL:${JSON.stringify({
            callId,
            senderId: user.id,
            type: 'end',
            payload: { reason: 'rejected' },
            timestamp: now,
          })}]`,
        },
      }).catch(() => null)

      const mem = memCalls.get(callId)
      if (mem) {
        mem.status = 'REJECTED'
        mem.endedAt = now
        mem.signals.push({
          senderId: user.id,
          type: 'end' as any,
          payload: { reason: 'rejected' },
          timestamp: now,
        })
      }

      // Record call log in chat thread. Never trust a client-supplied
      // channelId for log writes; resolve it from the persisted call record.
      let logChannelId = mem?.channelId || ''
      let rejectInitData: any = mem
        ? { callerId: mem.callerId, calleeId: mem.calleeId, channelId: mem.channelId }
        : null
      let rejectPartyIds: string[] = [user.id]
      if (mem?.callerId) rejectPartyIds.push(mem.callerId)
      if (mem?.calleeId) rejectPartyIds.push(mem.calleeId)

      if (!logChannelId || logChannelId.startsWith('call-') || !rejectInitData) {
        try {
          const initMsg = await db.chatMessage.findFirst({
            where: {
              channelId: `call-${callId}`,
              content: { contains: '[CALL_INITIATE:' },
            },
            select: { content: true },
          })
          if (initMsg) {
            const match = initMsg.content.match(/\[CALL_INITIATE:(.*?)\]/)
            if (match && match[1]) {
              const initData = JSON.parse(match[1])
              rejectInitData = initData
              logChannelId = initData.channelId
              if (initData.callerId) rejectPartyIds.push(initData.callerId)
              if (initData.calleeId) rejectPartyIds.push(initData.calleeId)
            }
          }
        } catch {}
      }

      // Automatically dismiss ringing banner on receiver and caller devices
      after(async () => {
        for (const pid of rejectPartyIds) {
          await broadcastCallRealtime(userCallTopic(pid), 'call-ended', { callId })
        }
        await dismissCallNotificationOnDevices(rejectPartyIds, callId).catch(() => {})
      })

      if (
        logChannelId &&
        rejectInitData &&
        !logChannelId.startsWith('call-') &&
        isSafeDmForCall(logChannelId, rejectInitData.callerId || '', rejectInitData.calleeId || '') &&
        !(await hasCallLog(logChannelId, callId))
      ) {
        try {
          await db.chatMessage.create({
            data: {
              channelId: logChannelId,
              senderId: user.id,
              senderName: user.fullName || user.email,
              senderRole: user.role,
              content: `[CALL_LOG:${JSON.stringify({
                callId,
                status: 'DECLINED',
                duration: 0,
                createdAt: new Date().toISOString(),
              })}]`,
            },
          })
        } catch {}
      }

      return NextResponse.json({ success: true, status: 'REJECTED' })
    }

    // 5. END CALL (Hangs up for both parties automatically)
    if (action === 'end') {
      const now = Date.now()
      const parsedDuration = Number(duration)
      const durationSeconds =
        Number.isFinite(parsedDuration) && parsedDuration > 0
          ? Math.min(86400, Math.round(parsedDuration))
          : 0
      const memBeforeEnd = memCalls.get(callId)

      // A. Write call status to DB
      await db.chatMessage.create({
        data: {
          channelId: `call-${callId}`,
          senderId: user.id,
          senderName: user.fullName || user.email,
          senderRole: user.role,
          content: `[CALL_STATUS:${JSON.stringify({
            callId,
            status: 'ENDED',
            endedAt: now,
            duration: durationSeconds,
          })}]`,
        },
      }).catch(() => null)

      // B. Write instant END signal to call stream for WebRTC signaling loop
      const endSignal = {
        id: `sig_end_${now}_${Math.random().toString(36).slice(2, 8)}`,
        callId,
        senderId: user.id,
        type: 'end',
        payload: { reason: 'hangup', duration: durationSeconds },
        timestamp: now,
      }
      await db.chatMessage.create({
        data: {
          channelId: `call-${callId}`,
          senderId: user.id,
          senderName: user.fullName || user.email,
          senderRole: user.role,
          content: `[CALL_SIGNAL:${JSON.stringify(endSignal)}]`,
        },
      }).catch(() => null)

      // C. Update in-memory session immediately
      const mem = memCalls.get(callId)
      if (mem) {
        mem.status = 'ENDED'
        mem.endedAt = now
        mem.duration = durationSeconds
        mem.signals.push(endSignal as any)
      }

      // Record call log in chat thread. Only use the validated channel stored
      // with the persisted call initiation record.
      let endLogChannelId = mem?.channelId || ''
      let endCallData: any = mem
        ? { callerId: mem.callerId, calleeId: mem.calleeId, channelId: mem.channelId }
        : null
      let endPartyIds: string[] = [user.id]
      if (mem?.callerId) endPartyIds.push(mem.callerId)
      if (mem?.calleeId) endPartyIds.push(mem.calleeId)

      if (!endLogChannelId || endLogChannelId.startsWith('call-') || !endCallData) {
        try {
          const initMsg = await db.chatMessage.findFirst({
            where: {
              channelId: `call-${callId}`,
              content: { contains: '[CALL_INITIATE:' },
            },
            select: { content: true },
          })
          if (initMsg) {
            const match = initMsg.content.match(/\[CALL_INITIATE:(.*?)\]/)
            if (match && match[1]) {
              const initData = JSON.parse(match[1])
              endCallData = initData
              endLogChannelId = initData.channelId
              if (initData.callerId) endPartyIds.push(initData.callerId)
              if (initData.calleeId) endPartyIds.push(initData.calleeId)
            }
          }
        } catch {}
      }

      // Automatically dismiss active ringing banner from both phone screens
      after(async () => {
        for (const pid of endPartyIds) {
          await broadcastCallRealtime(userCallTopic(pid), 'call-ended', { callId })
        }
        await dismissCallNotificationOnDevices(endPartyIds, callId).catch(() => {})
      })

      // Missed-call push: the call was never answered (no duration, never
      // connected) — notify the callee outside the app so it surfaces even
      // with Mapstar closed, alongside the MISSED log card written below.
      const missedCalleeId = memBeforeEnd?.calleeId || endCallData?.calleeId
      const missedCallerName =
        memBeforeEnd?.callerName || endCallData?.callerName || user.fullName || user.email || 'Mapstar User'
      const wasConnected = Boolean(memBeforeEnd?.connectedAt)
      if (missedCalleeId && durationSeconds === 0 && !wasConnected && missedCalleeId !== user.id) {
        after(async () => {
          await notifyUsersOutsideApp([missedCalleeId], {
            title: `Missed call from ${missedCallerName}`,
            body: 'You missed a call on Mapstar. Tap to open the chat.',
            url: `/?tab=chat&channelId=${encodeURIComponent(endCallData?.channelId || endLogChannelId || '')}`,
            channelId: endCallData?.channelId || endLogChannelId || '',
            tab: 'dms',
          }).catch(() => {})
        })
      }

      if (
        endLogChannelId &&
        endCallData &&
        !endLogChannelId.startsWith('call-') &&
        isSafeDmForCall(endLogChannelId, endCallData.callerId || '', endCallData.calleeId || '') &&
        !(await hasCallLog(endLogChannelId, callId))
      ) {
        try {
          await db.chatMessage.create({
            data: {
              channelId: endLogChannelId,
              senderId: user.id,
              senderName: user.fullName || user.email,
              senderRole: user.role,
              content: `[CALL_LOG:${JSON.stringify({
                callId,
                status: durationSeconds > 0 ? 'COMPLETED' : 'MISSED',
                duration: durationSeconds,
                createdAt: new Date().toISOString(),
              })}]`,
            },
          })
        } catch {}
      }

      return NextResponse.json({
        success: true,
        status: 'ENDED',
        duration: durationSeconds,
      })
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 })
  } catch (error: any) {
    console.error('[API /api/call POST error]', error)
    return NextResponse.json({ error: 'Call operation failed' }, { status: 500 })
  }
}

/**
 * DELETE /api/call
 * Allows administrators or call owners to delete a specific call record or wipe call history.
 */
export async function DELETE(req: NextRequest) {
  try {
    const limit = await checkRateLimit(req, {
      prefix: 'call-delete',
      maxAttempts: 30,
      windowMs: 60 * 1000,
    })
    if (!limit.allowed) {
      return NextResponse.json(
        { error: 'Too many delete requests. Please wait a moment.' },
        { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
      )
    }

    const user = await getAuthenticatedCallUser()
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { searchParams } = new URL(req.url)
    const rawCallId = searchParams.get('callId')
    const callId = rawCallId ? safeCallId(rawCallId) : ''
    const all = searchParams.get('all') === 'true'
    if (rawCallId && !callId) {
      return NextResponse.json({ error: 'Invalid Call ID' }, { status: 400 })
    }

    if (all) {
      if (user.role !== 'ADMIN') {
        return NextResponse.json({ error: 'Only admins can clear all call history.' }, { status: 403 })
      }

      await db.chatMessage.deleteMany({
        where: {
          OR: [
            { channelId: { startsWith: 'call-' } },
            { channelId: { startsWith: 'user-calls-' } },
            { content: { contains: '[CALL_LOG:' } },
          ],
        },
      }).catch(() => null)

      memCalls.clear()
      return NextResponse.json({ success: true, message: 'All call history cleared.' })
    }

    if (callId) {
      const participants = await resolveCallParticipants(callId)
      if (!isCallParticipantOrAdmin(user, participants)) {
        return NextResponse.json({ error: 'Forbidden: Only call participants or admins can delete this call record.' }, { status: 403 })
      }
      await db.chatMessage.deleteMany({
        where: {
          OR: [
            { channelId: `call-${callId}` },
            { content: { contains: `\"callId\":\"${callId}\"` } },
          ],
        },
      }).catch(() => null)

      memCalls.delete(callId)
      return NextResponse.json({ success: true, message: `Call ${callId} deleted.` })
    }

    return NextResponse.json({ error: 'Call ID or all=true required' }, { status: 400 })
  } catch (error: any) {
    console.error('[API /api/call DELETE error]', error)
    return NextResponse.json({ error: 'Delete operation failed' }, { status: 500 })
  }
}
