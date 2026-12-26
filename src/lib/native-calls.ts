'use client'

import { toast } from 'sonner'

/**
 * Native (Capacitor Android/iOS) calling bridge.
 *
 * On web/PWA this is a no-op (service-worker Web Push handles ringing).
 * In the native shells it connects platform events to the existing call
 * overlay via window CustomEvents:
 *   - 'mapstar-incoming-call'  { callId, callerName, channelId, video, autoAnswer }
 *   - 'mapstar-call-control'   { action: 'reject' | 'end', callId }
 * Sources: @capacitor/push-notifications listeners (FCM/APNs payloads) and the
 * custom NativeCall plugin (iOS CallKit / Android telecom hand-offs), plus a
 * localStorage pending hand-off for cold starts.
 */

export interface NativeIncomingCall {
  callId: string
  callerName?: string
  channelId?: string
  video?: boolean
  autoAnswer?: boolean
  controlAction?: string
}

const PENDING_CALL_KEY = 'mapstar_pending_native_call'

export function isNativePlatform(): boolean {
  if (typeof window === 'undefined') return false
  const cap = (window as any).Capacitor
  return Boolean(cap?.isNativePlatform?.())
}

/** Installed native APK version via the Android bridge (MainActivity),
 *  compared against /downloads/version.json to offer APK updates in
 *  Settings. Null on web / older builds without the bridge methods. */
export function getNativeAppVersion(): { versionCode: number; versionName: string } | null {
  if (typeof window === 'undefined') return null
  try {
    const bridge = (window as any).MapstarNative
    if (!bridge?.getVersionCode) return null
    return {
      versionCode: Number(bridge.getVersionCode()) || 0,
      versionName: String(bridge.getVersionName?.() || ''),
    }
  } catch {
    return null
  }
}

function toIncomingCall(data: any, autoAnswer = false): NativeIncomingCall | null {
  // Dismiss pushes carry a callId too — they end a call, never start one.
  if (data?.type === 'DISMISS_CALL' || data?.type === 'CALL_ENDED') return null
  const callId = data?.callId ? String(data.callId) : ''
  if (!callId) return null
  return {
    callId,
    callerName: data.callerName ? String(data.callerName) : undefined,
    channelId: data.channelId ? String(data.channelId) : undefined,
    video: data.video === true || data.video === 'true',
    autoAnswer,
  }
}

export function dispatchIncomingCall(detail: NativeIncomingCall) {
  if (typeof window === 'undefined') return
  try {
    ;(window as any).__mapstarCallAck = true
  } catch {}
  try {
    localStorage.setItem(PENDING_CALL_KEY, JSON.stringify(detail))
  } catch {}
  window.dispatchEvent(new CustomEvent('mapstar-incoming-call', { detail }))
}

export function consumePendingNativeCall(): NativeIncomingCall | null {
  if (typeof window === 'undefined') return null
  // Native hand-off first: survives cold starts where the JS event fired
  // before listeners existed (activity launched by Telecom/notification).
  try {
    const bridge = (window as any).MapstarNative
    const raw = bridge?.getPendingCall?.()
    if (typeof raw === 'string' && raw) {
      const parsed = JSON.parse(raw)
      if (parsed?.callId) return parsed
    }
  } catch {}
  try {
    const raw = localStorage.getItem(PENDING_CALL_KEY)
    if (!raw) return null
    localStorage.removeItem(PENDING_CALL_KEY)
    const parsed = JSON.parse(raw)
    return parsed?.callId ? parsed : null
  } catch {
    return null
  }
}

async function rejectCall(callId: string) {
  try {
    await fetch('/api/call', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'reject', callId }),
    })
  } catch {}
}

/**
 * Initialize native push + call bridges for a signed-in user.
 * Safe to call on web (returns false immediately) and safe to call repeatedly.
 */
let nativeListenersReady = false
let nativePluginListenersReady = false
let nativeCurrentUserId: string | undefined

