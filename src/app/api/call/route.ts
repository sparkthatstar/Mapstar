import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getUserSession } from '@/lib/user-auth'
import { notifyUsersOutsideApp } from '@/lib/push-service'

export const dynamic = 'force-dynamic'

interface CallSignal {
  senderId: string
  type: 'offer' | 'answer' | 'candidate'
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
  createdAt: number
  connectedAt?: number
  endedAt?: number
  duration?: number
  signals: CallSignal[]
}

// In-memory accelerator cache (complemented by Supabase PostgreSQL durable storage)
const memCalls: Map<string, ActiveCallSession> =
  (globalThis as any).__mapstar_active_calls ||
  ((globalThis as any).__mapstar_active_calls = new Map())

async function resolveUser(req: NextRequest, body?: any) {
  const { searchParams } = new URL(req.url)
  const userIdQuery = searchParams.get('userId') || body?.userId

  // If explicit userId was supplied by the client, prioritize finding that user first
  // (Prevents cross-contamination when testing caller and receiver in different tabs/windows)
  if (userIdQuery) {
    try {
      const u = await db.user.findFirst({
        where: {
          OR: [
            { id: userIdQuery },
            { email: userIdQuery },
            { phone: userIdQuery },
          ],
        },
        select: { id: true, email: true, fullName: true, role: true, phone: true },
      })
      if (u) return u
    } catch {}
  }

  // Fallback to cookie session
  try {
    const sessionUser = await getUserSession()
    if (sessionUser) return sessionUser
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
    const user = await resolveUser(req)
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { searchParams } = new URL(req.url)
    const action = searchParams.get('action') || 'incoming'
    const callId = searchParams.get('callId')
    const since = parseInt(searchParams.get('since') || '0', 10)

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
        take: 50,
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

      // Read all messages associated with this call from Supabase PostgreSQL
      const callMsgs = await db.chatMessage.findMany({
        where: { channelId: `call-${callId}` },
        orderBy: { createdAt: 'asc' },
        take: 80,
        select: { content: true, senderId: true, createdAt: true },
      }).catch(() => [])

      let callInfo: any = null
      let callStatus = 'RINGING'
      let connectedAt: number | undefined
      let endedAt: number | undefined
      let duration = 0
      const newSignals: CallSignal[] = []

      for (const m of callMsgs) {
        if (m.content.includes('[CALL_INITIATE:')) {
          const match = m.content.match(/\[CALL_INITIATE:(.*?)\]/)
          if (match && match[1]) {
            try { callInfo = JSON.parse(match[1]) } catch {}
          }
        } else if (m.content.includes('[CALL_STATUS:')) {
          const match = m.content.match(/\[CALL_STATUS:(.*?)\]/)
          if (match && match[1]) {
            try {
              const st = JSON.parse(match[1])
              callStatus = st.status || callStatus
              if (st.connectedAt) connectedAt = st.connectedAt
              if (st.endedAt) endedAt = st.endedAt
              if (st.duration !== undefined) duration = st.duration
            } catch {}
          }
        } else if (m.content.includes('[CALL_SIGNAL:')) {
          const match = m.content.match(/\[CALL_SIGNAL:(.*?)\]/)
          if (match && match[1]) {
            try {
              const sig = JSON.parse(match[1])
              if (sig.senderId !== user.id && sig.timestamp > since) {
                newSignals.push(sig)
              }
            } catch {}
          }
        }
      }

      // If callInfo was not found in DB, check mem cache
      if (!callInfo) {
        const mem = memCalls.get(callId)
        if (mem) {
          callInfo = {
            callId: mem.callId,
            callerId: mem.callerId,
            callerName: mem.callerName,
            calleeId: mem.calleeId,
            calleeName: mem.calleeName,
            channelId: mem.channelId,
            createdAt: mem.createdAt,
          }
          callStatus = mem.status
        }
      }

      if (!callInfo) {
        return NextResponse.json({
          call: { status: 'ENDED', callId },
          signals: [],
        })
      }

      // Check for automatic ring timeout (45 seconds)
      if (callStatus === 'RINGING' && Date.now() - (callInfo.createdAt || 0) > 45000) {
        callStatus = 'MISSED'
      }

      return NextResponse.json({
        call: {
          callId: callInfo.callId,
          callerId: callInfo.callerId,
          callerName: callInfo.callerName,
          calleeId: callInfo.calleeId,
          calleeName: callInfo.calleeName,
          channelId: callInfo.channelId,
          status: callStatus,
          createdAt: callInfo.createdAt,
          connectedAt,
          endedAt,
          duration,
        },
        signals: newSignals,
      })
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 })
  } catch (error: any) {
    console.error('[API /api/call GET error]', error)
    return NextResponse.json({ error: error.message || 'Call query failed' }, { status: 500 })
  }
}

