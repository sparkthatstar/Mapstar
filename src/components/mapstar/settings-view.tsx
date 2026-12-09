'use client'

import { useState, useEffect, useCallback } from 'react'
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
  ChevronDown,
  ShieldCheck,
  Building,
  User,
  ExternalLink,
  Sparkles,
  Info,
  Mic,
  MicOff,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { Badge } from '@/components/ui/badge'
import { AuthedUser } from '@/components/mapstar/login-signup-dialog'
import { subscribeUserToPush } from '@/lib/notifications'

interface SettingsViewProps {
  user: AuthedUser | null
  onOpenAuth: (mode?: 'login' | 'signup') => void
  onLogout: () => void
  onOpenGuide: () => void
}

interface FaqItem {
  question: string
  answer: string
}

const FAQS: FaqItem[] = [
  {
    question: 'What is the legal 5% Mapstar Agent Fee Cap?',
    answer:
      'Under Mapstar platform regulations and State Tenancy consumer protection standards, certified agents are strictly prohibited from demanding more than 5% of annual rent as agency or finding fees. Unapproved inspection charges or registration fees are strictly banned. If an agent overcharges, file a complaint under "Me" for fee reimbursement and agent sanctions.',
  },
  {
    question: 'How do I know if a lodge is physically verified?',
    answer:
      'Mapstar uses a 3-tier credibility classification. Grade I indicates an approved account. Grade II indicates identity-verified landlords/agents (via government ID / Persona). Grade III indicates the lodge has been physically inspected on-site by Mapstar personnel with confirmed coordinates, borehole water, and electricity checks.',
  },
  {
    question: 'How are caution fees protected and refunded?',
    answer:
      'Caution deposits are legally held in trust to cover verified physical damage at move-out. Landlords must present itemized receipts of actual damage within 14 days of tenancy expiration, or refund the caution deposit in full to the tenant.',
  },
  {
    question: 'Can I contact landlords directly without paying agency fees?',
    answer:
      'Yes! Direct landlord listings on Mapstar carry zero agency fees (0%). You only pay the annual rent, caution fee, and legal agreement fee with direct in-app inquiry access.',
  },
  {
    question: 'How does the in-app voice calling work?',
    answer:
      'Mapstar features built-in voice calling using WebRTC technology. You can talk to verified agents and landlords directly from the lodge detail page without sharing your personal phone number or spending mobile airtime.',
  },
]