async function postNativeTokens(body: Record<string, string>) {
  // One retry: a registration POST that fails (e.g. session still restoring
  // on cold start) otherwise silently leaves the server with no device
  // token and closed-app pushes go nowhere.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch('/api/push-subscription', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (res.ok) return
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 1500))
        continue
      }
      console.warn('[native-calls] push token registration failed:', res.status)
    } catch (err) {
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 1500))
        continue
      }
      console.warn('[native-calls] push token registration error:', err)
    }
  }
}

/** Ask Android to exempt Mapstar from battery optimization so closed-app
 *  call pushes are delivered promptly (native bridge; no-op on web). */
export function openNativeBatterySettings() {
  try {
    ;(window as any).MapstarNative?.openBatteryOptimizationSettings?.()
  } catch {}
}

/** Diagnostic: ring via the native foreground-service surface (same path as
 *  a closed-app FCM call) without needing a second device/server push. */
export function testNativeRing() {
  try {
    ;(window as any).MapstarNative?.testIncomingRing?.()
  } catch {}
}

export interface NativeCallStatus {
  notifications: boolean
  manageOwnCalls: boolean
  telecomRegistered: boolean
  telecomEnabled: boolean
  fullScreenIntent: boolean
  batteryExempt: boolean
}

/** Snapshot of device-side ringing prerequisites (native bridge). */
export function getNativeCallStatus(): NativeCallStatus | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = (window as any).MapstarNative?.getCallStatus?.()
    if (typeof raw !== 'string' || !raw) return null
    const p = JSON.parse(raw)
    return {
      notifications: Boolean(p.notifications),
      manageOwnCalls: Boolean(p.manageOwnCalls),
      telecomRegistered: Boolean(p.telecomRegistered),
      telecomEnabled: Boolean(p.telecomEnabled),
      fullScreenIntent: Boolean(p.fullScreenIntent),
      batteryExempt: Boolean(p.batteryExempt),
    }
  } catch {
    return null
  }
}

/** Open this app's system notification settings page. */
export function openNativeNotificationSettings() {
  try {
    ;(window as any).MapstarNative?.openNotificationSettings?.()
  } catch {}
}

/** Silence native ringing surfaces (used on answer/decline in the web
 *  overlay so sound/FGS stop immediately). No-op on web. */
export function stopNativeRinging() {
  try {
    ;(window as any).MapstarNative?.stopRinging?.()
  } catch {}
}

/** Open the system full-screen-intent permission page (Android 14+) so
 *  incoming calls can take over the lock screen. */
export function openNativeFullScreenSettings() {
  try {
    ;(window as any).MapstarNative?.openFullScreenIntentSettings?.()
  } catch {}
}

/** Mint a fresh per-device watcher token (replaces the previous one) and
 *  hand it to the native PersistentCallService, which polls
 *  /api/native/incoming so calls ring even when FCM delivery is blocked. */
async function ensurePersistentRingToken() {
  try {
    const bridge = (window as any).MapstarNative
    if (!bridge?.storeDeviceToken || !nativeCurrentUserId) return
    const res = await fetch('/api/push-subscription', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'mint-device-token' }),
    })
    if (!res.ok) return
    const d = await res.json().catch(() => null)
    if (d?.deviceToken) {
      bridge.storeDeviceToken(nativeCurrentUserId, String(d.deviceToken))
    }
  } catch {}
}

/** Stop the persistent watcher + forget its credential (call at logout). */
export function clearNativeDeviceToken() {
  try {
    ;(window as any).MapstarNative?.clearDeviceToken?.()
  } catch {}
}

