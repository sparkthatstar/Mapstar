'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import {
  AlertTriangle,
  ArrowLeft,
  AtSign,
  BarChart3,
  Bell,
  CalendarDays,
  Check,
  Clock,
  Globe,
  Info,
  Link2,
  Loader2,
  Lock,
  Megaphone,
  MessageCircle,
  Phone,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  VolumeX,
  X,
} from 'lucide-react'
import type {
  GroupChatUser,
  GroupDetail,
  GroupMessage,
  GroupNotificationItem,
  GroupSummary,
  PublicGroupDiscovery,
} from './group-chat-types'
import GroupConversation from './group-conversation'
import { CreateGroupModal, InviteJoinModal, JoinLinkPrompt } from './group-modals'
import { GroupAvatar, apiJson, formatListTime } from './group-chat-ui'
import { subscribeRealtimePokes, userRealtimeTopic } from '@/lib/group-realtime-client'

interface GroupChatWorkspaceProps {
  user: GroupChatUser
  initialGroupId?: string | null
  initialInviteToken?: string | null
  initialCallId?: string | null
  initialCreate?: boolean
  onClose: () => void
  onConsumeInitialParams?: () => void
}

function isMutedSummary(g: GroupSummary) {
  if (g.notifications === 'NONE') return true
  return Boolean(g.mutedUntil && new Date(g.mutedUntil).getTime() > Date.now())
}

function notificationIcon(type: string) {
  switch (type) {
    case 'MESSAGE':
      return <MessageCircle className="h-3.5 w-3.5" />
    case 'MENTION':
      return <AtSign className="h-3.5 w-3.5" />
    case 'ANNOUNCEMENT':
      return <Megaphone className="h-3.5 w-3.5" />
    case 'POLL':
      return <BarChart3 className="h-3.5 w-3.5" />
    case 'EVENT':
    case 'REMINDER':
      return <CalendarDays className="h-3.5 w-3.5" />
    case 'CALL':
      return <Phone className="h-3.5 w-3.5" />
    case 'INVITE':
    case 'MEMBER_JOINED':
    case 'JOIN_REQUEST':
      return <UserPlus className="h-3.5 w-3.5" />
    case 'ROLE':
      return <ShieldCheck className="h-3.5 w-3.5" />
    default:
      return <Info className="h-3.5 w-3.5" />
  }
}

