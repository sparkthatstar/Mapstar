'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  BarChart3,
  CalendarDays,
  FileText,
  Image as ImageIcon,
  Loader2,
  Lock,
  Mic,
  Paperclip,
  Plus,
  Search,
  Send,
  Smile,
  Square,
  Sticker,
  Trash2,
  Video,
  X,
} from 'lucide-react'
import type {
  GroupDetail,
  GroupEventData,
  GroupMemberInfo,
  GroupMessage,
} from './group-chat-types'
import EmojiPicker from './emoji-picker'
import { apiJson, formatClock, formatDuration } from './group-chat-ui'

const EMOJI_STICKERS = [
  '😂', '❤️', '🔥', '👍', '🙏', '😍', '🎉', '😎', '😭', '🤔', '👏', '💯',
  '🥳', '😴', '🤩', '😇', '🫶', '👌', '💪', '🚀', '✨', '🌟', '💛', '💙',
  '🏡', '🏠', '🔑', '📍', '📚', '💼', '🎓', '⚡', '🍕', '☕', '🎵', '🏆',
]

const CURATED_GIFS = [
  { id: 'curated-1', url: 'https://media.giphy.com/media/3o7abKhOpu0NwenH3O/giphy.gif' },
  { id: 'curated-2', url: 'https://media.giphy.com/media/111ebonMs90YLu/giphy.gif' },
  { id: 'curated-3', url: 'https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif' },
  { id: 'curated-4', url: 'https://media.giphy.com/media/26ufdipQqU2lhNA4g/giphy.gif' },
  { id: 'curated-5', url: 'https://media.giphy.com/media/3oEjI6SIIHBdRxXI40/giphy.gif' },
  { id: 'curated-6', url: 'https://media.giphy.com/media/kyLYXonQYMaeHaUa24/giphy.gif' },
]

function pad(n: number) {
  return String(n).padStart(2, '0')
}

