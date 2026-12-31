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
  Video,
  PhoneCall,
  Lock,
  Phone,
  CheckCheck,
  Download,
  Smartphone,
  Settings as SettingsIcon,
  Landmark,
  Loader2,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { AuthedUser } from '@/components/mapstar/login-signup-dialog'
import { subscribeUserToPush } from '@/lib/notifications'
import { getNativeAppVersion, openNativeFullScreenSettings, getNativeCallStatus, openNativeNotificationSettings, type NativeCallStatus } from '@/lib/native-calls'

// Direct APK download for the native Android app. Defaults to the APK served
// from this site at /downloads/mapstar.apk (built via Android Studio — see
// docs/android-apk.md); NEXT_PUBLIC_ANDROID_APK_URL can point elsewhere
// (e.g. a GitHub Release asset) without a code change.
const ANDROID_APK_URL =
  process.env.NEXT_PUBLIC_ANDROID_APK_URL || '/downloads/mapstar.apk'

interface SettingsViewProps {
  user: AuthedUser | null
  onOpenAuth: (mode?: 'login' | 'signup') => void
  onLogout: () => void
}

interface FaqItem {
  question: string
  answer: string
}

const FAQS: FaqItem[] = [
  {
    question: 'How do I know if a listing or seller is verified?',
    answer:
      'Mapstar uses evidence-based credibility profiles and identity verification. Sellers complete identity checks, and buyers can view verified deal history and transaction-gated reviews before messaging a seller.',
  },
  {
    question: 'How are deposits protected and refunded?',
    answer:
      'Deposits are held securely in trust to cover verified damage or disputes. Sellers must provide itemized evidence within 14 days, or the deposit is refunded in full.',
  },
  {
    question: 'Can I buy or sell directly on Mapstar without hidden fees?',
    answer:
      'Yes. Every listing on Mapstar shows its full fee breakdown upfront, so there are no hidden charges — you always see exactly what you pay before you commit.',
  },
  {
    question: 'How does the in-app voice calling work?',
    answer:
      'Mapstar features built-in voice calling using WebRTC technology. You can talk to verified sellers directly from the listing detail page without sharing your personal phone number or spending mobile airtime.',
  },
]