export async function initNativeCalling(userId?: string): Promise<boolean> {
  if (!isNativePlatform()) return false
  nativeCurrentUserId = userId

  try {
    const { PushNotifications } = await import('@capacitor/push-notifications')

    let permStatus = await PushNotifications.checkPermissions().catch(() => null)
    if (!permStatus || permStatus.receive === 'prompt' || permStatus.receive === 'prompt-with-rationale') {
      permStatus = await PushNotifications.requestPermissions().catch(() => permStatus)
    }
    if (permStatus?.receive !== 'granted') return false

    if (!nativeListenersReady) {
      nativeListenersReady = true
      // Listeners BEFORE register(): the 'registration' token event can fire
      // during register() and would be missed if attached afterwards.
      await PushNotifications.addListener('registration', async (token: any) => {
        const value = token?.value
        if (!value) return
        try {
          localStorage.setItem('mapstar_fcm_token', String(value))
        } catch {}
        if (nativeCurrentUserId) {
          await postNativeTokens({ userId: nativeCurrentUserId, fcmToken: String(value) })
        }
      })

      await PushNotifications.addListener('pushNotificationReceived', (notification: any) => {
        const data = notification?.data || {}
        if (data?.type === 'DISMISS_CALL' || data?.type === 'CALL_ENDED') {
          window.dispatchEvent(
            new CustomEvent('mapstar-call-control', {
              detail: { action: 'end', callId: data?.callId ? String(data.callId) : '' },
            }),
          )
          return
        }
        const incoming = toIncomingCall(data)
        if (incoming) dispatchIncomingCall(incoming)
      })

      await PushNotifications.addListener('pushNotificationActionPerformed', (action: any) => {
        const data = action?.notification?.data || {}
        const actionId = String(action?.actionId || '')
        if (actionId === 'decline' && data?.callId) {
          void rejectCall(String(data.callId))
          return
        }
        const incoming = toIncomingCall(data, actionId === 'answer')
        if (incoming) dispatchIncomingCall(incoming)
      })
    } else if (nativeCurrentUserId) {
      // Re-init (e.g. account switch): make sure the device token is also
      // registered under the current user, not only the previous one.
      try {
        const cached = localStorage.getItem('mapstar_fcm_token')
        if (cached) {
          await postNativeTokens({ userId: nativeCurrentUserId, fcmToken: cached })
        }
      } catch {}
    }

    await PushNotifications.register().catch(() => {})

    // Supabase Realtime config for the watcher's persistent socket.
    try {
      const bridge = (window as any).MapstarNative
      const supaUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
      const supaKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
      if (bridge?.storeRealtimeConfig && supaUrl && supaKey) {
        bridge.storeRealtimeConfig(supaUrl, supaKey)
      }
    } catch {}

    // Persistent watcher credential (closed-app ringing without FCM).
    await ensurePersistentRingToken()

    // iOS: upload the PushKit VoIP token so the server can target VoIP pushes.
    try {
      const plugin = (window as any).Capacitor?.Plugins?.NativeCall
      if (plugin?.getVoipToken && nativeCurrentUserId) {
        const res = await plugin.getVoipToken({}).catch(() => null)
        const voipToken = res?.token ? String(res.token) : ''
        if (voipToken) {
          await postNativeTokens({ userId: nativeCurrentUserId, voipToken })
        }
      }
    } catch {}

    // Custom NativeCall plugin (CallKit on iOS / telecom on Android), if present.
    try {
      const plugin = (window as any).Capacitor?.Plugins?.NativeCall
      if (plugin) {
        if (typeof plugin.addListener === 'function' && !nativePluginListenersReady) {
          nativePluginListenersReady = true
          plugin.addListener('callAnswer', (data: any) => {
            const incoming = toIncomingCall(data, true)
            if (incoming) dispatchIncomingCall(incoming)
          })
          plugin.addListener('callReject', (data: any) => {
            const callId = data?.callId ? String(data.callId) : ''
            if (callId) {
              void rejectCall(callId)
              window.dispatchEvent(
                new CustomEvent('mapstar-call-control', { detail: { action: 'reject', callId } }),
              )
            }
          })
          plugin.addListener('callEnd', (data: any) => {
            const callId = data?.callId ? String(data.callId) : ''
            if (callId) {
              window.dispatchEvent(
                new CustomEvent('mapstar-call-control', { detail: { action: 'end', callId } }),
              )
            }
          })
        }
        if (typeof plugin.getPendingCall === 'function') {
          const pending = await plugin.getPendingCall().catch(() => null)
          const incoming = toIncomingCall(pending?.call ?? pending, Boolean(pending?.autoAnswer))
          if (incoming) dispatchIncomingCall(incoming)
        }
      }
    } catch {}

    return true
  } catch {
    return false
  }
}

