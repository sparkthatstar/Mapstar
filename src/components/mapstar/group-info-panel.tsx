'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  Bell,
  BellOff,
  CalendarDays,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  Download,
  FileText,
  Image as ImageIcon,
  Link2,
  Loader2,
  LogOut,
  Megaphone,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  VolumeX,
  X,
  XCircle,
} from 'lucide-react'
import type {
  GroupChatUser,
  GroupDetail,
  GroupEventListItem,
  GroupInviteInfo,
  GroupMediaItem,
  GroupMessage,
  GroupPendingRequest,
  GroupUserSearchResult,
} from './group-chat-types'
import {
  GroupAvatar,
  apiJson,
  copyText,
  formatBytes,
  formatClock,
  formatDisappearing,
  formatDuration,
  formatEventDate,
  formatListTime,
} from './group-chat-ui'

type PanelTab = 'members' | 'media' | 'pinned' | 'events' | 'settings'

interface GroupInfoPanelProps {
  open: boolean
  onClose: () => void
  groupId: string
  detail: GroupDetail
  user: GroupChatUser
  onDetailChange: (detail: GroupDetail) => void
  onLeft: () => void
  onDeleted: () => void
  onJumpTo: (messageId: string) => void
  onToast: (msg: string, tone?: 'ok' | 'err') => void
}

const NOTIFICATION_OPTIONS = [
  { value: 'ALL', label: 'All messages', icon: <Bell className="h-3.5 w-3.5" /> },
  { value: 'MENTIONS', label: 'Only @mentions', icon: <Bell className="h-3.5 w-3.5" /> },
  { value: 'NONE', label: 'Muted', icon: <BellOff className="h-3.5 w-3.5" /> },
]

const DISAPPEARING_OPTIONS = [
  { value: 0, label: 'Off' },
  { value: 60, label: '1 minute' },
  { value: 300, label: '5 minutes' },
  { value: 3600, label: '1 hour' },
  { value: 86400, label: '24 hours' },
  { value: 604800, label: '7 days' },
  { value: 7776000, label: '90 days' },
]

const MUTE_OPTIONS = [
  { hours: 0, label: 'Unmute' },
  { hours: 1, label: '1 hour' },
  { hours: 8, label: '8 hours' },
  { hours: 24, label: '1 day' },
  { hours: 168, label: '1 week' },
]

function isMutedNow(detail: GroupDetail) {
  return Boolean(detail.myMutedUntil && new Date(detail.myMutedUntil).getTime() > Date.now())
}

