'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Copy,
  Loader2,
  Maximize2,
  Minimize2,
  MonitorUp,
  Phone,
  PhoneOff,
  Users,
  Video,
  X,
} from 'lucide-react'
import type { GroupCallData, GroupChatUser } from './group-chat-types'

interface GroupCallOverlayProps {
  user: GroupChatUser | null
  groupId: string
  groupName: string
  callId: string | null
  initialKind?: 'VOICE' | 'VIDEO'
  isAdmin?: boolean
  onClose: () => void
  onCallEnded?: () => void
  onCallChanged?: (call: GroupCallData | null) => void
}

export default function GroupCallOverlay({
  user,
  groupId,
  groupName,
  callId,
  initialKind = 'VOICE',
  isAdmin = false,
  onClose,
  onCallEnded,
  onCallChanged,
}: GroupCallOverlayProps) {
  const [call, setCall] = useState<GroupCallData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [ended, setEnded] = useState(false)
  const [iframeLoaded, setIframeLoaded] = useState(false)
  const [joined, setJoined] = useState(false)
  const [ending, setEnding] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const [copied, setCopied] = useState(false)
  const callRef = useRef<GroupCallData | null>(null)
  const closedRef = useRef(false)
  const joinedRef = useRef(false)

  const applyCall = useCallback(
    (next: GroupCallData | null) => {
      callRef.current = next
      setCall(next)
      onCallChanged?.(next)
    },
    [onCallChanged]
  )

  const joinOrStart = useCallback(async () => {
    setLoading(true)
    setError(null)
    setEnded(false)
    try {
      let res: Response
      if (callId) {
        res = await fetch('/api/groups/calls', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'join', groupId, callId }),
        })
      } else {
        res = await fetch('/api/groups/calls', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'start', groupId, kind: initialKind }),
        })
      }
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        if (res.status === 410) {
          setEnded(true)
          applyCall(null)
          return
        }
        throw new Error(data?.error || 'Could not open the call room.')
      }
      if (!data?.call) throw new Error('Call room unavailable.')
      applyCall(data.call)
      joinedRef.current = true
      setJoined(true)
    } catch (err: any) {
      setError(err?.message || 'Could not open the call room.')
    } finally {
      setLoading(false)
    }
  }, [callId, groupId, initialKind, applyCall])

  useEffect(() => {
    closedRef.current = false
    joinOrStart()
    return () => {
      closedRef.current = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Heartbeat + participant poll while the room is open
  useEffect(() => {
    if (!joined || !call?.id) return
    const currentCallId = call.id
    const beat = async () => {
      if (closedRef.current) return
      try {
        const res = await fetch('/api/groups/calls', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'heartbeat', groupId, callId: currentCallId }),
        })
        if (!res.ok) return
        const data = await res.json().catch(() => ({}))
        if (data?.active === false) {
          setEnded(true)
          applyCall(null)
          return
        }
        if (data?.call) applyCall(data.call)
      } catch {}
    }
    beat()
    const timer = setInterval(beat, 12000)
    return () => clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [joined, call?.id, groupId])

  // Poll call status for ended state / participant updates more frequently
  useEffect(() => {
    if (!joined || !call?.id) return
    const currentCallId = call.id
    const poll = async () => {
      if (closedRef.current || typeof document === 'undefined' || document.visibilityState === 'hidden') return
      try {
        const res = await fetch(
          `/api/groups/calls?action=active&groupId=${encodeURIComponent(groupId)}&callId=${encodeURIComponent(currentCallId)}`,
          { cache: 'no-store' }
        )
        if (!res.ok) return
        const data = await res.json().catch(() => ({}))
        if (data?.ended || !data?.call) {
          setEnded(true)
          applyCall(null)
          return
        }
        applyCall(data.call)
      } catch {}
    }
    const timer = setInterval(poll, 4000)
    return () => clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [joined, call?.id, groupId])

  // Release the participant slot when the overlay unmounts or tab closes
  useEffect(() => {
    const currentRef = callRef
    const handleUnload = () => {
      const c = currentRef.current
      if (c?.id && joinedRef.current) {
        try {
          navigator.sendBeacon(
            '/api/groups/calls',
            new Blob([JSON.stringify({ action: 'leave', groupId, callId: c.id })], {
              type: 'application/json',
            })
          )
        } catch {}
      }
    }
    window.addEventListener('pagehide', handleUnload)
    return () => {
      window.removeEventListener('pagehide', handleUnload)
      const c = currentRef.current
      if (c?.id && joinedRef.current) {
        joinedRef.current = false
        fetch('/api/groups/calls', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'leave', groupId, callId: c.id }),
          keepalive: true,
        }).catch(() => {})
      }
    }
  }, [groupId])

  const handleLeave = async () => {
    const current = callRef.current
    if (current?.id && joinedRef.current) {
      joinedRef.current = false
      try {
        await fetch('/api/groups/calls', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'leave', groupId, callId: current.id }),
        })
      } catch {}
    }
    onClose()
  }

  const handleEndForAll = async () => {
    const current = callRef.current
    if (!current?.id) return onClose()
    setEnding(true)
    try {
      const res = await fetch('/api/groups/calls', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'end', groupId, callId: current.id }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data?.error || 'Could not end the call.')
      joinedRef.current = false
      applyCall(null)
      onCallEnded?.()
      onClose()
    } catch (err: any) {
      setError(err?.message || 'Could not end the call.')
    } finally {
      setEnding(false)
    }
  }

  const shareLink =
    typeof window !== 'undefined' && call?.id
      ? `${window.location.origin}/?group=${encodeURIComponent(groupId)}&groupCall=${encodeURIComponent(call.id)}`
      : ''

  const copyLink = async () => {
    if (!shareLink) return
    try {
      await navigator.clipboard.writeText(shareLink)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {}
  }

  const displayName = (user?.fullName || user?.email || 'Mapstar member').trim()
  const isVideo = (call?.kind || initialKind) === 'VIDEO'
  const isHost = call ? call.createdById === user?.id : false
  const canEnd = isHost || isAdmin

  const jitsiSrc = call
    ? `${call.roomUrl}#userInfo.displayName=${encodeURIComponent(
        JSON.stringify(displayName)
      )}&config.prejoinPageEnabled=false&config.disableDeepLinking=true&config.startWithAudioMuted=false&config.startWithVideoMuted=${
        isVideo ? 'false' : 'true'
      }&interfaceConfig.SHOW_JITSI_WATERMARK=false&interfaceConfig.MOBILE_APP_PROMO=false`
    : ''

  const overlay = (
    <div className={`${fullscreen ? 'fixed inset-0 z-[130]' : 'absolute inset-0 z-[95]'} flex flex-col bg-[#0B1220] text-white`}>
      {/* Top bar */}
      <div className="shrink-0 flex items-center justify-between gap-2 px-3 sm:px-4 py-2.5 bg-[#0F1B2D] border-b border-white/10">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-[#3B6FE0] to-[#2A54BF] flex items-center justify-center shrink-0">
            {isVideo ? <Video className="h-4 w-4" /> : <Phone className="h-4 w-4" />}
          </div>
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-bold truncate">{groupName} · Group {isVideo ? 'Video' : 'Voice'} Call</div>
            <div className="text-[10px] sm:text-[11px] text-white/60 flex items-center gap-2">
              <span className="inline-flex items-center gap-1">
                <Users className="h-3 w-3" />
                {call ? `${call.participantCount} in room` : joiningOrLoadingLabel(loading)}
              </span>
              {call && <span className="hidden sm:inline">Room: {call.roomName}</span>}
              {call && (
                <span className="inline-flex items-center gap-1 text-emerald-300">
                  <MonitorUp className="h-3 w-3" /> Screen share inside call menu
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {call && (
            <button
              type="button"
              onClick={copyLink}
              title="Copy call link"
              className="h-8 px-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-[11px] font-semibold flex items-center gap-1.5 transition cursor-pointer"
            >
              <Copy className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{copied ? 'Copied!' : 'Copy link'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setFullscreen((v) => !v)}
            title={fullscreen ? 'Exit full screen' : 'Full screen'}
            className="h-8 w-8 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center transition cursor-pointer"
          >
            {fullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* Participant chips */}
      {call && call.participants.length > 0 && (
        <div className="shrink-0 flex gap-1.5 px-3 py-1.5 overflow-x-auto bg-[#0F1B2D]/70 border-b border-white/5">
          {call.participants.map((p) => (
            <span
              key={p.userId}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/10 pl-1 pr-2.5 py-0.5 text-[10px] font-medium whitespace-nowrap"
            >
              <span className="h-4 w-4 rounded-full bg-[#3B6FE0] text-white text-[8px] font-bold flex items-center justify-center">
                {p.name.slice(0, 1).toUpperCase()}
              </span>
              {p.name.split(' ')[0]}
              {p.userId === user?.id ? ' (you)' : ''}
            </span>
          ))}
        </div>
      )}

      {/* Main area */}
      <div className="relative flex-1 min-h-0">
        {loading && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-white/80">
            <Loader2 className="h-8 w-8 animate-spin text-[#C9A227]" />
            <p className="text-xs font-medium">Opening secure call room…</p>
          </div>
        )}

        {!loading && error && !call && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
            <div className="h-14 w-14 rounded-2xl bg-rose-500/20 flex items-center justify-center">
              <PhoneOff className="h-6 w-6 text-rose-300" />
            </div>
            <p className="text-sm font-bold">Call unavailable</p>
            <p className="text-xs text-white/65 max-w-sm">{error}</p>
            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={joinOrStart}
                className="h-9 px-4 rounded-xl bg-[#3B6FE0] hover:bg-[#2A54BF] text-xs font-bold transition cursor-pointer"
              >
                Try again
              </button>
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-4 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold transition cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}

        {!loading && ended && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
            <div className="h-14 w-14 rounded-2xl bg-white/10 flex items-center justify-center">
              <PhoneOff className="h-6 w-6 text-white/70" />
            </div>
            <p className="text-sm font-bold">This call has ended</p>
            <p className="text-xs text-white/65 max-w-sm">
              The call in {groupName} is no longer active. You can start a new call from the group chat.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-2 h-9 px-4 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold transition cursor-pointer"
            >
              Back to chat
            </button>
          </div>
        )}

        {call && (
          <>
            <iframe
              key={call.id}
              src={jitsiSrc}
              title={`${groupName} ${isVideo ? 'video' : 'voice'} call`}
              allow="camera; microphone; fullscreen; display-capture; autoplay; clipboard-write; speaker-selection"
              allowFullScreen
              onLoad={() => setIframeLoaded(true)}
              className="absolute inset-0 h-full w-full border-0 bg-black"
            />
            {!iframeLoaded && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#0B1220]">
                <div className="flex flex-col items-center gap-2 text-white/75">
                  <Loader2 className="h-7 w-7 animate-spin text-[#C9A227]" />
                  <p className="text-xs font-medium">Connecting to the call room…</p>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Bottom bar */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-2.5 bg-[#0F1B2D] border-t border-white/10">
        <div className="text-[10px] text-white/55 leading-snug max-w-[52%]">
          {call
            ? `Share link lets group members join instantly. Camera, mic and screen share are handled by the secure Jitsi room.`
            : 'Starting call room…'}
          {error && call && <span className="block text-rose-300">{error}</span>}
        </div>
        <div className="flex items-center gap-2">
          {call && canEnd && (
            <button
              type="button"
              disabled={ending}
              onClick={handleEndForAll}
              className="h-9 px-3 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
            >
              {ending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PhoneOff className="h-3.5 w-3.5" />}
              End for all
            </button>
          )}
          <button
            type="button"
            onClick={handleLeave}
            className={`h-9 px-4 rounded-xl text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
              call && canEnd ? 'bg-white/10 hover:bg-white/20' : 'bg-rose-600 hover:bg-rose-500'
            }`}
          >
            {call && canEnd ? <X className="h-3.5 w-3.5" /> : <PhoneOff className="h-3.5 w-3.5" />}
            {call && canEnd ? 'Leave' : 'Leave call'}
          </button>
        </div>
      </div>

    </div>
  )

  // Fullscreen uses position:fixed; portal to body so it is not trapped by
  // transformed/translated ancestors (e.g. the Socials sliding carousel).
  if (fullscreen && typeof document !== 'undefined') {
    return createPortal(overlay, document.body)
  }
  return overlay
}

function joiningOrLoadingLabel(loading: boolean) {
  return loading ? 'Opening room…' : 'Connecting…'
}
