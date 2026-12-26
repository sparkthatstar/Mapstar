'use client'

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import {
  AlertTriangle,
  Camera,
  Check,
  Clock,
  Globe,
  Link2,
  Loader2,
  Lock,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import type { GroupChatUser, GroupDetail, GroupInviteInfo, GroupUserSearchResult } from './group-chat-types'
import { GroupAvatar, apiJson, formatListTime } from './group-chat-ui'

function PortalModal({ children }: { children: ReactNode }) {
  if (typeof document === 'undefined') return null
  return createPortal(children, document.body)
}

// =====================================================================
// Create group modal
// =====================================================================

interface CreateGroupModalProps {
  user: GroupChatUser
  onClose: () => void
  onCreated: (group: GroupDetail) => void
  onToast: (msg: string, tone?: 'ok' | 'err') => void
}

const DEFAULT_PERMISSIONS = {
  allowMemberInvites: true,
  allowMemberPolls: true,
  allowMemberEvents: true,
  allowMemberMedia: true,
  allowMemberPins: false,
  allowMemberCalls: true,
}

export function CreateGroupModal({ user, onClose, onCreated, onToast }: CreateGroupModalProps) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [avatarUrl, setAvatarUrl] = useState('')
  const [maxMembers, setMaxMembers] = useState('256')
  const [isPrivate, setIsPrivate] = useState(true)
  const [requireApproval, setRequireApproval] = useState(true)
  const [disappearingSeconds, setDisappearingSeconds] = useState('0')
  const [perms, setPerms] = useState({ ...DEFAULT_PERMISSIONS })
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [selectedMembers, setSelectedMembers] = useState<GroupUserSearchResult[]>([])
  const [memberQuery, setMemberQuery] = useState('')
  const [memberResults, setMemberResults] = useState<GroupUserSearchResult[]>([])
  const [searchingMembers, setSearchingMembers] = useState(false)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const avatarInputRef = useRef<HTMLInputElement | null>(null)
  const nameRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    nameRef.current?.focus()
  }, [])

  // Close on Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !creating) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [creating, onClose])

  // Member search
  useEffect(() => {
    const q = memberQuery.trim()
    if (q.length < 2) {
      setMemberResults([])
      setSearchingMembers(false)
      return
    }
    let cancelled = false
    setSearchingMembers(true)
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
        setMemberResults(users.slice(0, 12))
      } catch {
        if (!cancelled) setMemberResults([])
      } finally {
        if (!cancelled) setSearchingMembers(false)
      }
    }, 320)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [memberQuery])

  const selectableResults = useMemo(
    () => memberResults.filter((r) => !selectedMembers.some((m) => m.id === r.id)),
    [memberResults, selectedMembers]
  )

  const pickAvatar = (file: File) => {
    if (!file.type.startsWith('image/')) {
      onToast('Choose an image file for the group photo.', 'err')
      return
    }
    if (file.size > 6 * 1024 * 1024) {
      onToast('Group photo must be 6 MB or smaller.', 'err')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') setAvatarUrl(reader.result)
    }
    reader.onerror = () => onToast('Could not read that image.', 'err')
    reader.readAsDataURL(file)
  }

  const create = async () => {
    if (creating) return
    const cleanName = name.trim()
    if (cleanName.length < 2) {
      setError('Write a group name (at least 2 characters).')
      return
    }
    setError(null)
    setCreating(true)
    try {
      const data = await apiJson('/api/groups', {
        method: 'POST',
        body: JSON.stringify({
          action: 'create',
          name: cleanName,
          description: description.trim(),
          avatarUrl: avatarUrl || undefined,
          maxMembers: Number(maxMembers) || 256,
          isPrivate,
          requireApproval,
          disappearingSeconds: Number(disappearingSeconds) || 0,
          memberIds: selectedMembers.map((m) => m.id),
          ...perms,
        }),
      })
      if (data?.group) {
        onToast(`"${data.group.name}" created.`)
        onCreated(data.group)
      }
    } catch (err: any) {
      setError(err?.message || 'Could not create the group. Please try again.')
    } finally {
      setCreating(false)
    }
  }

  return (
    <PortalModal>
      <div
        className="fixed inset-0 z-[90] bg-[#0F1B2D]/45 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4"
        onClick={() => !creating && onClose()}
      >
      <div
        className="w-full sm:max-w-lg max-h-[94vh] rounded-t-3xl sm:rounded-2xl bg-white border border-[#DCE7F7] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between gap-2 px-4 py-3 border-b border-[#DCE7F7] bg-[#F6F9FF]">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="h-9 w-9 rounded-xl bg-gradient-to-br from-[#3B6FE0] to-[#2A54BF] text-white flex items-center justify-center shrink-0">
              <Users className="h-4.5 w-4.5" />
            </span>
            <div className="min-w-0">
              <div className="text-[13px] font-extrabold text-[#0F1B2D]">New group chat</div>
              <div className="text-[10px] text-[#5F7291]">
                {isPrivate
                  ? 'Private group · hidden from search, join by invite or admin'
                  : 'Public group · discoverable in search with all group features'}
              </div>
            </div>
          </div>
          <button
            type="button"
            disabled={creating}
            onClick={onClose}
            className="h-8 w-8 rounded-xl hover:bg-white text-[#5F7291] hover:text-[#0F1B2D] flex items-center justify-center transition cursor-pointer disabled:opacity-40"
            title="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3.5 space-y-3.5">
          {/* Group Privacy Selector (Private vs Public) */}
          <div>
            <label className="block text-[10px] font-extrabold uppercase tracking-wider text-[#5F7291] mb-1.5">
              Group Privacy
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsPrivate(true)
                  setRequireApproval(true)
                }}
                className={`flex items-start gap-2 rounded-xl border p-2.5 text-left transition cursor-pointer ${
                  isPrivate
                    ? 'border-[#3B6FE0] bg-[#EDF3FD]/80 ring-1 ring-[#3B6FE0]/30'
                    : 'border-[#DCE7F7] bg-white hover:bg-[#F6F9FF]'
                }`}
              >
                <span
                  className={`h-7 w-7 rounded-lg flex items-center justify-center shrink-0 ${
                    isPrivate ? 'bg-[#3B6FE0] text-white' : 'bg-[#F6F9FF] text-[#5F7291]'
                  }`}
                >
                  <Lock className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0">
                  <div className="text-[11.5px] font-extrabold text-[#0F1B2D]">Private Group</div>
                  <div className="text-[9.5px] text-[#5F7291] leading-snug">Hidden from search · invite only</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsPrivate(false)
                  setRequireApproval(false)
                }}
                className={`flex items-start gap-2 rounded-xl border p-2.5 text-left transition cursor-pointer ${
                  !isPrivate
                    ? 'border-[#3B6FE0] bg-[#EDF3FD]/80 ring-1 ring-[#3B6FE0]/30'
                    : 'border-[#DCE7F7] bg-white hover:bg-[#F6F9FF]'
                }`}
              >
                <span
                  className={`h-7 w-7 rounded-lg flex items-center justify-center shrink-0 ${
                    !isPrivate ? 'bg-emerald-600 text-white' : 'bg-[#F6F9FF] text-[#5F7291]'
                  }`}
                >
                  <Globe className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0">
                  <div className="text-[11.5px] font-extrabold text-[#0F1B2D]">Public Group</div>
                  <div className="text-[9.5px] text-[#5F7291] leading-snug">Found when people search · all features</div>
                </div>
              </button>
            </div>
          </div>

          {/* Avatar + name */}
          <div className="flex items-start gap-3">
            <div className="relative shrink-0">
              <GroupAvatar name={name || 'New group'} avatarUrl={avatarUrl || null} size="lg" />
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                className="absolute -bottom-1 -right-1 h-7 w-7 rounded-full bg-[#3B6FE0] hover:bg-[#2A54BF] text-white flex items-center justify-center shadow-md transition cursor-pointer"
                title="Add group photo"
              >
                <Camera className="h-3 w-3" />
              </button>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/avif,image/gif"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) pickAvatar(f)
                  e.target.value = ''
                }}
              />
            </div>
            <div className="flex-1 min-w-0 space-y-2">
              <label className="block">
                <span className="block text-[10px] font-bold text-[#475874] mb-1">Group name *</span>
                <input
                  ref={nameRef}
                  value={name}
                  maxLength={80}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.preventDefault()
                  }}
                  placeholder="e.g. Sunrise Estate Residents"
                  className="w-full h-9 rounded-xl border border-[#DCE7F7] bg-[#F6F9FF] px-2.5 text-[12px] outline-none focus:border-[#3B6FE0] focus:bg-white"
                />
              </label>
              <label className="block">
                <span className="block text-[10px] font-bold text-[#475874] mb-1">Description</span>
                <textarea
                  value={description}
                  maxLength={500}
                  rows={2}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="What is this group about?"
                  className="w-full rounded-xl border border-[#DCE7F7] bg-[#F6F9FF] px-2.5 py-2 text-[11.5px] leading-relaxed outline-none focus:border-[#3B6FE0] focus:bg-white resize-none"
                />
              </label>
            </div>
          </div>

          {/* Initial members */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-[10px] font-bold text-[#475874]">Add members</span>
              <span className="text-[9.5px] text-[#93A4BE]">You&apos;ll be the group admin</span>
            </div>
            {selectedMembers.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mb-2">
                {selectedMembers.map((m) => (
                  <span
                    key={m.id}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#E9F0FC] border border-[#C9D8F5] pl-1 pr-1.5 py-0.5 text-[10.5px] font-bold text-[#2A54BF]"
                  >
                    <GroupAvatar name={m.fullName || m.email || 'Member'} avatarUrl={m.avatarUrl} size="xs" />
                    <span className="max-w-[130px] truncate">{m.fullName || m.email || 'Member'}</span>
                    <button
                      type="button"
                      onClick={() => setSelectedMembers((prev) => prev.filter((x) => x.id !== m.id))}
                      className="h-4 w-4 rounded-full hover:bg-[#C9D8F5] flex items-center justify-center cursor-pointer"
                      title={`Remove ${m.fullName || 'member'}`}
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#93A4BE]" />
              <input
                value={memberQuery}
                onChange={(e) => setMemberQuery(e.target.value)}
                placeholder="Search Mapstar users by name or email…"
                className="w-full h-9 rounded-xl border border-[#DCE7F7] bg-[#F6F9FF] pl-8 pr-8 text-[11.5px] outline-none focus:border-[#3B6FE0] focus:bg-white"
              />
              {searchingMembers && (
                <Loader2 className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 animate-spin text-[#3B6FE0]" />
              )}
            </div>
            {memberQuery.trim().length >= 2 && (
              <div className="mt-1.5 rounded-xl border border-[#DCE7F7] bg-white shadow-sm max-h-44 overflow-y-auto p-1">
                {searchingMembers && selectableResults.length === 0 && (
                  <div className="py-4 text-center text-[10.5px] text-[#5F7291]">Searching users…</div>
                )}
                {!searchingMembers && selectableResults.length === 0 && (
                  <div className="py-4 text-center text-[10.5px] text-[#5F7291]">
                    No matching Mapstar users for “{memberQuery.trim()}”.
                  </div>
                )}
                {selectableResults.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => {
                      setSelectedMembers((prev) => [...prev, u])
                      setMemberQuery('')
                      setMemberResults([])
                    }}
                    className="w-full flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-[#F6F9FF] text-left transition cursor-pointer"
                  >
                    <GroupAvatar name={u.fullName || u.email || 'User'} avatarUrl={u.avatarUrl} size="sm" seed={u.id} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[11px] font-bold text-[#0F1B2D] truncate">
                        {u.fullName || 'Mapstar user'}
                      </span>
                      <span className="block text-[9.5px] text-[#5F7291] truncate">{u.email || 'No email on file'}</span>
                    </span>
                    <Plus className="h-3.5 w-3.5 text-[#3B6FE0] shrink-0" />
                  </button>
                ))}
              </div>
            )}
            <p className="mt-1 text-[9.5px] text-[#93A4BE]">
              Added members get access immediately. Later joins from invite links need admin approval when enabled.
            </p>
          </div>

          {/* Advanced settings */}
          <div className="rounded-2xl border border-[#DCE7F7] bg-[#F6F9FF] overflow-hidden">
            <button
              type="button"
              onClick={() => setAdvancedOpen((v) => !v)}
              className="w-full flex items-center justify-between gap-2 px-3 py-2.5 hover:bg-[#EDF3FD] transition cursor-pointer"
            >
              <span className="flex items-center gap-2 text-[11px] font-extrabold text-[#0F1B2D]">
                <Settings className="h-3.5 w-3.5 text-[#3B6FE0]" /> Privacy & permissions
              </span>
              <span className="text-[9.5px] font-semibold text-[#5F7291]">
                {advancedOpen ? 'Hide' : requireApproval ? 'Approval on' : 'Approval off'}
              </span>
            </button>
            {advancedOpen && (
              <div className="px-3 pb-3 space-y-2.5 border-t border-[#EDF3FD] pt-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="block text-[10px] font-bold text-[#475874] mb-1">Member limit</span>
                    <input
                      type="number"
                      min={2}
                      max={1024}
                      value={maxMembers}
                      onChange={(e) => setMaxMembers(e.target.value)}
                      className="w-full h-8 rounded-xl border border-[#DCE7F7] bg-white px-2 text-[11px] outline-none focus:border-[#3B6FE0]"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-[10px] font-bold text-[#475874] mb-1">Disappearing messages</span>
                    <select
                      value={disappearingSeconds}
                      onChange={(e) => setDisappearingSeconds(e.target.value)}
                      className="w-full h-8 rounded-xl border border-[#DCE7F7] bg-white px-2 text-[11px] outline-none focus:border-[#3B6FE0] cursor-pointer"
                    >
                      <option value="0">Off</option>
                      <option value="3600">After 1 hour</option>
                      <option value="86400">After 24 hours</option>
                      <option value="604800">After 7 days</option>
                      <option value="7776000">After 90 days</option>
                    </select>
                  </label>
                </div>
                <ToggleRow
                  label="Admin approval for new members"
                  hint="Invite links become join requests you approve."
                  checked={requireApproval}
                  onChange={setRequireApproval}
                />
                <ToggleRow
                  label="Members can invite"
                  hint="Members may create invite links (still subject to approval)."
                  checked={perms.allowMemberInvites}
                  onChange={(v) => setPerms((p) => ({ ...p, allowMemberInvites: v }))}
                />
                <ToggleRow
                  label="Members can share media"
                  hint="Photos, videos, documents, voice notes, GIFs and stickers."
                  checked={perms.allowMemberMedia}
                  onChange={(v) => setPerms((p) => ({ ...p, allowMemberMedia: v }))}
                />
                <ToggleRow
                  label="Members can create polls"
                  checked={perms.allowMemberPolls}
                  onChange={(v) => setPerms((p) => ({ ...p, allowMemberPolls: v }))}
                />
                <ToggleRow
                  label="Members can create events"
                  checked={perms.allowMemberEvents}
                  onChange={(v) => setPerms((p) => ({ ...p, allowMemberEvents: v }))}
                />
                <ToggleRow
                  label="Members can pin messages"
                  checked={perms.allowMemberPins}
                  onChange={(v) => setPerms((p) => ({ ...p, allowMemberPins: v }))}
                />
                <ToggleRow
                  label="Members can start calls"
                  checked={perms.allowMemberCalls}
                  onChange={(v) => setPerms((p) => ({ ...p, allowMemberCalls: v }))}
                />
              </div>
            )}
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-2 text-[11px] font-semibold text-rose-700">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span className="break-words">{error}</span>
            </div>
          )}

          <div className="flex items-center gap-1.5 text-[9.5px] text-[#5F7291]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#3B6FE0] shrink-0" />
            <span>
              Signed in as {user.fullName || user.email || 'Mapstar member'}. Everything in this group stays private to its
              approved members.
            </span>
          </div>
        </div>

        {/* Footer */}
        <div className="shrink-0 flex items-center justify-end gap-2 px-4 py-3 border-t border-[#DCE7F7] bg-[#F6F9FF]">
          <button
            type="button"
            disabled={creating}
            onClick={onClose}
            className="h-9 px-3.5 rounded-xl border border-[#DCE7F7] bg-white text-[11.5px] font-bold text-[#5F7291] hover:bg-[#EDF3FD] transition cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={creating}
            onClick={create}
            className="h-9 px-4 rounded-xl bg-gradient-to-br from-[#3B6FE0] to-[#2A54BF] hover:brightness-105 text-white text-[11.5px] font-extrabold flex items-center gap-1.5 shadow-sm transition cursor-pointer disabled:opacity-50"
          >
            {creating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Users className="h-3.5 w-3.5" />}
            Create group
          </button>
        </div>
      </div>
      </div>
    </PortalModal>
  )
}

// =====================================================================
// Invite link modals
// =====================================================================

interface InviteJoinModalProps {
  token: string
  onClose: () => void
  onJoined: (groupId: string) => void
  onOpenGroup: (groupId: string) => void
}

interface InviteInfoResponse {
  invite: GroupInviteInfo
  group: {
    id: string
    name: string
    description: string | null
    avatarUrl: string | null
    memberCount: number
    maxMembers: number
    requireApproval: boolean
    createdAt: string
  }
  alreadyMember: boolean
  pendingRequest: boolean
}

export function InviteJoinModal({ token, onClose, onJoined, onOpenGroup }: InviteJoinModalProps) {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<InviteInfoResponse | null>(null)
  const [joining, setJoining] = useState(false)
  const [pending, setPending] = useState(false)
  const [joinError, setJoinError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    apiJson(`/api/groups?action=invite-info&token=${encodeURIComponent(token)}`)
      .then((data) => {
        if (cancelled) return
        setInfo(data as InviteInfoResponse)
        if (data?.pendingRequest) setPending(true)
      })
      .catch((err: any) => {
        if (!cancelled) setError(err?.message || 'This invite link could not be opened.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [token])

  const join = async () => {
    if (joining || !info) return
    setJoining(true)
    setJoinError(null)
    try {
      const data = await apiJson('/api/groups', {
        method: 'POST',
        body: JSON.stringify({ action: 'join', token }),
      })
      if (data?.joined && data?.groupId) {
        onJoined(data.groupId)
        return
      }
      if (data?.pending) {
        setPending(true)
        return
      }
      setJoinError('Could not join this group. Please try again.')
    } catch (err: any) {
      setJoinError(err?.message || 'Could not join this group. Please try again.')
    } finally {
      setJoining(false)
    }
  }

  return (
    <PortalModal>
      <div
        className="fixed inset-0 z-[90] bg-[#0F1B2D]/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
        onClick={onClose}
      >
      <div
        className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl bg-white border border-[#DCE7F7] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#DCE7F7] bg-[#F6F9FF]">
          <div className="flex items-center gap-2 text-[12px] font-extrabold text-[#0F1B2D]">
            <Link2 className="h-4 w-4 text-[#3B6FE0]" /> Group invite
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-xl hover:bg-white text-[#5F7291] flex items-center justify-center cursor-pointer"
            title="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4">
          {loading && (
            <div className="flex flex-col items-center justify-center gap-2 py-8 text-[11.5px] text-[#5F7291]">
              <Loader2 className="h-5 w-5 animate-spin text-[#3B6FE0]" /> Checking invite link…
            </div>
          )}

          {!loading && error && (
            <div className="flex flex-col items-center text-center gap-2 py-4">
              <div className="h-12 w-12 rounded-2xl bg-rose-50 border border-rose-100 flex items-center justify-center">
                <AlertTriangle className="h-5 w-5 text-rose-500" />
              </div>
              <div className="text-xs font-extrabold text-[#0F1B2D]">Invite unavailable</div>
              <p className="text-[11px] text-[#5F7291] leading-relaxed max-w-[260px]">{error}</p>
              <button
                type="button"
                onClick={onClose}
                className="mt-2 h-9 px-4 rounded-xl bg-[#3B6FE0] hover:bg-[#2A54BF] text-white text-[11.5px] font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
          )}

          {!loading && !error && info && (
            <>
              <div className="flex flex-col items-center text-center">
                <GroupAvatar
                  name={info.group.name}
                  avatarUrl={info.group.avatarUrl}
                  size="xl"
                  className="mb-2"
                />
                <div className="text-sm font-extrabold text-[#0F1B2D] break-words max-w-full px-2">{info.group.name}</div>
                {info.group.description && (
                  <p className="mt-1 text-[11px] text-[#5F7291] leading-relaxed max-w-[280px] whitespace-pre-wrap break-words">
                    {info.group.description}
                  </p>
                )}
                <div className="mt-2 flex items-center gap-1.5 flex-wrap justify-center text-[9.5px] font-bold text-[#5F7291]">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#F6F9FF] border border-[#DCE7F7] px-2 py-0.5">
                    <Users className="h-3 w-3 text-[#3B6FE0]" /> {info.group.memberCount} / {info.group.maxMembers} members
                  </span>
                  {info.group.requireApproval && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 px-2 py-0.5">
                      <Lock className="h-2.5 w-2.5" /> Admin approval
                    </span>
                  )}
                </div>
                <div className="mt-2 text-[9.5px] text-[#93A4BE]">
                  Invited by {info.invite?.createdByName || 'a group admin'}
                  {info.invite?.expiresAt ? ` · expires ${formatListTime(info.invite.expiresAt)}` : ' · no expiry'}
                </div>
              </div>

              {joinError && (
                <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-2 text-[10.5px] font-semibold text-rose-700">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  <span className="break-words">{joinError}</span>
                </div>
              )}

              <div className="mt-4 space-y-1.5">
                {info.alreadyMember ? (
                  <>
                    <div className="text-center text-[10.5px] font-semibold text-emerald-700 mb-1.5">
                      You&apos;re already a member of this group.
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenGroup(info.group.id)}
                      className="w-full h-10 rounded-xl bg-gradient-to-br from-[#3B6FE0] to-[#2A54BF] text-white text-[12px] font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      Open group
                    </button>
                  </>
                ) : pending ? (
                  <>
                    <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-center">
                      <div className="flex items-center justify-center gap-1.5 text-[11px] font-extrabold text-amber-800">
                        <Clock className="h-3.5 w-3.5" /> Request sent
                      </div>
                      <p className="mt-1 text-[10px] text-amber-800/85 leading-relaxed">
                        A group admin needs to approve your request. You&apos;ll get a notification once you&apos;re in.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onClose}
                      className="w-full h-10 rounded-xl border border-[#DCE7F7] bg-white text-[11.5px] font-bold text-[#5F7291] hover:bg-[#F6F9FF] cursor-pointer"
                    >
                      Done
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={joining}
                      onClick={join}
                      className="w-full h-10 rounded-xl bg-gradient-to-br from-[#3B6FE0] to-[#2A54BF] hover:brightness-105 text-white text-[12px] font-extrabold flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-50 cursor-pointer"
                    >
                      {joining ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
                      {joining ? 'Joining…' : info.group.requireApproval ? 'Request to join' : 'Join group'}
                    </button>
                    <p className="text-center text-[9.5px] text-[#93A4BE]">
                      {info.group.requireApproval
                        ? 'Admins review new members before they can read messages.'
                        : 'You will become a member right away.'}
                    </p>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>
      </div>
    </PortalModal>
  )
}

interface JoinLinkPromptProps {
  onClose: () => void
  onSubmitToken: (token: string) => void
}

export function extractInviteToken(input: string): string {
  const raw = (input || '').trim()
  if (!raw) return ''
  try {
    const url = new URL(raw)
    const fromUrl = (url.searchParams.get('groupInvite') || url.searchParams.get('invite') || '').trim()
    if (fromUrl) return fromUrl
  } catch {}
  const match = /[?&]groupInvite=([^&#\s]+)/.exec(raw)
  if (match) {
    try {
      return decodeURIComponent(match[1]).trim()
    } catch {
      return match[1].trim()
    }
  }
  if (/^[A-Za-z0-9_-]{12,}$/.test(raw)) return raw
  return ''
}

export function JoinLinkPrompt({ onClose, onSubmitToken }: JoinLinkPromptProps) {
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const submit = () => {
    const token = extractInviteToken(value)
    if (!token) {
      setError('Paste a full Mapstar invite link or the invite code.')
      return
    }
    onSubmitToken(token)
  }

  return (
    <PortalModal>
      <div
        className="fixed inset-0 z-[90] bg-[#0F1B2D]/45 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4"
        onClick={onClose}
      >
      <div
        className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl bg-white border border-[#DCE7F7] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#DCE7F7] bg-[#F6F9FF]">
          <div className="flex items-center gap-2 text-[12px] font-extrabold text-[#0F1B2D]">
            <Link2 className="h-4 w-4 text-[#3B6FE0]" /> Join with invite link
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-xl hover:bg-white text-[#5F7291] flex items-center justify-center cursor-pointer"
            title="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-4 space-y-2.5">
          <input
            value={value}
            onChange={(e) => {
              setValue(e.target.value)
              setError(null)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submit()
            }}
            placeholder="Paste invite link or code"
            className="w-full h-10 rounded-xl border border-[#DCE7F7] bg-[#F6F9FF] px-3 text-[12px] outline-none focus:border-[#3B6FE0] focus:bg-white"
            autoFocus
          />
          {error && (
            <div className="flex items-start gap-1.5 text-[10.5px] font-semibold text-rose-600">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" /> {error}
            </div>
          )}
          <button
            type="button"
            onClick={submit}
            className="w-full h-10 rounded-xl bg-[#3B6FE0] hover:bg-[#2A54BF] text-white text-[11.5px] font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Check className="h-4 w-4" /> Continue
          </button>
          <p className="text-[9.5px] text-[#93A4BE] text-center">
            Invite links are private to this group and can be revoked by admins at any time.
          </p>
        </div>
      </div>
      </div>
    </PortalModal>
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
      className="w-full flex items-center justify-between gap-2 rounded-xl bg-white border border-[#EDF3FD] px-2 py-1.5 hover:border-[#DCE7F7] transition text-left cursor-pointer"
    >
      <span className="min-w-0">
        <span className="block text-[10.5px] font-bold text-[#0F1B2D]">{label}</span>
        {hint && <span className="block text-[9px] text-[#5F7291] leading-snug">{hint}</span>}
      </span>
      <span className={`relative h-5 w-9 rounded-full transition shrink-0 ${checked ? 'bg-[#3B6FE0]' : 'bg-[#CBD8EA]'}`}>
        <span
          className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${
            checked ? 'left-[18px]' : 'left-0.5'
          }`}
        />
      </span>
    </button>
  )
}