export default function SettingsView({
  user,
  onOpenAuth,
  onLogout,
}: SettingsViewProps) {
  // Device & App Permissions state
  const [locationStatus, setLocationStatus] = useState<'granted' | 'prompt' | 'denied' | 'loading'>('loading')
  const [notificationStatus, setNotificationStatus] = useState<'granted' | 'default' | 'denied' | 'unsupported'>('default')
  const [micStatus, setMicStatus] = useState<'granted' | 'prompt' | 'denied' | 'loading'>('loading')
  const [cameraStatus, setCameraStatus] = useState<'granted' | 'prompt' | 'denied' | 'loading'>('loading')
  const [permissionNotice, setPermissionNotice] = useState<string | null>(null)
  const [showLocationHelp, setShowLocationHelp] = useState(false)
  const [showNotificationHelp, setShowNotificationHelp] = useState(false)
  const [showMicHelp, setShowMicHelp] = useState(false)
  const [showCameraHelp, setShowCameraHelp] = useState(false)

  // Expanded FAQ items state
  const [expandedFaq, setExpandedFaq] = useState<number | null>(null)

  // Phone privacy settings state
  const [phoneVisibility, setPhoneVisibility] = useState<'EVERYONE' | 'REGISTERED' | 'CONNECTIONS' | 'PRIVATE'>('PRIVATE')
  const [savingPhonePrivacy, setSavingPhonePrivacy] = useState(false)

  // Collapsible settings sections (headers always visible; tap to open)
  const [openSections, setOpenSections] = useState<
    Record<'privacy' | 'device' | 'about' | 'faq' | 'finance', boolean>
  >({ privacy: false, device: false, about: false, faq: false, finance: false })
  const toggleSection = (key: keyof typeof openSections) =>
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }))

  // Finance: seller payout bank account (Settings › Finance)
  const [bankOptions, setBankOptions] = useState<Array<{ code: string; name: string }>>([])
  const [bankCode, setBankCode] = useState('')
  const [bankQuery, setBankQuery] = useState('')
  const [bankDropdownOpen, setBankDropdownOpen] = useState(false)
  const filteredBanks = bankOptions.filter((b) => {
    const q = bankQuery.trim().toLowerCase()
    if (!q) return true
    return b.name.toLowerCase().includes(q) || b.code.toLowerCase().includes(q)
  })

  useEffect(() => {
    if (!bankQuery && bankCode && bankOptions.length > 0) {
      const match = bankOptions.find((b) => b.code === bankCode)
      if (match) setBankQuery(match.name)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bankOptions, bankCode])
  const [bankAccountNumber, setBankAccountNumber] = useState('')
  const [bankAccountName, setBankAccountName] = useState('')
  const [currentBank, setCurrentBank] = useState<any>(null)
  // Finance (payout bank account) is for approved sellers only — same
  // factor as Post Listing / My Listings. Users with an already-attached
  // bank account keep access so they can manage it.
  const canAccessFinance = Boolean(
    user &&
      (!user.status || user.status === 'ACTIVE') &&
      (user.role === 'ADMIN' ||
        user.agentApprovalStatus === 'APPROVED' ||
        ((user as any).approvedCategories?.length ?? 0) > 0 ||
        Boolean(currentBank))
  )
  const [savingBank, setSavingBank] = useState(false)

  useEffect(() => {
    if (!user) return
    fetch('/api/finance/banks')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.banks) setBankOptions(d.banks)
      })
      .catch(() => {})
    fetch('/api/me/bank-account')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setCurrentBank(d.bank || null)
          if (d.bank?.bankCode) setBankCode(d.bank.bankCode)
          if (d.bank?.accountName) setBankAccountName(d.bank.accountName)
        }
      })
      .catch(() => {})
  }, [user?.id])

  async function handleSaveBankAccount() {
    const digits = bankAccountNumber.replace(/\s+/g, '')
    if (!bankCode) {
      toast.error('Select your bank.')
      return
    }
    if (!/^\d{10}$/.test(digits)) {
      toast.error('Enter a valid 10-digit account number.')
      return
    }
    setSavingBank(true)
    try {
      const res = await fetch('/api/me/bank-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bankCode,
          accountNumber: digits,
          accountName: bankAccountName.trim() || undefined,
          bankName: bankOptions.find((b) => b.code === bankCode)?.name,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Could not save bank account.')
      setCurrentBank(data.bank || null)
      if (data.bank?.accountName) setBankAccountName(data.bank.accountName)
      toast.success(data.message || 'Bank account saved.')
    } catch (err: any) {
      toast.error(err?.message || 'Could not save bank account.')
    } finally {
      setSavingBank(false)
    }
  }

  async function handleRemoveBankAccount() {
    try {
      const res = await fetch('/api/me/bank-account', { method: 'DELETE' })
      if (res.ok) {
        setCurrentBank(null)
        setBankAccountNumber('')
        setBankAccountName('')
        toast.success('Bank account removed.')
      } else {
        toast.error('Could not remove bank account.')
      }
    } catch {
      toast.error('Network error removing bank account.')
    }
  }

  // Read receipts privacy state
  const [readReceipts, setReadReceipts] = useState(true)
  const [savingReadReceipts, setSavingReadReceipts] = useState(false)

  // Android APK update check: /downloads/version.json is published by the CI
  // pipeline (.github/workflows/android-apk.yml) with each automated build.
  // Inside the native app we compare it with the installed version (bridge)
  // and surface an "Update" state on the download button.
  const [apkUrl, setApkUrl] = useState(ANDROID_APK_URL)
  const [apkVersion, setApkVersion] = useState<{ versionName: string; versionCode: number } | null>(null)
  const [nativeAppVersion] = useState(() => getNativeAppVersion())
  const [callStatus, setCallStatus] = useState<NativeCallStatus | null>(null)
  useEffect(() => {
    const refresh = () => {
      const s = getNativeCallStatus()
      if (s) setCallStatus(s)
    }
    refresh()
    document.addEventListener('visibilitychange', refresh)
    return () => document.removeEventListener('visibilitychange', refresh)
  }, [])
  useEffect(() => {
    let cancelled = false
    fetch('/downloads/version.json', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled || !d) return
        if (typeof d.url === 'string' && d.url) setApkUrl(d.url)
        if (typeof d.versionName === 'string') {
          setApkVersion({ versionName: d.versionName, versionCode: Number(d.versionCode) || 0 })
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])
  const apkUpdateAvailable = Boolean(
    nativeAppVersion && apkVersion && apkVersion.versionCode > nativeAppVersion.versionCode
  )

  useEffect(() => {
    if (!user) return
    let cancelled = false
    fetch('/api/privacy/phone')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data?.visibility) {
          setPhoneVisibility(data.visibility)
        }
      })
      .catch(() => {})
    fetch('/api/privacy/read-receipts')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && typeof data?.enabled === 'boolean') {
          setReadReceipts(data.enabled)
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [user?.id])

  async function handleToggleReadReceipts(next: boolean) {
    const prev = readReceipts
    setReadReceipts(next)
    setSavingReadReceipts(true)
    try {
      const res = await fetch('/api/privacy/read-receipts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: next }),
      })
      if (res.ok) {
        toast.success(next ? 'Read receipts turned on' : 'Read receipts turned off')
      } else {
        setReadReceipts(prev)
        toast.error('Failed to update read receipts setting')
      }
    } catch {
      setReadReceipts(prev)
      toast.error('Network error updating read receipts')
    } finally {
      setSavingReadReceipts(false)
    }
  }

  async function handleUpdatePhoneVisibility(next: 'EVERYONE' | 'REGISTERED' | 'CONNECTIONS' | 'PRIVATE') {
    setPhoneVisibility(next)
    setSavingPhonePrivacy(true)
    try {
      const res = await fetch('/api/privacy/phone', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visibility: next }),
      })
      if (res.ok) {
        toast.success('Phone privacy setting updated')
      } else {
        toast.error('Failed to update phone privacy setting')
      }
    } catch {
      toast.error('Network error updating phone privacy')
    } finally {
      setSavingPhonePrivacy(false)
    }
  }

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

    // 4. Camera check
    if (typeof window !== 'undefined' && 'navigator' in window) {
      if ('permissions' in navigator && navigator.permissions?.query) {
        try {
          const res = await navigator.permissions.query({ name: 'camera' as any })
          setCameraStatus(res.state as 'granted' | 'prompt' | 'denied')
          if (res.state === 'granted') setShowCameraHelp(false)
          res.onchange = () => {
            setCameraStatus(res.state as 'granted' | 'prompt' | 'denied')
            if (res.state === 'granted') setShowCameraHelp(false)
          }
        } catch {
          setCameraStatus('prompt')
        }
      } else {
        setCameraStatus('prompt')
      }
    } else {
      setCameraStatus('denied')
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
        if (user) await subscribeUserToPush(user.id)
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

  const requestCamera = async () => {
    if (typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setPermissionNotice('Camera is not supported by your browser.')
      return
    }
    setPermissionNotice('Requesting camera access...')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } })
      setCameraStatus('granted')
      setShowCameraHelp(false)
      setPermissionNotice('Camera access granted! In-app video calling is ready.')
      stream.getTracks().forEach((track) => track.stop())
      setTimeout(() => setPermissionNotice(null), 4000)
    } catch (err: any) {
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        setCameraStatus('denied')
        setShowCameraHelp(true)
        setPermissionNotice('Camera was blocked. Please tap "Unblock in Browser" below.')
      } else {
        setPermissionNotice('Could not access camera: ' + err.message)
      }
      setTimeout(() => setPermissionNotice(null), 6000)
    }
  }

  // One tap to enable everything calling needs: microphone + camera (single
  // prompt), then notifications + push subscription for incoming-call ringing.
  const requestCallPermissions = async () => {
    if (typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setPermissionNotice('Calls are not supported in this browser.')
      return
    }
    setPermissionNotice('Requesting microphone and camera access...')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: { facingMode: 'user' },
      })
      stream.getTracks().forEach((track) => track.stop())
      setMicStatus('granted')
      setCameraStatus('granted')
      setShowMicHelp(false)
      setShowCameraHelp(false)
    } catch (err: any) {
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        setMicStatus('denied')
        setCameraStatus('denied')
        setShowMicHelp(true)
        setShowCameraHelp(true)
        setPermissionNotice('Microphone/camera blocked. Please allow them in your browser settings.')
      } else {
        setPermissionNotice('Could not access microphone/camera: ' + err.message)
      }
      setTimeout(() => setPermissionNotice(null), 6000)
      return
    }

    if ('Notification' in window) {
      const permission = await Notification.requestPermission().catch(() => 'denied' as NotificationPermission)
      setNotificationStatus(permission)
      if (permission === 'granted') {
        setShowNotificationHelp(false)
        if (user) await subscribeUserToPush(user.id).catch(() => false)
      }
    }

    setPermissionNotice('Voice & video calls enabled! You can now place and receive calls.')
    setTimeout(() => setPermissionNotice(null), 4000)
    checkPermissions()
  }

  if (!user) {
    return (
      <div className="flex-1 flex items-center justify-center p-6 bg-[#F8FAFC] dark:bg-[#080F1C]">
        <div className="auth-card max-w-md w-full bg-white dark:bg-[#0B1322] rounded-3xl p-8 text-center">
          <div className="mx-auto h-16 w-16 rounded-2xl bg-gradient-to-br from-[#FCF6E2] to-[#F3E2AC] dark:from-[#16233A]/80 dark:to-[#1B2B45] border border-[#E4C35A]/70 dark:border-[#C9A227]/30 flex items-center justify-center mb-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]">
            <SettingsIcon className="h-8 w-8 text-[#3B6FE0] dark:text-[#7FA8FF]" />
          </div>

          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            Log in to view settings
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-2 mb-6 leading-relaxed">
            Manage your notifications, privacy, permissions, and account preferences.
          </p>

          <div className="space-y-2.5">
            <Button
              className="w-full h-10 bg-[#3B6FE0] dark:bg-[#2E5CCB] hover:bg-[#2A54BF] dark:hover:bg-[#4B7BE5] text-white font-semibold text-xs shadow-md shadow-[#3B6FE0]/25 cursor-pointer"
              onClick={() => onOpenAuth('login')}
            >
              <LogIn className="h-4 w-4 mr-2" /> Log in to Mapstar
            </Button>
            <Button
              variant="outline"
              className="w-full h-10 border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#080F1C] text-xs font-semibold cursor-pointer"
              onClick={() => onOpenAuth('signup')}
            >
              Create a free Mapstar account
            </Button>
          </div>
        </div>
      </div>
    )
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

        {/* Privacy & Contact Settings Section */}
        <div className="bg-white dark:bg-[#101A2B] border border-[#DCE7F7] dark:border-[#223250] rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
          <button
            type="button"
            onClick={() => toggleSection('privacy')}
            aria-expanded={openSections.privacy}
            className="w-full flex items-start justify-between gap-3 text-left cursor-pointer"
          >
            <span className="block">
              <h2 className="text-sm sm:text-base font-extrabold text-[#0F1B2D] dark:text-[#EAF2FF] flex items-center gap-2">
                <Lock className="h-4 w-4 text-[#3B6FE0] dark:text-[#7FA8FF]" />
                Privacy &amp; Contact
              </h2>
              <p className="text-xs text-[#5F7291] dark:text-[#93A7C4] mt-0.5">
                Control who can reveal your phone number on your profile. Anti-scraping protection is always active.
              </p>
            </span>
            <ChevronDown
              className={`h-4 w-4 shrink-0 mt-1 text-[#5F7291] dark:text-[#93A7C4] transition-transform duration-200 ${openSections.privacy ? 'rotate-180' : ''}`}
            />
          </button>

          {openSections.privacy && (
          <>
          {user ? (
            <div className="space-y-3">
              <div className="p-4 rounded-2xl bg-[#F6F9FF] dark:bg-[#0B1220] border border-[#DCE7F7]/80 dark:border-[#223250] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#0F1B2D] dark:text-[#EAF2FF]">
                    <Phone className="h-3.5 w-3.5 text-[#3B6FE0] dark:text-[#7FA8FF]" />
                    <span>Phone Number Visibility</span>
                  </div>
                  <p className="text-[11px] text-[#5F7291] dark:text-[#93A7C4]">
                    {phoneVisibility === 'PRIVATE'
                      ? 'Private: Only you can view your phone number.'
                      : phoneVisibility === 'CONNECTIONS'
                      ? 'Connections: Only users you have messaged or transacted with can reveal it.'
                      : phoneVisibility === 'REGISTERED'
                      ? 'Registered Users: Signed-in Mapstar members can request to reveal it.'
                      : 'Everyone: Visitors can request to reveal it (rate-limited).'}
                  </p>
                </div>
                <select
                  value={phoneVisibility}
                  disabled={savingPhonePrivacy}
                  onChange={(e) => handleUpdatePhoneVisibility(e.target.value as any)}
                  className="h-9 px-3 rounded-xl border border-[#DCE7F7] dark:border-[#223250] bg-white dark:bg-[#101A2B] text-xs font-semibold text-[#0F1B2D] dark:text-[#EAF2FF] cursor-pointer shrink-0"
                >
                  <option value="PRIVATE">Private (Only Me)</option>
                  <option value="CONNECTIONS">Connections / Interactions</option>
                  <option value="REGISTERED">Registered Users</option>
                  <option value="EVERYONE">Everyone</option>
                </select>
              </div>

              <div className="p-4 rounded-2xl bg-[#F6F9FF] dark:bg-[#0B1220] border border-[#DCE7F7]/80 dark:border-[#223250] flex items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#0F1B2D] dark:text-[#EAF2FF]">
                    <CheckCheck className="h-3.5 w-3.5 text-[#3B6FE0] dark:text-[#7FA8FF]" />
                    <span>Read Receipts</span>
                  </div>
                  <p className="text-[11px] text-[#5F7291] dark:text-[#93A7C4]">
                    If turned off, you won&apos;t send or see read receipts in direct messages. Read receipts are always sent for group chats.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={readReceipts}
                  aria-label="Toggle read receipts"
                  disabled={savingReadReceipts}
                  onClick={() => handleToggleReadReceipts(!readReceipts)}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-60 ${
                    readReceipts ? 'bg-[#3B6FE0]' : 'bg-[#C9D8EE] dark:bg-[#223250]'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                      readReceipts ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-2xl bg-[#F6F9FF] dark:bg-[#0B1220] border border-[#DCE7F7]/80 dark:border-[#223250] flex items-center justify-between gap-3">
              <p className="text-xs text-[#5F7291] dark:text-[#93A7C4]">
                Sign in to manage your phone number privacy settings.
              </p>
              <Button
                size="sm"
                onClick={() => onOpenAuth('login')}
                className="h-8 px-3 text-xs font-bold bg-[#3B6FE0] hover:bg-[#2A54BF] text-white rounded-xl cursor-pointer"
              >
                Log In
              </Button>
            </div>
          )}
          </>
          )}
        </div>

        {/* 1. Device Permissions Section */}
        <div className="bg-white dark:bg-[#101A2B] border border-[#DCE7F7] dark:border-[#223250] rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-[#DCE7F7]/70 dark:border-[#223250] pb-3">
            <button
              type="button"
              onClick={() => toggleSection('device')}
              aria-expanded={openSections.device}
              className="flex items-center gap-2 cursor-pointer text-left"
            >
              <Compass className="h-4 w-4 text-[#3B6FE0] dark:text-[#7FA8FF]" />
              <h2 className="text-sm font-bold text-[#0F1B2D] dark:text-[#EAF2FF]">
                Device Access & Hardware Controls
              </h2>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-[#5F7291] dark:text-[#93A7C4] transition-transform duration-200 ${openSections.device ? 'rotate-180' : ''}`}
              />
            </button>
            <Button
              variant="ghost"
              size="sm"
              onClick={checkPermissions}
              className="h-7 px-2 text-[11px] text-[#3B6FE0] dark:text-[#7FA8FF] cursor-pointer"
            >
              <RefreshCw className="h-3 w-3 mr-1" /> Re-check
            </Button>
          </div>

          {openSections.device && (
          <>
          <Button
            type="button"
            onClick={requestCallPermissions}
            className="w-full h-9 bg-[#3B6FE0] hover:bg-[#2A54BF] dark:bg-[#2E5CCB] text-white text-xs font-bold rounded-xl cursor-pointer shadow-md shadow-[#3B6FE0]/20"
          >
            <PhoneCall className="h-4 w-4 mr-2" /> Enable Voice & Video Calls
          </Button>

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
                      Receive instant alerts on listing price cuts, new offers, and seller replies.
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
                      Required to place and receive encrypted voice calls with verified sellers and members.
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

            {/* Camera Permission Row */}
            <div className="p-3.5 rounded-2xl bg-[#F6F9FF] dark:bg-[#0B1220] border border-[#DCE7F7]/70 dark:border-[#223250] space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="p-2 rounded-xl bg-cyan-100/70 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-400 shrink-0 mt-0.5">
                    <Video className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-[#0F1B2D] dark:text-[#EAF2FF]">
                        Camera Hardware Access
                      </span>
                      {cameraStatus === 'granted' && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="h-3 w-3" /> Enabled
                        </span>
                      )}
                      {cameraStatus === 'denied' && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                          <AlertCircle className="h-3 w-3" /> Blocked
                        </span>
                      )}
                      {cameraStatus === 'prompt' && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-500">
                          Permission Needed
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#5F7291] dark:text-[#93A7C4] leading-tight mt-0.5">
                      Required to place and receive video calls with verified sellers and members.
                    </p>
                  </div>
                </div>

                <Button
                  size="sm"
                  variant="outline"
                  onClick={requestCamera}
                  className={`h-8 px-3 text-xs font-semibold shrink-0 rounded-xl cursor-pointer transition ${
                    cameraStatus === 'granted'
                      ? 'border-emerald-200 text-emerald-700 bg-emerald-50/50 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300'
                      : 'border-[#DCE7F7] dark:border-[#223250] text-[#3B6FE0] dark:text-[#7FA8FF] hover:bg-white dark:hover:bg-[#101A2B]'
                  }`}
                >
                  {cameraStatus === 'granted' ? 'Camera Ready' : 'Enable Camera'}
                </Button>
              </div>

              {showCameraHelp && cameraStatus === 'denied' && (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-[#14213A] border border-amber-200 dark:border-amber-900/60 text-xs text-[#3B6FE0] dark:text-[#7FA8FF] space-y-2">
                  <p className="text-[11px] leading-relaxed">
                    <strong>To unblock in your phone or browser:</strong> Tap the lock or tune icon in your browser address bar (or on mobile: Phone Settings &gt; Apps &gt; Browser &gt; Permissions &gt; Camera), set to <strong>Allow</strong>, then tap Re-check below.
                  </p>
                  <Button
                    size="sm"
                    onClick={() => {
                      checkPermissions()
                      requestCamera()
                    }}
                    className="w-full h-8 text-xs font-semibold bg-[#3B6FE0] hover:bg-[#2A54BF] dark:bg-[#2E5CCB] text-white rounded-lg cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5 mr-1.5" /> Re-check & Enable Camera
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
          </>
          )}
        </div>

        {/* 2. ABOUT MAPSTAR SECTION (Replacing Regulated Fee Guarantee, including Rights & FAQs) */}
        <div className="bg-white dark:bg-[#101A2B] border border-[#DCE7F7] dark:border-[#223250] rounded-3xl p-5 sm:p-6 shadow-sm space-y-5">
          <div className="border-b border-[#DCE7F7]/70 dark:border-[#223250] pb-3">
            <button
              type="button"
              onClick={() => toggleSection('about')}
              aria-expanded={openSections.about}
              className="w-full flex items-start justify-between gap-3 text-left cursor-pointer"
            >
              <span className="block">
                <span className="flex items-center gap-2">
                  <Info className="h-4 w-4 text-[#3B6FE0] dark:text-[#7FA8FF]" />
                  <h2 className="text-base font-bold text-[#0F1B2D] dark:text-[#EAF2FF]">
                    About Mapstar
                  </h2>
                </span>
                <p className="text-xs text-[#5F7291] dark:text-[#93A7C4] mt-1 leading-relaxed">
                  Nigeria&apos;s verified marketplace for property, vehicles, electronics, fashion, home goods &amp; more. Built to bring safety, fairness, and transparent pricing to every transaction.
                </p>
              </span>
              <ChevronDown
                className={`h-4 w-4 shrink-0 mt-1 text-[#5F7291] dark:text-[#93A7C4] transition-transform duration-200 ${openSections.about ? 'rotate-180' : ''}`}
              />
            </button>
          </div>

          {openSections.about && (
          <>
          {/* Core Rights & Consumer Protections */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#5F7291] dark:text-[#93A7C4] flex items-center gap-1.5">
              <Scale className="h-3.5 w-3.5 text-[#3B6FE0] dark:text-[#7FA8FF]" /> Member Rights &amp; Protections
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3.5 rounded-2xl bg-[#F6F9FF] dark:bg-[#0B1220] border border-[#DCE7F7]/70 dark:border-[#223250] space-y-1">
                <span className="text-xs font-extrabold text-[#0F1B2D] dark:text-white flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" /> Transparent Upfront Fees
                </span>
                <p className="text-[11px] text-[#5F7291] dark:text-[#93A7C4] leading-relaxed">
                  Every listing shows its full fee breakdown — price, service fees, and deposits — before you commit, so there are no surprises.
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-[#F6F9FF] dark:bg-[#0B1220] border border-[#DCE7F7]/70 dark:border-[#223250] space-y-1">
                <span className="text-xs font-extrabold text-[#0F1B2D] dark:text-white flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" /> Secure Deposit Protection
                </span>
                <p className="text-[11px] text-[#5F7291] dark:text-[#93A7C4] leading-relaxed">
                  Deposits are held securely and refunded in full within 14 days of return or delivery unless verified damage or dispute is proven with evidence.
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-[#F6F9FF] dark:bg-[#0B1220] border border-[#DCE7F7]/70 dark:border-[#223250] space-y-1">
                <span className="text-xs font-extrabold text-[#0F1B2D] dark:text-white flex items-center gap-1.5">
                  <Building className="h-4 w-4 text-[#3B6FE0] dark:text-[#7FA8FF]" /> Direct Seller Access
                </span>
                <p className="text-[11px] text-[#5F7291] dark:text-[#93A7C4] leading-relaxed">
                  Members connect straight to verified sellers and owners with transparent pricing and no hidden charges.
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-[#F6F9FF] dark:bg-[#0B1220] border border-[#DCE7F7]/70 dark:border-[#223250] space-y-1">
                <span className="text-xs font-extrabold text-[#0F1B2D] dark:text-white flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4 text-amber-500" /> Verified Credibility
                </span>
                <p className="text-[11px] text-[#5F7291] dark:text-[#93A7C4] leading-relaxed">
                  Sellers build evidence-based trust through identity verification, confirmed deals, and transaction-gated reviews.
                </p>
              </div>
            </div>
          </div>

          <Separator className="bg-[#DCE7F7]/70 dark:bg-[#223250]" />
          </>
          )}

          {/* Frequently Asked Questions (FAQ) Accordion */}
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => toggleSection('faq')}
              aria-expanded={openSections.faq}
              className="w-full flex items-center justify-between gap-2 cursor-pointer text-left"
            >
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#5F7291] dark:text-[#93A7C4] flex items-center gap-1.5">
                <HelpCircle className="h-3.5 w-3.5 text-[#3B6FE0] dark:text-[#7FA8FF]" /> Frequently Asked Questions (FAQs)
              </h3>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-[#5F7291] dark:text-[#93A7C4] transition-transform duration-200 ${openSections.faq ? 'rotate-180' : ''}`}
              />
            </button>

            {openSections.faq && (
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
            )}
          </div>

        </div>

        {/* FINANCE: Seller payout bank account (approved sellers only) */}
        {canAccessFinance && (
        <div className="bg-white dark:bg-[#101A2B] border border-[#DCE7F7] dark:border-[#223250] rounded-3xl p-5 sm:p-6 shadow-sm space-y-3">
          <button
            type="button"
            onClick={() => toggleSection('finance')}
            aria-expanded={openSections.finance}
            className="w-full flex items-start justify-between gap-3 text-left cursor-pointer"
          >
            <span className="block">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#5F7291] dark:text-[#93A7C4] flex items-center gap-1.5">
                <Landmark className="h-3.5 w-3.5 text-[#3B6FE0] dark:text-[#7FA8FF]" /> Finance — Payout Bank Account
              </h3>
              <p className="text-[11px] text-[#5F7291] dark:text-[#93A7C4] mt-1 leading-relaxed">
                Withdrawals and Speed Up payouts are sent directly to this Nigerian bank account via Flutterwave.
                Settled earnings stay in your wallet until you withdraw them.
              </p>
            </span>
            <ChevronDown
              className={`h-4 w-4 shrink-0 mt-0.5 text-[#5F7291] dark:text-[#93A7C4] transition-transform duration-200 ${openSections.finance ? 'rotate-180' : ''}`}
            />
          </button>

          {openSections.finance && (
          <>
          {currentBank && (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 px-3.5 py-3">
              <div className="min-w-0">
                <p className="text-xs font-bold text-emerald-800 dark:text-emerald-200 truncate">
                  {currentBank.bankName} · {currentBank.accountLast4}
                </p>
                <p className="text-[11px] text-emerald-700/80 dark:text-emerald-300/80 truncate">
                  {currentBank.accountName || 'Account name not verified'}
                  {currentBank.verifiedAt ? ' · Verified' : ''}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleRemoveBankAccount}
                className="h-8 px-3 text-[11px] font-bold border-rose-200 text-rose-600 hover:bg-rose-50 dark:border-rose-900/60 dark:hover:bg-rose-950/30 rounded-xl cursor-pointer shrink-0"
              >
                Remove
              </Button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="relative">
              <Label className="text-xs font-semibold text-slate-800 dark:text-slate-200">Bank</Label>
              <Input
                value={bankQuery}
                onChange={(e) => {
                  setBankQuery(e.target.value)
                  setBankDropdownOpen(true)
                  const match = bankOptions.find(
                    (b) => b.name.toLowerCase() === e.target.value.trim().toLowerCase()
                  )
                  setBankCode(match ? match.code : '')
                }}
                onFocus={() => setBankDropdownOpen(true)}
                onBlur={() => window.setTimeout(() => setBankDropdownOpen(false), 120)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setBankDropdownOpen(false)
                }}
                placeholder="Search your bank…"
                autoComplete="off"
                className="mt-1 h-10 text-xs rounded-xl"
              />
              {bankDropdownOpen && (
                <div className="absolute left-0 right-0 top-full mt-1 z-30 max-h-56 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] shadow-xl">
                  {bankOptions.length === 0 ? (
                    <p className="px-3 py-2.5 text-xs text-slate-500 dark:text-slate-400">
                      Loading banks…
                    </p>
                  ) : filteredBanks.length === 0 ? (
                    <p className="px-3 py-2.5 text-xs text-slate-500 dark:text-slate-400">
                      No banks match “{bankQuery}”
                    </p>
                  ) : (
                    filteredBanks.slice(0, 60).map((b) => (
                      <button
                        key={b.code}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault()
                          setBankCode(b.code)
                          setBankQuery(b.name)
                          setBankDropdownOpen(false)
                        }}
                        className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left text-xs cursor-pointer hover:bg-slate-50 dark:hover:bg-white/5 ${
                          b.code === bankCode
                            ? 'font-bold text-[#3B6FE0] dark:text-[#7FA8FF]'
                            : 'text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        <span className="truncate">{b.name}</span>
                        <span className="text-[10px] text-slate-400 font-mono shrink-0">
                          {b.code}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
            <div>
              <Label className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Account number (10 digits)
              </Label>
              <Input
                inputMode="numeric"
                maxLength={10}
                value={bankAccountNumber}
                onChange={(e) => setBankAccountNumber(e.target.value.replace(/[^\d]/g, ''))}
                placeholder="e.g. 0123456789"
                className="mt-1 h-10 text-xs rounded-xl"
              />
            </div>
          </div>

          <div>
            <Label className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Account name
            </Label>
            <Input
              value={bankAccountName}
              onChange={(e) => setBankAccountName(e.target.value)}
              placeholder="Verified automatically from your bank details"
              className="mt-1 h-10 text-xs rounded-xl"
            />
            <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
              We verify the name with your bank via Flutterwave. Only enter it manually if verification is unavailable.
            </p>
          </div>

          <div className="flex justify-end">
            <Button
              type="button"
              size="sm"
              disabled={savingBank}
              onClick={handleSaveBankAccount}
              className="h-9 px-4 text-xs font-bold bg-[#3B6FE0] hover:bg-[#2A54BF] text-white rounded-xl cursor-pointer disabled:opacity-60"
            >
              {savingBank ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> Verifying…
                </>
              ) : (
                'Verify & save bank account'
              )}
            </Button>
          </div>
          </>
          )}
        </div>
        )}

        {/* 3. DOWNLOAD THE MAPSTAR APP SECTION */}
        <div className="bg-white dark:bg-[#101A2B] border border-[#DCE7F7] dark:border-[#223250] rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
          <div className="border-b border-[#DCE7F7]/70 dark:border-[#223250] pb-3">
            <div className="flex items-center gap-2">
              <Smartphone className="h-4 w-4 text-[#3B6FE0] dark:text-[#7FA8FF]" />
              <h2 className="text-base font-bold text-[#0F1B2D] dark:text-[#EAF2FF]">
                Download the Mapstar App
              </h2>
            </div>
            <p className="text-xs text-[#5F7291] dark:text-[#93A7C4] mt-1 leading-relaxed">
              The full app feels faster and — most importantly — rings for calls
              and messages even when Mapstar is completely closed or your phone
              screen is locked.
            </p>
          </div>

          {/* Android */}
          <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-[#F6F9FF] dark:bg-[#0B1220] border border-[#DCE7F7]/70 dark:border-[#223250]">
            <div className="h-10 w-10 shrink-0 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <Smartphone className="h-5 w-5" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-[#0F1B2D] dark:text-[#EAF2FF] flex items-center gap-2">
                Android
                {apkUpdateAvailable && (
                  <Badge className="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 text-[10px]">
                    Update available
                  </Badge>
                )}
              </p>
              <p className="text-[11px] text-[#5F7291] dark:text-slate-400 leading-tight">
                {apkVersion
                  ? `Version ${apkVersion.versionName} (build ${apkVersion.versionCode}) — installs directly on your phone.`
                  : 'Direct APK download — installs on your phone in under a minute.'}
              </p>
            </div>
            <Button
              asChild
              size="sm"
              className="shrink-0 bg-[#3B6FE0] hover:bg-[#2A54BF] dark:bg-amber-600 dark:hover:bg-amber-500 text-white font-bold text-xs rounded-xl shadow-md"
            >
              <a href={apkUrl} download="mapstar.apk">
                <Download className="h-3.5 w-3.5 mr-1.5" />
                {apkUpdateAvailable ? 'Update Now' : 'Download APK'}
              </a>
            </Button>
          </div>

          {/* iOS */}
          <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-[#F6F9FF] dark:bg-[#0B1220] border border-dashed border-[#DCE7F7] dark:border-[#223250] opacity-80">
            <div className="h-10 w-10 shrink-0 rounded-xl bg-slate-200 dark:bg-slate-800 text-[#5F7291] flex items-center justify-center">
              <Smartphone className="h-5 w-5" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-[#0F1B2D] dark:text-[#EAF2FF]">iPhone (iOS)</p>
              <p className="text-[11px] text-[#5F7291] dark:text-slate-400 leading-tight">
                Native iPhone app is on the way — for now, use Safari → Share →
                &ldquo;Add to Home Screen&rdquo;.
              </p>
            </div>
            <Button
              size="sm"
              disabled
              className="shrink-0 font-bold text-xs rounded-xl cursor-not-allowed"
            >
              Coming Soon
            </Button>
          </div>

          <p className="text-[11px] text-[#5F7291] dark:text-slate-500 leading-relaxed">
            After downloading, your phone may ask to allow installs from your
            browser — tap Allow, then Install. On first launch, accept the
            notification, microphone/camera, battery and full-screen prompts so
            calls ring over the lock screen.
          </p>
          {nativeAppVersion && (
            <div className="flex flex-col items-start gap-1.5">
              <button
                type="button"
                onClick={() => openNativeFullScreenSettings()}
                className="text-[11px] font-semibold text-[#5F7291] dark:text-slate-400 hover:underline cursor-pointer"
              >
                Allow full-screen calls on the lock screen
              </button>
              {callStatus && (
                <div className="w-full space-y-1 pt-1 text-[11px] leading-relaxed">
                  <p className="font-bold text-[#0F1B2D] dark:text-[#EAF2FF]">Ringing setup on this device</p>
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className={callStatus.notifications ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500 dark:text-rose-400'}>
                      {callStatus.notifications ? '✓' : '✗'} Notifications allowed
                    </span>
                    {!callStatus.notifications && (
                      <button type="button" onClick={() => openNativeNotificationSettings()} className="shrink-0 font-bold text-[#3B6FE0] dark:text-[#7FA8FF] hover:underline cursor-pointer">
                        Fix
                      </button>
                    )}
                  </div>
                  <p className={callStatus.telecomEnabled ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500 dark:text-rose-400'}>
                    {callStatus.telecomEnabled ? '✓' : '✗'} Calling account enabled — if off, enable in your Phone app → Settings → Calling accounts → Mapstar
                  </p>
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className={callStatus.fullScreenIntent ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500 dark:text-rose-400'}>
                      {callStatus.fullScreenIntent ? '✓' : '✗'} Full-screen calls on lock screen
                    </span>
                    {!callStatus.fullScreenIntent && (
                      <button type="button" onClick={() => openNativeFullScreenSettings()} className="shrink-0 font-bold text-[#3B6FE0] dark:text-[#7FA8FF] hover:underline cursor-pointer">
                        Fix
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
