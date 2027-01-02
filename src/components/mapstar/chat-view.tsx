'use client'

import { useState, useEffect, useRef, useCallback, useLayoutEffect } from 'react'
import { GLOBAL_REFRESH_EVENT } from '@/components/mapstar/invisible-auto-refresh'
import {
  Users,
  MessageSquare,
  MessageCircle,
  Send,
  Shield,
  Building,
  GraduationCap,
  Sparkles,
  Phone,
  PhoneIncoming,
  Video,
  Building2,
  X,
  Plus,
  ArrowLeft,
  Search,
  Radio,
  Globe,
  Trash2,
  LogIn,
  RefreshCw,
  Lightbulb,
  ChevronRight,
  ChevronDown,
  Database,
  CheckCircle2,
  Lock,
  User,
  Loader2,
  ShieldAlert,
  Scale,
  AlertTriangle,
  Check,
  CheckCheck,
  Clock,
  Bell,
  Flag,
  Reply,
  Megaphone,
  Briefcase,
  Copy,
  Link2,
  Handshake,
  Mic,
} from 'lucide-react'
import { RichMessageText, extractMessageLinks, normalizeLink } from '@/components/mapstar/rich-message-text'
import { copyText } from '@/components/mapstar/group-chat-ui'
import VoiceNotePlayer from '@/components/mapstar/voice-note-player'
import CallOverlay, { CallTarget } from '@/components/mapstar/call-overlay'
import { groupRealtimeTopic, subscribeRealtimePokes, userRealtimeTopic } from '@/lib/group-realtime-client'
import { requestCallMediaPermission } from '@/lib/native-calls'
import {
  isThreadMuted,
  toggleThreadMute,
  dispatchAppNotification,
  registerServiceWorker,
  requestNotificationPermission,
  subscribeUserToPush,
  playMessageChime,
} from '@/lib/notifications'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { AuthedUser } from '@/components/mapstar/login-signup-dialog'
import UserProfileDialog, { UserProfileData } from '@/components/mapstar/user-profile-dialog'
import PinnedDealBanner from '@/components/mapstar/pinned-deal-banner'
import EmojiPicker from '@/components/mapstar/emoji-picker'
import AccountAppealPortal, { AppealResponsesList, AppealRecord } from '@/components/mapstar/account-appeal-portal'
import GroupChatWorkspace from '@/components/mapstar/group-chat-workspace'
import { MOCK_LISTINGS, MockListing, formatNaira } from '@/lib/mock-data'
import { toast } from 'sonner'

export type SocialTab = 'world' | 'dms' | 'groups' | 'channels' | 'admin_dms'

// Internal signaling/control records are stored in the same message table as
// chat, but they must never be rendered as chat bubbles. Call logs are the one
// exception: they render as the "Voice call" card.
const HIDDEN_SYSTEM_PREFIXES = [
  '[CHANNEL_META:',
  '[MODERATION_META:',
  '[MEMBERSHIP_META:',
  '[INCOMING_CALL:',
  '[CALL_INITIATE:',
  '[CALL_SIGNAL:',
  '[CALL_STATUS:',
  '[REPORT_RESOLUTION:',
  '[APPEAL_META:',
  '[APPEAL_RESOLUTION:',
]

function isHiddenSystemMessage(content: string) {
  return HIDDEN_SYSTEM_PREFIXES.some((prefix) => content.startsWith(prefix))
}

// Background refreshes run often, so only replace state when the payload
// actually changed. This avoids re-rendering the whole Socials UI and
// rewriting localStorage on every poll.
function sameJson(a: unknown, b: unknown) {
  try {
    return JSON.stringify(a) === JSON.stringify(b)
  } catch {
    return false
  }
}

function sameShallowRecord(a: any, b: any) {
  if (a === b) return true
  if (!a || !b) return false
  const aKeys = Object.keys(a)
  const bKeys = Object.keys(b)
  if (aKeys.length !== bKeys.length) return false
  for (const key of aKeys) {
    if (a[key] !== b[key]) return false
  }
  return true
}

const chatMsgMemCache = new Map<string, ChatMessage[]>()

function readCachedChannelMessages(channelId: string): ChatMessage[] {
  if (!channelId) return []
  const mem = chatMsgMemCache.get(channelId)
  if (mem && mem.length > 0) return mem
  if (typeof window === 'undefined') return []
  try {
    const raw = localStorage.getItem(`mapstar_chat_msgs_v1_${channelId}`)
    const parsed = raw ? JSON.parse(raw) : null
    if (Array.isArray(parsed) && parsed.length > 0) {
      chatMsgMemCache.set(channelId, parsed)
      return parsed
    }
  } catch {}
  return []
}

function writeCachedChannelMessages(channelId: string, msgs: ChatMessage[]) {
  if (!channelId) return
  const clean = msgs.filter((m) => !String(m.id).startsWith('temp-')).slice(-40)
  chatMsgMemCache.set(channelId, clean)
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(`mapstar_chat_msgs_v1_${channelId}`, JSON.stringify(clean))
  } catch {}
}

function readLsArray<T = any>(key: string): T[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = localStorage.getItem(key)
    const parsed = raw ? JSON.parse(raw) : null
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeLsValue(key: string, value: unknown) {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {}
}

export interface ChatMessage {
  id: string
  channelId: string
  senderId: string
  senderName: string
  senderRole: 'MEMBER' | 'LANDLORD' | 'AGENT' | 'ADMIN'
  content: string
  createdAt: string
  attachedLodgeId?: string
  reactions?: Record<string, number>
}

export interface UserGroup {
  id: string
  name: string
  category: string
  desc: string
  createdBy?: string
  creatorId?: string
  createdAt: string
  membersCount: number
  lastMessage?: string
  lastTime?: string
  status?: 'ACTIVE' | 'SUSPENDED' | 'BANNED' | 'DELETED'
  moderationReason?: string
  moderatedAt?: string
  hasJoined?: boolean
}

export interface UserChannel {
  id: string
  name: string
  badgeText: string
  desc: string
  createdBy?: string
  creatorId?: string
  createdAt: string
  subscribers: string
  subscribersCount?: number
  lastMessage?: string
  lastTime?: string
  status?: 'ACTIVE' | 'SUSPENDED' | 'BANNED' | 'DELETED'
  moderationReason?: string
  moderatedAt?: string
  hasSubscribed?: boolean
}

export interface UserDM {
  id: string
  name: string
  role: 'LANDLORD' | 'AGENT' | 'MEMBER' | 'ADMIN'
  channelId: string
  otherUserId?: string
  listingTitle?: string
  listingId?: string
  dealId?: string
  phone?: string
  lastMessage?: string
  lastTime?: string
  verified: boolean
  avatarUrl?: string
  unread?: boolean
  unreadCount?: number
  lastMessageFromMe?: boolean
  lastMessageStatus?: 'read' | 'delivered' | 'sent'
}

// -----------------------------------------------------------------------------
// WhatsApp-Style Swipe-To-Reply Gesture Component (All Chats: DMs, Groups, Channels)
// -----------------------------------------------------------------------------
interface SwipeableMessageRowProps {
  messageId: string
  onSwipeReply: () => void
  disabled?: boolean
  children: React.ReactNode
  isMe?: boolean
  className?: string
}

function SwipeableMessageRow({
  messageId,
  onSwipeReply,
  disabled = false,
  children,
  isMe = false,
  className = '',
}: SwipeableMessageRowProps) {
  const [translateX, setTranslateX] = useState(0)
  const [isDragging, setIsDragging] = useState(false)
  const [isTriggered, setIsTriggered] = useState(false)
  const startXRef = useRef(0)
  const startYRef = useRef(0)
  const isHorizontalDragRef = useRef<boolean | null>(null)
  const hasVibratedRef = useRef(false)

  const SWIPE_THRESHOLD = 45
  const MAX_DRAG = 70

  // Touch handlers for mobile
  const handleTouchStart = (e: React.TouchEvent) => {
    if (disabled) return
    e.stopPropagation()
    startXRef.current = e.touches[0].clientX
    startYRef.current = e.touches[0].clientY
    isHorizontalDragRef.current = null
    hasVibratedRef.current = false
    setIsDragging(true)
  }

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!isDragging || disabled) return
    const currentX = e.touches[0].clientX
    const currentY = e.touches[0].clientY
    const deltaX = currentX - startXRef.current
    const deltaY = currentY - startYRef.current

    if (isHorizontalDragRef.current === null) {
      if (Math.abs(deltaY) > Math.abs(deltaX) && Math.abs(deltaY) > 8) {
        isHorizontalDragRef.current = false
        setTranslateX(0)
        return
      }
      if (deltaX > 8 && deltaX > Math.abs(deltaY)) {
        isHorizontalDragRef.current = true
        e.stopPropagation()
      }
    }

    if (isHorizontalDragRef.current === false) return

    if (isHorizontalDragRef.current === true) {
      e.stopPropagation()
    }

    if (deltaX > 0) {
      let offset = deltaX
      if (offset > SWIPE_THRESHOLD) {
        offset = SWIPE_THRESHOLD + (offset - SWIPE_THRESHOLD) * 0.35
      }
      offset = Math.min(offset, MAX_DRAG)
      setTranslateX(offset)

      if (offset >= SWIPE_THRESHOLD) {
        if (!hasVibratedRef.current) {
          try {
            if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
              navigator.vibrate(15)
            }
          } catch {}
          hasVibratedRef.current = true
        }
        setIsTriggered(true)
      } else {
        setIsTriggered(false)
        hasVibratedRef.current = false
      }
    } else {
      setTranslateX(0)
      setIsTriggered(false)
    }
  }

  const handleTouchEnd = () => {
    if (!isDragging) return
    setIsDragging(false)
    if (translateX >= SWIPE_THRESHOLD || isTriggered) {
      onSwipeReply()
    }
    setTranslateX(0)
    setIsTriggered(false)
    isHorizontalDragRef.current = null
  }

  // Mouse handlers for desktop
  const handleMouseDown = (e: React.MouseEvent) => {
    if (disabled || e.button !== 0) return
    startXRef.current = e.clientX
    startYRef.current = e.clientY
    isHorizontalDragRef.current = null
    hasVibratedRef.current = false
    setIsDragging(true)
  }

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging || disabled) return
    const deltaX = e.clientX - startXRef.current
    const deltaY = e.clientY - startYRef.current

    if (isHorizontalDragRef.current === null) {
      if (Math.abs(deltaY) > Math.abs(deltaX) && Math.abs(deltaY) > 8) {
        isHorizontalDragRef.current = false
        setTranslateX(0)
        return
      }
      if (deltaX > 8 && deltaX > Math.abs(deltaY)) {
        isHorizontalDragRef.current = true
      }
    }

    if (isHorizontalDragRef.current === false) return

    if (deltaX > 0) {
      let offset = deltaX
      if (offset > SWIPE_THRESHOLD) {
        offset = SWIPE_THRESHOLD + (offset - SWIPE_THRESHOLD) * 0.35
      }
      offset = Math.min(offset, MAX_DRAG)
      setTranslateX(offset)
      setIsTriggered(offset >= SWIPE_THRESHOLD)
    } else {
      setTranslateX(0)
      setIsTriggered(false)
    }
  }

  const handleMouseUp = () => {
    if (!isDragging) return
    setIsDragging(false)
    if (translateX >= SWIPE_THRESHOLD || isTriggered) {
      onSwipeReply()
    }
    setTranslateX(0)
    setIsTriggered(false)
    isHorizontalDragRef.current = null
  }

  return (
    <div
      data-no-swipe="true"
      data-swipeable-row="true"
      className={`relative overflow-visible touch-pan-y ${className}`}
      style={{ userSelect: isDragging && translateX > 5 ? 'none' : 'auto' }}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
    >
      {/* WhatsApp-Style Reply Icon Indicator on the left */}
      <div
        className="absolute left-1 top-1/2 -translate-y-1/2 flex items-center justify-center pointer-events-none z-10 transition-transform duration-75"
        style={{
          transform: `translateY(-50%) scale(${Math.min(1.2, Math.max(0.3, translateX / 35))})`,
          opacity: Math.min(1, Math.max(0, translateX / 25)),
        }}
      >
        <div
          className={`h-7 w-7 rounded-full flex items-center justify-center transition-colors duration-150 shadow-xs ${
            isTriggered
              ? 'bg-[#3B6FE0] text-white shadow-md ring-2 ring-amber-400'
              : 'bg-amber-100 text-[#3B6FE0] border border-amber-200'
          }`}
        >
          <Reply className="h-3.5 w-3.5" />
        </div>
      </div>

      {/* Message row sliding smoothly rightwards */}
      <div
        style={{
          transform: `translateX(${translateX}px)`,
          transition: isDragging ? 'none' : 'transform 0.25s cubic-bezier(0.175, 0.885, 0.32, 1.275)',
        }}
      >
        {children}
      </div>
    </div>
  )
}

export interface PendingDirectMessage {
  targetUserId: string
  targetName: string
  targetRole?: 'MEMBER' | 'LANDLORD' | 'AGENT' | 'ADMIN'
  listing: MockListing
  /** Deal auto-started for this conversation (Stage 1 negotiation pin). */
  dealId?: string
}

interface ChatViewProps {
  user: AuthedUser | null
  active?: boolean
  onOpenAuth: (mode?: 'login' | 'signup') => void
  onOpenListingDetail?: (listingId: string) => void
  onStartVoiceCall?: (target: CallTarget) => void
  pendingDirectMessage?: PendingDirectMessage | null
  onConsumePendingDirectMessage?: () => void
  onActiveChannelChange?: (channelId: string | null) => void
}

