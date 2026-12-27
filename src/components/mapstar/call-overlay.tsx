'use client'

import React, { useState, useEffect, useRef, useCallback } from 'react'
import {
  Phone,
  PhoneOff,
  Mic,
  MicOff,
  Volume2,
  Video,
  VideoOff,
  Camera,
  Minimize2,
  Maximize2,
  AudioLines,
  Download,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { ringbackPlayer, incomingRingPlayer, primeAudioContext } from '@/lib/notifications'
import { consumePendingNativeCall, reportOutgoingCallNative, endNativeCall, stopNativeRinging } from '@/lib/native-calls'
import {
  broadcastCallEvent,
  callSignalTopic,
  subscribeCallTopic,
  userIncomingCallTopic,
} from '@/lib/call-realtime'
import { AuthedUser } from '@/components/mapstar/login-signup-dialog'

export interface CallTarget {
  calleeId: string
  calleeName: string
  channelId: string
  calleeRole?: string
  video?: boolean
}

// Helper to serialize WebRTC objects (RTCSessionDescription & RTCIceCandidate) safely to plain JSON
function serializeSessionDescription(desc: RTCSessionDescriptionInit | RTCSessionDescription | null | undefined) {
  if (!desc) return null
  return {
    type: desc.type,
    sdp: desc.sdp,
  }
}

function serializeCandidate(cand: RTCIceCandidateInit | RTCIceCandidate | null | undefined) {
  if (!cand) return null
  return {
    candidate: cand.candidate,
    sdpMid: cand.sdpMid,
    sdpMLineIndex: cand.sdpMLineIndex,
    usernameFragment: cand.usernameFragment,
  }
}

interface CallOverlayProps {
  user: AuthedUser | null
  activeCallTarget: CallTarget | null
  onCallClosed: () => void
}

export type CallState =
  | 'IDLE'
  | 'OUTGOING_CALLING'
  | 'INCOMING_RINGING'
  | 'CONNECTING'
  | 'CONNECTED'
  | 'ENDED'
  | 'REJECTED'
  | 'BUSY'

const STUN_URLS = [
  'stun:stun.l.google.com:19302',
  'stun:stun1.l.google.com:19302',
  'stun:stun.cloudflare.com:3478',
]

let cachedIceConfig: RTCConfiguration | null = null
let cachedIceConfigAt = 0
// Short cache: TURN credentials are ephemeral (speed-test creds especially);
// a long-open app handing out expired relay credentials fails ICE on new
// calls. 60s effectively refetches per call while still coalescing bursts.
const ICE_CONFIG_TTL_MS = 60 * 1000

/**
 * A mobile network can leave a signaling request hanging indefinitely. Without
 * a timeout the poll lock (or the outgoing-call setup) never clears, which makes
 * the whole call system look broken until the page is reloaded.
 */
async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs = 12000
): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(input, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Builds the ICE configuration.
 *
 * STUN alone is enough on most home/office networks, but calls between two
 * mobile carriers (symmetric NAT) need a TURN relay. TURN credentials are
 * fetched from /api/turn-credentials so they can be configured on the server
 * (TURN_URLS / TURN_USERNAME / TURN_CREDENTIAL or TURN_CREDENTIALS_URL)
 * without shipping secrets in the client bundle.
 */
async function resolveIceConfig(): Promise<RTCConfiguration> {
  if (cachedIceConfig && Date.now() - cachedIceConfigAt < ICE_CONFIG_TTL_MS) {
    return cachedIceConfig
  }

  const iceServers: RTCIceServer[] = [{ urls: STUN_URLS }]

  // Optional build-time public config (handy for local development).
  const envUrls = (process.env.NEXT_PUBLIC_TURN_URLS || '')
    .split(',')
    .map((url) => url.trim())
    .filter(Boolean)
  const envUser = process.env.NEXT_PUBLIC_TURN_USERNAME || ''
  const envCred = process.env.NEXT_PUBLIC_TURN_CREDENTIAL || ''
  if (envUrls.length > 0 && envUser && envCred) {
    iceServers.push({ urls: envUrls, username: envUser, credential: envCred })
  }

  try {
    const res = await fetch('/api/turn-credentials', { cache: 'no-store' })
    if (res.ok) {
      const data = await res.json()
      const list = Array.isArray(data) ? data : Array.isArray(data?.iceServers) ? data.iceServers : []
      for (const server of list) {
        if (server && server.urls) {
          iceServers.push({
            urls: server.urls,
            username: server.username,
            credential: server.credential,
          })
        }
      }
    }
  } catch {
    // TURN is optional — STUN still works on most networks.
  }

  // Only cache once a relay is present; if the TURN lookup failed transiently
  // we want the next call to retry instead of being stuck on STUN for the
  // lifetime of the page.
  const config: RTCConfiguration = { iceServers, iceCandidatePoolSize: 4 }
  if (iceServers.length > 1) {
    cachedIceConfig = config
    cachedIceConfigAt = Date.now()
  }
  return config
}

export default function CallOverlay({ user, activeCallTarget, onCallClosed }: CallOverlayProps) {
  const [callState, setCallState] = useState<CallState>('IDLE')
  const [callId, setCallId] = useState<string | null>(null)
  const [peerName, setPeerName] = useState<string>('')
  const [peerRole, setPeerRole] = useState<string>('MEMBER')
  const [duration, setDuration] = useState<number>(0)
  const [micMuted, setMicMuted] = useState<boolean>(false)
  const [speakerOn, setSpeakerOn] = useState<boolean>(false)
  const [isVideoCall, setIsVideoCall] = useState<boolean>(false)
  const [localHasVideo, setLocalHasVideo] = useState<boolean>(false)
  const [remoteHasVideo, setRemoteHasVideo] = useState<boolean>(false)
  const [cameraMuted, setCameraMuted] = useState<boolean>(false)
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user')
  const [incomingCallData, setIncomingCallData] = useState<any>(null)

  // Optional call summarization (records the call locally; summary shown when stopped/ended)
  const [callRecording, setCallRecording] = useState<boolean>(false)
  const [recordingStarting, setRecordingStarting] = useState<boolean>(false)
  const [callSummary, setCallSummary] = useState<{
    peerName: string
    peerRole: string
    kind: 'voice' | 'video'
    duration: number
    startedAt: string
    endedAt: string
    recordingUrl: string | null
    recordingSize: number
  } | null>(null)

  const peerConnRef = useRef<RTCPeerConnection | null>(null)
  const callIdRef = useRef<string | null>(null)
  const localStreamRef = useRef<MediaStream | null>(null)
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null)
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null)
  const localVideoRef = useRef<HTMLVideoElement | null>(null)
  const remoteStreamRef = useRef<MediaStream | null>(null)
  const callRoleRef = useRef<'caller' | 'callee'>('caller')
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const recordingStreamRef = useRef<MediaStream | null>(null)
  const recordingAudioCtxRef = useRef<AudioContext | null>(null)
  const recordingSourcesRef = useRef<AudioNode[]>([])
  const recordingChunksRef = useRef<Blob[]>([])
  const recordingStartedAtRef = useRef<number>(0)
  const recordingKeepSummaryRef = useRef<boolean>(true)
  const recordingStopRequestedRef = useRef<boolean>(false)
  const restartAttemptsRef = useRef<number>(0)
  const timerRef = useRef<any>(null)
  const pollTimerRef = useRef<any>(null)
  const pollInFlightRef = useRef<boolean>(false)
  const incomingPollTimerRef = useRef<any>(null)
  const lastSignalTimestampRef = useRef<number>(0)
  const processedSignalKeysRef = useRef<Set<string>>(new Set())
  const connectTimeoutRef = useRef<any>(null)
  const disconnectTimerRef = useRef<any>(null)
  const durationRef = useRef<number>(0)
  const activeUserIdRef = useRef<string | undefined>(undefined)
  const isEndingRef = useRef<boolean>(false)
  const candidateQueueRef = useRef<any[]>([])
  const emptyIncomingCountRef = useRef<number>(0)
  const callStateRef = useRef<CallState>(callState)

  useEffect(() => {
    callStateRef.current = callState
  }, [callState])

  // Attach the local camera preview once the video surface mounts.
  useEffect(() => {
    if (isVideoCall && !cameraMuted && localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current
      localVideoRef.current.play().catch(() => {})
    }
  }, [isVideoCall, localHasVideo, remoteHasVideo, cameraMuted, callState])

  // Attach the remote video stream once the remote video surface mounts.
  useEffect(() => {
    if (isVideoCall && remoteVideoRef.current && remoteStreamRef.current) {
      if (remoteVideoRef.current.srcObject !== remoteStreamRef.current) {
        remoteVideoRef.current.srcObject = remoteStreamRef.current
      }
      remoteVideoRef.current.play().catch(() => {})
    }
  }, [isVideoCall, remoteHasVideo, localHasVideo, callState])

  useEffect(() => {
    callIdRef.current = callId
  }, [callId])

  // Flush queued ICE candidates after remote description is set
  const flushCandidateQueue = useCallback(async (pc: RTCPeerConnection) => {
    while (candidateQueueRef.current.length > 0) {
      const candidatePayload = candidateQueueRef.current.shift()
      if (candidatePayload) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidatePayload))
        } catch (e) {
          console.warn('[WebRTC flush candidate error]', e)
        }
      }
    }
  }, [])

  // --------------------------------------------------------------------------
  // Clean up WebRTC peer connection and streams
  // --------------------------------------------------------------------------
  const [isMinimized, setIsMinimized] = useState(false)
  const [outgoingRinging, setOutgoingRinging] = useState(false)
  const turnUsageRef = useRef({ sent: 0, received: 0 })

  const teardownRecordingAudio = useCallback(() => {
    recordingSourcesRef.current.forEach((source) => {
      try { source.disconnect() } catch {}
    })
    recordingSourcesRef.current = []
    const ctx = recordingAudioCtxRef.current
    recordingAudioCtxRef.current = null
    if (ctx) {
      try { ctx.close() } catch {}
    }
    recordingStreamRef.current = null
  }, [])

  const stopCallRecording = useCallback((keepSummary = true) => {
    const recorder = mediaRecorderRef.current
    if (!recorder || recorder.state === 'inactive' || recordingStopRequestedRef.current) return
    recordingStopRequestedRef.current = true
    recordingKeepSummaryRef.current = keepSummary
    try {
      recorder.stop()
    } catch {
      mediaRecorderRef.current = null
      recordingChunksRef.current = []
      recordingStopRequestedRef.current = false
      setCallRecording(false)
      setRecordingStarting(false)
      teardownRecordingAudio()
    }
  }, [teardownRecordingAudio])

  const cleanupCall = useCallback(() => {
    stopCallRecording(false)
    ringbackPlayer.stop()
    incomingRingPlayer.stop()
    setIsMinimized(false)
    setOutgoingRinging(false)
    setSpeakerOn(false)
    setMicMuted(false)
    setLocalHasVideo(false)
    setRemoteHasVideo(false)
    setCameraMuted(false)
    remoteStreamRef.current = null
    const audioEl = remoteAudioRef.current as (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }) | null
    if (audioEl && typeof audioEl.setSinkId === 'function') {
      audioEl.setSinkId('').catch(() => {})
    }
    candidateQueueRef.current = []
    processedSignalKeysRef.current.clear()

    if (connectTimeoutRef.current) {
      clearTimeout(connectTimeoutRef.current)
      connectTimeoutRef.current = null
    }

    if (disconnectTimerRef.current) {
      clearTimeout(disconnectTimerRef.current)
      disconnectTimerRef.current = null
    }

    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current)
      pollTimerRef.current = null
    }

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop())
      localStreamRef.current = null
    }

    if (peerConnRef.current) {
      peerConnRef.current.close()
      peerConnRef.current = null
    }

    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = null
    }
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = null
    }
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = null
    }

    lastSignalTimestampRef.current = 0
    turnUsageRef.current = { sent: 0, received: 0 }
    restartAttemptsRef.current = 0
  }, [stopCallRecording])

  // Relayed-bandwidth reporting: delta of getStats relay-pair bytes since
  // the last report, so Star Power can track TURN usage against checkpoints.
  const reportTurnUsage = useCallback(async () => {
    const pc = peerConnRef.current
    const cid = callIdRef.current
    if (!pc || !cid) return
    try {
      const stats = await pc.getStats()
      let selectedPairId: string | null = null
      stats.forEach((r: any) => {
        if (r.type === 'candidate-pair' && (r.nominated || r.selected)) selectedPairId = r.id
      })
      let sent = 0
      let received = 0
      let relayUsed = false
      stats.forEach((r: any) => {
        if (r.type !== 'candidate-pair') return
        if (selectedPairId && r.id !== selectedPairId) return
        const local: any = r.localCandidateId ? stats.get(r.localCandidateId) : null
        const remote: any = r.remoteCandidateId ? stats.get(r.remoteCandidateId) : null
        if (local?.candidateType === 'relay' || remote?.candidateType === 'relay') {
          relayUsed = true
          sent += r.bytesSent || 0
          received += r.bytesReceived || 0
        }
      })
      if (!relayUsed) {
        // Direct (non-relay) call: still heartbeat every report so the
        // server can tell a live direct call apart from an orphaned
        // CONNECTED record (stale-call expiry in the busy check).
        await fetch('/api/call', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'turn-usage', callId: cid, bytesSent: 0, bytesReceived: 0, heartbeat: true }),
        }).catch(() => {})
        return
      }
      const dSent = Math.max(0, sent - turnUsageRef.current.sent)
      const dReceived = Math.max(0, received - turnUsageRef.current.received)
      turnUsageRef.current = { sent, received }
      if (dSent + dReceived <= 0) return
      await fetch('/api/call', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'turn-usage', callId: cid, bytesSent: dSent, bytesReceived: dReceived }),
      }).catch(() => {})
    } catch {}
  }, [])

  // Periodic TURN usage reporting while connected
  useEffect(() => {
    if (callState !== 'CONNECTED') return
    const t = setInterval(() => {
      reportTurnUsage().catch(() => {})
    }, 15000)
    return () => clearInterval(t)
  }, [callState, reportTurnUsage])

  // --------------------------------------------------------------------------
  // End active call
  // --------------------------------------------------------------------------
  const handleEndCall = useCallback(
    async (triggerApi = true) => {
      if (isEndingRef.current) return
      isEndingRef.current = true

      // Finish an active call summarization recording before the call is torn down
      stopCallRecording(true)

      await reportTurnUsage().catch(() => {})
      setCallState('ENDED')
      cleanupCall()

      // Use the ref as well as the state value: handleEndCall can fire from a
      // stale closure (for example when the microphone request fails right
      // after setCallId), which used to leave the other peer ringing.
      const activeCallId = callIdRef.current || callId
      if (triggerApi && activeCallId) {
        // Fire-and-forget: a slow or dropped network must never leave the call
        // overlay stuck on "Call Ended" (and must still release the next call).
        fetch('/api/call', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'end',
            callId: activeCallId,
            userId: activeUserIdRef.current || user?.id,
            duration: durationRef.current,
          }),
        }).catch(() => {})
        endNativeCall(activeCallId)
      }

      setTimeout(() => {
        setCallState('IDLE')
        callIdRef.current = null
        setCallId(null)
        setIncomingCallData(null)
        setDuration(0)
        isEndingRef.current = false
        onCallClosed()
      }, 1500)
    },
    [callId, user, stopCallRecording, cleanupCall, onCallClosed]
  )

  // Give ICE up to 45 seconds to connect before surfacing a real error instead
  // of leaving the user staring at a "Connecting…" card forever. The check is
  // based on the actual peer connection (not the cosmetic call status), because
  // the server marks a call CONNECTED as soon as it is accepted — before media
  // has necessarily started flowing.
  const armConnectTimeout = useCallback(() => {
    if (connectTimeoutRef.current) clearTimeout(connectTimeoutRef.current)
    connectTimeoutRef.current = setTimeout(() => {
      const pc = peerConnRef.current
      if (!pc) return
      const mediaConnected =
        pc.connectionState === 'connected' ||
        pc.iceConnectionState === 'connected' ||
        pc.iceConnectionState === 'completed'
      if (mediaConnected) return
      toast.error(
        'Could not connect the call. Check both devices are online, then try again.'
      )
      handleEndCall(true)
    }, 45000)
  }, [handleEndCall])

  // --------------------------------------------------------------------------
  // Reject incoming call
  // --------------------------------------------------------------------------
  const handleRejectCall = useCallback(async () => {
    incomingRingPlayer.stop()
    stopNativeRinging()
    setCallState('REJECTED')
    cleanupCall()

    const targetId = incomingCallData?.callId || callId
    if (targetId) {
      try {
        await fetch('/api/call', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'reject',
            callId: targetId,
            userId: activeUserIdRef.current || user?.id,
          }),
        })
      } catch {}
    }

    setTimeout(() => {
      setCallState('IDLE')
      setCallId(null)
      setIncomingCallData(null)
      onCallClosed()
    }, 1200)
  }, [incomingCallData, callId, user, cleanupCall, onCallClosed])

  // --------------------------------------------------------------------------
  // Local media stream (requested before any network await)
  // --------------------------------------------------------------------------
  const ensureLocalStream = useCallback(async (wantVideo = false): Promise<MediaStream> => {
    const existing = localStreamRef.current
    if (existing && existing.getAudioTracks().some((track) => track.readyState === 'live')) {
      if (wantVideo && !existing.getVideoTracks().some((track) => track.readyState === 'live')) {
        try {
          const videoStream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
          })
          videoStream.getVideoTracks().forEach((track) => existing.addTrack(track))
        } catch (err: any) {
          if (err?.name === 'NotFoundError' || err?.name === 'OverconstrainedError') {
            setIsVideoCall(false)
            toast.info('No camera available — continuing with voice only.')
            return existing
          }
          throw err
        }
      }
      return existing
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      toast.error('Voice calling is not supported in this browser environment.')
      throw new Error('getUserMedia not supported')
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: wantVideo
          ? { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }
          : false,
      })
      localStreamRef.current = stream
      return stream
    } catch (err: any) {
      console.warn('[WebRTC getUserMedia error]', err)
      // No usable camera (desktop without webcam, constraints too strict):
      // degrade to a voice-only call instead of failing the setup.
      if (wantVideo && (err?.name === 'NotFoundError' || err?.name === 'OverconstrainedError')) {
        try {
          const audioStream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          })
          localStreamRef.current = audioStream
          setIsVideoCall(false)
          toast.info('No camera available — continuing with voice only.')
          return audioStream
        } catch {
          // fall through to the permission error below
        }
      }
      toast.error(
        wantVideo
          ? 'Microphone and camera permission required for calls. Please grant them in Settings or your browser.'
          : 'Microphone permission required for calls. Please grant microphone access in Settings or your browser.'
      )
      throw err
    }
  }, [])

  // --------------------------------------------------------------------------
  // Setup RTCPeerConnection and audio
  // --------------------------------------------------------------------------
  const setupPeerConnection = useCallback(
    async (activeId: string, wantVideo = false): Promise<RTCPeerConnection> => {
      // 1. Get local media FIRST. This runs synchronously from the user's
      //    click/keypress, which iOS Safari requires for getUserMedia.
      let stream: MediaStream
      try {
        stream = await ensureLocalStream(wantVideo)
      } catch (err) {
        // Do NOT end the call here: on a notification-tap auto-answer the mic
        // prompt may be unavailable (no gesture), and ending server-side made
        // answering look like declining to the caller. The caller decides:
        // accept-path falls back to ringing, outgoing path ends explicitly.
        throw err
      }
      setLocalHasVideo(stream.getVideoTracks().some((track) => track.readyState === 'live'))
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream
        localVideoRef.current.play().catch(() => {})
      }

      // 2. Create the peer connection with STUN plus any configured TURN relay.
      const pc = new RTCPeerConnection(await resolveIceConfig())
      peerConnRef.current = pc

      stream.getTracks().forEach((track) => {
        track.enabled = true  // Ensure audio track is enabled (not muted)
        pc.addTrack(track, stream)
      })

      // 3. Handle remote audio/video tracks (supports both stream and track events)
      // Robust autoplay handling: prime audio on user gesture, retry on block
      pc.ontrack = (event) => {
        const audioEl = remoteAudioRef.current
        let videoEl = remoteVideoRef.current
        if (!audioEl && !videoEl && event.track.kind === 'audio') {
          // Audio element is always mounted, but guard against a transient null.
          return
        }

        // Keep every remote track in one combined stream so audio and video
        // that arrive in separate track events still play together.
        let remoteStream = remoteStreamRef.current
        if (!remoteStream) {
          remoteStream = new MediaStream()
          remoteStreamRef.current = remoteStream
        }
        if (!remoteStream.getTracks().includes(event.track)) {
          remoteStream.addTrack(event.track)
        }

        if (audioEl) {
          if (audioEl.srcObject !== remoteStream) audioEl.srcObject = remoteStream
        }
        if (event.track.kind === 'video') {
          setRemoteHasVideo(true)
          setIsVideoCall(true)
          // The video surface mounts after state updates for voice-to-video
          // upgrades; use the ref if it is already there, otherwise the
          // attach effect below handles it once React renders.
          videoEl = remoteVideoRef.current
          if (videoEl) {
            if (videoEl.srcObject !== remoteStream) videoEl.srcObject = remoteStream
            videoEl.play().catch(() => {})
          }
        }
        if (!audioEl) return

        // Ensure the element is unmuted at full volume
        audioEl.muted = false
        audioEl.volume = 1.0

        // Attempt playback — may succeed because we pre-primed during user gesture
        const playPromise = audioEl.play()
        if (playPromise !== undefined) {
          playPromise.catch((e) => {
            console.warn('[Remote Audio play blocked, will retry on user interaction]', e)
            // If autoplay was blocked despite priming, retry on the next user touch/click
            const unlock = () => {
              audioEl.play().catch(() => {})
              window.removeEventListener('click', unlock)
              window.removeEventListener('touchstart', unlock)
            }
            window.addEventListener('click', unlock)
            window.addEventListener('touchstart', unlock)
          })
        }
      }

      // 3. Handle ICE Candidates
      pc.onicecandidate = (event) => {
        if (event.candidate) {
          fetch('/api/call', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'signal',
              callId: activeId,
              type: 'candidate',
              payload: serializeCandidate(event.candidate),
              userId: activeUserIdRef.current || user?.id,
            }),
          }).catch(() => {})
        }
      }

      const markConnected = () => {
        ringbackPlayer.stop()
        incomingRingPlayer.stop()
        restartAttemptsRef.current = 0
        if (connectTimeoutRef.current) {
          clearTimeout(connectTimeoutRef.current)
          connectTimeoutRef.current = null
        }
        if (disconnectTimerRef.current) {
          clearTimeout(disconnectTimerRef.current)
          disconnectTimerRef.current = null
        }
        setCallState('CONNECTED')
        // Double-ensure remote audio is playing when WebRTC media connection is established
        if (remoteAudioRef.current && remoteAudioRef.current.srcObject) {
          remoteAudioRef.current.muted = false
          remoteAudioRef.current.volume = 1.0
          remoteAudioRef.current.play().catch(() => {})
        }
      }

      // ICE can report a brief "disconnected" during a network handoff (Wi-Fi
      // to mobile data). Give it a few seconds to recover before hanging up.
      const scheduleDisconnectCheck = () => {
        if (disconnectTimerRef.current) return
        disconnectTimerRef.current = setTimeout(() => {
          disconnectTimerRef.current = null
          const connectionState = pc.connectionState
          const iceState = pc.iceConnectionState
          const recovered =
            connectionState === 'connected' ||
            iceState === 'connected' ||
            iceState === 'completed'
          if (recovered) return

          const stillDown =
            connectionState === 'disconnected' ||
            connectionState === 'failed' ||
            connectionState === 'closed' ||
            iceState === 'disconnected' ||
            iceState === 'failed' ||
            iceState === 'closed'

          if (
            stillDown &&
            (callStateRef.current === 'CONNECTED' ||
              callStateRef.current === 'CONNECTING' ||
              callStateRef.current === 'OUTGOING_CALLING')
          ) {
            // Recovery first: ICE restart renegotiation (up to 3 attempts)
            // for network handovers / transient relay failures, hang up last.
            if (restartAttemptsRef.current < 3) {
              restartAttemptsRef.current += 1
              try {
                pc.restartIce()
                pc.createOffer({ iceRestart: true })
                  .then((offer) => pc.setLocalDescription(offer))
                  .then(() =>
                    fetch('/api/call', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        action: 'signal',
                        callId: activeId,
                        type: 'offer',
                        payload: serializeSessionDescription(pc.localDescription),
                        userId: activeUserIdRef.current || user?.id,
                      }),
                    }).catch(() => {})
                  )
                  .catch(() => handleEndCall(true))
              } catch {
                handleEndCall(true)
              }
            } else {
              // ICE recovery exhausted: hang up FOR REAL (notify server so
              // the peer ends too — a local-only end leaves the other side
              // showing a phantom connected call and poisons busy checks).
              handleEndCall(true)
            }
          }
        }, 6000)
      }

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          markConnected()
        } else if (pc.connectionState === 'disconnected') {
          scheduleDisconnectCheck()
        } else if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          scheduleDisconnectCheck()
        }
      }

      pc.oniceconnectionstatechange = () => {
        if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
          markConnected()
        } else if (pc.iceConnectionState === 'disconnected') {
          scheduleDisconnectCheck()
        } else if (pc.iceConnectionState === 'failed' || pc.iceConnectionState === 'closed') {
          scheduleDisconnectCheck()
        }
      }

      return pc
    },
    [ensureLocalStream, handleEndCall]
  )

  // --------------------------------------------------------------------------
  // Start outgoing call
  // --------------------------------------------------------------------------
  const startOutgoingCall = useCallback(
    async (target: CallTarget) => {
      let activeUser = user
      if (!activeUser && typeof window !== 'undefined') {
        try {
          const cached = localStorage.getItem('mapstar_user')
          if (cached) activeUser = JSON.parse(cached)
        } catch {}
      }

      if (!activeUser) {
        toast.info('Please sign in to make voice calls.')
        onCallClosed()
        return
      }

      // Remember the id used for signaling even if the component prop is stale.
      activeUserIdRef.current = activeUser.id
      callRoleRef.current = 'caller'

      try {
        setCallState('OUTGOING_CALLING')
        setOutgoingRinging(false)
        setPeerName(target.calleeName)
        setPeerRole(target.calleeRole || 'USER')
        setIsVideoCall(Boolean(target.video))
        ringbackPlayer.start()

        // *** AUTOPLAY UNLOCK: Prime the remote audio element synchronously during
        // this user-initiated click so the browser marks it as gesture-activated.
        // When ontrack fires later (asynchronously), play() will succeed. ***
        primeAudioContext()
        if (remoteAudioRef.current) {
          remoteAudioRef.current.muted = false
          remoteAudioRef.current.volume = 1.0
          remoteAudioRef.current.play().catch(() => {})
        }

        // 1. Request the microphone before any network await so the permission
        //    prompt is still tied to the user's gesture (required on Safari).
        await ensureLocalStream(Boolean(target.video))

        // 2. Initiate call on backend
        const res = await fetchWithTimeout('/api/call', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'initiate',
            calleeId: target.calleeId,
            calleeName: target.calleeName,
            channelId: target.channelId,
            userId: activeUser.id,
            userName: activeUser.fullName || activeUser.email,
            userEmail: activeUser.email,
            userRole: activeUser.role,
            video: Boolean(target.video),
          }),
        })

        const data = await res.json()
        if (!res.ok || !data.callId) {
          ringbackPlayer.stop()
          if (data.status === 'BUSY') {
            setCallState('BUSY')
            toast.error(data.error || 'User is busy on another call.')
          } else {
            setCallState('ENDED')
            toast.error(data.error || 'Could not initiate voice call.')
          }
          setTimeout(() => {
            setCallState('IDLE')
            onCallClosed()
          }, 2000)
          return
        }

        const activeId = data.callId
        callIdRef.current = activeId
        isEndingRef.current = false
        setCallId(activeId)
        reportOutgoingCallNative(activeId, Boolean(target.video))

        // 3. Setup WebRTC PeerConnection
        const pc = await setupPeerConnection(activeId, Boolean(target.video))

        // 4. Create SDP Offer (explicitly request inbound audio/video)
        const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: Boolean(target.video) })
        await pc.setLocalDescription(offer)

        // The watchdog starts before the offer is uploaded so a hung upload
        // still ends the call cleanly instead of ringing forever.
        armConnectTimeout()

        // 5. Send SDP Offer
        await fetchWithTimeout('/api/call', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'signal',
            callId: activeId,
            type: 'offer',
            payload: serializeSessionDescription(offer),
            userId: activeUser.id,
          }),
        })
        // Offer is with the server — the callee's device is now ringing.
        setOutgoingRinging(true)
      } catch (err: any) {
        ringbackPlayer.stop()
        // The call was already initiated server-side before setup: tell the
        // callee it ended now instead of leaving them ringing to timeout.
        const cid = callIdRef.current
        if (cid) {
          fetch('/api/call', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'end', callId: cid, duration: 0 }),
          }).catch(() => {})
        }
        cleanupCall()
        setCallState('ENDED')
        if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
          toast.error(
            'Permission denied — allow microphone/camera in Settings → Device Access & Hardware Controls (Enable Voice & Video Calls), then try again.'
          )
        } else {
          toast.error('Call setup failed: ' + (err.message || 'Error'))
        }
        setTimeout(() => {
          setCallState('IDLE')
          setCallId(null)
          setIncomingCallData(null)
          onCallClosed()
        }, 1500)
      }
    },
    [user, ensureLocalStream, setupPeerConnection, onCallClosed, armConnectTimeout, cleanupCall]
  )

  // --------------------------------------------------------------------------
  // Apply one signaling message (offer / answer / candidate / end)
  // --------------------------------------------------------------------------
  const processSignal = useCallback(
    async (signal: any, pc: RTCPeerConnection | null, activeId: string) => {
      if (!signal || !signal.type) return

      if (typeof signal.timestamp === 'number') {
        lastSignalTimestampRef.current = Math.max(lastSignalTimestampRef.current, signal.timestamp)
      }

      const key = String(
        signal.id ||
          signal.signalId ||
          `${signal.senderId || ''}:${signal.type}:${signal.timestamp || 0}`
      )
      if (processedSignalKeysRef.current.has(key)) return

      if (signal.type === 'end') {
        processedSignalKeysRef.current.add(key)
        if (callStateRef.current !== 'ENDED' && callStateRef.current !== 'IDLE') {
          handleEndCall(false)
        }
        return
      }

      // While the callee is still ringing there is no peer connection yet.
      // Leave the signal unprocessed so it is fetched again after Accept.
      if (!pc) return

      try {
        if (signal.type === 'offer') {
          if (pc.signalingState === 'have-local-offer') {
            if (callRoleRef.current === 'caller') {
              // Glare (both sides renegotiating at once): the caller is
              // impolite and keeps its own offer; the callee will roll back
              // and answer this one. Mark the remote offer handled so it is
              // not retried on every poll.
              processedSignalKeysRef.current.add(key)
              return
            }
            // Polite callee: roll back its colliding offer and answer theirs.
            await pc.setLocalDescription({ type: 'rollback' })
          } else if (pc.signalingState !== 'stable' && pc.signalingState !== 'have-remote-offer') {
            return
          }
          await pc.setRemoteDescription(new RTCSessionDescription(signal.payload))
          await flushCandidateQueue(pc)
          const answer = await pc.createAnswer()
          await pc.setLocalDescription(answer)
          await fetch('/api/call', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'signal',
              callId: activeId,
              type: 'answer',
              payload: serializeSessionDescription(answer),
              userId: activeUserIdRef.current || user?.id,
            }),
          })
          processedSignalKeysRef.current.add(key)
          ringbackPlayer.stop()
          incomingRingPlayer.stop()
          setCallState('CONNECTED')
        } else if (signal.type === 'answer') {
          if (pc.signalingState !== 'have-local-offer') {
            // Already applied (or not applicable); remember it so the same SDP
            // is not retried on every poll.
            processedSignalKeysRef.current.add(key)
            return
          }
          await pc.setRemoteDescription(new RTCSessionDescription(signal.payload))
          await flushCandidateQueue(pc)
          processedSignalKeysRef.current.add(key)
          ringbackPlayer.stop()
          setCallState('CONNECTED')
          if (remoteAudioRef.current && remoteAudioRef.current.srcObject) {
            remoteAudioRef.current.muted = false
            remoteAudioRef.current.volume = 1.0
            remoteAudioRef.current.play().catch(() => {})
          }
        } else if (signal.type === 'candidate') {
          if (!pc.remoteDescription || !pc.remoteDescription.type) {
            candidateQueueRef.current.push(signal.payload)
          } else {
            try {
              await pc.addIceCandidate(new RTCIceCandidate(signal.payload))
            } catch {}
          }
          processedSignalKeysRef.current.add(key)
        }
      } catch (err) {
        console.warn('[WebRTC signal error]', signal.type, err)
        // Do not mark it as handled so the next poll can retry.
      }
    },
    [flushCandidateQueue, handleEndCall, user]
  )

  // --------------------------------------------------------------------------
  // Fetch the call state and any peer signals
  // --------------------------------------------------------------------------
  const pollSignals = useCallback(
    async (overrideCallId?: string, sinceOverride?: number) => {
      const activeId = overrideCallId || callId
      // A delayed retry must never apply an old call's signals to a new call.
      if (overrideCallId && callIdRef.current && callIdRef.current !== overrideCallId) return
      // Never let the interval tick and an explicit poll run at the same time:
      // two concurrent polls could apply the same offer twice.
      if (!activeId || pollInFlightRef.current) return
      pollInFlightRef.current = true

      try {
        const activeUserId = activeUserIdRef.current || user?.id
        const userIdParam = activeUserId ? `&userId=${encodeURIComponent(activeUserId)}` : ''
        // Use a small overlap so signals written in the same millisecond (or
        // slightly late) are never skipped; the processed-key set removes
        // duplicates. Accept passes 0 to guarantee the original offer is seen.
        const since =
          sinceOverride !== undefined
            ? sinceOverride
            : Math.max(0, lastSignalTimestampRef.current - 5000)
        const res = await fetchWithTimeout(
          `/api/call?action=poll&callId=${encodeURIComponent(activeId)}&since=${since}${userIdParam}`,
          {},
          8000
        )
        if (!res.ok) return
        const data = await res.json()

        if (data.call) {
          if (data.call.status === 'ENDED' || data.call.status === 'MISSED') {
            if (callStateRef.current !== 'ENDED' && callStateRef.current !== 'IDLE') {
              handleEndCall(false)
            }
            return
          }
          if (data.call.status === 'REJECTED') {
            ringbackPlayer.stop()
            incomingRingPlayer.stop()
            setCallState('REJECTED')
            cleanupCall()
            setTimeout(() => {
              setCallState('IDLE')
              setCallId(null)
              setIncomingCallData(null)
              onCallClosed()
            }, 1200)
            return
          }
          if (data.call.status === 'RINGING' && callStateRef.current === 'OUTGOING_CALLING') {
            setOutgoingRinging(true)
          }
          if (data.call.status === 'CONNECTED') {
            ringbackPlayer.stop()
            incomingRingPlayer.stop()
            setOutgoingRinging(true)
            if (
              callStateRef.current === 'OUTGOING_CALLING' ||
              callStateRef.current === 'CONNECTING' ||
              callStateRef.current === 'INCOMING_RINGING'
            ) {
              // Server-side CONNECTED only means "accepted" — media may not
              // be flowing yet. Show CONNECTING until ICE actually connects
              // (markConnected), never a false CONNECTED that then drops.
              setCallState('CONNECTING')
            }
          }
        }

        const pc = peerConnRef.current
        for (const signal of data.signals || []) {
          await processSignal(signal, pc, activeId)
        }
      } catch {
      } finally {
        pollInFlightRef.current = false
      }
    },
    [callId, user, processSignal, handleEndCall, cleanupCall, onCallClosed]
  )

  // --------------------------------------------------------------------------
  // Accept incoming call
  // --------------------------------------------------------------------------
  const handleAcceptCall = useCallback(
    async (overrideCallId?: string | React.MouseEvent | unknown) => {
      // Guard against React SyntheticEvent being passed when called from onClick={handleAcceptCall}
      const safeId = typeof overrideCallId === 'string' ? overrideCallId : undefined
      const activeId = safeId || incomingCallData?.callId || callId
      if (!activeId) return
      activeUserIdRef.current = user?.id
      callRoleRef.current = 'callee'
      incomingRingPlayer.stop()
      primeAudioContext()
      isEndingRef.current = false
      callIdRef.current = activeId
      setCallState('CONNECTING')
      setCallId(activeId)

      // *** AUTOPLAY UNLOCK: Prime the remote audio element synchronously during
      // this user-initiated click so the browser marks it as gesture-activated.
      // When ontrack fires later (asynchronously), play() will succeed. ***
      if (remoteAudioRef.current) {
        remoteAudioRef.current.muted = false
        remoteAudioRef.current.volume = 1.0
        remoteAudioRef.current.play().catch(() => {})
      }

      let acceptSent = false
      try {
        // 1. Create the peer connection (and request local media) before any
        //    network await so the user gesture is still valid on Safari.
        const wantVideo = Boolean(incomingCallData?.video)
        setIsVideoCall(wantVideo)
        await setupPeerConnection(activeId, wantVideo)

        // Start the connection watchdog before the accept request, so a lost
        // network can never leave the callee stuck on "Connecting…".
        armConnectTimeout()

        // 2. Tell backend we accepted
        await fetchWithTimeout('/api/call', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'accept',
            callId: activeId,
            userId: activeUserIdRef.current || user?.id,
          }),
        })
        acceptSent = true
        // Answering must silence native ringing surfaces immediately
        // (Telecom answer already stops them; FGS/notification paths don't).
        stopNativeRinging()

        // 3. Fetch the caller's offer immediately (since=0), then let the
        //    polling loop keep retrying until the connect timeout fires.
        await pollSignals(activeId, 0)

        // A background poll can be in flight when Accept is tapped, which makes
        // the immediate poll a no-op. Retry shortly so the offer is applied
        // without waiting for the next one-second tick.
        const retryPoll = () => {
          if (callIdRef.current !== activeId) return
          if (callStateRef.current === 'IDLE' || callStateRef.current === 'ENDED') return
          pollSignals(activeId, 0).catch(() => {})
        }
        setTimeout(retryPoll, 600)
        setTimeout(retryPoll, 1800)
      } catch (err: any) {
        if (!acceptSent) {
          // Answering failed BEFORE the server was told (typically mic
          // permission unavailable on a notification-tap cold start). Never
          // end the call — that reads as "declined" to the caller. Drop back
          // to the ringing UI so the in-app Answer tap (a real gesture, mic
          // prompt works) can complete the answer.
          if (connectTimeoutRef.current) {
            clearTimeout(connectTimeoutRef.current)
            connectTimeoutRef.current = null
          }
          isEndingRef.current = false
          setCallState('INCOMING_RINGING')
          incomingRingPlayer.start()
          toast.info('Microphone access is needed to answer — allow it, then tap Answer.')
          return
        }
        toast.error('Failed to answer call: ' + (err.message || 'Error'))
        handleEndCall(true)
      }
    },
    [
      incomingCallData,
      callId,
      user,
      setupPeerConnection,
      pollSignals,
      armConnectTimeout,
      handleEndCall,
    ]
  )

  // --------------------------------------------------------------------------
  // Check URL params for deep-linked incoming call or auto-answer
  // --------------------------------------------------------------------------
  useEffect(() => {
    if (typeof window === 'undefined') return
    try {
      const params = new URLSearchParams(window.location.search)
      const urlCallId = params.get('callId')
      const shouldAutoAnswer = params.get('autoAnswer') === 'true'

      if (urlCallId && callState === 'IDLE') {
        fetch(`/api/call?action=poll&callId=${encodeURIComponent(urlCallId)}`)
          .then((res) => res.json())
          .then((data) => {
            if (data.call && (data.call.status === 'RINGING' || data.call.status === 'CONNECTED')) {
              callIdRef.current = urlCallId
              setCallId(urlCallId)
              setPeerName(data.call.callerName || 'Caller')
              setPeerRole('CALLER')
              setIsVideoCall(Boolean((data.call as any).video))
              setIncomingCallData(data.call)

              if (shouldAutoAnswer) {
                handleAcceptCall(urlCallId)
              } else {
                setCallState('INCOMING_RINGING')
                primeAudioContext()
                if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
                  try { navigator.vibrate([400, 200, 400]) } catch {}
                }
                incomingRingPlayer.start()
              }
            }
          })
          .catch(() => {})
      }
    } catch {}
  }, [callState, handleAcceptCall])

  // --------------------------------------------------------------------------
  // Listen for Service Worker incoming call alerts (background push wakeup)
  // --------------------------------------------------------------------------
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return

    const handleSwMessage = (event: MessageEvent) => {
      if (!event.data) return

      if (event.data.type === 'INCOMING_CALL_ALERT') {
        const { callId: alertId, callerName: alertName, channelId: alertChannel, autoAnswer, video } = event.data
        if (alertId && (callStateRef.current === 'IDLE' || callStateRef.current === 'INCOMING_RINGING')) {
          if (
            callStateRef.current === 'INCOMING_RINGING' &&
            callIdRef.current &&
            alertId !== callIdRef.current
          ) {
            // Second caller while ringing: busy-reject it, keep current call.
            fetch('/api/call', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action: 'reject', callId: alertId }),
            }).catch(() => {})
            return
          }
          callIdRef.current = alertId
          setCallId(alertId)
          setPeerName(alertName || 'Caller')
          setPeerRole('CALLER')
          setIsVideoCall(Boolean(video))
          setIncomingCallData({
            callId: alertId,
            callerName: alertName,
            channelId: alertChannel,
            video: Boolean(video),
            status: 'RINGING',
          })

          if (autoAnswer) {
            handleAcceptCall(alertId)
          } else {
            setCallState('INCOMING_RINGING')
            primeAudioContext()
            if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
              try { navigator.vibrate([400, 200, 400]) } catch {}
            }
            incomingRingPlayer.start()
          }
        }
      } else if (event.data.type === 'DISMISS_CALL') {
        if (callStateRef.current === 'INCOMING_RINGING') {
          incomingRingPlayer.stop()
          setCallState('ENDED')
          setTimeout(() => {
            setCallState('IDLE')
            setCallId(null)
            setIncomingCallData(null)
            onCallClosed()
          }, 1000)
        }
      }
    }

    navigator.serviceWorker.addEventListener('message', handleSwMessage)
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleSwMessage)
    }
  }, [handleAcceptCall, onCallClosed])

  // --------------------------------------------------------------------------
  // Native (Capacitor) incoming-call bridge events (FCM/CallKit/telecom)
  // --------------------------------------------------------------------------
  useEffect(() => {
    if (typeof window === 'undefined') return

    const applyIncoming = (detail: any) => {
      const alertId = detail?.callId
      if (!alertId) return
      if (!(callStateRef.current === 'IDLE' || callStateRef.current === 'INCOMING_RINGING')) return
      if (
        callStateRef.current === 'INCOMING_RINGING' &&
        callIdRef.current &&
        alertId !== callIdRef.current
      ) {
        // Second caller while ringing: busy-reject it, keep current call.
        fetch('/api/call', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'reject', callId: alertId }),
        }).catch(() => {})
        return
      }
      callIdRef.current = alertId
      setCallId(alertId)
      setPeerName(detail.callerName || 'Caller')
      setPeerRole('CALLER')
      setIsVideoCall(Boolean(detail.video))
      setIncomingCallData({
        callId: alertId,
        callerName: detail.callerName,
        channelId: detail.channelId,
        video: Boolean(detail.video),
        status: 'RINGING',
      })
      if (detail.autoAnswer) {
        handleAcceptCall(alertId)
      } else {
        setCallState('INCOMING_RINGING')
        primeAudioContext()
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
          try { navigator.vibrate([400, 200, 400]) } catch {}
        }
        incomingRingPlayer.start()
      }
    }

    const onIncoming = (e: Event) => applyIncoming((e as CustomEvent).detail)
    const onControl = (e: Event) => {
      const detail = (e as CustomEvent).detail || {}
      if (detail.action === 'reject') {
        if (callStateRef.current === 'INCOMING_RINGING') {
          handleRejectCall()
        } else if (callStateRef.current === 'IDLE' && detail.callId) {
          // Declined from outside before the ringing UI applied: reject
          // server-side and discard any pending hand-off.
          consumePendingNativeCall()
          stopNativeRinging()
          fetch('/api/call', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'reject', callId: detail.callId }),
          }).catch(() => {})
        }
      } else if (
        detail.action === 'end' &&
        callStateRef.current !== 'IDLE' &&
        callStateRef.current !== 'ENDED'
      ) {
        handleEndCall(false)
      }
    }

    window.addEventListener('mapstar-incoming-call', onIncoming)
    window.addEventListener('mapstar-call-control', onControl)

    // Cold-start hand-off: the bridge may have fired before this mounted.
    const pending = consumePendingNativeCall()
    if (pending?.controlAction === 'reject' && pending.callId) {
      // Declined from outside before we ever rang: reject server-side and
      // stay idle instead of flashing a ringing UI for a dead call.
      stopNativeRinging()
      fetch('/api/call', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reject', callId: pending.callId }),
      }).catch(() => {})
    } else if (pending?.callId) {
      queueMicrotask(() => applyIncoming(pending))
    }

    return () => {
      window.removeEventListener('mapstar-incoming-call', onIncoming)
      window.removeEventListener('mapstar-call-control', onControl)
    }
  }, [handleAcceptCall, handleRejectCall, handleEndCall])

  // --------------------------------------------------------------------------
  // Trigger outgoing call when activeCallTarget changes
  // --------------------------------------------------------------------------
  useEffect(() => {
    if (activeCallTarget && callState === 'IDLE') {
      startOutgoingCall(activeCallTarget)
    }
  }, [activeCallTarget, callState, startOutgoingCall])

  // --------------------------------------------------------------------------
  // Background polling for incoming calls (when IDLE or INCOMING_RINGING)
  // --------------------------------------------------------------------------
  useEffect(() => {
    if (!user || (callState !== 'IDLE' && callState !== 'INCOMING_RINGING')) return

    const pollIncoming = async () => {
      // Hidden tabs get real push notifications; skip the 2s poll to save battery.
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      try {
        const res = await fetch(`/api/call?action=incoming&userId=${encodeURIComponent(user.id)}`)
        if (res.ok) {
          const data = await res.json()
          if (data.incomingCall && callState === 'IDLE') {
            emptyIncomingCountRef.current = 0
            setIncomingCallData(data.incomingCall)
            callIdRef.current = data.incomingCall.callId
            setCallId(data.incomingCall.callId)
            setPeerName(data.incomingCall.callerName)
            setPeerRole('CALLER')
            setIsVideoCall(Boolean(data.incomingCall.video))
            setCallState('INCOMING_RINGING')
            primeAudioContext()
            if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
              try { navigator.vibrate([400, 200, 400]) } catch {}
            }
            incomingRingPlayer.start()
          } else if (data.incomingCall && callState === 'INCOMING_RINGING') {
            emptyIncomingCountRef.current = 0
            if (data.incomingCall.callId !== callIdRef.current) {
              // A second caller raced in while this call rings: busy-reject
              // it and keep the current ring (server also busy-checks).
              fetch('/api/call', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'reject', callId: data.incomingCall.callId }),
              }).catch(() => {})
            }
          } else if (!data.incomingCall && callState === 'INCOMING_RINGING') {
            emptyIncomingCountRef.current += 1
            // Tolerate transient network or query drops: end if 2 consecutive checks confirm no active call
            if (emptyIncomingCountRef.current >= 2) {
              emptyIncomingCountRef.current = 0
              incomingRingPlayer.stop()
              setCallState('ENDED')
              setTimeout(() => {
                setCallState('IDLE')
                setCallId(null)
                setIncomingCallData(null)
                onCallClosed()
              }, 1200)
            }
          }
        }
      } catch {}
    }

    // 2s fallback poll + instant Supabase Realtime incoming call wake-up
    incomingPollTimerRef.current = setInterval(pollIncoming, 2000)
    const unsubscribeIncoming = subscribeCallTopic(
      userIncomingCallTopic(user.id),
      'incoming-call',
      () => {
        pollIncoming()
      }
    )
    pollIncoming()
    return () => {
      unsubscribeIncoming()
      if (incomingPollTimerRef.current) {
        clearInterval(incomingPollTimerRef.current)
      }
    }
  }, [user, callState, onCallClosed])

  // --------------------------------------------------------------------------
  // Signaling poll loop during active call (every 1s)
  // --------------------------------------------------------------------------
  useEffect(() => {
    if (!callId || callState === 'IDLE' || callState === 'ENDED') return

    let cancelled = false
    const tick = async () => {
      if (!cancelled) await pollSignals()
    }

    pollTimerRef.current = setInterval(tick, 1000)
    // Kick off immediately so the offer/answer is not delayed by a full second.
    tick()

    return () => {
      cancelled = true
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current)
        pollTimerRef.current = null
      }
    }
  }, [callId, callState, pollSignals])

  // --------------------------------------------------------------------------
  // Keep the latest duration available to stable callbacks (hang-up logging)
  // --------------------------------------------------------------------------
  useEffect(() => {
    durationRef.current = duration
  }, [duration])

  // --------------------------------------------------------------------------
  // Duration timer when connected
  // --------------------------------------------------------------------------
  useEffect(() => {
    if (callState === 'CONNECTED') {
      timerRef.current = setInterval(() => {
        setDuration((prev) => prev + 1)
      }, 1000)
    } else {
      if (timerRef.current) {
        clearInterval(timerRef.current)
        timerRef.current = null
      }
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current)
    }
  }, [callState])

  // --------------------------------------------------------------------------
  // Toggle Microphone
  // --------------------------------------------------------------------------
  const toggleMic = () => {
    if (localStreamRef.current) {
      const audioTrack = localStreamRef.current.getAudioTracks()[0]
      if (audioTrack) {
        audioTrack.enabled = !audioTrack.enabled
        setMicMuted(!audioTrack.enabled)
        toast.info(audioTrack.enabled ? 'Microphone unmuted' : 'Microphone muted')
      }
    }
  }

  // --------------------------------------------------------------------------
  // Toggle Speaker output routing (setSinkId where supported)
  // Never mute the remote audio as a fallback — keep it at full volume so
  // tapping Speaker always puts/keeps the call on speaker instead of silence.
  // --------------------------------------------------------------------------
  const routeRemoteAudioToSpeaker = async (enabled: boolean): Promise<boolean> => {
    const el = remoteAudioRef.current as (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }) | null
    if (!el) return false
    el.muted = false
    el.volume = 1.0
    el.play().catch(() => {})

    if (typeof el.setSinkId !== 'function') return false
    try {
      if (!enabled) {
        await el.setSinkId('')
        return true
      }
      let deviceId = ''
      try {
        const devices = await navigator.mediaDevices.enumerateDevices()
        const outputs = devices.filter((d) => d.kind === 'audiooutput')
        const speaker =
          outputs.find((d) => /loudspeaker|speakerphone|speaker|hands.?free/i.test(d.label)) ||
          outputs.find((d) => /default/i.test(d.label)) ||
          outputs[0]
        deviceId = speaker?.deviceId || ''
      } catch {}
      await el.setSinkId(deviceId)
      return true
    } catch (err) {
      console.warn('[Speaker route unavailable]', err)
      return false
    }
  }

  const toggleSpeaker = async () => {
    const next = !speakerOn
    setSpeakerOn(next)
    const routed = await routeRemoteAudioToSpeaker(next)
    if (next) {
      toast.success(routed ? 'Loudspeaker on' : 'Speaker on — audio at full volume')
    } else {
      toast.info('Speaker off')
    }
  }

  // --------------------------------------------------------------------------
  // Camera controls (video calls): on/off + front/back switch + voice→video
  // --------------------------------------------------------------------------
  const toggleCamera = async () => {
    const pc = peerConnRef.current
    const stream = localStreamRef.current
    const activeId = callIdRef.current
    if (callStateRef.current !== 'CONNECTED') {
      toast.info('Video is available once the call connects.')
      return
    }
    if (!pc || !stream || !activeId) return

    let videoTrack = stream.getVideoTracks().find((t) => t.readyState === 'live')

    // Camera already attached: simply toggle it off / on.
    if (videoTrack) {
      videoTrack.enabled = !videoTrack.enabled
      const muted = !videoTrack.enabled
      setCameraMuted(muted)
      if (!muted) setIsVideoCall(true)
      toast.info(muted ? 'Camera off' : 'Camera on')
      return
    }

    // Voice call -> turn the camera on and renegotiate WebRTC.
    if (pc.signalingState !== 'stable') {
      toast.info('Please try again in a moment.')
      return
    }
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      toast.error('Camera is not supported in this browser.')
      return
    }

    let addedTrack: MediaStreamTrack | null = null
    let addedSender: RTCRtpSender | null = null
    try {
      const cameraStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      })
      videoTrack = cameraStream.getVideoTracks()[0]
      if (!videoTrack) throw new Error('No camera track available.')

      // The call may have ended while the camera permission prompt was open.
      if (callIdRef.current !== activeId || peerConnRef.current !== pc) {
        videoTrack.stop()
        return
      }

      addedTrack = videoTrack
      stream.addTrack(videoTrack)
      addedSender = pc.addTrack(videoTrack, stream)
      videoTrack.enabled = true

      const offer = await pc.createOffer({
        offerToReceiveAudio: true,
        offerToReceiveVideo: true,
      })
      await pc.setLocalDescription(offer)
      const res = await fetchWithTimeout('/api/call', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'signal',
          callId: activeId,
          type: 'offer',
          payload: serializeSessionDescription(pc.localDescription || offer),
          userId: activeUserIdRef.current || user?.id,
        }),
      })
      if (!res.ok) throw new Error('Could not start video for this call.')

      setLocalHasVideo(true)
      setCameraMuted(false)
      setIsVideoCall(true)
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream
        localVideoRef.current.play().catch(() => {})
      }
      toast.success('Camera on')
    } catch (err: any) {
      if ((pc.signalingState as string) === 'have-local-offer') {
        try {
          await pc.setLocalDescription({ type: 'rollback' })
        } catch {}
      }
      if (addedSender) {
        try {
          pc.removeTrack(addedSender)
        } catch {}
      }
      if (addedTrack) {
        try {
          stream.removeTrack(addedTrack)
        } catch {}
        addedTrack.stop()
      }
      const name = err?.name
      toast.error(
        name === 'NotAllowedError' || name === 'PermissionDeniedError'
          ? 'Camera permission required. Allow camera access and try again.'
          : name === 'NotFoundError' || name === 'OverconstrainedError'
            ? 'No camera found on this device.'
            : err?.message || 'Could not turn on camera.'
      )
    }
  }

  const switchCamera = async () => {
    const pc = peerConnRef.current
    const stream = localStreamRef.current
    if (!pc || !stream) return
    const nextFacing = facingMode === 'user' ? 'environment' : 'user'
    try {
      const nextStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: nextFacing, width: { ideal: 1280 }, height: { ideal: 720 } },
      })
      const newTrack = nextStream.getVideoTracks()[0]
      const sender = pc.getSenders().find((s) => s.track?.kind === 'video')
      const oldTrack = stream.getVideoTracks()[0]
      if (sender && newTrack) {
        await sender.replaceTrack(newTrack)
      }
      if (oldTrack) {
        stream.removeTrack(oldTrack)
        oldTrack.stop()
      }
      if (newTrack) {
        stream.addTrack(newTrack)
      }
      nextStream.getTracks().forEach((t) => {
        if (t !== newTrack) t.stop()
      })
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream
      }
      setFacingMode(nextFacing)
      setCameraMuted(false)
      toast.success(nextFacing === 'environment' ? 'Back camera' : 'Front camera')
    } catch {
      toast.error('Could not switch camera')
    }
  }

  // --------------------------------------------------------------------------
  // Call Summarization: mix local mic + remote call audio into a local recording
  // --------------------------------------------------------------------------
  const startCallRecording = async () => {
    if (callStateRef.current !== 'CONNECTED') {
      toast.info('Call summarization is available once the call connects.')
      return
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') return
    if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') {
      toast.error('Call summarization is not supported on this device.')
      return
    }

    setRecordingStarting(true)
    try {
      const audioEl = remoteAudioRef.current
      const remoteStream =
        audioEl?.srcObject instanceof MediaStream ? audioEl.srcObject : null
      const localStream = localStreamRef.current
      const localAudioTracks = localStream
        ? localStream.getAudioTracks().filter((track) => track.readyState === 'live')
        : []
      if (!remoteStream && localAudioTracks.length === 0) {
        throw new Error('No active call audio to record.')
      }

      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext
      if (!AudioCtx) throw new Error('Audio mixing is not supported on this browser.')
      const ctx: AudioContext = new AudioCtx()
      recordingAudioCtxRef.current = ctx
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {})
      }
      const destination = ctx.createMediaStreamDestination()
      const sources: AudioNode[] = []
      recordingSourcesRef.current = sources

      if (remoteStream) {
        try {
          const remoteSource = ctx.createMediaStreamSource(remoteStream)
          remoteSource.connect(destination)
          sources.push(remoteSource)
        } catch (err) {
          console.warn('[Call summary] Could not tap remote audio', err)
        }
      }
      if (localAudioTracks.length > 0) {
        try {
          const localSource = ctx.createMediaStreamSource(new MediaStream(localAudioTracks))
          localSource.connect(destination)
          sources.push(localSource)
        } catch (err) {
          console.warn('[Call summary] Could not tap local mic', err)
        }
      }
      if (destination.stream.getAudioTracks().length === 0) {
        throw new Error('No audio track available to record.')
      }

      const mimeCandidates = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg;codecs=opus',
      ]
      const mimeType = mimeCandidates.find((candidate) =>
        typeof MediaRecorder.isTypeSupported === 'function'
          ? MediaRecorder.isTypeSupported(candidate)
          : false
      )
      const recorder = new MediaRecorder(destination.stream, mimeType ? { mimeType } : undefined)
      const summaryPeerName = peerName || 'Mapstar call'
      const summaryPeerRole = peerRole || 'MEMBER'
      const summaryKind: 'voice' | 'video' = isVideoCall ? 'video' : 'voice'

      recordingChunksRef.current = []
      recordingStartedAtRef.current = Date.now()
      recordingKeepSummaryRef.current = true
      recordingStopRequestedRef.current = false

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          recordingChunksRef.current.push(event.data)
        }
      }
      recorder.onerror = () => {
        toast.error('Call summarization stopped unexpectedly.')
      }
      recorder.onstop = () => {
        const keepSummary = recordingKeepSummaryRef.current
        const endedAtMs = Date.now()
        const startedAtMs = recordingStartedAtRef.current || endedAtMs
        const elapsedSeconds = Math.max(1, Math.round((endedAtMs - startedAtMs) / 1000))
        const chunks = recordingChunksRef.current
        recordingChunksRef.current = []
        recordingStopRequestedRef.current = false
        mediaRecorderRef.current = null
        teardownRecordingAudio()
        setCallRecording(false)
        setRecordingStarting(false)
        if (!keepSummary) return

        let recordingUrl: string | null = null
        let recordingSize = 0
        if (chunks.length > 0) {
          const blob = new Blob(chunks, { type: recorder.mimeType || mimeType || 'audio/webm' })
          recordingSize = blob.size
          if (blob.size > 0) {
            recordingUrl = URL.createObjectURL(blob)
          }
        }
        setCallSummary({
          peerName: summaryPeerName,
          peerRole: summaryPeerRole,
          kind: summaryKind,
          duration: Math.max(durationRef.current, elapsedSeconds),
          startedAt: new Date(startedAtMs).toISOString(),
          endedAt: new Date(endedAtMs).toISOString(),
          recordingUrl,
          recordingSize,
        })
        toast.success('Call summary ready')
      }

      recordingStreamRef.current = destination.stream
      recorder.start(1000)
      mediaRecorderRef.current = recorder
      setCallRecording(true)
      setRecordingStarting(false)
      toast.success('Call summarization turned on')
    } catch (err: any) {
      teardownRecordingAudio()
      recordingChunksRef.current = []
      setCallRecording(false)
      setRecordingStarting(false)
      toast.error(err?.message || 'Could not start call summarization.')
    }
  }

  const dismissCallSummary = () => {
    setCallSummary((prev) => {
      if (prev?.recordingUrl) {
        try { URL.revokeObjectURL(prev.recordingUrl) } catch {}
      }
      return null
    })
  }

  // Format MM:SS
  const formatDuration = (secs: number) => {
    const m = Math.floor(secs / 60)
      .toString()
      .padStart(2, '0')
    const s = (secs % 60).toString().padStart(2, '0')
    return `${m}:${s}`
  }

  return (
    <>
      {/* Keep this element mounted across every call state. Recreating it when
          the state changes would discard the autoplay unlock granted by the
          user's click, which used to leave calls connected but silent. */}
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {callState !== 'IDLE' && (
      <div
        className={`fixed inset-0 z-50 w-full h-[100dvh] bg-[#0B141A] text-white overflow-hidden ${isMinimized ? 'hidden' : 'flex flex-col justify-between animate-in fade-in duration-200'}`}
        style={{
          backgroundImage:
            'radial-gradient(circle at 18% 16%, rgba(59,111,224,0.20), transparent 36%), radial-gradient(circle at 82% 78%, rgba(212,175,55,0.13), transparent 38%), linear-gradient(180deg, #0B141A 0%, #0A1218 55%, #070D12 100%)',
        }}
      >
        {/* Full-screen remote video background for video calls */}
        {isVideoCall && (
          <div className="absolute inset-0 z-0 bg-black">
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-x-0 top-0 h-44 bg-gradient-to-b from-black/75 via-black/35 to-transparent pointer-events-none" />
            <div className="absolute inset-x-0 bottom-0 h-52 bg-gradient-to-t from-black/85 via-black/40 to-transparent pointer-events-none" />
            {localHasVideo && !cameraMuted && (
              <>
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className="absolute bottom-44 right-4 w-28 sm:w-32 aspect-[3/4] object-cover rounded-2xl border-2 border-white/25 bg-black shadow-2xl z-20"
                />
                <button
                  type="button"
                  onClick={switchCamera}
                  disabled={callState !== 'CONNECTED'}
                  title="Switch camera"
                  aria-label="Switch camera"
                  className="absolute bottom-44 right-4 z-30 h-9 w-9 translate-x-1/4 -translate-y-1/4 rounded-full bg-black/65 border border-white/25 text-white flex items-center justify-center backdrop-blur-md active:scale-95 disabled:opacity-40 transition"
                >
                  <Camera className="h-4 w-4" />
                </button>
              </>
            )}
          </div>
        )}

        {/* Top: Call Summarization banner, minimize, caller info & timer */}
        <div className="relative z-10 w-full flex flex-col items-center pt-[max(env(safe-area-inset-top),0.75rem)] px-3 sm:px-5 gap-3">
          <div className="w-full max-w-md flex items-start gap-2">
            <div className="flex-1 min-w-0 rounded-[22px] bg-[#111B21]/95 border border-white/10 shadow-[0_12px_40px_rgba(0,0,0,0.45)] px-3.5 py-2.5 flex items-center gap-2.5 sm:gap-3">
              <div className="h-10 w-10 shrink-0 rounded-2xl bg-gradient-to-br from-[#3B6FE0] via-[#7C5CFF] to-[#E85D9A] flex items-center justify-center shadow-lg">
                <AudioLines className="h-5 w-5 text-white" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[13px] sm:text-sm font-bold leading-tight text-white truncate">
                  Call Summarization
                </p>
                <p className="text-[11px] sm:text-xs text-white/55 truncate mt-0.5">
                  {callRecording
                    ? 'Recording and summarizing…'
                    : recordingStarting
                      ? 'Starting recording…'
                      : 'Record and summarize'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (callRecording) {
                    stopCallRecording(true)
                  } else {
                    startCallRecording()
                  }
                }}
                disabled={recordingStarting || callState !== 'CONNECTED'}
                className={`shrink-0 h-8 px-3.5 rounded-full text-[11px] sm:text-xs font-bold transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed active:scale-95 ${
                  callRecording
                    ? 'bg-rose-500 hover:bg-rose-400 text-white'
                    : 'bg-[#2A3942] hover:bg-[#33454f] text-white'
                }`}
              >
                {recordingStarting ? 'Starting…' : callRecording ? 'Turn Off' : 'Turn On'}
              </button>
            </div>
            <button
              type="button"
              onClick={() => setIsMinimized(true)}
              title="Minimize call"
              aria-label="Minimize call"
              className="h-10 w-10 shrink-0 rounded-full bg-[#111B21]/90 border border-white/10 text-white flex items-center justify-center backdrop-blur-md active:scale-95 transition"
            >
              <Minimize2 className="h-5 w-5" />
            </button>
          </div>

          <div className="text-center px-2">
            <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
              {peerName || 'Mapstar Call'}
            </h2>
            <div className="mt-1 flex items-center justify-center gap-2 text-[11px] sm:text-xs text-white/60">
              {isVideoCall ? (
                <Video className="h-3 w-3 text-[#D4AF37]" />
              ) : (
                <Phone className="h-3 w-3 text-[#D4AF37]" />
              )}
              <span>{isVideoCall ? 'Mapstar Private Video Call' : 'Mapstar Private Voice Call'}</span>
              <span className="text-white/30">•</span>
              <span>Direct In-App Call</span>
            </div>
            <p className="mt-2 text-sm font-semibold tracking-wide text-slate-200">
              {callState === 'OUTGOING_CALLING' && (outgoingRinging ? 'Ringing...' : 'Calling...')}
              {callState === 'INCOMING_RINGING' && 'Incoming Call...'}
              {callState === 'CONNECTING' && 'Connecting audio...'}
              {callState === 'CONNECTED' && (
                <span className="text-emerald-400 inline-flex items-center justify-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                  {formatDuration(duration)}
                </span>
              )}
              {callState === 'BUSY' && <span className="text-amber-400">User is Busy</span>}
              {callState === 'REJECTED' && <span className="text-rose-400">Call Declined</span>}
              {callState === 'ENDED' && <span className="text-slate-400">Call Ended</span>}
            </p>
          </div>
        </div>

        {/* Center: no profile photo — just a subtle live voice indicator */}
        <div className="relative z-10 flex-1 flex items-center justify-center px-6">
          {!isVideoCall && (
            <div className="flex items-end justify-center gap-1.5 h-14 opacity-75" aria-hidden="true">
              {[0, 1, 2, 3, 4].map((bar) => (
                <span
                  key={bar}
                  className={`w-1.5 rounded-full ${
                    callState === 'CONNECTED' || callState === 'INCOMING_RINGING'
                      ? 'bg-white/50 animate-pulse'
                      : 'bg-white/20'
                  }`}
                  style={{
                    height: `${[16, 32, 48, 28, 20][bar]}px`,
                    animationDelay: `${bar * 120}ms`,
                  }}
                />
              ))}
            </div>
          )}
          {isVideoCall && !remoteHasVideo && callState === 'CONNECTED' && (
            <p className="pointer-events-none text-xs font-medium text-white/60">
              {localHasVideo ? 'Waiting for their video…' : 'Video call'}
            </p>
          )}
        </div>

        {/* Bottom Call Controls Dock (WhatsApp-style grid) */}
        <div className="relative z-10 w-full px-3 sm:px-6 pb-[max(env(safe-area-inset-bottom),1.5rem)]">
          <div className="w-full max-w-sm mx-auto rounded-[30px] bg-[#111B21]/95 backdrop-blur-md border border-white/10 px-4 py-5 shadow-[0_18px_50px_rgba(0,0,0,0.5)]">
            {/* INCOMING CALL ACTIONS */}
            {callState === 'INCOMING_RINGING' && (
              <div className="w-full flex items-center justify-around">
                <button
                  type="button"
                  onClick={handleRejectCall}
                  className="flex flex-col items-center gap-2 transition active:scale-95"
                  title="Decline Call"
                >
                  <div className="h-16 w-16 rounded-full bg-[#FF2E4C] hover:bg-[#ff445f] text-white flex items-center justify-center shadow-lg shadow-rose-950/40 transition">
                    <PhoneOff className="h-6 w-6" />
                  </div>
                  <span className="text-xs font-medium text-white/80">Decline</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleAcceptCall()}
                  className="flex flex-col items-center gap-2 transition active:scale-95"
                  title="Accept Call"
                >
                  <div className="h-16 w-16 rounded-full bg-emerald-500 hover:bg-emerald-400 text-white flex items-center justify-center shadow-lg shadow-emerald-950/40 animate-bounce transition">
                    <Phone className="h-6 w-6" />
                  </div>
                  <span className="text-xs font-semibold text-emerald-300">Accept</span>
                </button>
              </div>
            )}

            {/* ACTIVE / OUTGOING CONTROLS */}
            {callState !== 'INCOMING_RINGING' && (
              <div className="w-full grid grid-cols-3 gap-x-3 gap-y-5 place-items-center">
                {/* Speaker / Loudspeaker */}
                <button
                  type="button"
                  onClick={toggleSpeaker}
                  disabled={callState !== 'CONNECTED'}
                  className={`flex flex-col items-center gap-2 transition active:scale-95 ${
                    callState !== 'CONNECTED' ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
                  }`}
                  title={speakerOn ? 'Turn speaker off' : 'Put call on loudspeaker'}
                  aria-pressed={speakerOn}
                >
                  <div
                    className={`h-14 w-14 sm:h-16 sm:w-16 rounded-full flex items-center justify-center border transition ${
                      speakerOn
                        ? 'bg-[#3B6FE0] text-white border-[#3B6FE0] shadow-[0_0_24px_rgba(59,111,224,0.45)]'
                        : 'bg-[#1F2C34] text-[#E9EDEF] border-transparent hover:bg-[#2A3942]'
                    }`}
                  >
                    <Volume2 className="h-5 w-5 sm:h-6 sm:w-6" />
                  </div>
                  <span className={`text-[11px] sm:text-xs font-medium ${speakerOn ? 'text-white' : 'text-white/75'}`}>
                    Speaker
                  </span>
                </button>

                {/* Video / camera toggle (also upgrades a voice call to video) */}
                <button
                  type="button"
                  onClick={() => {
                    void toggleCamera()
                  }}
                  disabled={callState !== 'CONNECTED'}
                  className={`flex flex-col items-center gap-2 transition ${
                    callState !== 'CONNECTED'
                      ? 'opacity-40 cursor-not-allowed'
                      : 'active:scale-95 cursor-pointer'
                  }`}
                  title={
                    !localHasVideo || cameraMuted
                      ? 'Turn video on'
                      : 'Turn camera off'
                  }
                >
                  <div
                    className={`h-14 w-14 sm:h-16 sm:w-16 rounded-full flex items-center justify-center border transition ${
                      cameraMuted
                        ? 'bg-white text-[#0B141A] border-white'
                        : 'bg-[#1F2C34] text-[#E9EDEF] border-transparent hover:bg-[#2A3942]'
                    }`}
                  >
                    {cameraMuted ? (
                      <VideoOff className="h-5 w-5 sm:h-6 sm:w-6" />
                    ) : (
                      <Video className="h-5 w-5 sm:h-6 sm:w-6" />
                    )}
                  </div>
                  <span className="text-[11px] sm:text-xs font-medium text-white/75">Video</span>
                </button>

                {/* Mute microphone */}
                <button
                  type="button"
                  onClick={toggleMic}
                  disabled={callState !== 'CONNECTED'}
                  className={`flex flex-col items-center gap-2 transition active:scale-95 ${
                    callState !== 'CONNECTED' ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
                  }`}
                  title={micMuted ? 'Unmute microphone' : 'Mute microphone'}
                  aria-pressed={micMuted}
                >
                  <div
                    className={`h-14 w-14 sm:h-16 sm:w-16 rounded-full flex items-center justify-center border transition ${
                      micMuted
                        ? 'bg-white text-[#0B141A] border-white'
                        : 'bg-[#1F2C34] text-[#E9EDEF] border-transparent hover:bg-[#2A3942]'
                    }`}
                  >
                    {micMuted ? (
                      <Mic className="h-5 w-5 sm:h-6 sm:w-6" />
                    ) : (
                      <MicOff className="h-5 w-5 sm:h-6 sm:w-6" />
                    )}
                  </div>
                  <span className={`text-[11px] sm:text-xs font-medium ${micMuted ? 'text-white' : 'text-white/75'}`}>
                    {micMuted ? 'Unmute' : 'Mute'}
                  </span>
                </button>

                {/* Empty grid cells preserve End in the bottom-right like WhatsApp */}
                <div aria-hidden="true" />
                <div aria-hidden="true" />

                {/* End Call */}
                <button
                  type="button"
                  onClick={() => handleEndCall(true)}
                  className="flex flex-col items-center gap-2 transition active:scale-95 cursor-pointer"
                  title="End Call"
                >
                  <div className="h-14 w-14 sm:h-16 sm:w-16 rounded-full bg-[#FF2E4C] hover:bg-[#ff445f] text-white flex items-center justify-center shadow-lg shadow-rose-950/40 transition">
                    <PhoneOff className="h-5 w-5 sm:h-6 sm:w-6" />
                  </div>
                  <span className="text-[11px] sm:text-xs font-semibold text-rose-300">End</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
      )}
      {callState !== 'IDLE' && isMinimized && (
        <div className="fixed inset-x-0 bottom-24 z-50 px-4 pointer-events-none">
          <div className="pointer-events-auto max-w-md mx-auto rounded-3xl bg-[#111B21]/95 backdrop-blur-md border border-white/15 px-4 py-3 shadow-2xl text-white flex items-center gap-3">
            <button
              type="button"
              onClick={() => setIsMinimized(false)}
              title="Expand call"
              className="flex items-center gap-3 min-w-0 flex-1 text-left"
            >
              <span className="h-10 w-10 shrink-0 rounded-full bg-gradient-to-br from-[#3B6FE0] to-[#1E3355] flex items-center justify-center border border-white/15">
                {isVideoCall ? (
                  <Video className="h-5 w-5 text-white" />
                ) : (
                  <Phone className="h-5 w-5 text-white" />
                )}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-bold">{peerName}</span>
                <span className="block text-[11px] text-slate-300">
                  {callState === 'INCOMING_RINGING' && 'Incoming call…'}
                  {callState === 'OUTGOING_CALLING' && (outgoingRinging ? 'Ringing…' : 'Calling…')}
                  {callState === 'CONNECTING' && 'Connecting…'}
                  {callState === 'CONNECTED' && formatDuration(duration)}
                  {callState === 'BUSY' && 'User is busy'}
                  {callState === 'REJECTED' && 'Call declined'}
                  {callState === 'ENDED' && 'Call ended'}
                </span>
              </span>
            </button>
            {callState === 'INCOMING_RINGING' ? (
              <>
                <button
                  type="button"
                  onClick={() => handleAcceptCall()}
                  title="Accept Call"
                  aria-label="Accept Call"
                  className="h-11 w-11 shrink-0 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center shadow-lg active:scale-95 transition"
                >
                  <Phone className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={handleRejectCall}
                  title="Decline Call"
                  aria-label="Decline Call"
                  className="h-11 w-11 shrink-0 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center shadow-lg active:scale-95 transition"
                >
                  <PhoneOff className="h-5 w-5" />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => handleEndCall(true)}
                title="End Call"
                aria-label="End Call"
                className="h-11 w-11 shrink-0 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center shadow-lg active:scale-95 transition"
              >
                <PhoneOff className="h-5 w-5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsMinimized(false)}
              title="Expand call"
              aria-label="Expand call"
              className="h-9 w-9 shrink-0 rounded-full bg-white/10 border border-white/15 text-white flex items-center justify-center active:scale-95 transition"
            >
              <Maximize2 className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
      {callSummary && (
        <div className="fixed inset-0 z-[80] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-[28px] bg-[#111B21] border border-white/10 p-5 text-white shadow-[0_24px_80px_rgba(0,0,0,0.65)]">
            <div className="flex items-start gap-3">
              <div className="h-11 w-11 shrink-0 rounded-2xl bg-gradient-to-br from-[#3B6FE0] via-[#7C5CFF] to-[#E85D9A] flex items-center justify-center shadow-lg">
                <AudioLines className="h-5 w-5 text-white" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-bold text-white">Call Summary</h3>
                <p className="text-xs text-white/55 mt-0.5">
                  {callSummary.kind === 'video' ? 'Video call' : 'Voice call'} with {callSummary.peerName}
                </p>
              </div>
              <button
                type="button"
                onClick={dismissCallSummary}
                aria-label="Close call summary"
                title="Close"
                className="h-8 w-8 shrink-0 rounded-full bg-white/10 hover:bg-white/15 text-white flex items-center justify-center transition active:scale-95"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 rounded-2xl bg-[#1F2C34] border border-white/5 divide-y divide-white/5 text-sm">
              <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                <span className="text-white/55 text-xs">Participant</span>
                <span className="font-semibold truncate">{callSummary.peerName}</span>
              </div>
              <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                <span className="text-white/55 text-xs">Duration</span>
                <span className="font-semibold">{formatDuration(callSummary.duration)}</span>
              </div>
              <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                <span className="text-white/55 text-xs">Started</span>
                <span className="font-semibold text-right text-xs">
                  {new Date(callSummary.startedAt).toLocaleString()}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                <span className="text-white/55 text-xs">Recording</span>
                <span className="font-semibold text-xs text-emerald-300">
                  {callSummary.recordingUrl ? 'Saved on this device' : 'Unavailable'}
                </span>
              </div>
            </div>

            {callSummary.recordingUrl && (
              <div className="mt-4 space-y-2.5">
                <audio
                  controls
                  src={callSummary.recordingUrl}
                  className="w-full h-10 rounded-xl"
                />
                <a
                  href={callSummary.recordingUrl}
                  download="mapstar-call-recording.webm"
                  className="h-10 w-full rounded-xl bg-[#1F2C34] hover:bg-[#2A3942] text-white text-xs font-bold flex items-center justify-center gap-2 transition active:scale-[0.99]"
                >
                  <Download className="h-4 w-4" />
                  Download recording
                </a>
              </div>
            )}

            <button
              type="button"
              onClick={dismissCallSummary}
              className="mt-4 h-11 w-full rounded-2xl bg-[#3B6FE0] hover:bg-[#2A54BF] text-white text-sm font-bold transition active:scale-[0.99]"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </>
  )
}