/**
 * Ask for microphone (and camera for video) permission from a call-button
 * tap. Calling this synchronously inside the click handler keeps the
 * browser permission prompt tied to the user gesture (required on Safari).
 * Returns true when media access is available (video may degrade to
 * voice-only when no camera exists); false after showing guidance.
 */
/**
 * Take the user to the exact OS page where this app's permissions can be
 * re-enabled: native shells open the system App Settings page (Android
 * ACTION_APPLICATION_DETAILS_SETTINGS / iOS openSettingsURLString via the
 * NativeCall plugin or the Android MapstarNative JS bridge); web falls back
 * to the in-app Device & Hardware Controls tab.
 */
export async function openNativePermissionSettings() {
  if (typeof window === 'undefined') return
  try {
    const jsBridge = (window as any).MapstarNative
    if (jsBridge?.openPermissionSettings) {
      jsBridge.openPermissionSettings('media')
      return
    }
  } catch {}
  try {
    const plugin = (window as any).Capacitor?.Plugins?.NativeCall
    if (plugin?.openPermissionSettings) {
      await plugin.openPermissionSettings({})
      return
    }
  } catch {}
  openSettingsTab()
}

/** Ask the app shell to switch to the Settings tab (Device & Hardware Controls). */
export function openSettingsTab() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('mapstar-open-settings'))
  }
}

async function queryMediaPermission(name: 'microphone' | 'camera'): Promise<PermissionState | null> {
  try {
    if (!('permissions' in navigator) || !navigator.permissions?.query) return null
    const res = await navigator.permissions.query({ name: name as any })
    return res.state
  } catch {
    return null
  }
}

export async function requestCallMediaPermission(wantVideo: boolean): Promise<boolean> {
  if (typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    toast.error('Voice/video calling is not supported in this browser.')
    return false
  }

  // Browser policy: once access is DENIED, getUserMedia can never re-prompt —
  // the site must first be unblocked in browser site settings. Detect that
  // state up front and route the user straight to the unblock guidance
  // instead of silently failing call setup.
  const micState = await queryMediaPermission('microphone')
  const cameraState = wantVideo ? await queryMediaPermission('camera') : 'granted'
  if (micState === 'denied' || cameraState === 'denied') {
    toast.error(
      'Microphone/camera access is blocked for Mapstar. Open App Settings to allow it, then try again.',
      {
        duration: 9000,
        action: { label: 'Open App Settings', onClick: () => { void openNativePermissionSettings() } },
      },
    )
    return false
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: wantVideo ? { facingMode: 'user' } : false,
    })
    stream.getTracks().forEach((track) => track.stop())
    return true
  } catch (err: any) {
    if (wantVideo && (err?.name === 'NotFoundError' || err?.name === 'OverconstrainedError')) {
      try {
        const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true })
        audioStream.getTracks().forEach((track) => track.stop())
        return true
      } catch {}
    }
    if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
      toast.error(
        'Permission denied — allow microphone/camera when asked, or open App Settings to enable them, then try again.',
        {
          duration: 9000,
          action: { label: 'Open App Settings', onClick: () => { void openNativePermissionSettings() } },
        },
      )
    } else {
      toast.error('Could not access microphone/camera: ' + (err?.message || 'Error'))
    }
    return false
  }
}

/** Tell the native layer a call is outgoing (system UI / call log integration). */
export async function reportOutgoingCallNative(callId: string, video: boolean) {
  try {
    const plugin = (window as any).Capacitor?.Plugins?.NativeCall
    if (plugin?.reportOutgoingCall) {
      await plugin.reportOutgoingCall({ callId, video })
    }
  } catch {}
}

/** Tell the native layer a call finished (dismiss system call UI). */
export async function endNativeCall(callId: string) {
  try {
    const plugin = (window as any).Capacitor?.Plugins?.NativeCall
    if (plugin?.endCall) {
      await plugin.endCall({ callId })
    }
  } catch {}
}
