'use client'

import React, { useState, useEffect, useRef, useCallback } from 'react'
import {
  Phone,
  PhoneOff,
  PhoneIncoming,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  User,
  Shield,
  Loader2,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { toast } from 'sonner'
import { ringbackPlayer, incomingRingPlayer } from '@/lib/notifications'
import { AuthedUser } from '@/components/mapstar/login-signup-dialog'

export interface CallTarget {
  calleeId: string
  calleeName: string
  channelId: string
  calleeRole?: string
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

const ICE_SERVERS: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
    { urls: 'stun:stun4.l.google.com:19302' },
    { urls: 'stun:stun.services.mozilla.com' },
    // TURN relay servers — critical for symmetric NAT (mobile carriers like MTN, Airtel, Glo)
    {
      urls: 'turn:openrelay.metered.ca:80',
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
    {
      urls: 'turn:openrelay.metered.ca:443',
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
    {
      urls: 'turn:openrelay.metered.ca:443?transport=tcp',
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
  ],
  iceCandidatePoolSize: 10,
}

export default function CallOverlay({ user, activeCallTarget, onCallClosed }: CallOverlayProps) {
  const [callState, setCallState] = useState<CallState>('IDLE')
  const [callId, setCallId] = useState<string | null>(null)
  const [peerName, setPeerName] = useState<string>('')
  const [peerRole, setPeerRole] = useState<string>('TENANT')
  const [duration, setDuration] = useState<number>(0)
  const [micMuted, setMicMuted] = useState<boolean>(false)
  const [speakerMuted, setSpeakerMuted] = useState<boolean>(false)
  const [incomingCallData, setIncomingCallData] = useState<any>(null)

  const peerConnRef = useRef<RTCPeerConnection | null>(null)
  const localStreamRef = useRef<MediaStream | null>(null)
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null)
  const timerRef = useRef<any>(null)
  const pollTimerRef = useRef<any>(null)
  const incomingPollTimerRef = useRef<any>(null)
  const lastSignalTimestampRef = useRef<number>(0)
  const isEndingRef = useRef<boolean>(false)
  const candidateQueueRef = useRef<any[]>([])
  const emptyIncomingCountRef = useRef<number>(0)
  const callStateRef = useRef<CallState>(callState)

  useEffect(() => {
    callStateRef.current = callState
  }, [callState])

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
  const cleanupCall = useCallback(() => {
    ringbackPlayer.stop()
    incomingRingPlayer.stop()
    candidateQueueRef.current = []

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

    lastSignalTimestampRef.current = 0
  }, [])

  // --------------------------------------------------------------------------
  // End active call
  // --------------------------------------------------------------------------
  const handleEndCall = useCallback(
    async (triggerApi = true) => {
      if (isEndingRef.current) return
      isEndingRef.current = true

      setCallState('ENDED')
      cleanupCall()

      if (triggerApi && callId) {
        try {
          await fetch('/api/call', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'end',
              callId,
              userId: user?.id,
              duration,
            }),
          })
        } catch {}
      }

      setTimeout(() => {
        setCallState('IDLE')
        setCallId(null)
        setIncomingCallData(null)
        setDuration(0)
        isEndingRef.current = false
        onCallClosed()
      }, 1500)
    },
    [callId, user, duration, cleanupCall, onCallClosed]
  )

  // --------------------------------------------------------------------------
  // Reject incoming call
  // --------------------------------------------------------------------------
  const handleRejectCall = useCallback(async () => {
    incomingRingPlayer.stop()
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
            userId: user?.id,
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
  // Setup RTCPeerConnection and audio
  // --------------------------------------------------------------------------
  const setupPeerConnection = useCallback(
    async (activeId: string): Promise<RTCPeerConnection> => {
      const pc = new RTCPeerConnection(ICE_SERVERS)
      peerConnRef.current = pc

      // 1. Get microphone audio stream
      if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        toast.error('Voice calling is not supported in this browser environment.')
        handleEndCall(true)
        throw new Error('getUserMedia not supported')
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        })
        localStreamRef.current = stream
        stream.getTracks().forEach((track) => {
          track.enabled = true  // Ensure audio track is enabled (not muted)
          pc.addTrack(track, stream)
        })
      } catch (err: any) {
        console.warn('[WebRTC getUserMedia error]', err)
        toast.error('Microphone permission required for calls. Please grant microphone access in Settings or your browser.')
        handleEndCall(true)
        throw err
      }

      // 2. Handle remote audio track (supports both stream and track events)
      // Robust autoplay handling: prime audio on user gesture, retry on block
      pc.ontrack = (event) => {
        const audioEl = remoteAudioRef.current
        if (!audioEl) return

        // Assign the remote stream/track to the audio element
        if (event.streams && event.streams[0]) {
          audioEl.srcObject = event.streams[0]
        } else if (event.track) {
          audioEl.srcObject = new MediaStream([event.track])
        }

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
              userId: user?.id,
            }),
          }).catch(() => {})
        }
      }

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          ringbackPlayer.stop()
          incomingRingPlayer.stop()
          setCallState('CONNECTED')
          // Double-ensure remote audio is playing when WebRTC media connection is established
          if (remoteAudioRef.current && remoteAudioRef.current.srcObject) {
            remoteAudioRef.current.muted = false
            remoteAudioRef.current.volume = 1.0
            remoteAudioRef.current.play().catch(() => {})
          }
        } else if (
          pc.connectionState === 'disconnected' ||
          pc.connectionState === 'failed' ||
          pc.connectionState === 'closed'
        ) {
          if (
            callStateRef.current === 'CONNECTED' ||
            callStateRef.current === 'CONNECTING' ||
            callStateRef.current === 'OUTGOING_CALLING'
          ) {
            handleEndCall(false)
          }
        }
      }

      pc.oniceconnectionstatechange = () => {
        if (
          pc.iceConnectionState === 'disconnected' ||
          pc.iceConnectionState === 'failed' ||
          pc.iceConnectionState === 'closed'
        ) {
          if (
            callStateRef.current === 'CONNECTED' ||
            callStateRef.current === 'CONNECTING' ||
            callStateRef.current === 'OUTGOING_CALLING'
          ) {
            handleEndCall(false)
          }
        }
      }

      return pc
    },
    [handleEndCall]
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

      try {
        setCallState('OUTGOING_CALLING')
        setPeerName(target.calleeName)
        setPeerRole(target.calleeRole || 'USER')
        ringbackPlayer.start()

        // *** AUTOPLAY UNLOCK: Prime the remote audio element synchronously during
        // this user-initiated click so the browser marks it as gesture-activated.
        // When ontrack fires later (asynchronously), play() will succeed. ***
        if (remoteAudioRef.current) {
          remoteAudioRef.current.muted = false
          remoteAudioRef.current.volume = 1.0
          remoteAudioRef.current.play().catch(() => {})
        }

        // 1. Initiate call on backend
        const res = await fetch('/api/call', {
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
        setCallId(activeId)

        // 2. Setup WebRTC PeerConnection
        const pc = await setupPeerConnection(activeId)

        // 3. Create SDP Offer (explicitly request inbound audio)
        const offer = await pc.createOffer({ offerToReceiveAudio: true })
        await pc.setLocalDescription(offer)

        // 4. Send SDP Offer
        await fetch('/api/call', {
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
      } catch (err: any) {
        ringbackPlayer.stop()
        setCallState('ENDED')
        toast.error('Voice call setup failed: ' + (err.message || 'Error'))
        setTimeout(() => {
          setCallState('IDLE')
          onCallClosed()
        }, 1500)
      }
    },
    [user, setupPeerConnection, onCallClosed]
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
      incomingRingPlayer.stop()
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

      try {
        // 1. Tell backend we accepted
        await fetch('/api/call', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'accept',
            callId: activeId,
            userId: user?.id,
          }),
        })

        // 2. Setup PeerConnection
        const pc = await setupPeerConnection(activeId)

        // 3. Poll to receive the caller's offer (with retry to avoid race conditions)
        let offerProcessed = false
        for (let attempt = 0; attempt < 5; attempt++) {
          const pollRes = await fetch(
            `/api/call?action=poll&callId=${activeId}&since=0&userId=${encodeURIComponent(user?.id || '')}`
          )
          if (pollRes.ok) {
            const pollData = await pollRes.json()
            const offerSignal = (pollData.signals || []).find((s: any) => s.type === 'offer')
            if (offerSignal && offerSignal.payload) {
              await pc.setRemoteDescription(new RTCSessionDescription(offerSignal.payload))
              await flushCandidateQueue(pc)

              // Also apply any ICE candidates that arrived in this same poll response
              const candidateSignals = (pollData.signals || []).filter(
                (s: any) => s.type === 'candidate' && s.payload
              )
              for (const cs of candidateSignals) {
                try {
                  await pc.addIceCandidate(new RTCIceCandidate(cs.payload))
                } catch {}
              }

              const answer = await pc.createAnswer()
              await pc.setLocalDescription(answer)

              // Send answer back to caller
              await fetch('/api/call', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  action: 'signal',
                  callId: activeId,
                  type: 'answer',
                  payload: serializeSessionDescription(answer),
                  userId: user?.id,
                }),
              })
              setCallState('CONNECTED')
              offerProcessed = true
              break
            }
          }
          if (!offerProcessed && attempt < 4) {
            await new Promise((r) => setTimeout(r, 600))
          }
        }
      } catch (err: any) {
        toast.error('Failed to answer call: ' + (err.message || 'Error'))
        handleEndCall(true)
      }
    },
    [incomingCallData, callId, user, setupPeerConnection, handleEndCall, flushCandidateQueue]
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
              setCallId(urlCallId)
              setPeerName(data.call.callerName || 'Caller')
              setPeerRole('CALLER')
              setIncomingCallData(data.call)

              if (shouldAutoAnswer) {
                handleAcceptCall(urlCallId)
              } else {
                setCallState('INCOMING_RINGING')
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
        const { callId: alertId, callerName: alertName, channelId: alertChannel, autoAnswer } = event.data
        if (alertId && (callStateRef.current === 'IDLE' || callStateRef.current === 'INCOMING_RINGING')) {
          setCallId(alertId)
          setPeerName(alertName || 'Caller')
          setPeerRole('CALLER')
          setIncomingCallData({
            callId: alertId,
            callerName: alertName,
            channelId: alertChannel,
            status: 'RINGING',
          })

          if (autoAnswer) {
            handleAcceptCall(alertId)
          } else {
            setCallState('INCOMING_RINGING')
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
      try {
        const res = await fetch(`/api/call?action=incoming&userId=${encodeURIComponent(user.id)}`)
        if (res.ok) {
          const data = await res.json()
          if (data.incomingCall && callState === 'IDLE') {
            emptyIncomingCountRef.current = 0
            setIncomingCallData(data.incomingCall)
            setCallId(data.incomingCall.callId)
            setPeerName(data.incomingCall.callerName)
            setPeerRole('CALLER')
            setCallState('INCOMING_RINGING')
            incomingRingPlayer.start()
          } else if (data.incomingCall && callState === 'INCOMING_RINGING') {
            emptyIncomingCountRef.current = 0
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

    incomingPollTimerRef.current = setInterval(pollIncoming, 2000)
    pollIncoming()
    return () => {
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

    const pollSignals = async () => {
      try {
        const userIdParam = user?.id ? `&userId=${encodeURIComponent(user.id)}` : ''
        const res = await fetch(
          `/api/call?action=poll&callId=${callId}&since=${lastSignalTimestampRef.current}${userIdParam}`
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
          if (data.call.status === 'CONNECTED') {
            ringbackPlayer.stop()
            incomingRingPlayer.stop()
            if (callState === 'OUTGOING_CALLING' || callState === 'CONNECTING' || callState === 'INCOMING_RINGING') {
              setCallState('CONNECTED')
            }
          }
        }

        const pc = peerConnRef.current
        if (data.signals && data.signals.length > 0) {
          for (const s of data.signals) {
            if (s.timestamp > lastSignalTimestampRef.current) {
              lastSignalTimestampRef.current = s.timestamp
            }

            if (s.type === 'end') {
              if (callStateRef.current !== 'ENDED' && callStateRef.current !== 'IDLE') {
                handleEndCall(false)
              }
              return
            }

            if (!pc) continue

            if (s.type === 'offer' && (pc.signalingState === 'stable' || pc.signalingState === 'have-remote-offer')) {
              try {
                await pc.setRemoteDescription(new RTCSessionDescription(s.payload))
                await flushCandidateQueue(pc)
                const answer = await pc.createAnswer()
                await pc.setLocalDescription(answer)
                await fetch('/api/call', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    action: 'signal',
                    callId,
                    type: 'answer',
                    payload: serializeSessionDescription(answer),
                    userId: user?.id,
                  }),
                })
                setCallState('CONNECTED')
              } catch {}
            } else if (s.type === 'answer' && (pc.signalingState === 'have-local-offer' || pc.signalingState !== 'stable')) {
              try {
                await pc.setRemoteDescription(new RTCSessionDescription(s.payload))
                await flushCandidateQueue(pc)
                ringbackPlayer.stop()
                setCallState('CONNECTED')
                // Ensure remote audio is playing after answer is processed (caller side)
                if (remoteAudioRef.current && remoteAudioRef.current.srcObject) {
                  remoteAudioRef.current.muted = false
                  remoteAudioRef.current.volume = 1.0
                  remoteAudioRef.current.play().catch(() => {})
                }
              } catch {}
            } else if (s.type === 'candidate') {
              if (!pc.remoteDescription || !pc.remoteDescription.type) {
                candidateQueueRef.current.push(s.payload)
              } else {
                try {
                  await pc.addIceCandidate(new RTCIceCandidate(s.payload))
                } catch {}
              }
            }
          }
        }
      } catch {}
    }

    pollTimerRef.current = setInterval(pollSignals, 1000)
    return () => {
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current)
      }
    }
  }, [callId, callState, user, handleEndCall, onCallClosed])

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
  // Toggle Speaker / Remote Audio
  // --------------------------------------------------------------------------
  const toggleSpeaker = () => {
    if (remoteAudioRef.current) {
      remoteAudioRef.current.muted = !remoteAudioRef.current.muted
      setSpeakerMuted(remoteAudioRef.current.muted)
    }
  }

  // Format MM:SS
  const formatDuration = (secs: number) => {
    const m = Math.floor(secs / 60)
      .toString()
      .padStart(2, '0')
    const s = (secs % 60).toString().padStart(2, '0')
    return `${m}:${s}`
  }

  if (callState === 'IDLE') {
    return <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />
  }

  return (
    <>
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {/* Floating / Full WhatsApp-style call card overlay */}
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
        <div className="w-full max-w-sm rounded-3xl bg-[#090D18] border border-slate-800 text-white shadow-2xl p-6 flex flex-col items-center justify-between min-h-[460px] relative overflow-hidden">
          {/* Subtle background glow */}
          <div className="absolute -top-24 -left-24 w-48 h-48 rounded-full bg-[#78350F]/20 blur-3xl pointer-events-none" />
          <div className="absolute -bottom-24 -right-24 w-48 h-48 rounded-full bg-emerald-500/10 blur-3xl pointer-events-none" />

          {/* Top Status & End-to-End Encryption Banner */}
          <div className="w-full flex flex-col items-center gap-1.5 z-10">
            <div className="flex items-center gap-1 text-[11px] text-amber-200/70">
              <Shield className="h-3 w-3 text-amber-400" />
              <span>Mapstar Private Voice Call</span>
            </div>
            <p className="text-xs font-semibold tracking-wide uppercase text-slate-400">
              {callState === 'OUTGOING_CALLING' && 'Ringing...'}
              {callState === 'INCOMING_RINGING' && 'Incoming Call...'}
              {callState === 'CONNECTING' && 'Connecting audio...'}
              {callState === 'CONNECTED' && (
                <span className="text-emerald-400 flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                  {formatDuration(duration)}
                </span>
              )}
              {callState === 'BUSY' && <span className="text-amber-400">User is Busy</span>}
              {callState === 'REJECTED' && <span className="text-rose-400">Call Declined</span>}
              {callState === 'ENDED' && <span className="text-slate-400">Call Ended</span>}
            </p>
          </div>

          {/* Center: Avatar & Caller Info */}
          <div className="flex flex-col items-center gap-3 my-6 z-10">
            <div className="relative">
              {/* Pulsing ring animation while ringing or connected */}
              {(callState === 'OUTGOING_CALLING' ||
                callState === 'INCOMING_RINGING' ||
                callState === 'CONNECTED') && (
                <div className="absolute inset-0 rounded-full bg-[#78350F]/40 animate-ping opacity-60" />
              )}
              <div className="h-24 w-24 rounded-full bg-gradient-to-tr from-[#78350F] to-amber-700 flex items-center justify-center border-4 border-slate-800 shadow-xl relative z-10">
                <User className="h-12 w-12 text-amber-100" />
              </div>
            </div>

            <div className="text-center">
              <h2 className="text-xl font-bold text-white tracking-tight">{peerName}</h2>
              <div className="mt-1 flex items-center justify-center gap-1.5">
                <Badge
                  variant="outline"
                  className="bg-slate-900/80 border-slate-700 text-amber-200 text-[10px] px-2 py-0.5"
                >
                  {peerRole}
                </Badge>
                <span className="text-[11px] text-slate-400">Direct In-App Call</span>
              </div>
            </div>
          </div>

          {/* Bottom Call Controls */}
          <div className="w-full flex items-center justify-around z-10 pt-4 border-t border-slate-800/80">
            {/* INCOMING CALL ACTIONS */}
            {callState === 'INCOMING_RINGING' && (
              <div className="w-full flex items-center justify-around">
                {/* Decline Button (Red) */}
                <button
                  onClick={handleRejectCall}
                  className="flex flex-col items-center gap-1.5 group transition"
                  title="Decline Call"
                >
                  <div className="h-14 w-14 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center shadow-lg shadow-rose-900/40 transition-transform active:scale-95">
                    <PhoneOff className="h-6 w-6" />
                  </div>
                  <span className="text-[11px] text-slate-300 font-medium">Decline</span>
                </button>

                {/* Accept Button (Green) */}
                <button
                  type="button"
                  onClick={() => handleAcceptCall()}
                  className="flex flex-col items-center gap-1.5 group transition"
                  title="Accept Call"
                >
                  <div className="h-14 w-14 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center shadow-lg shadow-emerald-900/40 animate-bounce transition-transform active:scale-95">
                    <Phone className="h-6 w-6" />
                  </div>
                  <span className="text-[11px] text-emerald-400 font-semibold">Accept</span>
                </button>
              </div>
            )}

            {/* ACTIVE / OUTGOING CONTROLS */}
            {callState !== 'INCOMING_RINGING' && (
              <div className="w-full flex items-center justify-around">
                {/* Mute Mic */}
                <button
                  onClick={toggleMic}
                  disabled={callState !== 'CONNECTED'}
                  className={`flex flex-col items-center gap-1.5 group transition ${
                    callState !== 'CONNECTED' ? 'opacity-40 cursor-not-allowed' : ''
                  }`}
                  title={micMuted ? 'Unmute Mic' : 'Mute Mic'}
                >
                  <div
                    className={`h-12 w-12 rounded-full flex items-center justify-center border transition ${
                      micMuted
                        ? 'bg-amber-600 text-white border-amber-500'
                        : 'bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700'
                    }`}
                  >
                    {micMuted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
                  </div>
                  <span className="text-[10px] text-slate-400">
                    {micMuted ? 'Unmute' : 'Mute'}
                  </span>
                </button>

                {/* End Call Button (Red) */}
                <button
                  onClick={() => handleEndCall(true)}
                  className="flex flex-col items-center gap-1.5 group transition"
                  title="End Call"
                >
                  <div className="h-14 w-14 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center shadow-lg shadow-rose-900/40 transition-transform active:scale-95">
                    <PhoneOff className="h-6 w-6" />
                  </div>
                  <span className="text-[10px] text-rose-300 font-semibold">End Call</span>
                </button>

                {/* Speaker Toggle */}
                <button
                  onClick={toggleSpeaker}
                  disabled={callState !== 'CONNECTED'}
                  className={`flex flex-col items-center gap-1.5 group transition ${
                    callState !== 'CONNECTED' ? 'opacity-40 cursor-not-allowed' : ''
                  }`}
                  title={speakerMuted ? 'Unmute Speaker' : 'Mute Speaker'}
                >
                  <div
                    className={`h-12 w-12 rounded-full flex items-center justify-center border transition ${
                      speakerMuted
                        ? 'bg-amber-600 text-white border-amber-500'
                        : 'bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700'
                    }`}
                  >
                    {speakerMuted ? (
                      <VolumeX className="h-5 w-5" />
                    ) : (
                      <Volume2 className="h-5 w-5" />
                    )}
                  </div>
                  <span className="text-[10px] text-slate-400">
                    {speakerMuted ? 'Unmute Spk' : 'Speaker'}
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  )
}
