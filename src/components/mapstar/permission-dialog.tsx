'use client'

import React, { useState, useEffect } from 'react'
import {
  MapPin,
  Mic,
  BellRing,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Settings,
  Sparkles,
  ArrowRight,
  X,
} from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { toast } from 'sonner'
import { requestNotificationPermission, subscribeUserToPush } from '@/lib/notifications'

interface PermissionDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onOpenSettings?: () => void
  userId?: string | null
}

export default function PermissionDialog({
  open,
  onOpenChange,
  onOpenSettings,
  userId,
}: PermissionDialogProps) {
  const [locationStatus, setLocationStatus] = useState<'granted' | 'prompt' | 'denied'>('prompt')
  const [micStatus, setMicStatus] = useState<'granted' | 'prompt' | 'denied'>('prompt')
  const [notifStatus, setNotifStatus] = useState<'granted' | 'prompt' | 'denied'>('prompt')
  const [isRequesting, setIsRequesting] = useState(false)

  // Check current permission states on mount or when opened
  useEffect(() => {
    if (!open || typeof window === 'undefined') return

    if ('geolocation' in navigator && 'permissions' in navigator && navigator.permissions?.query) {
      navigator.permissions.query({ name: 'geolocation' }).then((res) => {
        setLocationStatus(res.state as any)
      }).catch(() => {})

      navigator.permissions.query({ name: 'microphone' as any }).then((res) => {
        setMicStatus(res.state as any)
      }).catch(() => {})
    }

    if ('Notification' in window) {
      setNotifStatus(Notification.permission === 'default' ? 'prompt' : Notification.permission)
    }
  }, [open])

  // Sequential Permission Requester: Location -> Microphone -> Notifications
  const handleGrantPermissions = async () => {
    setIsRequesting(true)
    let grantedCount = 0

    // 1. Request Geolocation
    if ('geolocation' in navigator) {
      await new Promise<void>((resolve) => {
        navigator.geolocation.getCurrentPosition(
          () => {
            setLocationStatus('granted')
            grantedCount++
            resolve()
          },
          (err) => {
            if (err.code === err.PERMISSION_DENIED) setLocationStatus('denied')
            resolve()
          },
          { timeout: 7000 }
        )
      })
    }

    // 2. Request Microphone Access
    if (navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
        setMicStatus('granted')
        grantedCount++
        // Release audio stream right after granting
        stream.getTracks().forEach((track) => track.stop())
      } catch {
        setMicStatus('denied')
      }
    }

    // 3. Request Push Notifications
    if ('Notification' in window) {
      try {
        const perm = await requestNotificationPermission()
        setNotifStatus(perm === 'default' ? 'prompt' : perm)
        if (perm === 'granted') {
          grantedCount++
          if (userId) {
            subscribeUserToPush(userId).catch(() => {})
          }
        }
      } catch {}
    }

    setIsRequesting(false)

    if (grantedCount >= 2) {
      toast.success('Permissions granted! Mapstar voice calling & radar are ready.')
      onOpenChange(false)
    } else {
      toast.info('Some permissions were not granted. You can configure them anytime in Settings.')
    }
  }

  const handleGoToSettings = () => {
    onOpenChange(false)
    if (onOpenSettings) {
      onOpenSettings()
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md bg-white dark:bg-[#0E1526] border border-[#E5DAC8] dark:border-slate-800 text-[#271810] dark:text-slate-100 rounded-3xl p-6 shadow-2xl">
        <DialogHeader className="text-left space-y-2">
          <div className="flex items-center justify-between">
            <div className="h-10 w-10 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-500">
              <Sparkles className="h-5 w-5" />
            </div>
            <Badge className="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 text-[10px]">
              Privacy Protected
            </Badge>
          </div>

          <DialogTitle className="text-lg font-black text-[#271810] dark:text-white tracking-tight">
            Enable Location &amp; Microphone
          </DialogTitle>
          <DialogDescription className="text-xs text-[#7C6859] dark:text-slate-400 leading-relaxed">
            Grant permission to unlock live audio calls with landlords, campus lodge proximity, and phone screen ringing alerts.
          </DialogDescription>
        </DialogHeader>

        {/* Permission Item Cards */}
        <div className="space-y-3 my-2">
          {/* Location */}
          <div className="p-3 rounded-2xl bg-[#FAF7F2] dark:bg-[#121B30] border border-[#E5DAC8]/70 dark:border-slate-800/80 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="h-9 w-9 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-[#78350F] dark:text-amber-400 flex items-center justify-center shrink-0">
                <MapPin className="h-4 w-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-[#271810] dark:text-white">GPS Location</span>
                  {locationStatus === 'granted' && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">
                      <CheckCircle2 className="h-3 w-3" /> Granted
                    </span>
                  )}
                  {locationStatus === 'denied' && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] text-rose-500 font-semibold">
                      <AlertCircle className="h-3 w-3" /> Blocked
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-[#7C6859] dark:text-slate-400 leading-tight">
                  Calculates walking distance to your university campus.
                </p>
              </div>
            </div>
          </div>

          {/* Microphone */}
          <div className="p-3 rounded-2xl bg-[#FAF7F2] dark:bg-[#121B30] border border-[#E5DAC8]/70 dark:border-slate-800/80 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="h-9 w-9 rounded-xl bg-cyan-100 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-400 flex items-center justify-center shrink-0">
                <Mic className="h-4 w-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-[#271810] dark:text-white">Microphone</span>
                  {micStatus === 'granted' && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">
                      <CheckCircle2 className="h-3 w-3" /> Granted
                    </span>
                  )}
                  {micStatus === 'denied' && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] text-rose-500 font-semibold">
                      <AlertCircle className="h-3 w-3" /> Blocked
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-[#7C6859] dark:text-slate-400 leading-tight">
                  Required to speak and hear during in-app voice calls.
                </p>
              </div>
            </div>
          </div>

          {/* Call Alerts */}
          <div className="p-3 rounded-2xl bg-[#FAF7F2] dark:bg-[#121B30] border border-[#E5DAC8]/70 dark:border-slate-800/80 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="h-9 w-9 rounded-xl bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-400 flex items-center justify-center shrink-0">
                <BellRing className="h-4 w-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-[#271810] dark:text-white">Call &amp; Push Alerts</span>
                  {notifStatus === 'granted' && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">
                      <CheckCircle2 className="h-3 w-3" /> Granted
                    </span>
                  )}
                  {notifStatus === 'denied' && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] text-rose-500 font-semibold">
                      <AlertCircle className="h-3 w-3" /> Blocked
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-[#7C6859] dark:text-slate-400 leading-tight">
                  Rings out on your phone screen when someone calls you.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col gap-2 pt-2">
          <Button
            size="sm"
            onClick={handleGrantPermissions}
            disabled={isRequesting}
            className="w-full h-10 bg-[#78350F] hover:bg-[#854D0E] dark:bg-amber-600 dark:hover:bg-amber-500 text-white font-bold text-xs rounded-xl shadow-md cursor-pointer"
          >
            {isRequesting ? 'Requesting Permissions…' : 'Grant Permissions Now'}
          </Button>

          <div className="flex items-center justify-between gap-2 pt-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={handleGoToSettings}
              className="text-xs text-[#78350F] dark:text-amber-400 hover:underline cursor-pointer px-2"
            >
              <Settings className="h-3.5 w-3.5 mr-1.5" />
              Manage in Settings
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onOpenChange(false)}
              className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer px-2"
            >
              Maybe Later
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