function toLocalInput(value?: string | Date | null, fallbackOffsetMs?: number) {
  const d = value ? new Date(value) : new Date(Date.now() + (fallbackOffsetMs ?? 3600 * 1000))
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

interface GroupComposerProps {
  groupId: string
  detail: GroupDetail
  members: GroupMemberInfo[]
  userId: string
  replyTarget: GroupMessage | null
  editingMessage: GroupMessage | null
  editEventRequest: GroupEventData | null
  onEditEventHandled: () => void
  onCancelReply: () => void
  onCancelEdit: () => void
  onSent: () => void
  onMessageCreated: (message: GroupMessage, scroll?: boolean) => void
  onMessageConfirmed: (tempId: string, message: GroupMessage) => void
  onMessageFailed: (tempId: string, error: string) => void
  onMessageUpdated: (message: GroupMessage) => void
  onToast: (msg: string, tone?: 'ok' | 'err') => void
}

export default function GroupComposer({
  groupId,
  detail,
  members,
  userId,
  replyTarget,
  editingMessage,
  editEventRequest,
  onEditEventHandled,
  onCancelReply,
  onCancelEdit,
  onSent,
  onMessageCreated,
  onMessageConfirmed,
  onMessageFailed,
  onMessageUpdated,
  onToast,
}: GroupComposerProps) {
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [uploading, setUploading] = useState<string | null>(null)
  const [attachOpen, setAttachOpen] = useState(false)
  const [stickerOpen, setStickerOpen] = useState(false)
  const [stickerTab, setStickerTab] = useState<'stickers' | 'gifs'>('stickers')
  const [gifQuery, setGifQuery] = useState('')
  const [gifResults, setGifResults] = useState<{ id: string; url: string }[]>([])
  const [gifLoading, setGifLoading] = useState(false)
  const [gifError, setGifError] = useState(false)
  const [mentionQuery, setMentionQuery] = useState<string | null>(null)
  const [pendingMentions, setPendingMentions] = useState<string[]>([])

  // Recording
  const [recording, setRecording] = useState<{ seconds: number } | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const cancelledRef = useRef(false)
  const recordStartRef = useRef(0)
  const recordMimeRef = useRef('')

  // Poll modal
  const [pollModal, setPollModal] = useState<{
    question: string
    options: string[]
    allowsMultiple: boolean
    closesInMinutes: string
  } | null>(null)
  const [pollSubmitting, setPollSubmitting] = useState(false)

  // Event modal
  const [eventModal, setEventModal] = useState<{
    eventId?: string
    title: string
    description: string
    location: string
    startsAt: string
    endsAt: string
    reminderMinutes: string
  } | null>(null)
  const [eventSubmitting, setEventSubmitting] = useState(false)

  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const attachRef = useRef<HTMLDivElement | null>(null)
  const stickerRef = useRef<HTMLDivElement | null>(null)
  const imageInputRef = useRef<HTMLInputElement | null>(null)
  const videoInputRef = useRef<HTMLInputElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const lastTypingSentRef = useRef(0)

  const messagesAllowed = detail.isAdmin || detail.allowMemberMessages !== false
  const mediaAllowed = detail.isAdmin || detail.allowMemberMedia
  const pollsAllowed = detail.isAdmin || detail.allowMemberPolls
  const eventsAllowed = detail.isAdmin || detail.allowMemberEvents
  const adminOnly = detail.isAdmin

  // Resize textarea to fit content
  const resizeTextarea = useCallback(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`
  }, [])

  useEffect(() => {
    resizeTextarea()
  }, [text, resizeTextarea])

  // Editing state initialisation
  useEffect(() => {
    if (editingMessage) {
      setText(editingMessage.content || '')
      setMentionQuery(null)
      requestAnimationFrame(() => {
        textareaRef.current?.focus()
        const len = textareaRef.current?.value.length || 0
        textareaRef.current?.setSelectionRange(len, len)
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingMessage?.id])

  useEffect(() => {
    if (replyTarget && !editingMessage) {
      requestAnimationFrame(() => textareaRef.current?.focus())
      setMentionQuery(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replyTarget?.id])

  // Event edit request from message bubble
  useEffect(() => {
    if (!editEventRequest) return
    setEventModal({
      eventId: editEventRequest.id,
      title: editEventRequest.title,
      description: editEventRequest.description || '',
      location: editEventRequest.location || '',
      startsAt: toLocalInput(editEventRequest.startsAt),
      endsAt: editEventRequest.endsAt ? toLocalInput(editEventRequest.endsAt) : '',
      reminderMinutes: String(editEventRequest.reminderMinutes ?? 15),
    })
    onEditEventHandled()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editEventRequest?.id])

  // Recording timer
  useEffect(() => {
    if (!recording) return
    const timer = setInterval(() => {
      setRecording((r) => (r ? { seconds: (Date.now() - recordStartRef.current) / 1000 } : r))
    }, 250)
    return () => clearInterval(timer)
  }, [recording !== null])

  // Outside click for attach menu
  useEffect(() => {
    if (!attachOpen) return
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (attachRef.current && !attachRef.current.contains(e.target as Node)) setAttachOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('touchstart', onDown)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('touchstart', onDown)
    }
  }, [attachOpen])

  // Outside click for sticker panel
  useEffect(() => {
    if (!stickerOpen) return
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (stickerRef.current && !stickerRef.current.contains(e.target as Node)) setStickerOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('touchstart', onDown)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('touchstart', onDown)
    }
  }, [stickerOpen])

  // GIF search
  useEffect(() => {
    if (!stickerOpen || stickerTab !== 'gifs') return
    let cancelled = false
    const timer = setTimeout(async () => {
      setGifLoading(true)
      setGifError(false)
      try {
        const q = gifQuery.trim()
        const url = q
          ? `https://api.giphy.com/v1/gifs/search?api_key=dc6zaTOxFJmzC&q=${encodeURIComponent(q)}&limit=18&rating=pg-13&lang=en`
          : `https://api.giphy.com/v1/gifs/trending?api_key=dc6zaTOxFJmzC&limit=18&rating=pg-13`
        const res = await fetch(url)
        if (!res.ok) throw new Error('GIF service unavailable')
        const data = await res.json()
        const items = (Array.isArray(data?.data) ? data.data : [])
          .map((g: any) => ({
            id: String(g.id || ''),
            url: String(g.images?.fixed_height?.url || g.images?.downsized?.url || ''),
          }))
          .filter((g: { id: string; url: string }) => g.id && g.url.startsWith('https://'))
        if (!cancelled) {
          if (items.length === 0) setGifError(true)
          else setGifResults(items)
        }
      } catch {
        if (!cancelled) setGifError(true)
      } finally {
        if (!cancelled) setGifLoading(false)
      }
    }, 420)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [stickerOpen, stickerTab, gifQuery])

  // Recover when switching from editing to normal text
  useEffect(() => {
    if (!editingMessage && text && !replyTarget) {
      // no-op: keep draft text
    }
  }, [editingMessage, text, replyTarget])

  // Cleanup recordings on unmount
  useEffect(() => {
    return () => {
      try {
        if (recorderRef.current && recorderRef.current.state !== 'inactive') {
          cancelledRef.current = true
          recorderRef.current.stop()
        }
      } catch {}
      try {
        streamRef.current?.getTracks().forEach((t) => t.stop())
      } catch {}
    }
  }, [])

  const stopTracks = () => {
    try {
      streamRef.current?.getTracks().forEach((t) => t.stop())
    } catch {}
    streamRef.current = null
    recorderRef.current = null
    chunksRef.current = []
  }

  const emitTyping = () => {
    const now = Date.now()
    if (now - lastTypingSentRef.current < 2200) return
    lastTypingSentRef.current = now
    fetch('/api/groups/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'typing', groupId, typing: true }),
    }).catch(() => {})
  }

  const activeMentions = () => {
    const found = new Set<string>()
    for (const id of pendingMentions) {
      const member = members.find((m) => m.userId === id)
      if (!member) continue
      const first = member.name.split(/\s+/)[0]
      if (text.includes(`@${member.name}`) || (first && text.includes(`@${first}`))) found.add(id)
    }
    return Array.from(found)
  }

  const clearComposer = () => {
    setText('')
    setPendingMentions([])
    setMentionQuery(null)
    onSent()
    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto'
        textareaRef.current.focus()
      }
    })
  }

  const sendTextOrEdit = async () => {
    if (sending || uploading || recording) return
    const content = text.trim()
    if (editingMessage) {
      if (!content && editingMessage.type === 'TEXT') {
        onToast('Message cannot be empty.', 'err')
        return
      }
      if ((editingMessage.content || '') === content) {
        onCancelEdit()
        clearComposer()
        return
      }
      setSending(true)
      try {
        const data = await apiJson('/api/groups/messages', {
          method: 'POST',
          body: JSON.stringify({ action: 'edit', groupId, messageId: editingMessage.id, content }),
        })
        if (data?.message) onMessageUpdated(data.message)
        clearComposer()
      } catch (err: any) {
        onToast(err?.message || 'Could not edit message.', 'err')
      } finally {
        setSending(false)
      }
      return
    }
    if (!content) return
    const mentions = activeMentions()
    const reply = replyTarget
    const me = members.find((m) => m.isMe || m.userId === userId)
    const tempId = `pending-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    const nowIso = new Date().toISOString()
    const optimistic: GroupMessage = {
      id: tempId,
      groupId,
      senderId: userId,
      senderName: me?.name || 'You',
      senderRole: me?.platformRole || 'USER',
      senderAvatarUrl: me?.avatarUrl || null,
      type: 'TEXT',
      content,
      mediaUrl: null,
      mediaMime: null,
      mediaName: null,
      mediaSize: null,
      durationSec: null,
      replyToId: reply?.id || null,
      replyTo: reply
        ? {
            id: reply.id,
            senderId: reply.senderId,
            senderName: reply.senderName,
            content: reply.content,
            type: reply.type,
            mediaName: reply.mediaName,
            mediaMime: reply.mediaMime,
            isDeleted: reply.isDeleted,
          }
        : null,
      forwardedFrom: null,
      mentions,
      isDeleted: false,
      editedAt: null,
      pinnedAt: null,
      pinnedById: null,
      isAnnouncement: false,
      metadata: null,
      expiresAt:
        detail.disappearingSeconds > 0
          ? new Date(Date.now() + detail.disappearingSeconds * 1000).toISOString()
          : null,
      createdAt: nowIso,
      updatedAt: nowIso,
      reactions: [],
      poll: null,
      event: null,
      own: true,
      deliveredCount: 0,
      readCount: 0,
      totalOthers: Math.max(0, detail.memberCount - 1),
      delivered: false,
      readByAll: false,
      _pending: true,
    }

    // Show the bubble and clear the input immediately — the network request
    // runs in the background so sending and typing the next message feel instant.
    setAttachOpen(false)
    setStickerOpen(false)
    setMentionQuery(null)
    clearComposer()
    onMessageCreated(optimistic, true)

    apiJson('/api/groups/messages', {
      method: 'POST',
      body: JSON.stringify({
        action: 'send',
        groupId,
        type: 'TEXT',
        content,
        replyToId: reply?.id || undefined,
        mentions,
      }),
    })
      .then((data) => {
        if (data?.message) onMessageConfirmed(tempId, data.message)
        else throw new Error('Message could not be sent.')
      })
      .catch((err: any) => {
        onMessageFailed(tempId, err?.message || 'Message could not be sent.')
        // Restore the failed text if the user hasn't started another draft.
        if (textareaRef.current && !textareaRef.current.value.trim()) {
          setText(content)
          setPendingMentions(mentions)
          requestAnimationFrame(() => {
            resizeTextarea()
            textareaRef.current?.focus()
          })
        }
      })
  }

  const handleFile = async (file: File, kind: 'image' | 'video' | 'gif' | 'file' | 'audio', durationSec?: number) => {
    if (uploading) return
    setAttachOpen(false)
    setStickerOpen(false)
    setUploading(file.name || 'media')
    try {
      const fd = new FormData()
      fd.append('groupId', groupId)
      fd.append('file', file)
      fd.append('kind', kind)
      const uploaded = await apiJson('/api/groups/upload', { method: 'POST', body: fd })
      const type =
        kind === 'audio'
          ? 'AUDIO'
          : kind === 'video'
          ? 'VIDEO'
          : kind === 'file'
          ? 'FILE'
          : kind === 'gif'
          ? 'GIF'
          : 'IMAGE'
      const caption = editingMessage ? '' : text.trim()
      const mediaName = kind === 'audio' ? 'Voice note' : uploaded.name || file.name
      const data = await apiJson('/api/groups/messages', {
        method: 'POST',
        body: JSON.stringify({
          action: 'send',
          groupId,
          type,
          content: caption,
          mediaUrl: uploaded.url,
          mediaMime: uploaded.mime,
          mediaName,
          mediaSize: uploaded.size,
          durationSec: kind === 'audio' ? Math.round(durationSec || 0) : undefined,
          replyToId: replyTarget?.id || undefined,
          mentions: caption ? activeMentions() : [],
        }),
      })
      if (data?.message) onMessageCreated(data.message, true)
      if (editingMessage) onCancelEdit()
      clearComposer()
    } catch (err: any) {
      onToast(err?.message || 'Upload failed. Please try again.', 'err')
    } finally {
      setUploading(null)
    }
  }

  const startRecording = async () => {
    if (recording) return
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      onToast('Voice recording is not supported in this browser.', 'err')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream
      const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']
      const mime = candidates.find((t) => {
        try {
          return MediaRecorder.isTypeSupported(t)
        } catch {
          return false
        }
      }) || ''
      const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream)
      recordMimeRef.current = mime || recorder.mimeType || 'audio/webm'
      chunksRef.current = []
      cancelledRef.current = false
      recordStartRef.current = Date.now()
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data)
      }
      recorder.onstop = () => {
        const wasCancelled = cancelledRef.current
        const chunks = chunksRef.current
        const duration = Math.max(1, (Date.now() - recordStartRef.current) / 1000)
        const blobType = recordMimeRef.current || 'audio/webm'
        stopTracks()
        setRecording(null)
        if (wasCancelled || chunks.length === 0) return
        const blob = new Blob(chunks, { type: blobType })
        const baseType = blobType.split(';')[0]
        const ext = baseType.includes('mp4') ? 'm4a' : baseType.includes('ogg') ? 'ogg' : 'webm'
        const file = new File([blob], `voice-note-${Date.now()}.${ext}`, { type: baseType })
        handleFile(file, 'audio', duration)
      }
      recorderRef.current = recorder
      recorder.start(250)
      setAttachOpen(false)
      setStickerOpen(false)
      setRecording({ seconds: 0 })
    } catch {
      stopTracks()
      onToast('Microphone permission is needed to record a voice note.', 'err')
    }
  }

  const finishRecording = (send: boolean) => {
    const rec = recorderRef.current
    if (!rec) {
      setRecording(null)
      stopTracks()
      return
    }
    cancelledRef.current = !send
    try {
      if (rec.state !== 'inactive') rec.stop()
      else {
        stopTracks()
        setRecording(null)
      }
    } catch {
      stopTracks()
      setRecording(null)
    }
  }

  const sendSticker = async (emoji: string) => {
    try {
      const data = await apiJson('/api/groups/messages', {
        method: 'POST',
        body: JSON.stringify({
          action: 'send',
          groupId,
          type: 'STICKER',
          content: emoji,
          replyToId: replyTarget?.id || undefined,
        }),
      })
      if (data?.message) onMessageCreated(data.message, true)
      setStickerOpen(false)
      onCancelReply()
    } catch (err: any) {
      onToast(err?.message || 'Could not send sticker.', 'err')
    }
  }

  const sendGif = async (url: string) => {
    try {
      const data = await apiJson('/api/groups/messages', {
        method: 'POST',
        body: JSON.stringify({
          action: 'send',
          groupId,
          type: 'GIF',
          content: '',
          mediaUrl: url,
          mediaMime: 'image/gif',
          mediaName: 'GIF',
          replyToId: replyTarget?.id || undefined,
        }),
      })
      if (data?.message) onMessageCreated(data.message, true)
      setStickerOpen(false)
      onCancelReply()
    } catch (err: any) {
      onToast(err?.message || 'Could not send GIF.', 'err')
    }
  }

  const openPollModal = () => {
    setAttachOpen(false)
    if (!pollsAllowed) {
      onToast('Only group admins can create polls in this group.', 'err')
      return
    }
    setPollModal({ question: '', options: ['', ''], allowsMultiple: false, closesInMinutes: '' })
  }

  const submitPoll = async () => {
    if (!pollModal || pollSubmitting) return
    const question = pollModal.question.trim()
    const options = pollModal.options.map((o) => o.trim()).filter(Boolean)
    if (question.length < 2) {
      onToast('Write a poll question.', 'err')
      return
    }
    if (options.length < 2) {
      onToast('Add at least two poll options.', 'err')
      return
    }
    setPollSubmitting(true)
    try {
      const data = await apiJson('/api/groups/polls', {
        method: 'POST',
        body: JSON.stringify({
          action: 'create',
          groupId,
          question,
          options,
          allowsMultiple: pollModal.allowsMultiple,
          closesInMinutes: pollModal.closesInMinutes ? Number(pollModal.closesInMinutes) : undefined,
        }),
      })
      if (data?.message) onMessageCreated(data.message, true)
      setPollModal(null)
    } catch (err: any) {
      onToast(err?.message || 'Could not create poll.', 'err')
    } finally {
      setPollSubmitting(false)
    }
  }

  const openEventModal = () => {
    setAttachOpen(false)
    if (!eventsAllowed) {
      onToast('Only group admins can create events in this group.', 'err')
      return
    }
    setEventModal({
      title: '',
      description: '',
      location: '',
      startsAt: toLocalInput(null, 3600 * 1000),
      endsAt: '',
      reminderMinutes: '15',
    })
  }

  const submitEvent = async () => {
    if (!eventModal || eventSubmitting) return
    if (eventModal.title.trim().length < 2) {
      onToast('Write an event title.', 'err')
      return
    }
    if (!eventModal.startsAt) {
      onToast('Choose when the event starts.', 'err')
      return
    }
    const starts = new Date(eventModal.startsAt)
    if (Number.isNaN(starts.getTime())) {
      onToast('Choose a valid start time.', 'err')
      return
    }
    let ends: string | null = null
    if (eventModal.endsAt) {
      const e = new Date(eventModal.endsAt)
      if (Number.isNaN(e.getTime())) {
        onToast('Choose a valid end time.', 'err')
        return
      }
      if (e.getTime() <= starts.getTime()) {
        onToast('End time must be after the start time.', 'err')
        return
      }
      ends = e.toISOString()
    }
    setEventSubmitting(true)
    try {
      const payload: any = {
        groupId,
        title: eventModal.title.trim(),
        description: eventModal.description.trim(),
        location: eventModal.location.trim(),
        startsAt: starts.toISOString(),
        endsAt: ends,
        reminderMinutes: Number(eventModal.reminderMinutes || 15),
      }
      if (eventModal.eventId) {
        const data = await apiJson('/api/groups/events', {
          method: 'POST',
          body: JSON.stringify({ action: 'update', eventId: eventModal.eventId, ...payload }),
        })
        if (data?.message) onMessageUpdated(data.message)
        onToast('Event updated.')
      } else {
        const data = await apiJson('/api/groups/events', {
          method: 'POST',
          body: JSON.stringify({ action: 'create', ...payload }),
        })
        if (data?.message) onMessageCreated(data.message, true)
      }
      setEventModal(null)
    } catch (err: any) {
      onToast(err?.message || 'Could not save event.', 'err')
    } finally {
      setEventSubmitting(false)
    }
  }

  const mentionSuggestions = useMemo(() => {
    if (mentionQuery === null) return []
    const q = mentionQuery.toLowerCase()
    return members
      .filter((m) => m.userId !== userId)
      .filter((m) => !q || m.name.toLowerCase().includes(q) || (m.label || '').toLowerCase().includes(q))
      .slice(0, 6)
  }, [mentionQuery, members, userId])

  const selectMention = (member: GroupMemberInfo) => {
    setText((prev) => {
      const replaced = prev.replace(/@([^\s@]*)$/, `@${member.name} `)
      return replaced === prev ? `${prev}@${member.name} ` : replaced
    })
    setPendingMentions((prev) => (prev.includes(member.userId) ? prev : [...prev, member.userId]))
    setMentionQuery(null)
    requestAnimationFrame(() => textareaRef.current?.focus())
  }

  const handleTextChange = (value: string) => {
    if (editingMessage) {
      setText(value)
      return
    }
    setText(value)
    if (value.trim()) emitTyping()
    const match = /@([^\s@]{0,40})$/.exec(value)
    if (match && value.lastIndexOf('@') === value.length - match[1].length - 1) {
      setMentionQuery(match[1])
    } else {
      setMentionQuery(null)
    }
  }

  const editingCaptionOnly = Boolean(editingMessage && editingMessage.type !== 'TEXT')
  const sendDisabled =
    sending ||
    Boolean(recording) ||
    Boolean(uploading) ||
    (editingMessage
      ? !text.trim() && editingMessage.type === 'TEXT'
      : !text.trim())

  return (
    <div className="relative shrink-0 border-t border-[#DCE7F7] bg-white px-2.5 sm:px-4 pt-2 pb-2.5">
      {/* Reply / edit bar */}
      {(replyTarget || editingMessage) && (
        <div className="mb-2 flex items-center gap-2 rounded-xl border border-[#DCE7F7] bg-[#F6F9FF] px-2.5 py-1.5">
          <span className="h-7 w-1 rounded-full bg-[#3B6FE0] shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="text-[9.5px] font-extrabold uppercase tracking-wide text-[#3B6FE0]">
              {editingMessage ? `Editing ${editingMessage.type === 'TEXT' ? 'message' : 'caption'}` : `Replying to ${replyTarget?.senderName}`}
            </div>
            <div className="text-[10.5px] text-[#5F7291] truncate">
              {editingMessage
                ? editingMessage.content || editingMessage.mediaName || 'Attachment'
                : replyTarget?.isDeleted
                ? 'Deleted message'
                : replyTarget?.content ||
                  (replyTarget?.mediaName ? `📎 ${replyTarget.mediaName}` : 'Attachment')}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              if (editingMessage) {
                onCancelEdit()
                setText('')
              } else {
                onCancelReply()
              }
              setMentionQuery(null)
            }}
            className="h-7 w-7 rounded-lg hover:bg-white text-[#5F7291] hover:text-[#0F1B2D] flex items-center justify-center transition cursor-pointer"
            title="Cancel"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Uploading indicator */}
      {uploading && (
        <div className="mb-2 flex items-center gap-2 rounded-xl border border-[#DCE7F7] bg-[#F6F9FF] px-2.5 py-1.5 text-[10.5px] font-semibold text-[#475874]">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#3B6FE0]" />
          <span className="truncate">Uploading {uploading}…</span>
        </div>
      )}

      {/* Mention suggestions */}
      {mentionSuggestions.length > 0 && !editingMessage && (
        <div className="absolute bottom-full left-2.5 sm:left-4 mb-2 z-30 w-64 max-w-[calc(100%-20px)] rounded-2xl border border-[#DCE7F7] bg-white shadow-xl p-1.5">
          <div className="px-2 py-1 text-[9px] font-extrabold uppercase tracking-wide text-[#5F7291]">
            Mention a member
          </div>
          {mentionSuggestions.map((m) => (
            <button
              key={m.userId}
              type="button"
              onClick={() => selectMention(m)}
              className="w-full flex items-center gap-2 rounded-xl px-2 py-1.5 hover:bg-[#F6F9FF] transition text-left cursor-pointer"
            >
              <span className="h-6 w-6 rounded-lg bg-[#3B6FE0] text-white text-[9px] font-bold flex items-center justify-center shrink-0">
                {m.name.slice(0, 2).toUpperCase()}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[11px] font-bold text-[#0F1B2D] truncate">{m.name}</span>
                <span className="block text-[9px] text-[#5F7291]">
                  {m.role === 'ADMIN' ? 'Group admin' : m.label || 'Member'}
                </span>
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Attach menu */}
      {attachOpen && (
        <div
          ref={attachRef}
          className="absolute bottom-full left-2.5 sm:left-4 mb-2 z-30 w-64 rounded-2xl border border-[#DCE7F7] bg-white shadow-xl p-1.5"
        >
          <AttachItem
            icon={<ImageIcon className="h-4 w-4" />}
            title="Photo"
            subtitle="JPEG, PNG, WebP, GIF up to 10 MB"
            locked={!mediaAllowed}
            onClick={() => {
              if (!mediaAllowed) return onToast('Only group admins can share media in this group.', 'err')
              imageInputRef.current?.click()
              setAttachOpen(false)
            }}
          />
          <AttachItem
            icon={<Video className="h-4 w-4" />}
            title="Video"
            subtitle="MP4, WebM or MOV up to 50 MB"
            locked={!mediaAllowed}
            onClick={() => {
              if (!mediaAllowed) return onToast('Only group admins can share media in this group.', 'err')
              videoInputRef.current?.click()
              setAttachOpen(false)
            }}
          />
          <AttachItem
            icon={<FileText className="h-4 w-4" />}
            title="Document"
            subtitle="PDF, Office, TXT, CSV, ZIP up to 25 MB"
            locked={!mediaAllowed}
            onClick={() => {
              if (!mediaAllowed) return onToast('Only group admins can share media in this group.', 'err')
              fileInputRef.current?.click()
              setAttachOpen(false)
            }}
          />
          <div className="my-1 border-t border-[#EDF3FD]" />
          <AttachItem
            icon={<BarChart3 className="h-4 w-4" />}
            title="Poll"
            subtitle="Ask the group and vote"
            locked={!pollsAllowed}
            onClick={openPollModal}
          />
          <AttachItem
            icon={<CalendarDays className="h-4 w-4" />}
            title="Event"
            subtitle="Plan a meetup with RSVP & reminder"
            locked={!eventsAllowed}
            onClick={openEventModal}
          />
          <AttachItem
            icon={<Sticker className="h-4 w-4" />}
            title="Sticker or GIF"
            subtitle="Reactions, stickers & animated GIFs"
            locked={!mediaAllowed}
            onClick={() => {
              if (!mediaAllowed) return onToast('Only group admins can share stickers and GIFs in this group.', 'err')
              setAttachOpen(false)
              setStickerOpen(true)
            }}
          />
        </div>
      )}

      {/* Sticker / GIF panel */}
      {stickerOpen && (
        <div
          ref={stickerRef}
          className="absolute bottom-full left-2.5 sm:left-4 mb-2 z-30 w-[calc(100%-20px)] sm:w-[360px] max-w-[360px] h-[350px] rounded-2xl border border-[#DCE7F7] bg-white shadow-2xl flex flex-col overflow-hidden"
        >
          <div className="shrink-0 flex items-center justify-between gap-1 px-2.5 py-2 border-b border-[#EDF3FD]">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setStickerTab('stickers')}
                className={`rounded-xl px-2.5 py-1.5 text-[11px] font-bold transition cursor-pointer ${
                  stickerTab === 'stickers' ? 'bg-[#3B6FE0] text-white' : 'text-[#5F7291] hover:bg-[#F6F9FF]'
                }`}
              >
                Stickers
              </button>
              <button
                type="button"
                onClick={() => setStickerTab('gifs')}
                className={`rounded-xl px-2.5 py-1.5 text-[11px] font-bold transition cursor-pointer ${
                  stickerTab === 'gifs' ? 'bg-[#3B6FE0] text-white' : 'text-[#5F7291] hover:bg-[#F6F9FF]'
                }`}
              >
                GIFs
              </button>
            </div>
            <button
              type="button"
              onClick={() => setStickerOpen(false)}
              className="h-7 w-7 rounded-lg hover:bg-[#F6F9FF] text-[#5F7291] flex items-center justify-center cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          {stickerTab === 'stickers' ? (
            <div className="flex-1 overflow-y-auto p-2 grid grid-cols-6 gap-1 content-start">
              {EMOJI_STICKERS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => sendSticker(s)}
                  className="aspect-square rounded-xl hover:bg-[#F6F9FF] active:scale-90 text-2xl sm:text-[26px] leading-none flex items-center justify-center transition cursor-pointer"
                  title="Send sticker"
                >
                  {s}
                </button>
              ))}
            </div>
          ) : (
            <>
              <div className="shrink-0 p-2 border-b border-[#EDF3FD]">
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#93A4BE]" />
                  <input
                    value={gifQuery}
                    onChange={(e) => setGifQuery(e.target.value)}
                    placeholder="Search GIFs…"
                    className="w-full h-8 rounded-xl border border-[#DCE7F7] bg-[#F6F9FF] pl-8 pr-2 text-[11px] outline-none focus:border-[#3B6FE0]"
                  />
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-2">
                {gifLoading ? (
                  <div className="h-full flex items-center justify-center gap-2 text-[11px] text-[#5F7291]">
                    <Loader2 className="h-4 w-4 animate-spin" /> Loading GIFs…
                  </div>
                ) : gifError ? (
                  <div>
                    <div className="text-[10px] text-[#5F7291] mb-2">
                      GIF search is unavailable right now. Pick a classic below:
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {CURATED_GIFS.map((g) => (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => sendGif(g.url)}
                          className="rounded-xl overflow-hidden border border-[#DCE7F7] bg-[#F6F9FF] aspect-video cursor-pointer"
                        >
                          <img src={g.url} alt="GIF" className="h-full w-full object-cover" loading="lazy" />
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-1.5">
                    {(gifResults.length > 0 ? gifResults : CURATED_GIFS).map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => sendGif(g.url)}
                        className="rounded-xl overflow-hidden border border-[#DCE7F7] bg-[#F6F9FF] aspect-video cursor-pointer hover:ring-2 hover:ring-[#3B6FE0] transition"
                      >
                        <img src={g.url} alt="GIF" className="h-full w-full object-cover" loading="lazy" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="shrink-0 px-2.5 py-1.5 border-t border-[#EDF3FD] text-[8.5px] text-[#93A4BE]">
                GIF search powered by GIPHY
              </div>
            </>
          )}
        </div>
      )}

      {/* Hidden file inputs */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/avif,image/gif"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) handleFile(f, f.type === 'image/gif' ? 'gif' : 'image')
          e.target.value = ''
        }}
      />
      <input
        ref={videoInputRef}
        type="file"
        accept="video/*,.mp4,.m4v,.mov,.webm,.mkv,.avi,.3gp,.3g2,.ogv,.mpeg,.mpg,.ts,.flv,.wmv"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) handleFile(f, 'video')
          e.target.value = ''
        }}
      />
      <input
        ref={fileInputRef}
        type="file"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) handleFile(f, 'file')
          e.target.value = ''
        }}
      />

      {/* Composer row */}
      {recording ? (
        <div className="flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3 py-2">
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-rose-600" />
          </span>
          <span className="text-[11.5px] font-bold text-rose-700">Recording voice note</span>
          <span className="text-[11.5px] font-mono font-bold text-rose-600">
            {formatDuration(recording.seconds)}
          </span>
          <span className="flex-1" />
          <button
            type="button"
            onClick={() => finishRecording(false)}
            className="h-8 px-3 rounded-xl border border-rose-200 bg-white text-rose-600 text-[11px] font-bold flex items-center gap-1.5 hover:bg-rose-100 transition cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" /> Cancel
          </button>
          <button
            type="button"
            onClick={() => finishRecording(true)}
            className="h-8 px-3 rounded-xl bg-[#3B6FE0] hover:bg-[#2A54BF] text-white text-[11px] font-bold flex items-center gap-1.5 transition cursor-pointer"
          >
            <Send className="h-3.5 w-3.5" /> Send
          </button>
        </div>
      ) : !messagesAllowed ? (
        <div className="h-10 rounded-xl bg-[#F6F9FF] border border-[#DCE7F7] px-3 flex items-center justify-center text-xs font-semibold text-[#5F7291]">
          Only admins can send messages
        </div>
      ) : (
        <div className="flex items-end gap-1.5 sm:gap-2">
          {/* Emoji */}
          <div className="shrink-0 pb-0.5">
            <EmojiPicker
              disabled={sending || Boolean(uploading)}
              onSelect={(emoji) => {
                setText((prev) => prev + emoji)
                requestAnimationFrame(() => textareaRef.current?.focus())
              }}
            />
          </div>

          {/* Attach */}
          <button
            type="button"
            disabled={sending || Boolean(uploading)}
            onClick={() => {
              setAttachOpen((v) => !v)
              setStickerOpen(false)
            }}
            title="Attach media, poll, event or sticker"
            className={`shrink-0 h-9 w-9 rounded-xl flex items-center justify-center transition cursor-pointer disabled:opacity-40 ${
              attachOpen ? 'bg-[#E9F0FC] text-[#3B6FE0]' : 'text-[#5F7291] hover:bg-[#F6F9FF] hover:text-[#3B6FE0]'
            }`}
          >
            <Paperclip className="h-4 w-4" />
          </button>

          {/* Text input */}
          <div className="flex-1 min-w-0 relative">
            <textarea
              ref={textareaRef}
              value={text}
              rows={1}
              disabled={sending}
              onChange={(e) => handleTextChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  const native = e.nativeEvent as any
                  if (native?.isComposing) return
                  e.preventDefault()
                  if (mentionQuery !== null && mentionSuggestions.length > 0) {
                    selectMention(mentionSuggestions[0])
                    return
                  }
                  sendTextOrEdit()
                }
                if (e.key === 'Escape') {
                  setMentionQuery(null)
                  setAttachOpen(false)
                  setStickerOpen(false)
                }
              }}
              placeholder={
                editingMessage
                  ? editingCaptionOnly
                    ? 'Edit caption…'
                    : 'Edit message…'
                  : `Message ${detail.name}…`
              }
              className="w-full min-h-[38px] max-h-[120px] resize-none rounded-2xl border border-[#DCE7F7] bg-[#F6F9FF] px-3 py-2 text-[12.5px] leading-relaxed text-[#0F1B2D] placeholder:text-[#93A4BE] outline-none focus:border-[#3B6FE0] focus:bg-white transition"
            />
          </div>

          {/* Mic or Send */}
          {text.trim() && !editingMessage ? (
            <button
              type="button"
              disabled={sendDisabled}
              onClick={sendTextOrEdit}
              title="Send message"
              className="shrink-0 h-9 w-9 rounded-xl bg-gradient-to-br from-[#3B6FE0] to-[#2A54BF] hover:brightness-105 text-white flex items-center justify-center shadow-sm transition disabled:opacity-40 cursor-pointer"
            >
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </button>
          ) : editingMessage ? (
            <button
              type="button"
              disabled={sendDisabled}
              onClick={sendTextOrEdit}
              title="Save changes"
              className="shrink-0 h-9 px-3 rounded-xl bg-gradient-to-br from-[#3B6FE0] to-[#2A54BF] text-white flex items-center justify-center gap-1.5 text-[11px] font-bold shadow-sm transition disabled:opacity-40 cursor-pointer"
            >
              {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              Save
            </button>
          ) : (
            <button
              type="button"
              disabled={Boolean(uploading) || sending}
              onClick={startRecording}
              title="Record voice note"
              className="shrink-0 h-9 w-9 rounded-xl text-[#5F7291] hover:bg-[#F6F9FF] hover:text-[#3B6FE0] flex items-center justify-center transition disabled:opacity-40 cursor-pointer"
            >
              <Mic className="h-4 w-4" />
            </button>
          )}
        </div>
      )}

      {/* Hint strip */}
      <div className="mt-1.5 flex items-center justify-between gap-2 px-1 text-[9px] text-[#93A4BE]">
        <span className="truncate">
          {editingCaptionOnly
            ? 'Editing media caption · Enter to save'
            : 'Enter to send · Shift+Enter for a new line · Type @ to mention'}
        </span>
        {!adminOnly && !mediaAllowed && (
          <span className="hidden sm:inline-flex items-center gap-1 text-amber-600 font-semibold">
            <Lock className="h-2.5 w-2.5" /> Admin-only media
          </span>
        )}
      </div>

      {/* ============================ POLL MODAL ============================ */}
      {pollModal &&
        typeof document !== 'undefined' &&
        createPortal(
        <div className="fixed inset-0 z-[120] bg-[#0F1B2D]/45 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white border border-[#DCE7F7] shadow-2xl p-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <span className="h-8 w-8 rounded-xl bg-[#E9F0FC] text-[#3B6FE0] flex items-center justify-center">
                  <BarChart3 className="h-4 w-4" />
                </span>
                <div>
                  <div className="text-xs font-extrabold text-[#0F1B2D]">Create a poll</div>
                  <div className="text-[9.5px] text-[#5F7291]">Vote results update live for everyone in the group.</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPollModal(null)}
                className="h-8 w-8 rounded-xl hover:bg-[#F6F9FF] text-[#5F7291] flex items-center justify-center cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2.5">
              <div>
                <label className="block text-[10px] font-bold text-[#475874] mb-1">Question</label>
                <input
                  value={pollModal.question}
                  maxLength={240}
                  onChange={(e) => setPollModal({ ...pollModal, question: e.target.value })}
                  placeholder="e.g. What time should the block meeting start?"
                  className="w-full h-9 rounded-xl border border-[#DCE7F7] bg-[#F6F9FF] px-2.5 text-[11.5px] outline-none focus:border-[#3B6FE0] focus:bg-white"
                  autoFocus
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#475874] mb-1">Options</label>
                <div className="space-y-1.5">
                  {pollModal.options.map((opt, idx) => (
                    <div key={idx} className="flex items-center gap-1.5">
                      <input
                        value={opt}
                        maxLength={100}
                        onChange={(e) => {
                          const next = [...pollModal.options]
                          next[idx] = e.target.value
                          setPollModal({ ...pollModal, options: next })
                        }}
                        placeholder={`Option ${idx + 1}`}
                        className="flex-1 h-8 rounded-xl border border-[#DCE7F7] bg-[#F6F9FF] px-2.5 text-[11px] outline-none focus:border-[#3B6FE0] focus:bg-white"
                      />
                      {pollModal.options.length > 2 && (
                        <button
                          type="button"
                          onClick={() =>
                            setPollModal({
                              ...pollModal,
                              options: pollModal.options.filter((_, i) => i !== idx),
                            })
                          }
                          className="h-8 w-8 rounded-xl hover:bg-rose-50 text-[#93A4BE] hover:text-rose-600 flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                {pollModal.options.length < 10 && (
                  <button
                    type="button"
                    onClick={() => setPollModal({ ...pollModal, options: [...pollModal.options, ''] })}
                    className="mt-1.5 inline-flex items-center gap-1 text-[10.5px] font-bold text-[#3B6FE0] hover:underline cursor-pointer"
                  >
                    <Plus className="h-3 w-3" /> Add option
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label className="flex items-center gap-2 rounded-xl border border-[#DCE7F7] bg-[#F6F9FF] px-2.5 py-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pollModal.allowsMultiple}
                    onChange={(e) => setPollModal({ ...pollModal, allowsMultiple: e.target.checked })}
                    className="accent-[#3B6FE0]"
                  />
                  <span className="text-[10.5px] font-semibold text-[#0F1B2D]">Allow multiple choices</span>
                </label>
                <select
                  value={pollModal.closesInMinutes}
                  onChange={(e) => setPollModal({ ...pollModal, closesInMinutes: e.target.value })}
                  className="h-9 rounded-xl border border-[#DCE7F7] bg-[#F6F9FF] px-2 text-[10.5px] font-semibold text-[#0F1B2D] outline-none focus:border-[#3B6FE0] cursor-pointer"
                  title="Auto-close poll"
                >
                  <option value="">Does not auto-close</option>
                  <option value="60">Closes in 1 hour</option>
                  <option value="1440">Closes in 24 hours</option>
                  <option value="10080">Closes in 7 days</option>
                </select>
              </div>
            </div>
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPollModal(null)}
                className="h-9 px-3 rounded-xl border border-[#DCE7F7] text-[11px] font-bold text-[#5F7291] hover:bg-[#F6F9FF] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={pollSubmitting}
                onClick={submitPoll}
                className="h-9 px-4 rounded-xl bg-[#3B6FE0] hover:bg-[#2A54BF] text-white text-[11px] font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                {pollSubmitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <BarChart3 className="h-3.5 w-3.5" />}
                Post poll
              </button>
            </div>
          </div>
        </div>,
          document.body
        )}

      {/* ============================ EVENT MODAL ============================ */}
      {eventModal &&
        typeof document !== 'undefined' &&
        createPortal(
        <div className="fixed inset-0 z-[120] bg-[#0F1B2D]/45 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white border border-[#DCE7F7] shadow-2xl p-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <span className="h-8 w-8 rounded-xl bg-[#E9F0FC] text-[#3B6FE0] flex items-center justify-center">
                  <CalendarDays className="h-4 w-4" />
                </span>
                <div>
                  <div className="text-xs font-extrabold text-[#0F1B2D]">
                    {eventModal.eventId ? 'Edit event' : 'Create a group event'}
                  </div>
                  <div className="text-[9.5px] text-[#5F7291]">
                    Members RSVP, check in and get a reminder before it starts.
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEventModal(null)}
                className="h-8 w-8 rounded-xl hover:bg-[#F6F9FF] text-[#5F7291] flex items-center justify-center cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2.5">
              <div>
                <label className="block text-[10px] font-bold text-[#475874] mb-1">Event title</label>
                <input
                  value={eventModal.title}
                  maxLength={140}
                  onChange={(e) => setEventModal({ ...eventModal, title: e.target.value })}
                  placeholder="e.g. Estate renters check-in meeting"
                  className="w-full h-9 rounded-xl border border-[#DCE7F7] bg-[#F6F9FF] px-2.5 text-[11.5px] outline-none focus:border-[#3B6FE0] focus:bg-white"
                  autoFocus
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-[#475874] mb-1">Starts</label>
                  <input
                    type="datetime-local"
                    value={eventModal.startsAt}
                    onChange={(e) => setEventModal({ ...eventModal, startsAt: e.target.value })}
                    className="w-full h-9 rounded-xl border border-[#DCE7F7] bg-[#F6F9FF] px-2.5 text-[11px] outline-none focus:border-[#3B6FE0] focus:bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-[#475874] mb-1">Ends (optional)</label>
                  <input
                    type="datetime-local"
                    value={eventModal.endsAt}
                    onChange={(e) => setEventModal({ ...eventModal, endsAt: e.target.value })}
                    className="w-full h-9 rounded-xl border border-[#DCE7F7] bg-[#F6F9FF] px-2.5 text-[11px] outline-none focus:border-[#3B6FE0] focus:bg-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#475874] mb-1">Location (optional)</label>
                <input
                  value={eventModal.location}
                  maxLength={180}
                  onChange={(e) => setEventModal({ ...eventModal, location: e.target.value })}
                  placeholder="e.g. Estate gate, Block A common room or Zoom"
                  className="w-full h-9 rounded-xl border border-[#DCE7F7] bg-[#F6F9FF] px-2.5 text-[11.5px] outline-none focus:border-[#3B6FE0] focus:bg-white"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#475874] mb-1">Description (optional)</label>
                <textarea
                  value={eventModal.description}
                  maxLength={1000}
                  rows={3}
                  onChange={(e) => setEventModal({ ...eventModal, description: e.target.value })}
                  placeholder="Agenda, what to bring, access details…"
                  className="w-full rounded-xl border border-[#DCE7F7] bg-[#F6F9FF] px-2.5 py-2 text-[11.5px] outline-none focus:border-[#3B6FE0] focus:bg-white resize-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#475874] mb-1">Reminder</label>
                <select
                  value={eventModal.reminderMinutes}
                  onChange={(e) => setEventModal({ ...eventModal, reminderMinutes: e.target.value })}
                  className="w-full h-9 rounded-xl border border-[#DCE7F7] bg-[#F6F9FF] px-2 text-[11px] font-semibold text-[#0F1B2D] outline-none focus:border-[#3B6FE0] cursor-pointer"
                >
                  <option value="0">At start time</option>
                  <option value="5">5 minutes before</option>
                  <option value="15">15 minutes before</option>
                  <option value="30">30 minutes before</option>
                  <option value="60">1 hour before</option>
                  <option value="180">3 hours before</option>
                  <option value="1440">1 day before</option>
                </select>
              </div>
            </div>
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEventModal(null)}
                className="h-9 px-3 rounded-xl border border-[#DCE7F7] text-[11px] font-bold text-[#5F7291] hover:bg-[#F6F9FF] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={eventSubmitting}
                onClick={submitEvent}
                className="h-9 px-4 rounded-xl bg-[#3B6FE0] hover:bg-[#2A54BF] text-white text-[11px] font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                {eventSubmitting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CalendarDays className="h-3.5 w-3.5" />
                )}
                {eventModal.eventId ? 'Save event' : 'Post event'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  )
}

function AttachItem({
  icon,
  title,
  subtitle,
  locked,
  onClick,
}: {
  icon: React.ReactNode
  title: string
  subtitle: string
  locked?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full flex items-center gap-2.5 rounded-xl px-2 py-2 hover:bg-[#F6F9FF] transition text-left cursor-pointer"
    >
      <span
        className={`h-8 w-8 rounded-xl flex items-center justify-center shrink-0 ${
          locked ? 'bg-slate-100 text-slate-400' : 'bg-[#E9F0FC] text-[#3B6FE0]'
        }`}
      >
        {locked ? <Lock className="h-3.5 w-3.5" /> : icon}
      </span>
      <span className="min-w-0">
        <span className={`block text-[11px] font-bold ${locked ? 'text-[#93A4BE]' : 'text-[#0F1B2D]'}`}>{title}</span>
        <span className="block text-[9px] text-[#5F7291] truncate">{locked ? 'Admin only in this group' : subtitle}</span>
      </span>
    </button>
  )
}
