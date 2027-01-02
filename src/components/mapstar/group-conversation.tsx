'use client'

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  Bell,
  BellOff,
  Check,
  Clock,
  Forward,
  Info,
  Loader2,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
  Video,
  VolumeX,
  X,
} from 'lucide-react'
import type {
  GroupCallData,
  GroupChatUser,
  GroupDetail,
  GroupEventData,
  GroupMessage,
  GroupReadStateMember,
  GroupSummary,
} from './group-chat-types'
import GroupComposer from './group-composer'
import GroupInfoPanel from './group-info-panel'
import GroupCallOverlay from './group-call-overlay'
import GroupMessageBubble, { type BubbleHandlers } from './group-message-bubble'
import {
  GroupAvatar,
  apiJson,
  formatClock,
  formatDayLabel,
  formatEventDate,
  formatListTime,
  formatDisappearing,
} from './group-chat-ui'
import { groupRealtimeTopic, subscribeRealtimePokes } from '@/lib/group-realtime-client'

interface GroupConversationProps {
  user: GroupChatUser
  group: GroupSummary
  initialCallId?: string | null
  initialMessageId?: string | null
  initialInfoOpen?: boolean
  onBack: () => void
  onLeft: (groupId: string) => void
  onDeleted: (groupId: string) => void
  onToast: (msg: string, tone?: 'ok' | 'err') => void
  onConversationRead?: (groupId: string) => void
  onSummaryPatch?: (groupId: string, patch: Partial<GroupSummary>) => void
}

function mergeMessages(prev: GroupMessage[], incoming: GroupMessage[]): GroupMessage[] {
  const map = new Map<string, GroupMessage>()
  for (const m of prev) map.set(m.id, m)
  for (const m of incoming) map.set(m.id, m)
  return Array.from(map.values()).sort((a, b) => {
    const diff = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    if (diff !== 0) return diff
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  })
}

function snippet(text: string, max = 90) {
  const clean = text.replace(/\s+/g, ' ').trim()
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean
}

const groupDetailMemCache = new Map<string, GroupDetail>()
const groupMessagesMemCache = new Map<string, GroupMessage[]>()

function readCachedGroupDetail(groupId: string): GroupDetail | null {
  const mem = groupDetailMemCache.get(groupId)
  if (mem) return mem
  if (typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem(`mapstar_grp_detail_v1_${groupId}`)
    const parsed = raw ? JSON.parse(raw) : null
    if (parsed && parsed.id === groupId) {
      groupDetailMemCache.set(groupId, parsed)
      return parsed
    }
  } catch {}
  return null
}

function readCachedGroupMessages(groupId: string): GroupMessage[] {
  const mem = groupMessagesMemCache.get(groupId)
  if (mem) return mem
  if (typeof window === 'undefined') return []
  try {
    const raw = localStorage.getItem(`mapstar_grp_msgs_v1_${groupId}`)
    const parsed = raw ? JSON.parse(raw) : null
    if (Array.isArray(parsed)) {
      groupMessagesMemCache.set(groupId, parsed)
      return parsed
    }
  } catch {}
  return []
}

function writeCachedGroupData(groupId: string, detail?: GroupDetail | null, msgs?: GroupMessage[]) {
  if (detail) {
    groupDetailMemCache.set(groupId, detail)
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(`mapstar_grp_detail_v1_${groupId}`, JSON.stringify(detail))
      } catch {}
    }
  }
  if (msgs) {
    const clean = msgs.filter((m) => !m._pending).slice(-40)
    groupMessagesMemCache.set(groupId, clean)
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(`mapstar_grp_msgs_v1_${groupId}`, JSON.stringify(clean))
      } catch {}
    }
  }
}

