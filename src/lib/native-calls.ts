'use client'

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
}

const PENDING_CALL_KEY = 'mapstar_pending_native_call'

export function isNativePlatform(): boolean {
  if (typeof window === 'undefined') return false
  const cap = (window as any).Capacitor
  return Boolean(cap?.isNativePlatform?.())
}

function toIncomingCall(data: any, autoAnswer = false): NativeIncomingCall | null {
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
export async function initNativeCalling(userId?: string): Promise<boolean> {
  if (!isNativePlatform()) return false

  try {
    const { PushNotifications } = await import('@capacitor/push-notifications')

    let permStatus = await PushNotifications.checkPermissions().catch(() => null)
    if (!permStatus || permStatus.receive === 'prompt' || permStatus.receive === 'prompt-with-rationale') {
      permStatus = await PushNotifications.requestPermissions().catch(() => permStatus)
    }
    if (permStatus?.receive !== 'granted') return false

    await PushNotifications.register().catch(() => {})

    await PushNotifications.addListener('registration', async (token: any) => {
      const value = token?.value
      if (!value) return
      try {
        localStorage.setItem('mapstar_fcm_token', String(value))
      } catch {}
      if (userId) {
        await fetch('/api/push-subscription', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId, fcmToken: String(value) }),
        }).catch(() => {})
      }
    })

    await PushNotifications.addListener('pushNotificationReceived', (notification: any) => {
      const incoming = toIncomingCall(notification?.data)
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

    // Custom NativeCall plugin (CallKit on iOS / telecom on Android), if present.
    try {
      const plugin = (window as any).Capacitor?.Plugins?.NativeCall
      if (plugin) {
        if (typeof plugin.addListener === 'function') {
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