export default function GroupChatWorkspace({
  user,
  initialGroupId,
  initialInviteToken,
  initialCallId,
  initialCreate,
  onClose,
  onConsumeInitialParams,
}: GroupChatWorkspaceProps) {
  const showToast = useCallback((msg: string, tone?: 'ok' | 'err') => {
    if (tone === 'err') toast.error(msg)
    else toast.success(msg)
  }, [])

  const [groups, setGroups] = useState<GroupSummary[]>([])
  const [publicGroups, setPublicGroups] = useState<PublicGroupDiscovery[]>([])
  const [joiningPublicId, setJoiningPublicId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [directoryTab, setDirectoryTab] = useState<'mine' | 'discover'>('mine')
  const [publicQuery, setPublicQuery] = useState('')
  const [loadingPublic, setLoadingPublic] = useState(false)
  const [publicError, setPublicError] = useState<string | null>(null)
  const publicQueryRef = useRef('')
  const publicFetchSeqRef = useRef(0)

  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(initialGroupId || null)
  const [selectedCallId, setSelectedCallId] = useState<string | null>(
    initialGroupId && initialCallId ? initialCallId : null
  )
  const [openingGroupId, setOpeningGroupId] = useState<string | null>(initialGroupId || null)
  const [openInfoForGroup, setOpenInfoForGroup] = useState<string | null>(null)

  const [notifications, setNotifications] = useState<GroupNotificationItem[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [loadingNotifications, setLoadingNotifications] = useState(false)
  const [notifBusy, setNotifBusy] = useState<string | null>(null)

  const [createOpen, setCreateOpen] = useState(Boolean(initialCreate))
  const [inviteToken, setInviteToken] = useState<string | null>(initialInviteToken || null)
  const [joinPromptOpen, setJoinPromptOpen] = useState(false)

  const initRef = useRef(false)
  const notifReadRef = useRef<Record<string, number>>({})
  const notifLoadedRef = useRef(false)
  const loadingRef = useRef(true)
  loadingRef.current = loading

  // ------------------------------------------------------------------
  // Consume deep-link params once
  // ------------------------------------------------------------------
  useEffect(() => {
    if (initRef.current) return
    initRef.current = true
    if (initialInviteToken) setInviteToken(initialInviteToken)
    if (initialGroupId) {
      setSelectedGroupId(initialGroupId)
      setOpeningGroupId(initialGroupId)
      if (initialCallId) setSelectedCallId(initialCallId)
    }
    onConsumeInitialParams?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ------------------------------------------------------------------
  // Directory loading
  // ------------------------------------------------------------------
  const fetchPublicGroups = useCallback(async (q: string, silent = false) => {
    const seq = ++publicFetchSeqRef.current
    if (!silent) setLoadingPublic(true)
    try {
      const search = q.trim() ? `&q=${encodeURIComponent(q.trim())}` : ''
      const data = await apiJson(`/api/groups?action=discover-public${search}`)
      if (seq !== publicFetchSeqRef.current) return
      const nextPublic = Array.isArray(data?.groups) ? data.groups : []
      setPublicGroups((prev) => (JSON.stringify(prev) === JSON.stringify(nextPublic) ? prev : nextPublic))
      setPublicError(null)
    } catch (err: any) {
      if (seq !== publicFetchSeqRef.current) return
      if (!silent) setPublicError(err?.message || 'Could not search public groups right now.')
    } finally {
      if (seq === publicFetchSeqRef.current) setLoadingPublic(false)
    }
  }, [])

  const loadGroups = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const data = await apiJson('/api/groups')
      const nextGroups = Array.isArray(data?.groups) ? data.groups : []
      setGroups((prev) => (JSON.stringify(prev) === JSON.stringify(nextGroups) ? prev : nextGroups))
      setError(null)
      setOpeningGroupId((cur) => (cur ? null : cur))
      void fetchPublicGroups(publicQueryRef.current, true)
    } catch (err: any) {
      if (!silent) {
        if (err?.status === 401) setError('Your session expired. Sign in again to open your group chats.')
        else setError(err?.message || 'Could not load your groups right now.')
      }
    } finally {
      if (!silent) setLoading(false)
    }
  }, [fetchPublicGroups])

  // Debounced public-group search; an empty query lists every public group.
  useEffect(() => {
    publicQueryRef.current = publicQuery
    if (directoryTab !== 'discover') return
    const q = publicQuery.trim()
    const timer = setTimeout(() => {
      void fetchPublicGroups(q, false)
    }, q ? 250 : 0)
    return () => clearTimeout(timer)
  }, [publicQuery, directoryTab, fetchPublicGroups])

  const joinPublicGroup = async (groupId: string) => {
    setJoiningPublicId(groupId)
    try {
      const data = await apiJson('/api/groups', {
        method: 'POST',
        body: JSON.stringify({ action: 'join-public', groupId }),
      })
      if (data?.status === 'PENDING') {
        showToast('Join request sent to group admins.')
      } else {
        showToast('Joined public group.')
        await loadGroups(true)
        setSelectedGroupId(groupId)
      }
    } catch (err: any) {
      showToast(err?.message || 'Could not join group.', 'err')
    } finally {
      setJoiningPublicId(null)
    }
  }

  useEffect(() => {
    loadGroups(false)
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') loadGroups(true)
    }, 30000)
    const onFocus = () => {
      if (document.visibilityState === 'visible') loadGroups(true)
    }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onFocus)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onFocus)
    }
  }, [loadGroups])

  // ------------------------------------------------------------------
  // Notifications
  // ------------------------------------------------------------------
  const loadNotifications = useCallback(async (silent = false) => {
    if (!silent) setLoadingNotifications(true)
    try {
      const data = await apiJson('/api/groups/notifications?limit=40')
      const nextNotifications = Array.isArray(data?.notifications) ? data.notifications : []
      const nextUnread = Number(data?.unreadCount || 0)
      setNotifications((prev) =>
        JSON.stringify(prev) === JSON.stringify(nextNotifications) ? prev : nextNotifications
      )
      setUnreadCount((prev) => (prev === nextUnread ? prev : nextUnread))
      notifLoadedRef.current = true
    } catch {
      // non-fatal; keep previous notifications
    } finally {
      if (!silent) setLoadingNotifications(false)
    }
  }, [])

  useEffect(() => {
    loadNotifications(true)
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') loadNotifications(true)
    }, 45000)
    const onFocus = () => {
      if (document.visibilityState === 'visible') loadNotifications(true)
    }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onFocus)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onFocus)
    }
  }, [loadNotifications])

  // Instant realtime refresh for the directory + notification badge.
  // Debounced so a burst of messages doesn't trigger overlapping reloads.
  useEffect(() => {
    if (!user?.id) return
    let debounce: ReturnType<typeof setTimeout> | null = null
    const unsubscribe = subscribeRealtimePokes([userRealtimeTopic(user.id)], () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      if (debounce) return
      debounce = setTimeout(() => {
        debounce = null
        loadGroups(true)
        loadNotifications(true)
      }, 300)
    })
    return () => {
      if (debounce) clearTimeout(debounce)
      unsubscribe()
    }
  }, [user?.id, loadGroups, loadNotifications])

  const markGroupNotificationsRead = useCallback((groupId: string) => {
    const now = Date.now()
    const last = notifReadRef.current[groupId] || 0
    if (now - last < 30000) return
    notifReadRef.current[groupId] = now
    setNotifications((prev) =>
      prev.map((n) => (n.groupId === groupId && !n.readAt ? { ...n, readAt: new Date().toISOString() } : n))
    )
    apiJson('/api/groups/notifications', {
      method: 'POST',
      body: JSON.stringify({ action: 'mark-read', groupId }),
    })
      .then((data) => {
        if (typeof data?.unreadCount === 'number') setUnreadCount(data.unreadCount)
      })
      .catch(() => {})
  }, [])

  const markNotificationRead = async (n: GroupNotificationItem) => {
    if (n.readAt) return
    setNotifications((prev) =>
      prev.map((x) => (x.id === n.id ? { ...x, readAt: new Date().toISOString() } : x))
    )
    try {
      const data = await apiJson('/api/groups/notifications', {
        method: 'POST',
        body: JSON.stringify({ action: 'mark-read', ids: [n.id] }),
      })
      if (typeof data?.unreadCount === 'number') setUnreadCount(data.unreadCount)
    } catch {
      // revert silently via reload
      loadNotifications(true)
    }
  }

  const markAllNotificationsRead = async () => {
    if (notifBusy) return
    setNotifBusy('all')
    try {
      const data = await apiJson('/api/groups/notifications', {
        method: 'POST',
        body: JSON.stringify({ action: 'mark-read' }),
      })
      const stamp = new Date().toISOString()
      setNotifications((prev) => prev.map((n) => (n.readAt ? n : { ...n, readAt: stamp })))
      setUnreadCount(Number(data?.unreadCount || 0))
    } catch (err: any) {
      showToast(err?.message || 'Could not mark notifications read.', 'err')
    } finally {
      setNotifBusy(null)
    }
  }

  const dismissNotification = async (n: GroupNotificationItem, e: React.MouseEvent) => {
    e.stopPropagation()
    setNotifBusy(n.id)
    try {
      const data = await apiJson('/api/groups/notifications', {
        method: 'POST',
        body: JSON.stringify({ action: 'dismiss', id: n.id }),
      })
      setNotifications((prev) => prev.filter((x) => x.id !== n.id))
      if (typeof data?.unreadCount === 'number') setUnreadCount(data.unreadCount)
    } catch (err: any) {
      showToast(err?.message || 'Could not dismiss notification.', 'err')
    } finally {
      setNotifBusy(null)
    }
  }

  const clearReadNotifications = async () => {
    if (notifBusy) return
    setNotifBusy('clear-read')
    try {
      const data = await apiJson('/api/groups/notifications', {
        method: 'POST',
        body: JSON.stringify({ action: 'clear-read' }),
      })
      setNotifications((prev) => prev.filter((n) => !n.readAt))
      if (typeof data?.unreadCount === 'number') setUnreadCount(data.unreadCount)
    } catch (err: any) {
      showToast(err?.message || 'Could not clear notifications.', 'err')
    } finally {
      setNotifBusy(null)
    }
  }

  const openNotification = (n: GroupNotificationItem) => {
    if (!n.readAt) markNotificationRead(n)
    const groupId = n.groupId || n.data?.groupId
    if (!groupId) return
    if (n.type === 'JOIN_REQUEST' || n.type === 'ROLE') setOpenInfoForGroup(groupId)
    setSelectedCallId(null)
    setSelectedGroupId(groupId)
    if (!groups.some((g) => g.id === groupId)) {
      setOpeningGroupId(groupId)
      loadGroups(true)
    }
    setNotificationsOpen(false)
  }

  // ------------------------------------------------------------------
  // Conversation callbacks
  // ------------------------------------------------------------------
  const selectGroup = (groupId: string) => {
    setSelectedCallId(null)
    setOpenInfoForGroup(null)
    setSelectedGroupId(groupId)
    setGroups((prev) => prev.map((g) => (g.id === groupId ? { ...g, unreadCount: 0 } : g)))
    markGroupNotificationsRead(groupId)
    if (typeof window !== 'undefined' && window.innerWidth < 768 && !window.history.state?.mapstarGroupId) {
      window.history.pushState(
        { ...(window.history.state || {}), mapstarGroupId: groupId },
        '',
        window.location.href
      )
    }
  }

  useEffect(() => {
    const onPopState = () => {
      if (typeof window !== 'undefined' && window.innerWidth < 768 && !window.history.state?.mapstarGroupId) {
        setSelectedGroupId(null)
        setSelectedCallId(null)
        setOpenInfoForGroup(null)
      }
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  const onConversationRead = useCallback(
    (groupId: string) => {
      setGroups((prev) =>
        prev.some((g) => g.id === groupId && g.unreadCount !== 0)
          ? prev.map((g) => (g.id === groupId ? { ...g, unreadCount: 0 } : g))
          : prev
      )
      markGroupNotificationsRead(groupId)
    },
    [markGroupNotificationsRead]
  )

  const onSummaryPatch = useCallback((groupId: string, patch: Partial<GroupSummary>) => {
    setGroups((prev) => prev.map((g) => (g.id === groupId ? { ...g, ...patch } : g)))
  }, [])

  const handleLeft = useCallback(
    (groupId: string) => {
      setGroups((prev) => prev.filter((g) => g.id !== groupId))
      setSelectedGroupId((cur) => (cur === groupId ? null : cur))
      setSelectedCallId(null)
      loadGroups(true)
      loadNotifications(true)
    },
    [loadGroups, loadNotifications]
  )

  const handleDeleted = useCallback(
    (groupId: string) => {
      setGroups((prev) => prev.filter((g) => g.id !== groupId))
      setSelectedGroupId((cur) => (cur === groupId ? null : cur))
      setSelectedCallId(null)
      loadGroups(true)
      loadNotifications(true)
    },
    [loadGroups, loadNotifications]
  )

  const openGroupAfterJoin = (groupId: string) => {
    setInviteToken(null)
    setOpeningGroupId(groupId)
    setSelectedCallId(null)
    setOpenInfoForGroup(null)
    setSelectedGroupId(groupId)
    loadGroups(true)
  }

  const handleInviteJoined = (groupId: string) => {
    showToast('You joined the group. Say hello!')
    openGroupAfterJoin(groupId)
  }

  const handleInviteAlreadyMember = (groupId: string) => {
    openGroupAfterJoin(groupId)
  }

  const handleCreated = (detail: GroupDetail) => {
    setCreateOpen(false)
    openGroupAfterJoin(detail.id)
  }

  // ------------------------------------------------------------------
  // Derived
  // ------------------------------------------------------------------
  const filteredGroups = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return groups
    return groups.filter(
      (g) => g.name.toLowerCase().includes(q) || (g.description || '').toLowerCase().includes(q)
    )
  }, [groups, query])

  const filteredPublicGroups = useMemo(() => {
    const q = publicQuery.trim().toLowerCase()
    return publicGroups.filter((pg) => {
      if (pg.isMember) return false
      if (!q) return true
      return (
        pg.name.toLowerCase().includes(q) ||
        (pg.description || '').toLowerCase().includes(q)
      )
    })
  }, [publicGroups, publicQuery])

  const selectedGroup = useMemo(
    () => groups.find((g) => g.id === selectedGroupId) || null,
    [groups, selectedGroupId]
  )

  const totalGroupUnread = useMemo(
    () => groups.reduce((sum, g) => sum + (g.unreadCount > 0 ? g.unreadCount : 0), 0),
    [groups]
  )

  const showConversationLoading =
    Boolean(selectedGroupId) && !selectedGroup && (loading || openingGroupId === selectedGroupId)
  const showConversationMissing = Boolean(selectedGroupId) && !selectedGroup && !showConversationLoading

  return (
    <div className="absolute inset-0 z-40 bg-[#F6F9FF] flex flex-col overflow-hidden select-text">
      {/* ============================= TOP BAR ============================= */}
      <header
        className={`shrink-0 h-13 min-h-[52px] bg-white border-b border-[#DCE7F7] items-center gap-2 px-2 sm:px-3.5 relative z-30 ${
          selectedGroupId ? 'hidden lg:flex' : 'flex'
        }`}
      >
        <button
          type="button"
          onClick={onClose}
          className="h-9 pl-1.5 pr-2.5 rounded-xl hover:bg-[#F6F9FF] text-[#5F7291] hover:text-[#0F1B2D] flex items-center gap-1.5 transition cursor-pointer shrink-0"
          title="Back to Mapstar Socials"
        >
          <ArrowLeft className="h-4 w-4" />
          <span className="hidden sm:inline text-[11px] font-bold">Socials</span>
        </button>

        <div className="flex items-center gap-2.5 min-w-0">
          <span className="h-8 w-8 rounded-xl bg-gradient-to-br from-[#3B6FE0] to-[#2A54BF] text-white flex items-center justify-center shadow-xs shrink-0">
            <Users className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-[13px] font-extrabold tracking-tight text-[#0F1B2D] truncate">Group Chats</span>
            </div>
            <div className="text-[9.5px] text-[#5F7291] truncate hidden sm:block">
              Group messaging, calls, polls &amp; events
            </div>
          </div>
        </div>

        <div className="flex-1" />

        <button
          type="button"
          onClick={() => {
            setNotificationsOpen((v) => !v)
            if (!notificationsOpen) loadNotifications(true)
          }}
          className={`relative h-9 w-9 rounded-xl flex items-center justify-center transition cursor-pointer ${
            notificationsOpen
              ? 'bg-[#E9F0FC] text-[#3B6FE0]'
              : 'text-[#5F7291] hover:bg-[#F6F9FF] hover:text-[#3B6FE0]'
          }`}
          title="Group notifications"
          aria-label={`Group notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
        >
          <Bell className="h-4 w-4" />
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[8.5px] font-extrabold flex items-center justify-center ring-2 ring-white">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="h-9 px-2.5 sm:px-3 rounded-xl bg-gradient-to-br from-[#3B6FE0] to-[#2A54BF] hover:brightness-105 text-white text-[11px] font-extrabold flex items-center gap-1.5 shadow-sm transition cursor-pointer shrink-0"
          title="Create a new group"
        >
          <Plus className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">New group</span>
        </button>
      </header>

      {/* ============================= BODY ============================= */}
      <div className="flex-1 min-h-0 flex relative">
        {/* Directory */}
        <aside
          className={`${
            selectedGroupId ? 'hidden md:flex' : 'flex'
          } w-full md:w-[330px] lg:w-[350px] shrink-0 flex-col bg-white border-r border-[#DCE7F7] min-h-0`}
        >
          <div className="shrink-0 p-2.5 space-y-2 border-b border-[#EDF3FD]">
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F6F9FF] border border-[#DCE7F7]">
              <button
                type="button"
                onClick={() => setDirectoryTab('mine')}
                className={`h-8 rounded-lg text-[10.5px] font-extrabold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  directoryTab === 'mine'
                    ? 'bg-white text-[#0F1B2D] shadow-xs'
                    : 'text-[#5F7291] hover:text-[#0F1B2D]'
                }`}
              >
                <Users className="h-3.5 w-3.5" /> My Groups
              </button>
              <button
                type="button"
                onClick={() => setDirectoryTab('discover')}
                className={`h-8 rounded-lg text-[10.5px] font-extrabold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  directoryTab === 'discover'
                    ? 'bg-white text-emerald-700 shadow-xs'
                    : 'text-[#5F7291] hover:text-[#0F1B2D]'
                }`}
              >
                <Globe className="h-3.5 w-3.5" /> Discover Public
              </button>
            </div>
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#93A4BE]" />
              <input
                value={directoryTab === 'mine' ? query : publicQuery}
                onChange={(e) =>
                  directoryTab === 'mine' ? setQuery(e.target.value) : setPublicQuery(e.target.value)
                }
                placeholder={directoryTab === 'mine' ? 'Search my groups…' : 'Search public groups…'}
                className="w-full h-9 rounded-xl border border-[#DCE7F7] bg-[#F6F9FF] pl-8 pr-8 text-[11.5px] text-[#0F1B2D] placeholder:text-[#93A4BE] outline-none focus:border-[#3B6FE0] focus:bg-white transition"
              />
              {(directoryTab === 'mine' ? query : publicQuery) && (
                <button
                  type="button"
                  onClick={() => (directoryTab === 'mine' ? setQuery('') : setPublicQuery(''))}
                  className="absolute right-2 top-1/2 -translate-y-1/2 h-5 w-5 rounded-full hover:bg-[#E9F0FC] text-[#5F7291] flex items-center justify-center cursor-pointer"
                  title="Clear search"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
            {directoryTab === 'mine' ? (
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setJoinPromptOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-[10px] font-bold text-[#3B6FE0] hover:bg-[#EDF3FD] transition cursor-pointer"
                >
                  <Link2 className="h-3 w-3" /> Join with invite link
                </button>
                <span className="text-[9.5px] font-semibold text-[#93A4BE]">
                  {groups.length} group{groups.length === 1 ? '' : 's'}
                  {totalGroupUnread > 0 ? ` · ${totalGroupUnread} unread` : ''}
                </span>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[9.5px] font-semibold text-[#5F7291]">
                  Search any public group by name or topic
                </span>
                <button
                  type="button"
                  onClick={() => void fetchPublicGroups(publicQuery, false)}
                  disabled={loadingPublic}
                  className="inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-[9.5px] font-bold text-emerald-700 hover:bg-emerald-50 transition cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`h-3 w-3 ${loadingPublic ? 'animate-spin' : ''}`} /> Refresh
                </button>
              </div>
            )}
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
            {directoryTab === 'discover' && (
              <div className="px-3 py-2 flex items-center justify-between gap-2 text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 border-b border-[#EDF3FD]">
                <span className="flex items-center gap-1.5">
                  <Globe className="h-3 w-3" /> Public Groups
                </span>
                <span className="normal-case tracking-normal font-bold text-[9.5px] text-[#5F7291]">
                  {loadingPublic ? 'Searching…' : `${filteredPublicGroups.length} found`}
                </span>
              </div>
            )}

            {directoryTab === 'mine' && loading && groups.length === 0 && (
              <div className="p-2 space-y-1.5">
                {[1, 2, 3, 4, 5].map((i) => (
                  <div key={i} className="flex items-center gap-2.5 rounded-2xl px-2 py-2">
                    <div className="h-11 w-11 rounded-2xl bg-[#EDF3FD] animate-pulse shrink-0" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3 w-2/3 rounded bg-[#EDF3FD] animate-pulse" />
                      <div className="h-2.5 w-5/6 rounded bg-[#EDF3FD] animate-pulse" />
                    </div>
                  </div>
                ))}
                <div className="flex items-center justify-center gap-2 py-3 text-[10.5px] text-[#5F7291]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#3B6FE0]" /> Loading your groups…
                </div>
              </div>
            )}

            {directoryTab === 'mine' && !loading && error && groups.length === 0 && (
              <div className="px-4 py-8 flex flex-col items-center text-center gap-2.5">
                <div className="h-12 w-12 rounded-2xl bg-rose-50 border border-rose-100 flex items-center justify-center">
                  <AlertTriangle className="h-5 w-5 text-rose-500" />
                </div>
                <div className="text-[12px] font-extrabold text-[#0F1B2D]">Couldn&apos;t load groups</div>
                <p className="text-[10.5px] text-[#5F7291] leading-relaxed max-w-[230px] break-words">{error}</p>
                <button
                  type="button"
                  onClick={() => loadGroups(false)}
                  className="mt-1 h-8 px-3 rounded-xl bg-[#3B6FE0] hover:bg-[#2A54BF] text-white text-[10.5px] font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Try again
                </button>
              </div>
            )}

            {directoryTab === 'mine' && !error && !loading && groups.length === 0 && (
              <div className="px-4 py-8 flex flex-col items-center text-center gap-2.5">
                <div className="h-14 w-14 rounded-3xl bg-gradient-to-br from-[#E9F0FC] to-[#F6F9FF] border border-[#DCE7F7] flex items-center justify-center">
                  <Users className="h-6 w-6 text-[#3B6FE0]" />
                </div>
                <div className="text-[12.5px] font-extrabold text-[#0F1B2D]">No group chats yet</div>
                <p className="text-[10.5px] text-[#5F7291] leading-relaxed max-w-[230px]">
                  Create a private group for your estate, team, family or friends, or discover a public group to join.
                </p>
                <button
                  type="button"
                  onClick={() => setDirectoryTab('discover')}
                  className="mt-1 h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-extrabold flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <Globe className="h-3.5 w-3.5" /> Discover public groups
                </button>
                <button
                  type="button"
                  onClick={() => setCreateOpen(true)}
                  className="h-8 px-3 rounded-xl border border-[#DCE7F7] bg-white text-[10.5px] font-bold text-[#3B6FE0] hover:bg-[#F6F9FF] flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="h-3 w-3" /> Create your first group
                </button>
                <button
                  type="button"
                  onClick={() => setJoinPromptOpen(true)}
                  className="h-8 px-3 rounded-xl border border-[#DCE7F7] bg-white text-[10.5px] font-bold text-[#5F7291] hover:bg-[#F6F9FF] flex items-center gap-1.5 cursor-pointer"
                >
                  <Link2 className="h-3 w-3" /> I have an invite link
                </button>
              </div>
            )}

            {directoryTab === 'mine' && groups.length > 0 && filteredGroups.length === 0 && (
              <div className="px-4 py-10 text-center">
                <div className="text-[11.5px] font-bold text-[#0F1B2D]">No groups match “{query.trim()}”</div>
                <p className="mt-1 text-[10px] text-[#5F7291]">Try a different name or keyword.</p>
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="mt-2.5 h-8 px-3 rounded-xl border border-[#DCE7F7] text-[10.5px] font-bold text-[#3B6FE0] hover:bg-[#F6F9FF] cursor-pointer"
                >
                  Clear search
                </button>
              </div>
            )}

            {directoryTab === 'mine' && filteredGroups.map((g) => {
              const active = selectedGroupId === g.id
              const muted = isMutedSummary(g)
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => selectGroup(g.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-left transition border-b border-[#F2F6FC] relative cursor-pointer ${
                    active ? 'bg-[#EAF2FF]' : 'hover:bg-[#F6F9FF]'
                  }`}
                >
                  {active && <span className="absolute left-0 inset-y-2 w-[3px] rounded-r-full bg-[#3B6FE0]" />}
                  <GroupAvatar
                    name={g.name}
                    avatarUrl={g.avatarUrl}
                    size="md"
                    online={g.onlineCount > 0}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      {g.isPrivate === false ? (
                        <span title="Public group" className="shrink-0 flex">
                          <Globe className="h-3 w-3 text-emerald-600" />
                        </span>
                      ) : (
                        <span title="Private group" className="shrink-0 flex">
                          <Lock className="h-3 w-3 text-[#5F7291]" />
                        </span>
                      )}
                      <span className="text-[12px] font-extrabold text-[#0F1B2D] truncate flex-1">{g.name}</span>
                      {g.typing ? (
                        <span className="text-[9px] font-bold text-[#3B6FE0] shrink-0">typing…</span>
                      ) : (
                        <span className="text-[9px] text-[#93A4BE] shrink-0">{formatListTime(g.lastMessageAt)}</span>
                      )}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5">
                      <span
                        className={`text-[10.5px] truncate flex-1 ${
                          g.typing ? 'text-[#3B6FE0] font-semibold italic' : 'text-[#5F7291]'
                        }`}
                      >
                        {g.typing
                          ? 'typing…'
                          : g.lastMessage || 'No messages yet — say hello!'}
                      </span>
                      <span className="hidden sm:inline text-[9px] text-[#93A4BE] shrink-0">
                        {g.onlineCount > 0 ? `${g.onlineCount} online` : ''}
                      </span>
                      {g.isAdmin && (
                        <span title="You are a group admin" className="text-[#C9A227] shrink-0">
                          <ShieldCheck className="h-3 w-3" />
                        </span>
                      )}
                      {muted && (
                        <span title="Muted" className="text-[#93A4BE] shrink-0">
                          <VolumeX className="h-3 w-3" />
                        </span>
                      )}
                      {g.unreadCount > 0 && (
                        <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#3B6FE0] text-white text-[9px] font-extrabold flex items-center justify-center shrink-0">
                          {g.unreadCount > 99 ? '99+' : g.unreadCount}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              )
            })}

            {directoryTab === 'discover' && loadingPublic && filteredPublicGroups.length === 0 && (
              <div className="p-2 space-y-1.5">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="flex items-center gap-2.5 rounded-2xl px-2 py-2">
                    <div className="h-11 w-11 rounded-2xl bg-[#EDF3FD] animate-pulse shrink-0" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3 w-2/3 rounded bg-[#EDF3FD] animate-pulse" />
                      <div className="h-2.5 w-5/6 rounded bg-[#EDF3FD] animate-pulse" />
                    </div>
                  </div>
                ))}
                <div className="flex items-center justify-center gap-2 py-3 text-[10.5px] text-[#5F7291]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600" /> Searching public groups…
                </div>
              </div>
            )}

            {directoryTab === 'discover' && !loadingPublic && publicError && (
              <div className="px-4 py-8 flex flex-col items-center text-center gap-2.5">
                <div className="h-12 w-12 rounded-2xl bg-rose-50 border border-rose-100 flex items-center justify-center">
                  <AlertTriangle className="h-5 w-5 text-rose-500" />
                </div>
                <div className="text-[12px] font-extrabold text-[#0F1B2D]">Couldn&apos;t search public groups</div>
                <p className="text-[10.5px] text-[#5F7291] leading-relaxed max-w-[230px] break-words">{publicError}</p>
                <button
                  type="button"
                  onClick={() => void fetchPublicGroups(publicQuery, false)}
                  className="mt-1 h-8 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[10.5px] font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Try again
                </button>
              </div>
            )}

            {directoryTab === 'discover' && !loadingPublic && !publicError && filteredPublicGroups.length === 0 && (
              <div className="px-4 py-8 flex flex-col items-center text-center gap-2.5">
                <div className="h-14 w-14 rounded-3xl bg-gradient-to-br from-emerald-50 to-[#F6F9FF] border border-emerald-100 flex items-center justify-center">
                  <Globe className="h-6 w-6 text-emerald-600" />
                </div>
                <div className="text-[12px] font-extrabold text-[#0F1B2D]">
                  {publicQuery.trim() ? `No public groups match “${publicQuery.trim()}”` : 'No public groups to discover'}
                </div>
                <p className="text-[10.5px] text-[#5F7291] leading-relaxed max-w-[230px]">
                  {publicQuery.trim()
                    ? 'Try a different name or keyword, or create a group of your own.'
                    : 'Public groups created on Mapstar will appear here for anyone to join.'}
                </p>
                {publicQuery.trim() ? (
                  <button
                    type="button"
                    onClick={() => setPublicQuery('')}
                    className="h-8 px-3 rounded-xl border border-[#DCE7F7] bg-white text-[10.5px] font-bold text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                  >
                    Clear search
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setCreateOpen(true)}
                    className="h-8 px-3 rounded-xl bg-[#3B6FE0] hover:bg-[#2A54BF] text-white text-[10.5px] font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" /> Create a public group
                  </button>
                )}
              </div>
            )}

            {directoryTab === 'discover' &&
              !publicError &&
              filteredPublicGroups.map((pg) => (
                <div
                  key={pg.id}
                  className="flex items-center gap-2.5 px-3 py-2.5 border-b border-[#F2F6FC] hover:bg-[#F6F9FF] transition"
                >
                  <GroupAvatar name={pg.name} avatarUrl={pg.avatarUrl} size="md" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1">
                      <Globe className="h-3 w-3 text-emerald-600 shrink-0" />
                      <span className="text-[12px] font-extrabold text-[#0F1B2D] truncate">{pg.name}</span>
                    </div>
                    <p className="text-[10.5px] text-[#5F7291] truncate">
                      {pg.memberCount} member{pg.memberCount === 1 ? '' : 's'}
                      {pg.description ? ` · ${pg.description}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={joiningPublicId === pg.id}
                    onClick={() => joinPublicGroup(pg.id)}
                    className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10.5px] font-bold shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    {joiningPublicId === pg.id ? 'Joining…' : pg.requireApproval ? 'Request' : 'Join'}
                  </button>
                </div>
              ))}

            {directoryTab === 'mine' && !loading && error && groups.length > 0 && (
              <div className="mx-3 my-2 rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-2 text-[9.5px] font-semibold text-amber-800 flex items-center justify-between gap-2">
                <span className="break-words">Refresh failed — showing saved list.</span>
                <button
                  type="button"
                  onClick={() => loadGroups(true)}
                  className="shrink-0 underline cursor-pointer font-bold"
                >
                  Retry
                </button>
              </div>
            )}
          </div>

          <div className="shrink-0 px-3 py-2 border-t border-[#EDF3FD] bg-[#F9FBFF] flex items-center gap-1.5 text-[9px] text-[#93A4BE]">
            <ShieldCheck className="h-3 w-3 text-[#3B6FE0] shrink-0" />
            <span>Members-only access · invite links can expire or be revoked</span>
          </div>
        </aside>

        {/* Conversation / landing */}
        <main
          className={`${
            selectedGroupId ? 'flex' : 'hidden md:flex'
          } flex-1 min-w-0 min-h-0 flex-col relative`}
        >
          {selectedGroup ? (
            <GroupConversation
              key={selectedGroup.id}
              user={user}
              group={selectedGroup}
              initialCallId={selectedCallId}
              initialInfoOpen={openInfoForGroup === selectedGroup.id}
              onBack={() => {
                setSelectedGroupId(null)
                setSelectedCallId(null)
                setOpenInfoForGroup(null)
              }}
              onLeft={handleLeft}
              onDeleted={handleDeleted}
              onToast={showToast}
              onConversationRead={onConversationRead}
              onSummaryPatch={onSummaryPatch}
            />
          ) : showConversationLoading ? (
            <div className="flex-1 min-h-0 flex flex-col bg-[#F3F7FE]">
              <div className="shrink-0 bg-white border-b border-[#DCE7F7] px-4 py-3 flex items-center gap-2.5">
                <div className="h-10 w-10 rounded-2xl bg-[#EDF3FD] animate-pulse" />
                <div className="space-y-1.5">
                  <div className="h-3 w-32 rounded bg-[#EDF3FD] animate-pulse" />
                  <div className="h-2.5 w-20 rounded bg-[#EDF3FD] animate-pulse" />
                </div>
              </div>
              <div className="flex-1 flex items-center justify-center gap-2 text-[11.5px] text-[#5F7291]">
                <Loader2 className="h-4 w-4 animate-spin text-[#3B6FE0]" /> Opening group…
              </div>
            </div>
          ) : showConversationMissing ? (
            <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-3 bg-[#F3F7FE] px-6 text-center">
              <div className="h-14 w-14 rounded-2xl bg-white border border-[#DCE7F7] flex items-center justify-center shadow-xs">
                <Users className="h-6 w-6 text-[#5F7291]" />
              </div>
              <div className="text-[13px] font-extrabold text-[#0F1B2D]">Group unavailable</div>
              <p className="text-[11px] text-[#5F7291] max-w-xs leading-relaxed">
                This group could not be found, or you&apos;re no longer a member. Ask an admin for a fresh invite link.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => loadGroups(false)}
                  className="h-9 px-3.5 rounded-xl bg-[#3B6FE0] hover:bg-[#2A54BF] text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Refresh
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedGroupId(null)}
                  className="h-9 px-3.5 rounded-xl border border-[#DCE7F7] bg-white text-[#5F7291] text-[11px] font-bold cursor-pointer"
                >
                  All groups
                </button>
              </div>
            </div>
          ) : (
            <div className="flex-1 min-h-0 flex flex-col items-center justify-center bg-[#F3F7FE] px-6 text-center relative overflow-hidden">
              <div
                className="absolute inset-0 opacity-70 pointer-events-none"
                style={{
                  backgroundImage:
                    'radial-gradient(circle at 25% 20%, rgba(59,111,224,0.07) 0, transparent 45%), radial-gradient(circle at 78% 75%, rgba(201,162,39,0.08) 0, transparent 42%)',
                }}
              />
              <div className="relative flex flex-col items-center gap-3 max-w-sm">
                <div className="relative">
                  <div className="h-20 w-20 rounded-[28px] bg-white border border-[#DCE7F7] shadow-lg flex items-center justify-center">
                    <Users className="h-9 w-9 text-[#3B6FE0]" />
                  </div>
                  <span className="absolute -bottom-1 -right-1 h-8 w-8 rounded-2xl bg-[#C9A227] text-[#1c1503] border-2 border-white flex items-center justify-center shadow-sm">
                    <MessageCircle className="h-4 w-4" />
                  </span>
                </div>
                <div className="text-[15px] font-extrabold tracking-tight text-[#0F1B2D]">
                  Your group chats
                </div>
                <p className="text-[11.5px] text-[#5F7291] leading-relaxed">
                  Select a group to open the conversation, discover a public group to join, or start a new one. Chat in
                  real time, share photos and documents, send voice notes, vote in polls, plan events and start group
                  voice or video calls.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setCreateOpen(true)}
                    className="h-10 px-4 rounded-xl bg-gradient-to-br from-[#3B6FE0] to-[#2A54BF] hover:brightness-105 text-white text-[11.5px] font-extrabold flex items-center gap-1.5 shadow-sm transition cursor-pointer"
                  >
                    <Plus className="h-4 w-4" /> Create a group
                  </button>
                  <button
                    type="button"
                    onClick={() => setDirectoryTab('discover')}
                    className="h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11.5px] font-extrabold flex items-center gap-1.5 shadow-sm transition cursor-pointer"
                  >
                    <Globe className="h-3.5 w-3.5" /> Discover public groups
                  </button>
                  <button
                    type="button"
                    onClick={() => setJoinPromptOpen(true)}
                    className="h-10 px-4 rounded-xl border border-[#DCE7F7] bg-white hover:bg-[#F6F9FF] text-[#475874] text-[11.5px] font-bold flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <Link2 className="h-3.5 w-3.5 text-[#3B6FE0]" /> Join with invite link
                  </button>
                </div>
                <div className="mt-1 flex items-center gap-1.5 text-[9.5px] text-[#93A4BE]">
                  <ShieldCheck className="h-3 w-3 text-[#3B6FE0]" /> Membership-checked access on every message, file
                  and call
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* ============================= NOTIFICATIONS PANEL ============================= */}
      {notificationsOpen && (
        <>
          <div
            className="absolute inset-0 z-[60] bg-transparent"
            onClick={() => setNotificationsOpen(false)}
            aria-hidden
          />
          <div className="absolute right-2 sm:right-4 top-[56px] z-[70] w-[380px] max-w-[calc(100%-16px)] max-h-[72vh] rounded-2xl border border-[#DCE7F7] bg-white shadow-2xl flex flex-col overflow-hidden animate-[fadeIn_0.12s_ease-out]">
            <div className="shrink-0 flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-[#DCE7F7] bg-[#F6F9FF]">
              <div className="flex items-center gap-2 min-w-0">
                <span className="h-7 w-7 rounded-lg bg-[#E9F0FC] text-[#3B6FE0] flex items-center justify-center shrink-0">
                  <Bell className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0">
                  <div className="text-[11.5px] font-extrabold text-[#0F1B2D]">Group notifications</div>
                  <div className="text-[9px] text-[#5F7291]">
                    {unreadCount > 0 ? `${unreadCount} unread` : 'You are all caught up'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  disabled={unreadCount === 0 || notifBusy !== null}
                  onClick={markAllNotificationsRead}
                  className="h-7 px-2 rounded-lg text-[9.5px] font-bold text-[#3B6FE0] hover:bg-[#E9F0FC] disabled:opacity-40 disabled:hover:bg-transparent flex items-center gap-1 cursor-pointer"
                  title="Mark all as read"
                >
                  {notifBusy === 'all' ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
                  Mark all read
                </button>
                <button
                  type="button"
                  onClick={() => setNotificationsOpen(false)}
                  className="h-7 w-7 rounded-lg hover:bg-white text-[#5F7291] flex items-center justify-center cursor-pointer"
                  title="Close notifications"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto">
              {loadingNotifications && notifications.length === 0 && (
                <div className="flex items-center justify-center gap-2 py-10 text-[10.5px] text-[#5F7291]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#3B6FE0]" /> Loading notifications…
                </div>
              )}
              {!loadingNotifications && notifications.length === 0 && (
                <div className="px-5 py-10 text-center">
                  <div className="mx-auto h-11 w-11 rounded-2xl bg-[#F6F9FF] border border-[#DCE7F7] flex items-center justify-center mb-2">
                    <Bell className="h-5 w-5 text-[#93A4BE]" />
                  </div>
                  <div className="text-[11.5px] font-extrabold text-[#0F1B2D]">No notifications yet</div>
                  <p className="mt-1 text-[10px] text-[#5F7291] leading-relaxed">
                    New messages, @mentions, invites, join requests, polls, events and announcements will show up here.
                  </p>
                </div>
              )}
              {notifications.map((n) => {
                const unread = !n.readAt
                return (
                  <div
                    key={n.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => openNotification(n)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        openNotification(n)
                      }
                    }}
                    className={`group/notif relative flex items-start gap-2.5 px-3 py-2.5 border-b border-[#F2F6FC] transition cursor-pointer ${
                      unread ? 'bg-[#F0F6FF] hover:bg-[#E7F0FF]' : 'bg-white hover:bg-[#F6F9FF]'
                    }`}
                  >
                    <div className="relative shrink-0">
                      <GroupAvatar name={n.groupName} avatarUrl={n.groupAvatarUrl} size="sm" />
                      <span className="absolute -bottom-1 -right-1 h-4 w-4 rounded-full bg-white border border-[#DCE7F7] text-[#3B6FE0] flex items-center justify-center shadow-xs">
                        {notificationIcon(n.type)}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start gap-1.5">
                        <span
                          className={`text-[10.5px] leading-snug break-words flex-1 ${
                            unread ? 'font-extrabold text-[#0F1B2D]' : 'font-semibold text-[#475874]'
                          }`}
                        >
                          {n.title}
                          {n.count > 1 ? ` (${n.count})` : ''}
                        </span>
                        <span className="text-[8.5px] text-[#93A4BE] shrink-0 mt-0.5 whitespace-nowrap">
                          {formatListTime(n.updatedAt || n.createdAt)}
                        </span>
                      </div>
                      {n.body && (
                        <p className="mt-0.5 text-[10px] text-[#5F7291] leading-snug break-words line-clamp-2">{n.body}</p>
                      )}
                      <div className="mt-1 flex items-center gap-1.5 text-[8.5px] font-bold text-[#3B6FE0]">
                        <span className="truncate">{n.groupName}</span>
                        {unread && <span className="h-1.5 w-1.5 rounded-full bg-[#3B6FE0] shrink-0" />}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={notifBusy === n.id}
                      onClick={(e) => dismissNotification(n, e)}
                      className="h-6 w-6 rounded-lg text-[#93A4BE] hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center shrink-0 opacity-0 group-hover/notif:opacity-100 focus:opacity-100 max-sm:opacity-100 transition cursor-pointer disabled:opacity-40"
                      title="Dismiss notification"
                    >
                      {notifBusy === n.id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <X className="h-3 w-3" />
                      )}
                    </button>
                  </div>
                )
              })}
            </div>

            {notifications.some((n) => n.readAt) && (
              <div className="shrink-0 px-3 py-2 border-t border-[#DCE7F7] bg-[#F9FBFF] flex items-center justify-between gap-2">
                <span className="text-[9px] text-[#93A4BE]">Read notifications can be cleared anytime.</span>
                <button
                  type="button"
                  disabled={notifBusy !== null}
                  onClick={clearReadNotifications}
                  className="h-7 px-2 rounded-lg text-[9.5px] font-bold text-[#5F7291] hover:text-rose-600 hover:bg-rose-50 flex items-center gap-1 transition cursor-pointer disabled:opacity-40"
                >
                  {notifBusy === 'clear-read' ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Trash2 className="h-3 w-3" />
                  )}
                  Clear read
                </button>
              </div>
            )}
          </div>
        </>
      )}

      {/* ============================= MODALS ============================= */}
      {createOpen && (
        <CreateGroupModal
          user={user}
          onClose={() => setCreateOpen(false)}
          onCreated={handleCreated}
          onToast={showToast}
        />
      )}

      {joinPromptOpen && (
        <JoinLinkPrompt
          onClose={() => setJoinPromptOpen(false)}
          onSubmitToken={(token) => {
            setJoinPromptOpen(false)
            setInviteToken(token)
          }}
        />
      )}

      {inviteToken && (
        <InviteJoinModal
          token={inviteToken}
          onClose={() => setInviteToken(null)}
          onJoined={handleInviteJoined}
          onOpenGroup={handleInviteAlreadyMember}
        />
      )}
    </div>
  )
}
