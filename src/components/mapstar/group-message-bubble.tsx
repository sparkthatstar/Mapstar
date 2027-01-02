'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import VoiceNotePlayer from './voice-note-player'
import {
  BarChart3,
  CalendarDays,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileText,
  Forward,
  Link2,
  MapPin,
  Megaphone,
  MoreHorizontal,
  Pencil,
  Phone,
  PhoneCall,
  PhoneOff,
  Pin,
  PinOff,
  Reply,
  ShieldCheck,
  SmilePlus,
  Trash2,
  Users,
  Video,
  X,
} from 'lucide-react'
import type {
  GroupCallData,
  GroupDetail,
  GroupEventData,
  GroupMemberInfo,
  GroupMessage,
  GroupPollData,
} from './group-chat-types'
import {
  GroupAvatar,
  copyText,
  formatBytes,
  formatClock,
  formatDuration,
  formatEventDate,
  mediaIconFor,
} from './group-chat-ui'
import {
  RichMessageText,
  extractMessageLinks,
  linkHostLabel,
  normalizeLink,
} from './rich-message-text'

export interface BubbleHandlers {
  onReply: (m: GroupMessage) => void
  onReact: (m: GroupMessage, emoji: string) => void
  onEdit: (m: GroupMessage) => void
  onDelete: (m: GroupMessage) => void
  onForward: (m: GroupMessage) => void
  onPin: (m: GroupMessage, pinned: boolean) => void
  onAnnounce: (m: GroupMessage, announcement: boolean) => void
  onVote: (pollId: string, optionIds: string[]) => Promise<boolean>
  onClosePoll: (poll: GroupPollData) => void
  onRsvp: (eventId: string, status: 'GOING' | 'MAYBE' | 'NOT_GOING') => void
  onCheckin: (eventId: string, userId: string, checkedIn: boolean) => void
  onEditEvent: (ev: GroupEventData) => void
  onDeleteEvent: (ev: GroupEventData) => void
  onJoinCall: (message: GroupMessage) => void
  onOpenMedia: (media: { url: string; type: string; name?: string | null }) => void
  onJumpTo: (messageId: string) => void
  onStartVoiceCall?: () => void
  onStartVideoCall?: () => void
  onCopy?: (notice: string) => void
}

const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏', '🔥', '👏']

function isMediaEditAllowed(m: GroupMessage) {
  return ['TEXT', 'IMAGE', 'VIDEO', 'FILE', 'GIF', 'STICKER'].includes(m.type)
}

function isForwardable(m: GroupMessage) {
  return ['TEXT', 'IMAGE', 'VIDEO', 'AUDIO', 'FILE', 'GIF', 'STICKER'].includes(m.type)
}