export default function SettingsView({
  user,
  onOpenAuth,
  onLogout,
  onOpenGuide,
}: SettingsViewProps) {
  // Device & App Permissions state
  const [locationStatus, setLocationStatus] = useState<'granted' | 'prompt' | 'denied' | 'loading'>('loading')
  const [notificationStatus, setNotificationStatus] = useState<'granted' | 'default' | 'denied' | 'unsupported'>('default')
  const [micStatus, setMicStatus] = useState<'granted' | 'prompt' | 'denied' | 'loading'>('loading')
  const [permissionNotice, setPermissionNotice] = useState<string | null>(null)
  const [showLocationHelp, setShowLocationHelp] = useState(false)
  const [showNotificationHelp, setShowNotificationHelp] = useState(false)
  const [showMicHelp, setShowMicHelp] = useState(false)

  // Expanded FAQ items state
  const [expandedFaq, setExpandedFaq] = useState<number | null>(null)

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

    // 3. Microphone check
    if (typeof window !== 'undefined' && 'navigator' in window) {
      if ('permissions' in navigator && navigator.permissions?.query) {
        try {
          const res = await navigator.permissions.query({ name: 'microphone' as any })
          setMicStatus(res.state as 'granted' | 'prompt' | 'denied')
          if (res.state === 'granted') setShowMicHelp(false)
          res.onchange = () => {
            setMicStatus(res.state as 'granted' | 'prompt' | 'denied')
            if (res.state === 'granted') setShowMicHelp(false)
          }
        } catch {
          setMicStatus('prompt')
        }
      } else {
        setMicStatus('prompt')
      }
    } else {
      setMicStatus('denied')
    }
  }, [])

  useEffect(() => {
    checkPermissions()
    setPermissionNotice(null)
  }, [checkPermissions])

  // Automatically re-check permissions when user switches back to this tab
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
          setPermissionNotice('Location was blocked. Please tap "Unblock in Browser" below.')
        } else {
          setPermissionNotice('Could not retrieve location: ' + err.message)
        }
        setTimeout(() => setPermissionNotice(null), 6000)
      },
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }

  const requestNotification = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setPermissionNotice('Push notifications are not supported on this browser.')
      return
    }
    try {
      const permission = await Notification.requestPermission()
      setNotificationStatus(permission)
      if (permission === 'granted') {
        setShowNotificationHelp(false)
        setPermissionNotice('Notifications enabled!')
        await subscribeUserToPush()
        setTimeout(() => setPermissionNotice(null), 4000)
      } else if (permission === 'denied') {
        setShowNotificationHelp(true)
        setPermissionNotice('Notifications blocked by browser. Please tap "Unblock in Browser" below.')
        setTimeout(() => setPermissionNotice(null), 6000)
      }
    } catch {
      setPermissionNotice('Could not request notification permission.')
      setTimeout(() => setPermissionNotice(null), 4000)
    }
  }

  const requestMicrophone = async () => {
    if (typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setPermissionNotice('Microphone is not supported by your browser.')
      return
    }
    setPermissionNotice('Requesting microphone access...')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      setMicStatus('granted')
      setShowMicHelp(false)
      setPermissionNotice('Microphone access granted! In-app voice calling is ready.')
      // Release test audio tracks immediately
      stream.getTracks().forEach((track) => track.stop())
      setTimeout(() => setPermissionNotice(null), 4000)
    } catch (err: any) {
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        setMicStatus('denied')
        setShowMicHelp(true)
        setPermissionNotice('Microphone was blocked. Please tap "Unblock in Browser" below.')
      } else {
        setPermissionNotice('Could not access microphone: ' + err.message)
      }
      setTimeout(() => setPermissionNotice(null), 6000)
    }
  }

  return (
    <div className="flex-1 flex flex-col h-full bg-[#F6F9FF] dark:bg-[#080F1C] overflow-y-auto p-4 sm:p-6 pb-28">
      <div className="max-w-3xl mx-auto w-full space-y-6">
        {/* Page Header */}
        <div className="relative overflow-hidden bg-white dark:bg-[#101A2B] border border-[#DCE7F7] dark:border-[#223250] rounded-3xl p-5 sm:p-6 shadow-sm">
          <span className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#C9A227]/80 to-transparent" />
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-xl sm:text-2xl font-black text-[#0F1B2D] dark:text-[#EAF2FF] tracking-tight flex items-center gap-2">
                Settings & Preferences
              </h1>
              <p className="text-xs text-[#5F7291] dark:text-[#93A7C4] mt-1">
                Manage your device permissions, account synchronization, and explore platform standards.
              </p>
            </div>

            {user ? (
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={onLogout}
                  className="h-9 px-3.5 text-xs font-semibold border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-xl cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5 mr-1.5" /> Sign Out
                </Button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  onClick={() => onOpenAuth('login')}
                  className="h-9 px-4 text-xs font-bold bg-[#3B6FE0] dark:bg-[#2E5CCB] hover:bg-[#2A54BF] dark:hover:bg-[#4B7BE5] text-white rounded-xl shadow-sm cursor-pointer"
                >
                  <LogIn className="h-3.5 w-3.5 mr-1.5" /> Log In / Register
                </Button>
              </div>
            )}
          </div>
        </div>

        {/* 1. Device Permissions Section */}
        <div className="bg-white dark:bg-[#101A2B] border border-[#DCE7F7] dark:border-[#223250] rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-[#DCE7F7]/70 dark:border-[#223250] pb-3">
            <div className="flex items-center gap-2">
              <Compass className="h-4 w-4 text-[#3B6FE0] dark:text-[#7FA8FF]" />
              <h2 className="text-sm font-bold text-[#0F1B2D] dark:text-[#EAF2FF]">
                Device Access & Hardware Controls
              </h2>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={checkPermissions}
              className="h-7 px-2 text-[11px] text-[#3B6FE0] dark:text-[#7FA8FF] cursor-pointer"
            >
              <RefreshCw className="h-3 w-3 mr-1" /> Re-check
            </Button>
          </div>

          <div className="space-y-3">
            {/* GPS Location Row */}
            <div className="p-3.5 rounded-2xl bg-[#F6F9FF] dark:bg-[#0B1220] border border-[#DCE7F7]/70 dark:border-[#223250] space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="p-2 rounded-xl bg-amber-100/70 dark:bg-amber-950/60 text-[#3B6FE0] dark:text-[#7FA8FF] shrink-0 mt-0.5">
                    <MapPin className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-[#0F1B2D] dark:text-[#EAF2FF]">
                        GPS Geolocation
                      </span>
                      {locationStatus === 'granted' && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="h-3 w-3" /> Enabled
                        </span>
                      )}
                      {locationStatus === 'denied' && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                          <AlertCircle className="h-3 w-3" /> Blocked
                        </span>
                      )}
                      {locationStatus === 'prompt' && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-500">
                          Permission Needed
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#5F7291] dark:text-[#93A7C4] leading-tight mt-0.5">
                      Powers live distance calculations, walk-time estimates, and campus radar proximity.
                    </p>
                  </div>
                </div>

                <Button
                  size="sm"
                  variant="outline"
                  onClick={requestLocation}
                  className={`h-8 px-3 text-xs font-semibold shrink-0 rounded-xl cursor-pointer transition ${
                    locationStatus === 'granted'
                      ? 'border-emerald-200 text-emerald-700 bg-emerald-50/50 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300'
                      : 'border-[#DCE7F7] dark:border-[#223250] text-[#3B6FE0] dark:text-[#7FA8FF] hover:bg-white dark:hover:bg-[#101A2B]'
                  }`}
                >
                  {locationStatus === 'granted' ? 'Refresh GPS' : 'Enable GPS'}
                </Button>
              </div>

              {showLocationHelp && locationStatus === 'denied' && (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-[#14213A] border border-amber-200 dark:border-amber-900/60 text-xs text-[#3B6FE0] dark:text-[#7FA8FF] space-y-2">
                  <p className="text-[11px] leading-relaxed">
                    <strong>To unblock in your browser:</strong> Click the lock or settings icon in your URL address bar, set Location to <strong>Allow</strong>, then tap Re-check.
                  </p>
                  <Button
                    size="sm"
                    onClick={() => {
                      checkPermissions()
                      requestLocation()
                    }}
                    className="w-full h-8 text-xs font-semibold bg-[#3B6FE0] hover:bg-[#2A54BF] dark:bg-[#2E5CCB] text-white rounded-lg cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5 mr-1.5" /> Re-check & Enable Location
                  </Button>
                </div>
              )}
            </div>

            {/* Push Notifications Row */}
            <div className="p-3.5 rounded-2xl bg-[#F6F9FF] dark:bg-[#0B1220] border border-[#DCE7F7]/70 dark:border-[#223250] space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="p-2 rounded-xl bg-amber-100/70 dark:bg-amber-950/60 text-[#3B6FE0] dark:text-[#7FA8FF] shrink-0 mt-0.5">
                    <BellRing className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-[#0F1B2D] dark:text-[#EAF2FF]">
                        Push Notifications
                      </span>
                      {notificationStatus === 'granted' && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="h-3 w-3" /> Active
                        </span>
                      )}
                      {notificationStatus === 'denied' && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                          <AlertCircle className="h-3 w-3" /> Disabled
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#5F7291] dark:text-[#93A7C4] leading-tight mt-0.5">
                      Receive instant alerts on lodge price cuts, new vacancies, and landlord replies.
                    </p>
                  </div>
                </div>

                <Button
                  size="sm"
                  variant="outline"
                  onClick={requestNotification}
                  className={`h-8 px-3 text-xs font-semibold shrink-0 rounded-xl cursor-pointer transition ${
                    notificationStatus === 'granted'
                      ? 'border-emerald-200 text-emerald-700 bg-emerald-50/50 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300'
                      : 'border-[#DCE7F7] dark:border-[#223250] text-[#3B6FE0] dark:text-[#7FA8FF] hover:bg-white dark:hover:bg-[#101A2B]'
                  }`}
                >
                  {notificationStatus === 'granted' ? 'Send Test' : 'Enable Alerts'}
                </Button>
              </div>

              {showNotificationHelp && notificationStatus === 'denied' && (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-[#14213A] border border-amber-200 dark:border-amber-900/60 text-xs text-[#3B6FE0] dark:text-[#7FA8FF] space-y-2">
                  <p className="text-[11px] leading-relaxed">
                    <strong>To unblock in your browser:</strong> Click the lock icon in your URL address bar, change Notifications to <strong>Allow</strong>, then tap Re-check.
                  </p>
                  <Button
                    size="sm"
                    onClick={() => {
                      checkPermissions()
                      requestNotification()
                    }}
                    className="w-full h-8 text-xs font-semibold bg-[#3B6FE0] hover:bg-[#2A54BF] dark:bg-[#2E5CCB] text-white rounded-lg cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5 mr-1.5" /> Re-check & Enable Notifications
                  </Button>
                </div>
              )}
            </div>

            {/* Microphone Permission Row */}
            <div className="p-3.5 rounded-2xl bg-[#F6F9FF] dark:bg-[#0B1220] border border-[#DCE7F7]/70 dark:border-[#223250] space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="p-2 rounded-xl bg-cyan-100/70 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-400 shrink-0 mt-0.5">
                    <Mic className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-[#0F1B2D] dark:text-[#EAF2FF]">
                        Microphone Hardware Access
                      </span>
                      {micStatus === 'granted' && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="h-3 w-3" /> Enabled
                        </span>
                      )}
                      {micStatus === 'denied' && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                          <AlertCircle className="h-3 w-3" /> Blocked
                        </span>
                      )}
                      {micStatus === 'prompt' && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-500">
                          Permission Needed
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#5F7291] dark:text-[#93A7C4] leading-tight mt-0.5">
                      Required to place and receive encrypted voice calls with verified landlords, agents, and tenants.
                    </p>
                  </div>
                </div>

                <Button
                  size="sm"
                  variant="outline"
                  onClick={requestMicrophone}
                  className={`h-8 px-3 text-xs font-semibold shrink-0 rounded-xl cursor-pointer transition ${
                    micStatus === 'granted'
                      ? 'border-emerald-200 text-emerald-700 bg-emerald-50/50 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300'
                      : 'border-[#DCE7F7] dark:border-[#223250] text-[#3B6FE0] dark:text-[#7FA8FF] hover:bg-white dark:hover:bg-[#101A2B]'
                  }`}
                >
                  {micStatus === 'granted' ? 'Mic Ready' : 'Enable Mic'}
                </Button>
              </div>

              {showMicHelp && micStatus === 'denied' && (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-[#14213A] border border-amber-200 dark:border-amber-900/60 text-xs text-[#3B6FE0] dark:text-[#7FA8FF] space-y-2">
                  <p className="text-[11px] leading-relaxed">
                    <strong>To unblock in your phone or browser:</strong> Tap the lock or tune icon in your browser address bar (or on mobile: Phone Settings &gt; Apps &gt; Browser &gt; Permissions &gt; Microphone), set to <strong>Allow</strong>, then tap Re-check below.
                  </p>
                  <Button
                    size="sm"
                    onClick={() => {
                      checkPermissions()
                      requestMicrophone()
                    }}
                    className="w-full h-8 text-xs font-semibold bg-[#3B6FE0] hover:bg-[#2A54BF] dark:bg-[#2E5CCB] text-white rounded-lg cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5 mr-1.5" /> Re-check & Enable Microphone
                  </Button>
                </div>
              )}
            </div>

            {permissionNotice && (
              <div className="text-xs px-3.5 py-2 rounded-xl bg-amber-50 dark:bg-[#14213A] border border-amber-200 text-[#3B6FE0] dark:text-[#7FA8FF] animate-in fade-in duration-200">
                {permissionNotice}
              </div>
            )}
          </div>
        </div>

        {/* 2. ABOUT MAPSTAR SECTION (Replacing Regulated Fee Guarantee, including Rights & FAQs) */}
        <div className="bg-white dark:bg-[#101A2B] border border-[#DCE7F7] dark:border-[#223250] rounded-3xl p-5 sm:p-6 shadow-sm space-y-5">
          <div className="border-b border-[#DCE7F7]/70 dark:border-[#223250] pb-3">
            <div className="flex items-center gap-2">
              <Info className="h-4 w-4 text-[#3B6FE0] dark:text-[#7FA8FF]" />
              <h2 className="text-base font-bold text-[#0F1B2D] dark:text-[#EAF2FF]">
                About Mapstar
              </h2>
            </div>
            <p className="text-xs text-[#5F7291] dark:text-[#93A7C4] mt-1 leading-relaxed">
              Nigeria&apos;s verified lodge network and student tenancy platform. Built to bring safety, fairness, and transparent fee standards to campus accommodation.
            </p>
          </div>

          {/* Core Rights & Consumer Protections */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#5F7291] dark:text-[#93A7C4] flex items-center gap-1.5">
              <Scale className="h-3.5 w-3.5 text-[#3B6FE0] dark:text-[#7FA8FF]" /> Tenant Rights & Fee Regulations
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3.5 rounded-2xl bg-[#F6F9FF] dark:bg-[#0B1220] border border-[#DCE7F7]/70 dark:border-[#223250] space-y-1">
                <span className="text-xs font-extrabold text-[#0F1B2D] dark:text-white flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" /> 5% Legal Agent Fee Cap
                </span>
                <p className="text-[11px] text-[#5F7291] dark:text-[#93A7C4] leading-relaxed">
                  Certified agents are legally restricted to maximum 5% finding fees. Unapproved inspection or registration charges are prohibited.
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-[#F6F9FF] dark:bg-[#0B1220] border border-[#DCE7F7]/70 dark:border-[#223250] space-y-1">
                <span className="text-xs font-extrabold text-[#0F1B2D] dark:text-white flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" /> Caution Deposit Trust
                </span>
                <p className="text-[11px] text-[#5F7291] dark:text-[#93A7C4] leading-relaxed">
                  Caution fees must be held securely and refunded in full within 14 days of move-out unless verified damage is proven with receipts.
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-[#F6F9FF] dark:bg-[#0B1220] border border-[#DCE7F7]/70 dark:border-[#223250] space-y-1">
                <span className="text-xs font-extrabold text-[#0F1B2D] dark:text-white flex items-center gap-1.5">
                  <Building className="h-4 w-4 text-[#3B6FE0] dark:text-[#7FA8FF]" /> 0% Fee Direct Landlord Lodges
                </span>
                <p className="text-[11px] text-[#5F7291] dark:text-[#93A7C4] leading-relaxed">
                  Direct landlord tenancies carry 0% agent fee. Tenants connect straight to verified property owners with transparent pricing.
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-[#F6F9FF] dark:bg-[#0B1220] border border-[#DCE7F7]/70 dark:border-[#223250] space-y-1">
                <span className="text-xs font-extrabold text-[#0F1B2D] dark:text-white flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4 text-amber-500" /> Physical Verification (Grade III)
                </span>
                <p className="text-[11px] text-[#5F7291] dark:text-[#93A7C4] leading-relaxed">
                  Properties inspected on-site by Mapstar personnel receive Grade III status, verifying actual light, water, and building integrity.
                </p>
              </div>
            </div>
          </div>

          <Separator className="bg-[#DCE7F7]/70 dark:bg-[#223250]" />

          {/* Frequently Asked Questions (FAQ) Accordion */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#5F7291] dark:text-[#93A7C4] flex items-center gap-1.5">
              <HelpCircle className="h-3.5 w-3.5 text-[#3B6FE0] dark:text-[#7FA8FF]" /> Frequently Asked Questions (FAQs)
            </h3>

            <div className="space-y-2 divide-y divide-[#DCE7F7]/50 dark:divide-[#223250]/60">
              {FAQS.map((faq, idx) => {
                const isOpen = expandedFaq === idx
                return (
                  <div key={idx} className="pt-2 first:pt-0">
                    <button
                      type="button"
                      onClick={() => setExpandedFaq(isOpen ? null : idx)}
                      className="w-full py-2.5 flex items-center justify-between gap-3 text-left font-bold text-xs text-[#0F1B2D] dark:text-[#EAF2FF] hover:text-[#3B6FE0] dark:hover:text-[#7FA8FF] transition cursor-pointer"
                    >
                      <span>{faq.question}</span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-[#5F7291] transition-transform duration-200 ${
                          isOpen ? 'rotate-180 text-[#3B6FE0] dark:text-[#7FA8FF]' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <p className="pb-3 text-xs leading-relaxed text-[#5F7291] dark:text-[#93A7C4] animate-in fade-in duration-150">
                        {faq.answer}
                      </p>
                    )}
                  </div>
                )
              })}
            </div>
          </div>

          {/* Interactive User Guide Button */}
          <div className="pt-2">
            <Button
              variant="outline"
              onClick={onOpenGuide}
              className="w-full h-10 rounded-2xl border-[#DCE7F7] dark:border-[#223250] text-[#3B6FE0] dark:text-[#7FA8FF] hover:bg-[#F6F9FF] dark:hover:bg-[#0B1220] text-xs font-bold cursor-pointer shadow-2xs"
            >
              <HelpCircle className="h-4 w-4 mr-2" />
              Launch Interactive Walkthrough & Guide
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
