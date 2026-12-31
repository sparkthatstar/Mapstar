'use client'

import { useEffect, useRef, useState, useCallback } from 'react'
import { Bell, MessageSquare, X } from 'lucide-react'
import { toast } from 'sonner'
import { AuthedUser } from '@/components/mapstar/login-signup-dialog'
import {
  dispatchAppNotification,
  isThreadMuted,
  playMessageChime,
  registerServiceWorker,
  requestNotificationPermission,
  subscribeUserToPush,
} from '@/lib/notifications'
import { subscribeRealtimePokes, userRealtimeTopic } from '@/lib/group-realtime-client'
import { GLOBAL_REFRESH_EVENT } from '@/components/mapstar/invisible-auto-refresh'

interface NotificationManagerProps {
  user: AuthedUser | null
  activeChatChannelId?: string | null
  onNavigateConversation?: (channelId: string, tab?: string) => void
}

export default function NotificationManager({
  user,
  activeChatChannelId,
  onNavigateConversation,
}: NotificationManagerProps) {
  const lastCheckTimeRef = useRef<number>(Date.now() - 10000)
  const isPollingRef = useRef<boolean>(false)
  const knownNotifIdsRef = useRef<Set<string>>(new Set())
  const [permissionState, setPermissionState] = useState<NotificationPermission>('default')
  const [showPromptBanner, setShowPromptBanner] = useState(false)

  // 1. Initial setup: Register Service Worker and check permissions
  useEffect(() => {
    registerServiceWorker().catch(() => {})

    if (typeof window !== 'undefined' && 'Notification' in window) {
      setPermissionState(Notification.permission)
      if (Notification.permission === 'default') {
        // Show non-intrusive prompt banner after 3 seconds if not asked yet
        const t = setTimeout(() => {
          setShowPromptBanner(true)
        }, 3000)
        return () => clearTimeout(t)
      }
    }
  }, [])

  // Auto-subscribe to Web Push when user is signed in and permission is granted
  useEffect(() => {
    if (user && typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      subscribeUserToPush(user.id).catch(() => {})
    }
  }, [user, permissionState])

  // 2. Listen for Service Worker click messages (phone notification tapped)
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return

    const handleSwMessage = (event: MessageEvent) => {
      if (event.data && event.data.type === 'NAVIGATE_CONVERSATION') {
        const { channelId, tab } = event.data
        if (channelId && onNavigateConversation) {
          onNavigateConversation(channelId, tab || 'dms')
        }
      }
    }

    navigator.serviceWorker.addEventListener('message', handleSwMessage)
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleSwMessage)
    }
  }, [onNavigateConversation])

  // 3. User request for notification permission
  const handleEnableNotifications = async () => {
    try {
      const perm = await requestNotificationPermission()
      setPermissionState(perm)
      setShowPromptBanner(false)
      if (perm === 'granted') {
        if (user) {
          await subscribeUserToPush(user.id)
        }
        toast.success('Phone screen notifications enabled! You will now receive alerts even when the app is closed.')
        // Play sample chime to unlock audio context on mobile
        playMessageChime()
      } else if (perm === 'denied') {
        toast.info('Notifications were blocked. You can enable them in browser site settings.')
      }
    } catch {
      setShowPromptBanner(false)
    }
  }

  // 4. Background polling for unseen messages across DMs, Groups, and Channels.
  // Kept light: every 9s while the app is visible, paused when hidden (server push
  // still delivers lock-screen notifications).
  const pollUnseenNotifications = useCallback(async () => {
    if (!user || isPollingRef.current) return
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
    isPollingRef.current = true

    try {
      let joinedGroups: string[] = []
      try {
        const stored = JSON.parse(localStorage.getItem('mapstar_joined_groups') || '[]')
        if (Array.isArray(stored)) joinedGroups = stored
      } catch {}

      const joinedParam = joinedGroups.length > 0 ? `&joined=${encodeURIComponent(joinedGroups.join(','))}` : ''
      const url = `/api/notifications?action=check-unseen&since=${lastCheckTimeRef.current}&userId=${encodeURIComponent(user.id)}${joinedParam}`

      const res = await fetch(url)
      if (res.ok) {
        const data = await res.json()
        if (data.serverTime) {
          lastCheckTimeRef.current = data.serverTime - 1000 // overlap 1s
        }

        if (Array.isArray(data.notifications) && data.notifications.length > 0) {
          // Let the app-level unread badge refresh immediately on new messages.
          try {
            window.dispatchEvent(new CustomEvent('mapstar:unread-refresh'))
          } catch {}
          for (const notif of data.notifications) {
            // Deduplicate
            if (knownNotifIdsRef.current.has(notif.id)) continue
            knownNotifIdsRef.current.add(notif.id)

            // If user has muted this thread, skip
            if (isThreadMuted(notif.channelId)) continue

            // If user is currently looking directly at this active chat thread, don't spam popups
            const isCurrentlyActiveInChat =
              activeChatChannelId === notif.channelId &&
              typeof document !== 'undefined' &&
              document.visibilityState === 'visible' &&
              document.hasFocus()

            if (isCurrentlyActiveInChat) {
              continue
            }

            // A. Dispatch Mobile System Notification (Pops up on phone screen & lock screen via SW)
            dispatchAppNotification({
              title: notif.title,
              body: notif.body,
              channelId: notif.channelId,
              tab: notif.type,
            })

            // Also post message to Service Worker controller directly
            try {
              if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
                navigator.serviceWorker.controller.postMessage({
                  type: 'SHOW_NOTIFICATION',
                  title: notif.title,
                  options: {
                    body: notif.body,
                    data: { url: `/?tab=chat&channelId=${notif.channelId}`, channelId: notif.channelId, tab: notif.type },
                    tag: `mapstar-${notif.channelId}`,
                    icon: '/icon-192.png',
                    badge: '/icon-192.png',
                    vibrate: [200, 100, 200],
                  },
                })
              }
            } catch {}

            // B. Interactive in-app toast for when user is browsing other parts of the app
            toast(notif.title, {
              description: notif.body,
              icon: <MessageSquare className="h-4 w-4 text-[#3B6FE0]" />,
              duration: 5000,
              action: onNavigateConversation
                ? {
                    label: 'Open',
                    onClick: () => onNavigateConversation(notif.channelId, notif.type),
                  }
                : undefined,
            })
          }
        }
      }
    } catch (e) {
      console.warn('[NotificationManager poll error]', e)
    } finally {
      isPollingRef.current = false
    }
  }, [user, activeChatChannelId, onNavigateConversation])

  useEffect(() => {
    if (!user) return
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      pollUnseenNotifications()
    }, 30000)
    const onVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        pollUnseenNotifications()
      }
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
  }, [user, pollUnseenNotifications])

  // Instant notification checks when a realtime poke arrives for this user.
  useEffect(() => {
    if (!user?.id) return
    let debounce: ReturnType<typeof setTimeout> | null = null
    const unsubscribe = subscribeRealtimePokes([userRealtimeTopic(user.id)], () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      if (debounce) return
      debounce = setTimeout(() => {
        debounce = null
        pollUnseenNotifications()
      }, 250)
    })
    return () => {
      if (debounce) clearTimeout(debounce)
      unsubscribe()
    }
  }, [user?.id, pollUnseenNotifications])

  // Non-intrusive phone screen notification permission banner
  if (!showPromptBanner || permissionState !== 'default') {
    return null
  }

  return (
    <div className="fixed top-3 left-3 right-3 sm:left-auto sm:right-4 sm:max-w-md z-50 bg-[#F6F9FF] dark:bg-[#101A2B] border-2 border-[#3B6FE0] text-[#0F1B2D] dark:text-[#EAF2FF] rounded-2xl p-3.5 shadow-2xl animate-in slide-in-from-top duration-300">
      <div className="flex items-start gap-3">
        <div className="h-9 w-9 rounded-full bg-amber-100 dark:bg-amber-950/60 border border-amber-200 text-[#3B6FE0] dark:text-amber-400 flex items-center justify-center shrink-0">
          <Bell className="h-4 w-4 animate-bounce" />
        </div>
        <div className="flex-1 min-w-0 pr-1">
          <h4 className="text-xs font-bold text-[#0F1B2D] dark:text-white">Enable Phone Screen Alerts</h4>
          <p className="text-[11px] text-[#5F7291] dark:text-[#93A7C4] mt-0.5 leading-snug">
            Get instant popup notifications on your phone screen even when the app is closed or your screen is locked.
          </p>
          <div className="flex items-center gap-2 mt-2.5">
            <button
              onClick={handleEnableNotifications}
              className="px-3 py-1 bg-[#3B6FE0] hover:bg-[#2A54BF] text-white text-xs font-bold rounded-lg shadow-xs transition cursor-pointer"
            >
              Allow Notifications
            </button>
            <button
              onClick={() => setShowPromptBanner(false)}
              className="px-2.5 py-1 text-xs text-[#5F7291] dark:text-[#93A7C4] hover:text-[#0F1B2D] transition cursor-pointer"
            >
              Later
            </button>
          </div>
        </div>
        <button
          onClick={() => setShowPromptBanner(false)}
          className="text-[#5F7291] hover:text-[#0F1B2D] p-1 cursor-pointer shrink-0"
          title="Dismiss"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}