export default function GroupMessageBubble({
  message,
  userId,
  detail,
  members,
  handlers,
  highlighted,
  isContinuation = false,
  activeCall,
  onStartVoiceCall,
  onStartVideoCall,
}: {
  message: GroupMessage
  userId: string
  detail: GroupDetail
  members: GroupMemberInfo[]
  handlers: BubbleHandlers
  highlighted?: boolean
  isContinuation?: boolean
  activeCall?: GroupCallData | null
  onStartVoiceCall?: () => void
  onStartVideoCall?: () => void
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [menuPos, setMenuPos] = useState<{
    left: number
    width: number
    top?: number
    bottom?: number
    maxHeight: number
  } | null>(null)
  const [lightboxOpen, setLightboxOpen] = useState(false)
  const [showAttendees, setShowAttendees] = useState(false)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const actionBtnRef = useRef<HTMLButtonElement | null>(null)

  // Links & mention names for rich rendering ("Copy link", tappable URLs, @mentions)
  const messageLinks = useMemo(() => extractMessageLinks(message.content), [message.content])
  const mentionNames = useMemo(() => {
    const names = new Set<string>()
    const content = message.content || ''
    for (const m of members) {
      if ((message.mentions || []).includes(m.userId)) {
        names.add(m.name)
        const first = m.name.split(/\s+/)[0]
        if (first) names.add(first)
      }
      if (content.includes(`@${m.name}`)) names.add(m.name)
    }
    return Array.from(names).filter((n) => n.length > 0)
  }, [members, message.mentions, message.content])

  useEffect(() => {
    if (!menuOpen) return
    const onDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node
      if (menuRef.current?.contains(target) || actionBtnRef.current?.contains(target)) return
      setMenuOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false)
    }
    const onResize = () => setMenuOpen(false)
    const onScroll = (e: Event) => {
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) return
      setMenuOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('touchstart', onDown, { passive: true })
    document.addEventListener('keydown', onKey)
    window.addEventListener('resize', onResize)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('touchstart', onDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [menuOpen])

  // Anchor the actions popup in the viewport (portaled) so it never gets
  // clipped by the left/right screen edge on phones.
  const openActionMenu = () => {
    const btn = actionBtnRef.current
    if (!btn) return
    const rect = btn.getBoundingClientRect()
    const vw = window.innerWidth
    const vh = window.innerHeight
    const margin = 8
    const gap = 6
    const width = Math.min(232, Math.max(180, vw - margin * 2))
    let left = own ? rect.right - width : rect.left
    left = Math.max(margin, Math.min(left, Math.max(margin, vw - width - margin)))
    const spaceBelow = vh - rect.bottom - gap - margin
    const spaceAbove = rect.top - gap - margin
    const openUp = spaceBelow < 260 && spaceAbove > spaceBelow
    const maxHeight = Math.max(150, Math.floor(Math.min(openUp ? spaceAbove : spaceBelow, 460)))
    setMenuPos(
      openUp
        ? { left, width, bottom: vh - rect.top + gap, maxHeight }
        : { left, width, top: rect.bottom + gap, maxHeight }
    )
    setMenuOpen(true)
  }

  const own = message.own || message.senderId === userId
  const senderMember = members.find((m) => m.userId === message.senderId)
  const customLabel = senderMember?.label
  const isCallMessage = message.type === 'CALL'
  const callMeta = isCallMessage ? message.metadata || {} : null
  const isCallActive = Boolean(callMeta?.callId && activeCall && activeCall.id === callMeta.callId)
  const canPin = detail.isAdmin || detail.allowMemberPins
  const canEdit = own && !message.isDeleted && isMediaEditAllowed(message)
  const canDelete = (own || detail.isAdmin) && !message.isDeleted && message.type !== 'SYSTEM'
  const canForward = !message.isDeleted && isForwardable(message)

  // ------------------------------------------------------------------
  // System notice
  // ------------------------------------------------------------------
  if (message.type === 'SYSTEM') {
    return (
      <div id={`msg-${message.id}`} className="flex justify-center my-1.5 px-2">
        <div className="max-w-[88%] rounded-full bg-[#E9F0FC] border border-[#DCE7F7] px-3 py-1 text-center">
          <span className="text-[10.5px] font-medium text-[#5F7291] leading-snug">{message.content}</span>
          <span className="ml-1.5 text-[9px] text-[#93A4BE] whitespace-nowrap">{formatClock(message.createdAt)}</span>
        </div>
      </div>
    )
  }

  // ------------------------------------------------------------------
  // Deleted message placeholder
  // ------------------------------------------------------------------
  if (message.isDeleted) {
    return (
      <div id={`msg-${message.id}`} className={`flex ${own ? 'justify-end' : 'justify-start'} px-1`}>
        <div className="max-w-[80%] rounded-2xl border border-dashed border-[#C9D8EE] bg-[#F6F9FF] px-3 py-2 flex items-center gap-2">
          <Trash2 className="h-3.5 w-3.5 text-[#93A4BE]" />
          <span className="text-[11px] italic text-[#5F7291]">This message was deleted</span>
          <span className="text-[9px] text-[#93A4BE]">{formatClock(message.createdAt)}</span>
        </div>
      </div>
    )
  }

  const highlightedClass = highlighted ? 'ring-2 ring-amber-400 ring-offset-1 ring-offset-[#F6F9FF]' : ''

  // Swipe-right-to-tag (reply) gesture
  const [swipeX, setSwipeX] = useState(0)
  const [swipeTriggered, setSwipeTriggered] = useState(false)
  const [swiping, setSwiping] = useState(false)
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null)
  const swipeDirRef = useRef<boolean | null>(null)
  const SWIPE_THRESHOLD = 45
  const MAX_SWIPE = 72

  const handleSwipeTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return
    swipeStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }
    swipeDirRef.current = null
    setSwiping(true)
  }

  const handleSwipeTouchMove = (e: React.TouchEvent) => {
    if (!swipeStartRef.current || e.touches.length !== 1) return
    const dx = e.touches[0].clientX - swipeStartRef.current.x
    const dy = e.touches[0].clientY - swipeStartRef.current.y
    if (swipeDirRef.current === null) {
      if (Math.abs(dx) > 8 || Math.abs(dy) > 8) {
        swipeDirRef.current = Math.abs(dx) > Math.abs(dy) && dx > 0
      } else {
        return
      }
    }
    if (!swipeDirRef.current) return
    if (dx > 0) {
      let offset = dx
      if (offset > SWIPE_THRESHOLD) {
        offset = SWIPE_THRESHOLD + (offset - SWIPE_THRESHOLD) * 0.35
      }
      offset = Math.min(offset, MAX_SWIPE)
      setSwipeX(offset)
      setSwipeTriggered(offset >= SWIPE_THRESHOLD)
    } else {
      setSwipeX(0)
      setSwipeTriggered(false)
    }
  }

  const handleSwipeTouchEnd = () => {
    if (!swiping) return
    setSwiping(false)
    if (swipeX >= SWIPE_THRESHOLD || swipeTriggered) {
      handlers.onReply(message)
    }
    setSwipeX(0)
    setSwipeTriggered(false)
    swipeStartRef.current = null
    swipeDirRef.current = null
  }

  return (
    <div
      id={`msg-${message.id}`}
      data-no-swipe="true"
      data-swipeable-row="true"
      onTouchStart={handleSwipeTouchStart}
      onTouchMove={handleSwipeTouchMove}
      onTouchEnd={handleSwipeTouchEnd}
      onTouchCancel={handleSwipeTouchEnd}
      className="relative overflow-visible touch-pan-y scroll-mt-24"
    >
      {/* Reply/Tag indicator on the left */}
      {swipeX > 2 && (
        <div
          className="absolute left-1.5 top-1/2 -translate-y-1/2 flex items-center justify-center pointer-events-none z-10"
          style={{
            transform: `translateY(-50%) scale(${Math.min(1.15, Math.max(0.4, swipeX / 35))})`,
            opacity: Math.min(1, Math.max(0, swipeX / 22)),
          }}
        >
          <div
            className={`h-7 w-7 rounded-full flex items-center justify-center shadow-xs transition-colors ${
              swipeTriggered
                ? 'bg-[#3B6FE0] text-white shadow-md ring-2 ring-amber-400'
                : 'bg-[#E9F0FC] text-[#3B6FE0] border border-[#DCE7F7]'
            }`}
          >
            <Reply className="h-3.5 w-3.5" />
          </div>
        </div>
      )}

      <div
        className={`group/bubble flex ${own ? 'justify-end' : 'justify-start'} items-end gap-1.5 px-1`}
        style={{
          transform: swipeX > 0 ? `translateX(${swipeX}px)` : undefined,
          transition: swiping ? 'none' : 'transform 0.22s cubic-bezier(0.175, 0.885, 0.32, 1.275)',
        }}
      >
      {!own && (
        isContinuation ? (
          <span aria-hidden="true" className="mb-1 hidden h-6 w-6 shrink-0 sm:block" />
        ) : (
          <GroupAvatar
            name={message.senderName}
            avatarUrl={message.senderAvatarUrl}
            size="xs"
            seed={message.senderId}
            className="mb-1 hidden sm:block"
          />
        )
      )}

      <div className={`relative max-w-[86%] sm:max-w-[78%] lg:max-w-[72%] min-w-0 ${own ? 'items-end' : 'items-start'}`}>
        <div
          className={`relative rounded-2xl px-3 py-2 shadow-xs transition ${
            own
              ? 'bg-gradient-to-br from-[#3B6FE0] to-[#2A54BF] text-white rounded-br-md'
              : 'bg-white border border-[#DCE7F7] text-[#0F1B2D] rounded-bl-md'
          } ${message.isAnnouncement ? 'ring-2 ring-[#C9A227]/80' : ''} ${highlightedClass}`}
        >
          {/* Sender line — shown once per consecutive run from the same sender */}
          {!own && !isContinuation && (
            <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
              <span className="text-[11px] font-extrabold text-[#3B6FE0]">{message.senderName}</span>
              {senderMember?.role === 'ADMIN' && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-[#FFF6D6] text-[#8a6d12] border border-[#E9D48A] px-1.5 py-0.5 text-[8px] font-extrabold uppercase tracking-wide">
                  <ShieldCheck className="h-2.5 w-2.5" /> Admin
                </span>
              )}
              {customLabel && (
                <span className="inline-flex items-center rounded-full bg-[#EDF3FD] text-[#3B6FE0] px-1.5 py-0.5 text-[8px] font-bold">
                  {customLabel}
                </span>
              )}
            </div>
          )}

          {(own && (message.isAnnouncement || message.pinnedAt || message.forwardedFrom)) && (
            <div className="flex items-center gap-1.5 flex-wrap mb-0.5 text-[9px] font-semibold text-white/80">
              {message.isAnnouncement && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-[#C9A227] text-[#1c1503] px-1.5 py-0.5 text-[8px] font-extrabold uppercase">
                  <Megaphone className="h-2.5 w-2.5" /> Announcement
                </span>
              )}
              {message.pinnedAt && !message.isAnnouncement && (
                <span className="inline-flex items-center gap-0.5">
                  <Pin className="h-2.5 w-2.5" /> Pinned
                </span>
              )}
              {message.forwardedFrom && <span>↪ Forwarded from {message.forwardedFrom}</span>}
            </div>
          )}
          {(!own && (message.isAnnouncement || message.pinnedAt || message.forwardedFrom)) && (
            <div className="flex items-center gap-1.5 flex-wrap mb-1 text-[9px] font-semibold text-[#5F7291]">
              {message.isAnnouncement && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-[#FFF6D6] text-[#8a6d12] border border-[#E9D48A] px-1.5 py-0.5 text-[8px] font-extrabold uppercase">
                  <Megaphone className="h-2.5 w-2.5" /> Announcement
                </span>
              )}
              {message.pinnedAt && !message.isAnnouncement && (
                <span className="inline-flex items-center gap-0.5 text-[#3B6FE0]">
                  <Pin className="h-2.5 w-2.5" /> Pinned
                </span>
              )}
              {message.forwardedFrom && <span>↪ Forwarded from {message.forwardedFrom}</span>}
            </div>
          )}

          {/* Reply quote */}
          {message.replyTo && (
            <button
              type="button"
              onClick={() => message.replyTo && handlers.onJumpTo(message.replyTo.id)}
              className={`w-full text-left mb-1.5 rounded-xl px-2 py-1.5 border-l-[3px] transition cursor-pointer ${
                own
                  ? 'bg-white/15 border-[#C9A227] hover:bg-white/20'
                  : 'bg-[#F6F9FF] border-[#3B6FE0] hover:bg-[#EDF3FD]'
              }`}
            >
              <div className={`text-[10px] font-bold ${own ? 'text-amber-200' : 'text-[#3B6FE0]'}`}>
                {message.replyTo.senderName}
              </div>
              <div className={`text-[10.5px] truncate ${own ? 'text-white/80' : 'text-[#5F7291]'}`}>
                {message.replyTo.isDeleted
                  ? 'Deleted message'
                  : message.replyTo.content ||
                    (message.replyTo.mediaName ? `📎 ${message.replyTo.mediaName}` : 'Attachment')}
              </div>
            </button>
          )}

          {/* Media content */}
          {(message.type === 'IMAGE' || message.type === 'GIF' || message.type === 'VIDEO') && message.mediaUrl && (
            <div className="mb-1.5">
              {message.type === 'VIDEO' ? (
                <video
                  src={message.mediaUrl}
                  controls
                  playsInline
                  preload="metadata"
                  className="rounded-xl max-h-72 w-full bg-black/90"
                />
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    handlers.onOpenMedia({
                      url: message.mediaUrl!,
                      type: message.type === 'GIF' ? 'GIF' : 'IMAGE',
                      name: message.mediaName,
                    })
                  }
                  className="block relative rounded-xl overflow-hidden cursor-zoom-in"
                >
                  <img
                    src={message.mediaUrl}
                    alt={message.mediaName || 'Shared image'}
                    loading="lazy"
                    className="rounded-xl max-h-72 max-w-full object-cover bg-black/5"
                  />
                  {message.type === 'GIF' && (
                    <span className="absolute bottom-1.5 left-1.5 rounded-md bg-black/65 text-white text-[8px] font-bold px-1.5 py-0.5">
                      GIF
                    </span>
                  )}
                </button>
              )}
            </div>
          )}

          {message.type === 'STICKER' && (
            <div className="mb-1 flex justify-center">
              {message.mediaUrl ? (
                <button
                  type="button"
                  onClick={() => handlers.onOpenMedia({ url: message.mediaUrl!, type: 'IMAGE', name: 'Sticker' })}
                  className="cursor-zoom-in"
                >
                  <img
                    src={message.mediaUrl}
                    alt="Sticker"
                    className="h-28 w-28 sm:h-32 sm:w-32 object-contain drop-shadow-sm"
                    loading="lazy"
                  />
                </button>
              ) : (
                <span className="text-5xl leading-none py-1">{message.content}</span>
              )}
            </div>
          )}

          {message.type === 'AUDIO' && message.mediaUrl && (
            <div className="mb-1">
              <VoiceNotePlayer
                src={message.mediaUrl}
                durationSec={message.durationSec}
                own={own}
              />
            </div>
          )}

          {message.type === 'FILE' && message.mediaUrl && (
            <a
              href={`${message.mediaUrl}${message.mediaUrl.includes('?') ? '&' : '?'}download=1`}
              target="_blank"
              rel="noreferrer"
              download={message.mediaName || undefined}
              className={`mb-1.5 flex items-center gap-2.5 rounded-xl px-2.5 py-2 transition ${
                own
                  ? 'bg-white/15 hover:bg-white/25'
                  : 'bg-[#F6F9FF] border border-[#DCE7F7] hover:bg-[#EDF3FD]'
              }`}
            >
              <span
                className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 ${
                  own ? 'bg-white/20' : 'bg-[#E9F0FC] text-[#3B6FE0]'
                }`}
              >
                <FileText className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className={`block truncate text-[11.5px] font-bold ${own ? 'text-white' : 'text-[#0F1B2D]'}`}>
                  {message.mediaName || 'Document'}
                </span>
                <span className={`block text-[9.5px] ${own ? 'text-white/70' : 'text-[#5F7291]'}`}>
                  {formatBytes(message.mediaSize)}
                  {message.mediaMime ? ` · ${message.mediaMime.split('/').pop()?.toUpperCase()}` : ''}
                </span>
              </span>
              <Download className={`h-4 w-4 shrink-0 ${own ? 'text-white' : 'text-[#3B6FE0]'}`} />
            </a>
          )}

          {/* Poll */}
          {message.type === 'POLL' && message.poll && (
            <PollBlock
              poll={message.poll}
              own={own}
              userId={userId}
              isAdmin={detail.isAdmin}
              onVote={handlers.onVote}
              onClose={handlers.onClosePoll}
            />
          )}

          {/* Event */}
          {message.type === 'EVENT' && message.event && (
            <EventBlock
              event={message.event}
              own={own}
              userId={userId}
              isAdmin={detail.isAdmin}
              showAttendees={showAttendees}
              setShowAttendees={setShowAttendees}
              onRsvp={handlers.onRsvp}
              onCheckin={handlers.onCheckin}
              onEdit={handlers.onEditEvent}
              onDelete={handlers.onDeleteEvent}
            />
          )}

          {/* Call */}
          {isCallMessage && (
            <div
              className={`rounded-xl px-2.5 py-2.5 mt-1 mb-0.5 min-w-[210px] ${
                own ? 'bg-white/15' : 'bg-[#F6F9FF] border border-[#DCE7F7]'
              }`}
            >
              <div className="flex items-center gap-2 mb-2">
                <span
                  className={`h-9 w-9 rounded-xl flex items-center justify-center ${
                    callMeta?.callKind === 'VIDEO'
                      ? 'bg-[#C9A227] text-[#1c1503]'
                      : own
                      ? 'bg-white/20'
                      : 'bg-[#3B6FE0] text-white'
                  }`}
                >
                  {callMeta?.callKind === 'VIDEO' ? <Video className="h-4 w-4" /> : <Phone className="h-4 w-4" />}
                </span>
                <div className="min-w-0">
                  <div className={`text-[11.5px] font-bold ${own ? 'text-white' : 'text-[#0F1B2D]'}`}>
                    Group {callMeta?.callKind === 'VIDEO' ? 'video' : 'voice'} call
                  </div>
                  <div className={`text-[9.5px] ${own ? 'text-white/70' : 'text-[#5F7291]'}`}>
                    {isCallActive
                      ? `${activeCall?.participantCount || 0} in the room right now`
                      : message.content}
                  </div>
                </div>
              </div>
              {isCallActive ? (
                <button
                  type="button"
                  onClick={() => handlers.onJoinCall(message)}
                  className="w-full h-8 rounded-xl bg-[#C9A227] hover:bg-[#b8931f] text-[#1c1503] text-[11px] font-extrabold flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <PhoneCall className="h-3.5 w-3.5" /> Join call
                </button>
              ) : (
                <div
                  className={`h-8 rounded-xl flex items-center justify-center gap-1.5 text-[10.5px] font-bold ${
                    own ? 'bg-white/10 text-white/70' : 'bg-[#EDF3FD] text-[#5F7291]'
                  }`}
                >
                  <PhoneOff className="h-3.5 w-3.5" /> Call ended
                </div>
              )}
            </div>
          )}

          {/* Text / caption */}
          {message.type !== 'STICKER' && message.content && (
            <div
              className={`text-[12.5px] leading-relaxed whitespace-pre-wrap break-words select-text ${
                message.type === 'POLL' || message.type === 'EVENT' || isCallMessage ? 'hidden' : ''
              }`}
            >
              <RichMessageText
                text={message.content}
                own={own}
                mentionNames={mentionNames}
              />
            </div>
          )}
          {message.type === 'STICKER' && message.content && !message.mediaUrl && null}

          {/* Meta row */}
          <div
            className={`mt-1 flex items-center justify-end gap-1.5 text-[9px] ${
              own ? 'text-white/70' : 'text-[#93A4BE]'
            }`}
          >
            {message.isAnnouncement && own && (
              <span className="inline-flex items-center gap-0.5 font-bold text-amber-200">
                <Megaphone className="h-2.5 w-2.5" /> Announcement
              </span>
            )}
            {message.pinnedAt && own && !message.isAnnouncement && (
              <span className="inline-flex items-center gap-0.5 font-bold text-white/80">
                <Pin className="h-2.5 w-2.5" />
              </span>
            )}
            {message.expiresAt && (
              <span title={`Disappears ${formatEventDate(message.expiresAt)}`} className="inline-flex">
                <Clock className="h-2.5 w-2.5" />
              </span>
            )}
            {message.editedAt && <span className="italic">edited</span>}
            <span className="whitespace-nowrap">{formatClock(message.createdAt)}</span>
            {own &&
              (message._pending ? (
                <Clock className="h-3 w-3 animate-pulse" />
              ) : message.readByAll ? (
                <CheckCheck
                  className="h-3.5 w-3.5 text-[#53BDEB]"
                  aria-label={`Read by all ${message.totalOthers} members`}
                />
              ) : message.delivered ? (
                <CheckCheck
                  className="h-3.5 w-3.5 text-white/60"
                  aria-label={`Delivered to all ${message.totalOthers} members`}
                />
              ) : (
                <Check
                  className="h-3.5 w-3.5 text-white/60"
                  aria-label={`Delivered to ${message.deliveredCount} of ${message.totalOthers} members`}
                />
              ))}
          </div>
        </div>

        {/* Reactions strip */}
        {(message.reactions.length > 0 || message.poll || message.event) && message.reactions.length > 0 && (
          <div className={`flex flex-wrap items-center gap-1 mt-1 ${own ? 'justify-end' : 'justify-start'}`}>
            {message.reactions.map((r) => (
              <button
                key={r.emoji}
                type="button"
                onClick={() => handlers.onReact(message, r.emoji)}
                title={r.reactedByMe ? 'Remove your reaction' : `React ${r.emoji}`}
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold border transition cursor-pointer ${
                  r.reactedByMe
                    ? 'bg-[#E9F0FC] border-[#3B6FE0] text-[#2A54BF]'
                    : 'bg-white border-[#DCE7F7] text-[#5F7291] hover:bg-[#F6F9FF]'
                }`}
              >
                <span className="text-[12px] leading-none">{r.emoji}</span>
                {r.count > 1 && <span>{r.count}</span>}
              </button>
            ))}
          </div>
        )}

        {/* Action menu trigger */}
        <div className={`absolute top-0 ${own ? '-left-8' : '-right-8'} sm:opacity-100 transition`}>
          <button
            ref={actionBtnRef}
            type="button"
            onClick={() => (menuOpen ? setMenuOpen(false) : openActionMenu())}
            title="Message actions"
            aria-label="Message actions"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            className="h-7 w-7 rounded-full bg-white/95 border border-[#DCE7F7] shadow-sm text-[#5F7291] hover:text-[#3B6FE0] hover:bg-[#F6F9FF] flex items-center justify-center transition cursor-pointer sm:opacity-0 sm:group-hover/bubble:opacity-100"
          >
            <MoreHorizontal className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Action menu (portaled to body and clamped to the viewport) */}
      {menuOpen &&
        menuPos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={{
              position: 'fixed',
              left: menuPos.left,
              top: menuPos.top,
              bottom: menuPos.bottom,
              width: menuPos.width,
              maxHeight: menuPos.maxHeight,
            }}
            className="z-[160] overflow-y-auto overscroll-contain rounded-2xl bg-white border border-[#DCE7F7] shadow-2xl p-1.5 text-[#0F1B2D]"
          >
            <div className="flex items-center justify-between gap-0.5 px-1 pb-1.5 mb-1 border-b border-[#EDF3FD]">
              {QUICK_REACTIONS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => {
                    handlers.onReact(message, emoji)
                    setMenuOpen(false)
                  }}
                  className="h-7 w-7 rounded-full hover:bg-[#F6F9FF] text-base leading-none flex items-center justify-center transition cursor-pointer"
                  title={`React ${emoji}`}
                >
                  {emoji}
                </button>
              ))}
            </div>
            <MenuItem
              icon={<Reply className="h-3.5 w-3.5" />}
              label="Reply"
              onClick={() => {
                handlers.onReply(message)
                setMenuOpen(false)
              }}
            />
            {message.content && (
              <MenuItem
                icon={<Copy className="h-3.5 w-3.5" />}
                label="Copy text"
                onClick={async () => {
                  await copyText(message.content)
                  setMenuOpen(false)
                  handlers.onCopy?.('Message copied')
                }}
              />
            )}
            {messageLinks.map((link) => (
              <MenuItem
                key={`copy-link-${link}`}
                icon={<Link2 className="h-3.5 w-3.5" />}
                label={messageLinks.length === 1 ? 'Copy link' : `Copy link · ${linkHostLabel(link)}`}
                onClick={async () => {
                  await copyText(normalizeLink(link))
                  setMenuOpen(false)
                  handlers.onCopy?.('Link copied')
                }}
              />
            ))}
            {message.mediaUrl && message.mediaUrl.startsWith('/api/groups/media') && (
              <a
                href={`${message.mediaUrl}&download=1`}
                target="_blank"
                rel="noreferrer"
                download={message.mediaName || undefined}
                onClick={() => setMenuOpen(false)}
                className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-[11.5px] font-semibold hover:bg-[#F6F9FF] transition"
              >
                <Download className="h-3.5 w-3.5 text-[#3B6FE0]" /> Download
              </a>
            )}
            {canEdit && (
              <MenuItem
                icon={<Pencil className="h-3.5 w-3.5" />}
                label="Edit"
                onClick={() => {
                  handlers.onEdit(message)
                  setMenuOpen(false)
                }}
              />
            )}
            {canForward && (
              <MenuItem
                icon={<Forward className="h-3.5 w-3.5" />}
                label="Forward"
                onClick={() => {
                  handlers.onForward(message)
                  setMenuOpen(false)
                }}
              />
            )}
            {canPin && (
              <MenuItem
                icon={message.pinnedAt ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
                label={message.pinnedAt ? 'Unpin message' : 'Pin message'}
                onClick={() => {
                  handlers.onPin(message, !message.pinnedAt)
                  setMenuOpen(false)
                }}
              />
            )}
            {detail.isAdmin && (
              <MenuItem
                icon={<Megaphone className="h-3.5 w-3.5" />}
                label={message.isAnnouncement ? 'Remove announcement' : 'Make announcement'}
                onClick={() => {
                  handlers.onAnnounce(message, !message.isAnnouncement)
                  setMenuOpen(false)
                }}
              />
            )}
            {canDelete && (
              <MenuItem
                icon={<Trash2 className="h-3.5 w-3.5" />}
                label="Delete"
                danger
                onClick={() => {
                  handlers.onDelete(message)
                  setMenuOpen(false)
                }}
              />
            )}
          </div>,
          document.body
        )}

      {/* Image lightbox */}
      {lightboxOpen &&
        message.mediaUrl &&
        typeof document !== 'undefined' &&
        createPortal(
        <div
          className="fixed inset-0 z-[140] bg-black/85 flex items-center justify-center p-4"
          onClick={() => setLightboxOpen(false)}
        >
          <button
            type="button"
            className="absolute top-4 right-4 h-10 w-10 rounded-full bg-white/15 text-white flex items-center justify-center"
            onClick={() => setLightboxOpen(false)}
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={message.mediaUrl}
            alt={message.mediaName || 'Media preview'}
            className="max-h-[90vh] max-w-[94vw] object-contain rounded-xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>,
          document.body
        )}
      </div>
    </div>
  )
}