export default function GroupConversation({
  user,
  group,
  initialCallId,
  initialMessageId,
  initialInfoOpen,
  onBack,
  onLeft,
  onDeleted,
  onToast,
  onConversationRead,
  onSummaryPatch,
}: GroupConversationProps) {
  const groupId = group.id
  const [detail, setDetail] = useState<GroupDetail | null>(() => readCachedGroupDetail(groupId))
  const [readStates, setReadStates] = useState<GroupReadStateMember[]>([])
  const [messages, setMessages] = useState<GroupMessage[]>(() => readCachedGroupMessages(groupId))
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(() => !readCachedGroupDetail(groupId))
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [loadingAround, setLoadingAround] = useState(false)
  const [nowTick, setNowTick] = useState(Date.now())

  const [replyTarget, setReplyTarget] = useState<GroupMessage | null>(null)
  const [editingMessage, setEditingMessage] = useState<GroupMessage | null>(null)
  const [editEventRequest, setEditEventRequest] = useState<GroupEventData | null>(null)
  const [infoOpen, setInfoOpen] = useState(Boolean(initialInfoOpen))
  const [highlightId, setHighlightId] = useState<string | null>(null)
  const [showNewBelow, setShowNewBelow] = useState(false)
  const [lightbox, setLightbox] = useState<{ url: string; type: string; name?: string | null } | null>(null)

  // Search
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<GroupMessage[]>([])
  const [searching, setSearching] = useState(false)
  const [searchTouched, setSearchTouched] = useState(false)

  // Forwarding
  const [forwardSource, setForwardSource] = useState<GroupMessage | null>(null)
  const [forwardGroups, setForwardGroups] = useState<GroupSummary[]>([])
  const [forwardLoading, setForwardLoading] = useState(false)
  const [forwardingId, setForwardingId] = useState<string | null>(null)

  // Calls
  const [activeCall, setActiveCall] = useState<GroupCallData | null>(null)
  const [callOverlay, setCallOverlay] = useState<{ callId: string | null; kind: 'VOICE' | 'VIDEO' } | null>(null)
  const [startingCall, setStartingCall] = useState<string | null>(null)

  const scrollRef = useRef<HTMLDivElement | null>(null)
  const detailRef = useRef<GroupDetail | null>(null)
  const lastSyncRef = useRef<string | null>(null)
  const syncingRef = useRef(false)
  const syncQueuedRef = useRef(false)
  const [rtConnected, setRtConnected] = useState(false)
  const lastMarkedReadRef = useRef(0)
  const initialScrollRef = useRef(false)
  const forceScrollRef = useRef(false)
  const nearBottomRef = useRef(true)
  const messagesRef = useRef<GroupMessage[]>([])
  const syncRef = useRef<(overlapMs?: number) => void>(() => {})
  const detailPollRef = useRef<() => void>(() => {})
  const callPollRef = useRef<() => void>(() => {})
  const markReadRef = useRef<() => void>(() => {})
  const onLeftRef = useRef(onLeft)
  const onConversationReadRef = useRef(onConversationRead)
  const searchInputRef = useRef<HTMLInputElement | null>(null)

  messagesRef.current = messages
  detailRef.current = detail
  onLeftRef.current = onLeft
  onConversationReadRef.current = onConversationRead

  // ------------------------------------------------------------------
  // Initial load
  // ------------------------------------------------------------------
  useEffect(() => {
    let cancelled = false
    if (!detailRef.current) setLoading(true)
    setLoadError(null)
    initialScrollRef.current = !initialMessageId
    const messagesUrl = initialMessageId
      ? `/api/groups/messages?groupId=${encodeURIComponent(groupId)}&around=${encodeURIComponent(initialMessageId)}`
      : `/api/groups/messages?groupId=${encodeURIComponent(groupId)}&limit=40`
    const callUrl = `/api/groups/calls?action=active&groupId=${encodeURIComponent(groupId)}${
      initialCallId ? `&callId=${encodeURIComponent(initialCallId)}` : ''
    }`
    Promise.all([
      apiJson(`/api/groups?action=detail&groupId=${encodeURIComponent(groupId)}`),
      apiJson(messagesUrl),
      apiJson(callUrl).catch(() => ({ call: null })),
    ])
      .then(([detailData, messagesData, callData]) => {
        if (cancelled) return
        if (detailData?.group) {
          setDetail(detailData.group)
          detailRef.current = detailData.group
        }
        const list: GroupMessage[] = messagesData?.messages || []
        const merged = mergeMessages(messagesRef.current.filter((m) => m._pending), list)
        setMessages(merged)
        writeCachedGroupData(groupId, detailData?.group || null, merged)
        setReadStates(messagesData?.members || [])
        setHasMore(Boolean(messagesData?.hasMore))
        lastSyncRef.current = messagesData?.serverNow || null
        if (initialMessageId) {
          setHighlightId(initialMessageId)
          initialScrollRef.current = false
        }
        setActiveCall(callData?.call || null)
        if (initialCallId) {
          setCallOverlay({ callId: initialCallId, kind: 'VOICE' })
        }
        if (list.some((m) => !m.own && !m.isDeleted)) {
          markReadRef.current?.()
        }
      })
      .catch((err: any) => {
        if (cancelled) return
        if (err?.status === 401) {
          setLoadError('Sign in to open this group.')
        } else if (err?.status === 403 || err?.status === 404) {
          onToast(err?.message || 'You no longer have access to this group.', 'err')
          onLeftRef.current?.(groupId)
        } else {
          setLoadError(err?.message || 'Could not load this group right now.')
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupId, reloadKey])

  // ------------------------------------------------------------------
  // Ticking clock for presence / expired disappearing messages
  // ------------------------------------------------------------------
  useEffect(() => {
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      setNowTick(Date.now())
    }, 15000)
    return () => clearInterval(timer)
  }, [])

  // ------------------------------------------------------------------
  // Mark read helper
  // ------------------------------------------------------------------
  const markReadNow = useCallback(async () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
    const now = Date.now()
    if (now - lastMarkedReadRef.current < 1500) return
    lastMarkedReadRef.current = now
    try {
      await apiJson('/api/groups/messages', {
        method: 'POST',
        body: JSON.stringify({ action: 'read', groupId }),
      })
      onConversationReadRef.current?.(groupId)
    } catch {}
  }, [groupId])
  markReadRef.current = markReadNow

  // ------------------------------------------------------------------
  // Sync new/updated messages + presence (polling)
  // ------------------------------------------------------------------
  const syncTick = async (overlapMs = 0) => {
    if (syncingRef.current) {
      // A realtime poke arrived mid-request; catch it right after this sync.
      syncQueuedRef.current = true
      return
    }
    if (!detailRef.current) return
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
    syncingRef.current = true
    try {
      let since = lastSyncRef.current
      if (since && overlapMs > 0) {
        // Realtime pokes re-check a small overlap window so a message written
        // just before the previous sync boundary is never skipped.
        const back = new Date(new Date(since).getTime() - overlapMs)
        if (!Number.isNaN(back.getTime())) since = back.toISOString()
      }
      const data = await apiJson(
        `/api/groups/messages?groupId=${encodeURIComponent(groupId)}&limit=40${
          since ? `&since=${encodeURIComponent(since)}` : ''
        }`
      )
      const incoming: GroupMessage[] = data?.messages || []
      if (data?.members) {
        setReadStates((prev) =>
          JSON.stringify(prev) === JSON.stringify(data.members) ? prev : data.members
        )
      }
      if (data?.serverNow) lastSyncRef.current = data.serverNow
      if (incoming.length > 0) {
        const known = new Set(messagesRef.current.map((m) => m.id))
        const hasNewFromOthers = incoming.some((m) => !m.own && !m.isDeleted && !known.has(m.id))
        if (hasNewFromOthers) {
          if (nearBottomRef.current) forceScrollRef.current = true
          else setShowNewBelow(true)
          markReadRef.current?.()
        }
        setMessages((prev) => mergeMessages(prev, incoming))
      }
    } catch (err: any) {
      if (err?.status === 403 || err?.status === 404) {
        onLeftRef.current?.(groupId)
      }
    } finally {
      syncingRef.current = false
      if (syncQueuedRef.current) {
        syncQueuedRef.current = false
        requestAnimationFrame(() => syncRef.current?.(5000))
      }
    }
  }
  syncRef.current = syncTick

  const detailTick = async () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
    try {
      const data = await apiJson(`/api/groups?action=detail&groupId=${encodeURIComponent(groupId)}`)
      if (data?.group) {
        const next = data.group
        setDetail((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next))
        detailRef.current = next
      }
    } catch (err: any) {
      if (err?.status === 403 || err?.status === 404) {
        onLeftRef.current?.(groupId)
      }
    }
  }
  detailPollRef.current = detailTick

  const callTick = async () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
    try {
      const data = await apiJson(`/api/groups/calls?action=active&groupId=${encodeURIComponent(groupId)}`)
      const nextCall = data?.call || null
      setActiveCall((prev) => (JSON.stringify(prev) === JSON.stringify(nextCall) ? prev : nextCall))
    } catch {}
  }
  callPollRef.current = callTick

  // Instant realtime pokes (with polling fallback). When the realtime socket
  // is live, polls are only a safety net; otherwise poll more frequently so
  // messages still arrive quickly.
  useEffect(() => {
    return subscribeRealtimePokes(
      [groupRealtimeTopic(groupId)],
      (poke) => {
        if (poke.kind === 'call') {
          callPollRef.current?.()
        } else if (poke.kind === 'detail') {
          detailPollRef.current?.()
          syncRef.current?.(5000)
        } else {
          syncRef.current?.(5000)
        }
      },
      (connected) => setRtConnected(connected)
    )
  }, [groupId])

  useEffect(() => {
    const msgTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      syncRef.current?.()
    }, rtConnected ? 20000 : 5000)
    const detailTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      detailPollRef.current?.()
    }, rtConnected ? 30000 : 10000)
    const callTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      callPollRef.current?.()
    }, rtConnected ? 30000 : 12000)
    const onFocus = () => {
      syncRef.current?.()
      detailPollRef.current?.()
      callPollRef.current?.()
      markReadRef.current?.()
    }
    const onVisibility = () => {
      if (document.visibilityState === 'visible') onFocus()
    }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      clearInterval(msgTimer)
      clearInterval(detailTimer)
      clearInterval(callTimer)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [groupId, rtConnected])

  // ------------------------------------------------------------------
  // Scroll handling
  // ------------------------------------------------------------------
  const scrollToBottom = (behavior: ScrollBehavior = 'auto') => {
    const el = scrollRef.current
    if (!el) return
    el.scrollTo({ top: el.scrollHeight, behavior })
    nearBottomRef.current = true
    setShowNewBelow(false)
  }

  useEffect(() => {
    if (loading || !detail) return
    if (initialScrollRef.current) {
      initialScrollRef.current = false
      requestAnimationFrame(() => scrollToBottom('auto'))
      return
    }
    if (forceScrollRef.current) {
      forceScrollRef.current = false
      requestAnimationFrame(() => scrollToBottom('smooth'))
    }
  }, [messages, loading, detail])

  useEffect(() => {
    if (!highlightId || loading) return
    const el = document.getElementById(`msg-${highlightId}`)
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    const timer = setTimeout(() => setHighlightId(null), 4500)
    return () => clearTimeout(timer)
  }, [highlightId, loading, messages.length])

  const onScroll = () => {
    const el = scrollRef.current
    if (!el) return
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight
    const near = distance < 140
    nearBottomRef.current = near
    if (near) setShowNewBelow(false)
    if (el.scrollTop < 70 && hasMore && !loadingOlder && !loading) {
      loadOlder()
    }
  }

  const loadOlder = async () => {
    if (loadingOlder || !hasMore || loading) return
    const first = messages.find((m) => !m.expiresAt || new Date(m.expiresAt).getTime() > Date.now())
    if (!first) return
    setLoadingOlder(true)
    const el = scrollRef.current
    const prevHeight = el?.scrollHeight || 0
    const prevTop = el?.scrollTop || 0
    try {
      const data = await apiJson(
        `/api/groups/messages?groupId=${encodeURIComponent(groupId)}&before=${encodeURIComponent(first.id)}&limit=40`
      )
      const older: GroupMessage[] = data?.messages || []
      setHasMore(Boolean(data?.hasMore))
      setMessages((prev) => mergeMessages(prev, older))
      requestAnimationFrame(() => {
        const node = scrollRef.current
        if (node) node.scrollTop = prevTop + (node.scrollHeight - prevHeight)
      })
    } catch (err: any) {
      onToast(err?.message || 'Could not load older messages.', 'err')
    } finally {
      setLoadingOlder(false)
    }
  }

  // ------------------------------------------------------------------
  // Message list helpers
  // ------------------------------------------------------------------
  const readStateByUser = useMemo(() => {
    const map = new Map<string, GroupReadStateMember>()
    for (const r of readStates) map.set(r.userId, r)
    return map
  }, [readStates])

  const members = detail?.members || []

  const typingNames = useMemo(() => {
    const names: string[] = []
    for (const m of members) {
      if (m.userId === user.id) continue
      const rs = readStateByUser.get(m.userId)
      const typingUntil = rs?.typingUntil ? new Date(rs.typingUntil).getTime() : 0
      const typing = typingUntil > nowTick || (m.typing && !rs)
      if (typing) names.push(m.name.split(/\s+/)[0])
    }
    return names
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [members, readStateByUser, nowTick, user.id])

  const onlineCount = useMemo(() => {
    let count = 0
    for (const m of members) {
      const rs = readStateByUser.get(m.userId)
      const last = rs?.lastSeenAt || m.lastSeenAt
      const lastTime = last ? new Date(last).getTime() : 0
      if ((last && lastTime > nowTick - 46000) || (m.online && !rs)) count++
    }
    return count
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [members, readStateByUser, nowTick])

  const visibleMessages = useMemo(
    () => messages.filter((m) => !m.expiresAt || new Date(m.expiresAt).getTime() > nowTick),
    [messages, nowTick]
  )

  const mutedNow = Boolean(detail?.myMutedUntil && new Date(detail.myMutedUntil).getTime() > nowTick)

  // ------------------------------------------------------------------
  // Message actions
  // ------------------------------------------------------------------
  const replaceMessage = useCallback((message: GroupMessage) => {
    setMessages((prev) => mergeMessages(prev, [message]))
  }, [])

  const confirmPendingMessage = useCallback((tempId: string, message: GroupMessage) => {
    setMessages((prev) => mergeMessages(prev.filter((m) => m.id !== tempId), [message]))
  }, [])

  const failPendingMessage = useCallback(
    (tempId: string, errorMessage: string) => {
      setMessages((prev) => prev.filter((m) => m.id !== tempId))
      onToast(errorMessage || 'Message could not be sent.', 'err')
    },
    [onToast]
  )

  const appendMessage = useCallback(
    (message: GroupMessage, scroll?: boolean) => {
      if (scroll !== false) forceScrollRef.current = true
      setMessages((prev) => mergeMessages(prev, [message]))
      onSummaryPatch?.(groupId, {
        lastMessage: message.content || (message.mediaName ? `Shared ${message.mediaName}` : 'New message'),
        lastMessageAt: message.createdAt,
      })
    },
    [groupId, onSummaryPatch]
  )

  const handleReact = async (m: GroupMessage, emoji: string) => {
    try {
      const data = await apiJson('/api/groups/messages', {
        method: 'POST',
        body: JSON.stringify({ action: 'react', groupId, messageId: m.id, emoji }),
      })
      if (data?.message) replaceMessage(data.message)
    } catch (err: any) {
      onToast(err?.message || 'Could not react to message.', 'err')
    }
  }

  const handleDelete = async (m: GroupMessage) => {
    if (!window.confirm('Delete this message for everyone? This cannot be undone.')) return
    try {
      const data = await apiJson('/api/groups/messages', {
        method: 'POST',
        body: JSON.stringify({ action: 'delete', groupId, messageId: m.id }),
      })
      if (data?.message) replaceMessage(data.message)
      if (editingMessage?.id === m.id) setEditingMessage(null)
      if (replyTarget?.id === m.id) setReplyTarget(null)
      onToast('Message deleted.')
    } catch (err: any) {
      onToast(err?.message || 'Could not delete message.', 'err')
    }
  }

  const handlePin = async (m: GroupMessage, pinned: boolean) => {
    try {
      const data = await apiJson('/api/groups/messages', {
        method: 'POST',
        body: JSON.stringify({ action: 'pin', groupId, messageId: m.id, pinned }),
      })
      if (data?.message) replaceMessage(data.message)
      onToast(pinned ? 'Message pinned.' : 'Message unpinned.')
    } catch (err: any) {
      onToast(err?.message || 'Could not update pin.', 'err')
    }
  }

  const handleAnnounce = async (m: GroupMessage, announcement: boolean) => {
    try {
      const data = await apiJson('/api/groups/messages', {
        method: 'POST',
        body: JSON.stringify({ action: 'announce', groupId, messageId: m.id, announcement }),
      })
      if (data?.message) replaceMessage(data.message)
      onToast(announcement ? 'Announcement posted to the group.' : 'Announcement removed.')
    } catch (err: any) {
      onToast(err?.message || 'Could not update announcement.', 'err')
    }
  }

  const handleVote = async (pollId: string, optionIds: string[]) => {
    try {
      const data = await apiJson('/api/groups/polls', {
        method: 'POST',
        body: JSON.stringify({ action: 'vote', groupId, pollId, optionIds }),
      })
      if (data?.message) replaceMessage(data.message)
      return true
    } catch (err: any) {
      onToast(err?.message || 'Could not record your vote.', 'err')
      return false
    }
  }

  const handleClosePoll = async (poll: { id: string }) => {
    if (!window.confirm('Close this poll? Members will no longer be able to vote.')) return
    try {
      const data = await apiJson('/api/groups/polls', {
        method: 'POST',
        body: JSON.stringify({ action: 'close', groupId, pollId: poll.id }),
      })
      if (data?.message) replaceMessage(data.message)
      onToast('Poll closed.')
    } catch (err: any) {
      onToast(err?.message || 'Could not close poll.', 'err')
    }
  }

  const handleRsvp = async (eventId: string, status: 'GOING' | 'MAYBE' | 'NOT_GOING') => {
    try {
      const data = await apiJson('/api/groups/events', {
        method: 'POST',
        body: JSON.stringify({ action: 'rsvp', groupId, eventId, status }),
      })
      if (data?.message) replaceMessage(data.message)
    } catch (err: any) {
      onToast(err?.message || 'Could not save your RSVP.', 'err')
    }
  }

  const handleCheckin = async (eventId: string, targetUserId: string, checkedIn: boolean) => {
    try {
      const data = await apiJson('/api/groups/events', {
        method: 'POST',
        body: JSON.stringify({ action: 'checkin', groupId, eventId, userId: targetUserId, checkedIn }),
      })
      if (data?.message) replaceMessage(data.message)
      onToast(checkedIn ? 'Attendance recorded.' : 'Check-in removed.')
    } catch (err: any) {
      onToast(err?.message || 'Could not update attendance.', 'err')
    }
  }

  const handleDeleteEvent = async (ev: GroupEventData) => {
    if (!window.confirm(`Delete event "${ev.title}"? RSVPs will be removed for everyone.`)) return
    try {
      await apiJson('/api/groups/events', {
        method: 'POST',
        body: JSON.stringify({ action: 'delete', groupId, eventId: ev.id }),
      })
      onToast('Event deleted.')
    } catch (err: any) {
      onToast(err?.message || 'Could not delete event.', 'err')
    }
  }

  const handleJumpTo = useCallback(
    async (messageId: string) => {
      if (messagesRef.current.some((m) => m.id === messageId)) {
        setHighlightId(null)
        requestAnimationFrame(() => setHighlightId(messageId))
        return
      }
      setLoadingAround(true)
      try {
        const data = await apiJson(
          `/api/groups/messages?groupId=${encodeURIComponent(groupId)}&around=${encodeURIComponent(messageId)}`
        )
        setMessages(mergeMessages([], data?.messages || []))
        if (data?.members) setReadStates(data.members)
        setHasMore(true)
        forceScrollRef.current = false
        setHighlightId(messageId)
      } catch (err: any) {
        onToast(err?.message || 'That message could not be found.', 'err')
      } finally {
        setLoadingAround(false)
      }
    },
    [groupId, onToast]
  )

  const openForward = async (m: GroupMessage) => {
    setForwardSource(m)
    setForwardGroups([])
    setForwardLoading(true)
    try {
      const data = await apiJson('/api/groups')
      setForwardGroups(data?.groups || [])
    } catch (err: any) {
      onToast(err?.message || 'Could not load your groups.', 'err')
    } finally {
      setForwardLoading(false)
    }
  }

  const handleForward = async (target: GroupSummary) => {
    if (!forwardSource || forwardingId) return
    setForwardingId(target.id)
    try {
      const data = await apiJson('/api/groups/messages', {
        method: 'POST',
        body: JSON.stringify({
          action: 'send',
          groupId: target.id,
          forwardMessageId: forwardSource.id,
        }),
      })
      if (target.id === groupId && data?.message) {
        appendMessage(data.message, true)
      }
      onToast(`Forwarded to ${target.name}.`)
      setForwardSource(null)
    } catch (err: any) {
      onToast(err?.message || 'Could not forward message.', 'err')
    } finally {
      setForwardingId(null)
    }
  }

  // ------------------------------------------------------------------
  // Calls
  // ------------------------------------------------------------------
  const handleJoinCall = (m: GroupMessage) => {
    const meta = m.metadata || {}
    if (!meta?.callId) {
      onToast('This call link is missing its room details.', 'err')
      return
    }
    setCallOverlay({ callId: String(meta.callId), kind: meta.callKind === 'VIDEO' ? 'VIDEO' : 'VOICE' })
  }

  const startCall = async (kind: 'VOICE' | 'VIDEO') => {
    if (startingCall) return
    if (detail && !detail.isAdmin && !detail.allowMemberCalls) {
      onToast('Only group admins can start calls in this group.', 'err')
      return
    }
    setStartingCall(kind)
    try {
      const data = await apiJson('/api/groups/calls', {
        method: 'POST',
        body: JSON.stringify({ action: 'start', groupId, kind }),
      })
      if (data?.message) appendMessage(data.message, true)
      if (data?.call) {
        setActiveCall(data.call)
        setCallOverlay({ callId: data.call.id, kind: data.call.kind === 'VIDEO' ? 'VIDEO' : 'VOICE' })
      }
    } catch (err: any) {
      onToast(err?.message || 'Could not start the call.', 'err')
    } finally {
      setStartingCall(null)
    }
  }

  // ------------------------------------------------------------------
  // Search
  // ------------------------------------------------------------------
  useEffect(() => {
    if (!searchOpen) return
    const q = searchQuery.trim()
    setSearchTouched(q.length > 0)
    if (!q) {
      setSearchResults([])
      setSearching(false)
      return
    }
    setSearching(true)
    const timer = setTimeout(async () => {
      try {
        const data = await apiJson(
          `/api/groups/messages?action=search&groupId=${encodeURIComponent(groupId)}&q=${encodeURIComponent(q)}`
        )
        setSearchResults(data?.messages || [])
      } catch {
        setSearchResults([])
      } finally {
        setSearching(false)
      }
    }, 350)
    return () => clearTimeout(timer)
  }, [searchQuery, searchOpen, groupId])

  useEffect(() => {
    if (searchOpen) {
      requestAnimationFrame(() => searchInputRef.current?.focus())
    } else {
      setSearchQuery('')
      setSearchResults([])
      setSearchTouched(false)
    }
  }, [searchOpen])

  // ------------------------------------------------------------------
  // Bubble handlers
  // ------------------------------------------------------------------
  const handlers: BubbleHandlers = {
    onReply: (m) => {
      setEditingMessage(null)
      setReplyTarget(m)
    },
    onReact: handleReact,
    onEdit: (m) => {
      setReplyTarget(null)
      setEditingMessage(m)
    },
    onDelete: handleDelete,
    onForward: openForward,
    onPin: handlePin,
    onAnnounce: handleAnnounce,
    onVote: handleVote,
    onClosePoll: handleClosePoll,
    onRsvp: handleRsvp,
    onCheckin: handleCheckin,
    onEditEvent: (ev) => setEditEventRequest(ev),
    onDeleteEvent: handleDeleteEvent,
    onJoinCall: handleJoinCall,
    onOpenMedia: (media) => setLightbox(media),
    onJumpTo: handleJumpTo,
    onStartVoiceCall: () => startCall('VOICE'),
    onStartVideoCall: () => startCall('VIDEO'),
    onCopy: (notice) => onToast(notice),
  }

  // ------------------------------------------------------------------
  // Render states
  // ------------------------------------------------------------------
  if (loading) {
    return (
      <div className="flex-1 min-w-0 min-h-0 relative flex flex-col bg-[#F3F7FE]">
        <div className="shrink-0 flex items-center gap-3 px-3 py-3 bg-white border-b border-[#DCE7F7]">
          <div className="h-10 w-10 rounded-2xl bg-[#EDF3FD] animate-pulse" />
          <div className="space-y-1.5 flex-1">
            <div className="h-3 w-36 rounded bg-[#EDF3FD] animate-pulse" />
            <div className="h-2.5 w-24 rounded bg-[#EDF3FD] animate-pulse" />
          </div>
        </div>
        <div className="flex-1 flex flex-col justify-end gap-3 p-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className={`flex ${i % 2 === 0 ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`h-12 rounded-2xl animate-pulse ${
                  i % 2 === 0 ? 'w-48 bg-[#DCE9FF]' : 'w-56 bg-white'
                }`}
              />
            </div>
          ))}
          <div className="flex items-center justify-center gap-2 text-[11px] text-[#5F7291] pt-2">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#3B6FE0]" /> Opening group chat…
          </div>
        </div>
      </div>
    )
  }

  if (loadError || !detail) {
    return (
      <div className="flex-1 min-w-0 min-h-0 flex flex-col items-center justify-center gap-3 bg-[#F3F7FE] px-6 text-center">
        <div className="h-14 w-14 rounded-2xl bg-rose-50 border border-rose-100 flex items-center justify-center">
          <AlertTriangle className="h-6 w-6 text-rose-500" />
        </div>
        <div className="text-sm font-extrabold text-[#0F1B2D]">Couldn&apos;t open this group</div>
        <p className="text-[11.5px] text-[#5F7291] max-w-sm">{loadError || 'The group is unavailable right now.'}</p>
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="h-9 px-4 rounded-xl bg-[#3B6FE0] hover:bg-[#2A54BF] text-white text-[11.5px] font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Try again
          </button>
          <button
            type="button"
            onClick={onBack}
            className="h-9 px-4 rounded-xl border border-[#DCE7F7] bg-white text-[#5F7291] text-[11.5px] font-bold cursor-pointer"
          >
            Back to groups
          </button>
        </div>
      </div>
    )
  }

  const headerSubtitle =
    typingNames.length > 0
      ? `${typingNames.slice(0, 2).join(', ')}${typingNames.length > 2 ? ` +${typingNames.length - 2}` : ''} typing…`
      : `${detail.memberCount} member${detail.memberCount === 1 ? '' : 's'} · ${onlineCount} online`

  return (
    <div data-no-swipe="true" className="flex-1 min-w-0 min-h-0 relative flex flex-col bg-[#F3F7FE]">
      {/* Header */}
      <div className="shrink-0 bg-white border-b border-[#DCE7F7] px-2.5 sm:px-4 py-2.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="h-8 w-8 -ml-1 rounded-xl hover:bg-[#F6F9FF] text-[#3B6FE0] flex items-center justify-center shrink-0 cursor-pointer"
            title="Back to groups"
          >
            <ArrowLeft className="h-4.5 w-4.5" />
          </button>
          <button
            type="button"
            onClick={() => setInfoOpen(true)}
            className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer group"
            title="Open group info"
          >
            <GroupAvatar name={detail.name} avatarUrl={detail.avatarUrl} size="md" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-[12.5px] sm:text-[13px] font-extrabold text-[#0F1B2D] truncate">{detail.name}</span>
                {detail.isAdmin && (
                  <span className="hidden sm:inline-flex items-center gap-0.5 rounded-full bg-[#FFF6D6] text-[#8a6d12] border border-[#E9D48A] px-1.5 py-0.5 text-[8px] font-extrabold uppercase shrink-0">
                    <ShieldCheck className="h-2.5 w-2.5" /> Admin
                  </span>
                )}
                {detail.disappearingSeconds > 0 && (
                  <span title={`Disappearing messages: ${formatDisappearing(detail.disappearingSeconds)}`} className="text-[#C9A227] shrink-0">
                    <Clock className="h-3 w-3" />
                  </span>
                )}
                {(detail.myNotifications === 'NONE' || mutedNow) && (
                  <span title="Notifications muted" className="text-[#93A4BE] shrink-0">
                    <VolumeX className="h-3 w-3" />
                  </span>
                )}
              </div>
              <div
                className={`text-[10px] sm:text-[10.5px] truncate font-medium ${
                  typingNames.length > 0 ? 'text-[#3B6FE0]' : 'text-[#5F7291]'
                }`}
              >
                {headerSubtitle}
              </div>
            </div>
          </button>
          <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              title="Search messages"
              className={`h-8 w-8 sm:h-9 sm:w-9 rounded-xl flex items-center justify-center transition cursor-pointer ${
                searchOpen ? 'bg-[#E9F0FC] text-[#3B6FE0]' : 'text-[#5F7291] hover:bg-[#F6F9FF] hover:text-[#3B6FE0]'
              }`}
            >
              <Search className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={startingCall !== null || Boolean(activeCall)}
              onClick={() => startCall('VOICE')}
              title={activeCall ? 'A group call is already in progress' : 'Start group voice call'}
              className="h-8 w-8 sm:h-9 sm:w-9 rounded-xl text-[#5F7291] hover:bg-[#F6F9FF] hover:text-[#3B6FE0] flex items-center justify-center transition disabled:opacity-40 cursor-pointer"
            >
              {startingCall === 'VOICE' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Phone className="h-4 w-4" />}
            </button>
            <button
              type="button"
              disabled={startingCall !== null || Boolean(activeCall)}
              onClick={() => startCall('VIDEO')}
              title={activeCall ? 'A group call is already in progress' : 'Start group video call'}
              className="h-8 w-8 sm:h-9 sm:w-9 rounded-xl text-[#5F7291] hover:bg-[#F6F9FF] hover:text-[#3B6FE0] flex items-center justify-center transition disabled:opacity-40 cursor-pointer"
            >
              {startingCall === 'VIDEO' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Video className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => setInfoOpen(true)}
              title="Group info, members, media & settings"
              className="h-8 w-8 sm:h-9 sm:w-9 rounded-xl text-[#5F7291] hover:bg-[#F6F9FF] hover:text-[#3B6FE0] flex items-center justify-center transition cursor-pointer"
            >
              <Info className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Active call banner */}
        {activeCall && (
          <div className="mt-2 flex items-center gap-2 rounded-xl border border-[#E9D48A] bg-[#FFF9E6] px-2.5 py-1.5">
            <span className="h-7 w-7 rounded-lg bg-[#C9A227] text-[#1c1503] flex items-center justify-center shrink-0">
              {activeCall.kind === 'VIDEO' ? <Video className="h-3.5 w-3.5" /> : <Phone className="h-3.5 w-3.5" />}
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[10.5px] font-extrabold text-[#5b4708] truncate">
                Group {activeCall.kind === 'VIDEO' ? 'video' : 'voice'} call in progress
              </div>
              <div className="text-[9.5px] text-[#8a6d12]">
                Started by {activeCall.createdByName} · {activeCall.participantCount} in room
              </div>
            </div>
            <button
              type="button"
              onClick={() => setCallOverlay({ callId: activeCall.id, kind: activeCall.kind === 'VIDEO' ? 'VIDEO' : 'VOICE' })}
              className="h-7 px-3 rounded-lg bg-[#C9A227] hover:bg-[#b8931f] text-[#1c1503] text-[10.5px] font-extrabold shrink-0 transition cursor-pointer"
            >
              Join
            </button>
          </div>
        )}

        {/* Search bar */}
        {searchOpen && (
          <div className="relative mt-2">
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#93A4BE]" />
                <input
                  ref={searchInputRef}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search this group's messages…"
                  className="w-full h-8 rounded-xl border border-[#DCE7F7] bg-[#F6F9FF] pl-8 pr-8 text-[11.5px] outline-none focus:border-[#3B6FE0] focus:bg-white"
                />
                {searching && (
                  <Loader2 className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 animate-spin text-[#3B6FE0]" />
                )}
              </div>
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                className="h-8 w-8 rounded-xl hover:bg-[#F6F9FF] text-[#5F7291] flex items-center justify-center cursor-pointer"
                title="Close search"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {searchTouched && (
              <div className="absolute left-0 right-0 top-10 z-40 rounded-2xl border border-[#DCE7F7] bg-white shadow-2xl max-h-[55vh] overflow-y-auto p-1.5">
                {searching && searchResults.length === 0 && (
                  <div className="flex items-center justify-center gap-2 py-6 text-[11px] text-[#5F7291]">
                    <Loader2 className="h-4 w-4 animate-spin" /> Searching…
                  </div>
                )}
                {!searching && searchResults.length === 0 && (
                  <div className="py-6 text-center text-[11px] text-[#5F7291]">No messages match “{searchQuery.trim()}”.</div>
                )}
                {searchResults.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      setSearchOpen(false)
                      handleJumpTo(r.id)
                    }}
                    className="w-full text-left rounded-xl px-2.5 py-2 hover:bg-[#F6F9FF] transition cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10.5px] font-extrabold text-[#3B6FE0] truncate">{r.senderName}</span>
                      <span className="text-[9px] text-[#93A4BE] shrink-0">{formatListTime(r.createdAt)}</span>
                    </div>
                    <div className="text-[11px] text-[#0F1B2D] break-words line-clamp-2">
                      {r.content ||
                        (r.mediaName
                          ? `📎 ${r.mediaName}`
                          : r.type === 'POLL'
                          ? '📊 Poll'
                          : r.type === 'EVENT'
                          ? '📅 Event'
                          : r.type === 'CALL'
                          ? '📞 Call'
                          : 'Attachment')}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Loading older / around indicator */}
      {(loadingOlder || loadingAround) && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 rounded-full bg-white/95 border border-[#DCE7F7] shadow-sm px-3 py-1 text-[10px] font-semibold text-[#5F7291] flex items-center gap-1.5">
          <Loader2 className="h-3 w-3 animate-spin text-[#3B6FE0]" />
          {loadingAround ? 'Jumping to message…' : 'Loading older messages…'}
        </div>
      )}

      {/* Messages */}
      <div
        ref={scrollRef}
        onScroll={onScroll}
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-2 sm:px-4 py-3"
        style={{
          backgroundColor: '#F1F6FE',
          backgroundImage:
            'radial-gradient(circle at 20% 20%, rgba(59,111,224,0.045) 0, transparent 42%), radial-gradient(circle at 80% 70%, rgba(201,162,39,0.05) 0, transparent 40%)',
        }}
      >
        {hasMore && !loadingOlder && visibleMessages.length > 0 && (
          <div className="flex justify-center pb-1">
            <button
              type="button"
              onClick={loadOlder}
              className="rounded-full bg-white/90 border border-[#DCE7F7] px-3 py-1 text-[9.5px] font-bold text-[#3B6FE0] hover:bg-white transition cursor-pointer"
            >
              Load earlier messages
            </button>
          </div>
        )}

        {visibleMessages.length === 0 && (
          <div className="h-full flex flex-col items-center justify-center text-center gap-2 py-10 px-4">
            <div className="h-14 w-14 rounded-3xl bg-white border border-[#DCE7F7] shadow-xs flex items-center justify-center">
              <Users className="h-6 w-6 text-[#3B6FE0]" />
            </div>
            <div className="text-xs font-extrabold text-[#0F1B2D]">No messages yet</div>
            <p className="text-[11px] text-[#5F7291] max-w-xs">
              Say hello to {detail.name}! You can send messages, voice notes, media, polls, events or start a group call.
            </p>
          </div>
        )}

        {visibleMessages.map((m, index) => {
          const prev = visibleMessages[index - 1]
          const day = new Date(m.createdAt).toDateString()
          const showDay = !prev || new Date(prev.createdAt).toDateString() !== day
          const isContinuation = Boolean(
            prev &&
              prev.senderId === m.senderId &&
              !prev.isDeleted &&
              prev.type !== 'SYSTEM' &&
              m.type !== 'SYSTEM' &&
              !m.isDeleted &&
              new Date(prev.createdAt).toDateString() === day
          )
          return (
            <Fragment key={m.id}>
              {showDay && (
                <div className="flex justify-center my-2">
                  <span className="rounded-full bg-white/95 border border-[#DCE7F7] px-2.5 py-0.5 text-[9px] font-bold text-[#5F7291] shadow-xs">
                    {formatDayLabel(m.createdAt)}
                  </span>
                </div>
              )}
              <div className={index === 0 || showDay ? '' : isContinuation ? 'mt-0.5' : 'mt-2'}>
                <GroupMessageBubble
                  message={m}
                  userId={user.id}
                  detail={detail}
                  members={members}
                  handlers={handlers}
                  highlighted={highlightId === m.id}
                  isContinuation={isContinuation}
                  activeCall={activeCall}
                  onStartVoiceCall={() => startCall('VOICE')}
                  onStartVideoCall={() => startCall('VIDEO')}
                />
              </div>
            </Fragment>
          )
        })}
        <div className="h-1" />
      </div>

      {/* New messages below pill */}
      {showNewBelow && (
        <button
          type="button"
          onClick={() => scrollToBottom('smooth')}
          className="absolute bottom-24 left-1/2 -translate-x-1/2 z-30 rounded-full bg-[#3B6FE0] hover:bg-[#2A54BF] text-white shadow-lg px-3.5 py-1.5 text-[10.5px] font-bold flex items-center gap-1.5 transition cursor-pointer"
        >
          <ArrowDown className="h-3.5 w-3.5" /> New messages
        </button>
      )}

      {/* Composer */}
      <GroupComposer
        groupId={groupId}
        detail={detail}
        members={members}
        userId={user.id}
        replyTarget={replyTarget}
        editingMessage={editingMessage}
        editEventRequest={editEventRequest}
        onEditEventHandled={() => setEditEventRequest(null)}
        onCancelReply={() => setReplyTarget(null)}
        onCancelEdit={() => setEditingMessage(null)}
        onSent={() => {
          setReplyTarget(null)
          setEditingMessage(null)
        }}
        onMessageCreated={(message, scroll) => appendMessage(message, scroll)}
        onMessageConfirmed={confirmPendingMessage}
        onMessageFailed={failPendingMessage}
        onMessageUpdated={(message) => replaceMessage(message)}
        onToast={onToast}
      />

      {/* Info panel */}
      <GroupInfoPanel
        open={infoOpen}
        onClose={() => setInfoOpen(false)}
        groupId={groupId}
        detail={detail}
        user={user}
        onDetailChange={(d) => {
          setDetail(d)
          detailRef.current = d
          onSummaryPatch?.(groupId, {
            name: d.name,
            avatarUrl: d.avatarUrl,
            description: d.description,
            memberCount: d.memberCount,
            myRole: d.myRole,
            isAdmin: d.isAdmin,
            unreadCount: 0,
          })
        }}
        onLeft={() => {
          setInfoOpen(false)
          onLeft(groupId)
        }}
        onDeleted={() => {
          setInfoOpen(false)
          onDeleted(groupId)
        }}
        onJumpTo={handleJumpTo}
        onToast={onToast}
      />

      {/* Call overlay */}
      {callOverlay && (
        <GroupCallOverlay
          user={user}
          groupId={groupId}
          groupName={detail.name}
          callId={callOverlay.callId}
          initialKind={callOverlay.kind}
          isAdmin={detail.isAdmin}
          onClose={() => {
            setCallOverlay(null)
            callPollRef.current?.()
          }}
          onCallEnded={() => {
            setActiveCall(null)
            syncRef.current?.()
          }}
          onCallChanged={(c) => setActiveCall(c)}
        />
      )}

      {/* Forward modal */}
      {forwardSource && (
        <div className="absolute inset-0 z-[70] bg-[#0F1B2D]/45 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-sm max-h-[80vh] rounded-t-3xl sm:rounded-2xl bg-white border border-[#DCE7F7] shadow-2xl flex flex-col overflow-hidden">
            <div className="shrink-0 flex items-center justify-between gap-2 px-3.5 py-3 border-b border-[#DCE7F7]">
              <div className="flex items-center gap-2 min-w-0">
                <span className="h-8 w-8 rounded-xl bg-[#E9F0FC] text-[#3B6FE0] flex items-center justify-center">
                  <Forward className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-[#0F1B2D]">Forward message</div>
                  <div className="text-[9.5px] text-[#5F7291] truncate">
                    {snippet(forwardSource.content || forwardSource.mediaName || forwardSource.type, 48)}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setForwardSource(null)}
                className="h-8 w-8 rounded-xl hover:bg-[#F6F9FF] text-[#5F7291] flex items-center justify-center cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-2">
              {forwardLoading && (
                <div className="flex items-center justify-center gap-2 py-8 text-[11px] text-[#5F7291]">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading your groups…
                </div>
              )}
              {!forwardLoading && forwardGroups.length === 0 && (
                <div className="py-8 text-center text-[11px] text-[#5F7291] px-4">
                  You are not in any other group chats yet. Create or join a group first.
                </div>
              )}
              {!forwardLoading &&
                forwardGroups.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    disabled={Boolean(forwardingId)}
                    onClick={() => handleForward(g)}
                    className="w-full flex items-center gap-2.5 rounded-xl px-2.5 py-2 hover:bg-[#F6F9FF] transition text-left cursor-pointer disabled:opacity-50"
                  >
                    <GroupAvatar name={g.name} avatarUrl={g.avatarUrl} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[11.5px] font-bold text-[#0F1B2D] truncate">{g.name}</span>
                      <span className="block text-[9.5px] text-[#5F7291] truncate">
                        {g.memberCount} member{g.memberCount === 1 ? '' : 's'}
                        {g.id === groupId ? ' · this group' : ''}
                      </span>
                    </span>
                    {forwardingId === g.id ? (
                      <Loader2 className="h-4 w-4 animate-spin text-[#3B6FE0]" />
                    ) : (
                      <Forward className="h-3.5 w-3.5 text-[#3B6FE0]" />
                    )}
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* Lightbox */}
      {lightbox &&
        typeof document !== 'undefined' &&
        createPortal(
        <div
          className="fixed inset-0 z-[140] bg-black/85 flex items-center justify-center p-4"
          onClick={() => setLightbox(null)}
        >
          <button
            type="button"
            className="absolute top-4 right-4 h-10 w-10 rounded-full bg-white/15 text-white flex items-center justify-center"
            onClick={() => setLightbox(null)}
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={lightbox.url}
            alt={lightbox.name || 'Media preview'}
            className="max-h-[90vh] max-w-[94vw] object-contain rounded-xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>,
          document.body
        )}
    </div>
  )
}