/**
 * POST /api/call
 * Actions: initiate, accept, reject, end, signal
 * All actions are durably written to Supabase PostgreSQL so that any serverless container sees them immediately.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const user = await resolveUser(req, body)
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { action, callId, calleeId, calleeName, channelId, type, payload, duration } = body

    // 1. INITIATE CALL
    if (action === 'initiate') {
      if (!calleeId) {
        return NextResponse.json({ error: 'Callee ID is required to start a call.' }, { status: 400 })
      }

      // Resolve calleeId to real User id if provided as email, phone, or raw ID
      let resolvedCalleeId = calleeId
      let resolvedCalleeName = calleeName || 'User'

      // If calleeId was inadvertently passed as a dm- channel ID (e.g. dm-userA__userB), parse out the target user ID!
      if (typeof resolvedCalleeId === 'string' && resolvedCalleeId.startsWith('dm-')) {
        const clean = resolvedCalleeId.replace('dm-', '')
        const parts = clean.includes('__') ? clean.split('__') : clean.split('-')
        const other = parts.find((p) => p !== user.id) || (parts[0] === user.id ? parts[1] : parts[0])
        if (other) {
          resolvedCalleeId = other
        }
      }

      // If resolvedCalleeId is the current user or still invalid, try resolving from channelId
      if ((!resolvedCalleeId || resolvedCalleeId === user.id) && channelId && channelId.startsWith('dm-')) {
        const clean = channelId.replace('dm-', '')
        const parts = clean.includes('__') ? clean.split('__') : clean.split('-')
        const other = parts.find((p) => p !== user.id)
        if (other) {
          resolvedCalleeId = other
        }
      }

      let calleeUser: any = null
      try {
        calleeUser = await db.user.findFirst({
          where: {
            OR: [
              { id: resolvedCalleeId },
              { email: resolvedCalleeId },
              { phone: resolvedCalleeId },
            ],
          },
          select: { id: true, fullName: true, email: true, phone: true },
        })
        if (calleeUser) {
          resolvedCalleeId = calleeUser.id
          resolvedCalleeName = calleeUser.fullName || calleeUser.email || resolvedCalleeName
        }
      } catch {}

      const newCallId = `call_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`
      const now = Date.now()
      const targetChannelId = channelId || `call-${newCallId}`

      const callData = {
        callId: newCallId,
        callerId: user.id,
        callerName: user.fullName || user.email.split('@')[0],
        calleeId: resolvedCalleeId,
        calleeName: resolvedCalleeName,
        channelId: targetChannelId,
        status: 'RINGING' as const,
        createdAt: now,
      }

      // Memory cache immediately for instantaneous same-container lookups
      memCalls.set(newCallId, {
        ...callData,
        status: 'RINGING',
        signals: [],
      })

      const safeSenderRole = (user.role as any) || 'TENANT'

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

      // B. Write notification alert to callee's personal call channel (by resolved ID)
      try {
        await db.chatMessage.create({
          data: {
            channelId: `user-calls-${resolvedCalleeId}`,
            senderId: user.id,
            senderName: user.fullName || user.email,
            senderRole: safeSenderRole,
            content: `[INCOMING_CALL:${JSON.stringify(callData)}]`,
          },
        })
      } catch (err) {
        console.warn('[Call Initiate user-channel write warning]', err)
      }

      // C. Also write to callee's email and phone channels for guaranteed multi-device delivery
      if (calleeUser?.email) {
        try {
          await db.chatMessage.create({
            data: {
              channelId: `user-calls-${calleeUser.email.toLowerCase()}`,
              senderId: user.id,
              senderName: user.fullName || user.email,
              senderRole: safeSenderRole,
              content: `[INCOMING_CALL:${JSON.stringify(callData)}]`,
            },
          })
        } catch {}
      }
      if (calleeUser?.phone) {
        try {
          await db.chatMessage.create({
            data: {
              channelId: `user-calls-${calleeUser.phone}`,
              senderId: user.id,
              senderName: user.fullName || user.email,
              senderRole: safeSenderRole,
              content: `[INCOMING_CALL:${JSON.stringify(callData)}]`,
            },
          })
        } catch {}
      }

      // D. Also write to original calleeId if different
      if (calleeId !== resolvedCalleeId) {
        try {
          await db.chatMessage.create({
            data: {
              channelId: `user-calls-${calleeId}`,
              senderId: user.id,
              senderName: user.fullName || user.email,
              senderRole: safeSenderRole,
              content: `[INCOMING_CALL:${JSON.stringify(callData)}]`,
            },
          })
        } catch {}
      }

      // E. Write alert directly to DM channel so recipient's DM stream catches it
      if (targetChannelId.startsWith('dm-')) {
        try {
          await db.chatMessage.create({
            data: {
              channelId: targetChannelId,
              senderId: user.id,
              senderName: user.fullName || user.email,
              senderRole: safeSenderRole,
              content: `[INCOMING_CALL:${JSON.stringify(callData)}]`,
            },
          })
        } catch {}
      }

      // F. Send Web Push Notification to Callee so their phone rings even when backgrounded / screen locked
      notifyUsersOutsideApp([resolvedCalleeId, calleeId], {
        title: `Incoming Voice Call from ${user.fullName || user.email || 'Mapstar User'}`,
        body: 'Tap to open Mapstar and answer.',
        url: `/?tab=chat&channelId=${encodeURIComponent(targetChannelId)}&callId=${encodeURIComponent(newCallId)}`,
        channelId: targetChannelId,
        tab: 'dms',
      }).catch(() => {})

      return NextResponse.json({
        success: true,
        callId: newCallId,
        status: 'RINGING',
        call: callData,
      })
    }

    if (!callId) {
      return NextResponse.json({ error: 'Call ID required' }, { status: 400 })
    }

    // 2. SEND WEBRTC SIGNAL (Offer, Answer, ICE Candidate)
    if (action === 'signal') {
      if (!type || !payload) {
        return NextResponse.json({ error: 'Signal type and payload required' }, { status: 400 })
      }

      const signalData = {
        callId,
        senderId: user.id,
        type,
        payload,
        timestamp: Date.now(),
      }

      // Write signal directly to the call stream in PostgreSQL
      await db.chatMessage.create({
        data: {
          channelId: `call-${callId}`,
          senderId: user.id,
          senderName: user.fullName || user.email,
          senderRole: user.role,
          content: `[CALL_SIGNAL:${JSON.stringify(signalData)}]`,
        },
      })

      // Update memory cache if present
      const mem = memCalls.get(callId)
      if (mem) {
        mem.signals.push(signalData)
      }

      return NextResponse.json({ success: true })
    }

    // 3. ACCEPT CALL
    if (action === 'accept') {
      const now = Date.now()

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
      })

      const mem = memCalls.get(callId)
      if (mem) {
        mem.status = 'REJECTED'
        mem.endedAt = now
      }

      // Record call log in chat thread
      let logChannelId = channelId
      if (!logChannelId || logChannelId.startsWith('call-')) {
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
              logChannelId = initData.channelId
            }
          }
        } catch {}
      }

      if (logChannelId && !logChannelId.startsWith('call-')) {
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

    // 5. END CALL
    if (action === 'end') {
      const now = Date.now()
      const durationSeconds = duration || 0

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
      })

      const mem = memCalls.get(callId)
      if (mem) {
        mem.status = 'ENDED'
        mem.endedAt = now
        mem.duration = durationSeconds
      }

      // Record call log in chat thread
      let endLogChannelId = channelId
      if (!endLogChannelId || endLogChannelId.startsWith('call-')) {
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
              endLogChannelId = initData.channelId
            }
          }
        } catch {}
      }

      if (endLogChannelId && !endLogChannelId.startsWith('call-')) {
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
    return NextResponse.json({ error: error.message || 'Call operation failed' }, { status: 500 })
  }
}