function MenuItem({
  icon,
  label,
  onClick,
  danger,
}: {
  icon: React.ReactNode
  label: string
  onClick: () => void
  danger?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full flex items-center gap-2 rounded-xl px-2.5 py-2 text-[11.5px] font-semibold transition cursor-pointer ${
        danger ? 'text-rose-600 hover:bg-rose-50' : 'hover:bg-[#F6F9FF]'
      }`}
    >
      <span className={danger ? 'text-rose-500' : 'text-[#3B6FE0]'}>{icon}</span>
      {label}
    </button>
  )
}

function PollBlock({
  poll,
  own,
  userId,
  isAdmin,
  onVote,
  onClose,
}: {
  poll: GroupPollData
  own: boolean
  userId: string
  isAdmin: boolean
  onVote: (pollId: string, optionIds: string[]) => Promise<boolean>
  onClose: (poll: GroupPollData) => void
}) {
  const [selected, setSelected] = useState<string[]>(poll.myVotes || [])
  const [voting, setVoting] = useState(false)
  useEffect(() => {
    setSelected(poll.myVotes || [])
    setVoting(false)
  }, [poll.id, poll.myVotes.join('|')])

  const totalVoters = Math.max(0, poll.totalVotes)
  const canManage = isAdmin || poll.createdById === userId
  const textMain = own ? 'text-white' : 'text-[#0F1B2D]'
  const textSub = own ? 'text-white/70' : 'text-[#5F7291]'

  const handleClick = async (optionId: string) => {
    if (poll.closed || voting) return
    let next: string[]
    if (!poll.allowsMultiple) {
      next = poll.myVotes.includes(optionId) ? [] : [optionId]
    } else {
      next = selected.includes(optionId)
        ? selected.filter((id) => id !== optionId)
        : [...selected, optionId]
    }
    const previous = selected
    setSelected(next)
    setVoting(true)
    try {
      const ok = await onVote(poll.id, next)
      if (ok === false) setSelected(previous)
    } catch {
      setSelected(previous)
    } finally {
      setVoting(false)
    }
  }

  const handleSubmit = async () => {
    if (poll.closed || voting || selected.length === 0) return
    setVoting(true)
    try {
      const ok = await onVote(poll.id, selected)
      if (ok === false) setSelected(poll.myVotes || [])
    } catch {
      setSelected(poll.myVotes || [])
    } finally {
      setVoting(false)
    }
  }

  const dirty =
    poll.allowsMultiple &&
    (selected.length !== poll.myVotes.length || selected.some((id) => !poll.myVotes.includes(id)))

  return (
    <div
      className={`rounded-xl p-2.5 mb-1 min-w-[230px] max-w-full ${
        own ? 'bg-white/12' : 'bg-[#F6F9FF] border border-[#DCE7F7]'
      }`}
    >
      <div className="flex items-center gap-1.5 mb-1.5">
        <BarChart3 className={`h-4 w-4 ${own ? 'text-amber-200' : 'text-[#3B6FE0]'}`} />
        <span className={`text-[11px] font-extrabold uppercase tracking-wide ${textSub}`}>
          {poll.closed ? 'Poll closed' : poll.allowsMultiple ? 'Poll · Multi-choice' : 'Poll'}
        </span>
      </div>
      <div className={`text-[15px] font-bold leading-snug mb-2.5 break-words ${textMain}`}>{poll.question}</div>
      <div className="space-y-1.5">
        {poll.options.map((opt) => {
          const pct = totalVoters > 0 ? Math.round((opt.votes / totalVoters) * 100) : 0
          const chosen = poll.myVotes.includes(opt.id)
          const pendingChoice = poll.allowsMultiple && selected.includes(opt.id)
          const active = poll.allowsMultiple ? pendingChoice || chosen : chosen
          return (
            <button
              key={opt.id}
              type="button"
              disabled={poll.closed}
              onClick={() => handleClick(opt.id)}
              className={`relative w-full text-left rounded-lg px-2.5 py-2 overflow-hidden border transition cursor-pointer disabled:cursor-default ${
                active
                  ? own
                    ? 'border-amber-200/80 bg-white/10'
                    : 'border-[#3B6FE0] bg-[#E9F0FC]/60'
                  : own
                  ? 'border-white/15 hover:bg-white/10'
                  : 'border-[#DCE7F7] bg-white hover:bg-[#F6F9FF]'
              }`}
            >
              <span
                className={`absolute inset-y-0 left-0 transition-all duration-500 ${
                  own ? 'bg-white/15' : 'bg-[#3B6FE0]/12'
                }`}
                style={{ width: `${pct}%` }}
              />
              <span className="relative flex items-center justify-between gap-2">
                <span className={`text-[13.5px] font-semibold flex items-center gap-2 min-w-0 leading-snug ${textMain}`}>
                  {poll.allowsMultiple && (
                    <span
                      className={`h-4 w-4 rounded-md border flex items-center justify-center shrink-0 ${
                        pendingChoice
                          ? 'bg-[#3B6FE0] border-[#3B6FE0] text-white'
                          : own
                          ? 'border-white/50'
                          : 'border-[#C9D8EE]'
                      }`}
                    >
                      {pendingChoice && <Check className="h-3 w-3" />}
                    </span>
                  )}
                  {!poll.allowsMultiple && chosen && <Check className="h-3.5 w-3.5 shrink-0 text-[#3B6FE0] sm:text-inherit" />}
                  <span className="break-words">{opt.text}</span>
                </span>
                <span className={`text-xs font-bold shrink-0 ${textSub}`}>{pct}%</span>
              </span>
            </button>
          )
        })}
      </div>
      <div className={`mt-2.5 flex items-center justify-between gap-2 text-[11.5px] ${textSub}`}>
        <span>
          {totalVoters} {totalVoters === 1 ? 'vote' : 'votes'}
          {poll.options.some((o) => o.votes > 0) ? ` · ${poll.options.map((o) => o.votes).join('/')}` : ''}
        </span>
        <div className="flex items-center gap-1.5">
          {poll.allowsMultiple && !poll.closed && (
            <button
              type="button"
              disabled={!dirty || selected.length === 0 || voting}
              onClick={handleSubmit}
              className={`rounded-lg px-2.5 py-1 text-[11.5px] font-extrabold transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                own ? 'bg-[#C9A227] text-[#1c1503]' : 'bg-[#3B6FE0] text-white'
              }`}
            >
              {poll.myVotes.length > 0 ? 'Update vote' : 'Submit vote'}
            </button>
          )}
          {canManage && !poll.closed && (
            <button
              type="button"
              onClick={() => onClose(poll)}
              className={`rounded-lg px-2.5 py-1 text-[11.5px] font-bold border transition cursor-pointer ${
                own ? 'border-white/30 hover:bg-white/10' : 'border-[#DCE7F7] hover:bg-[#F6F9FF]'
              }`}
            >
              Close poll
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

function EventBlock({
  event,
  own,
  userId,
  isAdmin,
  showAttendees,
  setShowAttendees,
  onRsvp,
  onCheckin,
  onEdit,
  onDelete,
}: {
  event: GroupEventData
  own: boolean
  userId: string
  isAdmin: boolean
  showAttendees: boolean
  setShowAttendees: (v: boolean) => void
  onRsvp: (eventId: string, status: 'GOING' | 'MAYBE' | 'NOT_GOING') => void
  onCheckin: (eventId: string, userId: string, checkedIn: boolean) => void
  onEdit: (ev: GroupEventData) => void
  onDelete: (ev: GroupEventData) => void
}) {
  const canManage = isAdmin || event.createdById === userId
  const started = new Date(event.startsAt).getTime() <= Date.now()
  const textMain = own ? 'text-white' : 'text-[#0F1B2D]'
  const textSub = own ? 'text-white/75' : 'text-[#5F7291]'
  return (
    <div
      className={`rounded-xl p-2.5 mb-1 min-w-[240px] max-w-full ${
        own ? 'bg-white/12' : 'bg-[#F6F9FF] border border-[#DCE7F7]'
      }`}
    >
      <div className="flex items-center gap-1.5 mb-1">
        <CalendarDays className={`h-3.5 w-3.5 ${own ? 'text-amber-200' : 'text-[#3B6FE0]'}`} />
        <span className={`text-[9px] font-extrabold uppercase tracking-wide ${textSub}`}>Group event</span>
      </div>
      <div className={`text-[12.5px] font-bold leading-snug break-words ${textMain}`}>{event.title}</div>
      <div className={`mt-1.5 space-y-1 text-[10.5px] font-medium ${textSub}`}>
        <div className="flex items-center gap-1.5">
          <Clock className="h-3 w-3 shrink-0" />
          <span>
            {formatEventDate(event.startsAt)}
            {event.endsAt ? ` – ${formatEventDate(event.endsAt)}` : ''}
          </span>
        </div>
        {event.location && (
          <div className="flex items-center gap-1.5">
            <MapPin className="h-3 w-3 shrink-0" />
            <span className="break-words">{event.location}</span>
          </div>
        )}
        {event.description && (
          <p className={`text-[11px] leading-relaxed whitespace-pre-wrap break-words ${own ? 'text-white/85' : 'text-[#475874]'}`}>
            {event.description}
          </p>
        )}
      </div>

      <div className="mt-2 grid grid-cols-3 gap-1">
        {(
          [
            { id: 'GOING', label: 'Going' },
            { id: 'MAYBE', label: 'Maybe' },
            { id: 'NOT_GOING', label: "Can't go" },
          ] as const
        ).map((opt) => {
          const active = event.myRsvp === opt.id
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onRsvp(event.id, opt.id)}
              className={`rounded-lg px-1.5 py-1.5 text-[10px] font-extrabold transition cursor-pointer border ${
                active
                  ? own
                    ? 'bg-[#C9A227] text-[#1c1503] border-[#C9A227]'
                    : 'bg-[#3B6FE0] text-white border-[#3B6FE0]'
                  : own
                  ? 'border-white/25 text-white hover:bg-white/10'
                  : 'border-[#DCE7F7] bg-white text-[#5F7291] hover:bg-[#EDF3FD]'
              }`}
            >
              {opt.label}
            </button>
          )
        })}
      </div>

      <div className={`mt-2 flex flex-wrap items-center gap-1.5 text-[9.5px] font-semibold ${textSub}`}>
        <span>✅ {event.counts?.GOING || 0} going</span>
        <span>· 🤔 {event.counts?.MAYBE || 0} maybe</span>
        {event.checkedInCount > 0 && <span>· 🎟️ {event.checkedInCount} checked in</span>}
      </div>

      {(event.myRsvp === 'GOING' || event.myRsvp === 'MAYBE') && (
        <button
          type="button"
          onClick={() => onCheckin(event.id, userId, !event.myCheckedIn)}
          className={`mt-2 w-full h-7 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1.5 border transition cursor-pointer ${
            event.myCheckedIn
              ? own
                ? 'border-emerald-200 bg-emerald-400/20 text-emerald-100'
                : 'border-emerald-300 bg-emerald-50 text-emerald-700'
              : own
              ? 'border-white/25 hover:bg-white/10'
              : 'border-[#DCE7F7] bg-white text-[#3B6FE0] hover:bg-[#EDF3FD]'
          }`}
        >
          <CheckCircle2 className="h-3 w-3" />
          {event.myCheckedIn ? "You're checked in (tap to undo)" : started ? 'Check in to event' : 'Check in early'}
        </button>
      )}

      <div className="mt-2 flex items-center justify-between gap-2 flex-wrap">
        <button
          type="button"
          onClick={() => setShowAttendees(!showAttendees)}
          className={`inline-flex items-center gap-1 text-[9.5px] font-bold underline-offset-2 hover:underline cursor-pointer ${textSub}`}
        >
          <Users className="h-3 w-3" /> {showAttendees ? 'Hide attendees' : 'View attendees'}
        </button>
        {canManage && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onEdit(event)}
              className={`text-[9.5px] font-bold underline cursor-pointer ${textSub}`}
            >
              Edit
            </button>
            <button
              type="button"
              onClick={() => onDelete(event)}
              className="text-[9.5px] font-bold underline text-rose-400 cursor-pointer"
            >
              Delete
            </button>
          </div>
        )}
      </div>

      {showAttendees && (
        <div className={`mt-2 space-y-1.5 border-t pt-2 ${own ? 'border-white/20' : 'border-[#DCE7F7]'}`}>
          {event.rsvps.length === 0 && (
            <div className={`text-[10px] ${textSub}`}>No responses yet. Be the first to RSVP.</div>
          )}
          {event.rsvps.map((r) => (
            <div key={r.userId} className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <GroupAvatar name={r.name} avatarUrl={r.avatarUrl} size="xs" seed={r.userId} />
                <span className={`text-[10.5px] font-semibold truncate ${textMain}`}>{r.name}</span>
                <span
                  className={`text-[8.5px] font-bold rounded px-1 py-0.5 ${
                    r.status === 'GOING'
                      ? 'bg-emerald-100 text-emerald-700'
                      : r.status === 'MAYBE'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {r.status === 'GOING' ? 'Going' : r.status === 'MAYBE' ? 'Maybe' : "Can't go"}
                </span>
                {r.checkedIn && (
                  <span className="text-[8.5px] font-bold text-emerald-600">✓ Checked in</span>
                )}
              </div>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => onCheckin(event.id, r.userId, !r.checkedIn)}
                  className={`text-[9px] font-bold rounded px-1.5 py-0.5 border transition cursor-pointer ${
                    own
                      ? 'border-white/30 hover:bg-white/10'
                      : 'border-[#DCE7F7] hover:bg-white'
                  }`}
                >
                  {r.checkedIn ? 'Undo' : 'Check in'}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
