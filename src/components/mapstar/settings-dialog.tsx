'use client'

import { useState, useEffect, useCallback } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import {
  LogIn,
  UserPlus,
  LogOut,
  HelpCircle,
  Scale,
  MapPin,
  Bell,
  BellRing,
  CheckCircle2,
  AlertCircle,
  Compass,
  RefreshCw,
} from 'lucide-react'
import { AuthedUser } from '@/components/mapstar/login-signup-dialog'
import { subscribeUserToPush } from '@/lib/notifications'

interface SettingsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  user: AuthedUser | null
  onOpenAuth: (mode?: 'login' | 'signup') => void
  onLogout: () => void
  onOpenGuide: () => void
}

export default function SettingsDialog({
  open,
  onOpenChange,
  user,
  onOpenAuth,
  onLogout,
  onOpenGuide,
}: SettingsDialogProps) {
  // Device & App Permissions state
  const [locationStatus, setLocationStatus] = useState<'granted' | 'prompt' | 'denied' | 'loading'>('loading')
  const [notificationStatus, setNotificationStatus] = useState<'granted' | 'default' | 'denied' | 'unsupported'>('default')
  const [permissionNotice, setPermissionNotice] = useState<string | null>(null)
  const [showLocationHelp, setShowLocationHelp] = useState(false)
  const [showNotificationHelp, setShowNotificationHelp] = useState(false)

  const checkPermissions = useCallback(async () => {
    // 1. Geolocation check
    if (typeof window !== 'undefined' && 'navigator' in window && 'geolocation' in navigator) {
      if ('permissions' in navigator && navigator.permissions?.query) {
        try {
          const res = await navigator.permissions.query({ name: 'geolocation' })
          setLocationStatus(res.state as 'granted' | 'prompt' | 'denied')
          if (res.state === 'granted') setShowLocationHelp(false)
          res.onchange = () => {
            setLocationStatus(res.state as 'granted' | 'prompt' | 'denied')
            if (res.state === 'granted') setShowLocationHelp(false)
          }
        } catch {
          setLocationStatus('prompt')
        }
      } else {
        setLocationStatus('prompt')
      }
    } else {
      setLocationStatus('denied')
    }

    // 2. Notification check
    if (typeof window !== 'undefined' && 'Notification' in window) {
      const current = Notification.permission
      setNotificationStatus(current)
      if (current === 'granted') setShowNotificationHelp(false)
    } else {
      setNotificationStatus('unsupported')
    }
  }, [])

  useEffect(() => {
    if (open) {
      checkPermissions()
      setPermissionNotice(null)
    }
  }, [open, checkPermissions])

  // Automatically re-check permissions when user switches back to this tab/window after modifying site settings
  useEffect(() => {
    const handleFocus = () => {
      checkPermissions()
    }
    window.addEventListener('focus', handleFocus)
    return () => {
      window.removeEventListener('focus', handleFocus)
    }
  }, [checkPermissions])

  const requestLocation = () => {
    if (typeof window === 'undefined' || !navigator.geolocation) {
      setPermissionNotice('Geolocation is not supported by your browser.')
      return
    }
    setPermissionNotice('Requesting location access...')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocationStatus('granted')
        setShowLocationHelp(false)
        setPermissionNotice(`Location granted! Accuracy: ~${Math.round(pos.coords.accuracy)}m`)
        setTimeout(() => setPermissionNotice(null), 4000)
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setLocationStatus('denied')
          setShowLocationHelp(true)
          setPermissionNotice('Location was blocked in browser settings. Follow the unblock steps below.')
        } else {
          setPermissionNotice(`Unable to acquire location: ${err.message}`)
        }
      },
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }

  const requestNotification = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setPermissionNotice('Notifications are not supported in this browser.')
      return
    }
    try {
      setPermissionNotice('Requesting notification permission...')
      const perm = await Notification.requestPermission()
      setNotificationStatus(perm)
      if (perm === 'granted') {
        setShowNotificationHelp(false)
        if (user) {
          await subscribeUserToPush(user.id).catch(() => {})
        }
        if ('serviceWorker' in navigator) {
          const reg = await navigator.serviceWorker.ready
          if (reg && reg.showNotification) {
            reg.showNotification('Mapstar Phone Alerts Active 🔔', {
              body: 'You will receive real-time notifications even when the app is closed.',
              icon: '/icon.svg',
              badge: '/icon.svg',
              vibrate: [200, 100, 200],
            } as NotificationOptions)
          }
        }
        setPermissionNotice('Phone screen alerts active! You will be notified even when outside the app.')
        setTimeout(() => setPermissionNotice(null), 4000)
      } else if (perm === 'denied') {
        setShowNotificationHelp(true)
        setPermissionNotice('Notifications blocked in browser settings. Follow the unblock steps below.')
      }
    } catch {
      setShowNotificationHelp(true)
      setPermissionNotice('Failed to request notification permission.')
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md bg-white dark:bg-[#101A2B] border border-[#DCE7F7] dark:border-[#223250] text-[#0F1B2D] dark:text-[#EAF2FF] rounded-3xl p-6 shadow-2xl">
        <DialogHeader>
          <DialogTitle className="text-lg font-bold text-[#0F1B2D] dark:text-white">
            Settings & Preferences
          </DialogTitle>
          <DialogDescription className="text-xs text-[#5F7291] dark:text-[#93A7C4]">
            Manage your account session, device permissions, and platform policies.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5 mt-4">
          {/* 1. Authentication & Account Management */}
          <div className="rounded-2xl border border-[#DCE7F7] dark:border-[#223250] p-4 bg-[#F6F9FF]/70 dark:bg-[#0B1220]/70">
            <div className="text-xs font-bold text-[#0F1B2D] dark:text-white mb-2">
              Account & Session
            </div>

            {user ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#5F7291] dark:text-[#93A7C4]">Signed in as</span>
                  <span className="font-semibold text-[#0F1B2D] dark:text-[#EAF2FF] truncate max-w-[200px]">
                    {user.email}
                  </span>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    onLogout()
                    onOpenChange(false)
                  }}
                  className="w-full h-9 border-[#DCE7F7] dark:border-[#223250] text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-semibold cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5 mr-2" /> Sign Out
                </Button>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-[11px] text-[#5F7291] dark:text-[#93A7C4] mb-3">
                  Sign in to save lodges, contact landlords directly, and chat with verified agents.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    size="sm"
                    onClick={() => {
                      onOpenChange(false)
                      onOpenAuth('login')
                    }}
                    className="h-9 bg-[#3B6FE0] hover:bg-[#2A54BF] dark:bg-[#2E5CCB] dark:hover:bg-[#4B7BE5] text-white font-semibold text-xs shadow-md shadow-[#3B6FE0]/25 cursor-pointer"
                  >
                    <LogIn className="h-3.5 w-3.5 mr-1.5" /> Sign In
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      onOpenChange(false)
                      onOpenAuth('signup')
                    }}
                    className="h-9 border-[#DCE7F7] dark:border-[#223250] text-[#0F1B2D] dark:text-[#EAF2FF] hover:bg-[#F6F9FF] dark:hover:bg-[#14213A] text-xs font-semibold cursor-pointer"
                  >
                    <UserPlus className="h-3.5 w-3.5 mr-1.5" /> Sign Up
                  </Button>
                </div>
              </div>
            )}
          </div>

          {/* 2. Device & App Permissions */}
          <div className="rounded-2xl border border-[#DCE7F7] dark:border-[#223250] p-4 bg-[#F6F9FF]/70 dark:bg-[#0B1220]/70">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold text-[#0F1B2D] dark:text-white">
                Device & System Permissions
              </span>
              <span className="text-[10px] text-[#5F7291] dark:text-[#93A7C4]">
                GPS & Alerts
              </span>
            </div>

            <div className="space-y-3">
              {/* Geolocation Row */}
              <div className="p-2.5 rounded-xl bg-white dark:bg-[#101A2B] border border-[#DCE7F7]/70 dark:border-[#223250] space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="p-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/60 text-[#3B6FE0] dark:text-[#7FA8FF] shrink-0 mt-0.5">
                      <Compass className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-[#0F1B2D] dark:text-[#EAF2FF]">
                          GPS Location
                        </span>
                        {locationStatus === 'granted' && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 className="h-3 w-3" /> Allowed
                          </span>
                        )}
                        {locationStatus === 'denied' && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                            <AlertCircle className="h-3 w-3" /> Action Needed
                          </span>
                        )}
                        {locationStatus === 'prompt' && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-500 dark:text-slate-400">
                            Prompt on use
                          </span>
                        )}
                      </div>
                      <p className="text-[10.5px] text-[#5F7291] dark:text-[#93A7C4] leading-tight mt-0.5">
                        Powers the spinning GPS map tool and live distance calculation.
                      </p>
                    </div>
                  </div>

                  <Button
                    size="sm"
                    variant="outline"
                    onClick={requestLocation}
                    disabled={locationStatus === 'granted'}
                    className={`h-7 px-2.5 text-[11px] font-semibold shrink-0 rounded-lg cursor-pointer transition ${
                      locationStatus === 'granted'
                        ? 'border-emerald-200 text-emerald-700 bg-emerald-50/50 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300'
                        : 'border-[#DCE7F7] dark:border-[#223250] text-[#3B6FE0] dark:text-[#7FA8FF] hover:bg-[#F6F9FF] dark:hover:bg-[#14213A]'
                    }`}
                  >
                    {locationStatus === 'granted' ? 'Allowed' : 'Enable'}
                  </Button>
                </div>

                {/* Unblock Guidance if blocked by browser settings */}
                {showLocationHelp && locationStatus === 'denied' && (
                  <div className="p-2.5 rounded-lg bg-amber-50/90 dark:bg-[#14213A] border border-amber-200 dark:border-amber-900/60 text-xs text-[#3B6FE0] dark:text-[#7FA8FF] space-y-2 animate-in fade-in duration-200">
                    <div className="flex items-start gap-2 text-[11px] leading-relaxed">
                      <span className="text-sm">🔒</span>
                      <div>
                        <strong>To unblock in your browser:</strong> Click the <strong>lock / site settings icon</strong> on the left side of your browser URL bar, change <strong>Location</strong> to <strong>Allow</strong>, then tap below:
                      </div>
                    </div>
                    <Button
                      size="sm"
                      onClick={() => {
                        checkPermissions()
                        requestLocation()
                      }}
                      className="w-full h-7 text-[11px] font-semibold bg-[#3B6FE0] hover:bg-[#2A54BF] dark:bg-[#2E5CCB] text-white cursor-pointer"
                    >
                      <RefreshCw className="h-3 w-3 mr-1.5" /> Re-check & Enable Location
                    </Button>
                  </div>
                )}
              </div>

              {/* Push Notifications Row */}
              <div className="p-2.5 rounded-xl bg-white dark:bg-[#101A2B] border border-[#DCE7F7]/70 dark:border-[#223250] space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="p-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/60 text-[#3B6FE0] dark:text-[#7FA8FF] shrink-0 mt-0.5">
                      <BellRing className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-[#0F1B2D] dark:text-[#EAF2FF]">
                          Notifications
                        </span>
                        {notificationStatus === 'granted' && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 className="h-3 w-3" /> Enabled
                          </span>
                        )}
                        {notificationStatus === 'denied' && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                            <AlertCircle className="h-3 w-3" /> Action Needed
                          </span>
                        )}
                        {notificationStatus === 'default' && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-500 dark:text-slate-400">
                            Disabled
                          </span>
                        )}
                      </div>
                      <p className="text-[10.5px] text-[#5F7291] dark:text-[#93A7C4] leading-tight mt-0.5">
                        Get instant alerts on price reductions and agent message replies.
                      </p>
                    </div>
                  </div>

                  <Button
                    size="sm"
                    variant="outline"
                    onClick={requestNotification}
                    className={`h-7 px-2.5 text-[11px] font-semibold shrink-0 rounded-lg cursor-pointer transition ${
                      notificationStatus === 'granted'
                        ? 'border-emerald-200 text-emerald-700 bg-emerald-50/50 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300 hover:bg-emerald-100'
                        : 'border-[#DCE7F7] dark:border-[#223250] text-[#3B6FE0] dark:text-[#7FA8FF] hover:bg-[#F6F9FF] dark:hover:bg-[#14213A]'
                    }`}
                  >
                    {notificationStatus === 'granted' ? 'Send Test' : 'Enable'}
                  </Button>
                </div>

                {/* Unblock Guidance if blocked by browser settings */}
                {showNotificationHelp && notificationStatus === 'denied' && (
                  <div className="p-2.5 rounded-lg bg-amber-50/90 dark:bg-[#14213A] border border-amber-200 dark:border-amber-900/60 text-xs text-[#3B6FE0] dark:text-[#7FA8FF] space-y-2 animate-in fade-in duration-200">
                    <div className="flex items-start gap-2 text-[11px] leading-relaxed">
                      <span className="text-sm">🔒</span>
                      <div>
                        <strong>To unblock in your browser:</strong> Click the <strong>lock / site settings icon</strong> on the left side of your browser URL bar, change <strong>Notifications</strong> to <strong>Allow</strong>, then tap below:
                      </div>
                    </div>
                    <Button
                      size="sm"
                      onClick={() => {
                        checkPermissions()
                        requestNotification()
                      }}
                      className="w-full h-7 text-[11px] font-semibold bg-[#3B6FE0] hover:bg-[#2A54BF] dark:bg-[#2E5CCB] text-white cursor-pointer"
                    >
                      <RefreshCw className="h-3 w-3 mr-1.5" /> Re-check & Enable Notifications
                    </Button>
                  </div>
                )}
              </div>

              {permissionNotice && (
                <div className="text-[11px] px-3 py-1.5 rounded-lg bg-amber-50 dark:bg-[#14213A] border border-amber-200/80 dark:border-amber-900/60 text-[#3B6FE0] dark:text-[#7FA8FF] animate-in fade-in duration-200">
                  {permissionNotice}
                </div>
              )}
            </div>
          </div>

          {/* 2. Platform Regulations & Guide */}
          <div className="space-y-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                onOpenChange(false)
                onOpenGuide()
              }}
              className="w-full h-9 justify-start text-xs border-[#DCE7F7] dark:border-[#223250] text-[#1E3355] dark:text-[#EAF2FF] hover:bg-[#F6F9FF] dark:hover:bg-[#14213A] cursor-pointer"
            >
              <HelpCircle className="h-4 w-4 mr-2 text-[#3B6FE0] dark:text-[#7FA8FF]" />
              How Mapstar Works (User Guide)
            </Button>
          </div>

          {/* Fee Policy Footnote */}
          <div className="p-3 rounded-xl bg-amber-50/80 dark:bg-[#16233A] border border-amber-200 dark:border-[#223250] text-[11px] text-[#3B6FE0] dark:text-[#7FA8FF] flex items-start gap-2">
            <Scale className="h-4 w-4 shrink-0 mt-0.5 text-[#3B6FE0] dark:text-[#7FA8FF]" />
            <span>
              <strong>Regulated Fees Guarantee:</strong> Agent inspection and finding fees are legally capped at 5%. Direct landlord tenancies are 100% free of agent charges.
            </span>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