export default function GroupInfoPanel({
  open,
  onClose,
  groupId,
  detail,
  user,
  onDetailChange,
  onLeft,
  onDeleted,
  onJumpTo,
  onToast,
}: GroupInfoPanelProps) {
  const [tab, setTab] = useState<PanelTab>('members')
  const [busy, setBusy] = useState<string | null>(null)

  // Members tab local state
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null)
  const [labelEditing, setLabelEditing] = useState<string | null>(null)
  const [labelValue, setLabelValue] = useState('')
  const [inviteExpiry, setInviteExpiry] = useState('168')
  const [inviteMaxUses, setInviteMaxUses] = useState('')
  const [creatingInvite, setCreatingInvite] = useState(false)

  // Add member search (admins)
  const [addQuery, setAddQuery] = useState('')
  const [addResults, setAddResults] = useState<GroupUserSearchResult[]>([])
  const [searchingAdd, setSearchingAdd] = useState(false)
  const [addingMemberId, setAddingMemberId] = useState<string | null>(null)

  // Media / pinned / events
  const [mediaLoading, setMediaLoading] = useState(false)
  const [mediaData, setMediaData] = useState<{ media: GroupMediaItem[]; files: GroupMediaItem[]; audio: GroupMediaItem[] } | null>(null)
  const [pinnedLoading, setPinnedLoading] = useState(false)
  const [pinnedMessages, setPinnedMessages] = useState<GroupMessage[]>([])
  const [eventsLoading, setEventsLoading] = useState(false)
  const [eventsData, setEventsData] = useState<{ upcoming: GroupEventListItem[]; past: GroupEventListItem[] } | null>(null)
  const [previewMedia, setPreviewMedia] = useState<{ url: string; type: string; name?: string | null } | null>(null)

  // Settings form
  const [editName, setEditName] = useState(detail.name)
  const [editDescription, setEditDescription] = useState(detail.description || '')
  const [editAvatarUrl, setEditAvatarUrl] = useState(detail.avatarUrl || '')
  const [uploadingAvatar, setUploadingAvatar] = useState(false)
  const avatarInputRef = useRef<HTMLInputElement | null>(null)
  const [maxMembers, setMaxMembers] = useState(String(detail.maxMembers))
  const [requireApproval, setRequireApproval] = useState(detail.requireApproval)
  const [allowMemberInvites, setAllowMemberInvites] = useState(detail.allowMemberInvites)
  const [allowMemberPolls, setAllowMemberPolls] = useState(detail.allowMemberPolls)
  const [allowMemberEvents, setAllowMemberEvents] = useState(detail.allowMemberEvents)
  const [allowMemberMedia, setAllowMemberMedia] = useState(detail.allowMemberMedia)
  const [allowMemberPins, setAllowMemberPins] = useState(detail.allowMemberPins)
  const [allowMemberCalls, setAllowMemberCalls] = useState(detail.allowMemberCalls)
  const [allowMemberMessages, setAllowMemberMessages] = useState(detail.allowMemberMessages !== false)
  const [allowMemberEdit, setAllowMemberEdit] = useState(Boolean(detail.allowMemberEdit))
  const [isPrivate, setIsPrivate] = useState(detail.isPrivate)
  const [disappearingSeconds, setDisappearingSeconds] = useState(detail.disappearingSeconds)
  const [savingSettings, setSavingSettings] = useState(false)

  const syncSettingsFromDetail = useCallback((d: GroupDetail) => {
    setEditName(d.name)
    setEditDescription(d.description || '')
    setEditAvatarUrl(d.avatarUrl || '')
    setMaxMembers(String(d.maxMembers))
    setRequireApproval(d.requireApproval)
    setAllowMemberInvites(d.allowMemberInvites)
    setAllowMemberPolls(d.allowMemberPolls)
    setAllowMemberEvents(d.allowMemberEvents)
    setAllowMemberMedia(d.allowMemberMedia)
    setAllowMemberPins(d.allowMemberPins)
    setAllowMemberCalls(d.allowMemberCalls)
    setAllowMemberMessages(d.allowMemberMessages !== false)
    setAllowMemberEdit(Boolean(d.allowMemberEdit))
    setIsPrivate(d.isPrivate)
    setDisappearingSeconds(d.disappearingSeconds)
  }, [])

  useEffect(() => {
    if (open) {
      syncSettingsFromDetail(detail)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, detail.id])

  const fetchMedia = useCallback(async () => {
    setMediaLoading(true)
    try {
      const data = await apiJson(`/api/groups/messages?action=media&groupId=${encodeURIComponent(groupId)}`)
      setMediaData({ media: data.media || [], files: data.files || [], audio: data.audio || [] })
    } catch (err: any) {
      onToast(err?.message || 'Could not load media.', 'err')
    } finally {
      setMediaLoading(false)
    }
  }, [groupId, onToast])

  const fetchPinned = useCallback(async () => {
    setPinnedLoading(true)
    try {
      const data = await apiJson(`/api/groups/messages?action=pinned&groupId=${encodeURIComponent(groupId)}`)
      setPinnedMessages(data.messages || [])
    } catch (err: any) {
      onToast(err?.message || 'Could not load pinned messages.', 'err')
    } finally {
      setPinnedLoading(false)
    }
  }, [groupId, onToast])

  const fetchEvents = useCallback(async () => {
    setEventsLoading(true)
    try {
      const data = await apiJson(`/api/groups/events?groupId=${encodeURIComponent(groupId)}`)
      setEventsData({ upcoming: data.upcoming || [], past: data.past || [] })
    } catch (err: any) {
      onToast(err?.message || 'Could not load events.', 'err')
    } finally {
      setEventsLoading(false)
    }
  }, [groupId, onToast])

  useEffect(() => {
    if (!open) return
    if (tab === 'media') fetchMedia()
    else if (tab === 'pinned') fetchPinned()
    else if (tab === 'events') fetchEvents()
  }, [open, tab, fetchMedia, fetchPinned, fetchEvents])

  const refreshDetail = async () => {
    try {
      const data = await apiJson(`/api/groups?action=detail&groupId=${encodeURIComponent(groupId)}`)
      if (data?.group) onDetailChange(data.group)
    } catch {}
  }

  // ------------------------------------------------------------------
  // Member management
  // ------------------------------------------------------------------
  const setRole = async (targetUserId: string, role: 'ADMIN' | 'MEMBER') => {
    setBusy(`role-${targetUserId}`)
    try {
      await apiJson('/api/groups', {
        method: 'POST',
        body: JSON.stringify({ action: 'set-role', groupId, userId: targetUserId, role }),
      })
      onToast(role === 'ADMIN' ? 'Member promoted to admin.' : 'Admin role removed.')
      await refreshDetail()
    } catch (err: any) {
      onToast(err?.message || 'Could not update role.', 'err')
    } finally {
      setBusy(null)
    }
  }

  const transferOwnership = async (targetUserId: string, name: string) => {
    if (
      !window.confirm(
        `Transfer ownership of "${detail.name}" to ${name}? They will become the group owner and an admin.`
      )
    )
      return
    setBusy(`owner-${targetUserId}`)
    try {
      await apiJson('/api/groups', {
        method: 'POST',
        body: JSON.stringify({ action: 'transfer-ownership', groupId, userId: targetUserId }),
      })
      onToast(`Group ownership transferred to ${name}.`)
      setSelectedMemberId(null)
      await refreshDetail()
    } catch (err: any) {
      onToast(err?.message || 'Could not transfer ownership.', 'err')
    } finally {
      setBusy(null)
    }
  }

  const removeMember = async (targetUserId: string, name: string) => {
    if (!window.confirm(`Remove ${name} from "${detail.name}"?`)) return
    setBusy(`remove-${targetUserId}`)
    try {
      await apiJson('/api/groups', {
        method: 'POST',
        body: JSON.stringify({ action: 'remove-member', groupId, userId: targetUserId }),
      })
      onToast(`${name} was removed from the group.`)
      await refreshDetail()
    } catch (err: any) {
      onToast(err?.message || 'Could not remove member.', 'err')
    } finally {
      setBusy(null)
    }
  }

  const saveLabel = async (targetUserId: string) => {
    setBusy(`label-${targetUserId}`)
    try {
      await apiJson('/api/groups', {
        method: 'POST',
        body: JSON.stringify({ action: 'set-label', groupId, userId: targetUserId, label: labelValue }),
      })
      setLabelEditing(null)
      setLabelValue('')
      onToast('Member label saved.')
      await refreshDetail()
    } catch (err: any) {
      onToast(err?.message || 'Could not save label.', 'err')
    } finally {
      setBusy(null)
    }
  }

  const respondRequest = async (request: GroupPendingRequest, approve: boolean) => {
    setBusy(`req-${request.id}`)
    try {
      const data = await apiJson('/api/groups', {
        method: 'POST',
        body: JSON.stringify({ action: 'respond-join-request', groupId, requestId: request.id, approve }),
      })
      onToast(approve ? `${request.name} is now a member.` : `Request from ${request.name} declined.`)
      if (data?.group) onDetailChange(data.group)
      else await refreshDetail()
    } catch (err: any) {
      onToast(err?.message || 'Could not handle join request.', 'err')
    } finally {
      setBusy(null)
    }
  }

  // Search users to add directly (admins)
  useEffect(() => {
    const q = addQuery.trim()
    if (q.length < 2) {
      setAddResults([])
      setSearchingAdd(false)
      return
    }
    let cancelled = false
    setSearchingAdd(true)
    const timer = setTimeout(async () => {
      try {
        const data = await apiJson(`/api/chat?action=search-users&q=${encodeURIComponent(q)}`)
        if (cancelled) return
        const users: GroupUserSearchResult[] = (data?.users || [])
          .filter((u: any) => u && u.id && u.status !== 'BANNED' && u.status !== 'SUSPENDED')
          .map((u: any) => ({
            id: u.id,
            fullName: u.fullName || null,
            email: u.email || null,
            avatarUrl: u.avatarUrl || null,
            role: u.role,
          }))
        setAddResults(users.slice(0, 12))
      } catch {
        if (!cancelled) setAddResults([])
      } finally {
        if (!cancelled) setSearchingAdd(false)
      }
    }, 320)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [addQuery])

  useEffect(() => {
    if (!open) {
      setAddQuery('')
      setAddResults([])
    }
  }, [open])

  const addMember = async (target: GroupUserSearchResult) => {
    if (addingMemberId) return
    setAddingMemberId(target.id)
    try {
      const data = await apiJson('/api/groups', {
        method: 'POST',
        body: JSON.stringify({ action: 'add-member', groupId, userId: target.id }),
      })
      if (data?.group) onDetailChange(data.group)
      else await refreshDetail()
      onToast(`${target.fullName || target.email || 'Member'} was added to the group.`)
      setAddQuery('')
      setAddResults([])
    } catch (err: any) {
      onToast(err?.message || 'Could not add that member.', 'err')
    } finally {
      setAddingMemberId(null)
    }
  }

  // ------------------------------------------------------------------
  // Invites
  // ------------------------------------------------------------------
  const createInvite = async () => {
    setCreatingInvite(true)
    try {
      const payload: any = {
        action: 'create-invite',
        groupId,
        expiresInHours: inviteExpiry === 'never' ? 0 : Number(inviteExpiry),
      }
      if (inviteMaxUses.trim()) payload.maxUses = Number(inviteMaxUses)
      const data = await apiJson('/api/groups', { method: 'POST', body: JSON.stringify(payload) })
      const invite: GroupInviteInfo | undefined = data?.invite
      if (invite) {
        const fullUrl = `${window.location.origin}${invite.url || `/?groupInvite=${invite.token}`}`
        const copied = await copyText(fullUrl)
        onToast(copied ? 'Invite link created and copied to clipboard.' : 'Invite link created.')
      } else {
        onToast('Invite link created.')
      }
      setInviteMaxUses('')
      await refreshDetail()
    } catch (err: any) {
      onToast(err?.message || 'Could not create invite link.', 'err')
    } finally {
      setCreatingInvite(false)
    }
  }

  const copyInvite = async (invite: GroupInviteInfo) => {
    const fullUrl = `${window.location.origin}${invite.url || `/?groupInvite=${invite.token}`}`
    const ok = await copyText(fullUrl)
    onToast(ok ? 'Invite link copied.' : 'Could not copy link. Long-press to copy.', ok ? 'ok' : 'err')
  }

  const revokeInvite = async (invite: GroupInviteInfo) => {
    setBusy(`invite-${invite.id}`)
    try {
      await apiJson('/api/groups', {
        method: 'POST',
        body: JSON.stringify({ action: 'revoke-invite', groupId, inviteId: invite.id }),
      })
      onToast('Invite link revoked.')
      await refreshDetail()
    } catch (err: any) {
      onToast(err?.message || 'Could not revoke invite.', 'err')
    } finally {
      setBusy(null)
    }
  }

  // ------------------------------------------------------------------
  // Notification prefs
  // ------------------------------------------------------------------
  const updatePrefs = async (payload: { notifications?: string; mutedHours?: number }) => {
    setBusy(payload.notifications ? `notif-${payload.notifications}` : 'mute')
    try {
      await apiJson('/api/groups', {
        method: 'POST',
        body: JSON.stringify({ action: 'update-prefs', groupId, ...payload }),
      })
      onToast('Notification preferences saved.')
      await refreshDetail()
    } catch (err: any) {
      onToast(err?.message || 'Could not save preferences.', 'err')
    } finally {
      setBusy(null)
    }
  }

  // ------------------------------------------------------------------
  // Settings save / avatar / leave / delete
  // ------------------------------------------------------------------
  const uploadAvatar = async (file: File) => {
    setUploadingAvatar(true)
    try {
      const fd = new FormData()
      fd.append('groupId', groupId)
      fd.append('file', file)
      fd.append('kind', 'avatar')
      const data = await apiJson('/api/groups/upload', { method: 'POST', body: fd })
      setEditAvatarUrl(data.url)
      onToast('Photo ready. Tap Save changes to apply.')
    } catch (err: any) {
      onToast(err?.message || 'Could not upload photo.', 'err')
    } finally {
      setUploadingAvatar(false)
    }
  }

  const canEditInfo = detail.isAdmin || Boolean(detail.allowMemberEdit)

  const saveSettings = async () => {
    setSavingSettings(true)
    try {
      const payload: Record<string, any> = {
        action: 'update',
        groupId,
        name: editName,
        description: editDescription,
        avatarUrl: editAvatarUrl || null,
        disappearingSeconds,
      }
      if (detail.isAdmin) {
        payload.isPrivate = isPrivate
        payload.maxMembers = Number(maxMembers)
        payload.requireApproval = requireApproval
        payload.allowMemberInvites = allowMemberInvites
        payload.allowMemberPolls = allowMemberPolls
        payload.allowMemberEvents = allowMemberEvents
        payload.allowMemberMedia = allowMemberMedia
        payload.allowMemberPins = allowMemberPins
        payload.allowMemberCalls = allowMemberCalls
        payload.allowMemberMessages = allowMemberMessages
        payload.allowMemberEdit = allowMemberEdit
      }
      const data = await apiJson('/api/groups', {
        method: 'POST',
        body: JSON.stringify(payload),
      })
      if (data?.group) {
        onDetailChange(data.group)
        syncSettingsFromDetail(data.group)
      }
      onToast('Group settings saved.')
    } catch (err: any) {
      onToast(err?.message || 'Could not save settings.', 'err')
    } finally {
      setSavingSettings(false)
    }
  }

  const leaveGroup = async () => {
    if (!window.confirm(`Leave "${detail.name}"?`)) return
    setBusy('leave')
    try {
      const data = await apiJson('/api/groups', {
        method: 'POST',
        body: JSON.stringify({ action: 'leave', groupId }),
      })
      onToast(data?.deleted ? 'Group deleted.' : 'You left the group.')
      onLeft()
    } catch (err: any) {
      onToast(err?.message || 'Could not leave group.', 'err')
    } finally {
      setBusy(null)
    }
  }

  const deleteGroup = async () => {
    if (!window.confirm(`Delete "${detail.name}" for everyone? This permanently removes all messages, media, polls and events.`)) return
    setBusy('delete')
    try {
      await apiJson('/api/groups', {
        method: 'POST',
        body: JSON.stringify({ action: 'delete', groupId }),
      })
      onToast('Group deleted.')
      onDeleted()
    } catch (err: any) {
      onToast(err?.message || 'Could not delete group.', 'err')
    } finally {
      setBusy(null)
    }
  }

  if (!open) return null

  const muted = isMutedNow(detail)
  const loginId = user.id

  return (
    <>
      {/* Backdrop */}
      <div
        className="absolute inset-0 z-40 bg-[#0F1B2D]/35 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden
      />
      <aside className="absolute inset-y-0 right-0 z-50 w-full sm:w-[400px] max-w-full bg-white border-l border-[#DCE7F7] shadow-2xl flex flex-col animate-[slideInRight_0.18s_ease-out]">
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between gap-2 px-3.5 py-3 border-b border-[#DCE7F7] bg-[#F6F9FF]">
          <div className="flex items-center gap-2 min-w-0">
            <GroupAvatar name={detail.name} avatarUrl={detail.avatarUrl} size="sm" />
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-[#0F1B2D] truncate">{detail.name}</div>
              <div className="text-[10px] text-[#5F7291]">
                {detail.memberCount} member{detail.memberCount === 1 ? '' : 's'} · {detail.isAdmin ? 'Admin' : 'Member'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-xl hover:bg-white text-[#5F7291] hover:text-[#0F1B2D] flex items-center justify-center transition cursor-pointer"
            title="Close panel"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="shrink-0 flex items-center gap-1 px-2.5 py-2 border-b border-[#DCE7F7] overflow-x-auto">
          {(
            [
              { id: 'members', label: 'Members', icon: <Users className="h-3.5 w-3.5" /> },
              { id: 'media', label: 'Media', icon: <ImageIcon className="h-3.5 w-3.5" /> },
              { id: 'pinned', label: 'Pinned', icon: <Pin className="h-3.5 w-3.5" /> },
              { id: 'events', label: 'Events', icon: <CalendarDays className="h-3.5 w-3.5" /> },
              { id: 'settings', label: 'Settings', icon: <Settings className="h-3.5 w-3.5" /> },
            ] as { id: PanelTab; label: string; icon: React.ReactNode }[]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`shrink-0 inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px] font-bold transition cursor-pointer ${
                tab === t.id
                  ? 'bg-[#3B6FE0] text-white shadow-xs'
                  : 'text-[#5F7291] hover:bg-[#F6F9FF] hover:text-[#0F1B2D]'
              }`}
            >
              {t.icon}
              {t.label}
              {t.id === 'members' && detail.pendingRequests.length > 0 && detail.isAdmin && (
                <span className="ml-0.5 rounded-full bg-rose-500 text-white text-[8px] font-extrabold px-1.5 py-0.5">
                  {detail.pendingRequests.length}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-3.5 py-3">
          {/* ============================= MEMBERS ============================= */}
          {tab === 'members' && (
            <div className="space-y-4">
              {/* Pending join requests (admin) */}
              {detail.isAdmin && detail.pendingRequests.length > 0 && (
                <section>
                  <SectionTitle icon={<UserPlus className="h-3.5 w-3.5" />} label={`Join requests (${detail.pendingRequests.length})`} />
                  <div className="space-y-2">
                    {detail.pendingRequests.map((req) => (
                      <div key={req.id} className="rounded-2xl border border-amber-200 bg-amber-50/70 p-2.5">
                        <div className="flex items-center gap-2">
                          <GroupAvatar name={req.name} avatarUrl={req.avatarUrl} size="sm" seed={req.userId} />
                          <div className="min-w-0 flex-1">
                            <div className="text-[11.5px] font-bold text-[#0F1B2D] truncate">{req.name}</div>
                            <div className="text-[9.5px] text-[#5F7291] truncate">
                              {req.email || 'Mapstar user'} · {formatListTime(req.createdAt)}
                            </div>
                          </div>
                        </div>
                        {req.message && (
                          <p className="mt-1.5 rounded-xl bg-white/80 px-2 py-1.5 text-[10.5px] text-[#475874] border border-amber-100">
                            “{req.message}”
                          </p>
                        )}
                        <div className="mt-2 flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busy === `req-${req.id}`}
                            onClick={() => respondRequest(req, true)}
                            className="flex-1 h-7 rounded-lg bg-[#3B6FE0] hover:bg-[#2A54BF] text-white text-[10.5px] font-bold flex items-center justify-center gap-1 disabled:opacity-50 cursor-pointer"
                          >
                            {busy === `req-${req.id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={busy === `req-${req.id}`}
                            onClick={() => respondRequest(req, false)}
                            className="flex-1 h-7 rounded-lg bg-white border border-[#DCE7F7] text-[#5F7291] hover:text-rose-600 hover:border-rose-200 text-[10.5px] font-bold flex items-center justify-center gap-1 disabled:opacity-50 cursor-pointer"
                          >
                            <XCircle className="h-3 w-3" /> Decline
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Add a member (admins) */}
              {detail.isAdmin && (
                <section>
                  <SectionTitle icon={<UserPlus className="h-3.5 w-3.5" />} label="Add a member" />
                  <div className="relative">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#93A4BE]" />
                    <input
                      value={addQuery}
                      onChange={(e) => setAddQuery(e.target.value)}
                      placeholder="Search Mapstar users by name or email…"
                      className="w-full h-9 rounded-xl border border-[#DCE7F7] bg-[#F6F9FF] pl-8 pr-8 text-[11px] outline-none focus:border-[#3B6FE0] focus:bg-white"
                    />
                    {searchingAdd && (
                      <Loader2 className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 animate-spin text-[#3B6FE0]" />
                    )}
                  </div>
                  {addQuery.trim().length >= 2 && (
                    <div className="mt-1.5 rounded-xl border border-[#DCE7F7] bg-white shadow-sm max-h-52 overflow-y-auto p-1">
                      {(() => {
                        const matches = addResults.filter((u) => !detail.members.some((m) => m.userId === u.id))
                        if (searchingAdd && matches.length === 0) {
                          return (
                            <div className="py-4 text-center text-[10px] text-[#5F7291]">Searching users…</div>
                          )
                        }
                        if (matches.length === 0) {
                          return (
                            <div className="py-4 text-center text-[10px] text-[#5F7291]">
                              No new users match “{addQuery.trim()}”.
                            </div>
                          )
                        }
                        return matches.map((u) => (
                          <div
                            key={u.id}
                            className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-[#F6F9FF]"
                          >
                            <GroupAvatar
                              name={u.fullName || u.email || 'User'}
                              avatarUrl={u.avatarUrl}
                              size="sm"
                              seed={u.id}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-[10.5px] font-bold text-[#0F1B2D] truncate">
                                {u.fullName || 'Mapstar user'}
                              </div>
                              <div className="text-[9px] text-[#5F7291] truncate">
                                {u.email || 'No email on file'}
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={addingMemberId !== null}
                              onClick={() => addMember(u)}
                              className="h-7 px-2.5 rounded-lg bg-[#3B6FE0] hover:bg-[#2A54BF] text-white text-[9.5px] font-bold flex items-center gap-1 disabled:opacity-50 cursor-pointer shrink-0"
                            >
                              {addingMemberId === u.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Plus className="h-3 w-3" />
                              )}
                              Add
                            </button>
                          </div>
                        ))
                      })()}
                    </div>
                  )}
                  <p className="mt-1 text-[9px] text-[#93A4BE]">
                    Added members get access immediately and are notified.
                  </p>
                </section>
              )}

              {/* Invite links */}
              {(detail.isAdmin || detail.allowMemberInvites) && (
                <section>
                  <SectionTitle icon={<Link2 className="h-3.5 w-3.5" />} label="Invite links" />
                  <div className="rounded-2xl border border-[#DCE7F7] bg-[#F6F9FF] p-2.5 space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <select
                        value={inviteExpiry}
                        onChange={(e) => setInviteExpiry(e.target.value)}
                        className="h-8 rounded-xl border border-[#DCE7F7] bg-white px-2 text-[10.5px] font-semibold text-[#0F1B2D] outline-none focus:border-[#3B6FE0] cursor-pointer"
                        title="Invite expiry"
                      >
                        <option value="1">Expires in 1 hour</option>
                        <option value="24">Expires in 24 hours</option>
                        <option value="168">Expires in 7 days</option>
                        <option value="720">Expires in 30 days</option>
                        <option value="never">Never expires</option>
                      </select>
                      <input
                        type="number"
                        min={1}
                        max={10000}
                        value={inviteMaxUses}
                        onChange={(e) => setInviteMaxUses(e.target.value)}
                        placeholder="Max uses (optional)"
                        className="h-8 w-[128px] rounded-xl border border-[#DCE7F7] bg-white px-2 text-[10.5px] text-[#0F1B2D] outline-none focus:border-[#3B6FE0]"
                      />
                      <button
                        type="button"
                        disabled={creatingInvite}
                        onClick={createInvite}
                        className="h-8 rounded-xl bg-[#3B6FE0] hover:bg-[#2A54BF] text-white px-3 text-[10.5px] font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                      >
                        {creatingInvite ? <Loader2 className="h-3 w-3 animate-spin" /> : <Link2 className="h-3 w-3" />}
                        Create link
                      </button>
                    </div>
                    {detail.requireApproval && (
                      <p className="text-[9.5px] text-[#5F7291]">
                        New members who join with a link wait for admin approval before they can see messages.
                      </p>
                    )}
                    {detail.invites.length > 0 && (
                      <div className="space-y-1.5 pt-1">
                        {detail.invites.map((inv) => (
                          <div
                            key={inv.id}
                            className="flex items-center gap-1.5 rounded-xl bg-white border border-[#DCE7F7] px-2 py-1.5"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="text-[10px] font-bold text-[#0F1B2D] truncate">
                                {inv.maxUses ? `${inv.uses}/${inv.maxUses} uses` : `${inv.uses} use${inv.uses === 1 ? '' : 's'}`}
                                {' · '}
                                {inv.expiresAt ? `expires ${formatEventDate(inv.expiresAt)}` : 'never expires'}
                              </div>
                              <div className="text-[9px] text-[#5F7291] truncate">
                                by {inv.createdByName} · {formatListTime(inv.createdAt)}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => copyInvite(inv)}
                              className="h-7 w-7 rounded-lg hover:bg-[#F6F9FF] text-[#3B6FE0] flex items-center justify-center cursor-pointer"
                              title="Copy invite link"
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </button>
                            {(detail.isAdmin || inv.createdById === loginId) && (
                              <button
                                type="button"
                                disabled={busy === `invite-${inv.id}`}
                                onClick={() => revokeInvite(inv)}
                                className="h-7 w-7 rounded-lg hover:bg-rose-50 text-[#5F7291] hover:text-rose-600 flex items-center justify-center disabled:opacity-50 cursor-pointer"
                                title="Revoke invite link"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </section>
              )}

              {/* Members list */}
              <section>
                <SectionTitle icon={<Users className="h-3.5 w-3.5" />} label={`Members (${detail.members.length})`} />
                <div className="space-y-1.5">
                  {detail.members.map((m) => {
                    const isSelf = m.userId === loginId
                    const isOwner = m.userId === detail.createdById
                    const canLabel = detail.isAdmin || isSelf
                    const canManage = detail.isAdmin && !isSelf
                    const canTransfer =
                      canManage &&
                      (detail.createdById === loginId ||
                        !detail.members.some((mem) => mem.userId === detail.createdById && mem.role === 'ADMIN'))
                    const hasActions = canLabel || canManage
                    const isExpanded = selectedMemberId === m.userId

                    return (
                      <div
                        key={m.id}
                        className={`rounded-2xl border bg-white p-2.5 transition ${
                          isExpanded ? 'border-[#3B6FE0] ring-1 ring-[#3B6FE0]/20' : 'border-[#EDF3FD] hover:border-[#DCE7F7]'
                        }`}
                      >
                        <div
                          onClick={() => {
                            if (hasActions) setSelectedMemberId(isExpanded ? null : m.userId)
                          }}
                          className={`flex items-center gap-2.5 ${hasActions ? 'cursor-pointer' : ''}`}
                        >
                          <GroupAvatar
                            name={m.name}
                            avatarUrl={m.avatarUrl}
                            size="sm"
                            seed={m.userId}
                            online={m.online}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-[12px] font-bold text-[#0F1B2D] truncate max-w-[140px]">
                                {m.name}
                                {isSelf ? ' (you)' : ''}
                              </span>
                              {isOwner && (
                                <span className="inline-flex items-center gap-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 px-1.5 py-0.5 text-[8px] font-extrabold uppercase">
                                  <Crown className="h-2.5 w-2.5" /> Owner
                                </span>
                              )}
                              {m.role === 'ADMIN' && (
                                <span className="inline-flex items-center gap-0.5 rounded-full bg-[#FFF6D6] text-[#8a6d12] border border-[#E9D48A] px-1.5 py-0.5 text-[8px] font-extrabold uppercase">
                                  <ShieldCheck className="h-2.5 w-2.5" /> Admin
                                </span>
                              )}
                              {m.label && (
                                <span className="inline-flex items-center rounded-full bg-[#EDF3FD] text-[#3B6FE0] px-1.5 py-0.5 text-[8px] font-bold">
                                  {m.label}
                                </span>
                              )}
                              {m.platformRole === 'ADMIN' && (
                                <span className="inline-flex items-center rounded-full bg-[#0F1B2D] text-white px-1.5 py-0.5 text-[8px] font-bold">
                                  Mapstar
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-[#5F7291] flex items-center gap-1.5 mt-0.5">
                              <span className={m.online ? 'text-emerald-600 font-bold' : ''}>
                                {m.typing ? 'typing…' : m.online ? 'Online' : 'Offline'}
                              </span>
                              <span>· joined {formatListTime(m.joinedAt)}</span>
                              {hasActions && !isExpanded && (
                                <span className="text-[#3B6FE0] font-semibold">· Tap for options</span>
                              )}
                            </div>
                          </div>
                        </div>

                        {isExpanded && hasActions && (
                          <div className="mt-2.5 pt-2.5 border-t border-[#EDF3FD] flex flex-wrap gap-1.5">
                            {canManage && (
                              m.role === 'ADMIN' ? (
                                <button
                                  type="button"
                                  disabled={busy === `role-${m.userId}`}
                                  onClick={() => setRole(m.userId, 'MEMBER')}
                                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 px-3 py-1.5 text-[11px] font-bold text-amber-800 transition disabled:opacity-50 cursor-pointer"
                                >
                                  <ArrowDownCircle className="h-3.5 w-3.5" />
                                  Dismiss as admin
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={busy === `role-${m.userId}`}
                                  onClick={() => setRole(m.userId, 'ADMIN')}
                                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-3 py-1.5 text-[11px] font-bold text-emerald-800 transition disabled:opacity-50 cursor-pointer"
                                >
                                  <ShieldCheck className="h-3.5 w-3.5" />
                                  Make group admin
                                </button>
                              )
                            )}
                            {canTransfer && (
                              <button
                                type="button"
                                disabled={busy === `owner-${m.userId}`}
                                onClick={() => transferOwnership(m.userId, m.name)}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-3 py-1.5 text-[11px] font-bold text-indigo-700 transition disabled:opacity-50 cursor-pointer"
                              >
                                <Crown className="h-3.5 w-3.5" />
                                Transfer ownership
                              </button>
                            )}
                            {canLabel && (
                              <button
                                type="button"
                                onClick={() => {
                                  setLabelEditing(labelEditing === m.userId ? null : m.userId)
                                  setLabelValue(m.label || '')
                                }}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-[#F6F9FF] hover:bg-[#EDF3FD] border border-[#DCE7F7] px-3 py-1.5 text-[11px] font-bold text-[#3B6FE0] transition cursor-pointer"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                                {m.label ? 'Edit label' : 'Add label'}
                              </button>
                            )}
                            {canManage && (
                              <button
                                type="button"
                                disabled={busy === `remove-${m.userId}`}
                                onClick={() => removeMember(m.userId, m.name)}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 px-3 py-1.5 text-[11px] font-bold text-rose-700 transition disabled:opacity-50 cursor-pointer"
                              >
                                <UserMinus className="h-3.5 w-3.5" />
                                Remove from group
                              </button>
                            )}
                          </div>
                        )}
                        {labelEditing === m.userId && (
                          <div className="mt-2 flex items-center gap-1.5">
                            <input
                              value={labelValue}
                              maxLength={24}
                              onChange={(e) => setLabelValue(e.target.value)}
                              placeholder="e.g. Treasurer, Coordinator, Block A…"
                              className="flex-1 h-8 rounded-xl border border-[#DCE7F7] bg-[#F6F9FF] px-2.5 text-[11px] outline-none focus:border-[#3B6FE0]"
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') saveLabel(m.userId)
                                if (e.key === 'Escape') setLabelEditing(null)
                              }}
                            />
                            <button
                              type="button"
                              disabled={busy === `label-${m.userId}`}
                              onClick={() => saveLabel(m.userId)}
                              className="h-8 px-2.5 rounded-xl bg-[#3B6FE0] text-white text-[10.5px] font-bold disabled:opacity-50 cursor-pointer"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setLabelEditing(null)}
                              className="h-8 px-2 rounded-xl border border-[#DCE7F7] text-[10.5px] font-semibold text-[#5F7291] cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </section>
            </div>
          )}

          {/* ============================= MEDIA ============================= */}
          {tab === 'media' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-[10.5px] text-[#5F7291]">Photos, videos, documents and voice notes shared in this group.</span>
                <button
                  type="button"
                  onClick={fetchMedia}
                  className="h-7 w-7 rounded-lg hover:bg-[#F6F9FF] text-[#3B6FE0] flex items-center justify-center cursor-pointer"
                  title="Refresh media"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${mediaLoading ? 'animate-spin' : ''}`} />
                </button>
              </div>
              {mediaLoading && !mediaData && (
                <div className="flex items-center justify-center py-10 text-[#5F7291] gap-2 text-xs">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading gallery…
                </div>
              )}
              {mediaData && (
                <>
                  <section>
                    <SectionTitle icon={<ImageIcon className="h-3.5 w-3.5" />} label={`Photos & videos (${mediaData.media.length})`} />
                    {mediaData.media.length === 0 ? (
                      <EmptyHint text="No photos or videos shared yet." />
                    ) : (
                      <div className="grid grid-cols-3 gap-1.5">
                        {mediaData.media.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() =>
                              item.mediaUrl &&
                              setPreviewMedia({ url: item.mediaUrl, type: item.type, name: item.mediaName })
                            }
                            className="relative aspect-square rounded-xl overflow-hidden bg-[#EDF3FD] border border-[#DCE7F7] group cursor-zoom-in"
                            title={`${item.mediaName || item.type} · ${item.senderName}`}
                          >
                            {item.type === 'VIDEO' ? (
                              <>
                                <video src={item.mediaUrl || undefined} className="h-full w-full object-cover" muted playsInline preload="metadata" />
                                <span className="absolute inset-0 flex items-center justify-center bg-black/25 text-white text-[9px] font-bold">
                                  ▶ Video
                                </span>
                              </>
                            ) : (
                              <img
                                src={item.mediaUrl || ''}
                                alt={item.mediaName || 'Shared media'}
                                loading="lazy"
                                className="h-full w-full object-cover group-hover:scale-105 transition"
                              />
                            )}
                            {item.type === 'GIF' && (
                              <span className="absolute bottom-1 left-1 rounded bg-black/60 text-white text-[7px] font-bold px-1">GIF</span>
                            )}
                          </button>
                        ))}
                      </div>
                    )}
                  </section>

                  <section>
                    <SectionTitle icon={<FileText className="h-3.5 w-3.5" />} label={`Documents (${mediaData.files.length})`} />
                    {mediaData.files.length === 0 ? (
                      <EmptyHint text="No documents shared yet." />
                    ) : (
                      <div className="space-y-1.5">
                        {mediaData.files.map((item) => (
                          <a
                            key={item.id}
                            href={item.mediaUrl ? `${item.mediaUrl}${item.mediaUrl.includes('?') ? '&' : '?'}download=1` : '#'}
                            target="_blank"
                            rel="noreferrer"
                            download={item.mediaName || undefined}
                            className="flex items-center gap-2 rounded-xl border border-[#DCE7F7] bg-white px-2.5 py-2 hover:bg-[#F6F9FF] transition"
                          >
                            <span className="h-8 w-8 rounded-lg bg-[#E9F0FC] text-[#3B6FE0] flex items-center justify-center shrink-0">
                              <FileText className="h-4 w-4" />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block text-[11px] font-bold text-[#0F1B2D] truncate">
                                {item.mediaName || 'Document'}
                              </span>
                              <span className="block text-[9px] text-[#5F7291]">
                                {formatBytes(item.mediaSize)} · {item.senderName} · {formatListTime(item.createdAt)}
                              </span>
                            </span>
                            <Download className="h-3.5 w-3.5 text-[#3B6FE0] shrink-0" />
                          </a>
                        ))}
                      </div>
                    )}
                  </section>

                  <section>
                    <SectionTitle icon={<Clock className="h-3.5 w-3.5" />} label={`Audio & voice notes (${mediaData.audio.length})`} />
                    {mediaData.audio.length === 0 ? (
                      <EmptyHint text="No voice notes shared yet." />
                    ) : (
                      <div className="space-y-2">
                        {mediaData.audio.map((item) => (
                          <div key={item.id} className="rounded-xl border border-[#DCE7F7] bg-white p-2.5">
                            <div className="text-[10.5px] font-bold text-[#0F1B2D] mb-1">
                              {item.mediaName && item.mediaName !== 'Voice note' ? item.mediaName : 'Voice note'} ·{' '}
                              {item.senderName} · {formatListTime(item.createdAt)}
                              {item.durationSec ? ` · ${formatDuration(item.durationSec)}` : ''}
                            </div>
                            {item.mediaUrl && <audio src={item.mediaUrl} controls preload="metadata" className="w-full h-8" />}
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </>
              )}
            </div>
          )}

          {/* ============================= PINNED ============================= */}
          {tab === 'pinned' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[10.5px] text-[#5F7291]">Pinned messages and admin announcements.</span>
                <button
                  type="button"
                  onClick={fetchPinned}
                  className="h-7 w-7 rounded-lg hover:bg-[#F6F9FF] text-[#3B6FE0] flex items-center justify-center cursor-pointer"
                  title="Refresh pinned"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${pinnedLoading ? 'animate-spin' : ''}`} />
                </button>
              </div>
              {pinnedLoading && pinnedMessages.length === 0 && (
                <div className="flex items-center justify-center py-10 text-[#5F7291] gap-2 text-xs">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading pinned messages…
                </div>
              )}
              {!pinnedLoading && pinnedMessages.length === 0 && <EmptyHint text="Nothing pinned yet. Pin important messages from the message menu." />}
              <div className="space-y-2">
                {pinnedMessages.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      onJumpTo(m.id)
                      onClose()
                    }}
                    className="w-full text-left rounded-2xl border border-[#DCE7F7] bg-white p-2.5 hover:bg-[#F6F9FF] transition cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                      {m.isAnnouncement && (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-[#FFF6D6] text-[#8a6d12] border border-[#E9D48A] px-1.5 py-0.5 text-[8px] font-extrabold uppercase">
                          <Megaphone className="h-2.5 w-2.5" /> Announcement
                        </span>
                      )}
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-[#EDF3FD] text-[#3B6FE0] px-1.5 py-0.5 text-[8px] font-bold">
                        <Pin className="h-2.5 w-2.5" /> Pinned
                      </span>
                      <span className="text-[9px] text-[#5F7291]">{m.senderName}</span>
                    </div>
                    <div className="text-[11px] text-[#0F1B2D] line-clamp-3 break-words">
                      {m.content ||
                        (m.mediaName
                          ? `📎 ${m.mediaName}`
                          : m.type === 'POLL'
                          ? '📊 Poll'
                          : m.type === 'EVENT'
                          ? '📅 Event'
                          : 'Attachment')}
                    </div>
                    <div className="mt-1 text-[9px] text-[#93A4BE]">
                      {m.pinnedAt ? `Pinned ${formatListTime(m.pinnedAt)} · ` : ''}
                      {formatClock(m.createdAt)}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* ============================= EVENTS ============================= */}
          {tab === 'events' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-[10.5px] text-[#5F7291]">Upcoming and past group events with RSVP counts.</span>
                <button
                  type="button"
                  onClick={fetchEvents}
                  className="h-7 w-7 rounded-lg hover:bg-[#F6F9FF] text-[#3B6FE0] flex items-center justify-center cursor-pointer"
                  title="Refresh events"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${eventsLoading ? 'animate-spin' : ''}`} />
                </button>
              </div>
              {eventsLoading && !eventsData && (
                <div className="flex items-center justify-center py-10 text-[#5F7291] gap-2 text-xs">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading events…
                </div>
              )}
              {eventsData && (
                <>
                  <section>
                    <SectionTitle icon={<CalendarDays className="h-3.5 w-3.5" />} label={`Upcoming (${eventsData.upcoming.length})`} />
                    {eventsData.upcoming.length === 0 ? (
                      <EmptyHint text="No upcoming events. Create one from the + menu in the chat." />
                    ) : (
                      <div className="space-y-2">
                        {eventsData.upcoming.map((ev) => (
                          <EventSummaryCard
                            key={ev.id}
                            ev={ev}
                            onJump={() => {
                              if (ev.messageId) onJumpTo(ev.messageId)
                              onClose()
                            }}
                          />
                        ))}
                      </div>
                    )}
                  </section>
                  {eventsData.past.length > 0 && (
                    <section>
                      <SectionTitle icon={<Clock className="h-3.5 w-3.5" />} label={`Past (${eventsData.past.length})`} />
                      <div className="space-y-2">
                        {eventsData.past.slice(0, 20).map((ev) => (
                          <EventSummaryCard
                            key={ev.id}
                            ev={ev}
                            past
                            onJump={() => {
                              if (ev.messageId) onJumpTo(ev.messageId)
                              onClose()
                            }}
                          />
                        ))}
                      </div>
                    </section>
                  )}
                </>
              )}
            </div>
          )}

          {/* ============================= SETTINGS ============================= */}
          {tab === 'settings' && (
            <div className="space-y-4">
              {/* Notification preferences (everyone) */}
              <section className="rounded-2xl border border-[#DCE7F7] bg-[#F6F9FF] p-3">
                <SectionTitle icon={muted ? <VolumeX className="h-3.5 w-3.5" /> : <Bell className="h-3.5 w-3.5" />} label="Notifications for this group" />
                <div className="grid grid-cols-3 gap-1.5 mt-1">
                  {NOTIFICATION_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={busy !== null}
                      onClick={() => updatePrefs({ notifications: opt.value })}
                      className={`rounded-xl border px-2 py-2 text-[10px] font-bold flex flex-col items-center gap-1 transition cursor-pointer disabled:opacity-50 ${
                        detail.myNotifications === opt.value
                          ? 'bg-[#3B6FE0] text-white border-[#3B6FE0]'
                          : 'bg-white text-[#5F7291] border-[#DCE7F7] hover:bg-[#EDF3FD]'
                      }`}
                    >
                      {opt.icon}
                      {opt.label}
                    </button>
                  ))}
                </div>
                <div className="mt-3 text-[10px] font-bold text-[#0F1B2D] flex items-center justify-between">
                  <span>Mute this group</span>
                  {muted && detail.myMutedUntil && (
                    <span className="text-[9px] font-semibold text-amber-700">
                      Muted until {formatEventDate(detail.myMutedUntil)}
                    </span>
                  )}
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {MUTE_OPTIONS.map((opt) => (
                    <button
                      key={opt.hours}
                      type="button"
                      disabled={busy !== null}
                      onClick={() => updatePrefs({ mutedHours: opt.hours })}
                      className="h-7 rounded-lg border border-[#DCE7F7] bg-white hover:bg-[#EDF3FD] px-2 text-[10px] font-semibold text-[#475874] transition cursor-pointer disabled:opacity-50"
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-[9.5px] text-[#5F7291]">
                  Silent when muted. “Only @mentions” still delivers direct mentions and join approvals.
                </p>
              </section>

              {/* Group info */}
              <section>
                <SectionTitle icon={<Pencil className="h-3.5 w-3.5" />} label={canEditInfo ? 'Group profile' : 'About this group'} />
                {canEditInfo ? (
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-3">
                      <div className="relative">
                        <GroupAvatar name={editName || detail.name} avatarUrl={editAvatarUrl || null} size="lg" />
                        <button
                          type="button"
                          disabled={uploadingAvatar}
                          onClick={() => avatarInputRef.current?.click()}
                          className="absolute -bottom-1 -right-1 h-7 w-7 rounded-full bg-[#3B6FE0] hover:bg-[#2A54BF] text-white flex items-center justify-center shadow-md disabled:opacity-60 cursor-pointer"
                          title="Change group photo"
                        >
                          {uploadingAvatar ? <Loader2 className="h-3 w-3 animate-spin" /> : <Camera className="h-3 w-3" />}
                        </button>
                        <input
                          ref={avatarInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/avif,image/gif"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0]
                            if (f) uploadAvatar(f)
                            e.target.value = ''
                          }}
                        />
                      </div>
                      <div className="text-[10px] text-[#5F7291] leading-relaxed">
                        JPG, PNG, WebP or GIF up to 6 MB.
                        {editAvatarUrl && editAvatarUrl !== detail.avatarUrl && (
                          <button
                            type="button"
                            onClick={() => setEditAvatarUrl(detail.avatarUrl || '')}
                            className="block mt-1 text-rose-600 font-bold underline cursor-pointer"
                          >
                            Undo photo change
                          </button>
                        )}
                      </div>
                    </div>
                    <Field label="Group name">
                      <input
                        value={editName}
                        maxLength={80}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full h-9 rounded-xl border border-[#DCE7F7] bg-[#F6F9FF] px-2.5 text-[11.5px] outline-none focus:border-[#3B6FE0]"
                      />
                    </Field>
                    <Field label="Description">
                      <textarea
                        value={editDescription}
                        maxLength={500}
                        rows={3}
                        onChange={(e) => setEditDescription(e.target.value)}
                        placeholder="What is this group about?"
                        className="w-full rounded-xl border border-[#DCE7F7] bg-[#F6F9FF] px-2.5 py-2 text-[11.5px] outline-none focus:border-[#3B6FE0] resize-none"
                      />
                    </Field>
                    {!detail.isAdmin && canEditInfo && (
                      <button
                        type="button"
                        disabled={savingSettings}
                        onClick={saveSettings}
                        className="w-full h-9 rounded-xl bg-[#3B6FE0] hover:bg-[#2A54BF] text-white text-[11.5px] font-bold flex items-center justify-center gap-1.5 disabled:opacity-60 transition cursor-pointer"
                      >
                        {savingSettings ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                        Save group info
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="rounded-2xl border border-[#DCE7F7] bg-white p-3 flex items-start gap-3">
                    <GroupAvatar name={detail.name} avatarUrl={detail.avatarUrl} size="lg" />
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-[#0F1B2D]">{detail.name}</div>
                      <p className="mt-1 text-[10.5px] text-[#5F7291] leading-relaxed whitespace-pre-wrap break-words">
                        {detail.description || 'No description yet.'}
                      </p>
                      <div className="mt-1.5 text-[9.5px] text-[#93A4BE]">Created {formatListTime(detail.createdAt)}</div>
                    </div>
                  </div>
                )}
              </section>

              {/* Admin group controls (WhatsApp-style Group Permissions) */}
              {detail.isAdmin && (
                <section>
                  <SectionTitle icon={<Settings className="h-3.5 w-3.5" />} label="Group permissions" />
                  <div className="space-y-3 rounded-2xl border border-[#DCE7F7] bg-white p-3">
                    <div className="grid grid-cols-2 gap-2">
                      <Field label="Member limit">
                        <input
                          type="number"
                          min={2}
                          max={1024}
                          value={maxMembers}
                          onChange={(e) => setMaxMembers(e.target.value)}
                          className="w-full h-8 rounded-xl border border-[#DCE7F7] bg-[#F6F9FF] px-2 text-[11px] outline-none focus:border-[#3B6FE0]"
                        />
                      </Field>
                      <Field label="Disappearing messages">
                        <select
                          value={disappearingSeconds}
                          onChange={(e) => setDisappearingSeconds(Number(e.target.value))}
                          className="w-full h-8 rounded-xl border border-[#DCE7F7] bg-[#F6F9FF] px-2 text-[11px] outline-none focus:border-[#3B6FE0] cursor-pointer"
                        >
                          {DISAPPEARING_OPTIONS.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                      </Field>
                    </div>
                    <p className="text-[9.5px] text-[#5F7291]">
                      Disappearing messages apply to new messages and join requests; old messages remain until deleted.
                      {detail.disappearingSeconds > 0 ? ` Current: ${formatDisappearing(detail.disappearingSeconds)}.` : ''}
                    </p>

                    <div className="space-y-1.5 pt-1 border-t border-[#EDF3FD]">
                      <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#5F7291] pt-1">
                        Members can
                      </div>
                      <ToggleRow
                        label="Edit group settings"
                        hint="Includes the name, icon, description, and disappearing message timer."
                        checked={allowMemberEdit}
                        onChange={setAllowMemberEdit}
                      />
                      <ToggleRow
                        label="Send messages"
                        hint="Turn off to allow only group admins to send messages."
                        checked={allowMemberMessages}
                        onChange={setAllowMemberMessages}
                      />
                      <ToggleRow
                        label="Add other members"
                        hint="Allow members to create invite links that follow the approval setting."
                        checked={allowMemberInvites}
                        onChange={setAllowMemberInvites}
                      />
                      <ToggleRow
                        label="Share media"
                        hint="Photos, videos, documents, GIFs and stickers."
                        checked={allowMemberMedia}
                        onChange={setAllowMemberMedia}
                      />
                      <ToggleRow
                        label="Create polls"
                        checked={allowMemberPolls}
                        onChange={setAllowMemberPolls}
                      />
                      <ToggleRow
                        label="Create events"
                        checked={allowMemberEvents}
                        onChange={setAllowMemberEvents}
                      />
                      <ToggleRow
                        label="Pin messages"
                        checked={allowMemberPins}
                        onChange={setAllowMemberPins}
                      />
                      <ToggleRow
                        label="Start calls"
                        checked={allowMemberCalls}
                        onChange={setAllowMemberCalls}
                      />
                    </div>

                    <div className="space-y-1.5 pt-2 border-t border-[#EDF3FD]">
                      <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#5F7291]">
                        Admins can
                      </div>
                      <ToggleRow
                        label="Approve new members"
                        hint="Require admin approval before new members can join."
                        checked={requireApproval}
                        onChange={setRequireApproval}
                      />
                      <ToggleRow
                        label="Public group (discoverable in search)"
                        hint="When on, people can find this group in search. When off, it is private and hidden from search. All features remain the same."
                        checked={!isPrivate}
                        onChange={(pub) => setIsPrivate(!pub)}
                      />
                      <button
                        type="button"
                        onClick={() => setTab('members')}
                        className="w-full rounded-xl border border-[#DCE7F7] bg-[#F6F9FF] hover:bg-[#EAF2FF] px-2.5 py-2 flex items-center justify-between text-left transition cursor-pointer"
                      >
                        <div>
                          <div className="text-[11px] font-bold text-[#0F1B2D]">Edit group admins</div>
                          <div className="text-[9.5px] text-[#5F7291]">Promote or dismiss admins in the Members tab.</div>
                        </div>
                        <ShieldCheck className="h-4 w-4 text-[#3B6FE0] shrink-0" />
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={savingSettings}
                      onClick={saveSettings}
                      className="w-full h-9 rounded-xl bg-[#3B6FE0] hover:bg-[#2A54BF] text-white text-[11.5px] font-bold flex items-center justify-center gap-1.5 disabled:opacity-60 transition cursor-pointer"
                    >
                      {savingSettings ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                      Save changes
                    </button>
                  </div>
                </section>
              )}

              {/* Danger zone */}
              <section>
                <SectionTitle icon={<AlertTriangle className="h-3.5 w-3.5" />} label="Membership" />
                <div className="space-y-1.5">
                  <button
                    type="button"
                    disabled={busy === 'leave'}
                    onClick={leaveGroup}
                    className="w-full h-9 rounded-xl border border-[#DCE7F7] bg-white hover:bg-rose-50 hover:text-rose-600 text-[11px] font-bold text-[#475874] flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                  >
                    {busy === 'leave' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <LogOut className="h-3.5 w-3.5" />}
                    Leave group
                  </button>
                  {detail.isAdmin && (
                    <button
                      type="button"
                      disabled={busy === 'delete'}
                      onClick={deleteGroup}
                      className="w-full h-9 rounded-xl bg-rose-50 border border-rose-200 hover:bg-rose-100 text-rose-700 text-[11px] font-bold flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                    >
                      {busy === 'delete' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                      Delete group for everyone
                    </button>
                  )}
                </div>
              </section>
            </div>
          )}
        </div>
      </aside>

      {/* Media preview */}
      {previewMedia &&
        typeof document !== 'undefined' &&
        createPortal(
        <div
          className="fixed inset-0 z-[140] bg-black/85 flex items-center justify-center p-4"
          onClick={() => setPreviewMedia(null)}
        >
          <button
            type="button"
            className="absolute top-4 right-4 h-10 w-10 rounded-full bg-white/15 text-white flex items-center justify-center"
            onClick={() => setPreviewMedia(null)}
          >
            <X className="h-5 w-5" />
          </button>
          {previewMedia.type === 'VIDEO' ? (
            <video
              src={previewMedia.url}
              controls
              autoPlay
              playsInline
              className="max-h-[88vh] max-w-[94vw] rounded-xl bg-black"
              onClick={(e) => e.stopPropagation()}
            />
          ) : (
            <img
              src={previewMedia.url}
              alt={previewMedia.name || 'Media preview'}
              className="max-h-[88vh] max-w-[94vw] object-contain rounded-xl"
              onClick={(e) => e.stopPropagation()}
            />
          )}
        </div>,
          document.body
        )}
    </>
  )
}

function SectionTitle({ icon, label }: { icon: React.ReactNode; label: string }) {
  return (
    <div className="flex items-center gap-1.5 mb-1.5 text-[10px] font-extrabold uppercase tracking-wide text-[#5F7291]">
      <span className="text-[#3B6FE0]">{icon}</span>
      {label}
    </div>
  )
}

function EmptyHint({ text }: { text: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-[#DCE7F7] bg-[#F6F9FF] px-3 py-5 text-center text-[10.5px] text-[#5F7291]">
      {text}
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-[10px] font-bold text-[#475874] mb-1">{label}</span>
      {children}
    </label>
  )
}

function ToggleRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string
  hint?: string
  checked: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="w-full flex items-center justify-between gap-2 rounded-xl px-1.5 py-1.5 hover:bg-[#F6F9FF] transition text-left cursor-pointer"
    >
      <span className="min-w-0">
        <span className="block text-[11px] font-semibold text-[#0F1B2D]">{label}</span>
        {hint && <span className="block text-[9px] text-[#5F7291] leading-snug">{hint}</span>}
      </span>
      <span
        className={`relative h-5 w-9 rounded-full transition shrink-0 ${
          checked ? 'bg-[#3B6FE0]' : 'bg-[#CBD8EA]'
        }`}
      >
        <span
          className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${
            checked ? 'left-[18px]' : 'left-0.5'
          }`}
        />
      </span>
    </button>
  )
}

function EventSummaryCard({ ev, onJump, past }: { ev: GroupEventListItem; onJump: () => void; past?: boolean }) {
  return (
    <button
      type="button"
      onClick={onJump}
      className={`w-full text-left rounded-2xl border border-[#DCE7F7] bg-white p-2.5 hover:bg-[#F6F9FF] transition cursor-pointer ${past ? 'opacity-75' : ''}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11.5px] font-bold text-[#0F1B2D] break-words">{ev.title}</div>
          <div className="mt-0.5 text-[9.5px] text-[#5F7291]">
            {formatEventDate(ev.startsAt)}
            {ev.location ? ` · ${ev.location}` : ''}
          </div>
        </div>
        {ev.myRsvp && (
          <span
            className={`shrink-0 rounded-full px-1.5 py-0.5 text-[8px] font-extrabold uppercase ${
              ev.myRsvp === 'GOING'
                ? 'bg-emerald-100 text-emerald-700'
                : ev.myRsvp === 'MAYBE'
                ? 'bg-amber-100 text-amber-800'
                : 'bg-slate-200 text-slate-600'
            }`}
          >
            {ev.myRsvp === 'NOT_GOING' ? "Can't go" : ev.myRsvp}
          </span>
        )}
      </div>
      <div className="mt-1.5 flex flex-wrap gap-2 text-[9.5px] font-semibold text-[#5F7291]">
        <span>✅ {ev.counts?.GOING || 0} going</span>
        <span>🤔 {ev.counts?.MAYBE || 0} maybe</span>
        {ev.checkedInCount > 0 && <span>🎟️ {ev.checkedInCount} checked in</span>}
      </div>
    </button>
  )
}