export default function ChatView({
  user,
  active = true,
  onOpenAuth,
  onOpenListingDetail,
  onStartVoiceCall,
  pendingDirectMessage,
  onConsumePendingDirectMessage,
  onActiveChannelChange,
}: ChatViewProps) {
  const [activeTab, setActiveTab] = useState<SocialTab>('world')

  // WhatsApp-style private group chat workspace
  const [privateGroupsOpen, setPrivateGroupsOpen] = useState(false)
  const [groupInitial, setGroupInitial] = useState<{
    groupId: string | null
    inviteToken: string | null
    callId: string | null
    create: boolean
  }>({ groupId: null, inviteToken: null, callId: null, create: false })
  const groupAuthPromptedRef = useRef(false)

  // Deep links: /?group=<id>&groupCall=<callId>, /?groupInvite=<token>
  useEffect(() => {
    if (typeof window === 'undefined') return
    try {
      const url = new URL(window.location.href)
      const invite = (url.searchParams.get('groupInvite') || '').trim()
      const groupId = (url.searchParams.get('group') || '').trim()
      const callId = (url.searchParams.get('groupCall') || '').trim()
      if (invite || groupId) {
        setGroupInitial({
          groupId: groupId || null,
          inviteToken: invite || null,
          callId: groupId && callId ? callId : null,
          create: false,
        })
        setPrivateGroupsOpen(true)
      }
    } catch {}
  }, [])

  useEffect(() => {
    if (
      privateGroupsOpen &&
      !user &&
      (groupInitial.inviteToken || groupInitial.groupId) &&
      !groupAuthPromptedRef.current
    ) {
      groupAuthPromptedRef.current = true
      onOpenAuth('login')
    }
  }, [privateGroupsOpen, user, groupInitial, onOpenAuth])

  const [myGroupChats, setMyGroupChats] = useState<any[]>(() =>
    user?.id ? readLsArray(`mapstar_my_groups_${user.id}`) : []
  )
  const [publicGroupChats, setPublicGroupChats] = useState<any[]>(() =>
    readLsArray('mapstar_public_groups')
  )
  const [joiningPublicGroupId, setJoiningPublicGroupId] = useState<string | null>(null)
  const [groupDirectoryView, setGroupDirectoryView] = useState<'mine' | 'public'>('mine')
  const [publicGroupSearch, setPublicGroupSearch] = useState('')
  const [loadingPublicGroupChats, setLoadingPublicGroupChats] = useState(false)
  const [joiningLegacyGroupId, setJoiningLegacyGroupId] = useState<string | null>(null)
  const publicGroupSearchRef = useRef('')
  const publicGroupFetchSeqRef = useRef(0)

  const fetchPublicGroupChats = useCallback(async (q = '', silent = false) => {
    const seq = ++publicGroupFetchSeqRef.current
    if (!silent) setLoadingPublicGroupChats(true)
    try {
      const search = q.trim() ? `&q=${encodeURIComponent(q.trim())}` : ''
      const res = await fetch(`/api/groups?action=discover-public${search}`, { cache: 'no-store' })
      if (!res.ok) return
      const pubData = await res.json().catch(() => null)
      if (seq !== publicGroupFetchSeqRef.current) return
      if (Array.isArray(pubData?.groups)) {
        setPublicGroupChats((prev) => (sameJson(prev, pubData.groups) ? prev : pubData.groups))
        writeLsValue('mapstar_public_groups', pubData.groups)
      }
    } catch {
    } finally {
      if (seq === publicGroupFetchSeqRef.current) setLoadingPublicGroupChats(false)
    }
  }, [])

  const fetchMyGroupChats = useCallback(async () => {
    if (!user) {
      setMyGroupChats([])
      setPublicGroupChats([])
      return
    }
    try {
      const [mineRes] = await Promise.all([
        fetch('/api/groups', { cache: 'no-store' }),
        fetchPublicGroupChats(publicGroupSearchRef.current, true),
      ])
      if (mineRes.ok) {
        const data = await mineRes.json()
        if (Array.isArray(data?.groups)) {
          setMyGroupChats((prev) => (sameJson(prev, data.groups) ? prev : data.groups))
          writeLsValue(`mapstar_my_groups_${user.id}`, data.groups)
        }
      }
    } catch {}
  }, [user, fetchPublicGroupChats])

  const openPrivateGroupsWorkspace = useCallback(
    (initial: { groupId: string | null; inviteToken: string | null; callId: string | null; create: boolean }) => {
      setGroupInitial(initial)
      setPrivateGroupsOpen(true)
      if (typeof window !== 'undefined' && !window.history.state?.mapstarGroupWorkspace) {
        window.history.pushState(
          { ...(window.history.state || {}), mapstarGroupWorkspace: true },
          '',
          window.location.href
        )
      }
    },
    []
  )

  const closePrivateGroups = useCallback(() => {
    if (typeof window !== 'undefined' && window.history.state?.mapstarGroupWorkspace) {
      window.history.back()
      return
    }
    setPrivateGroupsOpen(false)
    setGroupInitial({ groupId: null, inviteToken: null, callId: null, create: false })
    fetchMyGroupChats()
  }, [fetchMyGroupChats])

  useEffect(() => {
    const onPopState = () => {
      if (typeof window === 'undefined') return
      if (!window.history.state?.mapstarGroupWorkspace) {
        setPrivateGroupsOpen((open) => {
          if (open) {
            setGroupInitial({ groupId: null, inviteToken: null, callId: null, create: false })
            fetchMyGroupChats()
          }
          return false
        })
      }
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [fetchMyGroupChats])

  const consumeGroupInitialParams = useCallback(() => {
    setGroupInitial({ groupId: null, inviteToken: null, callId: null, create: false })
    if (typeof window === 'undefined') return
    try {
      const url = new URL(window.location.href)
      let changed = false
      for (const key of ['groupInvite', 'group', 'groupCall']) {
        if (url.searchParams.has(key)) {
          url.searchParams.delete(key)
          changed = true
        }
      }
      if (changed) {
        const query = url.searchParams.toString()
        window.history.replaceState({}, '', `${url.pathname}${query ? `?${query}` : ''}${url.hash}`)
      }
    } catch {}
  }, [])

  // Real dynamic user groups, channels, and DMs (stored in state and synced with localStorage + Supabase)
  const [groups, setGroups] = useState<UserGroup[]>(() => readLsArray('mapstar_user_groups'))
  const [channels, setChannels] = useState<UserChannel[]>(() => readLsArray('mapstar_user_channels'))
  const [dms, setDms] = useState<UserDM[]>(() => readLsArray('mapstar_user_dms'))

  const joinedLegacyGroupsCount = groups.filter((g) => g.hasJoined).length
  const totalJoinedGroupsCount = myGroupChats.length + joinedLegacyGroupsCount
  const dmUnreadCount = dms.reduce((sum, d) => sum + (d.unreadCount ?? (d.unread ? 1 : 0)), 0)
  const groupUnreadCount = myGroupChats.reduce((sum, g) => sum + Number(g.unreadCount || 0), 0)
  const publicGroupSearchLower = publicGroupSearch.trim().toLowerCase()
  const matchingPublicGroupChats = publicGroupChats.filter((pg) => {
    if (pg.isMember) return false
    if (!publicGroupSearchLower) return true
    return (
      (pg.name || '').toLowerCase().includes(publicGroupSearchLower) ||
      (pg.description || '').toLowerCase().includes(publicGroupSearchLower)
    )
  })
  const matchingLegacyPublicGroups = groups.filter((grp) => {
    if (grp.hasJoined || grp.status === 'BANNED' || grp.status === 'DELETED') return false
    if (!publicGroupSearchLower) return true
    return (
      grp.name.toLowerCase().includes(publicGroupSearchLower) ||
      grp.category.toLowerCase().includes(publicGroupSearchLower) ||
      (grp.desc || '').toLowerCase().includes(publicGroupSearchLower)
    )
  })
  const publicGroupResultCount = matchingPublicGroupChats.length + matchingLegacyPublicGroups.length

  const handleJoinPublicGroupFromList = async (groupId: string) => {
    if (!user) {
      onOpenAuth('login')
      return
    }
    setJoiningPublicGroupId(groupId)
    try {
      const res = await fetch('/api/groups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'join-public', groupId }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast.error(data?.error || 'Could not join group.')
        return
      }
      if (data?.status === 'PENDING') {
        toast.success('Join request sent to group admins.')
      } else {
        toast.success('Joined group.')
        await fetchMyGroupChats()
        openPrivateGroupsWorkspace({ groupId, inviteToken: null, callId: null, create: false })
      }
    } catch {
      toast.error('Network error joining group.')
    } finally {
      setJoiningPublicGroupId(null)
    }
  }

  // Active selections
  const [activeDM, setActiveDM] = useState<UserDM | null>(null)
  const [activeGroup, setActiveGroup] = useState<UserGroup | null>(null)
  const [activeBroadcast, setActiveBroadcast] = useState<UserChannel | null>(null)
  const [currentChannelId, setCurrentChannelId] = useState('')

  // Messages state
  const [messages, setMessages] = useState<ChatMessage[]>([])
  // Latest World Square message (for the Socials list row preview)
  const [worldLastMessage, setWorldLastMessage] = useState<ChatMessage | null>(null)
  const worldPreviewSource =
    currentChannelId === 'world-square' && messages.length > 0 ? messages[messages.length - 1] : worldLastMessage
  const worldPreviewContent = worldPreviewSource?.content.replace(/\[[^\]]*\]/g, '').trim() || ''
  const worldPreviewText = worldPreviewSource
    ? worldPreviewContent
      ? `${worldPreviewSource.senderName}: ${worldPreviewContent}`
      : worldPreviewSource.senderName
    : null
  const [loading, setLoading] = useState(false)
  const [sending, setSending] = useState(false)
  const [input, setInput] = useState('')
  const [selectedLodgeToAttach, setSelectedLodgeToAttach] = useState<MockListing | null>(null)
  const [attachModalOpen, setAttachModalOpen] = useState(false)
  const [searchLodgeQuery, setSearchLodgeQuery] = useState('')
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [showQuickPrompts, setShowQuickPrompts] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')

  // Keep the World Square row preview current with the latest world message.
  useEffect(() => {
    let cancelled = false
    const loadLatestWorldMessage = async () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      try {
        const res = await fetch('/api/chat?channelId=world-square&latest=1')
        if (!res.ok) return
        const data = await res.json()
        const latest: ChatMessage[] = Array.isArray(data.messages) ? data.messages : []
        const clean = latest.filter((m: ChatMessage) => !isHiddenSystemMessage(m.content))
        if (!cancelled && clean.length > 0) {
          const newest = clean[clean.length - 1]
          setWorldLastMessage((prev) =>
            prev && prev.id === newest.id && prev.content === newest.content ? prev : newest
          )
        }
      } catch {}
    }
    loadLatestWorldMessage()
    const timer = setInterval(loadLatestWorldMessage, 30000)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [])

  // Creation dialog states
  const [createGroupOpen, setCreateGroupOpen] = useState(false)
  const [newGroupName, setNewGroupName] = useState('')
  const [newGroupCategory, setNewGroupCategory] = useState('IMSU')
  const [newGroupDesc, setNewGroupDesc] = useState('')

  const [createChannelOpen, setCreateChannelOpen] = useState(false)
  const [newChannelName, setNewChannelName] = useState('')
  const [newChannelBadge, setNewChannelBadge] = useState('0% Fee')
  const [newChannelDesc, setNewChannelDesc] = useState('')

  const [createDMOpen, setCreateDMOpen] = useState(false)
  const [searchUserQuery, setSearchUserQuery] = useState('')
  const [userSearchResults, setUserSearchResults] = useState<any[]>([])
  const [loadingUsers, setLoadingUsers] = useState(false)

  // Social layout & mobile master-detail navigation states
  const [activeChatOpen, setActiveChatOpen] = useState(false)
  const [chatFilter, setChatFilter] = useState<'all' | 'dms' | 'groups' | 'admin_dms' | 'sellers'>('all')
  const [fabOpen, setFabOpen] = useState(false)

  // Dedicated search for public groups in the Groups section.
  useEffect(() => {
    publicGroupSearchRef.current = publicGroupSearch
    if (chatFilter !== 'groups' || groupDirectoryView !== 'public') return
    const q = publicGroupSearch.trim()
    const timer = setTimeout(() => {
      void fetchPublicGroupChats(q, false)
    }, q ? 250 : 0)
    return () => clearTimeout(timer)
  }, [publicGroupSearch, chatFilter, groupDirectoryView, fetchPublicGroupChats])

  const pushChatOpenHistory = useCallback(() => {
    if (
      typeof window !== 'undefined' &&
      window.innerWidth < 768 &&
      !window.history.state?.mapstarChatOpen
    ) {
      window.history.pushState(
        { ...(window.history.state || {}), mapstarChatOpen: true },
        '',
        window.location.href
      )
    }
  }, [])

  const openWorldChat = useCallback(() => {
    setActiveTab('world')
    setActiveDM(null)
    setActiveGroup(null)
    setActiveBroadcast(null)
    setSelectedAdminDM(null)
    setCurrentChannelId('world-square')
    setActiveChatOpen(true)
    pushChatOpenHistory()
  }, [pushChatOpenHistory])

  const openDMChat = useCallback((dm: UserDM) => {
    setActiveTab('dms')
    setActiveDM({ ...dm, unread: false, unreadCount: 0 })
    setDms((prev) =>
      prev.map((d) =>
        d.channelId === dm.channelId ? { ...d, unread: false, unreadCount: 0 } : d
      )
    )
    setActiveGroup(null)
    setActiveBroadcast(null)
    setSelectedAdminDM(null)
    setCurrentChannelId(dm.channelId)
    setActiveChatOpen(true)
    pushChatOpenHistory()
  }, [pushChatOpenHistory])

  useEffect(() => {
    if (!pendingDirectMessage || !user) return
    const { targetUserId, targetName, targetRole, listing, dealId } = pendingDirectMessage
    const channelId = `dm-${[user.id, targetUserId].sort().join('__')}`
    const dmObj: UserDM = {
      id: channelId,
      channelId,
      otherUserId: targetUserId,
      name: targetName,
      role: (targetRole || (listing.category === 'CARS' ? 'MEMBER' : 'AGENT')) as any,
      verified: false,
      listingTitle: listing.title,
      listingId: listing.id,
      dealId,
      lastMessage: `Inquiry about: ${listing.title}`,
      lastTime: 'Just now',
    }
    setDms((prev) => (prev.some((d) => d.channelId === channelId) ? prev : [dmObj, ...prev]))
    openDMChat(dmObj)
    setSelectedLodgeToAttach(listing)
    onConsumePendingDirectMessage?.()
  }, [pendingDirectMessage, user, openDMChat, onConsumePendingDirectMessage])

  const openGroupChat = useCallback((grp: UserGroup) => {
    setActiveTab('groups')
    setActiveGroup(grp)
    setActiveDM(null)
    setActiveBroadcast(null)
    setSelectedAdminDM(null)
    setCurrentChannelId(grp.id)
    setActiveChatOpen(true)
    pushChatOpenHistory()
  }, [pushChatOpenHistory])

  const handleJoinLegacyPublicGroupFromList = async (grp: UserGroup) => {
    if (!user) {
      onOpenAuth('login')
      return
    }
    setJoiningLegacyGroupId(grp.id)
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'join', channelId: grp.id, userId: user.id }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast.error(data.error || 'Failed to join group')
        return
      }
      toast.success(`Joined ${grp.name}!`)
      const joinedGroup = { ...grp, hasJoined: true, membersCount: grp.membersCount + 1 }
      setGroups((prev) => prev.map((g) => (g.id === grp.id ? joinedGroup : g)))
      try {
        const joined = JSON.parse(localStorage.getItem('mapstar_joined_groups') || '[]')
        if (!joined.includes(grp.id)) {
          joined.push(grp.id)
          localStorage.setItem('mapstar_joined_groups', JSON.stringify(joined))
        }
      } catch {}
      openGroupChat(joinedGroup)
    } catch {
      toast.error('Failed to join group')
    } finally {
      setJoiningLegacyGroupId(null)
    }
  }

  const openChannelChat = useCallback((chan: UserChannel) => {
    setActiveTab('channels')
    setActiveBroadcast(chan)
    setActiveDM(null)
    setActiveGroup(null)
    setSelectedAdminDM(null)
    setCurrentChannelId(chan.id)
    setActiveChatOpen(true)
    pushChatOpenHistory()
  }, [pushChatOpenHistory])

  const openAdminDMChat = useCallback((dm: any) => {
    setActiveTab('admin_dms')
    setSelectedAdminDM(dm)
    setActiveDM(null)
    setActiveGroup(null)
    setActiveBroadcast(null)
    setCurrentChannelId(dm.channelId)
    setActiveChatOpen(true)
    pushChatOpenHistory()
  }, [pushChatOpenHistory])

  const handleBackToList = useCallback(() => {
    if (
      typeof window !== 'undefined' &&
      window.innerWidth < 768 &&
      window.history.state?.mapstarChatOpen
    ) {
      window.history.back()
      return
    }
    setActiveChatOpen(false)
  }, [])

  useEffect(() => {
    const onPopState = () => {
      if (
        typeof window !== 'undefined' &&
        window.innerWidth < 768 &&
        !window.history.state?.mapstarChatOpen
      ) {
        setActiveChatOpen(false)
      }
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  // Star Power / Admin cleanup modal state
  const [starPowerCleanOpen, setStarPowerCleanOpen] = useState(false)
  const [purging, setPurging] = useState(false)
  // Appeal & Moderation states
  const [appealModalOpen, setAppealModalOpen] = useState(false)
  const [appealExplanation, setAppealExplanation] = useState('')
  const [appealPhone, setAppealPhone] = useState('')
  const [appealEmail, setAppealEmail] = useState('')
  const [submittingAppeal, setSubmittingAppeal] = useState(false)
  const [activeChannelAppeals, setActiveChannelAppeals] = useState<AppealRecord[]>([])
  const [accountAppealModalOpen, setAccountAppealModalOpen] = useState(false)

  const [adminModModalOpen, setAdminModModalOpen] = useState(false)
  const [adminModStatus, setAdminModStatus] = useState<'ACTIVE' | 'SUSPENDED' | 'BANNED' | 'DELETED'>('SUSPENDED')
  const [adminModReason, setAdminModReason] = useState('')
  const [adminModerating, setAdminModerating] = useState(false)

  // Message Replying state (Feature 6)
  const [replyingToMessage, setReplyingToMessage] = useState<{ id: string; senderName: string; text: string } | null>(null)
  const [dmReceipt, setDmReceipt] = useState<{ peerDeliveredAt: string | null; peerReadAt: string | null } | null>(null)

  // In-App Voice Calling state (Feature 5)
  const [activeCallTarget, setActiveCallTarget] = useState<CallTarget | null>(null)

  // Channel Reporting modal state (Feature 3)
  const [reportModalOpen, setReportModalOpen] = useState(false)
  const [reportReason, setReportReason] = useState('Spam or unauthorized advertising')
  const [reportDetails, setReportDetails] = useState('')
  const [submittingReport, setSubmittingReport] = useState(false)

  // Notification mute state (Feature 4)
  const [isMuted, setIsMuted] = useState(false)


  const messagesEndRef = useRef<HTMLDivElement>(null)
  const messagesContainerRef = useRef<HTMLDivElement>(null)
  const messageInputRef = useRef<HTMLInputElement>(null)
  const knownMessageIdsRef = useRef<Set<string>>(new Set())
  // Guards against a slow fetch for the previous channel overwriting the new one.
  const fetchSeqRef = useRef(0)
  const currentChannelIdRef = useRef(currentChannelId)
  useEffect(() => {
    currentChannelIdRef.current = currentChannelId
  }, [currentChannelId])
  const isInitialLoadRef = useRef(true)
  const isAtBottomRef = useRef(true)
  const prevMessagesLengthRef = useRef(0)
  const [showScrollBottomBtn, setShowScrollBottomBtn] = useState(false)
  const [unreadCountBelow, setUnreadCountBelow] = useState(0)

  // WhatsApp User Profile Modal state
  const [userProfileModalOpen, setUserProfileModalOpen] = useState(false)
  const [selectedUserProfile, setSelectedUserProfile] = useState<UserProfileData | null>(null)
  const [loadingProfile, setLoadingProfile] = useState(false)

  // Admin DM Surveillance state (Socials section for Mapstar Admin only)
  const [adminDMs, setAdminDMs] = useState<any[]>([])
  const [loadingAdminDMs, setLoadingAdminDMs] = useState(false)
  const [adminDMSearchQuery, setAdminDMSearchQuery] = useState('')
  const [selectedAdminDM, setSelectedAdminDM] = useState<any | null>(null)
  const [sellerThreads, setSellerThreads] = useState<any[]>([])
  const [loadingSellers, setLoadingSellers] = useState(false)
  const [adminRepliesEnabled, setAdminRepliesEnabled] = useState(false)
  const [togglingAdminReplies, setTogglingAdminReplies] = useState(false)

  // Admin broadcast composer + landlord/agent directory
  const [broadcastOpen, setBroadcastOpen] = useState(false)
  const [broadcastMessageText, setBroadcastMessageText] = useState('')
  const [broadcastAudience, setBroadcastAudience] = useState<'ALL' | 'MEMBER' | 'LANDLORD' | 'AGENT'>('ALL')
  const [broadcasting, setBroadcasting] = useState(false)
  const [adminListers, setAdminListers] = useState<any[]>([])
  const [loadingAdminListers, setLoadingAdminListers] = useState(false)
  const [adminListerQuery, setAdminListerQuery] = useState('')

  // Live listings available to attach inside a chat
  const [availableLodges, setAvailableLodges] = useState<MockListing[]>([])
  const [loadingLodges, setLoadingLodges] = useState(false)

  // Instant scroll position state on channel switch (no visual jump from top)
  const [isChatReady, setIsChatReady] = useState(false)
  const isChannelSwitchingRef = useRef(true)
  // Messages that were just sent but are not yet confirmed by a server fetch.
  // Poll responses that left before the insert are stale; keeping these here
  // prevents a just-sent bubble from vanishing until the next poll.
  const pendingMessagesRef = useRef<Map<string, ChatMessage>>(new Map())

  // Scroll to bottom smoothly or instantly (defaults to instant auto to prevent visible scrolling from top)
  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'auto') => {
    const el = messagesContainerRef.current
    if (!el) return
    if (behavior === 'smooth') {
      el.scrollTo({
        top: el.scrollHeight,
        behavior: 'smooth',
      })
    } else {
      el.scrollTop = el.scrollHeight
    }
  }, [])

  // Detect user scroll position to keep position pinned where user left it
  const handleScroll = useCallback(() => {
    const el = messagesContainerRef.current
    if (!el) return
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight
    const isBottom = distanceFromBottom <= 80
    isAtBottomRef.current = isBottom
    setShowScrollBottomBtn(!isBottom)
    if (isBottom) {
      setUnreadCountBelow(0)
    }
  }, [])

  // User taps down arrow button to return to latest messages
  const handleScrollToLatest = useCallback(() => {
    scrollToBottom('smooth')
    isAtBottomRef.current = true
    setShowScrollBottomBtn(false)
    setUnreadCountBelow(0)
  }, [scrollToBottom])
  const isAdmin = user?.role === 'ADMIN'

  // WhatsApp-Style Swipe-to-Reply handler
  const handleSwipeReply = useCallback((msg: ChatMessage, cleanText: string) => {
    const isChannelRestricted =
      activeTab === 'channels' &&
      activeBroadcast &&
      (!user ||
        (user.role !== 'ADMIN' &&
          activeBroadcast.creatorId !== user.id &&
          activeBroadcast.createdBy !== user.fullName &&
          activeBroadcast.createdBy !== user.email))

    if (isChannelRestricted) {
      toast.info('Broadcast Channel: Only the channel creator can send messages or replies.')
      return
    }

    setReplyingToMessage({ id: msg.id, senderName: msg.senderName, text: cleanText })
    setTimeout(() => {
      messageInputRef.current?.focus()
    }, 50)
    toast.success(`Replying to ${msg.senderName}`, { duration: 1500 })
  }, [activeTab, activeBroadcast, user])

  // Fetch real users registered on Mapstar to start direct messages
  const fetchUsers = useCallback(async (q: string = '') => {
    setLoadingUsers(true)
    try {
      const res = await fetch(`/api/chat?action=search-users&q=${encodeURIComponent(q)}`)
      if (res.ok) {
        const data = await res.json()
        const users = Array.isArray(data.users) ? data.users : []
        // Only Admin can start a direct message with a Mapstar admin.
        setUserSearchResults(
          user && user.role !== 'ADMIN' ? users.filter((u: any) => u.role !== 'ADMIN') : users
        )
      }
    } catch (err) {
      console.warn('Failed to search users:', err)
    } finally {
      setLoadingUsers(false)
    }
  }, [user?.role])

  // Load live listings so the attach-lodge picker shares the same catalogue as
  // the rest of the app (and tapping an attachment opens the real listing).
  const fetchAvailableLodges = useCallback(async () => {
    setLoadingLodges(true)
    try {
      const res = await fetch('/api/listings', { cache: 'no-store' })
      if (res.ok) {
        const data = await res.json()
        if (Array.isArray(data.listings) && data.listings.length > 0) {
          setAvailableLodges(data.listings)
          return
        }
      }
      // Development/offline fallback: keep the picker usable with demo data.
      setAvailableLodges((prev) => (prev.length > 0 ? prev : MOCK_LISTINGS))
    } catch {
      setAvailableLodges((prev) => (prev.length > 0 ? prev : MOCK_LISTINGS))
    } finally {
      setLoadingLodges(false)
    }
  }, [])

  useEffect(() => {
    fetchAvailableLodges()
  }, [fetchAvailableLodges])

  // Track peers with ongoing deals so Socials DM cards show a Deal (Handshake) badge + subtle green highlight
  const [ongoingDealPeerIds, setOngoingDealPeerIds] = useState<Set<string>>(() => new Set())
  const fetchOngoingDeals = useCallback(async () => {
    if (!user) {
      setOngoingDealPeerIds(new Set())
      return
    }
    try {
      const res = await fetch('/api/deals')
      if (!res.ok) return
      const data = await res.json()
      const peers = new Set<string>()
      for (const d of data.deals || []) {
        if (d.status === 'CANCELLED' || d.status === 'DEAL_COMPLETED') continue
        if (d.buyerId === user.id && d.sellerId) peers.add(d.sellerId)
        if (d.sellerId === user.id && d.buyerId) peers.add(d.buyerId)
      }
      setOngoingDealPeerIds((prev) => {
        if (prev.size === peers.size) {
          let same = true
          for (const id of peers) {
            if (!prev.has(id)) {
              same = false
              break
            }
          }
          if (same) return prev
        }
        return peers
      })
    } catch {}
  }, [user])

  useEffect(() => {
    if (!user) {
      setOngoingDealPeerIds((prev) => (prev.size === 0 ? prev : new Set()))
      return
    }
    fetchOngoingDeals()
    const onDealCreated = () => {
      fetchOngoingDeals()
    }
    window.addEventListener('mapstar:deal-created', onDealCreated)
    return () => window.removeEventListener('mapstar:deal-created', onDealCreated)
  }, [user, fetchOngoingDeals])

  // Fetch user's real DMs from Supabase PostgreSQL
  const fetchMyDMs = useCallback(async () => {
    if (!user) return
    try {
      const res = await fetch(`/api/chat?action=my-dms&userId=${encodeURIComponent(user.id)}`)
      if (res.ok) {
        const data = await res.json()
        if (data.dms && Array.isArray(data.dms)) {
          setDms((prev) => {
            const prevByChannel = new Map(prev.map((d) => [d.channelId, d as UserDM]))
            const map = new Map<string, UserDM>()
            data.dms.forEach((d: any) => {
              const existing = prevByChannel.get(d.channelId)
              const count =
                typeof d.unreadCount === 'number' ? d.unreadCount : d.unread ? 1 : 0
              map.set(d.channelId, {
                id: d.channelId,
                name: d.name,
                role: d.role,
                channelId: d.channelId,
                otherUserId: d.otherUserId,
                phone: d.phone,
                verified: d.verified,
                avatarUrl: d.avatarUrl,
                unread: count > 0,
                unreadCount: count,
                lastMessageFromMe: Boolean(d.lastMessageFromMe),
                lastMessageStatus: d.lastMessageStatus,
                lastMessage: d.lastMessage,
                lastTime: d.lastTime ? new Date(d.lastTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Active',
                listingId: d.listingId ?? existing?.listingId,
                listingTitle: d.listingTitle ?? existing?.listingTitle,
              })
            })
            prev.forEach((d) => {
              if (!map.has(d.channelId)) map.set(d.channelId, d)
            })
            const next = Array.from(map.values())
            return sameJson(prev, next) ? prev : next
          })
        }
      }
    } catch (err) {
      console.warn('Failed to fetch my DMs:', err)
    }
  }, [user])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const dmUnread = dms.reduce((sum, d) => sum + (d.unreadCount ?? (d.unread ? 1 : 0)), 0)
    const grpUnread = myGroupChats.reduce((sum, g) => sum + Number(g.unreadCount || 0), 0)
    window.dispatchEvent(
      new CustomEvent('mapstar:unread-changed', {
        detail: { unreadCount: dmUnread + grpUnread },
      })
    )
  }, [dms, myGroupChats])

  // Fetch public groups and channels from Supabase
  const fetchPublicChannels = useCallback(async () => {
    try {
      const userIdParam = user?.id ? `&userId=${encodeURIComponent(user.id)}` : ''
      const res = await fetch(`/api/chat?action=channels${userIdParam}`)
      if (res.ok) {
        const data = await res.json()
        if (data.channels && Array.isArray(data.channels)) {
          let localJoined = new Set<string>()
          try {
            const stored = JSON.parse(localStorage.getItem('mapstar_joined_groups') || '[]')
            if (Array.isArray(stored)) localJoined = new Set(stored)
          } catch {}

          const remoteGroups: UserGroup[] = []
          const remoteChannels: UserChannel[] = []
          data.channels.forEach((item: any) => {
            if (item.type === 'group') {
              const joined = Boolean(
                item.hasJoined ||
                localJoined.has(item.id) ||
                (user && item.creatorId === user.id)
              )
              remoteGroups.push({
                id: item.id,
                name: item.name,
                category: item.category || 'General',
                desc: item.desc || 'Public community group',
                createdBy: item.creatorName,
                creatorId: item.creatorId,
                createdAt: item.createdAt,
                membersCount: item.membersCount || 1,
                status: item.status || 'ACTIVE',
                moderationReason: item.moderationReason,
                moderatedAt: item.moderatedAt,
                hasJoined: joined,
              })
            } else if (item.type === 'channel') {
              remoteChannels.push({
                id: item.id,
                name: item.name,
                badgeText: item.badgeText || 'BROADCAST',
                desc: item.desc || 'Official broadcast channel',
                createdBy: item.creatorName,
                creatorId: item.creatorId,
                createdAt: item.createdAt,
                subscribers: item.subscribers || `${item.membersCount || 1} subscribers`,
                status: item.status || 'ACTIVE',
                moderationReason: item.moderationReason,
                moderatedAt: item.moderatedAt,
                hasSubscribed: Boolean(item.hasSubscribed || (user && item.creatorId === user.id)),
              })
            }
          })
          if (remoteGroups.length > 0) {
            setGroups((prev) => (sameJson(prev, remoteGroups) ? prev : remoteGroups))
          }
          if (remoteChannels.length > 0) {
            setChannels((prev) => (sameJson(prev, remoteChannels) ? prev : remoteChannels))
          }

          // Live sync active group status without needing page refresh
          setActiveGroup((prev) => {
            if (!prev) return null
            const match = remoteGroups.find((g) => g.id === prev.id)
            if (match) {
              if (prev.status !== match.status || prev.moderationReason !== match.moderationReason) {
                if (match.status === 'BANNED') {
                  toast.error(`⚠️ Group Banned: "${match.name}" was permanently banned by Trust & Safety.`)
                } else if (match.status === 'SUSPENDED') {
                  toast.error(`⚠️ Group Suspended: "${match.name}" has been suspended by Trust & Safety.`)
                } else if (prev.status !== 'ACTIVE' && match.status === 'ACTIVE') {
                  toast.success(`🎉 Group Reinstated: "${match.name}" is now active!`)
                }
              }
              const next = { ...prev, ...match }
              return sameShallowRecord(prev, next) ? prev : next
            }
            return prev
          })

          // Live sync active broadcast channel status without needing page refresh
          setActiveBroadcast((prev) => {
            if (!prev) return null
            const match = remoteChannels.find((c) => c.id === prev.id)
            if (match) {
              if (prev.status !== match.status || prev.moderationReason !== match.moderationReason) {
                if (match.status === 'BANNED') {
                  toast.error(`⚠️ Channel Banned: "${match.name}" was permanently banned by Trust & Safety.`)
                } else if (match.status === 'SUSPENDED') {
                  toast.error(`⚠️ Channel Suspended: "${match.name}" has been suspended by Trust & Safety.`)
                } else if (prev.status !== 'ACTIVE' && match.status === 'ACTIVE') {
                  toast.success(`🎉 Channel Reinstated: "${match.name}" broadcasting restored!`)
                }
              }
              const next = { ...prev, ...match }
              return sameShallowRecord(prev, next) ? prev : next
            }
            return prev
          })
        }
      }
    } catch (err) {
      console.warn('Failed to fetch public channels:', err)
    }
  }, [user])

  // Admin: Fetch all platform DMs for surveillance and oversight
  const fetchAdminDMs = useCallback(async () => {
    if (!isAdmin) return
    setLoadingAdminDMs(true)
    try {
      const res = await fetch('/api/chat?action=dms')
      if (res.ok) {
        const data = await res.json()
        if (data.dms && Array.isArray(data.dms)) {
          setAdminDMs((prev) => (sameJson(prev, data.dms) ? prev : data.dms))
        }
      }
    } catch (e) {
      console.warn('Failed to fetch admin DMs:', e)
    } finally {
      setLoadingAdminDMs(false)
    }
  }, [isAdmin])

  const fetchSellerThreads = useCallback(async () => {
    if (!isAdmin) return
    setLoadingSellers(true)
    try {
      const res = await fetch('/api/chat?action=agent-chats')
      if (res.ok) {
        const data = await res.json()
        setSellerThreads(data.threads || [])
      }
    } catch (e) {
      console.warn('Failed to fetch seller chats:', e)
    } finally {
      setLoadingSellers(false)
    }
  }, [isAdmin])

  function openSellerThread(t: any) {
    openDMChat({
      id: t.channelId,
      channelId: t.channelId,
      otherUserId: t.userId,
      name: t.user?.fullName || t.user?.email || 'Seller',
      role: (t.user?.role as any) || 'AGENT',
      verified: false,
      lastMessage: t.lastMessage,
      lastTime: t.lastTime
        ? new Date(t.lastTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        : undefined,
    } as any)
  }

  function openSellerThreadDirect(target: { userId: string; name?: string; email?: string }) {
    openDMChat({
      id: `agent_support_${target.userId}`,
      channelId: `agent_support_${target.userId}`,
      otherUserId: target.userId,
      name: target.name || target.email || 'Seller',
      role: 'AGENT' as any,
      verified: false,
    } as any)
  }

  // Deep link from Star Power → Applications chat icon: open the seller DM
  // under the Sellers chat filter.
  useEffect(() => {
    if (!isAdmin) return
    let target: any = null
    try {
      const raw = localStorage.getItem('mapstar_pending_seller_chat')
      if (raw) {
        target = JSON.parse(raw)
        localStorage.removeItem('mapstar_pending_seller_chat')
      }
    } catch {}
    if (!target?.userId) return
    setChatFilter('sellers')
    fetchSellerThreads()
    openSellerThreadDirect(target)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin])

  // Whether this user may reply in the current admin DM (admin-controlled).
  useEffect(() => {
    if (!currentChannelId?.startsWith('dm-')) {
      setAdminRepliesEnabled(false)
      return
    }
    let cancelled = false
    fetch(
      `/api/chat?action=admin-reply-settings&channelId=${encodeURIComponent(currentChannelId)}`
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled) setAdminRepliesEnabled(d?.repliesEnabled === true)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [currentChannelId])

  async function handleToggleAdminReplies() {
    if (!currentChannelId?.startsWith('dm-') || togglingAdminReplies) return
    const next = !adminRepliesEnabled
    setTogglingAdminReplies(true)
    try {
      const res = await fetch('/api/admin/api-management', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'set-admin-reply-enabled',
          channelId: currentChannelId,
          enabled: next,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Failed to update reply setting')
      setAdminRepliesEnabled(next)
      toast.success(
        next
          ? 'The user can now reply in this admin DM.'
          : 'User replies disabled for this admin DM.'
      )
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update reply setting')
    } finally {
      setTogglingAdminReplies(false)
    }
  }

  // Initial load: Fetch public channels, prompt notification permissions, register service worker and user DMs
  useEffect(() => {
    fetchPublicChannels()
    registerServiceWorker().catch(() => {})
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
      // Permission alone delivers nothing outside the app: once granted, the
      // device must also create + save a Web Push subscription server-side.
      requestNotificationPermission()
        .then((perm) => {
          if (perm === 'granted' && user) {
            subscribeUserToPush(user.id).catch(() => {})
          }
        })
        .catch(() => {})
    }
    if (user) {
      fetchMyDMs()
      fetchMyGroupChats()
    }
  }, [fetchPublicChannels, fetchMyDMs, fetchMyGroupChats, user])

  // Background directory refresh: realtime pokes handle instant updates, this
  // is a visibility-aware safety net. Never run while the private group
  // workspace is covering Socials (it has its own realtime sync).
  const directorySyncInFlightRef = useRef(false)
  const runDirectorySync = useCallback(async () => {
    if (!active || privateGroupsOpen) return
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
    if (directorySyncInFlightRef.current) return
    directorySyncInFlightRef.current = true
    try {
      await Promise.allSettled([
        fetchPublicChannels(),
        user ? fetchMyDMs() : Promise.resolve(),
        user ? fetchMyGroupChats() : Promise.resolve(),
        isAdmin && activeTab === 'admin_dms' ? fetchAdminDMs() : Promise.resolve(),
      ])
    } finally {
      directorySyncInFlightRef.current = false
    }
  }, [
    active,
    privateGroupsOpen,
    user,
    isAdmin,
    activeTab,
    fetchPublicChannels,
    fetchMyDMs,
    fetchMyGroupChats,
    fetchAdminDMs,
  ])

  useEffect(() => {
    if (!active || privateGroupsOpen) return
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      runDirectorySync()
    }, 20000)
    const onVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') runDirectorySync()
    }
    window.addEventListener('focus', onVisible)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener(GLOBAL_REFRESH_EVENT, onVisible)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', onVisible)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener(GLOBAL_REFRESH_EVENT, onVisible)
    }
  }, [active, privateGroupsOpen, runDirectorySync])

  // Sync mute state when conversation changes
  useEffect(() => {
    if (currentChannelId) {
      setIsMuted(isThreadMuted(currentChannelId))
    }
  }, [currentChannelId])

  // Refresh data when switching tabs
  useEffect(() => {
    if (activeTab === 'dms' && user) {
      fetchMyDMs()
    } else if (activeTab === 'groups' || activeTab === 'channels') {
      fetchPublicChannels()
    }
  }, [activeTab, user, fetchMyDMs, fetchPublicChannels])

  // Persist created groups to localStorage
  useEffect(() => {
    if (groups.length > 0) {
      localStorage.setItem('mapstar_user_groups', JSON.stringify(groups))
    }
  }, [groups])

  // Persist created channels to localStorage
  useEffect(() => {
    if (channels.length > 0) {
      localStorage.setItem('mapstar_user_channels', JSON.stringify(channels))
    }
  }, [channels])

  // Persist created DMs to localStorage
  useEffect(() => {
    if (dms.length > 0) {
      localStorage.setItem('mapstar_user_dms', JSON.stringify(dms))
    }
  }, [dms])

  // Membership actions: Join Group
  async function handleJoinGroup() {
    if (!user) {
      onOpenAuth('login')
      return
    }
    if (!activeGroup) return
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'join', channelId: activeGroup.id, userId: user.id }),
      })
      if (res.ok) {
        toast.success(`Joined ${activeGroup.name}!`)
        setActiveGroup((prev) => prev ? { ...prev, hasJoined: true, membersCount: prev.membersCount + 1 } : null)
        setGroups((prev) => prev.map((g) => g.id === activeGroup.id ? { ...g, hasJoined: true, membersCount: g.membersCount + 1 } : g))
        try {
          const joined = JSON.parse(localStorage.getItem('mapstar_joined_groups') || '[]')
          if (!joined.includes(activeGroup.id)) {
            joined.push(activeGroup.id)
            localStorage.setItem('mapstar_joined_groups', JSON.stringify(joined))
          }
        } catch {}
      } else {
        const data = await res.json().catch(() => ({}))
        toast.error(data.error || 'Failed to join group')
      }
    } catch {
      toast.error('Failed to join group')
    }
  }

  // Membership actions: Leave Group
  async function handleLeaveGroup() {
    if (!user || !activeGroup) return
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'leave', channelId: activeGroup.id, userId: user.id }),
      })
      if (res.ok) {
        toast.success(`Left ${activeGroup.name}`)
        setActiveGroup((prev) => prev ? { ...prev, hasJoined: false, membersCount: Math.max(1, prev.membersCount - 1) } : null)
        setGroups((prev) => prev.map((g) => g.id === activeGroup.id ? { ...g, hasJoined: false, membersCount: Math.max(1, g.membersCount - 1) } : g))
        try {
          const joined = JSON.parse(localStorage.getItem('mapstar_joined_groups') || '[]')
          const filtered = joined.filter((id: string) => id !== activeGroup.id)
          localStorage.setItem('mapstar_joined_groups', JSON.stringify(filtered))
        } catch {}
      } else {
        const data = await res.json().catch(() => ({}))
        toast.error(data.error || 'Failed to leave group')
      }
    } catch {
      toast.error('Failed to leave group')
    }
  }

  // Subscription action: Subscribe or Unsubscribe from Broadcast Channel
  async function handleToggleSubscribeChannel() {
    if (!user) {
      onOpenAuth('login')
      return
    }
    if (!activeBroadcast) return
    const isSubscribed = Boolean(activeBroadcast.hasSubscribed)
    const action = isSubscribed ? 'leave' : 'join'
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, channelId: activeBroadcast.id, userId: user.id }),
      })
      if (res.ok) {
        toast.success(isSubscribed ? `Unsubscribed from ${activeBroadcast.name}` : `Subscribed to ${activeBroadcast.name}!`)
        setActiveBroadcast((prev) => prev ? { ...prev, hasSubscribed: !isSubscribed } : null)
        setChannels((prev) => prev.map((c) => c.id === activeBroadcast.id ? { ...c, hasSubscribed: !isSubscribed } : c))
      } else {
        const data = await res.json().catch(() => ({}))
        toast.error(data.error || 'Failed to update channel subscription')
      }
    } catch {
      toast.error('Failed to update channel subscription')
    }
  }

  const fetchChannelAppeals = useCallback(async (channelId: string) => {
    try {
      const res = await fetch(`/api/chat?action=appeals&channelId=${encodeURIComponent(channelId)}`, {
        cache: 'no-store',
      })
      if (res.ok) {
        const data = await res.json()
        setActiveChannelAppeals(data.appeals || [])
      }
    } catch {}
  }, [])

  useEffect(() => {
    const sanctionedTarget =
      (activeTab === 'groups' && activeGroup && (activeGroup.status === 'SUSPENDED' || activeGroup.status === 'BANNED'))
        ? activeGroup.id
        : (activeTab === 'channels' && activeBroadcast && (activeBroadcast.status === 'SUSPENDED' || activeBroadcast.status === 'BANNED'))
        ? activeBroadcast.id
        : null

    if (!sanctionedTarget) {
      setActiveChannelAppeals([])
      return
    }

    fetchChannelAppeals(sanctionedTarget)
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      fetchChannelAppeals(sanctionedTarget)
    }, 6000)
    return () => clearInterval(timer)
  }, [activeTab, activeGroup?.id, activeGroup?.status, activeBroadcast?.id, activeBroadcast?.status, fetchChannelAppeals])

  // Owner action: Submit appeal for banned or suspended group / channel
  async function handleSubmitAppeal(e: React.FormEvent) {
    e.preventDefault()
    const target = activeGroup || activeBroadcast
    if (!target || !appealExplanation.trim()) {
      toast.error('Please enter an explanation for your appeal.')
      return
    }
    setSubmittingAppeal(true)
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'submit-appeal',
          appealType: 'CHANNEL',
          channelId: target.id,
          channelName: target.name,
          channelType: activeGroup ? 'group' : 'channel',
          explanation: appealExplanation.trim(),
          contactPhone: appealPhone.trim(),
          contactEmail: appealEmail.trim(),
          sanctionType: target.status || 'SUSPENDED',
          sanctionReason: target.moderationReason || 'Policy review',
        }),
      })
      const data = await res.json()
      if (res.ok && data.success) {
        toast.success('Appeal submitted successfully to the Admin Review Board!')
        setAppealModalOpen(false)
        setAppealExplanation('')
        fetchChannelAppeals(target.id)
      } else {
        toast.error(data.error || 'Failed to submit appeal')
      }
    } catch (err: any) {
      toast.error('Error submitting appeal: ' + err.message)
    } finally {
      setSubmittingAppeal(false)
    }
  }

  // Admin action: Ban, Suspend, Reinstate, or Delete group
  async function handleAdminModerate(targetStatus: 'ACTIVE' | 'SUSPENDED' | 'BANNED' | 'DELETED') {
    const targetId = activeGroup?.id || activeBroadcast?.id
    if (!targetId) return
    setAdminModerating(true)
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'moderate-channel',
          channelId: targetId,
          status: targetStatus,
          reason: adminModReason.trim() || 'Trust & Safety enforcement',
        }),
      })
      const data = await res.json()
      if (res.ok && data.success) {
        toast.success(`Group set to ${targetStatus}`)
        setAdminModModalOpen(false)
        fetchPublicChannels()
        if (activeGroup) {
          setActiveGroup((prev) => prev ? { ...prev, status: targetStatus, moderationReason: adminModReason } : null)
        }
        if (activeBroadcast) {
          setActiveBroadcast((prev) => prev ? { ...prev, status: targetStatus, moderationReason: adminModReason } : null)
        }
      } else {
        toast.error(data.error || 'Failed to moderate channel')
      }
    } catch (err: any) {
      toast.error('Error moderating channel: ' + err.message)
    } finally {
      setAdminModerating(false)
    }
  }

  // Synchronize current channel ID according to the actively opened view.
  // When no chat is open (e.g. just entering Socials), keep no channel selected.
  useEffect(() => {
    if (!activeChatOpen) {
      setCurrentChannelId('')
    } else if (activeTab === 'world') {
      setCurrentChannelId('world-square')
    } else if (activeTab === 'dms') {
      setCurrentChannelId(activeDM?.channelId || '')
    } else if (activeTab === 'groups') {
      setCurrentChannelId(activeGroup?.id || '')
    } else if (activeTab === 'channels') {
      setCurrentChannelId(activeBroadcast?.id || '')
    }
  }, [activeChatOpen, activeTab, activeDM, activeGroup, activeBroadcast])

  // Let the global notification manager suppress duplicate popups while the
  // user is already looking at that exact conversation.
  useEffect(() => {
    onActiveChannelChange?.(activeChatOpen && currentChannelId ? currentChannelId : null)
    return () => {
      onActiveChannelChange?.(null)
    }
  }, [activeChatOpen, currentChannelId, onActiveChannelChange])

  // Helper to live sync active group / channel status from server channelMeta without requiring manual refresh
  const syncActiveModerationStatus = useCallback((channelId: string, meta: any) => {
    if (!meta || !meta.status) return
    setActiveGroup((prev) => {
      if (prev && prev.id === channelId) {
        if (prev.status !== meta.status || prev.moderationReason !== meta.reason) {
          if (meta.status === 'BANNED') {
            toast.error(`⚠️ Group Banned: This group was permanently banned by Trust & Safety.`)
          } else if (meta.status === 'SUSPENDED') {
            toast.error(`⚠️ Group Suspended: This group has been suspended by Trust & Safety.`)
          } else if (prev.status !== 'ACTIVE' && meta.status === 'ACTIVE') {
            toast.success(`🎉 Group Reinstated: Normal access and messaging have been restored!`)
          }
          return { ...prev, status: meta.status, moderationReason: meta.reason, suspendedUntil: meta.suspendedUntil }
        }
      }
      return prev
    })
    setActiveBroadcast((prev) => {
      if (prev && prev.id === channelId) {
        if (prev.status !== meta.status || prev.moderationReason !== meta.reason) {
          if (meta.status === 'BANNED') {
            toast.error(`⚠️ Channel Banned: This channel was permanently banned by Trust & Safety.`)
          } else if (meta.status === 'SUSPENDED') {
            toast.error(`⚠️ Channel Suspended: This channel has been suspended by Trust & Safety.`)
          } else if (prev.status !== 'ACTIVE' && meta.status === 'ACTIVE') {
            toast.success(`🎉 Channel Reinstated: Normal broadcasting has been restored!`)
          }
          return { ...prev, status: meta.status, moderationReason: meta.reason, suspendedUntil: meta.suspendedUntil }
        }
      }
      return prev
    })
  }, [])

  // Merge server messages with optimistic sends that a response cannot include
  // yet (in-flight POST or a poll that left before the insert landed). Without
  // this, the feed briefly drops your own message right after sending it.
  function mergeWithPending(serverMessages: ChatMessage[], channelId: string): ChatMessage[] {
    const pending = pendingMessagesRef.current
    const serverIds = new Set(serverMessages.map((m) => m.id))
    const merged = [...serverMessages]

    for (const [id, msg] of Array.from(pending.entries())) {
      if (msg.channelId !== channelId) {
        pending.delete(id)
        continue
      }
      if (serverIds.has(id)) {
        pending.delete(id)
        continue
      }
      // Give the write a minute to become visible, then stop shadowing the server.
      if (Date.now() - new Date(msg.createdAt).getTime() > 60_000) {
        pending.delete(id)
        continue
      }
      merged.push(msg)
    }

    merged.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
    return merged
  }

  // Fetch messages from Supabase via /api/chat
  async function fetchMessages(channelId: string, showToast = false, silent = false) {
    if (!channelId) {
      setMessages([])
      return
    }
    const fetchSeq = ++fetchSeqRef.current
    try {
      if (!silent) setLoading(true)
      const userIdParam = user?.id ? `&userId=${encodeURIComponent(user.id)}` : ''
      const res = await fetch(`/api/chat?channelId=${encodeURIComponent(channelId)}${userIdParam}`)
      // A newer fetch (channel switch) superseded this one — drop the result
      // so the previous chat's messages never repaint over the new chat.
      if (fetchSeq !== fetchSeqRef.current) return
      if (res.status === 401) {
        window.dispatchEvent(new CustomEvent('mapstar-session-expired'))
      }
      if (res.ok) {
        const data = await res.json()
        if (data.messages) {
          // Filter out internal metadata/signaling records (including the raw
          // "[INCOMING_CALL]" rows that used to appear after a call).
          const clean = data.messages.filter((m: ChatMessage) => !isHiddenSystemMessage(m.content))
          const merged = mergeWithPending(clean, channelId)
          setMessages(merged)
          writeCachedChannelMessages(channelId, merged)
          merged.forEach((m: ChatMessage) => knownMessageIdsRef.current.add(m.id))
        } else {
          setMessages([])
        }
        if (data.channelMeta) {
          syncActiveModerationStatus(channelId, data.channelMeta)
        }
        setDmReceipt(data.dmReceipt || null)
        if (showToast) toast.success('Feed refreshed')
      }
    } catch (err: any) {
      console.warn('[Socials fetch error]', err)
    } finally {
      if (fetchSeq === fetchSeqRef.current) {
        setLoading(false)
      }
    }
  }

  // Channel switch: hydrate cached messages immediately, then refresh in background
  useEffect(() => {
    if (currentChannelId) {
      isAtBottomRef.current = true
      setShowScrollBottomBtn(false)
      setUnreadCountBelow(0)
      setDmReceipt(null)
      const cached = readCachedChannelMessages(currentChannelId)
      if (cached.length > 0) {
        isChannelSwitchingRef.current = false
        setLoading(false)
        setIsChatReady(true)
        setMessages(mergeWithPending(cached, currentChannelId))
        cached.forEach((m) => knownMessageIdsRef.current.add(m.id))
        fetchMessages(currentChannelId, false, true)
      } else {
        isChannelSwitchingRef.current = true
        setIsChatReady(false)
        setMessages([])
        fetchMessages(currentChannelId, false, false)
      }
    }
  }, [currentChannelId])

  // Instantly position scroll at the absolute bottom BEFORE paint (prevents visible scroll down from top)
  useLayoutEffect(() => {
    const el = messagesContainerRef.current

    // On phones the conversation pane (and this feed) is only mounted after the
    // user taps a chat, so this effect can run while the ref is still null. Mark
    // the chat ready anyway: otherwise the feed mounts later already holding
    // messages but stays at opacity-0 and looks empty ("messages not delivering").
    // activeChatOpen is a dependency so the scroll pin runs the moment it mounts.
    if (!el) {
      if (!loading) {
        setIsChatReady(true)
        isChannelSwitchingRef.current = false
      }
      return
    }

    if (messages.length > 0) {
      el.scrollTop = el.scrollHeight
      const timer = setTimeout(() => {
        if (messagesContainerRef.current) {
          messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight
        }
        if (messagesEndRef.current) {
          messagesEndRef.current.scrollIntoView({ block: 'end' })
        }
        setIsChatReady(true)
        isChannelSwitchingRef.current = false
      }, 0)
      return () => clearTimeout(timer)
    } else if (messages.length === 0 && !loading) {
      setIsChatReady(true)
      isChannelSwitchingRef.current = false
    }
  }, [messages, loading, activeChatOpen])

  // Safety net: if a fetch stalls or the feed ref mounts after messages have
  // already loaded, never leave the conversation permanently invisible.
  useEffect(() => {
    if (!activeChatOpen || isChatReady) return
    const timer = setTimeout(() => setIsChatReady(true), 500)
    return () => clearTimeout(timer)
  }, [activeChatOpen, isChatReady, messages.length])

  // Message list changes: maintain bottom position instantly (no visible scroll down from top)
  useEffect(() => {
    const prevLen = prevMessagesLengthRef.current
    const currLen = messages.length
    prevMessagesLengthRef.current = currLen

    if (currLen === 0) return
    if (isChannelSwitchingRef.current) return

    // If user is at the bottom, maintain instant pinning to latest message
    if (isAtBottomRef.current) {
      scrollToBottom('auto')
    } else if (currLen > prevLen && prevLen > 0) {
      // User is scrolled up viewing older messages!
      // DO NOT force scroll down. Maintain exact scroll position and notify with badge
      const diff = currLen - prevLen
      setUnreadCountBelow((prev) => prev + diff)
      setShowScrollBottomBtn(true)
    }
  }, [messages, scrollToBottom])

  // Active chat refresh: realtime pokes deliver instant updates; polling is
  // a visibility-aware safety net (never a tight loop).
  const chatPollInFlightRef = useRef(false)
  const syncActiveMessages = useCallback(async () => {
    if (!currentChannelId || !active || privateGroupsOpen) return
    // Do not burn battery/data while the app is in the background.
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
    if (chatPollInFlightRef.current) return
    chatPollInFlightRef.current = true
    const tickChannelId = currentChannelId
    const userIdParam = user?.id ? `&userId=${encodeURIComponent(user.id)}` : ''
    try {
      const res = await fetch(`/api/chat?channelId=${encodeURIComponent(tickChannelId)}${userIdParam}`)
      if (res.status === 401) {
        window.dispatchEvent(new CustomEvent('mapstar-session-expired'))
        return
      }
      if (!res.ok) return
      const data = await res.json()
      // Switched chats while this poll was in flight: drop the result so
      // the previous chat never repaints over the newly opened one.
      if (currentChannelIdRef.current !== tickChannelId) return
      if (data?.dmReceipt !== undefined) {
        const nextReceipt = data.dmReceipt || null
        setDmReceipt((prev) => {
          if (
            (prev?.peerDeliveredAt || null) === (nextReceipt?.peerDeliveredAt || null) &&
            (prev?.peerReadAt || null) === (nextReceipt?.peerReadAt || null)
          ) {
            return prev
          }
          return nextReceipt
        })
      }
      if (data?.messages) {
        const clean = data.messages.filter((m: ChatMessage) => !isHiddenSystemMessage(m.content))

        // Check for new incoming messages for functional notifications (Feature 4)
        clean.forEach((m: ChatMessage) => {
          if (!knownMessageIdsRef.current.has(m.id)) {
            knownMessageIdsRef.current.add(m.id)
            // If not sent by current user, not during initial load, and not muted
            if (user && m.senderId !== user.id && !isInitialLoadRef.current && !isThreadMuted(tickChannelId)) {
              let notifTitle = 'Mapstar Message'
              if (activeTab === 'dms') {
                notifTitle = `${m.senderName} sent you a message`
              } else if (activeTab === 'groups') {
                notifTitle = `${activeGroup?.name || 'Group'}: ${m.senderName}`
              } else if (activeTab === 'channels') {
                notifTitle = `${activeBroadcast?.name || 'Channel'} announcement`
              } else {
                notifTitle = `World Square: ${m.senderName}`
              }

              const preview = m.content
                .replace(/\[REPLY:.*?\]/g, '')
                .replace(/\[.*?\]/g, '')
                .trim()
                .slice(0, 100) || 'New message received'

              // 1. Play real sound alert
              playMessageChime()

              // 2. Dispatch real push / browser notification
              dispatchAppNotification({
                title: notifTitle,
                body: preview,
                channelId: tickChannelId,
                tab: activeTab === 'admin_dms' ? 'dms' : activeTab,
              })

              // 3. Display in-app interactive toast alert
              toast(notifTitle, {
                description: preview,
                duration: 4000,
              })
            }
          }
        })

        isInitialLoadRef.current = false
        const merged = mergeWithPending(clean, tickChannelId)
        setMessages((prev) => {
          if (
            prev.length === merged.length &&
            prev.every((m, i) => m.id === merged[i].id && m.content === merged[i].content)
          ) {
            return prev
          }
          return merged
        })
      }

      // Live Moderation updates (Feature 2 & 3: no refresh required)
      if (data?.channelMeta) {
        syncActiveModerationStatus(tickChannelId, data.channelMeta)
      }
    } catch {} finally {
      chatPollInFlightRef.current = false
    }
  }, [
    currentChannelId,
    user,
    activeTab,
    activeGroup?.name,
    activeBroadcast?.name,
    active,
    privateGroupsOpen,
    syncActiveModerationStatus,
  ])

  useEffect(() => {
    if (!currentChannelId || !active || privateGroupsOpen) return
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      syncActiveMessages()
    }, 5000)
    const onVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') syncActiveMessages()
    }
    window.addEventListener('focus', onVisible)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener(GLOBAL_REFRESH_EVENT, onVisible)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', onVisible)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener(GLOBAL_REFRESH_EVENT, onVisible)
      chatPollInFlightRef.current = false
    }
  }, [currentChannelId, active, privateGroupsOpen, syncActiveMessages])

  // Instant realtime wake-ups for DMs, public channels/groups and directory
  // changes. Pokes are debounced so bursts of activity cause one refresh.
  useEffect(() => {
    if (!active || privateGroupsOpen || !user?.id) return
    const topics = [userRealtimeTopic(user.id)]
    if (currentChannelId) topics.push(groupRealtimeTopic(currentChannelId))
    let debounceTimer: ReturnType<typeof setTimeout> | null = null
    let pendingDirectory = false
    let pendingActive = false
    const unsubscribe = subscribeRealtimePokes(topics, (poke) => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      pendingDirectory = true
      if (!poke.groupId || poke.groupId === currentChannelId) pendingActive = true
      if (debounceTimer) return
      debounceTimer = setTimeout(() => {
        debounceTimer = null
        if (pendingDirectory) {
          pendingDirectory = false
          runDirectorySync()
        }
        if (pendingActive) {
          pendingActive = false
          syncActiveMessages()
        }
      }, 250)
    })
    return () => {
      if (debounceTimer) clearTimeout(debounceTimer)
      unsubscribe()
    }
  }, [active, privateGroupsOpen, user?.id, currentChannelId, runDirectorySync, syncActiveMessages])

  // Send message
  async function handleSend(e: React.FormEvent) {
    e.preventDefault()
    if (!input.trim() && !selectedLodgeToAttach) return
    if (!user) {
      onOpenAuth('login')
      return
    }
    if (user.status === 'BANNED' || user.status === 'SUSPENDED') {
      toast.error(
        user.status === 'BANNED'
          ? 'Your personal account has been permanently banned by Mapstar Trust & Safety.'
          : 'Your personal account has been temporarily suspended by Mapstar Trust & Safety.'
      )
      return
    }
    if (!currentChannelId) return

    const trimmed = input.trim()
    const lodgeToAttach = selectedLodgeToAttach
    let formattedContent = trimmed

    if (lodgeToAttach) {
      formattedContent = `[LODGE:${lodgeToAttach.id}] ${trimmed}`.trim()
    }

    setInput('')
    setSelectedLodgeToAttach(null)
    setShowQuickPrompts(false)

    const replyingPayload = replyingToMessage
    setReplyingToMessage(null)

    const optimisticMsg: ChatMessage = {
      id: `temp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      channelId: currentChannelId,
      senderId: user.id,
      senderName: user.fullName || user.email.split('@')[0],
      senderRole: (user.role as any) || 'MEMBER',
      content: formattedContent,
      createdAt: new Date().toISOString(),
      attachedLodgeId: lodgeToAttach?.id,
    }
    isAtBottomRef.current = true
    setShowScrollBottomBtn(false)
    setUnreadCountBelow(0)
    pendingMessagesRef.current.set(optimisticMsg.id, optimisticMsg)
    if (currentChannelIdRef.current === optimisticMsg.channelId) {
      setMessages((prev) => [...prev, optimisticMsg])
    }
    requestAnimationFrame(() => {
      scrollToBottom('auto')
    })

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channelId: currentChannelId,
          content: formattedContent,
          replyTo: replyingPayload,
        }),
      })

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}))
        const sendError: any = new Error(errorData.error || 'Failed to post message')
        sendError.status = res.status
        if (res.status === 401) {
          try { localStorage.removeItem('mapstar_user') } catch {}
          window.dispatchEvent(new CustomEvent('mapstar-session-expired'))
        }
        throw sendError
      }

      const data = await res.json()
      if (data.message) {
        pendingMessagesRef.current.delete(optimisticMsg.id)
        pendingMessagesRef.current.set(data.message.id, data.message)
        setMessages((prev) => prev.map((m) => (m.id === optimisticMsg.id ? data.message : m)))
      }
    } catch (err: any) {
      // 401s are handled by the page-level session-expired bounce to login.
      if (err?.status !== 401) {
        toast.error(err.message || 'Could not send message')
      }
      pendingMessagesRef.current.delete(optimisticMsg.id)
      setMessages((prev) => prev.filter((m) => m.id !== optimisticMsg.id))
      setInput(trimmed)
    } finally {
      setSending(false)
    }
  }

  // Voice note recording for World Chat & DMs
  const [voiceRecording, setVoiceRecording] = useState<{ seconds: number } | null>(null)
  const [uploadingVoiceNote, setUploadingVoiceNote] = useState(false)
  const voiceRecorderRef = useRef<MediaRecorder | null>(null)
  const voiceStreamRef = useRef<MediaStream | null>(null)
  const voiceChunksRef = useRef<Blob[]>([])
  const voiceMimeRef = useRef<string>('audio/webm')
  const voiceStartRef = useRef<number>(0)
  const voiceCancelledRef = useRef<boolean>(false)

  const stopVoiceTracks = useCallback(() => {
    if (voiceStreamRef.current) {
      voiceStreamRef.current.getTracks().forEach((t) => {
        try {
          t.stop()
        } catch {}
      })
      voiceStreamRef.current = null
    }
  }, [])

  useEffect(() => {
    if (!voiceRecording) return
    const timer = setInterval(() => {
      setVoiceRecording((r) => (r ? { seconds: r.seconds + 1 } : null))
    }, 1000)
    return () => clearInterval(timer)
  }, [Boolean(voiceRecording)])

  useEffect(() => {
    return () => {
      stopVoiceTracks()
    }
  }, [stopVoiceTracks])

  const sendVoiceNoteFile = async (file: File, durationSec: number) => {
    if (!user || !currentChannelId) return
    setUploadingVoiceNote(true)
    try {
      const fd = new FormData()
      fd.append('file', file)
      fd.append('type', 'audio')
      const upRes = await fetch('/api/storage/upload', { method: 'POST', body: fd })
      const upData = await upRes.json().catch(() => ({}))
      if (!upRes.ok || !upData?.url) {
        throw new Error(upData?.error || 'Could not upload voice note')
      }

      const formattedContent = `[VOICE_NOTE:${JSON.stringify({
        url: upData.url,
        durationSec: Math.max(1, Math.round(durationSec)),
      })}]`

      const optimisticMsg: ChatMessage = {
        id: `temp-vn-${Date.now()}`,
        channelId: currentChannelId,
        senderId: user.id,
        senderName: user.fullName || user.email.split('@')[0],
        senderRole: (user.role as any) || 'MEMBER',
        content: formattedContent,
        createdAt: new Date().toISOString(),
      }
      isAtBottomRef.current = true
      pendingMessagesRef.current.set(optimisticMsg.id, optimisticMsg)
      if (currentChannelIdRef.current === optimisticMsg.channelId) {
        setMessages((prev) => [...prev, optimisticMsg])
      }
      setTimeout(() => scrollToBottom('auto'), 10)

      const replyingPayload = replyingToMessage
      setReplyingToMessage(null)

      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channelId: currentChannelId,
          content: formattedContent,
          replyTo: replyingPayload,
        }),
      })
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}))
        throw new Error(errData?.error || 'Failed to send voice note')
      }
      const data = await res.json()
      if (data.message) {
        pendingMessagesRef.current.delete(optimisticMsg.id)
        pendingMessagesRef.current.set(data.message.id, data.message)
        setMessages((prev) => prev.map((m) => (m.id === optimisticMsg.id ? data.message : m)))
      }
    } catch (err: any) {
      toast.error(err?.message || 'Could not send voice note')
    } finally {
      setUploadingVoiceNote(false)
    }
  }

  const startVoiceRecording = async () => {
    if (voiceRecording || uploadingVoiceNote) return
    if (!user) {
      onOpenAuth('login')
      return
    }
    if (user.status === 'BANNED' || user.status === 'SUSPENDED') {
      toast.error('Your account cannot send messages right now.')
      return
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      toast.error('Voice recording is not supported in this browser.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      voiceStreamRef.current = stream
      const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']
      const mime = candidates.find((t) => {
        try {
          return MediaRecorder.isTypeSupported(t)
        } catch {
          return false
        }
      }) || ''
      const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream)
      voiceMimeRef.current = mime || recorder.mimeType || 'audio/webm'
      voiceChunksRef.current = []
      voiceCancelledRef.current = false
      voiceStartRef.current = Date.now()
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) voiceChunksRef.current.push(e.data)
      }
      recorder.onstop = () => {
        const wasCancelled = voiceCancelledRef.current
        const chunks = voiceChunksRef.current
        const duration = Math.max(1, (Date.now() - voiceStartRef.current) / 1000)
        const blobType = voiceMimeRef.current || 'audio/webm'
        stopVoiceTracks()
        setVoiceRecording(null)
        if (wasCancelled || chunks.length === 0) return
        const blob = new Blob(chunks, { type: blobType })
        const baseType = blobType.split(';')[0]
        const ext = baseType.includes('mp4') ? 'm4a' : baseType.includes('ogg') ? 'ogg' : 'webm'
        const file = new File([blob], `voice-note-${Date.now()}.${ext}`, { type: baseType })
        void sendVoiceNoteFile(file, duration)
      }
      voiceRecorderRef.current = recorder
      recorder.start(250)
      setVoiceRecording({ seconds: 0 })
    } catch {
      stopVoiceTracks()
      toast.error('Microphone permission is needed to record a voice note.')
    }
  }

  const finishVoiceRecording = (send: boolean) => {
    const rec = voiceRecorderRef.current
    if (!rec) {
      setVoiceRecording(null)
      stopVoiceTracks()
      return
    }
    voiceCancelledRef.current = !send
    try {
      if (rec.state !== 'inactive') rec.stop()
      else {
        stopVoiceTracks()
        setVoiceRecording(null)
      }
    } catch {
      stopVoiceTracks()
      setVoiceRecording(null)
    }
  }

  // Insert an emoji at the caret so typing is not interrupted
  const insertEmoji = useCallback((emoji: string) => {
    const el = messageInputRef.current
    if (!el) {
      setInput((prev) => prev + emoji)
      return
    }

    const start = el.selectionStart ?? el.value.length
    const end = el.selectionEnd ?? el.value.length
    const next = el.value.slice(0, start) + emoji + el.value.slice(end)
    setInput(next)

    requestAnimationFrame(() => {
      el.focus()
      const caret = start + emoji.length
      try {
        el.setSelectionRange(caret, caret)
      } catch {
        // Some browsers refuse selection changes on disabled inputs.
      }
    })
  }, [])

  // Handle reaction
  function handleReaction(messageId: string, emoji: string) {
    setMessages((prev) =>
      prev.map((msg) => {
        if (msg.id === messageId) {
          const currentCount = msg.reactions?.[emoji] || 0
          return {
            ...msg,
            reactions: {
              ...(msg.reactions || {}),
              [emoji]: currentCount + 1,
            },
          }
        }
        return msg
      })
    )
  }

  // Delete message: available to author OR Star Power (Admin) to preserve database space
  async function handleDeleteMessage(id: string) {
    try {
      setDeletingId(id)
      const res = await fetch(`/api/chat?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error || 'Failed to delete message')
      }
      setMessages((prev) => prev.filter((m) => m.id !== id))
      pendingMessagesRef.current.delete(id)
      toast.success('Message deleted from database.')
    } catch (err: any) {
      toast.error(err.message || 'Error deleting message')
    } finally {
      setDeletingId(null)
    }
  }

  // Star Power (Admin): Purge active channel to reclaim database space
  async function handlePurgeCurrentChannel() {
    if (!isAdmin || !currentChannelId) return
    if (!confirm(`Purge all messages in #${currentChannelId} to free database space?`)) return

    try {
      setPurging(true)
      const res = await fetch(`/api/chat?channelId=${encodeURIComponent(currentChannelId)}&purge=true`, {
        method: 'DELETE',
      })
      const data = await res.json()
      if (res.ok && data.success) {
        setMessages([])
        toast.success(data.message || 'Channel messages purged to preserve database space.')
        setStarPowerCleanOpen(false)
      } else {
        toast.error(data.error || 'Failed to purge channel.')
      }
    } catch (err: any) {
      toast.error(err.message || 'Error purging channel')
    } finally {
      setPurging(false)
    }
  }

  // Star Power (Admin): Delete old messages (>30 days or >7 days)
  async function handlePurgeOldMessages(days: number) {
    if (!isAdmin) return
    if (!confirm(`Delete all chat messages older than ${days} days across database?`)) return

    try {
      setPurging(true)
      const res = await fetch(`/api/chat?olderThanDays=${days}`, { method: 'DELETE' })
      const data = await res.json()
      if (res.ok && data.success) {
        toast.success(data.message || `Deleted messages older than ${days} days.`)
        fetchMessages(currentChannelId)
        setStarPowerCleanOpen(false)
      } else {
        toast.error(data.error || 'Failed to purge old messages.')
      }
    } catch (err: any) {
      toast.error(err.message || 'Error purging old messages')
    } finally {
      setPurging(false)
    }
  }

  // Channel Reporting action (Feature 3)
  async function handleReportChannel(e: React.FormEvent) {
    e.preventDefault()
    if (!user) {
      onOpenAuth('login')
      return
    }
    const targetId = activeGroup?.id || activeBroadcast?.id
    const targetName = activeGroup?.name || activeBroadcast?.name || targetId
    if (!targetId) return

    setSubmittingReport(true)
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'report-channel',
          channelId: targetId,
          channelName: targetName,
          reason: reportReason,
          details: reportDetails.trim(),
        }),
      })
      const data = await res.json()
      if (res.ok && data.success) {
        toast.success(data.message || 'Report submitted to Trust & Safety.')
        setReportModalOpen(false)
        setReportDetails('')
      } else {
        toast.error(data.error || 'Failed to submit report')
      }
    } catch (err: any) {
      toast.error('Error submitting report: ' + err.message)
    } finally {
      setSubmittingReport(false)
    }
  }

  // Create public community group
  async function handleCreateGroup(e: React.FormEvent) {
    e.preventDefault()
    if (!user) {
      setCreateGroupOpen(false)
      onOpenAuth('login')
      toast.info('Please sign in to create a public group')
      return
    }

    if (!newGroupName.trim()) {
      toast.error('Group name is required')
      return
    }

    const groupId = `group-${Date.now()}`
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create-group',
          channelId: groupId,
          name: newGroupName.trim(),
          category: newGroupCategory.trim() || 'General',
          desc: newGroupDesc.trim() || 'Public community group',
          type: 'group',
          userId: user.id,
        }),
      })
      const data = await res.json()
      if (res.ok && data.success) {
        const createdGroup: UserGroup = {
          id: groupId,
          name: newGroupName.trim(),
          category: newGroupCategory.trim() || 'General',
          desc: newGroupDesc.trim() || 'Public community group',
          createdBy: user.fullName || user.email,
          creatorId: user.id,
          createdAt: new Date().toISOString(),
          membersCount: 1,
          hasJoined: true,
          status: 'ACTIVE',
        }
        setGroups((prev) => [createdGroup, ...prev.filter((g) => g.id !== groupId)])
        setActiveGroup(createdGroup)
        setCurrentChannelId(groupId)
        setActiveTab('groups')
        setActiveChatOpen(true)
        setCreateGroupOpen(false)
        setNewGroupName('')
        setNewGroupDesc('')

        try {
          const joined = JSON.parse(localStorage.getItem('mapstar_joined_groups') || '[]')
          if (!joined.includes(groupId)) {
            joined.push(groupId)
            localStorage.setItem('mapstar_joined_groups', JSON.stringify(joined))
          }
        } catch {}

        toast.success(data.message || `Public group "${newGroupName.trim()}" created!`)
        fetchPublicChannels()
      } else {
        toast.error(data.error || 'Failed to create group')
      }
    } catch (err: any) {
      toast.error('Error creating group: ' + (err.message || 'Network error'))
    }
  }

  // Create public announcement channel
  async function handleCreateChannel(e: React.FormEvent) {
    e.preventDefault()
    if (!user) {
      setCreateChannelOpen(false)
      onOpenAuth('login')
      toast.info('Please sign in to create an announcement channel')
      return
    }

    if (!newChannelName.trim()) {
      toast.error('Channel name is required')
      return
    }

    const channelId = `channel-${Date.now()}`
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create-channel',
          channelId,
          name: newChannelName.trim(),
          badgeText: newChannelBadge.trim() || 'BROADCAST',
          desc: newChannelDesc.trim() || 'Official broadcast channel',
          type: 'channel',
          userId: user.id,
        }),
      })
      const data = await res.json()
      if (res.ok && data.success) {
        const createdChannel: UserChannel = {
          id: channelId,
          name: newChannelName.trim(),
          badgeText: newChannelBadge.trim() || 'BROADCAST',
          desc: newChannelDesc.trim() || 'Official broadcast channel',
          createdBy: user.fullName || user.email,
          creatorId: user.id,
          createdAt: new Date().toISOString(),
          subscribers: '1 subscriber',
          hasSubscribed: true,
          status: 'ACTIVE',
        }
        setChannels((prev) => [createdChannel, ...prev.filter((c) => c.id !== channelId)])
        setActiveBroadcast(createdChannel)
        setCurrentChannelId(channelId)
        setActiveTab('channels')
        setActiveChatOpen(true)
        setCreateChannelOpen(false)
        setNewChannelName('')
        setNewChannelDesc('')

        toast.success(data.message || `Public channel "${newChannelName.trim()}" created!`)
        fetchPublicChannels()
      } else {
        toast.error(data.error || 'Failed to create channel')
      }
    } catch (err: any) {
      toast.error('Error creating channel: ' + (err.message || 'Network error'))
    }
  }

  // Select an existing registered user from Supabase to start a real direct message
  function handleSelectUserToDM(targetUser: any, lodge?: MockListing | null) {
    if (!user) {
      setCreateDMOpen(false)
      onOpenAuth('login')
      toast.info('Please sign in to direct message users')
      return
    }

    if (targetUser.id === user.id) {
      toast.error('You cannot direct message yourself')
      return
    }

    if (targetUser.role === 'ADMIN' && user.role !== 'ADMIN') {
      toast.error('You cannot message Mapstar Admin. Please use the Help & Support section.')
      return
    }

    const ids = [user.id, targetUser.id].sort()
    const dmChannelId = `dm-${ids[0]}__${ids[1]}`
    const newDM: UserDM = {
      id: dmChannelId,
      name: targetUser.fullName || targetUser.email,
      role: targetUser.role,
      channelId: dmChannelId,
      otherUserId: targetUser.id,
      phone: targetUser.phone,
      verified: Boolean(
        targetUser.identityVerified ?? (targetUser.ninVerified || targetUser.bvnVerified)
      ),
      lastMessage: 'Tap to send a direct message',
      lastTime: 'Active now',
    }

    setDms((prev) => {
      const exists = prev.find((d) => d.channelId === dmChannelId)
      if (!exists) return [newDM, ...prev]
      return prev
    })

    setActiveDM(newDM)
    setCurrentChannelId(dmChannelId)
    setActiveTab('dms')
    setActiveChatOpen(true)
    setCreateDMOpen(false)
    setSearchUserQuery('')
    if (lodge) setSelectedLodgeToAttach(lodge)
    fetchMessages(dmChannelId)
    toast.success(`Direct chat opened with ${newDM.name}`)
  }

  useEffect(() => {
    if (isAdmin && activeTab === 'admin_dms') {
      fetchAdminDMs()
    }
  }, [isAdmin, activeTab, fetchAdminDMs])

  // Admin: load landlords and agents (with their listings) so the admin can
  // open a conversation about a specific property.
  const fetchAdminListers = useCallback(async () => {
    if (!isAdmin) return
    setLoadingAdminListers(true)
    try {
      const res = await fetch('/api/chat?action=landlords-agents', { cache: 'no-store' })
      if (res.ok) {
        const data = await res.json()
        setAdminListers(Array.isArray(data.listers) ? data.listers : [])
      }
    } catch (e) {
      console.warn('Failed to fetch landlords/agents:', e)
    } finally {
      setLoadingAdminListers(false)
    }
  }, [isAdmin])

  useEffect(() => {
    if (isAdmin && activeTab === 'admin_dms') {
      fetchAdminListers()
    }
  }, [isAdmin, activeTab, fetchAdminListers])

  // Admin: broadcast a message into every target user's DM thread.
  async function handleSendBroadcast(e: React.FormEvent) {
    e.preventDefault()
    const message = broadcastMessageText.trim()
    if (!message) {
      toast.error('Enter a message to broadcast.')
      return
    }
    setBroadcasting(true)
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'admin-broadcast',
          message,
          audience: broadcastAudience,
        }),
      })
      const data = await res.json()
      if (res.ok && data.success) {
        toast.success(
          data.count > 0
            ? `Broadcast sent to ${data.count} user${data.count === 1 ? '' : 's'}.`
            : 'Broadcast queued, but no matching users were found.'
        )
        setBroadcastOpen(false)
        setBroadcastMessageText('')
        fetchAdminDMs()
      } else {
        toast.error(data.error || 'Failed to send broadcast')
      }
    } catch (err: any) {
      toast.error('Error sending broadcast: ' + (err?.message || 'Network error'))
    } finally {
      setBroadcasting(false)
    }
  }

  // Admin: open a DM with a landlord/agent and pre-attach one of their listings.
  function handleDiscussListerListing(lister: any, listing: any) {
    const full =
      availableLodges.find((l) => l.id === listing.id) ||
      ({
        id: listing.id,
        title: listing.title || 'Listing',
        area: listing.area || '',
        annualRent: listing.annualRent || 0,
      } as MockListing)
    handleSelectUserToDM(lister, full)
  }

  // Open WhatsApp-style User Profile Modal
  const handleOpenUserProfile = useCallback(async (targetUserId: string, fallbackName: string, fallbackRole?: string) => {
    if (!targetUserId) return
    // Admin profiles don't respond to taps in chat.
    if (fallbackRole === 'ADMIN') return
    setUserProfileModalOpen(true)
    setLoadingProfile(true)
    setSelectedUserProfile({
      id: targetUserId,
      fullName: fallbackName,
      role: fallbackRole || 'MEMBER',
    })
    try {
      const res = await fetch(`/api/chat?action=user-profile&targetUserId=${encodeURIComponent(targetUserId)}`)
      if (res.ok) {
        const data = await res.json()
        if (data.user) {
          setSelectedUserProfile(data.user)
        }
      }
    } catch (e) {
      console.warn('[Profile fetch error]', e)
    } finally {
      setLoadingProfile(false)
    }
  }, [])

  // Start DM from User Profile card
  const handleStartDMFromProfile = useCallback((targetUser: UserProfileData) => {
    if (!user) {
      onOpenAuth('login')
      return
    }
    handleSelectUserToDM({
      id: targetUser.id,
      fullName: targetUser.fullName,
      role: (targetUser.role as any) || 'MEMBER',
      email: targetUser.email || '',
      phone: targetUser.phone,
      identityVerified: targetUser.identityVerified,
    })
  }, [user, onOpenAuth])

  // Start voice call from User Profile card
  const handleStartCallFromProfile = useCallback((targetUser: UserProfileData, opts?: { video?: boolean }) => {
    if (!user) {
      onOpenAuth('login')
      return
    }
    const ids = [user.id, targetUser.id].sort()
    const dmChannelId = `dm-${ids[0]}__${ids[1]}`
    const target: CallTarget = {
      calleeId: targetUser.id,
      calleeName: targetUser.fullName || targetUser.email || 'Mapstar User',
      calleeRole: (targetUser.role as any) || 'MEMBER',
      channelId: dmChannelId,
      video: opts?.video,
    }
    if (onStartVoiceCall) {
      onStartVoiceCall(target)
    } else {
      setActiveCallTarget(target)
    }
  }, [user, onOpenAuth, onStartVoiceCall])

  // Admin action: Clear text in the active DM to save storage
  async function handleClearActiveDMText(targetChannelId?: string) {
    const cid = targetChannelId || activeDM?.id || currentChannelId
    if (!cid) return
    if (!confirm(`Are you sure you want to permanently clear all text in DM #${cid} to free up Supabase storage?`)) return
    setPurging(true)
    try {
      const res = await fetch(`/api/chat?channelId=${encodeURIComponent(cid)}&purge=true`, { method: 'DELETE' })
      const data = await res.json()
      if (res.ok && data.success) {
        toast.success(data.message || 'Cleared DM text to preserve database storage')
        setMessages([])
        fetchAdminDMs()
      } else {
        toast.error(data.error || 'Failed to clear DM')
      }
    } catch (err: any) {
      toast.error('Error clearing DM: ' + err.message)
    } finally {
      setPurging(false)
    }
  }

  // Admin action: Clear ALL DMs text across the database to preserve space
  async function handleClearAllDMsText() {
    if (!confirm('Are you sure you want to permanently clear ALL direct message (DM) texts across the database to reclaim storage space?')) return
    setPurging(true)
    try {
      const res = await fetch('/api/chat?scope=dms', { method: 'DELETE' })
      const data = await res.json()
      if (res.ok && data.success) {
        toast.success(data.message || 'Successfully cleared all DM texts to save database space')
        if (activeTab === 'dms') {
          setMessages([])
        }
        setStarPowerCleanOpen(false)
        fetchAdminDMs()
      } else {
        toast.error(data.error || 'Failed to clear DMs')
      }
    } catch (err: any) {
      toast.error('Error: ' + err.message)
    } finally {
      setPurging(false)
    }
  }

  // Helper to parse lodge attachment, reply metadata, call logs, and voice notes from content
  function parseLodgeId(content: string): {
    lodgeId?: string
    replyMeta?: { id: string; senderName: string; text: string }
    callLog?: { status: string; duration: number; callerName?: string }
    voiceNote?: { url: string; durationSec?: number }
    cleanText: string
  } {
    let cleanText = content
    let lodgeId: string | undefined = undefined
    let replyMeta: { id: string; senderName: string; text: string } | undefined = undefined
    let callLog: { status: string; duration: number; callerName?: string } | undefined = undefined
    let voiceNote: { url: string; durationSec?: number } | undefined = undefined

    // Check for voice note
    const voiceMatch = cleanText.match(/\[VOICE_NOTE:(.*?)\]/)
    if (voiceMatch && voiceMatch[1]) {
      try {
        const parsed = JSON.parse(voiceMatch[1])
        if (parsed && typeof parsed.url === 'string') {
          voiceNote = {
            url: parsed.url,
            durationSec: typeof parsed.durationSec === 'number' ? parsed.durationSec : undefined,
          }
          cleanText = cleanText.replace(voiceMatch[0], '').trim()
        }
      } catch {}
    }

    // Check for call log
    const callMatch = cleanText.match(/\[CALL_LOG:(.*?)\]/)
    if (callMatch && callMatch[1]) {
      try {
        callLog = JSON.parse(callMatch[1])
        cleanText = cleanText.replace(callMatch[0], '').trim()
      } catch {}
    }

    // Check for reply metadata
    const replyMatch = cleanText.match(/\[REPLY:(.*?)\]/)
    if (replyMatch && replyMatch[1]) {
      try {
        replyMeta = JSON.parse(replyMatch[1])
        cleanText = cleanText.replace(replyMatch[0], '').trim()
      } catch {}
    }

    // Check for attached lodge (supports mock ids and live listing ids)
    const lodgeMatch = cleanText.match(/\[LODGE:([^\]]+)\]/)
    if (lodgeMatch) {
      lodgeId = lodgeMatch[1]
      cleanText = cleanText.replace(lodgeMatch[0], '').trim()
    }

    return { lodgeId, replyMeta, callLog, voiceNote, cleanText }
  }

  // Filtered live listings for the attachment dialog
  const filteredLodges = availableLodges.filter(
    (l) =>
      l.title.toLowerCase().includes(searchLodgeQuery.toLowerCase()) ||
      l.area.toLowerCase().includes(searchLodgeQuery.toLowerCase()) ||
      l.city.toLowerCase().includes(searchLodgeQuery.toLowerCase())
  )

  const isInConversation = activeChatOpen

  // Non-admin users may read official admin announcements but cannot send
  // messages or start calls to Mapstar Admin. Only Admin can initiate contact.
  const isAdminDMBlocked =
    activeTab === 'dms' &&
    Boolean(user) &&
    user.role !== 'ADMIN' &&
    activeDM?.role === 'ADMIN' &&
    !adminRepliesEnabled

  const conversationTitle =
    activeTab === 'world'
      ? 'World Square'
      : activeTab === 'admin_dms'
      ? selectedAdminDM ? `[Admin] ${selectedAdminDM.title}` : 'Admin DM Surveillance'
      : activeTab === 'dms'
      ? activeDM?.name || 'Direct Message'
      : activeTab === 'groups'
      ? activeGroup?.name || 'Group'
      : activeBroadcast?.name || 'Channel'

  // DM header name taps through to that user's profile.
  const dmProfileUserId =
    activeTab === 'dms' && activeChatOpen && activeDM?.role !== 'ADMIN'
      ? activeDM?.otherUserId ||
        (activeDM?.channelId?.startsWith('dm-')
          ? activeDM.channelId
              .replace('dm-', '')
              .split('__')
              .find((p) => p && p !== user?.id)
          : undefined)
      : undefined

  const conversationSubtitle =
    activeTab === 'world'
      ? 'Live for everyone. Communicate respectfully'
      : activeTab === 'admin_dms'
      ? selectedAdminDM ? `${selectedAdminDM.messageCount || 0} messages · Live Surveillance` : 'Platform Oversight'
      : activeTab === 'dms'
      ? 'Direct Conversation'
      : activeTab === 'groups'
      ? `${activeGroup?.category} · Community Group`
      : `${activeBroadcast?.badgeText} · Official Channel`

  if (!user) {
    return (
      <div className="h-full overflow-y-auto flex items-center justify-center p-6 bg-[#F8FAFC] dark:bg-[#080F1C]">
        <div className="auth-card max-w-md w-full bg-white dark:bg-[#0B1322] rounded-3xl p-8 text-center">
          <div className="mx-auto h-16 w-16 rounded-2xl bg-gradient-to-br from-[#FCF6E2] to-[#F3E2AC] dark:from-[#16233A]/80 dark:to-[#1B2B45] border border-[#E4C35A]/70 dark:border-[#C9A227]/30 flex items-center justify-center mb-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]">
            <MessageSquare className="h-8 w-8 text-[#3B6FE0] dark:text-[#7FA8FF]" />
          </div>

          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            Log in to use Socials
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-2 mb-6 leading-relaxed">
            Chat with sellers and agents, join groups, and follow community channels on Mapstar.
          </p>

          <div className="space-y-2.5">
            <Button
              className="w-full h-10 bg-[#3B6FE0] dark:bg-[#2E5CCB] hover:bg-[#2A54BF] dark:hover:bg-[#4B7BE5] text-white font-semibold text-xs shadow-md shadow-[#3B6FE0]/25 cursor-pointer"
              onClick={() => onOpenAuth('login')}
            >
              <LogIn className="h-4 w-4 mr-2" /> Log in to Mapstar
            </Button>
            <Button
              variant="outline"
              className="w-full h-10 border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#080F1C] text-xs font-semibold cursor-pointer"
              onClick={() => onOpenAuth('signup')}
            >
              Create a free Mapstar account
            </Button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="relative h-full flex flex-col bg-gradient-to-br from-[#EEF4FF] via-[#E5EEFD] to-[#F4F8FF] text-[#0F1B2D] overflow-hidden select-none">
      {/* =========================================================================
          TOP APP BAR: Floating Rounded Socials Header Card
         ========================================================================= */}
      <div data-no-swipe="true" className="shrink-0 px-3 pt-2.5 pb-1.5 z-20">
        <header className="relative rounded-[24px] bg-white/95 backdrop-blur-md border border-white/90 shadow-[0_6px_22px_-8px_rgba(15,27,45,0.12)] px-3.5 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {activeChatOpen && (
              <button
                onClick={handleBackToList}
                className="md:hidden p-1.5 -ml-1 text-[#1044B2] hover:bg-[#EEF4FF] rounded-full transition cursor-pointer shrink-0"
                title="Back to all chats"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
            )}

            <div
              onClick={() => {
                if (dmProfileUserId && activeDM) {
                  handleOpenUserProfile(dmProfileUserId, activeDM.name || 'User', activeDM.role)
                }
              }}
              title={dmProfileUserId ? `Tap to view ${activeDM?.name}'s profile` : undefined}
              className={`flex items-center gap-2.5 min-w-0 flex-1 ${
                dmProfileUserId ? 'cursor-pointer rounded-xl px-1.5 py-1 -mx-1.5 hover:bg-[#F6F9FF] transition' : ''
              }`}
            >
              <div className="h-10 w-10 rounded-full bg-[#1044B2] flex items-center justify-center text-white shrink-0 shadow-sm overflow-hidden">
              {activeChatOpen && activeTab === 'world' ? (
                <Globe className="h-4.5 w-4.5 text-white/90" />
              ) : activeChatOpen && activeTab === 'dms' ? (
                activeDM?.avatarUrl ? (
                  <img src={activeDM.avatarUrl} alt={activeDM.name} className="h-full w-full object-cover" />
                ) : activeDM?.name ? (
                  <span className="text-[13px] font-extrabold">{activeDM.name.charAt(0).toUpperCase()}</span>
                ) : (
                  <MessageSquare className="h-4.5 w-4.5 text-white/90" />
                )
              ) : activeChatOpen && activeTab === 'groups' ? (
                <Users className="h-4.5 w-4.5 text-white/90" />
              ) : activeChatOpen && activeTab === 'channels' ? (
                <Radio className="h-4.5 w-4.5 text-white/90" />
              ) : (
                <Users className="h-4.5 w-4.5 text-white/90" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h1 className="text-base font-bold text-[#0F1B2D] truncate">
                  {activeChatOpen ? conversationTitle : 'Mapstar Socials'}
                </h1>
                <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0 animate-pulse" title="Live Connection" />
              </div>
              <p className="text-[12px] text-[#5F7291] truncate">
                {activeChatOpen
                  ? dmProfileUserId
                    ? 'Tap here for contact info'
                    : conversationSubtitle
                  : 'Chats, Groups & Communities'}
              </p>
            </div>
          </div>
        </div>

        {/* Right side actions */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {/* Notification Mute / Unmute Toggle (Feature 4) */}
          {activeChatOpen && currentChannelId && (
            <Button
              variant="outline"
              size="sm"
              onClick={async () => {
                if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
                  await requestNotificationPermission().catch(() => {})
                }
                const next = toggleThreadMute(currentChannelId)
                setIsMuted(next)
                toast.info(next ? 'Notifications muted for this conversation' : 'Notifications unmuted')
              }}
              className={`h-7 px-2 text-[15px] font-semibold rounded-lg transition cursor-pointer border ${
                isMuted
                  ? 'bg-amber-100/80 border-amber-200 text-amber-900 hover:bg-amber-100'
                  : 'bg-white border-[#DCE7F7] text-[#5F7291] hover:text-[#0F1B2D]'
              }`}
              title={isMuted ? 'Muted: Tap to unmute notifications' : 'Tap to mute notifications for this conversation'}
            >
              <Bell className={`h-3 w-3 ${isMuted ? 'text-amber-800 opacity-60' : ''}`} />
              <span className="hidden sm:inline">{isMuted ? 'Muted' : 'Mute'}</span>
            </Button>
          )}

          {/* Report Channel / Group button (Feature 3) */}
          {activeChatOpen && (activeTab === 'groups' || activeTab === 'channels') && (activeGroup || activeBroadcast) && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setReportModalOpen(true)}
              className="h-7 px-2 border-slate-300 bg-white text-[#5F7291] hover:text-rose-600 hover:border-rose-300 text-[15px] font-semibold rounded-lg cursor-pointer flex items-center gap-1"
              title="Report this channel to Mapstar Trust & Safety"
            >
              <Flag className="h-3 w-3 text-rose-500" />
              <span className="hidden sm:inline">Report</span>
            </Button>
          )}

          {/* Join / Leave Group button if in group view */}
          {activeChatOpen && activeTab === 'groups' && activeGroup && (
            <div className="flex items-center gap-1">
              {activeGroup.hasJoined ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleLeaveGroup}
                  className="h-7 px-2 bg-emerald-50 text-emerald-800 border-emerald-300 text-[15px] font-bold rounded-lg cursor-pointer hover:bg-emerald-100 flex items-center gap-1"
                  title="You are a member. Click to leave group."
                >
                  <Check className="h-3 w-3 text-emerald-600" />
                  <span className="hidden sm:inline">Joined</span>
                </Button>
              ) : (
                <Button
                  size="sm"
                  onClick={handleJoinGroup}
                  className="h-7 px-2.5 bg-[#3B6FE0] hover:bg-[#2A54BF] text-white text-[15px] font-bold rounded-lg cursor-pointer shadow-xs flex items-center gap-1"
                >
                  <Plus className="h-3 w-3" />
                  <span>Join</span>
                </Button>
              )}
            </div>
          )}

          {/* Subscribe / Unsubscribe Channel button if in channel view */}
          {activeChatOpen && activeTab === 'channels' && activeBroadcast && (
            <div className="flex items-center gap-1">
              <Button
                variant={activeBroadcast.hasSubscribed ? 'outline' : 'default'}
                size="sm"
                onClick={handleToggleSubscribeChannel}
                className={`h-7 px-2.5 text-[15px] font-bold rounded-lg cursor-pointer shadow-xs flex items-center gap-1 ${
                  activeBroadcast.hasSubscribed
                    ? 'bg-amber-50 text-[#3B6FE0] border-amber-200 hover:bg-amber-100'
                    : 'bg-[#3B6FE0] hover:bg-[#2A54BF] text-white'
                }`}
              >
                {activeBroadcast.hasSubscribed ? (
                  <>
                    <Check className="h-3 w-3 text-[#3B6FE0]" />
                    <span className="hidden sm:inline">Subscribed</span>
                  </>
                ) : (
                  <>
                    <Radio className="h-3 w-3" />
                    <span>Subscribe</span>
                  </>
                )}
              </Button>
            </div>
          )}

          {/* Admin Moderation Action: Ban, Suspend, Reinstate */}
          {activeChatOpen && isAdmin && (activeGroup || activeBroadcast) && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                const cur = activeGroup?.status || activeBroadcast?.status || 'ACTIVE'
                setAdminModStatus(cur === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE')
                setAdminModReason('')
                setAdminModModalOpen(true)
              }}
              className="h-7 px-2 border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100 text-[15px] font-bold rounded-lg cursor-pointer flex items-center gap-1"
              title="Admin: Ban, Suspend, Reinstate, or Delete group"
            >
              <ShieldAlert className="h-3 w-3 text-rose-600" />
              <span className="hidden sm:inline">Moderate</span>
            </Button>
          )}

          {/* Independent In-App WebRTC Voice Call button for Direct Messages (Feature 5) */}
          {activeChatOpen && activeTab === 'dms' && activeDM && !isAdminDMBlocked && (
            <Button
              size="sm"
              onClick={async () => {
                if (!user) {
                  onOpenAuth('login')
                  toast.info('Please sign in to make voice calls.')
                  return
                }
                if (!(await requestCallMediaPermission(false))) return
                let targetUserId = activeDM.otherUserId
                if (!targetUserId) {
                  const clean = activeDM.channelId.replace('dm-', '')
                  const parts = clean.includes('__') ? clean.split('__') : clean.split('-')
                  targetUserId = parts.find((p) => p !== user.id) || (parts[0] === user.id ? parts[1] : parts[0])
                }
                const target: CallTarget = {
                  calleeId: targetUserId || activeDM.id,
                  calleeName: activeDM.name,
                  channelId: activeDM.channelId,
                  calleeRole: activeDM.role,
                }
                if (onStartVoiceCall) {
                  onStartVoiceCall(target)
                } else {
                  setActiveCallTarget(target)
                }
              }}
              className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[15px] font-bold cursor-pointer shadow-xs flex items-center gap-1"
              title="Start private in-app voice call"
            >
              <Phone className="h-3 w-3" />
              <span className="hidden sm:inline">Voice Call</span>
            </Button>
          )}

          {activeChatOpen && activeTab === 'dms' && activeDM && !isAdminDMBlocked && (
            <Button
              size="sm"
              onClick={async () => {
                if (!user) {
                  onOpenAuth('login')
                  toast.info('Please sign in to make video calls.')
                  return
                }
                if (!(await requestCallMediaPermission(true))) return
                let targetUserId = activeDM.otherUserId
                if (!targetUserId) {
                  const clean = activeDM.channelId.replace('dm-', '')
                  const parts = clean.includes('__') ? clean.split('__') : clean.split('-')
                  targetUserId = parts.find((p) => p !== user.id) || (parts[0] === user.id ? parts[1] : parts[0])
                }
                const target: CallTarget = {
                  calleeId: targetUserId || activeDM.id,
                  calleeName: activeDM.name,
                  channelId: activeDM.channelId,
                  calleeRole: activeDM.role,
                  video: true,
                }
                if (onStartVoiceCall) {
                  onStartVoiceCall(target)
                } else {
                  setActiveCallTarget(target)
                }
              }}
              className="h-7 px-2.5 rounded-lg bg-[#3B6FE0] hover:bg-[#2A54BF] text-white text-[15px] font-bold cursor-pointer shadow-xs flex items-center gap-1"
              title="Start private in-app video call"
            >
              <Video className="h-3 w-3" />
              <span className="hidden sm:inline">Video Call</span>
            </Button>
          )}

          {/* Star Power (Admin) Storage Cleanup Action */}
          {isAdmin && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setStarPowerCleanOpen(true)}
              className="h-7 px-2 border-amber-200 bg-amber-50 text-[#3B6FE0] hover:bg-amber-100 text-[15px] font-semibold rounded-lg cursor-pointer flex items-center gap-1"
              title="Star Power: Manage chat storage & free up space"
            >
              <Database className="h-3 w-3" />
              <span className="hidden sm:inline">Storage Clean</span>
            </Button>
          )}

          {/* Admin direct DM text clear to save storage */}
          {activeChatOpen && isAdmin && activeTab === 'dms' && activeDM && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleClearActiveDMText}
              disabled={purging}
              className="h-7 px-2 border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100 text-[15px] font-semibold rounded-lg cursor-pointer flex items-center gap-1"
              title="Clear all text in this DM to save Supabase storage"
            >
              <Trash2 className="h-3 w-3 text-rose-600" />
              <span className="hidden sm:inline">Clear DM Text</span>
            </Button>
          )}
        </div>
        </header>
      </div>

      {/* =========================================================================
          MAIN CONTENT AREA: Dual-pane Socials Feed & Messaging View
         ========================================================================= */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* =======================================================================
            LEFT PANE: Search, Filters, World Square Card, and Conversations List
           ======================================================================= */}
        <div
          className={`w-full md:w-80 lg:w-96 md:shrink-0 md:border-r md:border-[#DCE7F7] bg-transparent flex flex-col relative overflow-hidden ${
            activeChatOpen ? 'hidden md:flex' : 'flex'
          }`}
        >
          {/* Search Bar Pill & Filter Pills */}
          <div className="px-3 pt-1.5 pb-2.5 space-y-2.5 shrink-0">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#0B1B3B]/70" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search chats, groups, DMs..."
                  className="pl-10 pr-8 h-10 text-[14px] bg-white/95 border border-white shadow-[0_4px_14px_-6px_rgba(15,27,45,0.12)] rounded-full focus-visible:ring-2 focus-visible:ring-[#1044B2]/30"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Filter Pills (All Chats / DMs / Groups / Admin DMs) */}
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5 no-scrollbar">
              <button
                type="button"
                onClick={() => setChatFilter('all')}
                className={`px-4 py-1.5 rounded-full text-[13px] font-bold whitespace-nowrap transition cursor-pointer ${
                  chatFilter === 'all'
                    ? 'bg-[#0B1B3B] text-white border-2 border-[#D4AF37] shadow-sm'
                    : 'bg-white/95 text-[#0F1B2D] border border-white shadow-xs hover:bg-white'
                }`}
              >
                All Chats
              </button>

              <button
                type="button"
                onClick={() => setChatFilter('dms')}
                className={`px-3.5 py-1.5 rounded-full text-[13px] font-bold whitespace-nowrap transition flex items-center gap-1.5 cursor-pointer ${
                  chatFilter === 'dms'
                    ? 'bg-[#0B1B3B] text-white border-2 border-[#D4AF37] shadow-sm'
                    : 'bg-white/95 text-[#0F1B2D] border border-white shadow-xs hover:bg-white'
                }`}
              >
                <MessageSquare className="h-3.5 w-3.5" />
                <span>DMs</span>
                {dmUnreadCount > 0 && (
                  <span className={`text-[11px] px-1.5 py-0.2 rounded-full font-extrabold ${
                    chatFilter === 'dms' ? 'bg-[#D4AF37] text-[#0B1B3B]' : 'bg-[#DBEAFE] text-[#1D4ED8]'
                  }`}>
                    {dmUnreadCount > 99 ? '99+' : dmUnreadCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setChatFilter('groups')}
                className={`px-3.5 py-1.5 rounded-full text-[13px] font-bold whitespace-nowrap transition flex items-center gap-1.5 cursor-pointer ${
                  chatFilter === 'groups'
                    ? 'bg-[#0B1B3B] text-white border-2 border-[#D4AF37] shadow-sm'
                    : 'bg-white/95 text-[#0F1B2D] border border-white shadow-xs hover:bg-white'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                <span>Groups</span>
                {groupUnreadCount > 0 && (
                  <span className={`text-[11px] px-1.5 py-0.2 rounded-full font-extrabold ${
                    chatFilter === 'groups' ? 'bg-[#D4AF37] text-[#0B1B3B]' : 'bg-[#DBEAFE] text-[#1D4ED8]'
                  }`}>
                    {groupUnreadCount > 99 ? '99+' : groupUnreadCount}
                  </span>
                )}
              </button>

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setChatFilter('admin_dms')
                    fetchAdminDMs()
                  }}
                  className={`px-3.5 py-1.5 rounded-full text-[13px] font-bold whitespace-nowrap transition flex items-center gap-1.5 cursor-pointer ${
                    chatFilter === 'admin_dms'
                      ? 'bg-rose-700 text-white border-2 border-[#D4AF37] shadow-sm'
                      : 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'
                  }`}
                  title="Platform-wide private DM surveillance for Mapstar Admin"
                >
                  <Shield className="h-3.5 w-3.5" />
                  <span>Admin DMs</span>
                </button>
              )}

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setChatFilter('sellers')
                    fetchSellerThreads()
                  }}
                  className={`px-3.5 py-1.5 rounded-full text-[13px] font-bold whitespace-nowrap transition flex items-center gap-1.5 cursor-pointer ${
                    chatFilter === 'sellers'
                      ? 'bg-amber-500 text-white border-2 border-[#D4AF37] shadow-sm'
                      : 'bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100'
                  }`}
                  title="Seller support chats (agent_support threads)"
                >
                  <Briefcase className="h-3.5 w-3.5" />
                  <span>Sellers chat</span>
                  {sellerThreads.length > 0 && (
                    <span className={`text-[11px] px-1.5 py-0.2 rounded-full font-extrabold ${
                      chatFilter === 'sellers' ? 'bg-white text-amber-700' : 'bg-amber-200 text-amber-800'
                    }`}>
                      {sellerThreads.length > 99 ? '99+' : sellerThreads.length}
                    </span>
                  )}
                </button>
              )}
            </div>

            {chatFilter === 'groups' && (
              <div className="space-y-2">
                <div className="flex items-center gap-1 p-1 rounded-full bg-white/95 border border-white shadow-xs">
                  <button
                    type="button"
                    onClick={() => setGroupDirectoryView('mine')}
                    className={`flex-1 h-8 rounded-full text-[12.5px] font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                      groupDirectoryView === 'mine'
                        ? 'bg-[#0B1B3B] text-white shadow-sm'
                        : 'text-[#5F7291] hover:text-[#0F1B2D]'
                    }`}
                  >
                    <Users className="h-3.5 w-3.5" /> My Groups
                  </button>
                  <button
                    type="button"
                    onClick={() => setGroupDirectoryView('public')}
                    className={`flex-1 h-8 rounded-full text-[12.5px] font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                      groupDirectoryView === 'public'
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-[#5F7291] hover:text-[#0F1B2D]'
                    }`}
                  >
                    <Globe className="h-3.5 w-3.5" /> Public Groups
                  </button>
                </div>
                {groupDirectoryView === 'public' && (
                  <div className="relative">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-emerald-700/70" />
                    <Input
                      value={publicGroupSearch}
                      onChange={(e) => setPublicGroupSearch(e.target.value)}
                      placeholder="Search public groups to join..."
                      className="pl-10 pr-8 h-10 text-[14px] bg-white border border-emerald-200 shadow-[0_4px_14px_-6px_rgba(16,185,129,0.25)] rounded-full focus-visible:ring-2 focus-visible:ring-emerald-500/30"
                    />
                    {publicGroupSearch && (
                      <button
                        type="button"
                        onClick={() => setPublicGroupSearch('')}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                        title="Clear public group search"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* World Square Featured Card, pinned above scrollable list */}
          {(chatFilter === 'all' || chatFilter === 'groups') && (
            <div className="px-3 pb-1.5 shrink-0 relative z-10">
              <div
                onClick={openWorldChat}
                className={`relative overflow-hidden rounded-[18px] px-3 py-1.5 cursor-pointer transition-all flex items-center gap-2.5 border border-l-[4px] border-l-[#D4AF37] shadow-[0_4px_14px_-6px_rgba(15,27,45,0.14)] ${
                  activeChatOpen && activeTab === 'world'
                    ? 'bg-gradient-to-r from-[#FDFBF2] via-[#F5F8FF] to-[#E6EFFD] border-[#D4AF37]'
                    : 'bg-gradient-to-r from-white via-[#F5F9FF] to-[#E7EFFD] border-white/90 hover:shadow-[0_8px_18px_-6px_rgba(15,27,45,0.18)]'
                }`}
              >
                {/* 3D Blue Globe with Gold Orbital Ring */}
                <div className="relative h-8 w-8 shrink-0 flex items-center justify-center">
                  <svg viewBox="0 0 64 64" className="h-8 w-8 drop-shadow-sm" aria-hidden="true">
                    <defs>
                      <radialGradient id="wsGlobe" cx="35%" cy="30%" r="70%">
                        <stop offset="0%" stopColor="#60A5FA" />
                        <stop offset="55%" stopColor="#1D4ED8" />
                        <stop offset="100%" stopColor="#0B1F52" />
                      </radialGradient>
                      <linearGradient id="wsGoldRing" x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="#B08A1E" />
                        <stop offset="50%" stopColor="#F8E49B" />
                        <stop offset="100%" stopColor="#D4AF37" />
                      </linearGradient>
                    </defs>
                    <circle cx="32" cy="32" r="22" fill="url(#wsGlobe)" />
                    <path d="M22 18c4 2 6 6 3 10-2 3 2 6 1 10-1 3-5 4-7 1-3-4-4-12 3-21zM36 16c5 1 10 6 10 12 0 4-3 7-6 8-2 1-3 5-5 6-3 1-5-2-3-6 2-4 1-7-2-10-2-2 1-11 6-10z" fill="#93C5FD" opacity="0.55" />
                    <ellipse cx="32" cy="35" rx="28" ry="8.5" transform="rotate(-14 32 35)" fill="none" stroke="url(#wsGoldRing)" strokeWidth="3.2" strokeLinecap="round" />
                  </svg>
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-[14px] font-extrabold text-[#0F1B2D] truncate">World Square</span>
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded-full bg-[#E8F0FE] text-[#1044B2] text-[9.5px] font-bold shrink-0">
                        <Users className="h-2.5 w-2.5" />
                        <span>World Chat</span>
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100/90 px-1.5 py-0.2 rounded-full">Live</span>
                      <ChevronRight className="h-3.5 w-3.5 text-[#1044B2]" />
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-[#1D4ED8] mt-0.5 font-medium min-w-0">
                    <Radio className="h-3 w-3 text-emerald-600 animate-pulse shrink-0" />
                    <span className="truncate">{worldPreviewText}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Scrollable Conversations List */}
          <div className="flex-1 overflow-y-auto px-3 space-y-2.5 pb-24 md:pb-20">
            {/* User-facing End-to-End Encryption Banner (Shown when in DMs filter) */}
            {chatFilter === 'dms' && (
              <div className="m-2.5 p-2 bg-amber-50/80 border border-amber-200/80 rounded-xl text-center text-[12px] text-[#3B6FE0] flex items-center justify-center gap-1.5 shadow-2xs">
                <Lock className="h-3 w-3 text-emerald-600 shrink-0" />
                <span><strong>End-to-End Encrypted</strong> · Messages in direct chats are private and secure</span>
              </div>
            )}

            {/* Admin Vault Indicator */}
            {isAdmin && (chatFilter === 'all' || chatFilter === 'admin_dms') && (
              <div className="mx-2.5 my-2 px-2.5 py-1.5 bg-[#16233A] border border-[#223250] rounded-xl text-[12px] text-amber-300 flex items-center justify-between shadow-xs">
                <span className="font-bold flex items-center gap-1.5">
                  <Shield className="h-3.5 w-3.5 text-amber-400" /> Admin Vault Active ({dms.length} DMs)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setBroadcastOpen(true)}
                    className="px-2 py-0.5 rounded-md bg-amber-500 text-[#16233A] hover:bg-amber-400 font-bold cursor-pointer text-[12px] flex items-center gap-1"
                  >
                    <Megaphone className="h-3 w-3" />
                    Broadcast
                  </button>
                  <button
                    type="button"
                    onClick={fetchAdminDMs}
                    className="underline text-amber-400 hover:text-white cursor-pointer text-[12px]"
                  >
                    Sync Platform DMs
                  </button>
                </div>
              </div>
            )}

            {/* DMs List (Shown in 'all' or 'dms' filters) */}
            {(chatFilter === 'all' || chatFilter === 'dms') &&
              dms
                .filter((dm) =>
                  dm.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                  (dm.lastMessage && dm.lastMessage.toLowerCase().includes(searchQuery.toLowerCase()))
                )
                .map((dm) => {
                  const isSelected = activeChatOpen && activeTab === 'dms' && activeDM?.id === dm.id
                  const peerId =
                    dm.otherUserId ||
                    (dm.channelId?.startsWith('dm-')
                      ? dm.channelId
                          .replace(/^dm-/, '')
                          .split('__')
                          .find((p) => p !== user?.id) || ''
                      : '')
                  const hasOngoingDeal = Boolean(peerId && ongoingDealPeerIds.has(peerId))
                  return (
                    <div
                      key={dm.id}
                      onClick={() => openDMChat(dm)}
                      className={`px-3.5 py-3 rounded-[20px] cursor-pointer transition-all flex items-center gap-3 border shadow-[0_4px_16px_-6px_rgba(15,27,45,0.1)] hover:shadow-[0_8px_22px_-6px_rgba(15,27,45,0.16)] ${
                        isSelected
                          ? hasOngoingDeal
                            ? 'bg-emerald-50/90 border-emerald-500 ring-1 ring-emerald-500/30'
                            : 'bg-[#F0F5FF] border-[#1044B2] ring-1 ring-[#1044B2]/30'
                          : hasOngoingDeal
                          ? 'bg-emerald-50/60 border-emerald-200/80 hover:bg-emerald-50/90'
                          : 'bg-white/95 border-white/90 hover:bg-white'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          const targetId =
                            dm.otherUserId ||
                            (dm.channelId?.startsWith('dm-')
                              ? dm.channelId
                                  .replace(/^dm-/, '')
                                  .split('__')
                                  .find((p) => p !== user?.id) || ''
                              : '')
                          if (targetId && dm.role !== 'ADMIN') {
                            handleOpenUserProfile(targetId, dm.name, dm.role)
                          } else {
                            openDMChat(dm)
                          }
                        }}
                        title={dm.role !== 'ADMIN' ? `View ${dm.name}'s profile` : undefined}
                        className="relative h-11 w-11 rounded-full bg-[#1044B2] text-white flex items-center justify-center font-bold text-[14px] shrink-0 shadow-sm overflow-hidden hover:ring-2 hover:ring-[#1044B2]/40 transition cursor-pointer"
                      >
                        {dm.avatarUrl ? (
                          <img src={dm.avatarUrl} alt={dm.name} className="h-full w-full object-cover" />
                        ) : (
                          dm.name.substring(0, 2).toUpperCase()
                        )}
                        {dm.verified && (
                          <CheckCircle2 className="h-3.5 w-3.5 text-amber-300 absolute -bottom-0.5 -right-0.5 bg-[#1044B2] rounded-full ring-1 ring-white" />
                        )}
                      </button>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-[15px] font-bold text-[#0F1B2D] truncate">{dm.name}</span>
                            {hasOngoingDeal && (
                              <span
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300/80 text-[10px] font-extrabold shrink-0"
                                title="Negotiation / Deal in progress"
                              >
                                <Handshake className="h-3 w-3" />
                                <span>Deal</span>
                              </span>
                            )}
                          </div>
                          <span className="inline-flex items-center gap-1 text-[12px] text-[#1044B2] shrink-0 font-semibold">
                            <span>{dm.lastTime || 'Active now'}</span>
                            <ChevronRight className="h-3.5 w-3.5 text-[#1044B2]" />
                          </span>
                        </div>
                        {dm.listingTitle && (
                          <div className="mt-0.5">
                            <span className="text-[10.5px] text-[#1044B2] truncate max-w-[160px] inline-block font-semibold bg-[#E8F0FE] px-1.5 py-0.2 rounded-full">
                              {dm.listingTitle}
                            </span>
                          </div>
                        )}
                        <div className="flex items-center justify-between gap-2 mt-0.5 min-w-0">
                          <div className="flex items-center gap-1 min-w-0 flex-1">
                            {dm.lastMessageFromMe && (
                              dm.lastMessageStatus === 'read' ? (
                                <CheckCheck className="h-3.5 w-3.5 text-[#34B7F1] shrink-0" aria-label="Read" />
                              ) : dm.lastMessageStatus === 'delivered' ? (
                                <CheckCheck className="h-3.5 w-3.5 text-[#8696A0] shrink-0" aria-label="Delivered" />
                              ) : (
                                <Check className="h-3.5 w-3.5 text-[#8696A0] shrink-0" aria-label="Sent" />
                              )
                            )}
                            <p
                              className={`text-[13px] truncate ${
                                (dm.unreadCount || 0) > 0
                                  ? 'font-semibold text-[#0F1B2D]'
                                  : 'text-[#5F7291]'
                              }`}
                            >
                              {dm.lastMessage || 'Tap to send a direct message'}
                            </p>
                          </div>
                          {(dm.unreadCount || 0) > 0 && (
                            <span className="min-w-[20px] h-[20px] px-1.5 rounded-full bg-emerald-600 text-white text-[11px] font-extrabold flex items-center justify-center shrink-0 shadow-xs">
                              {(dm.unreadCount || 0) > 99 ? '99+' : dm.unreadCount}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  )
                })}

            {/* Groups List (Shown in 'all' or 'groups' filters — only joined groups unless searching for public groups) */}
            {(chatFilter === 'all' || (chatFilter === 'groups' && groupDirectoryView === 'mine')) &&
              myGroupChats
                .filter((g) => {
                  const q = searchQuery.trim().toLowerCase()
                  if (!q) return true
                  return (
                    (g.name || '').toLowerCase().includes(q) ||
                    (g.description || '').toLowerCase().includes(q) ||
                    (g.lastMessage || '').toLowerCase().includes(q)
                  )
                })
                .map((g) => (
                  <div
                    key={`gc-${g.id}`}
                    onClick={() => {
                      setMyGroupChats((prev) =>
                        prev.map((item) => (item.id === g.id ? { ...item, unreadCount: 0 } : item))
                      )
                      openPrivateGroupsWorkspace({ groupId: g.id, inviteToken: null, callId: null, create: false })
                    }}
                    className="px-3.5 py-3 rounded-[20px] bg-white/95 border border-white/90 shadow-[0_4px_16px_-6px_rgba(15,27,45,0.1)] hover:shadow-[0_8px_22px_-6px_rgba(15,27,45,0.16)] hover:bg-white cursor-pointer transition-all flex items-center gap-3"
                  >
                    <div className="relative h-11 w-11 rounded-full bg-[#1044B2] text-white flex items-center justify-center font-bold text-[15px] shrink-0 shadow-sm overflow-hidden">
                      {g.avatarUrl ? (
                        <img src={g.avatarUrl} alt={g.name} className="h-full w-full object-cover" />
                      ) : (
                        <Users className="h-5 w-5 text-white/90" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[15px] font-bold text-[#0F1B2D] truncate flex items-center gap-1.5">
                          {g.isPrivate === false ? (
                            <Globe className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                          ) : (
                            <Lock className="h-3.5 w-3.5 text-[#5F7291] shrink-0" />
                          )}
                          <span className="truncate">{g.name}</span>
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {g.unreadCount > 0 && (
                            <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#1044B2] text-white text-[10px] font-extrabold flex items-center justify-center">
                              {g.unreadCount > 99 ? '99+' : g.unreadCount}
                            </span>
                          )}
                          <ChevronRight className="h-3.5 w-3.5 text-[#1044B2]" />
                        </div>
                      </div>
                      <p className="text-[13px] text-[#5F7291] truncate mt-0.5">
                        {g.lastMessage || g.description || `${g.memberCount || 1} members`}
                      </p>
                    </div>
                  </div>
                ))}

            {(chatFilter === 'all' || (chatFilter === 'groups' && groupDirectoryView === 'mine')) &&
              searchQuery.trim().length > 0 &&
              publicGroupChats
                .filter(
                  (pg) =>
                    !pg.isMember &&
                    ((pg.name || '').toLowerCase().includes(searchQuery.trim().toLowerCase()) ||
                      (pg.description || '').toLowerCase().includes(searchQuery.trim().toLowerCase()))
                )
                .map((pg) => (
                  <div
                    key={`pub-${pg.id}`}
                    className="p-3 sm:p-3.5 transition flex items-center gap-3 hover:bg-[#F6F9FF]"
                  >
                    <div className="relative h-11 w-11 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white flex items-center justify-center font-bold text-[15px] shrink-0 shadow-sm overflow-hidden">
                      {pg.avatarUrl ? (
                        <img src={pg.avatarUrl} alt={pg.name} className="h-full w-full object-cover" />
                      ) : (
                        <Globe className="h-5 w-5 text-white/90" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[15px] font-bold text-[#0F1B2D] truncate">{pg.name}</span>
                        <span className="text-[10.5px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 shrink-0">
                          Public
                        </span>
                      </div>
                      <p className="text-[12.5px] text-[#5F7291] truncate mt-0.5">
                        {pg.memberCount} member{pg.memberCount === 1 ? '' : 's'}
                        {pg.description ? ` · ${pg.description}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={joiningPublicGroupId === pg.id}
                      onClick={() => handleJoinPublicGroupFromList(pg.id)}
                      className="h-8 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[12px] font-bold shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      {joiningPublicGroupId === pg.id ? 'Joining…' : pg.requireApproval ? 'Request' : 'Join'}
                    </button>
                  </div>
                ))}

            {(chatFilter === 'all' || (chatFilter === 'groups' && groupDirectoryView === 'mine')) &&
              groups
                .filter((grp) => {
                  const q = searchQuery.trim().toLowerCase()
                  if (!q) return Boolean(grp.hasJoined)
                  return (
                    grp.name.toLowerCase().includes(q) ||
                    grp.category.toLowerCase().includes(q) ||
                    (grp.desc && grp.desc.toLowerCase().includes(q)) ||
                    (grp.lastMessage && grp.lastMessage.toLowerCase().includes(q))
                  )
                })
                .map((grp) => {
                  const isSelected = activeChatOpen && activeTab === 'groups' && activeGroup?.id === grp.id
                  return (
                    <div
                      key={grp.id}
                      onClick={() => openGroupChat(grp)}
                      className={`p-3 sm:p-3.5 cursor-pointer transition flex items-start gap-3 hover:bg-[#F6F9FF] ${
                        isSelected ? 'bg-[#F6F9FF] border-l-4 border-l-[#3B6FE0]' : ''
                      }`}
                    >
                      <div className="relative h-11 w-11 rounded-2xl bg-gradient-to-br from-emerald-700 to-teal-800 text-white flex items-center justify-center font-bold text-[15px] shrink-0 shadow-sm">
                        <Users className="h-5 w-5 text-emerald-200" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[15px] font-bold text-[#0F1B2D] truncate">{grp.name}</span>
                          <span className="text-[12px] text-[#5F7291] shrink-0 font-medium">{grp.lastTime || 'Active'}</span>
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 flex-wrap">
                          <span className="text-[11px] font-bold px-1.5 py-0.2 rounded bg-amber-100 text-[#3B6FE0]">
                            {grp.category}
                          </span>
                          <span className="text-[11px] text-[#5F7291]">
                            {grp.membersCount} members
                          </span>
                          {grp.status === 'SUSPENDED' ? (
                            <span className="text-[11px] font-bold px-1.5 py-0.2 rounded bg-amber-100 text-amber-900 flex items-center gap-0.5">
                              <AlertTriangle className="h-2.5 w-2.5 text-amber-600" /> Suspended
                            </span>
                          ) : grp.status === 'BANNED' ? (
                            <span className="text-[11px] font-bold px-1.5 py-0.2 rounded bg-rose-100 text-rose-900 flex items-center gap-0.5">
                              <ShieldAlert className="h-2.5 w-2.5 text-rose-600" /> Banned
                            </span>
                          ) : grp.hasJoined ? (
                            <span className="text-[11px] font-bold px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 flex items-center gap-0.5">
                              <Check className="h-2.5 w-2.5 text-emerald-600" /> Joined
                            </span>
                          ) : (
                            <span className="text-[11px] font-bold px-1.5 py-0.2 rounded bg-slate-100 text-slate-700">
                              Public Group
                            </span>
                          )}
                        </div>
                        <p className="text-[13px] text-[#5F7291] truncate mt-1">
                          {grp.lastMessage || grp.desc}
                        </p>
                      </div>
                    </div>
                  )
                })}

            {/* Seller Support Chats List (admin only, 'sellers' filter) */}
            {isAdmin && chatFilter === 'sellers' && (
              <div>
                <div className="m-2.5 p-2.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-900/60 rounded-xl text-center text-[12px] text-amber-900 dark:text-amber-200 flex items-center justify-between shadow-2xs">
                  <span className="font-bold flex items-center gap-1.5">
                    <Briefcase className="h-3.5 w-3.5 text-amber-600" />
                    <span>Seller Support Chats ({sellerThreads.length})</span>
                  </span>
                  <button
                    onClick={fetchSellerThreads}
                    className="underline text-amber-700 dark:text-amber-400 hover:text-amber-900 font-semibold cursor-pointer"
                  >
                    Sync
                  </button>
                </div>
                <div className="px-2 space-y-1 pb-3">
                  {loadingSellers && sellerThreads.length === 0 ? (
                    <p className="text-center text-xs text-slate-500 dark:text-slate-400 py-6">
                      Loading seller chats…
                    </p>
                  ) : sellerThreads.length === 0 ? (
                    <p className="text-center text-xs text-slate-500 dark:text-slate-400 py-6">
                      No seller support chats yet.
                    </p>
                  ) : (
                    sellerThreads.map((t: any) => (
                      <button
                        key={t.channelId}
                        type="button"
                        onClick={() => openSellerThread(t)}
                        className="w-full text-left p-2.5 rounded-xl hover:bg-white/80 dark:hover:bg-white/5 border border-transparent hover:border-[#DCE7F7] cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[13px] font-bold text-[#0F1B2D] dark:text-[#EAF2FF] truncate">
                            {t.user?.fullName || t.user?.email || t.userId}
                          </span>
                          <span className="text-[10px] text-slate-400 shrink-0">
                            {t.lastTime
                              ? new Date(t.lastTime).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })
                              : ''}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {t.lastMessage || ''}
                        </p>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* Admin DM Surveillance List (Shown only in 'admin_dms' filter) */}
            {isAdmin && chatFilter === 'admin_dms' && (
              <div>
                <div className="m-2.5 p-2.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-900/60 rounded-xl text-center text-[12px] text-rose-900 dark:text-rose-200 flex items-center justify-between shadow-2xs">
                  <span className="font-bold flex items-center gap-1.5">
                    <Shield className="h-3.5 w-3.5 text-rose-600 animate-pulse" />
                    <span>Admin Oversight Vault ({adminDMs.length} Active DMs)</span>
                  </span>
                  <button
                    onClick={fetchAdminDMs}
                    className="underline text-rose-700 dark:text-rose-400 hover:text-rose-900 font-semibold cursor-pointer"
                  >
                    Sync
                  </button>
                </div>

                {/* Admin directory: sellers with their listings */}
                <div className="border-b border-[#DCE7F7]/60 bg-emerald-50/40 dark:bg-emerald-950/20">
                  <div className="px-3 py-2 flex items-center justify-between">
                    <span className="text-[12px] font-extrabold uppercase tracking-wider text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                      <Briefcase className="h-3.5 w-3.5" />
                      Sellers
                    </span>
                    <button
                      type="button"
                      onClick={fetchAdminListers}
                      className="underline text-emerald-700 hover:text-emerald-900 font-semibold cursor-pointer text-[12px]"
                    >
                      {loadingAdminListers ? 'Loading…' : 'Sync'}
                    </button>
                  </div>
                  <div className="px-2.5 pb-2">
                    <Input
                      value={adminListerQuery}
                      onChange={(e) => setAdminListerQuery(e.target.value)}
                      placeholder="Search sellers by name, email, phone..."
                      className="h-8 text-[13px] bg-white border-[#DCE7F7] rounded-lg"
                    />
                  </div>
                  <div className="max-h-64 overflow-y-auto divide-y divide-[#DCE7F7]/40">
                    {adminListers
                      .filter((l) => {
                        const q = adminListerQuery.toLowerCase()
                        if (!q) return true
                        return (
                          (l.fullName || '').toLowerCase().includes(q) ||
                          (l.email || '').toLowerCase().includes(q) ||
                          (l.phone || '').toLowerCase().includes(q) ||
                          (l.listings || []).some((li: any) => (li.title || '').toLowerCase().includes(q))
                        )
                      })
                      .map((lister) => (
                        <div key={lister.id} className="p-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <div className="h-8 w-8 rounded-full bg-emerald-700 text-white flex items-center justify-center text-[12px] font-bold shrink-0">
                                {(lister.fullName || lister.email || 'U').substring(0, 2).toUpperCase()}
                              </div>
                              <div className="min-w-0">
                                <div className="text-[13px] font-bold text-[#0F1B2D] truncate">
                                  {lister.fullName || lister.email || 'User'}
                                </div>
                                <div className="flex items-center gap-1 mt-0.5">
                                  <span className="text-[11px] text-[#5F7291]">
                                    {lister.listingsCount || 0} listing{(lister.listingsCount || 0) === 1 ? '' : 's'}
                                  </span>
                                </div>
                              </div>
                            </div>
                            <Button
                              size="sm"
                              onClick={() => handleSelectUserToDM(lister)}
                              className="h-6 text-[12px] bg-emerald-700 hover:bg-emerald-600 text-white px-2 shrink-0 cursor-pointer"
                            >
                              <MessageSquare className="h-3 w-3 mr-1" />
                              Message
                            </Button>
                          </div>
                          {(lister.listings || []).length > 0 && (
                            <div className="mt-1.5 space-y-1">
                              {lister.listings.slice(0, 3).map((li: any) => (
                                <button
                                  key={li.id}
                                  type="button"
                                  onClick={() => handleDiscussListerListing(lister, li)}
                                  className="w-full text-left px-2 py-1 rounded-lg bg-white border border-[#DCE7F7]/70 hover:border-emerald-500 transition flex items-center justify-between gap-2 cursor-pointer"
                                  title="Open a DM with this listing attached"
                                >
                                  <span className="text-[12px] text-[#0F1B2D] truncate">
                                    🏠 {li.title || 'Listing'}
                                    {li.area ? ` · ${li.area}` : ''}
                                  </span>
                                  <span className="text-[11px] font-bold text-emerald-700 shrink-0">
                                    Discuss
                                  </span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    {!loadingAdminListers && adminListers.length === 0 && (
                      <div className="p-4 text-center text-[12px] text-[#5F7291]">
                        No sellers registered yet.
                      </div>
                    )}
                  </div>
                </div>

                <div className="divide-y divide-[#DCE7F7]/50">
                  {adminDMs
                    .filter((dm) =>
                      dm.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
                      (dm.lastMessage && dm.lastMessage.toLowerCase().includes(searchQuery.toLowerCase()))
                    )
                    .map((dm) => {
                      const isSelected = activeChatOpen && activeTab === 'admin_dms' && currentChannelId === dm.channelId
                      return (
                        <div
                          key={dm.id}
                          onClick={() => openAdminDMChat(dm)}
                          className={`p-3 cursor-pointer transition flex items-start gap-3 hover:bg-rose-50/40 ${
                            isSelected ? 'bg-rose-100/70 border-l-4 border-l-rose-700' : ''
                          }`}
                        >
                          <div className="relative h-10 w-10 rounded-full bg-rose-700 text-white flex items-center justify-center font-bold text-[15px] shrink-0 shadow-xs">
                            <MessageSquare className="h-4 w-4" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between">
                              <span className="text-[15px] font-bold text-[#0F1B2D] truncate">
                                {dm.title}
                              </span>
                              <span className="text-[12px] text-[#5F7291] shrink-0">
                                {dm.lastTime ? new Date(dm.lastTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Active'}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              <span className="text-[11px] font-bold px-1.5 py-0.2 rounded bg-rose-100 text-rose-800">
                                {dm.messageCount} msgs
                              </span>
                              <span className="text-[12px] text-[#3B6FE0] truncate">
                                {dm.senderName}
                              </span>
                            </div>
                            <p className="text-[13px] text-[#5F7291] truncate mt-1">
                              {dm.lastMessage || 'Direct inquiry'}
                            </p>
                          </div>
                        </div>
                      )
                    })}

                  {adminDMs.length === 0 && (
                    <div className="p-8 text-center text-[#5F7291]">
                      <Shield className="h-8 w-8 mx-auto text-rose-700/40 mb-2" />
                      <p className="text-[15px] font-semibold">
                        {loadingAdminDMs ? 'Loading platform DMs...' : 'No private direct messages on platform yet'}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Public Group Discovery (Groups → Public Groups) */}
            {chatFilter === 'groups' && groupDirectoryView === 'public' && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between px-1 pt-1">
                  <span className="text-[12px] font-extrabold uppercase tracking-wider text-emerald-700 flex items-center gap-1.5">
                    <Globe className="h-3.5 w-3.5" /> Public Groups
                  </span>
                  <span className="text-[11px] font-semibold text-[#5F7291]">
                    {loadingPublicGroupChats ? 'Searching…' : `${publicGroupResultCount} found`}
                  </span>
                </div>

                {loadingPublicGroupChats && publicGroupResultCount === 0 && (
                  <div className="p-8 text-center text-[#5F7291]">
                    <Loader2 className="h-6 w-6 animate-spin text-emerald-600 mx-auto mb-2" />
                    <p className="text-[14px] font-semibold">Searching public groups…</p>
                  </div>
                )}

                {!loadingPublicGroupChats && publicGroupResultCount === 0 && (
                  <div className="p-8 text-center text-[#5F7291] rounded-[20px] bg-white/95 border border-white/90">
                    <Globe className="h-8 w-8 mx-auto text-emerald-600/40 mb-2" />
                    <p className="text-[15px] font-semibold text-[#0F1B2D]">
                      {publicGroupSearch.trim()
                        ? `No public groups match “${publicGroupSearch.trim()}”`
                        : 'No public groups to discover yet'}
                    </p>
                    <p className="text-[13px] text-[#5F7291] mt-1">
                      {publicGroupSearch.trim()
                        ? 'Try a different name or topic, or browse all public groups.'
                        : 'Public groups created on Mapstar will appear here for anyone to join.'}
                    </p>
                    {publicGroupSearch.trim() && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setPublicGroupSearch('')}
                        className="mt-3 h-8 text-[13px] font-semibold cursor-pointer"
                      >
                        Clear search
                      </Button>
                    )}
                  </div>
                )}

                {matchingPublicGroupChats.map((pg) => (
                  <div
                    key={`pub-${pg.id}`}
                    className="px-3.5 py-3 rounded-[20px] bg-white/95 border border-white/90 shadow-[0_4px_16px_-6px_rgba(15,27,45,0.1)] hover:shadow-[0_8px_22px_-6px_rgba(15,27,45,0.16)] transition-all flex items-center gap-3"
                  >
                    <div className="relative h-11 w-11 rounded-full bg-gradient-to-br from-emerald-600 to-teal-700 text-white flex items-center justify-center font-bold text-[15px] shrink-0 shadow-sm overflow-hidden">
                      {pg.avatarUrl ? (
                        <img src={pg.avatarUrl} alt={pg.name} className="h-full w-full object-cover" />
                      ) : (
                        <Globe className="h-5 w-5 text-white/90" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[15px] font-bold text-[#0F1B2D] truncate">{pg.name}</span>
                        <span className="text-[10.5px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 shrink-0">
                          Public
                        </span>
                      </div>
                      <p className="text-[13px] text-[#5F7291] truncate mt-0.5">
                        {pg.memberCount} member{pg.memberCount === 1 ? '' : 's'}
                        {pg.description ? ` · ${pg.description}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={joiningPublicGroupId === pg.id}
                      onClick={() => handleJoinPublicGroupFromList(pg.id)}
                      className="h-8 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[12px] font-bold shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      {joiningPublicGroupId === pg.id ? 'Joining…' : pg.requireApproval ? 'Request' : 'Join'}
                    </button>
                  </div>
                ))}

                {matchingLegacyPublicGroups.map((grp) => (
                  <div
                    key={`pub-community-${grp.id}`}
                    className="px-3.5 py-3 rounded-[20px] bg-white/95 border border-white/90 shadow-[0_4px_16px_-6px_rgba(15,27,45,0.1)] hover:shadow-[0_8px_22px_-6px_rgba(15,27,45,0.16)] transition-all flex items-center gap-3"
                  >
                    <div className="relative h-11 w-11 rounded-full bg-gradient-to-br from-emerald-700 to-teal-800 text-white flex items-center justify-center font-bold text-[15px] shrink-0 shadow-sm">
                      <Users className="h-5 w-5 text-emerald-200" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[15px] font-bold text-[#0F1B2D] truncate">{grp.name}</span>
                        <span className="text-[10.5px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-[#3B6FE0] shrink-0">
                          {grp.category}
                        </span>
                        {grp.status === 'SUSPENDED' && (
                          <span className="text-[10.5px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 shrink-0">
                            Suspended
                          </span>
                        )}
                      </div>
                      <p className="text-[13px] text-[#5F7291] truncate mt-0.5">
                        {grp.membersCount} member{grp.membersCount === 1 ? '' : 's'}
                        {grp.desc ? ` · ${grp.desc}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={joiningLegacyGroupId === grp.id || grp.status === 'SUSPENDED'}
                      onClick={() => handleJoinLegacyPublicGroupFromList(grp)}
                      className="h-8 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[12px] font-bold shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      {joiningLegacyGroupId === grp.id ? 'Joining…' : 'Join'}
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Empty States when filtering specifically */}
            {chatFilter === 'all' && dms.length === 0 && totalJoinedGroupsCount === 0 && !searchQuery.trim() && (
              <div className="p-8 text-center text-[#5F7291]">
                <MessageSquare className="h-8 w-8 mx-auto text-[#3B6FE0]/40 mb-2" />
                <p className="text-[15px] font-semibold">No private chats yet</p>
                <p className="text-[13px] text-[#5F7291] mt-1">
                  World Square is live — jump in, or start a private chat with a seller or member.
                </p>
                <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                  <Button
                    size="sm"
                    onClick={openWorldChat}
                    className="h-8 bg-[#3B6FE0] hover:bg-[#2A54BF] text-white text-[15px] font-semibold cursor-pointer"
                  >
                    <Globe className="h-3.5 w-3.5 mr-1" /> Open World Square
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setCreateDMOpen(true)}
                    className="h-8 text-[15px] font-semibold cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5 mr-1" /> New Direct Message
                  </Button>
                </div>
              </div>
            )}

            {chatFilter === 'dms' && dms.length === 0 && (
              <div className="p-8 text-center text-[#5F7291]">
                <MessageSquare className="h-8 w-8 mx-auto text-[#3B6FE0]/40 mb-2" />
                <p className="text-[15px] font-semibold">No direct messages yet</p>
                <p className="text-[13px] text-[#5F7291] mt-1">
                  Start a direct chat with a seller or member.
                </p>
                <Button
                  size="sm"
                  onClick={() => setCreateDMOpen(true)}
                  className="mt-3 h-8 bg-[#3B6FE0] text-white text-[15px] font-semibold cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5 mr-1" /> Start Direct Message
                </Button>
              </div>
            )}

            {chatFilter === 'groups' && groupDirectoryView === 'mine' && totalJoinedGroupsCount === 0 && !searchQuery.trim() && (
              <div className="p-8 text-center text-[#5F7291]">
                <Users className="h-8 w-8 mx-auto text-[#3B6FE0]/40 mb-2" />
                <p className="text-[15px] font-semibold">No groups yet</p>
                <p className="text-[13px] text-[#5F7291] mt-1">
                  Create a group or search for a public group to join.
                </p>
                <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                  <Button
                    size="sm"
                    onClick={() => setGroupDirectoryView('public')}
                    className="h-8 bg-emerald-600 hover:bg-emerald-500 text-white text-[15px] font-semibold cursor-pointer"
                  >
                    <Globe className="h-3.5 w-3.5 mr-1" /> Search Public Groups
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => {
                      if (!user) {
                        onOpenAuth('signup')
                        return
                      }
                      openPrivateGroupsWorkspace({ groupId: null, inviteToken: null, callId: null, create: true })
                    }}
                    className="h-8 bg-[#3B6FE0] text-white text-[15px] font-semibold cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5 mr-1" /> Create Group
                  </Button>
                </div>
              </div>
            )}
          </div>

          {/* Floating Action Button (FAB) for creating new DMs or Groups — Socials only */}
          {active && <div className="absolute bottom-6 right-4 md:right-6 z-40">
            {/* Speed Dial Options Menu */}
            {fabOpen && (
              <div className="mb-3 space-y-2.5 flex flex-col items-end animate-in fade-in slide-in-from-bottom-3 duration-200">
                {/* Option 1: New DM */}
                <button
                  type="button"
                  onClick={() => {
                    setFabOpen(false)
                    setCreateDMOpen(true)
                  }}
                  className="flex items-center gap-2.5 px-4 py-2.5 rounded-2xl bg-white border border-[#DCE7F7] text-[#0F1B2D] shadow-xl hover:bg-amber-50 text-[15px] font-bold cursor-pointer transition-transform hover:scale-105 active:scale-95"
                >
                  <span className="text-[13px] font-bold text-[#3B6FE0]">
                    New Direct Message
                  </span>
                  <div className="h-8 w-8 rounded-xl bg-amber-100 text-[#3B6FE0] flex items-center justify-center shadow-xs">
                    <MessageSquare className="h-4 w-4" />
                  </div>
                </button>

                {/* Option 2: New Group (Private or Public with full features) */}
                <button
                  type="button"
                  onClick={() => {
                    setFabOpen(false)
                    openPrivateGroupsWorkspace({ groupId: null, inviteToken: null, callId: null, create: true })
                  }}
                  className="flex items-center gap-2.5 px-4 py-2.5 rounded-2xl bg-white border border-[#DCE7F7] text-[#0F1B2D] shadow-xl hover:bg-amber-50 text-[15px] font-bold cursor-pointer transition-transform hover:scale-105 active:scale-95"
                >
                  <span className="text-[13px] font-bold text-[#3B6FE0]">
                    New Group
                  </span>
                  <div className="h-8 w-8 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center shadow-xs">
                    <Users className="h-4 w-4" />
                  </div>
                </button>
              </div>
            )}

            {/* Main Floating Trigger Button */}
            <button
              type="button"
              onClick={() => setFabOpen(!fabOpen)}
              className={`h-13 w-13 sm:h-14 sm:w-14 rounded-full bg-[#0B1B3B] text-white border-2 border-[#D4AF37] shadow-[0_8px_24px_-4px_rgba(11,27,59,0.45)] flex items-center justify-center transition-all duration-300 hover:scale-110 active:scale-95 cursor-pointer focus:outline-none ${
                fabOpen ? 'bg-[#1044B2]' : ''
              }`}
              title="Create new DM or Group"
            >
              <MessageSquare className="h-6 w-6 stroke-[2.2]" />
            </button>
          </div>}

          {/* Backdrop to dismiss speed dial when tapped outside */}
          {active && fabOpen && (
            <div
              onClick={() => setFabOpen(false)}
              className="absolute inset-0 z-30 bg-black/20 backdrop-blur-2xs cursor-pointer"
            />
          )}
        </div>

        {/* =======================================================================
            RIGHT PANE: Active Conversation Area
           ======================================================================= */}
        <div
          className={`flex-1 flex flex-col min-w-0 bg-transparent ${
            !activeChatOpen ? 'hidden md:flex items-center justify-center' : 'flex'
          }`}
        >
          {!activeChatOpen ? (
            <div className="text-center p-8 rounded-[26px] bg-white/90 border border-white shadow-[0_8px_28px_-10px_rgba(15,27,45,0.12)] text-[#5F7291] max-w-sm mx-auto">
              <div className="h-16 w-16 mx-auto rounded-full bg-[#1044B2] flex items-center justify-center mb-3 text-white shadow-md">
                <MessageSquare className="h-8 w-8" />
              </div>
              <h3 className="text-base font-extrabold text-[#0F1B2D]">Mapstar Socials</h3>
              <p className="text-[14px] text-[#5F7291] mt-1">
                Select a direct message or group from the list, or tap World Square to start chatting.
              </p>
            </div>
          ) : (
            <>
              {activeTab === 'dms' && activeDM && user && (
                <PinnedDealBanner
                  currentUserId={user.id}
                  currentUserRole={user.role}
                  otherUserId={
                    activeDM.otherUserId ||
                    activeDM.channelId
                      ?.replace('dm-', '')
                      .split('__')
                      .find((p: string) => p !== user.id)
                  }
                  listingId={activeDM.listingId}
                  dealId={activeDM.dealId}
                  onOpenListingDetail={onOpenListingDetail}
                  onDealUpdated={fetchOngoingDeals}
                />
              )}

              {/* Admin DM Surveillance Context Banner */}
              {activeTab === 'admin_dms' && (
                <div className="shrink-0 bg-rose-700 text-white px-3.5 py-2 flex items-center justify-between text-[15px] shadow-xs">
                  <div className="flex items-center gap-2 truncate">
                    <Shield className="h-4 w-4 text-amber-300 animate-pulse shrink-0" />
                    <span className="font-extrabold uppercase tracking-wider text-[12px] bg-rose-900/60 px-1.5 py-0.5 rounded">
                      ADMIN OVERSIGHT
                    </span>
                    <span className="font-medium truncate opacity-95">
                      {selectedAdminDM?.title || currentChannelId}
                    </span>
                  </div>
                  {currentChannelId.startsWith('dm-') && (
                    <button
                      onClick={handleToggleAdminReplies}
                      disabled={togglingAdminReplies}
                      className="shrink-0 ml-2 px-2.5 py-1 bg-white/20 hover:bg-white/30 rounded-lg text-[13px] font-bold cursor-pointer transition disabled:opacity-60"
                      title={
                        adminRepliesEnabled
                          ? 'User can reply in this DM — tap to disable replies'
                          : 'User cannot reply in this DM — tap to enable replies'
                      }
                    >
                      {togglingAdminReplies
                        ? 'Updating…'
                        : adminRepliesEnabled
                        ? 'Replies: On'
                        : 'Replies: Off'}
                    </button>
                  )}
                  <button
                    onClick={() => handleClearActiveDMText(currentChannelId)}
                    className="shrink-0 ml-2 px-2.5 py-1 bg-white/20 hover:bg-white/30 rounded-lg text-[13px] font-bold cursor-pointer transition flex items-center gap-1"
                    title="Purge all messages in this private DM"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Purge DM</span>
                  </button>
                </div>
              )}

              {/* Messages Feed Container with Scroll Position Pinning & Floating Down Arrow */}
              <div className="relative flex-1 min-h-0 flex flex-col">
                {!isChatReady && (
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10 bg-[#F6F9FF]/60 dark:bg-[#0B1220]/60 backdrop-blur-2xs">
                    <Loader2 className="h-6 w-6 animate-spin text-[#3B6FE0]" />
                  </div>
                )}
                <div
                  ref={messagesContainerRef}
                  data-messages-container="true"
                  data-chat-feed="true"
                  data-no-swipe="true"
                  onScroll={handleScroll}
                  className={`flex-1 overflow-y-auto p-3 sm:p-4 ${
                    isChatReady ? 'opacity-100' : 'opacity-0 pointer-events-none'
                  } transition-opacity duration-75`}
                  style={{ overflowAnchor: 'auto' }}
                >
                {/* Active Group / Channel Suspended or Banned Warning & Owner Appeal */}
                {((activeTab === 'groups' && activeGroup && (activeGroup.status === 'SUSPENDED' || activeGroup.status === 'BANNED')) ||
                  (activeTab === 'channels' && activeBroadcast && (activeBroadcast.status === 'SUSPENDED' || activeBroadcast.status === 'BANNED'))) && (
                  <div className="mx-auto max-w-md bg-rose-50 border border-rose-300 rounded-2xl p-4 text-center text-[15px] text-rose-900 shadow-2xs space-y-2 mb-3">
                    <div className="flex items-center justify-center gap-1.5 font-bold text-base text-rose-700">
                      <ShieldAlert className="h-4 w-4" />
                      <span>
                        {(activeGroup?.status || activeBroadcast?.status) === 'BANNED'
                          ? 'Permanently Banned'
                          : 'Temporarily Suspended'}
                      </span>
                    </div>
                    <p className="text-[15px] text-rose-800 leading-relaxed">
                      This {activeGroup ? 'group' : 'channel'} was {(activeGroup?.status || activeBroadcast?.status)?.toLowerCase()} by Mapstar Trust & Safety.
                      {(activeGroup?.moderationReason || activeBroadcast?.moderationReason) && (
                        <span className="block mt-1 font-semibold text-rose-950">
                          Sanction Reason: {activeGroup?.moderationReason || activeBroadcast?.moderationReason}
                        </span>
                      )}
                    </p>

                    {/* Creator Appeal Section: Strictly only the creator can appeal */}
                    {(() => {
                      const isCreator = Boolean(
                        user && (
                          user.role === 'ADMIN' ||
                          (activeGroup && (
                            activeGroup.creatorId === user.id ||
                            activeGroup.createdBy === user.fullName ||
                            activeGroup.createdBy === user.email
                          )) ||
                          (activeBroadcast && (
                            activeBroadcast.creatorId === user.id ||
                            activeBroadcast.createdBy === user.fullName ||
                            activeBroadcast.createdBy === user.email
                          ))
                        )
                      )

                      if (isCreator) {
                        return (
                          <div className="pt-2.5 mt-1 border-t border-rose-200 space-y-2.5">
                            <p className="text-[13px] text-rose-700 font-medium">
                              You are recognized as the creator of this {activeGroup ? 'group' : 'channel'}. You can submit an official appeal to the Admin Review Board to have this sanction lifted.
                            </p>

                            {activeChannelAppeals.length > 0 && (
                              <div className="space-y-2 text-left">
                                {activeChannelAppeals.map((appeal) => (
                                  <div
                                    key={appeal.appealId}
                                    className="rounded-xl bg-white/95 border border-rose-200 p-2.5 space-y-2"
                                  >
                                    <div className="flex items-center justify-between gap-2 text-[12px]">
                                      <span className="font-mono font-bold text-rose-800">
                                        Appeal #{appeal.appealId}
                                      </span>
                                      <span
                                        className={`px-2 py-0.5 rounded-full font-bold ${
                                          appeal.status === 'APPROVED'
                                            ? 'bg-emerald-100 text-emerald-800'
                                            : appeal.status === 'REJECTED'
                                            ? 'bg-rose-100 text-rose-800'
                                            : 'bg-amber-100 text-amber-800'
                                        }`}
                                      >
                                        {appeal.status || 'PENDING'}
                                      </span>
                                    </div>
                                    <p className="text-[13px] text-slate-700 italic">
                                      &ldquo;{appeal.explanation}&rdquo;
                                    </p>
                                    <AppealResponsesList appeal={appeal} />
                                  </div>
                                ))}
                              </div>
                            )}

                            <Button
                              size="sm"
                              onClick={() => {
                                setAppealExplanation('')
                                setAppealPhone(user?.phone || '')
                                setAppealEmail(user?.email || '')
                                setAppealModalOpen(true)
                              }}
                              className="h-8 px-4 bg-rose-600 hover:bg-rose-700 text-white font-bold text-[15px] rounded-xl shadow-xs cursor-pointer inline-flex items-center gap-1.5"
                            >
                              <Scale className="h-3.5 w-3.5" />
                              <span>{activeChannelAppeals.length > 0 ? 'Submit Follow-Up Appeal' : 'Submit Creator Appeal'}</span>
                            </Button>
                          </div>
                        )
                      }

                      return (
                        <div className="pt-2.5 mt-1 border-t border-rose-200">
                          <p className="text-[13px] text-rose-800/80 font-medium">
                            Only the original creator of this {activeGroup ? 'group' : 'channel'} can submit an appeal to the Admin Review Board.
                          </p>
                        </div>
                      )
                    })()}
                  </div>
                )}
                {/* User-facing End-to-End Encryption Banner inside DMs */}
                {activeTab === 'dms' && (
                  <div className="mx-auto max-w-sm bg-amber-50/90 border border-amber-200/90 rounded-2xl p-3 text-center text-[12px] text-[#3B6FE0] shadow-2xs space-y-1 mb-3">
                    <div className="flex items-center justify-center gap-1.5 font-bold text-[15px] text-[#3B6FE0]">
                      <Lock className="h-3.5 w-3.5 text-emerald-600" />
                      <span>End-to-End Encrypted</span>
                    </div>
                    <p className="text-[#5F7291] leading-relaxed">
                      Messages and calls are end-to-end encrypted. No one outside of this chat can read them.
                    </p>
                    {isAdmin && (
                      <div className="pt-1.5 mt-1 border-t border-amber-200/60 text-[11px] font-bold text-amber-800 flex items-center justify-center gap-1.5">
                        <Shield className="h-2.5 w-2.5 text-[#3B6FE0]" />
                        <span>Admin Oversight Mode · Viewing Private DM Transcript</span>
                      </div>
                    )}
                  </div>
                )}
                {loading && messages.length === 0 ? (
                  <div className="text-center py-12 text-[15px] text-[#5F7291]">
                    Loading...
                  </div>
                ) : messages.length === 0 ? (
                  <div className="text-center py-12 text-[15px] text-[#5F7291] space-y-1">
                    {activeTab === 'world' && (
                      <p className="font-semibold text-[#0F1B2D]">Welcome to World Square!</p>
                    )}
                    <p>Be the first to post a message or inquiry!</p>
                  </div>
                ) : (
                  messages.map((msg, index) => {
                    const isMe = user ? msg.senderId === user.id : false
                    const isContinuation = Boolean(
                      index > 0 &&
                        messages[index - 1].senderId === msg.senderId &&
                        new Date(messages[index - 1].createdAt).toDateString() ===
                          new Date(msg.createdAt).toDateString()
                    )
                    const canDelete = isMe || isAdmin
                    const isDeleting = deletingId === msg.id
                    const { lodgeId, replyMeta, callLog, voiceNote, cleanText } = parseLodgeId(msg.content)
                    if (msg.content.startsWith('MAPSTAR_DEAL_NOTICE:')) {
                      return (
                        <div key={msg.id} id={`msg-${msg.id}`} className="flex justify-center my-2 px-4">
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 dark:bg-amber-950/50 border border-amber-300/70 dark:border-amber-800/60 text-amber-800 dark:text-amber-200 px-3 py-1 text-[11px] font-bold text-center shadow-xs">
                            {msg.content.slice('MAPSTAR_DEAL_NOTICE:'.length)}
                          </span>
                        </div>
                      )
                    }
                    const messageLinks = extractMessageLinks(cleanText)
                    const attachedListing = lodgeId
                      ? availableLodges.find((l) => l.id === lodgeId) ||
                        MOCK_LISTINGS.find((l) => l.id === lodgeId) ||
                        null
                      : null

                    return (
                      <SwipeableMessageRow
                        key={msg.id}
                        messageId={msg.id}
                        isMe={isMe}
                        className={index === 0 ? '' : isContinuation ? 'mt-0.5' : 'mt-2'}
                        onSwipeReply={() => handleSwipeReply(msg, cleanText)}
                      >
                        <div
                          id={`msg-${msg.id}`}
                          className={`relative flex flex-col group transition-all duration-300 rounded-xl ${isMe ? 'items-end' : 'items-start'} ${
                            isDeleting ? 'opacity-40 pointer-events-none' : ''
                          }`}
                        >
                        {/* Sender info with WhatsApp-Style Avatar & Clickable Profile (moved to hover overlay for grouped messages) */}
                        <div
                          className={
                            isContinuation
                              ? 'absolute -top-3 right-1 z-20 flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-white/95 dark:bg-slate-900/95 shadow-xs border border-slate-200/60 dark:border-slate-700/60 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition'
                              : 'flex items-center gap-1.5 mb-1 px-1'
                          }
                        >
                          {!isContinuation && !isMe && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                handleOpenUserProfile(msg.senderId, msg.senderName, msg.senderRole)
                              }}
                              className="h-5 w-5 rounded-full bg-amber-200 dark:bg-amber-900/60 text-[#3B6FE0] dark:text-amber-300 flex items-center justify-center font-bold text-[12px] shrink-0 cursor-pointer hover:ring-2 hover:ring-amber-500 transition shadow-2xs"
                              title={`View ${msg.senderName}'s Profile`}
                            >
                              {msg.senderName.charAt(0).toUpperCase()}
                            </button>
                          )}
                          {!isContinuation && (
                            <button
                              type="button"
                              onClick={(e) => {
                                if (!isMe) {
                                  e.stopPropagation()
                                  handleOpenUserProfile(msg.senderId, msg.senderName, msg.senderRole)
                                }
                              }}
                              className={`text-[13px] font-bold text-[#0F1B2D] dark:text-[#EAF2FF] ${
                                !isMe ? 'hover:underline cursor-pointer' : ''
                              }`}
                            >
                              {isMe ? 'You' : msg.senderName}
                            </button>
                          )}
                          {!isContinuation && (
                            <span className="text-[11px] text-[#5F7291]">
                              {new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          )}

                          {/* Copy message (visible on touch devices, hover on desktop) */}
                          {cleanText && (
                            <button
                              type="button"
                              onClick={async () => {
                                const ok = await copyText(cleanText)
                                if (ok) toast.success('Message copied')
                                else toast.error('Could not copy message')
                              }}
                              className="opacity-100 sm:opacity-0 sm:group-hover:opacity-100 text-[#5F7291] hover:text-[#3B6FE0] p-0.5 ml-1 transition cursor-pointer"
                              title="Copy message"
                              aria-label="Copy message"
                            >
                              <Copy className="h-3 w-3" />
                            </button>
                          )}

                          {/* WhatsApp-Style Reply Action Button (always visible on mobile, hover on desktop) */}
                          <button
                            type="button"
                            onClick={() =>
                              handleSwipeReply(
                                msg,
                                cleanText || (lodgeId ? 'Attached listing' : callLog ? 'Voice call' : 'Message')
                              )
                            }
                            className="opacity-100 sm:opacity-0 sm:group-hover:opacity-100 text-[#5F7291] hover:text-[#3B6FE0] p-0.5 ml-1 transition cursor-pointer inline-flex items-center gap-0.5"
                            title="Reply to message (or swipe right)"
                            aria-label="Reply to message"
                          >
                            <Reply className="h-3.5 w-3.5" />
                          </button>

                          {/* Delete message to preserve database space */}
                          {canDelete && (
                            <button
                              onClick={() => handleDeleteMessage(msg.id)}
                              className="opacity-0 group-hover:opacity-100 text-rose-500 hover:text-rose-700 p-0.5 ml-0.5 transition cursor-pointer"
                              title="Delete message from database"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>

                        {/* Bubble */}
                        <div
                          onDoubleClick={() =>
                            handleSwipeReply(
                              msg,
                              cleanText || (voiceNote ? 'Voice note' : lodgeId ? 'Attached listing' : callLog ? 'Voice call' : 'Message')
                            )
                          }
                          className={`max-w-md sm:max-w-lg rounded-[20px] px-4 py-2.5 text-[15px] shadow-[0_4px_14px_-6px_rgba(15,27,45,0.14)] leading-relaxed ${
                            isMe
                              ? 'bg-[#1044B2] text-white rounded-br-sm'
                              : 'bg-white/95 text-[#0F1B2D] border border-white rounded-bl-sm'
                          }`}
                        >
                          {/* Voice Note Player */}
                          {voiceNote && (
                            <div className="mb-0.5">
                              <VoiceNotePlayer
                                src={voiceNote.url}
                                durationSec={voiceNote.durationSec}
                                own={isMe}
                              />
                            </div>
                          )}

                          {/* Call Log Card Display (Feature 5) */}
                          {callLog && (
                            <div className={`flex items-center gap-2.5 p-2 mb-1.5 rounded-xl border ${
                              isMe
                                ? 'bg-amber-950/40 border-amber-600/40 text-amber-100'
                                : 'bg-[#F6F9FF] border-[#DCE7F7] text-[#0F1B2D]'
                            }`}>
                              <div className={`h-8 w-8 rounded-full flex items-center justify-center shrink-0 ${
                                callLog.status === 'COMPLETED'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-rose-100 text-rose-800'
                              }`}>
                                <Phone className="h-4 w-4" />
                              </div>
                              <div className="min-w-0">
                                <div className="font-bold text-[15px]">
                                  {callLog.status === 'COMPLETED'
                                    ? `Voice call · ${Math.floor((callLog.duration || 0) / 60)}m ${(callLog.duration || 0) % 60}s`
                                    : 'Missed voice call'}
                                </div>
                                <div className="text-[12px] opacity-75">End-to-End Encrypted Voice</div>
                              </div>
                            </div>
                          )}

                          {/* Quoted Message Preview with Click-To-Scroll (Feature 6) */}
                          {replyMeta && (
                            <div
                              onClick={() => {
                                const targetEl = document.getElementById(`msg-${replyMeta.id}`)
                                if (targetEl) {
                                  targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' })
                                  targetEl.classList.add('ring-2', 'ring-amber-500', 'bg-amber-100/60')
                                  setTimeout(() => targetEl.classList.remove('ring-2', 'ring-amber-500', 'bg-amber-100/60'), 2200)
                                }
                              }}
                              className={`mb-2 p-2 rounded-xl text-[13px] border-l-4 cursor-pointer transition select-none ${
                                isMe
                                  ? 'bg-amber-950/50 border-amber-400 text-amber-100 hover:bg-amber-950/70'
                                  : 'bg-[#F6F9FF] border-[#3B6FE0] text-[#5F7291] hover:bg-[#EAF1FC]'
                              }`}
                              title="Click to jump to quoted message"
                            >
                              <div className="font-bold flex items-center gap-1 text-[12px] text-amber-500">
                                <MessageCircle className="h-2.5 w-2.5" />
                                <span>{replyMeta.senderName}</span>
                              </div>
                              <p className="line-clamp-2 italic text-[12px] opacity-90 mt-0.5">{replyMeta.text}</p>
                            </div>
                          )}

                          {/* Attached Listing Preview — tapping anywhere opens the listing for
                              both the sender and the receiver, even if this device's
                              catalogue has not loaded that listing yet. */}
                          {lodgeId && (
                            <button
                              type="button"
                              disabled={!onOpenListingDetail}
                              onClick={() => onOpenListingDetail?.(attachedListing?.id || lodgeId)}
                              title={onOpenListingDetail ? 'Open this listing' : 'Listing unavailable'}
                              className={`w-full mb-2 p-2 rounded-xl border flex items-center justify-between gap-2 text-left transition ${
                                onOpenListingDetail ? 'cursor-pointer hover:border-[#3B6FE0]' : 'cursor-default'
                              } ${
                                isMe
                                  ? 'bg-amber-950/40 border-amber-600/40 text-white'
                                  : 'bg-[#F6F9FF] border-[#DCE7F7] text-[#0F1B2D]'
                              }`}
                            >
                              <div className="min-w-0">
                                <span className="text-[11px] font-bold uppercase text-amber-500 block">
                                  Listing Attachment
                                </span>
                                <h5 className="font-bold truncate text-[15px]">
                                  {attachedListing?.title || 'Attached listing'}
                                </h5>
                                <p className="text-[12px] opacity-80">
                                  {attachedListing
                                    ? `${formatNaira(attachedListing.annualRent)}/yr · ${attachedListing.area}`
                                    : 'Tap to open this listing'}
                                </p>
                              </div>
                              <span className="h-6 text-[12px] bg-amber-600 text-white px-2 rounded-md shrink-0 flex items-center gap-0.5 font-bold">
                                View
                                <ChevronRight className="h-3 w-3" />
                              </span>
                            </button>
                          )}

                          {cleanText && (
                            <p className="whitespace-pre-wrap break-words select-text">
                              <RichMessageText text={cleanText} own={isMe} />
                            </p>
                          )}

                          {/* Links inside the message: tappable above, copyable here */}
                          {messageLinks.length > 0 && (
                            <div className="mt-1.5 flex flex-wrap gap-1">
                              {messageLinks.map((link, i) => (
                                <button
                                  key={`${link}-${i}`}
                                  type="button"
                                  onClick={async (e) => {
                                    e.stopPropagation()
                                    const ok = await copyText(normalizeLink(link))
                                    if (ok) {
                                      toast.success(
                                        messageLinks.length > 1 ? `Link ${i + 1} copied` : 'Link copied'
                                      )
                                    } else toast.error('Could not copy link')
                                  }}
                                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9.5px] font-bold border transition cursor-pointer ${
                                    isMe
                                      ? 'border-white/30 bg-white/10 text-white hover:bg-white/20'
                                      : 'border-[#DCE7F7] bg-white text-[#3B6FE0] hover:bg-[#F6F9FF]'
                                  }`}
                                  title={link}
                                >
                                  <Link2 className="h-2.5 w-2.5" />
                                  Copy link{messageLinks.length > 1 ? ` ${i + 1}` : ''}
                                </button>
                              ))}
                            </div>
                          )}

                          {/* Existing Reactions Pill */}
                          {msg.reactions && Object.keys(msg.reactions).length > 0 && (
                            <div className="flex items-center gap-1 mt-1.5 pt-1 border-t border-black/5">
                              {Object.entries(msg.reactions).map(([emoji, count]) =>
                                count > 0 ? (
                                  <span
                                    key={emoji}
                                    onClick={() => handleReaction(msg.id, emoji)}
                                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[12px] bg-amber-50 text-[#3B6FE0] border border-amber-200 cursor-pointer"
                                  >
                                    <span>{emoji}</span>
                                    <span className="font-bold">{count}</span>
                                  </span>
                                ) : null
                              )}
                            </div>
                          )}

                          {/* WhatsApp-style timestamp + delivery/read ticks */}
                          <div
                            className={`mt-1 flex items-center justify-end gap-1 text-[10.5px] leading-none ${
                              isMe ? 'text-white/75' : 'text-[#667781]'
                            }`}
                          >
                            <span>
                              {new Date(msg.createdAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                            {isMe && (() => {
                              const isTemp = msg.id.startsWith('temp-')
                              if (isTemp) {
                                return <Clock className="h-3 w-3 animate-pulse text-white/75" aria-label="Sending" />
                              }
                              if (activeTab === 'dms') {
                                const msgMs = new Date(msg.createdAt).getTime()
                                const readMs = dmReceipt?.peerReadAt ? new Date(dmReceipt.peerReadAt).getTime() : 0
                                const delivMs = dmReceipt?.peerDeliveredAt
                                  ? new Date(dmReceipt.peerDeliveredAt).getTime()
                                  : 0
                                if (readMs >= msgMs) {
                                  return (
                                    <CheckCheck
                                      className="h-3.5 w-3.5 text-[#53BDEB]"
                                      aria-label="Read"
                                    />
                                  )
                                }
                                if (delivMs >= msgMs) {
                                  return (
                                    <CheckCheck
                                      className="h-3.5 w-3.5 text-white/75"
                                      aria-label="Delivered"
                                    />
                                  )
                                }
                                return <Check className="h-3.5 w-3.5 text-white/75" aria-label="Sent" />
                              }
                              return <CheckCheck className="h-3.5 w-3.5 text-white/75" aria-label="Delivered" />
                            })()}
                          </div>
                        </div>

                        {/* Hover Quick Reaction Buttons */}
                        <div className="opacity-0 group-hover:opacity-100 flex items-center gap-1 mt-0.5 px-1 transition">
                          {['👍', '🔥', '🏠', '❤️'].map((emoji) => (
                            <button
                              key={emoji}
                              onClick={() => handleReaction(msg.id, emoji)}
                              className="text-[15px] hover:scale-125 transition p-0.5 cursor-pointer"
                              title={`React with ${emoji}`}
                            >
                              {emoji}
                            </button>
                          ))}
                        </div>
                      </div>
                    </SwipeableMessageRow>
                  )
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Floating Scroll-To-Latest Down Arrow Button */}
              {showScrollBottomBtn && (
                <button
                  onClick={handleScrollToLatest}
                  className="absolute bottom-3 right-4 z-30 h-10 w-10 sm:h-11 sm:w-11 rounded-full bg-[#0B1B3B] border-2 border-[#D4AF37] text-white shadow-xl hover:bg-[#1044B2] hover:scale-105 active:scale-95 transition-all flex items-center justify-center cursor-pointer animate-in fade-in zoom-in-75 duration-200"
                  title="Scroll down to latest messages"
                  aria-label="Scroll down to latest messages"
                >
                  <ChevronDown className="h-5 w-5 stroke-[2.5]" />
                  {unreadCountBelow > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 bg-[#D4AF37] text-[#0B1B3B] text-[12px] font-extrabold px-1.5 py-0.5 rounded-full min-w-4 text-center shadow-xs">
                      {unreadCountBelow > 99 ? '99+' : unreadCountBelow}
                    </span>
                  )}
                </button>
              )}
            </div>

              {/* =========================================================================
                  FLOATING PILL COMPOSER BAR
                 ========================================================================= */}
              <div className="shrink-0 px-3 pb-3 pt-1.5 bg-transparent">
                <div className="rounded-[24px] bg-white/95 backdrop-blur-md border border-white shadow-[0_6px_22px_-8px_rgba(15,27,45,0.14)] p-2 sm:p-2.5">
                {/* Suggestions Dropdown */}
                {showQuickPrompts && (
                  <div className="mb-2 p-2 bg-[#F6F9FF] border border-[#DCE7F7] rounded-xl flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    {[
                      '🔍 Looking for a deal',
                      '🤝 Is this still available?',
                      '🚚 Do you deliver?',
                      '💰 Can we negotiate the price?',
                    ].map((prompt) => (
                      <button
                        key={prompt}
                        onClick={() => {
                          setInput((prev) => (prev ? `${prev} ${prompt}` : prompt))
                          setShowQuickPrompts(false)
                        }}
                        className="px-2.5 py-1 rounded-full text-[12px] font-semibold bg-white border border-[#DCE7F7] text-[#3B6FE0] hover:bg-amber-50 shrink-0 transition cursor-pointer"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                )}

                {/* WhatsApp-Style Quoting / Replying Preview Banner (Feature 6) */}
                {replyingToMessage && (
                  <div className="mb-2 px-3 py-1.5 bg-amber-50 border-l-4 border-[#3B6FE0] rounded-r-xl flex items-center justify-between text-[15px] text-[#0F1B2D] shadow-2xs animate-in fade-in">
                    <div className="min-w-0 pr-2">
                      <span className="font-bold text-[12px] text-[#3B6FE0] block">
                        Replying to {replyingToMessage.senderName}
                      </span>
                      <p className="text-[13px] text-[#5F7291] truncate max-w-sm sm:max-w-md">{replyingToMessage.text}</p>
                    </div>
                    <button
                      onClick={() => setReplyingToMessage(null)}
                      className="p-1 text-[#5F7291] hover:text-[#0F1B2D] cursor-pointer"
                      title="Cancel reply"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                {/* Selected Listing Attachment Banner */}
                {selectedLodgeToAttach && (
                  <div className="mb-2 p-2 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between text-[15px]">
                    <div className="flex items-center gap-2 truncate">
                      <Building2 className="h-3.5 w-3.5 text-[#3B6FE0] shrink-0" />
                      <span className="truncate">
                        Attaching: <strong>{selectedLodgeToAttach.title}</strong>
                      </span>
                    </div>
                    <button
                      onClick={() => setSelectedLodgeToAttach(null)}
                      className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                {/* Locked composer if channel or group is suspended/banned (Feature 2) */}
                {((activeTab === 'groups' && activeGroup && (activeGroup.status === 'SUSPENDED' || activeGroup.status === 'BANNED')) ||
                  (activeTab === 'channels' && activeBroadcast && (activeBroadcast.status === 'SUSPENDED' || activeBroadcast.status === 'BANNED'))) ? (
                  <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-center text-[15px] text-rose-800 font-semibold flex items-center justify-center gap-2">
                    <Lock className="h-4 w-4 text-rose-600" />
                    <span>Messaging locked: This channel is currently {(activeGroup?.status || activeBroadcast?.status || 'suspended').toLowerCase()} by Trust & Safety.</span>
                  </div>
                ) : activeTab === 'groups' && activeGroup && !activeGroup.hasJoined ? (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-center justify-between gap-3 text-[15px] text-[#3B6FE0]">
                    <span className="font-medium truncate">Join this group to send messages and connect with other members.</span>
                    <Button
                      size="sm"
                      onClick={handleJoinGroup}
                      className="h-8 px-4 bg-[#3B6FE0] hover:bg-[#2A54BF] text-white font-bold text-[15px] rounded-lg cursor-pointer shrink-0"
                    >
                      Join Group
                    </Button>
                  </div>
                ) : user && (user.status === 'BANNED' || user.status === 'SUSPENDED') ? (
                  /* Personal Account Banned or Suspended Notice */
                  <div className="p-3 bg-rose-50 border border-rose-300 rounded-xl text-[15px] text-rose-900 font-medium flex flex-col sm:flex-row items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2 text-center sm:text-left">
                      <ShieldAlert className="h-4 w-4 text-rose-700 shrink-0" />
                      <span>Your personal account has been {user.status.toLowerCase()} ({user.suspensionReason || 'Terms of Service violation'}). Chat messaging is disabled.</span>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => setAccountAppealModalOpen(true)}
                      className="h-7 px-3 bg-rose-600 hover:bg-rose-700 text-white font-bold text-[13px] rounded-lg shrink-0 cursor-pointer inline-flex items-center gap-1.5"
                    >
                      <Scale className="h-3 w-3" />
                      <span>Appeal / View Response</span>
                    </Button>
                  </div>
                ) : activeTab === 'channels' && activeBroadcast && (!user || (user.role !== 'ADMIN' && activeBroadcast.creatorId !== user.id && activeBroadcast.createdBy !== user.fullName && activeBroadcast.createdBy !== user.email)) ? (
                  /* Channel messaging permission restriction: Only creator can post (Feature 1) */
                  <div className="p-3 bg-[#F6F9FF] border border-[#DCE7F7] rounded-xl text-center text-[15px] text-[#5F7291] font-medium flex items-center justify-center gap-2">
                    <Radio className="h-4 w-4 text-[#3B6FE0]" />
                    <span>Broadcast Channel: Only the channel creator/owner can post announcements. Subscribers receive drops and alerts.</span>
                  </div>
                ) : isAdminDMBlocked ? (
                  /* Non-admin users can read admin messages but cannot reply or call */
                  <div className="p-3 bg-[#F6F9FF] border border-[#DCE7F7] rounded-xl text-center text-[15px] text-[#5F7291] font-medium flex items-center justify-center gap-2">
                    <Lock className="h-4 w-4 text-[#3B6FE0]" />
                    <span>You cannot message Mapstar Admin here. Please use Help &amp; Support for assistance.</span>
                  </div>
                ) : voiceRecording ? (
                  /* Live Voice Note Recording Bar */
                  <div className="flex items-center gap-2 rounded-full bg-rose-50 border border-rose-200 px-3 py-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-rose-500 animate-pulse shrink-0" />
                    <span className="text-[12.5px] font-bold text-rose-700 truncate">
                      Recording voice note
                    </span>
                    <span className="ml-auto text-[12px] font-extrabold text-rose-600 tabular-nums shrink-0">
                      {Math.floor(voiceRecording.seconds / 60)}:
                      {String(voiceRecording.seconds % 60).padStart(2, '0')}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => finishVoiceRecording(false)}
                      className="h-8 w-8 p-0 text-rose-600 hover:bg-rose-100 rounded-full shrink-0 cursor-pointer"
                      title="Cancel voice note"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      onClick={() => finishVoiceRecording(true)}
                      className="h-8 px-3.5 bg-[#0B1B3B] hover:bg-[#1044B2] text-white border-2 border-[#D4AF37] rounded-full font-bold shrink-0 cursor-pointer shadow-sm"
                      title="Send voice note"
                    >
                      <Send className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ) : (
                  /* Main Form */
                  <form onSubmit={handleSend} className="flex items-center gap-1.5 sm:gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowQuickPrompts(!showQuickPrompts)}
                    className="h-9 w-9 p-0 text-[#3B6FE0] hover:bg-[#F6F9FF] rounded-xl shrink-0 cursor-pointer"
                    title="Quick message phrases"
                  >
                    <Lightbulb className="h-4 w-4" />
                  </Button>

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setAttachModalOpen(true)}
                    className="h-9 w-9 p-0 text-[#3B6FE0] hover:bg-[#F6F9FF] rounded-xl shrink-0 cursor-pointer"
                    title="Attach listing"
                  >
                    <Building2 className="h-4 w-4" />
                  </Button>

                  <EmojiPicker onSelect={insertEmoji} />

                  <Input
                    ref={messageInputRef}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder={
                      user
                        ? `Message ${conversationTitle}…`
                        : 'Sign in to chat with sellers, buyers & members…'
                    }
                    disabled={uploadingVoiceNote}
                    className="h-9.5 text-[15px] bg-[#F4F8FF] border-[#DCE7F7] rounded-full px-4 flex-1 focus:border-[#1044B2]"
                  />

                  {user ? (
                    input.trim() || selectedLodgeToAttach ? (
                      <Button
                        type="submit"
                        disabled={(!input.trim() && !selectedLodgeToAttach) || uploadingVoiceNote}
                        className="h-9.5 px-4 bg-[#0B1B3B] hover:bg-[#1044B2] text-white border-2 border-[#D4AF37] rounded-full font-bold shrink-0 cursor-pointer shadow-sm"
                      >
                        <Send className="h-4 w-4" />
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        disabled={uploadingVoiceNote}
                        onClick={() => void startVoiceRecording()}
                        className="h-9.5 w-9.5 p-0 bg-[#1044B2] hover:bg-[#0B1B3B] text-white rounded-full shrink-0 cursor-pointer shadow-sm flex items-center justify-center"
                        title="Record voice note"
                        aria-label="Record voice note"
                      >
                        {uploadingVoiceNote ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Mic className="h-4 w-4" />
                        )}
                      </Button>
                    )
                  ) : (
                    <Button
                      type="button"
                      onClick={() => onOpenAuth('login')}
                      className="h-9.5 px-4 bg-[#0B1B3B] hover:bg-[#1044B2] text-white border-2 border-[#D4AF37] text-[14px] font-bold rounded-full shrink-0 cursor-pointer shadow-sm"
                    >
                      <LogIn className="h-3.5 w-3.5 mr-1" /> Sign In
                    </Button>
                  )}
                </form>
                )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* =========================================================================
          MODAL 1: Create Group Dialog
         ========================================================================= */}
      <Dialog open={createGroupOpen} onOpenChange={setCreateGroupOpen}>
        <DialogContent className="max-w-md bg-white border-[#DCE7F7] rounded-2xl p-5">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2 text-[#0F1B2D]">
              <Users className="h-5 w-5 text-[#3B6FE0]" />
              Create Public Community Group
              <Badge className="bg-emerald-100 text-emerald-800 text-[12px] border-emerald-300">
                🌐 Public to Everyone
              </Badge>
            </DialogTitle>
            <DialogDescription className="text-[15px] text-[#5F7291]">
              This group will be public and visible to all Mapstar users.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateGroup} className="space-y-3 mt-3">
            <div>
              <label className="text-[15px] font-semibold text-[#0F1B2D] block mb-1">Group Name</label>
              <Input
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder="e.g. Mapstar Deal Hunters"
                className="h-9 text-[15px] bg-[#F6F9FF] border-[#DCE7F7]"
                required
              />
            </div>

            <div>
              <label className="text-[15px] font-semibold text-[#0F1B2D] block mb-1">Campus / Category</label>
              <Input
                value={newGroupCategory}
                onChange={(e) => setNewGroupCategory(e.target.value)}
                placeholder="e.g. IMSU, FUTO, UNN, Roommate Match"
                className="h-9 text-[15px] bg-[#F6F9FF] border-[#DCE7F7]"
                required
              />
            </div>

            <div>
              <label className="text-[15px] font-semibold text-[#0F1B2D] block mb-1">Description</label>
              <Textarea
                value={newGroupDesc}
                onChange={(e) => setNewGroupDesc(e.target.value)}
                placeholder="Describe what members can discuss, share, or report in this group..."
                className="text-[15px] bg-[#F6F9FF] border-[#DCE7F7] resize-none h-20"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setCreateGroupOpen(false)}
                className="h-9 text-[15px] cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                className="h-9 bg-[#3B6FE0] hover:bg-[#2A54BF] text-white text-[15px] font-bold cursor-pointer"
              >
                Create Group
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* =========================================================================
          MODAL 2: Create Channel Dialog
         ========================================================================= */}
      <Dialog open={createChannelOpen} onOpenChange={setCreateChannelOpen}>
        <DialogContent className="max-w-md bg-white border-[#DCE7F7] rounded-2xl p-5">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2 text-[#0F1B2D]">
              <Radio className="h-5 w-5 text-[#3B6FE0]" />
              Create Public Announcement Channel
              <Badge className="bg-emerald-100 text-emerald-800 text-[12px] border-emerald-300">
                📢 Public to Everyone
              </Badge>
            </DialogTitle>
            <DialogDescription className="text-[15px] text-[#5F7291]">
              Broadcast alerts, offers, and updates to all Mapstar members platform-wide.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateChannel} className="space-y-3 mt-3">
            <div>
              <label className="text-[15px] font-semibold text-[#0F1B2D] block mb-1">Channel Name</label>
              <Input
                value={newChannelName}
                onChange={(e) => setNewChannelName(e.target.value)}
                placeholder="e.g. Mapstar Deals &amp; Updates"
                className="h-9 text-[15px] bg-[#F6F9FF] border-[#DCE7F7]"
                required
              />
            </div>

            <div>
              <label className="text-[15px] font-semibold text-[#0F1B2D] block mb-1">Badge / Tag</label>
              <Input
                value={newChannelBadge}
                onChange={(e) => setNewChannelBadge(e.target.value)}
                placeholder="e.g. Verified Sellers, Daily Deals"
                className="h-9 text-[15px] bg-[#F6F9FF] border-[#DCE7F7]"
                required
              />
            </div>

            <div>
              <label className="text-[15px] font-semibold text-[#0F1B2D] block mb-1">Description</label>
              <Textarea
                value={newChannelDesc}
                onChange={(e) => setNewChannelDesc(e.target.value)}
                placeholder="What announcements will subscribers receive in this channel?"
                className="text-[15px] bg-[#F6F9FF] border-[#DCE7F7] resize-none h-20"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setCreateChannelOpen(false)}
                className="h-9 text-[15px] cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                className="h-9 bg-[#3B6FE0] hover:bg-[#2A54BF] text-white text-[15px] font-bold cursor-pointer"
              >
                Create Channel
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* =========================================================================
          MODAL 3: Start Direct Message (DM) Dialog - Real Registered Users Only
         ========================================================================= */}
      <Dialog
        open={createDMOpen}
        onOpenChange={(open) => {
          setCreateDMOpen(open)
          if (open) {
            setSearchUserQuery('')
            fetchUsers('')
          }
        }}
      >
        <DialogContent className="max-w-md bg-white border-[#DCE7F7] rounded-2xl p-5 max-h-[85vh] flex flex-col">
          <DialogHeader className="shrink-0">
            <DialogTitle className="text-base font-bold flex items-center gap-2 text-[#0F1B2D]">
              <MessageSquare className="h-5 w-5 text-[#3B6FE0]" />
              Start Direct Message
            </DialogTitle>
            <DialogDescription className="text-[15px] text-[#5F7291]">
              Search and direct message real registered accounts on Mapstar.
            </DialogDescription>
          </DialogHeader>

          {/* Search Input */}
          <div className="relative mt-3 shrink-0">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#5F7291]" />
            <Input
              value={searchUserQuery}
              onChange={(e) => {
                setSearchUserQuery(e.target.value)
                fetchUsers(e.target.value)
              }}
              placeholder="Search by name, email, or phone..."
              className="pl-9 h-10 text-[15px] bg-[#F6F9FF] border-[#DCE7F7] rounded-xl text-[#0F1B2D] placeholder:text-[#5F7291]"
              autoFocus
            />
          </div>

          {/* Registered Users List */}
          <div className="mt-3 flex-1 overflow-y-auto space-y-2 min-h-[200px] max-h-[320px] pr-1">
            {loadingUsers && (
              <div className="py-8 text-center text-[#5F7291] flex items-center justify-center gap-2 text-[15px]">
                <Loader2 className="h-4 w-4 animate-spin text-[#3B6FE0]" />
                Searching registered users...
              </div>
            )}

            {!loadingUsers && userSearchResults.length === 0 && (
              <div className="py-8 text-center text-[#5F7291] space-y-1">
                <User className="h-8 w-8 mx-auto text-[#3B6FE0]/40" />
                <p className="text-[15px] font-semibold">No registered users found</p>
                <p className="text-[13px] text-[#5F7291]">
                  {searchUserQuery ? 'Try a different name or email' : 'No other users registered yet'}
                </p>
              </div>
            )}

            {!loadingUsers &&
              userSearchResults.map((u: any) => (
                <div
                  key={u.id}
                  onClick={() => handleSelectUserToDM(u)}
                  className="p-2.5 rounded-xl border border-[#DCE7F7]/70 bg-[#F6F9FF] hover:bg-[#EAF1FC] hover:border-[#3B6FE0]/40 cursor-pointer transition flex items-center justify-between gap-3 group"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="relative h-9 w-9 rounded-full bg-[#3B6FE0] text-white flex items-center justify-center font-bold text-[15px] shrink-0">
                      {(u.fullName || u.email || 'U').substring(0, 2).toUpperCase()}
                      {(u.identityVerified ?? Boolean(u.ninVerified || u.bvnVerified)) && (
                        <CheckCircle2 className="h-3 w-3 text-amber-300 absolute -bottom-0.5 -right-0.5 bg-[#3B6FE0] rounded-full" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[15px] font-bold text-[#0F1B2D] truncate">
                          {u.fullName || u.email}
                        </span>
                      </div>
                      <p className="text-[13px] text-[#5F7291] truncate mt-0.5">
                        {u.email} {u.phone ? `· ${u.phone}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 border-emerald-600 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-[13px] font-bold rounded-lg cursor-pointer shadow-xs flex items-center gap-1"
                      title="Call this user directly"
                      onClick={async (e) => {
                        e.stopPropagation()
                        if (!user) {
                          onOpenAuth('login')
                          toast.info('Please sign in to make voice calls.')
                          return
                        }
                        if (!(await requestCallMediaPermission(false))) return
                        setCreateDMOpen(false)
                        const ids = [user.id, u.id].sort()
                        const dmChannelId = `dm-${ids[0]}__${ids[1]}`
                        const target: CallTarget = {
                          calleeId: u.id,
                          calleeName: u.fullName || u.email,
                          channelId: dmChannelId,
                          calleeRole: u.role,
                        }
                        if (onStartVoiceCall) {
                          onStartVoiceCall(target)
                        } else {
                          setActiveCallTarget(target)
                        }
                      }}
                    >
                      <Phone className="h-3 w-3 text-emerald-600" /> Call
                    </Button>
                    <Button
                      size="sm"
                      className="h-7 px-2.5 bg-[#3B6FE0] hover:bg-[#2A54BF] text-white text-[13px] font-bold rounded-lg cursor-pointer shadow-xs"
                      onClick={(e) => {
                        e.stopPropagation()
                        handleSelectUserToDM(u)
                      }}
                    >
                      <Send className="h-3 w-3 mr-1" /> Chat
                    </Button>
                  </div>
                </div>
              ))}
          </div>

          <div className="pt-3 border-t border-[#DCE7F7] flex items-center justify-between shrink-0">
            <span className="text-[12px] text-[#5F7291] flex items-center gap-1">
              <Lock className="h-3 w-3 text-emerald-600" /> Direct encrypted chat with real account
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setCreateDMOpen(false)}
              className="h-8 text-[15px] cursor-pointer"
            >
              Close
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* =========================================================================
          MODAL 4: Star Power Chat Storage Space Cleanup Dialog
         ========================================================================= */}
      {isAdmin && (
        <Dialog open={starPowerCleanOpen} onOpenChange={setStarPowerCleanOpen}>
          <DialogContent className="max-w-md bg-white border-[#DCE7F7] rounded-2xl p-5">
            <DialogHeader>
              <DialogTitle className="text-base font-bold flex items-center gap-2 text-rose-700">
                <Trash2 className="h-5 w-5 text-rose-600" />
                Star Power: Preserve Database Space
              </DialogTitle>
              <DialogDescription className="text-[15px] text-[#5F7291]">
                Purge messages from Supabase PostgreSQL to free up table storage and maintain high speed.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 mt-3">
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl space-y-1">
                <h4 className="text-[15px] font-bold text-rose-900">Purge Active Channel</h4>
                <p className="text-[13px] text-rose-700">
                  Permanently deletes all messages in <strong>#{currentChannelId}</strong>.
                </p>
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={handlePurgeCurrentChannel}
                  disabled={purging || messages.length === 0}
                  className="mt-2 h-8 text-[15px] bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer"
                >
                  {purging ? 'Purging…' : `Purge #${currentChannelId}`}
                </Button>
              </div>

              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl space-y-1">
                <h4 className="text-[15px] font-bold text-[#3B6FE0]">Clear Historical Messages</h4>
                <p className="text-[13px] text-[#5F7291]">
                  Delete old messages across all channels to reclaim storage.
                </p>
                <div className="flex items-center gap-2 mt-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handlePurgeOldMessages(30)}
                    disabled={purging}
                    className="h-8 text-[15px] border-[#DCE7F7] text-[#3B6FE0] hover:bg-amber-100 cursor-pointer"
                  >
                    Delete &gt; 30 Days
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handlePurgeOldMessages(7)}
                    disabled={purging}
                    className="h-8 text-[15px] border-[#DCE7F7] text-[#3B6FE0] hover:bg-amber-100 cursor-pointer"
                  >
                    Delete &gt; 7 Days
                  </Button>
                </div>
              </div>

              {/* Direct Messages (DMs) Space Recovery */}
              <div className="p-3 bg-amber-50/80 border border-amber-200 rounded-xl space-y-1.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-[15px] font-bold text-[#3B6FE0] flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5 text-amber-700" />
                    Direct Messages (DMs) Space Recovery
                  </h4>
                  <Badge className="bg-amber-100 text-[#3B6FE0] border border-amber-200 text-[11px]">
                    Private Chats
                  </Badge>
                </div>
                <p className="text-[13px] text-[#5F7291] leading-relaxed">
                  Permanently clear all text and message records in private direct chats across the database to preserve storage space.
                </p>
                <div className="pt-1 flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={handleClearAllDMsText}
                    disabled={purging}
                    className="h-8 text-[15px] bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer"
                  >
                    {purging ? 'Clearing…' : 'Clear All DMs Text (Save Storage)'}
                  </Button>
                </div>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* =========================================================================
          MODAL: Admin Broadcast to All Users
         ========================================================================= */}
      {isAdmin && (
        <Dialog open={broadcastOpen} onOpenChange={setBroadcastOpen}>
          <DialogContent className="max-w-md bg-white border-[#DCE7F7] rounded-2xl p-5">
            <DialogHeader>
              <DialogTitle className="text-base font-bold flex items-center gap-2 text-[#0F1B2D]">
                <Megaphone className="h-4 w-4 text-[#3B6FE0]" />
                Broadcast to Users
              </DialogTitle>
              <DialogDescription className="text-[15px] text-[#5F7291]">
                Send an official announcement into each user&apos;s direct messages and push notification feed.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleSendBroadcast} className="space-y-3 mt-2">
              <div>
                <label className="text-[13px] font-bold text-[#0F1B2D] block mb-1">Audience</label>
                <select
                  value={broadcastAudience}
                  onChange={(e) => setBroadcastAudience(e.target.value as any)}
                  className="w-full h-9 px-2.5 rounded-xl bg-[#F6F9FF] border border-[#DCE7F7] text-[15px] text-[#0F1B2D] outline-none"
                >
                  <option value="ALL">All users</option>
                  <option value="MEMBER">Members only</option>
                  <option value="LANDLORD">Property sellers only</option>
                  <option value="AGENT">Verified sellers only</option>
                </select>
              </div>
              <div>
                <label className="text-[13px] font-bold text-[#0F1B2D] block mb-1">Message</label>
                <Textarea
                  value={broadcastMessageText}
                  onChange={(e) => setBroadcastMessageText(e.target.value)}
                  placeholder="Type the announcement every selected user should receive..."
                  className="min-h-24 text-[15px] bg-[#F6F9FF] border-[#DCE7F7]"
                  maxLength={2000}
                />
                <p className="text-[12px] text-[#5F7291] mt-1">
                  {broadcastMessageText.length}/2000 characters
                </p>
              </div>
              <div className="flex items-center justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setBroadcastOpen(false)}
                  className="h-8 text-[15px] border-[#DCE7F7] text-[#5F7291] cursor-pointer"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={broadcasting || !broadcastMessageText.trim()}
                  className="h-8 text-[15px] bg-[#3B6FE0] hover:bg-[#2A54BF] text-white font-bold cursor-pointer"
                >
                  {broadcasting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> Sending…
                    </>
                  ) : (
                    <>
                      <Send className="h-3.5 w-3.5 mr-1" /> Send Broadcast
                    </>
                  )}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      )}

      {/* =========================================================================
          MODAL 5: Attach Listing Picker
         ========================================================================= */}
      <Dialog open={attachModalOpen} onOpenChange={setAttachModalOpen}>
        <DialogContent className="max-w-md bg-white border-[#DCE7F7] rounded-2xl p-4">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-1.5 text-[#0F1B2D]">
              <Building2 className="h-4 w-4 text-[#3B6FE0]" />
              Attach Listing to Message
            </DialogTitle>
            <DialogDescription className="text-[15px] text-[#5F7291]">
              Select a listing to share with live pricing and quick access.
            </DialogDescription>
          </DialogHeader>

          <div className="relative mt-2">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#5F7291]" />
            <Input
              value={searchLodgeQuery}
              onChange={(e) => setSearchLodgeQuery(e.target.value)}
              placeholder="Search listing title..."
              className="pl-8 h-8 text-[15px] bg-[#F6F9FF] border-[#DCE7F7]"
            />
          </div>

          <div className="mt-3 max-h-60 overflow-y-auto space-y-2">
            {loadingLodges && (
              <div className="py-6 text-center text-[15px] text-[#5F7291] flex items-center justify-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin text-[#3B6FE0]" />
                Loading live listings...
              </div>
            )}
            {!loadingLodges && filteredLodges.length === 0 && (
              <div className="py-6 text-center text-[15px] text-[#5F7291]">
                No listings available to attach yet.
              </div>
            )}
            {!loadingLodges && filteredLodges.map((lodge) => (
              <div
                key={lodge.id}
                onClick={() => {
                  setSelectedLodgeToAttach(lodge)
                  setAttachModalOpen(false)
                  toast.success(`Attached ${lodge.title}`)
                }}
                className="p-2.5 rounded-xl border border-[#DCE7F7] hover:border-[#3B6FE0] hover:bg-amber-50/40 cursor-pointer transition flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <h4 className="text-[15px] font-bold truncate text-[#0F1B2D]">{lodge.title}</h4>
                  <p className="text-[12px] text-[#5F7291]">
                    {formatNaira(lodge.annualRent)}/yr · {lodge.area}
                  </p>
                </div>
                <Button size="sm" className="h-6 text-[12px] bg-[#3B6FE0] text-white px-2 cursor-pointer">
                  Attach
                </Button>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
      {/* Account Ban / Suspension Appeal Modal */}
      {user && accountAppealModalOpen && (
        <Dialog open={accountAppealModalOpen} onOpenChange={setAccountAppealModalOpen}>
          <DialogContent className="max-w-lg bg-white dark:bg-[#101A2B] border-[#DCE7F7] dark:border-[#223250] text-[#0F1B2D] dark:text-[#EAF2FF] rounded-2xl p-5 shadow-xl max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-base font-bold flex items-center gap-2">
                <Scale className="h-4 w-4 text-rose-600" />
                <span>Account Sanction &amp; Appeal Center</span>
              </DialogTitle>
              <DialogDescription className="text-[15px] text-[#5F7291] dark:text-[#93A7C4]">
                Submit an appeal to Mapstar Star Power Admin Review or check responses from the administrator.
              </DialogDescription>
            </DialogHeader>
            <AccountAppealPortal
              sanctionedUser={{
                id: user.id,
                email: user.email,
                fullName: user.fullName,
                phone: user.phone,
                status: user.status,
                suspensionReason: user.suspensionReason,
              }}
              onReinstated={() => {
                setAccountAppealModalOpen(false)
                window.location.reload()
              }}
            />
          </DialogContent>
        </Dialog>
      )}

      {/* =========================================================================
          MODAL: Submit Group / Channel Appeal to Admin Review Board
         ========================================================================= */}
      {appealModalOpen && (activeGroup || activeBroadcast) && (() => {
        const appealTarget = activeGroup || activeBroadcast
        if (!appealTarget) return null
        return (
          <Dialog open={appealModalOpen} onOpenChange={setAppealModalOpen}>
            <DialogContent className="max-w-md bg-white border-[#DCE7F7] text-[#0F1B2D] rounded-2xl p-5 shadow-xl">
              <DialogHeader>
                <DialogTitle className="text-base font-bold flex items-center gap-2">
                  <Scale className="h-4 w-4 text-[#3B6FE0]" />
                  <span>Appeal Sanction for &apos;{appealTarget.name}&apos;</span>
                </DialogTitle>
                <DialogDescription className="text-[15px] text-[#5F7291]">
                  Submit your case to the Mapstar Admin Review Board. Reinstatement will be evaluated by Mapstar Trust &amp; Safety.
                </DialogDescription>
              </DialogHeader>

              <form onSubmit={handleSubmitAppeal} className="space-y-3.5 mt-2 text-[15px]">
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 space-y-1">
                  <div className="font-bold text-rose-900">
                    Current Sanction: {appealTarget.status} ({activeGroup ? 'Group' : 'Broadcast Channel'})
                  </div>
                  <div className="text-[13px] text-rose-700">
                    Reason: {appealTarget.moderationReason || 'Policy compliance investigation'}
                  </div>
                </div>

                <div>
                  <label className="text-[15px] font-bold text-[#0F1B2D] block mb-1">
                    Appeal Explanation &amp; Corrective Actions Taken:
                  </label>
                  <textarea
                    rows={4}
                    required
                    value={appealExplanation}
                    onChange={(e) => setAppealExplanation(e.target.value)}
                    placeholder="Explain why this group or channel should be reinstated, steps taken to resolve violations, or why this sanction was issued in error..."
                    className="w-full p-2.5 rounded-xl bg-[#F6F9FF] border border-[#DCE7F7] text-[15px] text-[#0F1B2D] placeholder:text-[#5F7291] focus:border-[#3B6FE0] outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[13px] font-bold text-[#0F1B2D] block mb-1">WhatsApp / Phone:</label>
                    <Input
                      value={appealPhone}
                      onChange={(e) => setAppealPhone(e.target.value)}
                      placeholder="+234 803 123 4567"
                      className="h-8 text-[15px] bg-[#F6F9FF] border-[#DCE7F7] rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="text-[13px] font-bold text-[#0F1B2D] block mb-1">Email Address:</label>
                    <Input
                      type="email"
                      value={appealEmail}
                      onChange={(e) => setAppealEmail(e.target.value)}
                      placeholder="owner@gmail.com"
                      className="h-8 text-[15px] bg-[#F6F9FF] border-[#DCE7F7] rounded-xl"
                    />
                  </div>
                </div>

                <div className="pt-2 flex items-center justify-end gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setAppealModalOpen(false)}
                    className="h-8 text-[15px] cursor-pointer"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={submittingAppeal}
                    className="h-8 bg-[#3B6FE0] hover:bg-[#2A54BF] text-white font-bold text-[15px] rounded-xl shadow-xs cursor-pointer"
                  >
                    {submittingAppeal ? 'Submitting…' : 'Submit Appeal to Admin'}
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
        )
      })()}

      {/* =========================================================================
          MODAL: Admin Group & Channel Moderation (Ban / Suspend / Delete / Reinstate)
         ========================================================================= */}
      {adminModModalOpen && (activeGroup || activeBroadcast) && (
        <Dialog open={adminModModalOpen} onOpenChange={setAdminModModalOpen}>
          <DialogContent className="max-w-md bg-white border-[#DCE7F7] text-[#0F1B2D] rounded-2xl p-5 shadow-xl">
            <DialogHeader>
              <DialogTitle className="text-base font-bold flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-rose-600" />
                <span>Admin Moderation: {activeGroup?.name || activeBroadcast?.name}</span>
              </DialogTitle>
              <DialogDescription className="text-[15px] text-[#5F7291]">
                Enforce platform safety, community guidelines, and marketplace regulations.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3.5 mt-2 text-[15px]">
              <div>
                <label className="text-[15px] font-bold text-[#0F1B2D] block mb-1.5">Action to Apply:</label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'ACTIVE', label: 'Reinstate (Active)', color: 'border-emerald-300 text-emerald-800 bg-emerald-50' },
                    { id: 'SUSPENDED', label: 'Suspend Group', color: 'border-amber-200 text-amber-900 bg-amber-50' },
                    { id: 'BANNED', label: 'Ban Group', color: 'border-rose-300 text-rose-900 bg-rose-50' },
                    { id: 'DELETED', label: 'Delete Group', color: 'border-red-400 text-red-950 bg-red-100' },
                  ].map((act) => (
                    <button
                      key={act.id}
                      type="button"
                      onClick={() => setAdminModStatus(act.id as any)}
                      className={`p-2 rounded-xl border text-[15px] font-bold transition cursor-pointer text-left ${
                        adminModStatus === act.id
                          ? 'ring-2 ring-[#3B6FE0] ' + act.color
                          : 'bg-[#F6F9FF] border-[#DCE7F7] text-[#5F7291]'
                      }`}
                    >
                      {act.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-[15px] font-bold text-[#0F1B2D] block mb-1">
                  Reason for Action (Visible to Group Members & Owner):
                </label>
                <textarea
                  rows={3}
                  value={adminModReason}
                  onChange={(e) => setAdminModReason(e.target.value)}
                  placeholder="e.g. Fraudulent listings, prohibited items, hate speech, or scam solicitation."
                  className="w-full p-2.5 rounded-xl bg-[#F6F9FF] border border-[#DCE7F7] text-[15px] text-[#0F1B2D] placeholder:text-[#5F7291] focus:border-[#3B6FE0] outline-none"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setAdminModModalOpen(false)}
                  className="h-8 text-[15px] cursor-pointer"
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  disabled={adminModerating}
                  onClick={() => handleAdminModerate(adminModStatus)}
                  className={`h-8 font-bold text-white text-[15px] rounded-xl shadow-xs cursor-pointer ${
                    adminModStatus === 'ACTIVE'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-rose-600 hover:bg-rose-700'
                  }`}
                >
                  {adminModerating ? 'Saving…' : `Confirm ${adminModStatus}`}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* Channel Reporting Modal (Feature 3) */}
      <Dialog open={reportModalOpen} onOpenChange={setReportModalOpen}>
        <DialogContent className="max-w-md bg-[#F6F9FF] border-[#DCE7F7] text-[#0F1B2D]">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-[#0F1B2D] flex items-center gap-2">
              <Flag className="h-4 w-4 text-rose-600" />
              Report Channel to Trust & Safety
            </DialogTitle>
            <DialogDescription className="text-[15px] text-[#5F7291]">
              Help maintain Mapstar standards. Submissions are reviewed by the Trust & Safety team.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleReportChannel} className="space-y-4 pt-2">
            <div>
              <label className="text-[15px] font-bold text-[#3B6FE0] block mb-1">
                Reason for Report
              </label>
              <select
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                className="w-full h-9 rounded-xl border border-[#DCE7F7] bg-white px-3 text-[15px] text-[#0F1B2D] focus:outline-none focus:ring-1 focus:ring-[#3B6FE0]"
              >
                <option value="Spam or unauthorized advertising">Spam or unauthorized advertising</option>
                <option value="Fraudulent or scam listing">Fraudulent or scam listing</option>
                <option value="Harassment, hate speech, or abuse">Harassment, hate speech, or abuse</option>
                <option value="Misinformation or misleading claims">Misinformation or misleading claims</option>
                <option value="Illegal activity or violation of laws">Illegal activity or violation of laws</option>
                <option value="Other policy violation">Other policy violation</option>
              </select>
            </div>

            <div>
              <label className="text-[15px] font-bold text-[#3B6FE0] block mb-1">
                Additional Details (Optional)
              </label>
              <Textarea
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                placeholder="Describe what happened or provide context to assist the review team…"
                rows={3}
                className="text-[15px] bg-white border-[#DCE7F7] rounded-xl focus:border-[#3B6FE0]"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#DCE7F7]">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setReportModalOpen(false)}
                className="h-8 text-[15px] border-[#DCE7F7] text-[#5F7291]"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={submittingReport}
                className="h-8 text-[15px] bg-rose-600 hover:bg-rose-500 text-white font-bold"
              >
                {submittingReport ? (
                  <>
                    <Loader2 className="h-3 w-3 animate-spin mr-1" />
                    Submitting…
                  </>
                ) : (
                  'Submit Report'
                )}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* WhatsApp-Style User Profile Dialog */}
      <UserProfileDialog
        open={userProfileModalOpen}
        onOpenChange={setUserProfileModalOpen}
        profileUser={selectedUserProfile}
        loading={loadingProfile}
        currentUser={user}
        onStartDM={handleStartDMFromProfile}
        onStartCall={handleStartCallFromProfile}
        onOpenAuth={onOpenAuth}
      />

      {/* Fallback Call Overlay if ChatView is rendered standalone without parent onStartVoiceCall */}
      {!onStartVoiceCall && (
        <CallOverlay
          user={user}
          activeCallTarget={activeCallTarget}
          onCallClosed={() => setActiveCallTarget(null)}
        />
      )}

      {/* WhatsApp-style Private Group Chat Workspace */}
      {privateGroupsOpen && user && (
        <GroupChatWorkspace
          user={{
            id: user.id,
            fullName: user.fullName || null,
            email: user.email || null,
            role: user.role,
          }}
          initialGroupId={groupInitial.groupId}
          initialGroupSummary={
            groupInitial.groupId
              ? myGroupChats.find((g) => g.id === groupInitial.groupId) || null
              : null
          }
          initialInviteToken={groupInitial.inviteToken}
          initialCallId={groupInitial.callId}
          initialCreate={groupInitial.create}
          onClose={closePrivateGroups}
          onConsumeInitialParams={consumeGroupInitialParams}
        />
      )}
      {privateGroupsOpen && !user && (
        <div className="absolute inset-0 z-40 bg-[#F6F9FF]/97 backdrop-blur-sm flex flex-col items-center justify-center gap-3 p-6 text-center select-text">
          <div className="h-16 w-16 rounded-3xl bg-gradient-to-br from-[#3B6FE0] to-[#2A54BF] text-white flex items-center justify-center shadow-lg">
            <Lock className="h-7 w-7" />
          </div>
          <div className="text-base font-extrabold text-[#0F1B2D]">Sign in to open Group Chats</div>
          <p className="text-[11.5px] text-[#5F7291] max-w-xs leading-relaxed">
            Private group conversations, invites, calls, polls and events are available to signed-in Mapstar members.
          </p>
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="h-10 px-4 rounded-xl bg-gradient-to-br from-[#3B6FE0] to-[#2A54BF] text-white text-[11.5px] font-extrabold cursor-pointer"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={closePrivateGroups}
              className="h-10 px-4 rounded-xl border border-[#DCE7F7] bg-white text-[#5F7291] text-[11.5px] font-bold cursor-pointer"
            >
              Back to Socials
            </button>
          </div>
        </div>
      )}

    </div>
  )
}
