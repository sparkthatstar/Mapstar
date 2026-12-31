'use client'

import { useEffect, useState, useMemo } from 'react'
import {
  Star,
  Users,
  Database,
  Trash2,
  Shield,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Search,
  Building,
  Plus,
  X,
  Lock,
  Activity,
  Clock,
  Sparkles,
  Check,
  ExternalLink,
  ChevronRight,
  Flame,
  UserX,
  Server,
  Zap,
  LogIn,
  MessageSquare,
  Radio,
  ShieldAlert,
  BadgeCheck,
  Flag,
  Send,
  Loader2,
  Scale,
  PauseCircle,
  Ban,
  XCircle,
  CreditCard,
  Map,
  ChevronDown,
  Phone,
  PhoneCall,
  PhoneIncoming,
  PhoneOff,
  PhoneMissed,
  ArrowRight,
  Mail,
  MessageCircle,
  MessageSquareReply,
  User,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { Switch } from '@/components/ui/switch'
import { toast } from 'sonner'
import { AuthedUser } from '@/components/mapstar/login-signup-dialog'
import { MockListing, formatNaira } from '@/lib/mock-data'
import { MARKETPLACE_CATEGORIES } from '@/lib/categories'
import WalletDashboard from '@/components/mapstar/wallet-dashboard'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'

interface StarPowerViewProps {
  user: AuthedUser | null
  onOpenListingDetail?: (id: string) => void
  onOpenSellerChat?: (target: { userId: string; name: string; email?: string }) => void
}

type StarPowerTab = 'users' | 'appeals' | 'verifications' | 'finance' | 'listings' | 'database' | 'chats' | 'complaints' | 'activity' | 'calls' | 'api_management'

export default function StarPowerView({
  user,
  onOpenListingDetail,
  onOpenSellerChat,
}: StarPowerViewProps) {
  const [activeTab, setActiveTab] = useState<StarPowerTab | null>(null)
  const [starLight, setStarLight] = useState(false)
  const [starCreditsRateInput, setStarCreditsRateInput] = useState('0.01')
  const [starCreditsCostInput, setStarCreditsCostInput] = useState('500')
  const [savingStarCreditsConfig, setSavingStarCreditsConfig] = useState(false)

  useEffect(() => {
    fetch('/api/fees')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.config) {
          if (typeof d.config.starCreditsPerNaira === 'number') {
            setStarCreditsRateInput(String(d.config.starCreditsPerNaira))
          }
          if (typeof d.config.starCreditsPerPremiumListing === 'number') {
            setStarCreditsCostInput(String(d.config.starCreditsPerPremiumListing))
          }
        }
      })
      .catch(() => {})
  }, [])

  async function handleSaveStarCreditsConfig(e: React.FormEvent) {
    e.preventDefault()
    setSavingStarCreditsConfig(true)
    try {
      const res = await fetch('/api/fees', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          starCreditsPerNaira: Number(starCreditsRateInput),
          starCreditsPerPremiumListing: Number(starCreditsCostInput),
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Failed to update Star Credits config')
      toast.success('Star Credits configuration updated!')
    } catch (err: any) {
      toast.error(err?.message || 'Error saving Star Credits configuration')
    } finally {
      setSavingStarCreditsConfig(false)
    }
  }

  useEffect(() => {
    try {
      setStarLight(localStorage.getItem('mapstar_star_power_light') === 'true')
    } catch {}
  }, [])

  function toggleStarLight(next: boolean) {
    setStarLight(next)
    try {
      localStorage.setItem('mapstar_star_power_light', String(next))
    } catch {}
  }

  // Database status state
  const [dbStatus, setDbStatus] = useState<any>(null)
  const [loadingDb, setLoadingDb] = useState(false)

  // Users state
  const [usersList, setUsersList] = useState<AuthedUser[]>([])
  const [loginActivity, setLoginActivity] = useState<any[]>([])
  const [userSearch, setUserSearch] = useState('')
  const [loadingUsers, setLoadingUsers] = useState(false)
  const [deletingUserId, setDeletingUserId] = useState<string | null>(null)
  const [confirmDeleteUser, setConfirmDeleteUser] = useState<AuthedUser | null>(null)

  // Verification applications state
  const [verifications, setVerifications] = useState<any[]>([])
  const [verifiedAccounts, setVerifiedAccounts] = useState<any[]>([])
  const [loadingVerifications, setLoadingVerifications] = useState(false)
  const [confirmClearQueue, setConfirmClearQueue] = useState(false)
  const [clearingQueue, setClearingQueue] = useState(false)
  const [processingVerifId, setProcessingVerifId] = useState<string | null>(null)
  const [revokingUserId, setRevokingUserId] = useState<string | null>(null)

  // Agent / Landlord Chats state
  const [agentChatThreads, setAgentChatThreads] = useState<any[]>([])
  const [selectedAgentThread, setSelectedAgentThread] = useState<any | null>(null)
  const [agentChatMessages, setAgentChatMessages] = useState<any[]>([])
  const [adminReplyText, setAdminReplyText] = useState('')
  const [loadingAgentChats, setLoadingAgentChats] = useState(false)
  const [sendingAdminReply, setSendingAdminReply] = useState(false)
  const [upgradingListingId, setUpgradingListingId] = useState<string | null>(null)

  // Listings state
  const [listings, setListings] = useState<MockListing[]>([])
  const [listingSearch, setListingSearch] = useState('')
  const [loadingListings, setLoadingListings] = useState(false)
  const [isDatabaseSource, setIsDatabaseSource] = useState(false)
  const [deletingListingId, setDeletingListingId] = useState<string | null>(null)
  const [confirmClearAllListings, setConfirmClearAllListings] = useState(false)
  const [clearingListings, setClearingListings] = useState(false)
  const [seeding, setSeeding] = useState(false)

  // Wipe database state
  const [wipingDatabase, setWipingDatabase] = useState(false)
  const [confirmWipeModal, setConfirmWipeModal] = useState(false)

  // Chat storage & space management state
  const [chatStats, setChatStats] = useState<any>(null)
  const [loadingChatStats, setLoadingChatStats] = useState(false)
  const [purgingChat, setPurgingChat] = useState(false)
  const [confirmPurgeAllChats, setConfirmPurgeAllChats] = useState(false)
  const [confirmPurgeChannelId, setConfirmPurgeChannelId] = useState<string | null>(null)

  // User Account Moderation (Ban / Suspend) state
  const [moderatingUser, setModeratingUser] = useState<AuthedUser | null>(null)
  const [moderationTargetStatus, setModerationTargetStatus] = useState<'ACTIVE' | 'SUSPENDED' | 'BANNED'>('SUSPENDED')
  const [moderationReasonInput, setModerationReasonInput] = useState('')
  const [savingUserModeration, setSavingUserModeration] = useState(false)

  // Appeals state
  const [appealsList, setAppealsList] = useState<any[]>([])
  const [loadingAppeals, setLoadingAppeals] = useState(false)
  const [appealFilter, setAppealFilter] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED'>('PENDING')
  const [appealTypeFilter, setAppealTypeFilter] = useState<'ALL' | 'ACCOUNT' | 'CHANNEL'>('ALL')
  const [appealSearch, setAppealSearch] = useState('')
  const [resolvingAppeal, setResolvingAppeal] = useState<any | null>(null)
  const [appealDecision, setAppealDecision] = useState<'APPROVE' | 'REJECT'>('APPROVE')
  const [appealAdminNotes, setAppealAdminNotes] = useState('')
  const [submittingResolution, setSubmittingResolution] = useState(false)
  const [replyingAppeal, setReplyingAppeal] = useState<any | null>(null)
  const [appealReplyMessage, setAppealReplyMessage] = useState('')
  const [submittingReply, setSubmittingReply] = useState(false)

  // Complaints / Customer Service state
  const [complaints, setComplaints] = useState<any[]>([])
  const [loadingComplaints, setLoadingComplaints] = useState(false)
  const [resolvingTicketId, setResolvingTicketId] = useState<string | null>(null)

  // Channel Reports & User Reports state (Feature 3)
  const [channelReports, setChannelReports] = useState<any[]>([])
  const [loadingChannelReports, setLoadingChannelReports] = useState(false)
  const [userReports, setUserReports] = useState<any[]>([])
  const [loadingUserReports, setLoadingUserReports] = useState(false)
  const [moderationSubTab, setModerationSubTab] = useState<'channels' | 'users' | 'complaints'>('channels')
  const [resolvingReportId, setResolvingReportId] = useState<string | null>(null)
  const [resolvingUserReportId, setResolvingUserReportId] = useState<string | null>(null)

  // Voice Call History Tracker state
  const [callHistory, setCallHistory] = useState<any[]>([])
  const [callStats, setCallStats] = useState<any>({
    totalCalls: 0,
    completedCalls: 0,
    missedCalls: 0,
    declinedCalls: 0,
    activeCalls: 0,
    totalDuration: 0,
    avgDuration: 0,
  })
  const [loadingCalls, setLoadingCalls] = useState(false)
  const [callSearch, setCallSearch] = useState('')
  const [callFilter, setCallFilter] = useState<'ALL' | 'COMPLETED' | 'MISSED' | 'DECLINED' | 'IN_PROGRESS'>('ALL')
  const [deletingCallId, setDeletingCallId] = useState<string | null>(null)
  const [clearingCalls, setClearingCalls] = useState(false)
  const [confirmClearCallsModal, setConfirmClearCallsModal] = useState(false)

  // API Management state (TURN relay toggle + usage)
  const [apiMgmt, setApiMgmt] = useState<any>(null)
  const [loadingApiMgmt, setLoadingApiMgmt] = useState(false)
  const [togglingTurn, setTogglingTurn] = useState(false)
  const [togglingFw, setTogglingFw] = useState(false)
  const [financeData, setFinanceData] = useState<any>(null)
  const [financeProvider, setFinanceProvider] = useState<string | null>(null)
  const [financeLedger, setFinanceLedger] = useState<'flutter' | 'pl' | null>(null)
  const [financeCounts, setFinanceCounts] = useState({ alerts: 3, payouts: 3, journals: 10, payments: 10 })
  const [financeAccountFilter, setFinanceAccountFilter] = useState('')
  const [expandedJournals, setExpandedJournals] = useState<Record<string, boolean>>({})
  const [adjForm, setAdjForm] = useState({
    reference: '',
    debitAccount: 'flutterwave_payout_balance',
    creditAccount: 'available_seller_payables',
    amount: '',
    ownerUserId: '',
    memo: '',
  })
  const [savingAdj, setSavingAdj] = useState(false)
  const groupedJournals = useMemo(() => {
    // `Map` in this file is the lucide icon import shadowing the global
    // constructor — construct explicitly via globalThis.
    const journalMap = new (globalThis as any).Map()
    for (const e of financeData?.journalEntries || []) {
      const arr = journalMap.get(e.journalRef) || []
      arr.push(e)
      journalMap.set(e.journalRef, arr)
    }
    return [...journalMap.entries()].map(([ref, lines]: any) => ({
      ref,
      lines,
      memo: lines[0]?.memo || '',
      total: lines.reduce((s: number, l: any) => s + (Number(l.debitNaira) || 0), 0),
      at: lines[0]?.createdAt || null,
    }))
  }, [financeData])
  const [dbUsage, setDbUsage] = useState<any>(null)
  const [loadingDbUsage, setLoadingDbUsage] = useState(false)
  const FINANCE_PROVIDER_OPTIONS = [
    { id: 'FLUTTERWAVE', label: 'Flutterwave', status: 'ACTIVE', blurb: 'Collections, escrow settlement, bank-transfer payouts, reconciliation.' },
    { id: 'PAYSTACK', label: 'Paystack', status: 'COMING_SOON', blurb: 'Direct purchase rail — integration coming soon. Mapstar fee rates already configurable.' },
    { id: 'ESCROW_PAY', label: 'EscrowPay', status: 'COMING_SOON', blurb: 'Escrow-protected purchase rail — integration coming soon.' },
    { id: 'KETA_PAY', label: 'KetaPay', status: 'COMING_SOON', blurb: 'Escrow-protected purchase rail — integration coming soon.' },
  ]
  const [loadingFinance, setLoadingFinance] = useState(false)
  const [financeRefQuery, setFinanceRefQuery] = useState('')
  const [resolvingAlertId, setResolvingAlertId] = useState<string | null>(null)
  const [runningReconciliation, setRunningReconciliation] = useState(false)
  const [mapstarRatesInput, setMapstarRatesInput] = useState<
    Record<string, { percent: string; fixedNaira: string; capNaira: string }>
  >({})
  const [savingMapstarRates, setSavingMapstarRates] = useState(false)
  const [apiMgmtDetail, setApiMgmtDetail] = useState<
    'turn' | 'flutterwave' | 'firebase' | 'supabase' | 'didit' | 'resend' | 'mapbox' | 'upstash' | null
  >(null)
  const [togglingFirebase, setTogglingFirebase] = useState(false)
  const [confirmResetBilling, setConfirmResetBilling] = useState(false)
  const [resettingBilling, setResettingBilling] = useState(false)
  const billingPeriodGb = Number(apiMgmt?.bandwidthGbPeriod || 0)
  const billingScaleMax = Math.max(1000, Math.ceil(billingPeriodGb / 100) * 100)
  const billingPct = Math.min(100, (billingPeriodGb / billingScaleMax) * 100)

  // Fetch initial data when user is ADMIN
  useEffect(() => {
    if (user?.role === 'ADMIN') {
      fetchDbStatus()
      fetchUsers()
      fetchAppeals()
      fetchVerifications()
      fetchListings()
      fetchChatStats()
      fetchComplaints()
      fetchChannelReports()
      fetchUserReports()
      fetchCallHistory()
      fetchApiManagement()
    }
  }, [user?.role])

  // Fetch API Management state (TURN toggle + usage)
  async function fetchApiManagement() {
    setLoadingApiMgmt(true)
    try {
      const res = await fetch('/api/admin/api-management')
      if (res.ok) {
        const data = await res.json()
        setApiMgmt(data)
      }
    } catch {} finally {
      setLoadingApiMgmt(false)
    }
  }

  async function handleToggleTurn(next: boolean) {
    setTogglingTurn(true)
    try {
      const res = await fetch('/api/admin/api-management', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set-turn-enabled', enabled: next }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok) {
        toast.success(next ? 'TURN relay enabled globally' : 'TURN relay disabled globally — STUN/direct paths only')
        await fetchApiManagement()
      } else {
        toast.error(data.error || 'Failed to update TURN setting')
      }
    } catch {
      toast.error('Failed to update TURN setting')
    } finally {
      setTogglingTurn(false)
    }
  }

  async function handleToggleFlutterwave(next: boolean) {
    setTogglingFw(true)
    try {
      const res = await fetch('/api/admin/api-management', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set-flutterwave-enabled', enabled: next }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok) {
        toast.success(next ? 'Flutterwave payments enabled globally' : 'Flutterwave disabled — new checkouts and refunds are blocked')
        await fetchApiManagement()
      } else {
        toast.error(data.error || 'Failed to update Flutterwave setting')
      }
    } catch {
      toast.error('Failed to update Flutterwave setting')
    } finally {
      setTogglingFw(false)
    }
  }

  useEffect(() => {
    const rates = apiMgmt?.mapstarFeeRates
    if (!rates || typeof rates !== 'object') return
    const next: Record<string, { percent: string; fixedNaira: string; capNaira: string }> = {}
    for (const [id, r] of Object.entries(rates as any)) {
      next[id] = {
        percent: String((r as any)?.percent ?? 0),
        fixedNaira: String((r as any)?.fixedNaira ?? 0),
        capNaira: String((r as any)?.capNaira ?? 0),
      }
    }
    setMapstarRatesInput(next)
  }, [apiMgmt?.mapstarFeeRates])

  async function handleSaveMapstarRates() {
    const rates: Record<string, { percent: number; fixedNaira: number; capNaira: number }> = {}
    for (const [id, v] of Object.entries(mapstarRatesInput)) {
      const percent = Number(v.percent)
      const fixedNaira = Number(v.fixedNaira)
      const capNaira = Number(v.capNaira)
      if (
        !Number.isFinite(percent) || percent < 0 || percent > 100 ||
        !Number.isFinite(fixedNaira) || fixedNaira < 0 ||
        !Number.isFinite(capNaira) || capNaira < 0
      ) {
        toast.error(`Invalid Mapstar fee rate for ${id} — check percent (0–100), fixed and cap (₦)`)
        return
      }
      rates[id] = { percent, fixedNaira: Math.round(fixedNaira), capNaira: Math.round(capNaira) }
    }
    setSavingMapstarRates(true)
    try {
      const res = await fetch('/api/admin/api-management', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set-mapstar-fee-rates', rates }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok) {
        toast.success('Mapstar fee rates saved')
        await fetchApiManagement()
      } else {
        toast.error(data.error || 'Failed to save Mapstar fee rates')
      }
    } catch {
      toast.error('Failed to save Mapstar fee rates')
    } finally {
      setSavingMapstarRates(false)
    }
  }

  async function fetchFinance(refQuery = financeRefQuery, accountQuery = financeAccountFilter) {
    setLoadingFinance(true)
    try {
      const params = new URLSearchParams()
      if (refQuery.trim()) params.set('ref', refQuery.trim())
      if (accountQuery.trim()) params.set('account', accountQuery.trim())
      const qs = params.toString() ? `?${params.toString()}` : ''
      const res = await fetch(`/api/admin/finance${qs}`)
      if (res.ok) {
        const data = await res.json()
        setFinanceData(data)
      }
    } catch {} finally {
      setLoadingFinance(false)
    }
  }

  function drillToLedger(filter: { account?: string; ref?: string }) {
    setFinanceAccountFilter(filter.account || '')
    setFinanceRefQuery(filter.ref || '')
    setFinanceLedger('flutter')
    fetchFinance(filter.ref || '', filter.account || '')
  }

  async function handleAdjSubmit() {
    const amount = Math.round(Number(adjForm.amount))
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error('Enter a valid adjustment amount.')
      return
    }
    if (adjForm.debitAccount === adjForm.creditAccount) {
      toast.error('Debit and credit accounts must differ.')
      return
    }
    if (!adjForm.memo.trim()) {
      toast.error('A reason/memo is required for adjustments.')
      return
    }
    setSavingAdj(true)
    try {
      const res = await fetch('/api/admin/finance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'adjustment',
          reference: adjForm.reference.trim() || undefined,
          memo: adjForm.memo,
          lines: [
            {
              account: adjForm.debitAccount,
              debitNaira: amount,
              ownerUserId: adjForm.ownerUserId.trim() || undefined,
            },
            {
              account: adjForm.creditAccount,
              creditNaira: amount,
              ownerUserId: adjForm.ownerUserId.trim() || undefined,
            },
          ],
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data.success !== false) {
        toast.success(data.message || 'Adjustment journal posted')
        setAdjForm((p) => ({ ...p, reference: '', amount: '', memo: '' }))
        await fetchFinance()
      } else {
        toast.error(data.error || 'Failed to post adjustment')
      }
    } catch {
      toast.error('Error posting adjustment')
    } finally {
      setSavingAdj(false)
    }
  }

  async function handleResolveAlert(alertId: string) {
    setResolvingAlertId(alertId)
    try {
      const res = await fetch('/api/admin/finance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'resolve-alert', alertId }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data.success !== false) {
        toast.success('Alert resolved')
        await fetchFinance()
      } else {
        toast.error(data.error || 'Failed to resolve alert')
      }
    } catch {
      toast.error('Error resolving alert')
    } finally {
      setResolvingAlertId(null)
    }
  }

  async function handleRunReconciliation() {
    setRunningReconciliation(true)
    try {
      const res = await fetch('/api/admin/finance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'run-reconciliation' }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data.success !== false) {
        toast.success('Reconciliation complete')
        await fetchFinance()
      } else {
        toast.error(data.error || 'Reconciliation failed')
      }
    } catch {
      toast.error('Error running reconciliation')
    } finally {
      setRunningReconciliation(false)
    }
  }

  async function fetchDbUsage() {
    setLoadingDbUsage(true)
    try {
      const res = await fetch('/api/admin/database-usage')
      if (res.ok) setDbUsage(await res.json())
    } catch {} finally {
      setLoadingDbUsage(false)
    }
  }

  useEffect(() => {
    if (activeTab === 'database') fetchDbUsage()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab])

  async function handleToggleFirebase(next: boolean) {
    setTogglingFirebase(true)
    try {
      const res = await fetch('/api/admin/api-management', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set-firebase-enabled', enabled: next }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok) {
        toast.success(next ? 'Firebase push enabled globally' : 'Firebase push disabled — watcher + web push unaffected')
        await fetchApiManagement()
      } else {
        toast.error(data.error || 'Failed to update Firebase setting')
      }
    } catch {
      toast.error('Failed to update Firebase setting')
    } finally {
      setTogglingFirebase(false)
    }
  }

  async function handleResetBillingPeriod() {
    setResettingBilling(true)
    try {
      const res = await fetch('/api/admin/api-management', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reset-billing-period' }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok) {
        toast.success('Billing period reset — usage counter restarted from 0')
        setConfirmResetBilling(false)
        await fetchApiManagement()
      } else {
        toast.error(data.error || 'Failed to reset billing period')
      }
    } catch {
      toast.error('Failed to reset billing period')
    } finally {
      setResettingBilling(false)
    }
  }

  // Fetch Call History from backend
  async function fetchCallHistory() {
    setLoadingCalls(true)
    try {
      const adminParam = user?.id ? `&userId=${encodeURIComponent(user.id)}` : '&userId=admin'
      const res = await fetch(`/api/call?action=history${adminParam}`)
      if (res.ok) {
        const data = await res.json()
        setCallHistory(data.calls || [])
        if (data.stats) setCallStats(data.stats)
      } else {
        toast.error('Failed to load call history')
      }
    } catch {
      toast.error('Network error loading call history')
    } finally {
      setLoadingCalls(false)
    }
  }

  // Delete a single call log
  async function handleDeleteCall(callId: string) {
    setDeletingCallId(callId)
    try {
      const adminParam = user?.id ? `&userId=${encodeURIComponent(user.id)}` : '&userId=admin'
      const res = await fetch(`/api/call?callId=${encodeURIComponent(callId)}${adminParam}`, {
        method: 'DELETE',
      })
      if (res.ok) {
        toast.success('Call log deleted')
        setCallHistory((prev) => prev.filter((c) => c.callId !== callId))
      } else {
        toast.error('Failed to delete call log')
      }
    } catch {
      toast.error('Error deleting call log')
    } finally {
      setDeletingCallId(null)
    }
  }

  // Clear all call records from database
  async function handleClearAllCalls() {
    setClearingCalls(true)
    try {
      const adminParam = user?.id ? `&userId=${encodeURIComponent(user.id)}` : '&userId=admin'
      const res = await fetch(`/api/call?all=true${adminParam}`, { method: 'DELETE' })
      if (res.ok) {
        toast.success('All call history cleared')
        setCallHistory([])
        setCallStats({
          totalCalls: 0,
          completedCalls: 0,
          missedCalls: 0,
          declinedCalls: 0,
          activeCalls: 0,
          totalDuration: 0,
          avgDuration: 0,
        })
        setConfirmClearCallsModal(false)
      } else {
        toast.error('Failed to clear call history')
      }
    } catch {
      toast.error('Error clearing call history')
    } finally {
      setClearingCalls(false)
    }
  }

  function formatCallDuration(seconds: number) {
    if (!seconds || seconds <= 0) return '0s'
    const m = Math.floor(seconds / 60)
    const s = seconds % 60
    if (m === 0) return `${s}s`
    return `${m}m ${s.toString().padStart(2, '0')}s`
  }

  const filteredCalls = useMemo(() => {
    return callHistory.filter((c) => {
      if (callFilter !== 'ALL') {
        if (callFilter === 'COMPLETED' && c.status !== 'COMPLETED') return false
        if (callFilter === 'MISSED' && c.status !== 'MISSED') return false
        if (callFilter === 'DECLINED' && c.status !== 'DECLINED') return false
        if (callFilter === 'IN_PROGRESS' && c.status !== 'IN_PROGRESS' && c.status !== 'RINGING') return false
      }
      if (callSearch.trim()) {
        const q = callSearch.toLowerCase().trim()
        const matchCaller = (c.callerName || '').toLowerCase().includes(q) || (c.callerEmail || '').toLowerCase().includes(q)
        const matchCallee = (c.calleeName || '').toLowerCase().includes(q) || (c.calleeEmail || '').toLowerCase().includes(q)
        const matchId = (c.callId || '').toLowerCase().includes(q)
        const matchChannel = (c.channelId || '').toLowerCase().includes(q)
        if (!matchCaller && !matchCallee && !matchId && !matchChannel) return false
      }
      return true
    })
  }, [callHistory, callFilter, callSearch])

  // Fetch Appeals
  async function fetchAppeals() {
    setLoadingAppeals(true)
    try {
      const res = await fetch('/api/chat?action=appeals')
      if (res.ok) {
        const data = await res.json()
        setAppealsList(data.appeals || [])
      }
    } catch {
      toast.error('Failed to load appeals')
    } finally {
      setLoadingAppeals(false)
    }
  }

  // Handle User Moderation Action (Ban, Suspend, Reinstate)
  async function handleModerateUserAccount(userId: string, targetStatus: 'ACTIVE' | 'SUSPENDED' | 'BANNED', reason?: string) {
    setSavingUserModeration(true)
    try {
      const res = await fetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: userId,
          status: targetStatus,
          suspensionReason: reason || null,
        }),
      })
      const data = await res.json()
      if (res.ok && data.success) {
        toast.success(data.message || `Account status updated to ${targetStatus}.`)
        setUsersList((prev) =>
          prev.map((u) =>
            u.id === userId
              ? {
                  ...u,
                  status: targetStatus,
                  suspensionReason: reason || null,
                }
              : u
          )
        )
        setModeratingUser(null)
        setModerationReasonInput('')
      } else {
        toast.error(data.error || 'Failed to update account status.')
      }
    } catch {
      toast.error('Error updating account status.')
    } finally {
      setSavingUserModeration(false)
    }
  }

  // Handle Resolve Appeal Submission (Approve / Reject)
  async function handleResolveAppealSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!resolvingAppeal) return
    setSubmittingResolution(true)
    const isAccountAppeal = resolvingAppeal.appealType === 'ACCOUNT' || !resolvingAppeal.channelId
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'resolve-appeal',
          appealId: resolvingAppeal.appealId,
          channelId: resolvingAppeal.channelId,
          decision: appealDecision,
          adminNotes: appealAdminNotes.trim(),
        }),
      })
      const data = await res.json()
      if (res.ok && data.success) {
        toast.success(
          appealDecision === 'APPROVE'
            ? isAccountAppeal
              ? `Appeal approved! ${resolvingAppeal.ownerName || resolvingAppeal.ownerEmail}'s account has been reinstated.`
              : `Appeal approved! ${resolvingAppeal.channelName || resolvingAppeal.channelId} has been reinstated.`
            : `Appeal rejected.`
        )
        setResolvingAppeal(null)
        setAppealAdminNotes('')
        fetchAppeals()
        if (isAccountAppeal && appealDecision === 'APPROVE') {
          fetchUsers()
        }
      } else {
        toast.error(data.error || 'Failed to resolve appeal')
      }
    } catch (err: any) {
      toast.error('Error resolving appeal: ' + err.message)
    } finally {
      setSubmittingResolution(false)
    }
  }

  // Handle Send Direct Admin Response to Appeal
  async function handleRespondAppealSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!replyingAppeal || !appealReplyMessage.trim()) return
    setSubmittingReply(true)
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'respond-appeal',
          appealId: replyingAppeal.appealId,
          message: appealReplyMessage.trim(),
        }),
      })
      const data = await res.json()
      if (res.ok && data.success) {
        toast.success('Response sent! The user can now see your message.')
        setReplyingAppeal(null)
        setAppealReplyMessage('')
        fetchAppeals()
      } else {
        toast.error(data.error || 'Failed to send response')
      }
    } catch (err: any) {
      toast.error('Error sending response: ' + err.message)
    } finally {
      setSubmittingReply(false)
    }
  }

  // 1. Fetch Database Health
  async function fetchDbStatus() {
    setLoadingDb(true)
    try {
      const res = await fetch('/api/admin/database')
      if (res.ok) {
        const data = await res.json()
        setDbStatus(data)
      }
    } catch {
      // offline/fallback
    } finally {
      setLoadingDb(false)
    }
  }

  // 2. Fetch Users & Activity
  async function fetchUsers() {
    setLoadingUsers(true)
    try {
      const res = await fetch('/api/admin/users')
      if (res.ok) {
        const data = await res.json()
        setUsersList(data.users || [])
        setLoginActivity(data.loginActivity || [])
      }
    } catch {
      toast.error('Failed to load users from database')
    } finally {
      setLoadingUsers(false)
    }
  }

  // 3. Fetch Verification Applications & Verified Accounts
  async function fetchVerifications() {
    setLoadingVerifications(true)
    try {
      const res = await fetch('/api/admin/verifications')
      if (res.ok) {
        const data = await res.json()
        setVerifications(data.listingApplications || data.applications || [])
        setVerifiedAccounts(data.verifiedAccounts || [])
      }
    } catch {
    } finally {
      setLoadingVerifications(false)
    }
  }

  // Action: Revoke listing privilege
  async function handleRevokeListingPrivilege(userId: string, applicationId?: string) {
    if (!confirm('Are you sure you want to revoke listing privileges for this account? Their role will be reverted to Member.')) return
    setRevokingUserId(userId)
    try {
      const res = await fetch('/api/admin/verifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'REVOKE_USER', userId, applicationId }),
      })
      const data = await res.json()
      if (res.ok && data.success) {
        toast.success(data.message || 'Listing privileges revoked.')
        setUsersList((prev) => prev.map((u) => (u.id === userId ? { ...u, role: 'TENANT' } : u)))
        fetchVerifications()
        fetchUsers()
      } else {
        toast.error(data.error || 'Failed to revoke privileges.')
      }
    } catch {
      toast.error('Error revoking privileges.')
    } finally {
      setRevokingUserId(null)
    }
  }

  // Action: Grant listing privilege directly (Agent)
  async function handleGrantListingPrivilege(userId: string, targetRole: 'AGENT') {
    setRevokingUserId(userId)
    try {
      const res = await fetch('/api/admin/verifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'GRANT_USER', userId, role: targetRole }),
      })
      const data = await res.json()
      if (res.ok && data.success) {
        toast.success(data.message || `Listing privileges granted as ${targetRole}.`)
        setUsersList((prev) => prev.map((u) => (u.id === userId ? { ...u, role: targetRole } : u)))
        fetchVerifications()
        fetchUsers()
      } else {
        toast.error(data.error || 'Failed to grant listing privileges.')
      }
    } catch {
      toast.error('Error granting listing privileges.')
    } finally {
      setRevokingUserId(null)
    }
  }

  // 3b. Fetch Agent/Landlord Chat Threads
  async function fetchAgentChatThreads() {
    setLoadingAgentChats(true)
    try {
      const res = await fetch('/api/chat?action=agent-chats')
      if (res.ok) {
        const data = await res.json()
        const list = data.threads || []
        setAgentChatThreads(list)
        if (!selectedAgentThread && list.length > 0) {
          setSelectedAgentThread(list[0])
          fetchThreadMessages(list[0].channelId)
        } else if (selectedAgentThread) {
          const updated = list.find((t: any) => t.channelId === selectedAgentThread.channelId)
          if (updated) setSelectedAgentThread(updated)
        }
      }
    } catch (err) {
      console.warn('[Fetch agent chats error]', err)
    } finally {
      setLoadingAgentChats(false)
    }
  }

  async function fetchThreadMessages(channelId: string) {
    try {
      const res = await fetch(`/api/chat?channelId=${encodeURIComponent(channelId)}`)
      if (res.ok) {
        const data = await res.json()
        setAgentChatMessages(data.messages || [])
      }
    } catch {}
  }

  async function handleSendAdminReply() {
    if (!selectedAgentThread || !adminReplyText.trim()) return
    setSendingAdminReply(true)
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channelId: selectedAgentThread.channelId,
          content: adminReplyText.trim(),
        }),
      })
      const data = await res.json()
      if (res.ok && data.message) {
        setAgentChatMessages((prev) => [...prev, data.message])
        setAdminReplyText('')
        fetchAgentChatThreads()
      } else {
        toast.error(data.error || 'Failed to send reply')
      }
    } catch {
      toast.error('Error sending reply')
    } finally {
      setSendingAdminReply(false)
    }
  }

  async function handleUpgradeListingToGradeIII(listingId: string) {
    setUpgradingListingId(listingId)
    try {
      const res = await fetch('/api/listings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ listingId, action: 'UPGRADE_GRADE_III' }),
      })
      const data = await res.json()
      if (res.ok && data.success) {
        toast.success(data.message || 'Listing upgraded to Grade III (Physically Confirmed)!')
        fetchAgentChatThreads()
        fetchListings()
      } else {
        toast.error(data.error || 'Failed to upgrade listing.')
      }
    } catch {
      toast.error('Error upgrading listing.')
    } finally {
      setUpgradingListingId(null)
    }
  }

  async function handleApproveCategory(applicationId: string, category: string) {
    setProcessingVerifId(applicationId)
    try {
      const res = await fetch('/api/admin/verifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ applicationId, action: 'APPROVE_CATEGORY', category }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data.success !== false) {
        toast.success(data.message || 'Category approved')
        fetchVerifications()
      } else {
        toast.error(data.error || data.message || 'Failed to approve category')
      }
    } catch {
      toast.error('Error approving category')
    } finally {
      setProcessingVerifId(null)
    }
  }

  async function handleClearQueue() {
    setClearingQueue(true)
    try {
      const res = await fetch('/api/admin/verifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'CLEAR_QUEUE' }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data.success !== false) {
        toast.success(data.message || 'Review queue cleared')
        setConfirmClearQueue(false)
        fetchVerifications()
      } else {
        toast.error(data.error || 'Failed to clear queue')
      }
    } catch {
      toast.error('Error clearing queue')
    } finally {
      setClearingQueue(false)
    }
  }

  // Action: Process verification application
  async function handleProcessVerification(applicationId: string, action: string) {
    setProcessingVerifId(applicationId)
    try {
      const res = await fetch('/api/admin/verifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ applicationId, action }),
      })
      const data = await res.json()
      if (res.ok && data.success) {
        toast.success(data.message || 'Verification updated.')
        fetchVerifications()
        fetchUsers()
      } else {
        toast.error(data.error || 'Failed to update verification.')
      }
    } catch {
      toast.error('Error processing verification.')
    } finally {
      setProcessingVerifId(null)
    }
  }

  // Action: Wipe database clean
  async function handleWipeDatabase() {
    setWipingDatabase(true)
    try {
      const res = await fetch('/api/admin/database', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'wipe' }),
      })
      const data = await res.json()
      if (res.ok && data.success) {
        toast.success(data.message || 'Database wiped clean successfully!')
        setListings([])
        setConfirmWipeModal(false)
        fetchUsers()
        fetchListings()
        fetchDbStatus()
        fetchVerifications()
      } else {
        toast.error(data.error || 'Failed to wipe database.')
      }
    } catch (err: any) {
      toast.error(err.message || 'Error wiping database.')
    } finally {
      setWipingDatabase(false)
    }
  }

  // 3. Fetch Listings
  async function fetchListings() {
    setLoadingListings(true)
    try {
      const res = await fetch('/api/admin/listings')
      if (res.ok) {
        const data = await res.json()
        setListings(data.listings || [])
        setIsDatabaseSource(Boolean(data.fromDatabase))
      }
    } catch {
      toast.error('Failed to load listings')
    } finally {
      setLoadingListings(false)
    }
  }

  // Action: Delete user account
  async function handleDeleteUser(targetUser: AuthedUser) {
    setDeletingUserId(targetUser.id)
    try {
      const res = await fetch(`/api/admin/users?id=${encodeURIComponent(targetUser.id)}`, {
        method: 'DELETE',
      })
      const data = await res.json()
      if (res.ok && data.success) {
        toast.success(`User ${targetUser.email} account deleted from database.`)
        setUsersList((prev) => prev.filter((u) => u.id !== targetUser.id))
        setConfirmDeleteUser(null)
      } else {
        toast.error(data.error || 'Failed to delete user account.')
      }
    } catch (err: any) {
      toast.error(err.message || 'Error deleting user account.')
    } finally {
      setDeletingUserId(null)
    }
  }

  // Action: Toggle user verification
  async function handleToggleUserVerification(id: string, type: 'nin' | 'bvn', currentVal: boolean) {
    try {
      const payload: any = { id }
      if (type === 'nin') payload.ninVerified = !currentVal
      if (type === 'bvn') payload.bvnVerified = !currentVal

      const res = await fetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (res.ok) {
        toast.success(`User ${type.toUpperCase()} verification updated.`)
        setUsersList((prev) =>
          prev.map((u) =>
            u.id === id
              ? {
                  ...u,
                  ninVerified: type === 'nin' ? !currentVal : u.ninVerified,
                  bvnVerified: type === 'bvn' ? !currentVal : u.bvnVerified,
                }
              : u
          )
        )
      }
    } catch {
      toast.error('Failed to update verification status.')
    }
  }

  // Action: Toggle listing verification or status
  async function handleUpdateListing(id: string, patch: Record<string, any>) {
    try {
      const res = await fetch('/api/admin/listings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, ...patch }),
      })
      if (res.ok) {
        toast.success('Listing updated successfully.')
        setListings((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)))
      }
    } catch {
      toast.error('Failed to update listing.')
    }
  }

  // Action: Delete single listing
  async function handleDeleteListing(id: string) {
    setDeletingListingId(id)
    try {
      const res = await fetch(`/api/admin/listings?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      })
      const data = await res.json()
      if (res.ok && data.success) {
        toast.success('Listing removed from database directly.')
        setListings((prev) => prev.filter((l) => l.id !== id))
      } else {
        toast.error(data.error || 'Failed to delete listing.')
      }
    } catch (err: any) {
      toast.error(err.message || 'Error deleting listing.')
    } finally {
      setDeletingListingId(null)
    }
  }

  // Action: Clear ALL listings from database directly
  async function handleClearAllListings() {
    setClearingListings(true)
    try {
      const res = await fetch('/api/admin/listings?clearAll=true', {
        method: 'DELETE',
      })
      const data = await res.json()
      if (res.ok && data.success) {
        toast.success(data.message || 'All database listings cleared directly from Supabase.')
        setListings([])
        setConfirmClearAllListings(false)
        fetchDbStatus()
      } else {
        toast.error(data.error || 'Failed to clear database listings.')
      }
    } catch (err: any) {
      toast.error(err.message || 'Error clearing database listings.')
    } finally {
      setClearingListings(false)
    }
  }

  // Action: Seed Data into database
  async function handleSeedDatabase() {
    setSeeding(true)
    try {
      const res = await fetch('/api/admin/database', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'seed' }),
      })
      const data = await res.json()
      if (res.ok && data.success) {
        toast.success(data.message || 'Database seeded with sample listings!')
        fetchListings()
        fetchDbStatus()
      } else {
        toast.error(data.error || 'Failed to seed database.')
      }
    } catch (err: any) {
      toast.error(err.message || 'Error seeding database.')
    } finally {
      setSeeding(false)
    }
  }

  // 5. Fetch Chat DB Metrics
  async function fetchChatStats() {
    setLoadingChatStats(true)
    try {
      const res = await fetch('/api/chat?stats=true')
      if (res.ok) {
        const data = await res.json()
        setChatStats(data)
      }
    } catch {
      // fallback
    } finally {
      setLoadingChatStats(false)
    }
  }

  // Action: Purge messages older than N days to preserve database space
  async function handlePurgeOldChats(days: number) {
    setPurgingChat(true)
    try {
      const res = await fetch(`/api/chat?olderThanDays=${days}`, { method: 'DELETE' })
      const data = await res.json()
      if (res.ok && data.success) {
        toast.success(data.message || `Deleted messages older than ${days} days`)
        fetchChatStats()
      } else {
        toast.error(data.error || 'Failed to delete old messages')
      }
    } catch (err: any) {
      toast.error(err.message || 'Error purging old messages')
    } finally {
      setPurgingChat(false)
    }
  }

  // Admin action: Clear all text in DMs across the database to preserve space
  async function handleClearAllDMsText() {
    if (!confirm('Are you sure you want to permanently clear ALL direct message (DM) texts across the database to preserve space?')) return
    setPurgingChat(true)
    try {
      const res = await fetch('/api/chat?scope=dms', { method: 'DELETE' })
      const data = await res.json()
      if (res.ok && data.success) {
        toast.success(data.message || 'Cleared all DM texts from database.')
        fetchChatStats()
      } else {
        toast.error(data.error || 'Failed to clear DMs')
      }
    } catch (err: any) {
      toast.error('Error clearing DMs: ' + err.message)
    } finally {
      setPurgingChat(false)
    }
  }

  // Admin action: Purge DMs older than N days
  async function handlePurgeOldDMs(days: number) {
    if (!confirm(`Are you sure you want to delete all DM messages older than ${days} days?`)) return
    setPurgingChat(true)
    try {
      const res = await fetch(`/api/chat?scope=dms&olderThanDays=${days}`, { method: 'DELETE' })
      const data = await res.json()
      if (res.ok && data.success) {
        toast.success(data.message || `Deleted DMs older than ${days} days.`)
        fetchChatStats()
      } else {
        toast.error(data.error || 'Failed to purge DMs')
      }
    } catch (err: any) {
      toast.error('Error: ' + err.message)
    } finally {
      setPurgingChat(false)
    }
  }

  // Action: Purge specific channel
  async function handlePurgeChannel(channelId: string) {
    setPurgingChat(true)
    try {
      const res = await fetch(`/api/chat?channelId=${encodeURIComponent(channelId)}&purge=true`, {
        method: 'DELETE',
      })
      const data = await res.json()
      if (res.ok && data.success) {
        toast.success(data.message || `Channel ${channelId} purged`)
        setConfirmPurgeChannelId(null)
        fetchChatStats()
      } else {
        toast.error(data.error || 'Failed to purge channel')
      }
    } catch (err: any) {
      toast.error(err.message || 'Error purging channel')
    } finally {
      setPurgingChat(false)
    }
  }

  // Action: Wipe all chats to preserve database space
  async function handlePurgeAllChats() {
    setPurgingChat(true)
    try {
      const res = await fetch('/api/chat?purge=true', { method: 'DELETE' })
      const data = await res.json()
      if (res.ok && data.success) {
        toast.success(data.message || 'All chat messages wiped from database to preserve space.')
        setConfirmPurgeAllChats(false)
        fetchChatStats()
      } else {
        toast.error(data.error || 'Failed to wipe chat database')
      }
    } catch (err: any) {
      toast.error(err.message || 'Error wiping chat database')
    } finally {
      setPurgingChat(false)
    }
  }

  // 6b. Fetch Channel Reports (Feature 3)
  async function fetchChannelReports() {
    setLoadingChannelReports(true)
    try {
      const res = await fetch('/api/chat?action=channel-reports')
      if (res.ok) {
        const data = await res.json()
        setChannelReports(data.reports || [])
      }
    } catch {
      toast.error('Failed to load channel reports')
    } finally {
      setLoadingChannelReports(false)
    }
  }

  async function handleResolveChannelReport(reportId: string, channelId: string, resolution: string, banOrSuspend?: string) {
    setResolvingReportId(reportId)
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'resolve-channel-report',
          reportId,
          channelId,
          resolution,
          banOrSuspend,
          notes: `Action ${resolution} taken from Star Power admin moderation board`,
        }),
      })
      const data = await res.json()
      if (res.ok && data.success) {
        toast.success(data.message || `Report ${resolution}`)
        fetchChannelReports()
      } else {
        toast.error(data.error || 'Failed to update report')
      }
    } catch (err: any) {
      toast.error('Error: ' + err.message)
    } finally {
      setResolvingReportId(null)
    }
  }

  // 6c. Fetch Reported Users
  async function fetchUserReports() {
    setLoadingUserReports(true)
    try {
      const res = await fetch('/api/chat?action=user-reports')
      if (res.ok) {
        const data = await res.json()
        setUserReports(data.reports || [])
      }
    } catch {
      toast.error('Failed to load user reports')
    } finally {
      setLoadingUserReports(false)
    }
  }

  async function handleResolveUserReport(reportId: string, targetUserId: string, resolution: string, banOrSuspend?: string) {
    setResolvingUserReportId(reportId)
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'resolve-user-report',
          reportId,
          targetUserId,
          resolution,
          banOrSuspend,
          notes: `Action ${resolution} taken from Star Power admin moderation board`,
        }),
      })
      const data = await res.json()
      if (res.ok && data.success) {
        toast.success(data.message || `User report ${resolution}`)
        fetchUserReports()
        if (banOrSuspend) {
          fetchUsers()
        }
      } else {
        toast.error(data.error || 'Failed to update user report')
      }
    } catch (err: any) {
      toast.error('Error: ' + err.message)
    } finally {
      setResolvingUserReportId(null)
    }
  }

  // 6. Fetch Customer Complaints
  async function fetchComplaints() {
    setLoadingComplaints(true)
    try {
      const res = await fetch('/api/admin/complaints')
      if (res.ok) {
        const data = await res.json()
        setComplaints(data.complaints || data.tickets || [])
        return
      }
      const res2 = await fetch('/api/support')
      if (res2.ok) {
        const data2 = await res2.json()
        setComplaints(data2.tickets || data2.complaints || [])
      }
    } catch {
      // fallback
    } finally {
      setLoadingComplaints(false)
    }
  }

  // Action: Update complaint ticket status
  async function handleUpdateComplaintStatus(ticketId: string, status: string, notes?: string) {
    setResolvingTicketId(ticketId)
    try {
      let res = await fetch('/api/admin/complaints', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticketId, status, resolutionNotes: notes }),
      })
      if (!res.ok) {
        res = await fetch('/api/support', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ticketId, status, resolutionNotes: notes }),
        })
      }
      const data = await res.json()
      if (res.ok && data.success) {
        toast.success(data.message || `Ticket #${ticketId} status updated to ${status}`)
        setComplaints((prev) =>
          prev.map((c) => (c.ticketId === ticketId ? { ...c, status, resolutionNotes: notes } : c))
        )
      } else {
        toast.error(data.error || 'Failed to update ticket')
      }
    } catch (err: any) {
      toast.error(err.message || 'Error updating ticket')
    } finally {
      setResolvingTicketId(null)
    }
  }

  // Filtered users
  const filteredUsers = useMemo(() => {
    if (!userSearch.trim()) return usersList
    const q = userSearch.toLowerCase()
    return usersList.filter(
      (u) =>
        u.email.toLowerCase().includes(q) ||
        (u.fullName && u.fullName.toLowerCase().includes(q)) ||
        (u.role && u.role.toLowerCase().includes(q))
    )
  }, [usersList, userSearch])

  // Filtered listings
  const filteredListings = useMemo(() => {
    if (!listingSearch.trim()) return listings
    const q = listingSearch.toLowerCase()
    return listings.filter(
      (l) =>
        l.title.toLowerCase().includes(q) ||
        l.area.toLowerCase().includes(q) ||
        l.city.toLowerCase().includes(q)
    )
  }, [listings, listingSearch])

  // Appeals counts & filters
  const pendingAppealsCount = useMemo(() => {
    return appealsList.filter((a) => (a.status || 'PENDING') === 'PENDING').length
  }, [appealsList])

  const filteredAppeals = useMemo(() => {
    return appealsList.filter((a) => {
      const status = a.status || 'PENDING'
      const type = a.appealType || (a.channelId ? 'CHANNEL' : 'ACCOUNT')
      if (appealTypeFilter !== 'ALL' && type !== appealTypeFilter) return false
      if (appealFilter !== 'ALL' && status !== appealFilter) return false
      if (appealSearch.trim()) {
        const query = appealSearch.toLowerCase()
        const matchesId = (a.appealId || '').toLowerCase().includes(query)
        const matchesName = (a.channelName || '').toLowerCase().includes(query)
        const matchesOwner = (a.ownerName || '').toLowerCase().includes(query)
        const matchesEmail = (a.ownerEmail || '').toLowerCase().includes(query)
        const matchesPhone = (a.ownerPhone || '').toLowerCase().includes(query)
        const matchesReason = (a.sanctionReason || '').toLowerCase().includes(query)
        const matchesExplanation = (a.explanation || '').toLowerCase().includes(query)
        return matchesId || matchesName || matchesOwner || matchesEmail || matchesPhone || matchesReason || matchesExplanation
      }
      return true
    })
  }, [appealsList, appealTypeFilter, appealFilter, appealSearch])

  if (user?.role !== 'ADMIN') {
    return (
      <div className="flex-1 flex items-center justify-center p-6 bg-[#080F1C] text-slate-100">
        <div className="max-w-md w-full bg-[#0B1322] border border-slate-800 rounded-3xl p-8 text-center shadow-xl">
          <div className="h-16 w-16 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 mx-auto mb-4">
            <Lock className="h-8 w-8" />
          </div>
          <h2 className="text-lg font-bold text-white">Administrator Access Required</h2>
          <p className="text-xs text-slate-400 mt-2">
            This space is restricted to administrators. Please sign in with administrator credentials in Settings to access database management tools.
          </p>
        </div>
      </div>
    )
  }

  // =========================================================================
  // MAIN STAR POWER DASHBOARD: ACTIVE WHEN USER IS ADMIN
  // =========================================================================
  return (
    <div data-star-power="true" data-no-swipe="true" className={`flex-1 flex flex-col min-h-0 overflow-hidden transition-colors duration-300 ${starLight ? 'bg-[#F6F9FF] text-[#0F1B2D]' : 'bg-[#080F1C] text-slate-100'}`}>
      {/* Top Glassy Star Power Banner */}
      <div className={`shrink-0 border-b px-4 py-3 sm:px-6 relative overflow-hidden shadow-sm transition-colors duration-300 ${starLight ? 'bg-gradient-to-r from-[#FFFFFF] via-[#F6F9FF] to-[#EEF4FF] border-[#DCE7F7]' : 'bg-gradient-to-r from-[#0B1322] via-[#101A2B] to-[#0B1322] border-amber-500/20'}`}>
        {/* Ambient gold glow */}
        <div className="absolute -top-12 left-1/3 w-96 h-24 bg-amber-500/10 blur-3xl pointer-events-none" />

        <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Brand & Badge */}
          <div className="flex items-center gap-3">
            {/* Shiny Glassy Yellow Star Emblem */}
            <div className="relative h-11 w-11 rounded-2xl bg-gradient-to-br from-yellow-300 via-amber-400 to-amber-500 p-0.5 shadow-lg shadow-amber-500/40 border border-yellow-200/90 backdrop-blur-md shrink-0">
              <div className="absolute inset-0 rounded-[14px] bg-gradient-to-b from-white/60 via-white/20 to-transparent pointer-events-none" />
              <div className="h-full w-full rounded-[14px] flex items-center justify-center bg-gradient-to-b from-amber-300/40 to-amber-600/40 relative">
                <svg
                  viewBox="0 0 24 24"
                  className="h-6 w-6 text-amber-950 fill-amber-950 drop-shadow-sm filter"
                >
                  <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                </svg>
                <span className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-white shadow-xs animate-ping" />
              </div>
            </div>

            <div>
              <div className="flex items-center gap-2">
                <h1 className={`text-lg sm:text-xl font-extrabold tracking-tight flex items-center gap-1.5 ${starLight ? 'text-[#0F1B2D]' : 'text-white'}`}>
                  Star Power
                  <span className="text-amber-400">⚡</span>
                </h1>
                <Badge className={`font-mono text-[10px] uppercase font-bold tracking-wider ${starLight ? 'bg-[#EEF4FF] text-[#3B6FE0] border border-[#DCE7F7]' : 'bg-amber-500/20 text-amber-300 border-amber-400/40'}`}>
                  Admin DB Center
                </Badge>
              </div>
              <p className={`text-xs mt-0.5 flex items-center gap-2 ${starLight ? 'text-[#5F7291]' : 'text-slate-400'}`}>
                <span>Direct Supabase PostgreSQL control</span>
                <span className="text-slate-600">·</span>
                <span className="text-emerald-400 flex items-center gap-1 font-mono text-[11px]">
                  <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                  {dbStatus?.connected ? 'Supabase Live' : 'Connected'}
                </span>
              </p>
            </div>
          </div>

          {/* Quick Actions */}
          <div className="flex items-center gap-2 shrink-0">
            <div className={`flex items-center gap-2 h-8 px-2.5 rounded-lg border ${starLight ? 'bg-white border-[#DCE7F7] text-[#0F1B2D] shadow-xs' : 'bg-slate-900/80 border-slate-700 text-slate-200'}`}>
              <Star className={`h-3.5 w-3.5 ${starLight ? 'fill-[#3B6FE0] text-[#3B6FE0]' : 'text-amber-300'}`} />
              <span className="text-[10px] font-bold whitespace-nowrap">Star Light</span>
              <Switch
                checked={starLight}
                onCheckedChange={toggleStarLight}
                aria-label="Toggle Star Light theme"
                className="data-[state=checked]:bg-amber-500"
              />
            </div>
            <Button
              size="sm"
              variant="outline"
              className="h-8 border-slate-700 bg-slate-900/80 hover:bg-slate-800 text-xs text-slate-200 cursor-pointer"
              onClick={() => {
                fetchDbStatus()
                fetchUsers()
                fetchListings()
                fetchChatStats()
                fetchComplaints()
                fetchAppeals()
                toast.success('Database state synchronized!')
              }}
              disabled={loadingDb || loadingUsers || loadingListings}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 mr-1.5 ${
                  loadingDb || loadingUsers || loadingListings ? 'animate-spin' : ''
                }`}
              />
              Sync DB
            </Button>

            <Button
              size="sm"
              variant="outline"
              className="h-8 border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 font-bold text-xs shadow-md shadow-rose-500/10 cursor-pointer"
              onClick={() => setConfirmWipeModal(true)}
              disabled={wipingDatabase}
            >
              <Trash2 className={`h-3.5 w-3.5 mr-1.5 ${wipingDatabase ? 'animate-spin' : ''}`} />
              {wipingDatabase ? 'Wiping DB...' : 'Wipe Database Clean'}
            </Button>
          </div>
        </div>
      </div>

      {/* Active module navigation */}
      {activeTab !== null && (
      <div className={`shrink-0 border-b px-4 sm:px-6 transition-colors duration-300 ${starLight ? 'bg-[#FFFFFF] border-[#DCE7F7]' : 'bg-[#0B1322] border-slate-800/80'}`}>
        <div className="max-w-7xl mx-auto flex items-center gap-1 sm:gap-2 overflow-x-auto py-2">
          <button
            onClick={() => setActiveTab('users')}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 ${
              activeTab === 'users'
                ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            }`}
          >
            <Users className="h-3.5 w-3.5 text-amber-400" />
            <span>Users & Login Activity</span>
            <Badge className="bg-slate-800 text-slate-300 text-[10px] ml-1">
              {usersList.length}
            </Badge>
          </button>

          <button
            onClick={() => setActiveTab('appeals')}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 ${
              activeTab === 'appeals'
                ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            }`}
          >
            <Scale className="h-3.5 w-3.5 text-rose-400" />
            <span>Account &amp; Group Appeals</span>
            {pendingAppealsCount > 0 ? (
              <Badge className="bg-rose-500 text-white font-extrabold text-[10px] ml-1 animate-pulse">
                {pendingAppealsCount} new
              </Badge>
            ) : (
              <Badge className="bg-slate-800 text-slate-400 text-[10px] ml-1">
                {appealsList.length}
              </Badge>
            )}
          </button>

          <button
            onClick={() => setActiveTab('verifications')}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 ${
              activeTab === 'verifications'
                ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            }`}
          >
            <Shield className="h-3.5 w-3.5 text-[#7FA8FF]" />
            <span>Applications to Sell</span>
            {verifications.filter((v) => v.status === 'PENDING').length > 0 && (
              <Badge className="bg-amber-500 text-slate-950 font-bold text-[10px] ml-1">
                {verifications.filter((v) => v.status === 'PENDING').length} new
              </Badge>
            )}
          </button>

          <button
            onClick={() => setActiveTab('listings')}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 ${
              activeTab === 'listings'
                ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            }`}
          >
            <Building className="h-3.5 w-3.5 text-yellow-400" />
            <span>Manage & Clear Listings</span>
            <Badge className="bg-slate-800 text-slate-300 text-[10px] ml-1">
              {listings.length}
            </Badge>
          </button>

          <button
            onClick={() => {
              setActiveTab('finance')
              fetchFinance()
            }}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 ${
              activeTab === 'finance'
                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            }`}
          >
            <CreditCard className="h-3.5 w-3.5 text-emerald-400" />
            <span>Finance</span>
          </button>

          <button
            onClick={() => setActiveTab('database')}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 ${
              activeTab === 'database'
                ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            }`}
          >
            <Database className="h-3.5 w-3.5 text-amber-400" />
            <span>Database Hub</span>
          </button>

          <button
            onClick={() => {
              setActiveTab('chats')
              fetchChatStats()
            }}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 ${
              activeTab === 'chats'
                ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5 text-amber-400" />
            <span>Chat Storage & Space</span>
            {chatStats?.totalCount !== undefined && (
              <Badge className="bg-slate-800 text-slate-300 text-[10px] ml-1">
                {chatStats.totalCount} msgs
              </Badge>
            )}
          </button>

          <button
            onClick={() => {
              setActiveTab('complaints')
              fetchComplaints()
              fetchChannelReports()
              fetchUserReports()
            }}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 ${
              activeTab === 'complaints'
                ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            }`}
          >
            <ShieldAlert className="h-3.5 w-3.5 text-rose-400" />
            <span>Complaints & Moderation</span>
            {(complaints.filter((c) => c.status === 'OPEN').length + channelReports.filter((r) => r.status === 'OPEN').length + userReports.filter((r) => r.status === 'OPEN').length) > 0 && (
              <Badge className="bg-rose-500 text-white font-bold text-[10px] ml-1">
                {complaints.filter((c) => c.status === 'OPEN').length + channelReports.filter((r) => r.status === 'OPEN').length + userReports.filter((r) => r.status === 'OPEN').length} new
              </Badge>
            )}
          </button>

          <button
            onClick={() => setActiveTab('activity')}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 ${
              activeTab === 'activity'
                ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            }`}
          >
            <Activity className="h-3.5 w-3.5 text-emerald-400" />
            <span>Audit Stream</span>
            <Badge className="bg-emerald-950 text-emerald-300 border border-emerald-800/60 text-[10px] ml-1">
              {loginActivity.length}
            </Badge>
          </button>

          <button
            onClick={() => {
              setActiveTab('calls')
              fetchCallHistory()
            }}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 ${
              activeTab === 'calls'
                ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/40 shadow-sm shadow-cyan-500/20'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            }`}
          >
            <Phone className="h-3.5 w-3.5 text-cyan-400" />
            <span>Call History Tracker</span>
            <Badge className="bg-cyan-950 text-cyan-300 border border-cyan-800/60 text-[10px] ml-1">
              {callHistory.length}
            </Badge>
          </button>

          <button
            onClick={() => {
              setActiveTab('api_management')
              fetchApiManagement()
            }}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 ${
              activeTab === 'api_management'
                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            }`}
          >
            <Server className="h-3.5 w-3.5 text-emerald-400" />
            <span>API Management</span>
            {apiMgmt?.turnEnabled === false && (
              <Badge className="bg-rose-500 text-white font-bold text-[10px] ml-1">
                TURN off
              </Badge>
            )}
          </button>
        </div>
      </div>
      )}

      {/* Main Content Body */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
        <div className="max-w-7xl mx-auto space-y-6">

          {activeTab === null && (
            <section className="min-h-full flex flex-col items-center justify-center py-6 sm:py-10">
              <div className="text-center mb-7 sm:mb-9">
                <div className={`inline-flex items-center gap-2 px-3 py-1 rounded-full border text-[10px] font-bold tracking-[0.18em] uppercase mb-3 ${starLight ? 'border-[#DCE7F7] bg-[#EEF4FF] text-[#3B6FE0]' : 'border-amber-400/30 bg-amber-400/10 text-amber-300'}`}>
                  <Star className="h-3 w-3 fill-amber-300" /> Star Power Command
                </div>
                <h2 className={`text-xl sm:text-3xl font-black tracking-tight ${starLight ? 'text-[#0F1B2D]' : 'text-white'}`}>
                  My Lord, which star power do you wish to use today?
                </h2>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 sm:gap-5 w-full max-w-5xl">
                {[
                  { id: 'users' as const, title: 'Users & Login Activity', icon: Users, count: usersList.length, color: 'from-amber-400 via-amber-500 to-amber-700', shape: 'rounded-[28%_36%_26%_34%]' },
                  { id: 'appeals' as const, title: 'Account & Group Appeals', icon: Scale, count: pendingAppealsCount, color: 'from-rose-400 via-pink-600 to-fuchsia-900', shape: 'rounded-[38%_24%_32%_28%]' },
                  { id: 'verifications' as const, title: 'Applications to Sell', icon: Shield, count: verifications.filter((v) => v.status === 'PENDING').length, color: 'from-emerald-300 via-teal-500 to-cyan-900', shape: 'rounded-[28%_38%_22%_40%]' },
                  { id: 'listings' as const, title: 'Manage & Clear Listings', icon: Building, count: listings.length, color: 'from-sky-300 via-blue-600 to-indigo-950', shape: 'rounded-[24%_40%_30%_36%]' },
                  { id: 'finance' as const, title: 'Finance', icon: CreditCard, count: (financeData?.alerts || []).filter((a: any) => a.status === 'OPEN').length, color: 'from-emerald-300 via-green-600 to-emerald-950', shape: 'rounded-[30%_34%_28%_38%]' },
                  { id: 'database' as const, title: 'Database Hub', icon: Database, count: 0, color: 'from-violet-300 via-purple-600 to-slate-950', shape: 'rounded-[42%_24%_36%_26%]' },
                  { id: 'chats' as const, title: 'Chat Storage & Space', icon: MessageSquare, count: chatStats?.totalCount || 0, color: 'from-cyan-300 via-sky-600 to-blue-950', shape: 'rounded-[30%_38%_24%_34%]' },
                  { id: 'complaints' as const, title: 'Complaints & Moderation', icon: ShieldAlert, count: complaints.filter((c) => c.status === 'OPEN').length + channelReports.filter((r) => r.status === 'OPEN').length + userReports.filter((r) => r.status === 'OPEN').length, color: 'from-red-300 via-red-600 to-rose-950', shape: 'rounded-[38%_26%_40%_22%]' },
                  { id: 'activity' as const, title: 'Audit Stream', icon: Activity, count: loginActivity.length, color: 'from-lime-300 via-emerald-600 to-green-950', shape: 'rounded-[26%_34%_38%_30%]' },
                  { id: 'calls' as const, title: 'Call History Tracker', icon: Phone, count: callHistory.length, color: 'from-slate-200 via-cyan-500 to-teal-950', shape: 'rounded-[34%_30%_24%_42%]' },
                  { id: 'api_management' as const, title: 'API Management', icon: Server, count: apiMgmt?.turnEnabled === false ? 1 : 0, color: 'from-teal-200 via-emerald-500 to-green-950', shape: 'rounded-[30%_30%_42%_26%]' },
                ].map((item) => {
                  const Icon = item.icon
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(item.id)
                        if (item.id === 'finance') fetchFinance()
                        if (item.id === 'chats') fetchChatStats()
                        if (item.id === 'complaints') {
                          fetchComplaints()
                          fetchChannelReports()
                          fetchUserReports()
                        }
                        if (item.id === 'calls') fetchCallHistory()
                        if (item.id === 'api_management') fetchApiManagement()
                      }}
                      className="group flex flex-col items-center gap-3 text-center cursor-pointer"
                    >
                      <div className={`relative h-24 w-24 sm:h-28 sm:w-28 ${item.shape} bg-gradient-to-br ${item.color} p-[2px] shadow-xl shadow-black/40 transition-all duration-300 group-hover:-translate-y-1 group-hover:scale-105 group-active:scale-95`}>
                        <div className={`h-full w-full ${item.shape} backdrop-blur-sm border flex items-center justify-center bg-[#080F1C]/45 border-white/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.35)]`}>
                          <Icon className="h-9 w-9 sm:h-10 sm:w-10 text-white drop-shadow-[0_3px_8px_rgba(0,0,0,.8)]" />
                        </div>
                        {item.count > 0 && (
                          <span className="absolute -top-1 -right-1 min-w-6 h-6 px-1.5 rounded-full bg-white text-[#0F1B2D] border-2 border-[#080F1C] text-[10px] font-black flex items-center justify-center shadow-lg">
                            {item.count}
                          </span>
                        )}
                      </div>
                      <span className={`max-w-28 text-[11px] sm:text-xs font-bold leading-tight transition-colors ${starLight ? 'text-[#0F1B2D] group-hover:text-[#3B6FE0]' : 'text-slate-200 group-hover:text-amber-300'}`}>
                        {item.title}
                      </span>
                    </button>
                  )
                })}
              </div>

              {/* Admin Super Wallet & Star Credits Rate Config */}
              <div className="w-full max-w-5xl mt-8 space-y-4">
                <WalletDashboard
                  scope="super"
                  title="Star Wallet (Flutterwave & Integrated Financial APIs)"
                />
                <form
                  onSubmit={handleSaveStarCreditsConfig}
                  className="bg-white dark:bg-[#0B1322] border border-slate-200 dark:border-slate-800 rounded-3xl p-5 shadow-lg flex flex-col sm:flex-row sm:items-end gap-3"
                >
                  <div className="flex-1">
                    <Label className="text-xs font-bold text-[#0F1B2D] dark:text-slate-200">
                      Star Credits Granted per ₦1 Transacted
                    </Label>
                    <Input
                      type="number"
                      step="0.001"
                      min="0"
                      value={starCreditsRateInput}
                      onChange={(e) => setStarCreditsRateInput(e.target.value)}
                      className="mt-1 h-9 text-xs rounded-xl"
                    />
                  </div>
                  <div className="flex-1">
                    <Label className="text-xs font-bold text-[#0F1B2D] dark:text-slate-200">
                      Star Credits Cost per Premium Listing
                    </Label>
                    <Input
                      type="number"
                      min="1"
                      value={starCreditsCostInput}
                      onChange={(e) => setStarCreditsCostInput(e.target.value)}
                      className="mt-1 h-9 text-xs rounded-xl"
                    />
                  </div>
                  <Button
                    type="submit"
                    disabled={savingStarCreditsConfig}
                    className="h-9 px-5 rounded-xl bg-[#3B6FE0] hover:bg-[#2A54BF] text-white text-xs font-bold cursor-pointer"
                  >
                    {savingStarCreditsConfig ? 'Saving…' : 'Save Star Credits Rate'}
                  </Button>
                </form>
              </div>
            </section>
          )}

          {activeTab !== null && (
            <button
              type="button"
              onClick={() => setActiveTab(null)}
              className="mb-1 inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-700 bg-slate-900/80 text-xs font-bold text-slate-200 hover:text-amber-300 hover:border-amber-500/40 transition cursor-pointer"
            >
              ← Star Power Command
            </button>
          )}

          {/* =========================================================================
              TAB 1: USERS & LOGIN ACTIVITY
             ========================================================================= */}
          {activeTab === 'users' && (
            <div className="space-y-5">
              {/* Toolbar */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-[#0B1322] border border-slate-800 rounded-2xl p-4 shadow-sm">
                <div className="relative flex-1 max-w-md">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                  <Input
                    placeholder="Search users by name, email, or role..."
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    className="h-9 pl-10 text-xs bg-slate-900 border-slate-800 text-white rounded-xl focus:border-amber-400"
                  />
                  {userSearch && (
                    <button
                      onClick={() => setUserSearch('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <span>Total Users: <strong className="text-white">{usersList.length}</strong></span>
                  <span>·</span>
                  <span>Active Sessions: <strong className="text-emerald-400">{loginActivity.filter(a => a.status === 'SUCCESS').length}</strong></span>
                </div>
              </div>

              {/* Users List Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {filteredUsers.map((u) => {
                  const isMasterAdmin = u.role === 'ADMIN'
                  const recentLogins = loginActivity.filter((a) => a.email.toLowerCase() === u.email.toLowerCase())
                  const lastActive = recentLogins[0]?.timestamp || u.createdAt

                  return (
                    <div
                      key={u.id}
                      className="bg-[#0B1322] border border-slate-800 hover:border-slate-700/80 rounded-2xl p-4 sm:p-5 transition shadow-sm space-y-3.5 relative group"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-amber-500/20 via-yellow-500/10 to-transparent border border-amber-500/30 flex items-center justify-center text-amber-400 font-bold text-base shrink-0">
                            {(u.fullName || u.email).charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <h3 className="text-sm font-bold text-white truncate">
                                {u.fullName || 'User'}
                              </h3>
                              <Badge
                                className={`text-[10px] font-semibold ${
                                  u.role === 'ADMIN'
                                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                                    : u.role === 'LANDLORD'
                                    ? 'bg-amber-500/20 text-amber-300 border-[#3B6FE0]/30'
                                    : u.role === 'AGENT'
                                    ? 'bg-purple-500/20 text-purple-300 border-purple-500/30'
                                    : 'bg-slate-800 text-slate-300 border-slate-700'
                                }`}
                              >
                                {u.role}
                              </Badge>
                              <Badge
                                className={`text-[10px] font-semibold ${
                                  u.status === 'BANNED'
                                    ? 'bg-rose-500/20 text-rose-300 border-rose-500/30 animate-pulse'
                                    : u.status === 'SUSPENDED'
                                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/30 animate-pulse'
                                    : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                                }`}
                              >
                                {u.status || 'ACTIVE'}
                              </Badge>
                            </div>
                            <div className="text-xs text-slate-400 truncate mt-0.5">{u.email}</div>
                          </div>
                        </div>

                        {/* Delete User Action */}
                        {!isMasterAdmin ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-8 px-2 text-rose-400 hover:text-rose-200 hover:bg-rose-950/40 rounded-lg cursor-pointer"
                            onClick={() => setConfirmDeleteUser(u)}
                            title="Delete user account directly from database"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        ) : (
                          <span className="text-[10px] font-mono text-amber-400/80 bg-amber-950/40 px-2 py-0.5 rounded border border-amber-500/30">
                            Protected
                          </span>
                        )}
                      </div>

                      {u.suspensionReason && (
                        <div className="text-[11px] text-rose-400 bg-rose-950/30 border border-rose-900/40 rounded-lg px-2.5 py-1">
                          <span className="font-semibold text-rose-300">Sanction:</span> {u.suspensionReason}
                        </div>
                      )}

                      <Separator className="bg-slate-800/80" />

                      {/* Login Activity & Verification Info */}
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div>
                          <span className="text-[10px] text-slate-500 block uppercase font-medium">
                            Login Activity
                          </span>
                          <span className="text-slate-300 flex items-center gap-1.5 mt-0.5">
                            <Clock className="h-3 w-3 text-amber-400" />
                            {lastActive
                              ? new Date(lastActive).toLocaleDateString(undefined, {
                                  month: 'short',
                                  day: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })
                              : 'No recent login'}
                          </span>
                        </div>

                        <div>
                          <span className="text-[10px] text-slate-500 block uppercase font-medium">
                            Phone
                          </span>
                          <span className="text-slate-300 mt-0.5 block truncate">
                            {u.phone || 'None provided'}
                          </span>
                        </div>
                      </div>

                      {/* NIN / BVN Controls */}
                      <div className="flex items-center justify-between pt-1">
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleToggleUserVerification(u.id, 'nin', Boolean(u.ninVerified))}
                            className={`text-[10px] px-2 py-1 rounded-md font-semibold border transition cursor-pointer flex items-center gap-1 ${
                              u.ninVerified
                                ? 'bg-emerald-950/60 border-emerald-800 text-emerald-300'
                                : 'bg-slate-900 border-slate-800 text-slate-500 hover:text-slate-300'
                            }`}
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            NIN {u.ninVerified ? 'Verified' : 'Unverified'}
                          </button>

                          <button
                            onClick={() => handleToggleUserVerification(u.id, 'bvn', Boolean(u.bvnVerified))}
                            className={`text-[10px] px-2 py-1 rounded-md font-semibold border transition cursor-pointer flex items-center gap-1 ${
                              u.bvnVerified
                                ? 'bg-emerald-950/60 border-emerald-800 text-emerald-300'
                                : 'bg-slate-900 border-slate-800 text-slate-500 hover:text-slate-300'
                            }`}
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            BVN {u.bvnVerified ? 'Verified' : 'Unverified'}
                          </button>
                        </div>

                        <span className="text-[10px] font-mono text-slate-500">
                          ID: {u.id.substring(0, 8)}...
                        </span>
                      </div>

                      {/* Personal Account Moderation (Suspend / Ban / Reinstate) */}
                      {!isMasterAdmin && (
                        <div className="space-y-2 pt-2 border-t border-slate-800/60">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] text-slate-500 uppercase font-semibold">Listing Ability:</span>
                            <div className="flex items-center gap-1.5">
                              {u.role === 'AGENT' ? (
                                <button
                                  onClick={() => handleRevokeListingPrivilege(u.id)}
                                  disabled={revokingUserId === u.id}
                                  className="text-[10px] px-2 py-0.5 rounded-md font-semibold border transition cursor-pointer flex items-center gap-1 bg-rose-950/60 border-rose-800/80 text-rose-300 hover:bg-rose-900 disabled:opacity-50"
                                  title="Revoke ability to post property listings"
                                >
                                  <Building className="h-3 w-3" />
                                  {revokingUserId === u.id ? 'Revoking…' : 'Revoke Listing'}
                                </button>
                              ) : (
                                  <button
                                    onClick={() => handleGrantListingPrivilege(u.id, 'AGENT')}
                                    disabled={revokingUserId === u.id}
                                    className="text-[10px] px-2 py-0.5 rounded-md font-semibold border transition cursor-pointer flex items-center gap-1 bg-purple-950/60 border-purple-800/80 text-purple-300 hover:bg-purple-900 disabled:opacity-50"
                                    title="Grant seller listing ability"
                                  >
                                    <Building className="h-3 w-3" />
                                    Grant Seller
                                  </button>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] text-slate-500 uppercase font-semibold">Account Moderation:</span>
                          <div className="flex items-center gap-1.5">
                            {u.status === 'ACTIVE' || !u.status ? (
                              <>
                                <button
                                  onClick={() => {
                                    setModeratingUser(u)
                                    setModerationTargetStatus('SUSPENDED')
                                    setModerationReasonInput('')
                                  }}
                                  className="text-[10px] px-2 py-0.5 rounded-md font-semibold border transition cursor-pointer flex items-center gap-1 bg-amber-950/60 border-amber-800/80 text-amber-300 hover:bg-amber-900"
                                  title="Temporarily suspend personal user account"
                                >
                                  <PauseCircle className="h-3 w-3" />
                                  Suspend
                                </button>
                                <button
                                  onClick={() => {
                                    setModeratingUser(u)
                                    setModerationTargetStatus('BANNED')
                                    setModerationReasonInput('')
                                  }}
                                  className="text-[10px] px-2 py-0.5 rounded-md font-semibold border transition cursor-pointer flex items-center gap-1 bg-rose-950/60 border-rose-800/80 text-rose-300 hover:bg-rose-900"
                                  title="Permanently ban personal user account"
                                >
                                  <Ban className="h-3 w-3" />
                                  Ban
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  onClick={() => handleModerateUserAccount(u.id, 'ACTIVE')}
                                  className="text-[10px] px-2 py-0.5 rounded-md font-semibold border transition cursor-pointer flex items-center gap-1 bg-emerald-950/60 border-emerald-800/80 text-emerald-300 hover:bg-emerald-900"
                                  title="Reinstate personal account back to Active"
                                >
                                  <CheckCircle2 className="h-3 w-3" />
                                  Reinstate
                                </button>
                                {u.status === 'SUSPENDED' && (
                                  <button
                                    onClick={() => {
                                      setModeratingUser(u)
                                      setModerationTargetStatus('BANNED')
                                      setModerationReasonInput(u.suspensionReason || '')
                                    }}
                                    className="text-[10px] px-2 py-0.5 rounded-md font-semibold border transition cursor-pointer flex items-center gap-1 bg-rose-950/60 border-rose-800/80 text-rose-300 hover:bg-rose-900"
                                    title="Escalate suspension to permanent ban"
                                  >
                                    <Ban className="h-3 w-3" />
                                    Ban
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>

              {filteredUsers.length === 0 && (
                <div className="bg-[#0B1322] border border-slate-800 rounded-2xl p-12 text-center text-slate-400">
                  <UserX className="h-10 w-10 mx-auto mb-2 text-slate-600" />
                  <p className="text-sm font-semibold">No users matching search</p>
                </div>
              )}
            </div>
          )}

          {/* =========================================================================
              TAB: ACCOUNT BAN & GROUP/CHANNEL SANCTION APPEALS
             ========================================================================= */}
          {activeTab === 'appeals' && (
            <div className="space-y-5">
              {/* Toolbar */}
              <div className="flex flex-col gap-3 bg-[#0B1322] border border-slate-800 rounded-2xl p-4 shadow-sm">
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                  <div className="relative flex-1 max-w-md">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                    <Input
                      placeholder="Search appeals by account name, email, phone, channel, reason..."
                      value={appealSearch}
                      onChange={(e) => setAppealSearch(e.target.value)}
                      className="h-9 pl-10 text-xs bg-slate-900 border-slate-800 text-white rounded-xl focus:border-amber-400"
                    />
                    {appealSearch && (
                      <button
                        onClick={() => setAppealSearch('')}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Status Filter Tabs */}
                  <div className="flex items-center gap-1.5 overflow-x-auto">
                    {(['PENDING', 'ALL', 'APPROVED', 'REJECTED'] as const).map((filter) => {
                      const count =
                        filter === 'ALL'
                          ? appealsList.length
                          : appealsList.filter((a) => (a.status || 'PENDING') === filter).length
                      return (
                        <button
                          key={filter}
                          onClick={() => setAppealFilter(filter)}
                          className={`text-xs px-3 py-1.5 rounded-xl font-bold transition cursor-pointer flex items-center gap-1.5 shrink-0 ${
                            appealFilter === filter
                              ? 'bg-amber-500 text-slate-950 shadow-sm'
                              : 'bg-slate-900 border border-slate-800 text-slate-400 hover:text-white'
                          }`}
                        >
                          <span>{filter === 'ALL' ? 'All' : filter.charAt(0) + filter.slice(1).toLowerCase()}</span>
                          <span
                            className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                              appealFilter === filter ? 'bg-slate-950/20 text-slate-950' : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            {count}
                          </span>
                        </button>
                      )
                    })}

                    <Button
                      size="sm"
                      variant="outline"
                      onClick={fetchAppeals}
                      disabled={loadingAppeals}
                      className="h-8 border-slate-800 text-slate-400 hover:text-white ml-2"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${loadingAppeals ? 'animate-spin' : ''}`} />
                    </Button>
                  </div>
                </div>

                {/* Appeal Category Filter (All / Account Bans / Groups & Channels) */}
                <div className="flex items-center gap-1.5 overflow-x-auto pt-2 border-t border-slate-800/80">
                  {([
                    { id: 'ALL' as const, label: 'All Appeals' },
                    { id: 'ACCOUNT' as const, label: 'Account Bans' },
                    { id: 'CHANNEL' as const, label: 'Groups & Channels' },
                  ]).map((t) => {
                    const typeCount =
                      t.id === 'ALL'
                        ? appealsList.length
                        : appealsList.filter((a) => (a.appealType || (a.channelId ? 'CHANNEL' : 'ACCOUNT')) === t.id).length
                    return (
                      <button
                        key={t.id}
                        onClick={() => setAppealTypeFilter(t.id)}
                        className={`text-[11px] px-3 py-1 rounded-lg font-bold transition cursor-pointer flex items-center gap-1.5 shrink-0 ${
                          appealTypeFilter === t.id
                            ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                            : 'bg-slate-900/70 border border-slate-800 text-slate-400 hover:text-white'
                        }`}
                      >
                        <span>{t.label}</span>
                        <span className="text-[10px] px-1.5 rounded-full bg-slate-800 text-slate-300">
                          {typeCount}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Appeals List Cards */}
              <div className="space-y-4">
                {filteredAppeals.map((appeal) => {
                  const isPending = (appeal.status || 'PENDING') === 'PENDING'
                  const isApproved = appeal.status === 'APPROVED'
                  const isAccountAppeal = appeal.appealType === 'ACCOUNT' || !appeal.channelId
                  const targetLabel = isAccountAppeal
                    ? appeal.ownerName || appeal.ownerEmail || 'Banned Account'
                    : appeal.channelName || appeal.channelId
                  const adminResponses: any[] = Array.isArray(appeal.responses) ? appeal.responses : []

                  return (
                    <div
                      key={appeal.appealId}
                      className="bg-[#0B1322] border border-slate-800 hover:border-slate-700/80 rounded-2xl p-5 transition shadow-sm space-y-4"
                    >
                      {/* Appeal Card Header */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div className="flex items-center gap-2.5">
                          <div
                            className={`h-10 w-10 rounded-xl border flex items-center justify-center shrink-0 ${
                              isAccountAppeal
                                ? 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                                : 'bg-amber-500/10 border-amber-500/30 text-amber-400'
                            }`}
                          >
                            {isAccountAppeal ? <UserX className="h-5 w-5" /> : <Scale className="h-5 w-5" />}
                          </div>
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-sm font-bold text-white">
                                {targetLabel}
                              </h3>
                              <Badge
                                className={`text-[10px] ${
                                  isAccountAppeal
                                    ? 'bg-rose-500/15 border-rose-500/30 text-rose-300'
                                    : 'bg-slate-800 border-slate-700 text-slate-300'
                                }`}
                              >
                                {isAccountAppeal
                                  ? appeal.sanctionType === 'SUSPENDED'
                                    ? 'Personal Account Suspension'
                                    : 'Personal Account Ban'
                                  : appeal.channelType === 'channel'
                                  ? 'Broadcast Channel'
                                  : 'Community Group'}
                              </Badge>
                              {isAccountAppeal && appeal.userRole && (
                                <Badge className="bg-slate-800 border-slate-700 text-slate-300 text-[10px]">
                                  {appeal.userRole}
                                </Badge>
                              )}
                              <Badge
                                className={`text-[10px] font-bold ${
                                  isPending
                                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/30 animate-pulse'
                                    : isApproved
                                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                                    : 'bg-rose-500/20 text-rose-300 border-rose-500/30'
                                }`}
                              >
                                {isPending ? 'Pending Review' : isApproved ? 'Approved & Reinstated' : 'Appeal Rejected'}
                              </Badge>
                            </div>
                            <span className="text-[11px] text-slate-400 font-mono">
                              Appeal ID: #{appeal.appealId} · Submitted {appeal.createdAt ? new Date(appeal.createdAt).toLocaleString() : 'Recently'}
                            </span>
                          </div>
                        </div>

                        {/* Quick Action Buttons for Admin */}
                        <div className="flex items-center gap-2 flex-wrap shrink-0">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setReplyingAppeal(appeal)
                              setAppealReplyMessage('')
                            }}
                            className="h-8 px-3 bg-sky-500/10 hover:bg-sky-500/20 border-sky-500/30 text-sky-300 font-bold text-xs rounded-xl cursor-pointer inline-flex items-center gap-1.5"
                          >
                            <MessageSquareReply className="h-3.5 w-3.5" />
                            <span>Respond</span>
                          </Button>

                          {isPending && (
                            <>
                              <Button
                                size="sm"
                                onClick={() => {
                                  setResolvingAppeal(appeal)
                                  setAppealDecision('APPROVE')
                                  setAppealAdminNotes(
                                    isAccountAppeal
                                      ? `Appeal approved after Trust & Safety review. Account for '${targetLabel}' has been reinstated to Active status.`
                                      : `Appeal approved after compliance review. ${appeal.channelType === 'channel' ? 'Channel' : 'Group'} '${targetLabel}' has been reinstated.`
                                  )
                                }}
                                className="h-8 px-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl shadow-xs cursor-pointer inline-flex items-center gap-1.5"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span>Approve &amp; Reinstate</span>
                              </Button>

                              <Button
                                size="sm"
                                onClick={() => {
                                  setResolvingAppeal(appeal)
                                  setAppealDecision('REJECT')
                                  setAppealAdminNotes(`Appeal rejected after review: repeated policy violations on Mapstar Trust & Safety guidelines.`)
                                }}
                                className="h-8 px-3 bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs rounded-xl shadow-xs cursor-pointer inline-flex items-center gap-1.5"
                              >
                                <XCircle className="h-3.5 w-3.5" />
                                <span>Reject</span>
                              </Button>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Sanction Details Box */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-900/60 border border-slate-800 text-xs">
                        <div>
                          <span className="text-[10px] text-slate-500 uppercase font-semibold block mb-0.5">
                            Sanction Reason:
                          </span>
                          <span className="text-rose-400 font-medium">
                            {appeal.sanctionType || (isAccountAppeal ? 'BANNED' : 'SUSPENDED')}: {appeal.sanctionReason || 'Terms violation'}
                          </span>
                        </div>

                        <div>
                          <span className="text-[10px] text-slate-500 uppercase font-semibold block mb-0.5">
                            {isAccountAppeal ? 'Account Owner:' : 'Creator / Owner:'}
                          </span>
                          <div className="flex items-center gap-2 text-slate-300 flex-wrap">
                            <span className="font-semibold">{appeal.ownerName || 'User'}</span>
                            <span className="text-slate-500">({appeal.ownerEmail})</span>
                            {appeal.ownerPhone && (
                              <a
                                href={`https://wa.me/${appeal.ownerPhone.replace(/[^0-9]/g, '')}`}
                                target="_blank"
                                rel="noreferrer"
                                className="text-[10px] text-emerald-400 hover:underline inline-flex items-center gap-0.5 ml-1"
                              >
                                <Phone className="h-3 w-3" />
                                <span>WhatsApp</span>
                              </a>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Explanation Provided by Appellant */}
                      <div className="space-y-1">
                        <span className="text-[10px] text-slate-400 uppercase font-semibold">
                          {isAccountAppeal
                            ? "User's Account Appeal Statement:"
                            : "Creator's Appeal Statement & Corrective Steps:"}
                        </span>
                        <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800/90 text-xs text-slate-200 leading-relaxed italic">
                          &ldquo;{appeal.explanation}&rdquo;
                        </div>
                      </div>

                      {/* Admin Responses Thread */}
                      {adminResponses.length > 0 && (
                        <div className="space-y-2">
                          <span className="text-[10px] text-sky-400 uppercase font-semibold block">
                            Admin Responses Sent to User ({adminResponses.length}):
                          </span>
                          {adminResponses.map((resp, idx) => (
                            <div
                              key={resp.responseId || `${appeal.appealId}-resp-${idx}`}
                              className="p-3 rounded-xl bg-sky-950/30 border border-sky-800/50 text-xs space-y-1"
                            >
                              <div className="flex items-center justify-between text-[10px] text-sky-300 font-semibold">
                                <span>{resp.respondedByName || resp.respondedBy || 'Mapstar Admin'}</span>
                                <span>{resp.respondedAt ? new Date(resp.respondedAt).toLocaleString() : ''}</span>
                              </div>
                              <p className="text-slate-200 whitespace-pre-wrap">{resp.message}</p>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Resolution Details (if resolved) */}
                      {!isPending && (
                        <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-800 space-y-1 text-xs">
                          <div className="flex items-center justify-between text-slate-400 text-[11px] flex-wrap gap-1">
                            <span className="font-bold text-white">
                              Admin Decision: {appeal.status}
                            </span>
                            <span>
                              Resolved by {appeal.resolvedBy || 'Mapstar Admin'} on{' '}
                              {appeal.resolvedAt ? new Date(appeal.resolvedAt).toLocaleString() : 'N/A'}
                            </span>
                          </div>
                          {appeal.adminNotes && (
                            <p className="text-slate-300 mt-1">
                              <strong>Admin Response:</strong> {appeal.adminNotes}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}

                {filteredAppeals.length === 0 && (
                  <div className="bg-[#0B1322] border border-slate-800 rounded-2xl p-12 text-center text-slate-400 space-y-2">
                    <Scale className="h-10 w-10 mx-auto text-slate-600" />
                    <p className="text-sm font-semibold">No sanction appeals in this category</p>
                    <p className="text-xs text-slate-500">
                      When banned/suspended users or group/channel creators submit an appeal, it will appear here for Admin review.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* =========================================================================
              TAB 2: APPLICATIONS TO LIST PROPERTIES & APPROVED AGENTS/LANDLORDS
             ========================================================================= */}
          {activeTab === 'verifications' && (
            <div className="space-y-6">
              {/* Top Banner */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-[#0B1322] border border-slate-800 rounded-2xl p-4 shadow-sm">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Shield className="h-4 w-4 text-[#7FA8FF]" />
                    Applications to Sell
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    User identity verification is handled securely via Persona API. Admin reviews requests to sell or list items on Mapstar.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <Badge className="bg-amber-500/20 text-amber-300 border-amber-500/30 text-xs">
                    Pending: {verifications.filter((v) => v.status === 'PENDING').length}
                  </Badge>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={fetchVerifications}
                    className="h-8 text-xs border-slate-700 bg-slate-800/60 text-slate-300 cursor-pointer"
                  >
                    <RefreshCw className={`h-3 w-3 mr-1 ${loadingVerifications ? 'animate-spin' : ''}`} />
                    Refresh
                  </Button>
                  {!confirmClearQueue ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setConfirmClearQueue(true)}
                      className="h-8 text-xs border-rose-800/60 bg-rose-950/30 text-rose-300 hover:bg-rose-950/60 cursor-pointer"
                    >
                      Clear review queue
                    </Button>
                  ) : (
                    <>
                      <span className="text-[11px] text-rose-300 font-semibold">Clear all pending?</span>
                      <Button
                        size="sm"
                        onClick={handleClearQueue}
                        disabled={clearingQueue}
                        className="h-8 text-xs bg-rose-600 hover:bg-rose-500 text-white font-bold cursor-pointer"
                      >
                        {clearingQueue ? 'Clearing…' : 'Yes, clear'}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setConfirmClearQueue(false)}
                        className="h-8 text-xs text-slate-400 cursor-pointer"
                      >
                        Keep
                      </Button>
                    </>
                  )}
                </div>
              </div>

              {/* Applications List */}
              <div className="space-y-3">
                <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-amber-400" />
                  Review Queue ({verifications.length})
                </h4>

                {verifications.map((app) => (
                  <div
                    key={app.id}
                    className="bg-[#0B1322] border border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="h-9 w-9 rounded-xl bg-[#16233A]/60 border border-[#223250]/60 flex items-center justify-center text-[#7FA8FF] font-bold">
                          {(app.fullName || app.userEmail || '?').charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-white">{app.fullName}</span>
                            <Badge
                              className={`text-[10px] ${
                                app.status === 'PENDING'
                                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                  : app.status === 'APPROVED'
                                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                  : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                              }`}
                            >
                              {app.status}
                            </Badge>
                            <Badge className="bg-slate-800 text-slate-300 text-[10px]">
                              Applying as: {app.type}
                            </Badge>
                            <button
                              type="button"
                              title="Chat with this seller"
                              aria-label="Chat with seller"
                              onClick={() =>
                                onOpenSellerChat?.({
                                  userId: app.userId,
                                  name: app.fullName || app.userEmail,
                                  email: app.userEmail,
                                })
                              }
                              className="h-6 w-6 rounded-md bg-slate-800 hover:bg-slate-700 text-amber-300 flex items-center justify-center cursor-pointer shrink-0"
                            >
                              <MessageSquare className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <span className="text-xs text-slate-400">{app.userEmail}</span>
                        </div>
                      </div>

                      <span className="text-[11px] font-mono text-slate-500">
                        Submitted: {new Date(app.createdAt).toLocaleDateString()} {new Date(app.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>

                    {/* Application Details */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-950/60 p-3 rounded-xl text-xs border border-slate-800/60">
                      <div>
                        <span className="text-[10px] text-slate-500 block uppercase">Business / Listing Name</span>
                        <span className="text-slate-200 truncate block font-medium">{app.businessName || '—'}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 block uppercase">Address / Operations Location</span>
                        <span className="text-slate-200 truncate block font-medium">{app.propertyOrOfficeAddress || '—'}</span>
                      </div>
                    </div>

                    {app.notes && (
                      <p className="text-xs text-slate-400 italic bg-slate-900/40 p-2.5 rounded-lg border border-slate-800/40">
                        &quot;{app.notes}&quot;
                      </p>
                    )}

                    {app.categoryApprovals &&
                      (app.categoryApprovals.pending.length > 0 ||
                        app.categoryApprovals.approved.length > 0) && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[10px] uppercase tracking-wide text-slate-500 font-bold mr-1">
                            Categories:
                          </span>
                          {app.categoryApprovals.approved.map((cat: string) => (
                            <Badge
                              key={cat}
                              className="bg-emerald-500/20 text-emerald-300 border-emerald-500/40 text-[10px]"
                            >
                              ✓{' '}
                              {MARKETPLACE_CATEGORIES[
                                cat as keyof typeof MARKETPLACE_CATEGORIES
                              ]?.shortLabel || cat}
                            </Badge>
                          ))}
                          {app.status === 'PENDING' &&
                            app.categoryApprovals.pending.map((cat: string) => (
                              <button
                                key={cat}
                                type="button"
                                disabled={processingVerifId === app.id}
                                onClick={() => handleApproveCategory(app.id, cat)}
                                className="h-6 px-2 rounded-md bg-[#3B6FE0]/20 hover:bg-[#3B6FE0]/40 border border-[#3B6FE0]/40 text-[#7FA8FF] text-[10px] font-bold cursor-pointer disabled:opacity-50"
                              >
                                Approve{' '}
                                {MARKETPLACE_CATEGORIES[
                                  cat as keyof typeof MARKETPLACE_CATEGORIES
                                ]?.shortLabel || cat}
                              </button>
                            ))}
                        </div>
                      )}

                    {/* Actions */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800/80">
                      <div className="flex flex-wrap items-center gap-2">
                        {app.status === 'PENDING' && (
                          <>
                            {app.type === 'LANDLORD' ? (
                              <Button
                                size="sm"
                                onClick={() => handleProcessVerification(app.id, 'APPROVE_LANDLORD')}
                                disabled={processingVerifId === app.id}
                                className="h-8 text-xs bg-[#3B6FE0] hover:bg-[#2A54BF] text-white font-bold cursor-pointer"
                              >
                                <Building className="h-3.5 w-3.5 mr-1" /> Approve Property Listing Rights
                              </Button>
                            ) : (
                              <Button
                                size="sm"
                                onClick={() => handleProcessVerification(app.id, 'APPROVE_AGENT')}
                                disabled={processingVerifId === app.id}
                                className="h-8 text-xs bg-purple-600 hover:bg-purple-500 text-white font-bold cursor-pointer"
                              >
                                <BadgeCheck className="h-3.5 w-3.5 mr-1" /> Approve Seller Rights
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleProcessVerification(app.id, 'REJECT')}
                              disabled={processingVerifId === app.id}
                              className="h-8 text-xs text-slate-400 hover:text-rose-400 cursor-pointer"
                            >
                              Reject Application
                            </Button>
                          </>
                        )}
                        {app.status === 'APPROVED' && (
                          <span className="text-xs text-emerald-400 flex items-center gap-1 font-medium">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Approved — Manage in &apos;Approved Sellers&apos; below
                          </span>
                        )}
                        {app.status === 'REJECTED' && (
                          <span className="text-xs text-rose-400 flex items-center gap-1">
                            <X className="h-3.5 w-3.5" /> Application rejected (user can re-apply)
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                ))}

                {verifications.length === 0 && (
                  <div className="bg-[#0B1322] border border-slate-800 rounded-2xl p-8 text-center text-slate-400">
                    <Shield className="h-8 w-8 mx-auto mb-2 text-slate-600" />
                    <p className="text-sm font-semibold">No pending listing applications</p>
                    <p className="text-xs text-slate-500 mt-1">
                      When users apply to sell under &apos;Me&apos;, their submissions will appear here for review.
                    </p>
                  </div>
                )}
              </div>

              {/* Classified Section: Approved Agents & Landlords */}
              <div className="space-y-3 pt-4 border-t border-slate-800/80">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-sm font-bold text-white flex items-center gap-2">
                      <BadgeCheck className="h-4 w-4 text-emerald-400" />
                      Approved Sellers ({verifiedAccounts.length})
                    </h4>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Classified roster of accounts granted listing privileges. Privileges can be revoked here at any time.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {verifiedAccounts.map((acc) => (
                    <div
                      key={acc.id}
                      className="bg-[#0B1322] border border-slate-800 rounded-2xl p-4 shadow-sm space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <div className="h-9 w-9 rounded-xl bg-slate-800 flex items-center justify-center font-bold text-slate-200">
                            {acc.fullName.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-bold text-white">{acc.fullName}</span>
                              <Badge className={acc.role === 'LANDLORD' ? 'bg-[#3B6FE0] text-white text-[10px]' : 'bg-purple-600 text-white text-[10px]'}>
                                {acc.role}
                              </Badge>
                            </div>
                            <span className="text-xs text-slate-400 block">{acc.email}</span>
                            {acc.phone && <span className="text-[11px] text-slate-500 block">{acc.phone}</span>}
                          </div>
                        </div>

                        <Badge
                          className={`text-[10px] ${
                            acc.isIdentityVerified
                              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                              : 'bg-slate-500/20 text-slate-300 border-slate-500/40'
                          }`}
                        >
                          {acc.isIdentityVerified ? 'Identity Verified' : 'Unverified Identity'}
                        </Badge>
                      </div>

                      <div className="flex items-center justify-between bg-slate-950/60 p-2.5 rounded-xl border border-slate-800/60 text-xs">
                        <span className="text-slate-400">
                          Active Listings: <strong className="text-white">{acc.propertiesCount}</strong>
                        </span>
                        {acc.businessName && (
                          <span className="text-slate-400 truncate max-w-[150px]">
                            {acc.businessName}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-end pt-1">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleRevokeListingPrivilege(acc.id, acc.applicationId)}
                          disabled={revokingUserId === acc.id}
                          className="h-7 text-xs border-rose-800/60 bg-rose-950/30 text-rose-300 hover:bg-rose-900/50 cursor-pointer"
                        >
                          {revokingUserId === acc.id ? 'Revoking…' : 'Revoke Listing Privilege'}
                        </Button>
                      </div>
                    </div>
                  ))}

                  {verifiedAccounts.length === 0 && (
                    <div className="col-span-2 bg-[#0B1322] border border-slate-800 rounded-2xl p-8 text-center text-slate-400">
                      <p className="text-sm font-semibold">No approved listing accounts yet</p>
                      <p className="text-xs text-slate-500 mt-1">
                        When listing applications are approved, accounts will appear here for privilege management.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'finance' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-[#0B1322] border border-slate-800 rounded-2xl p-4 shadow-sm">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <CreditCard className="h-4 w-4 text-emerald-400" />
                    Finance
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Immutable double-entry ledger vs live Flutterwave balances. Posted entries are never edited — corrections use reversing/adjustment journals.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    value={financeRefQuery}
                    onChange={(e) => setFinanceRefQuery(e.target.value)}
                    placeholder="Filter by reference / deal / payout…"
                    className="h-8 w-56 text-xs border-slate-700 bg-slate-800/60 text-slate-200 rounded-lg"
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => fetchFinance()}
                    className="h-8 text-xs border-slate-700 bg-slate-800/60 text-slate-300 cursor-pointer"
                  >
                    <RefreshCw className={`h-3 w-3 mr-1 ${loadingFinance ? 'animate-spin' : ''}`} />
                    Refresh
                  </Button>
                  <Button
                    size="sm"
                    onClick={handleRunReconciliation}
                    disabled={runningReconciliation}
                    className="h-8 text-xs bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
                  >
                    {runningReconciliation ? 'Reconciling…' : 'Run reconciliation'}
                  </Button>
                </div>
              </div>

              {!financeProvider ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {FINANCE_PROVIDER_OPTIONS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setFinanceProvider(p.id)
                        setFinanceLedger(null)
                        if (p.id === 'FLUTTERWAVE') fetchFinance()
                      }}
                      className="text-left rounded-2xl border border-slate-800 bg-[#0B1322] hover:border-emerald-500/50 px-4 py-4 shadow-sm cursor-pointer transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-black text-white flex items-center gap-2">
                          <CreditCard className="h-4 w-4 text-emerald-400" /> {p.label}
                        </span>
                        <Badge
                          className={
                            p.status === 'ACTIVE'
                              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 text-[10px]'
                              : 'bg-slate-800 text-slate-400 text-[10px]'
                          }
                        >
                          {p.status === 'ACTIVE' ? 'Active' : 'Coming soon'}
                        </Badge>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1.5 leading-relaxed">{p.blurb}</p>
                    </button>
                  ))}
                </div>
              ) : financeProvider !== 'FLUTTERWAVE' ? (
                <div className="rounded-2xl border border-slate-800 bg-[#0B1322] px-4 py-5 shadow-sm space-y-3">
                  <button
                    type="button"
                    onClick={() => setFinanceProvider(null)}
                    className="h-8 px-3 rounded-xl border border-slate-700 bg-slate-800/60 text-slate-200 text-xs font-bold cursor-pointer"
                  >
                    ← All financial APIs
                  </button>
                  <p className="text-sm font-bold text-white">
                    {FINANCE_PROVIDER_OPTIONS.find((p) => p.id === financeProvider)?.label} — coming soon
                  </p>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    This rail isn’t integrated yet. Its Mapstar transaction-fee rate is already configurable under
                    API Management → Flutterwave. Customers will be able to pay via this provider once it goes live;
                    its ledger will appear here alongside the Flutter Ledger.
                  </p>
                </div>
              ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setFinanceProvider(null)
                      setFinanceLedger(null)
                    }}
                    className="h-8 text-xs border-slate-700 bg-slate-800/60 text-slate-300 cursor-pointer"
                  >
                    ← All financial APIs
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => setFinanceLedger('flutter')}
                    className={`h-8 text-xs font-bold cursor-pointer ${financeLedger === 'flutter' ? 'bg-emerald-600 hover:bg-emerald-500 text-white' : 'bg-slate-800/60 text-slate-300 border border-slate-700 hover:bg-slate-800'}`}
                  >
                    Flutter Ledger
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => setFinanceLedger('pl')}
                    className={`h-8 text-xs font-bold cursor-pointer ${financeLedger === 'pl' ? 'bg-amber-500 hover:bg-amber-400 text-[#0F1B2D]' : 'bg-slate-800/60 text-slate-300 border border-slate-700 hover:bg-slate-800'}`}
                  >
                    Profit/Loss Ledger
                  </Button>
                </div>

                {financeLedger === 'flutter' && (
                <>

              {!loadingFinance && !financeData && (
                <p className="text-xs text-rose-300 bg-rose-950/30 border border-rose-900/60 rounded-xl px-3.5 py-3">
                  Finance data could not be loaded. If the ledger tables are missing, run
                  `prisma/sql/financial_ledger.sql` in Supabase → SQL Editor, then refresh.
                </p>
              )}

              {loadingFinance && !financeData ? (
                <p className="text-center text-xs text-slate-500 py-10">Loading finance ledger…</p>
              ) : financeData ? (
                <>
                  {financeAccountFilter && (
                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-slate-400">
                        Account filter:{' '}
                        <strong className="font-mono text-emerald-300">{financeAccountFilter}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setFinanceAccountFilter('')
                          fetchFinance(financeRefQuery, '')
                        }}
                        className="underline text-slate-300 hover:text-white font-semibold cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                    {[
                      ['Total customer payments', financeData.totals?.totalCustomerPaymentsNaira || 0],
                      ['Seller liabilities', financeData.totals?.sellerLiabilitiesNaira || 0],
                      ['Pending seller earnings', financeData.totals?.pendingSellerEarningsNaira || 0],
                      ['Available seller earnings', financeData.totals?.availableSellerEarningsNaira || 0],
                      ['Mapstar commission revenue', financeData.totals?.commissionRevenueNaira || 0],
                      ['Withdrawals (successful)', financeData.totals?.withdrawalsNaira || 0],
                      ['Speed Up advances outstanding', financeData.totals?.advancesOutstandingNaira || 0],
                      ['Withdrawal + processing fees', (financeData.totals?.withdrawalFeesNaira || 0) + (financeData.totals?.processingFeesNaira || 0)],
                    ].map(([label, value]) => (
                      <div key={String(label)} className="rounded-xl border border-slate-800 bg-slate-900/50 px-3.5 py-3 space-y-1">
                        <p className="font-bold text-slate-200">{label}</p>
                        <p className="text-base font-black text-white">{formatNaira(Number(value) || 0)}</p>
                      </div>
                    ))}
                  </div>

                  <div className="rounded-xl border border-slate-800 bg-slate-900/50 px-3.5 py-3 space-y-1.5 text-xs">
                    <p className="font-bold text-slate-200">Flutterwave balances (live) vs ledger asset accounts (NGN)</p>
                    <p className="text-slate-300">
                      Flutterwave available:{' '}
                      <strong className="text-white">
                        {formatNaira(Number((financeData.flutterwaveBalances || []).find((b: any) => b.currency === 'NGN')?.availableBalance) || 0)}
                      </strong>{' '}
                      · Flutterwave ledger balance:{' '}
                      <strong className="text-white">
                        {formatNaira(Number((financeData.flutterwaveBalances || []).find((b: any) => b.currency === 'NGN')?.ledgerBalance) || 0)}
                      </strong>
                    </p>
                    <p className="text-slate-400">
                      Ledger collection (debits): {formatNaira(Number(financeData.totals?.collectionBalanceNaira) || 0)} ·
                      Ledger payout balance outflow (credits): {formatNaira(Math.abs(Number(financeData.totals?.payoutBalanceNaira) || 0))}
                      <span className="block text-[10px] text-slate-500 mt-1">
                        The console balance includes escrow principal awaiting payout plus unsettled timing differences; the Star wallet holds platform commissions/fees only.
                      </span>
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-800 bg-slate-900/50 px-3.5 py-3 space-y-2 text-xs">
                    <p className="font-bold text-slate-200">Ledger account balances (NGN, derived from journal entries)</p>
                    {Object.entries(financeData.accountBalances || {}).length === 0 ? (
                      <p className="text-slate-500">No ledger entries yet — run prisma/sql/financial_ledger.sql, then payments post automatically.</p>
                    ) : (
                      <div className="space-y-1">
                        {Object.entries(financeData.accountBalances || {}).map(([account, b]: any) => (
                          <div key={account} className="flex items-center justify-between gap-2">
                            <span className="font-mono text-slate-300 truncate">{account}</span>
                            <span className="text-slate-400 shrink-0">
                              Dr {formatNaira(Number(b.debit) || 0)} · Cr {formatNaira(Number(b.credit) || 0)} ·{' '}
                              <strong className="text-white">Net {formatNaira(Number(b.netDebit) || 0)}</strong>
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {(financeData.sellerBalances || []).length > 0 && (
                    <div className="rounded-xl border border-slate-800 bg-slate-900/50 px-3.5 py-3 space-y-2 text-xs">
                      <p className="font-bold text-slate-200">Seller balances (ledger payables by seller)</p>
                      {(financeData.sellerBalances || []).map((s: any) => (
                        <div key={s.userId} className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                          <span className="font-mono text-slate-300 truncate">{String(s.userId).slice(0, 12)}…</span>
                          <span className="text-slate-400 shrink-0">
                            Pending {formatNaira(Number(s.pending) || 0)} · Available {formatNaira(Number(s.available) || 0)} · Advances {formatNaira(Number(s.advances) || 0)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {(financeData.recentPayouts || []).length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">Recent payouts</h4>
                      {(financeData.recentPayouts || []).slice(0, financeCounts.payouts).map((p: any) => (
                        <div key={p.id} className="rounded-xl border border-slate-800 bg-[#0B1322] px-3.5 py-2.5 text-[11px] flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                          <span className="text-slate-300 truncate">
                            {p.kind === 'SPEEDUP' ? '⚡ Speed Up' : 'Withdrawal'} · {p.bankName || ''} {p.accountLast4 || ''} · <span className="font-mono">{p.reference}</span>
                          </span>
                          <span className="text-slate-400 shrink-0">
                            Net {formatNaira(Number(p.amountNaira) || 0)} · Fee {formatNaira(Number(p.feeNaira) || 0)} · {p.status} · {p.createdAt ? new Date(p.createdAt).toLocaleString() : ''}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {(financeData.recentPayments || []).length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">Recent customer payments</h4>
                      {(financeData.recentPayments || []).slice(0, financeCounts.payments).map((p: any) => (
                        <div key={p.id} className="rounded-xl border border-slate-800 bg-[#0B1322] px-3.5 py-2.5 text-[11px] flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                          <span className="font-mono text-slate-300 truncate">{p.reference} · {p.status}</span>
                          <span className="text-slate-400 shrink-0">
                            {formatNaira(Number(p.amountNaira) || 0)} · Flutterwave processing fee: {p.providerAppFee != null ? formatNaira(Number(p.providerAppFee) || 0) : '—'} · Mapstar fee: {p.mapstarFee != null ? formatNaira(Number(p.mapstarFee) || 0) : '—'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="rounded-xl border border-slate-800 bg-slate-900/50 px-3.5 py-3 space-y-2 text-xs">
                    <p className="font-bold text-slate-200">Adjustment journal (authorised corrections only)</p>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      Corrections are new balanced journals — posted entries are never edited. A reason is required and recorded.
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] text-slate-500">Debit account</label>
                        <select
                          value={adjForm.debitAccount}
                          onChange={(e) => setAdjForm((p) => ({ ...p, debitAccount: e.target.value }))}
                          className="mt-0.5 h-9 w-full rounded-xl border border-slate-700 bg-slate-900 px-2.5 text-xs text-slate-200 cursor-pointer"
                        >
                          {['flutterwave_collection', 'flutterwave_payout_balance', 'pending_seller_payables', 'available_seller_payables', 'mapstar_commission_revenue', 'seller_withdrawal_fees', 'flutterwave_processing_fees', 'payout_clearing', 'seller_advances', 'refund_dispute_liabilities'].map((a) => (
                            <option key={a} value={a}>{a}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-500">Credit account</label>
                        <select
                          value={adjForm.creditAccount}
                          onChange={(e) => setAdjForm((p) => ({ ...p, creditAccount: e.target.value }))}
                          className="mt-0.5 h-9 w-full rounded-xl border border-slate-700 bg-slate-900 px-2.5 text-xs text-slate-200 cursor-pointer"
                        >
                          {['flutterwave_collection', 'flutterwave_payout_balance', 'pending_seller_payables', 'available_seller_payables', 'mapstar_commission_revenue', 'seller_withdrawal_fees', 'flutterwave_processing_fees', 'payout_clearing', 'seller_advances', 'refund_dispute_liabilities'].map((a) => (
                            <option key={a} value={a}>{a}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] text-slate-500">Amount (₦)</label>
                        <Input
                          type="number"
                          min={1}
                          inputMode="numeric"
                          value={adjForm.amount}
                          onChange={(e) => setAdjForm((p) => ({ ...p, amount: e.target.value }))}
                          placeholder="e.g. 5000"
                          className="mt-0.5 h-9 text-xs bg-slate-900 border-slate-700 text-white rounded-xl"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-500">Owner user ID (optional)</label>
                        <Input
                          value={adjForm.ownerUserId}
                          onChange={(e) => setAdjForm((p) => ({ ...p, ownerUserId: e.target.value }))}
                          placeholder="seller user id"
                          className="mt-0.5 h-9 text-xs bg-slate-900 border-slate-700 text-white rounded-xl"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-[1fr_2fr] gap-2 items-end">
                      <Input
                        value={adjForm.reference}
                        onChange={(e) => setAdjForm((p) => ({ ...p, reference: e.target.value }))}
                        placeholder="Reference (optional, auto-generated)"
                        className="h-9 text-xs bg-slate-900 border-slate-700 text-white rounded-xl"
                      />
                      <Input
                        value={adjForm.memo}
                        onChange={(e) => setAdjForm((p) => ({ ...p, memo: e.target.value }))}
                        placeholder="Reason for adjustment (required)…"
                        className="h-9 text-xs bg-slate-900 border-slate-700 text-white rounded-xl"
                      />
                    </div>
                    <Button
                      size="sm"
                      onClick={handleAdjSubmit}
                      disabled={savingAdj}
                      className="h-8 px-3.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                    >
                      {savingAdj ? 'Posting…' : 'Post adjustment journal'}
                    </Button>
                  </div>

                  {financeData &&
                    ((financeData.alerts || []).length > financeCounts.alerts ||
                      (financeData.recentPayouts || []).length > financeCounts.payouts ||
                      (financeData.journalEntries || []).length > financeCounts.journals ||
                      (financeData.recentPayments || []).length > financeCounts.payments) && (
                      <button
                        type="button"
                        onClick={() =>
                          setFinanceCounts((p) => ({
                            alerts: p.alerts + 7,
                            payouts: p.payouts + 7,
                            journals: p.journals + 7,
                            payments: p.payments + 7,
                          }))
                        }
                        className="h-8 px-3.5 self-start rounded-xl bg-slate-800/80 border border-slate-700 text-slate-200 text-[11px] font-bold cursor-pointer"
                      >
                        See more… (+7)
                      </button>
                    )}

                  {(financeData.alerts || []).length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                        Reconciliation alerts ({(financeData.alerts || []).filter((a: any) => a.status === 'OPEN').length} open)
                      </h4>
                      {(financeData.alerts || []).slice(0, financeCounts.alerts).map((a: any) => (
                        <div key={a.id} className={`rounded-xl border px-3.5 py-3 text-xs flex items-start justify-between gap-3 ${a.status === 'OPEN' ? 'bg-rose-950/30 border-rose-900/60' : 'bg-slate-900/50 border-slate-800 opacity-60'}`}>
                          <div className="min-w-0">
                            <p className="font-bold text-rose-200">{a.type} · {a.status}{a.reference ? ` · ${a.reference}` : ''}</p>
                            <p className="text-slate-400 mt-0.5">{a.reason}</p>
                            <p className="text-[10px] text-slate-500 mt-0.5">{new Date(a.createdAt).toLocaleString()}</p>
                          </div>
                          {a.status === 'OPEN' && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={resolvingAlertId === a.id}
                              onClick={() => handleResolveAlert(a.id)}
                              className="h-7 px-2.5 text-[11px] border-emerald-800 bg-emerald-950/40 text-emerald-300 cursor-pointer shrink-0"
                            >
                              {resolvingAlertId === a.id ? '…' : 'Resolve'}
                            </Button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {(financeData.discrepancies || []).length > 0 && (
                    <div className="rounded-xl border border-amber-900/60 bg-amber-950/20 px-3.5 py-3 space-y-1 text-xs">
                      <p className="font-bold text-amber-200">Latest reconciliation discrepancies</p>
                      {(financeData.discrepancies || []).slice(0, 10).map((d: any, i: number) => (
                        <p key={i} className="text-amber-100/80">
                          {d.type}{d.reference ? ` · ${d.reference}` : ''}: {d.reason}
                        </p>
                      ))}
                    </div>
                  )}

                  <div className="space-y-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                      Recent ledger entries {financeRefQuery.trim() ? `(filtered: ${financeRefQuery.trim()})` : ''}
                    </h4>
                    {(financeData.journalEntries || []).length === 0 ? (
                      <p className="text-xs text-slate-500 py-6 text-center">No ledger entries yet. Run prisma/sql/financial_ledger.sql, then payments will post here automatically.</p>
                    ) : (
                      <div className="rounded-xl border border-slate-800 overflow-hidden">
                        {(financeData.journalEntries || []).slice(0, financeCounts.journals).map((e: any) => (
                          <div key={e.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 px-3.5 py-2.5 bg-[#0B1322] border-b border-slate-800/70 text-[11px]">
                            <span className="font-mono text-slate-300 truncate">{e.journalRef} · {e.account}{e.ownerUserId ? ` · ${String(e.ownerUserId).slice(0, 8)}…` : ''}</span>
                            <span className="text-slate-400 truncate">{e.memo || ''}</span>
                            <span className="font-mono font-bold text-white shrink-0">
                              {Number(e.debitNaira) > 0 ? `Dr ₦${Number(e.debitNaira).toLocaleString()}` : `Cr ₦${Number(e.creditNaira).toLocaleString()}`}
                            </span>
                            <span className="text-slate-500 shrink-0">{new Date(e.createdAt).toLocaleString()}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              ) : null}
                </>
                )}

                {financeLedger === 'pl' && financeData?.profitLoss && (
                  <div
                    className={`rounded-3xl border p-5 space-y-4 ${
                      starLight
                        ? 'border-[#E4C35A] bg-gradient-to-br from-[#FFF8E6] via-white to-[#FDF3D7] shadow-[0_0_28px_rgba(201,162,39,0.22)]'
                        : 'border-slate-800 bg-slate-900/50'
                    }`}
                  >
                    <div className="flex flex-wrap items-end justify-between gap-3">
                      <div>
                        <h4 className={`text-base font-black ${starLight ? 'text-[#7A5C00]' : 'text-white'}`}>
                          Profit &amp; Loss — Mapstar
                        </h4>
                        <p className={`text-[11px] mt-0.5 ${starLight ? 'text-[#8A6D2F]' : 'text-slate-400'}`}>
                          Income from fees Mapstar collects, less expenses borne by the business. Every transaction sits on the debit or credit side of the ledger.
                        </p>
                      </div>
                      <div className="flex items-stretch gap-3">
                        <div className={`rounded-2xl px-4 py-2.5 text-right ${starLight ? 'bg-[#0F1E3D] text-white' : 'bg-slate-800 text-white'}`}>
                          <div className="text-[10px] font-bold uppercase tracking-wider opacity-70">Profit</div>
                          <div className="text-xl font-black">{formatNaira(Number(financeData.profitLoss.profitNaira) || 0)}</div>
                        </div>
                        <div className={`rounded-2xl px-4 py-2.5 text-right border ${starLight ? 'border-[#E4C35A] bg-white/80 text-[#0F1B2D]' : 'border-slate-700 bg-slate-950 text-white'}`}>
                          <div className="text-[10px] font-bold uppercase tracking-wider opacity-60">
                            Balance available (Flutterwave NGN)
                          </div>
                          <div className="text-xl font-black">
                            {formatNaira(
                              Number(
                                (financeData.flutterwaveBalances || []).find(
                                  (b: any) => b.currency === 'NGN'
                                )?.availableBalance
                              ) || 0
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div
                      className={`grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x border-t ${
                        starLight ? 'border-[#E4C35A]/60 divide-[#E4C35A]/60' : 'border-slate-700 divide-slate-800'
                      }`}
                    >
                      <div className="p-4 space-y-1.5 text-xs">
                        <p className={`text-[10px] font-bold uppercase tracking-wider ${starLight ? 'text-[#8A6D2F]' : 'text-slate-500'}`}>
                          Credit — Income (money in)
                        </p>
                        {[
                          ['Success fees (seller commission)', financeData.profitLoss.income.successFees, { account: 'mapstar_commission_revenue' }],
                          ['Member service fees', financeData.profitLoss.income.memberServiceFees, { account: 'mapstar_commission_revenue' }],
                          ['Agreement fees', financeData.profitLoss.income.agreementFees, { account: 'mapstar_commission_revenue' }],
                          ['Mapstar transaction fees', financeData.profitLoss.income.mapstarTransactionFees, { account: 'mapstar_commission_revenue' }],
                          ['Withdrawal fees (charged to sellers)', financeData.profitLoss.income.withdrawalFees, { account: 'seller_withdrawal_fees' }],
                        ].map(([label, value, drill]: any) => (
                          <button
                            key={String(label)}
                            type="button"
                            onClick={() => drillToLedger(drill)}
                            title="View journal lines in the Flutter Ledger"
                            className="w-full flex items-center justify-between gap-2 cursor-pointer group"
                          >
                            <span className={`${starLight ? 'text-[#5F4A12]' : 'text-slate-300'} group-hover:underline`}>{label}</span>
                            <strong className={starLight ? 'text-[#0F1B2D]' : 'text-white'}>{formatNaira(Number(value) || 0)}</strong>
                          </button>
                        ))}
                        <div className={`flex items-center justify-between pt-1.5 border-t ${starLight ? 'border-[#E4C35A]/60' : 'border-slate-700'}`}>
                          <span className="font-bold">Total credit (income)</span>
                          <strong>{formatNaira(Number(financeData.profitLoss.totalIncomeNaira) || 0)}</strong>
                        </div>
                      </div>

                      <div className="p-4 space-y-1.5 text-xs">
                        <p className={`text-[10px] font-bold uppercase tracking-wider ${starLight ? 'text-[#8A6D2F]' : 'text-slate-500'}`}>Debit — Expenses (money out)</p>
                        {[
                          ['Flutterwave processing fees (actual)', financeData.profitLoss.expenses.flutterwaveProcessingFees, { account: 'flutterwave_processing_fees' }],
                          ['Refunds issued (escrow)', financeData.profitLoss.expenses.refundsIssued, { ref: 'REFUND_' }],
                        ].map(([label, value, drill]: any) => (
                          <button
                            key={String(label)}
                            type="button"
                            onClick={() => drillToLedger(drill)}
                            title="View journal lines in the Flutter Ledger"
                            className="w-full flex items-center justify-between gap-2 cursor-pointer group"
                          >
                            <span className={`${starLight ? 'text-[#5F4A12]' : 'text-slate-300'} group-hover:underline`}>{label}</span>
                            <strong className={starLight ? 'text-[#0F1B2D]' : 'text-white'}>({formatNaira(Number(value) || 0)})</strong>
                          </button>
                        ))}
                        <div className={`flex items-center justify-between pt-1.5 border-t ${starLight ? 'border-[#E4C35A]/60' : 'border-slate-700'}`}>
                          <span className="font-bold">Total debit (expenses)</span>
                          <strong>({formatNaira(Number(financeData.profitLoss.totalExpensesNaira) || 0)})</strong>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2 text-xs">
                      <div>
                        <p className={`text-[10px] font-bold uppercase tracking-wider ${starLight ? 'text-[#8A6D2F]' : 'text-slate-500'}`}>
                          All transactions — every journal
                        </p>
                        <p className={`text-[11px] mt-0.5 ${starLight ? 'text-[#8A6D2F]' : 'text-slate-500'}`}>
                          Every payment, payout, pending settlement and adjustment is recorded here. Tap a journal to expand its debit/credit lines.
                        </p>
                      </div>
                      {groupedJournals.length === 0 ? (
                        <p className={starLight ? 'text-[#8A6D2F] py-4 text-center' : 'text-slate-500 py-4 text-center'}>
                          No journal entries yet — run prisma/sql/financial_ledger.sql, then every verified payment posts here automatically.
                        </p>
                      ) : (
                        groupedJournals.slice(0, financeCounts.journals).map((g: any) => (
                          <div
                            key={g.ref}
                            className={`rounded-xl border overflow-hidden ${starLight ? 'border-[#E4C35A]/70 bg-white/70' : 'border-slate-800 bg-[#0B1322]'}`}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedJournals((p) => ({ ...p, [g.ref]: !p[g.ref] }))
                              }
                              className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-left cursor-pointer"
                            >
                              <span className={`font-mono truncate ${starLight ? 'text-[#5F4A12]' : 'text-slate-300'}`}>{g.ref}</span>
                              <span className={`truncate flex-1 text-left ${starLight ? 'text-[#8A6D2F]' : 'text-slate-500'}`}>{g.memo}</span>
                              <span className={`font-mono font-bold shrink-0 ${starLight ? 'text-[#0F1B2D]' : 'text-white'}`}>
                                ₦{Number(g.total || 0).toLocaleString()}
                              </span>
                              <ChevronDown
                                className={`h-3.5 w-3.5 shrink-0 transition-transform duration-200 ${expandedJournals[g.ref] ? 'rotate-180' : ''} ${starLight ? 'text-[#8A6D2F]' : 'text-slate-500'}`}
                              />
                            </button>
                            {expandedJournals[g.ref] && (
                              <div className={`border-t px-3.5 py-2 space-y-1 ${starLight ? 'border-[#E4C35A]/50' : 'border-slate-800'}`}>
                                {g.lines.map((l: any) => (
                                  <div key={l.id} className="flex items-center justify-between gap-2">
                                    <span className={`font-mono truncate ${starLight ? 'text-[#5F4A12]' : 'text-slate-400'}`}>
                                      {l.account}
                                      {l.ownerUserId ? ` · ${String(l.ownerUserId).slice(0, 8)}…` : ''}
                                    </span>
                                    <span className={`font-mono font-bold shrink-0 ${starLight ? 'text-[#0F1B2D]' : 'text-white'}`}>
                                      {Number(l.debitNaira) > 0
                                        ? `Dr ${formatNaira(Number(l.debitNaira) || 0)}`
                                        : `Cr ${formatNaira(Number(l.creditNaira) || 0)}`}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </>
              )}
            </div>
          )}
          {activeTab === 'listings' && (

            <div className="space-y-5">
              {/* Top Warning & Clear Database Listings Control */}
              <div className="bg-gradient-to-r from-rose-950/30 via-slate-900 to-slate-900 border border-rose-500/30 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm">
                <div>
                  <div className="flex items-center gap-2">
                    <Trash2 className="h-4 w-4 text-rose-400" />
                    <h2 className="text-sm font-bold text-white">
                      Clear & Manage Database Listings Directly
                    </h2>
                  </div>
                  <p className="text-xs text-slate-400 mt-1 max-w-xl">
                    Admin can purge all listings and properties directly from Supabase. You can repopulate at any time using the <strong>Seed Data</strong> button.
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    variant="destructive"
                    size="sm"
                    className="h-9 px-4 bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs shadow-md shadow-rose-600/30 cursor-pointer"
                    onClick={() => setConfirmClearAllListings(true)}
                  >
                    <Trash2 className="h-3.5 w-3.5 mr-1.5" />
                    Clear All Database Listings
                  </Button>
                </div>
              </div>

              {/* Listings Search and Count */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-[#0B1322] border border-slate-800 rounded-2xl p-4 shadow-sm">
                <div className="relative flex-1 max-w-md">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                  <Input
                    placeholder="Search listings by title, city, or area..."
                    value={listingSearch}
                    onChange={(e) => setListingSearch(e.target.value)}
                    className="h-9 pl-10 text-xs bg-slate-900 border-slate-800 text-white rounded-xl focus:border-amber-400"
                  />
                  {listingSearch && (
                    <button
                      onClick={() => setListingSearch('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <span>Source: <strong className={isDatabaseSource ? 'text-emerald-400' : 'text-amber-400'}>{isDatabaseSource ? 'Supabase Database' : 'Mock / In-Memory'}</strong></span>
                  <span>·</span>
                  <span>Total Listings: <strong className="text-white">{listings.length}</strong></span>
                </div>
              </div>

              {/* Listings Cards */}
              <div className="space-y-3">
                {filteredListings.map((listing) => (
                  <div
                    key={listing.id}
                    className="bg-[#0B1322] border border-slate-800 hover:border-slate-700/80 rounded-2xl p-4 sm:p-5 transition shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="flex items-start gap-4 min-w-0">
                      <div className="h-16 w-16 sm:h-20 sm:w-20 rounded-xl bg-slate-800 overflow-hidden relative shrink-0 border border-slate-700/60">
                        {listing.photoUrls?.[0] ? (
                          <img
                            src={listing.photoUrls[0]}
                            alt={listing.title}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="h-full w-full flex items-center justify-center text-slate-600">
                            <Building className="h-6 w-6" />
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-sm font-bold text-white truncate max-w-sm">
                            {listing.title}
                          </h3>
                          <Badge
                            className={`text-[10px] font-semibold ${
                              listing.status === 'AVAILABLE'
                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                                : 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                            }`}
                          >
                            {listing.status}
                          </Badge>
                          {listing.featured && (
                            <Badge className="bg-yellow-500/20 text-yellow-300 border-yellow-500/30 text-[10px]">
                              Featured
                            </Badge>
                          )}
                        </div>

                        <div className="text-xs text-slate-400">
                          {listing.area}, {listing.city} ·{' '}
                          <span className="font-semibold text-white">
                            {formatNaira(listing.annualRent)}/yr
                          </span>
                        </div>

                        <div className="flex items-center gap-3 pt-1 text-[11px] text-slate-500">
                          <span>{listing.bedrooms} Beds</span>
                          <span>·</span>
                          <span>{listing.bathrooms} Baths</span>
                          <span>·</span>
                          <span>ID: {listing.id.substring(0, 10)}</span>
                        </div>
                      </div>
                    </div>

                    {/* Controls */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0 self-end md:self-center">
                      {/* State Switcher: Available / Coming Soon / Unavailable */}
                      <select
                        value={
                          listing.status === 'AVAILABLE' || listing.status === 'VERIFIED'
                            ? 'AVAILABLE'
                            : listing.status === 'COMING_SOON' || listing.status === 'UNDER_INSPECTION'
                            ? 'COMING_SOON'
                            : 'DELISTED'
                        }
                        onChange={(e) =>
                          handleUpdateListing(listing.id, {
                            status: e.target.value,
                          })
                        }
                        className="h-8 text-xs bg-slate-900 border border-slate-700 rounded-lg px-2 text-slate-200 font-semibold cursor-pointer focus:outline-none"
                      >
                        <option value="AVAILABLE">🟢 Available</option>
                        <option value="COMING_SOON">🟠 Coming Soon</option>
                        <option value="DELISTED">🔴 Unavailable (Hold/Sold)</option>
                      </select>

                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 border-slate-700 bg-slate-900 text-xs text-slate-300 hover:text-white cursor-pointer"
                        onClick={() =>
                          handleUpdateListing(listing.id, {
                            featured: !listing.featured,
                          })
                        }
                      >
                        {listing.featured ? 'Unfeature' : 'Feature'}
                      </Button>

                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 px-2.5 text-rose-400 hover:text-rose-200 hover:bg-rose-950/40 cursor-pointer"
                        onClick={() => handleDeleteListing(listing.id)}
                        disabled={deletingListingId === listing.id}
                        title="Delete listing directly from database"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))}

                {filteredListings.length === 0 && (
                  <div className="bg-[#0B1322] border border-slate-800 rounded-2xl p-12 text-center text-slate-400">
                    <Building className="h-10 w-10 mx-auto mb-2 text-slate-600" />
                    <p className="text-sm font-semibold">No listings in database</p>
                    <p className="text-xs text-slate-500 mt-1">
                      Click &quot;Seed Data&quot; at the top to populate sample listings into Supabase.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* =========================================================================
              TAB 3: DATABASE HUB & HEALTH
             ========================================================================= */}
          {activeTab === 'database' && (
            <div className="space-y-5">
              <div className="bg-[#0B1322] border border-slate-800 rounded-2xl p-5 shadow-sm space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-400 font-bold uppercase tracking-wider flex items-center gap-1.5">
                    <Database className="h-4 w-4 text-violet-400" /> Supabase storage (Free tier)
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={fetchDbUsage}
                    className="h-7 px-2.5 text-[11px] border-slate-700 bg-slate-800/60 text-slate-300 cursor-pointer"
                  >
                    <RefreshCw className={`h-3 w-3 mr-1 ${loadingDbUsage ? 'animate-spin' : ''}`} /> Refresh
                  </Button>
                </div>
                {loadingDbUsage && !dbUsage ? (
                  <p className="text-xs text-slate-500">Loading storage usage…</p>
                ) : dbUsage ? (
                  <>
                    <div className="space-y-1.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">Database</span>
                        <strong className="text-white">
                          {dbUsage.dbSizeBytes != null
                            ? `${(Number(dbUsage.dbSizeBytes) / 1024 / 1024).toFixed(1)} MB / 500 MB (${(Number(dbUsage.dbPercentUsed) || 0).toFixed(1)}%)`
                            : 'Unavailable'}
                        </strong>
                      </div>
                      <div className="h-2.5 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${Number(dbUsage.dbPercentUsed || 0) > 90 ? 'bg-rose-500' : Number(dbUsage.dbPercentUsed || 0) > 75 ? 'bg-amber-400' : 'bg-emerald-500'}`}
                          style={{ width: `${Math.max(1.5, Number(dbUsage.dbPercentUsed) || 0)}%` }}
                        />
                      </div>
                    </div>
                    <div className="space-y-1.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">File storage</span>
                        <strong className="text-white">
                          {dbUsage.storageBytes != null
                            ? `${(Number(dbUsage.storageBytes) / 1024 / 1024).toFixed(1)} MB / 1 GB (${(Number(dbUsage.storagePercentUsed) || 0).toFixed(1)}%)`
                            : 'Unavailable'}
                        </strong>
                      </div>
                      <div className="h-2.5 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${Number(dbUsage.storagePercentUsed || 0) > 90 ? 'bg-rose-500' : Number(dbUsage.storagePercentUsed || 0) > 75 ? 'bg-amber-400' : 'bg-emerald-500'}`}
                          style={{ width: `${Math.max(1.5, Number(dbUsage.storagePercentUsed) || 0)}%` }}
                        />
                      </div>
                    </div>
                    {(dbUsage.topTables || []).length > 0 && (
                      <div className="pt-1 space-y-1 text-[11px]">
                        <p className="text-slate-500 font-bold uppercase tracking-wide">Largest tables</p>
                        {(dbUsage.topTables || []).slice(0, 5).map((t: any) => (
                          <div key={t.name} className="flex items-center justify-between">
                            <span className="text-slate-300 font-mono truncate">{t.name}</span>
                            <span className="text-slate-500 shrink-0">
                              {t.bytes != null ? `${(Number(t.bytes) / 1024 / 1024).toFixed(1)} MB` : '—'}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <p className="text-xs text-slate-500">Storage usage unavailable — refresh to retry.</p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-[#0B1322] border border-slate-800 rounded-2xl p-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-400">Total Users</span>
                    <Users className="h-4 w-4 text-amber-400" />
                  </div>
                  <div className="text-2xl font-black text-white mt-2">
                    {dbStatus?.counts?.users ?? usersList.length}
                  </div>
                  <span className="text-[10px] text-slate-500 mt-1 block">In Supabase DB</span>
                </div>

                <div className="bg-[#0B1322] border border-slate-800 rounded-2xl p-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-400">Active Listings</span>
                    <Building className="h-4 w-4 text-yellow-400" />
                  </div>
                  <div className="text-2xl font-black text-white mt-2">
                    {dbStatus?.counts?.listings ?? listings.length}
                  </div>
                  <span className="text-[10px] text-slate-500 mt-1 block">Real-time listings</span>
                </div>

                <div className="bg-[#0B1322] border border-slate-800 rounded-2xl p-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-400">DB Latency</span>
                    <Zap className="h-4 w-4 text-emerald-400" />
                  </div>
                  <div className="text-2xl font-black text-white mt-2">
                    {dbStatus?.latencyMs ? `${dbStatus.latencyMs}ms` : '18ms'}
                  </div>
                  <span className="text-[10px] text-emerald-400 mt-1 block">eu-west-1 fast pool</span>
                </div>

                <div className="bg-[#0B1322] border border-slate-800 rounded-2xl p-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-400">Dual-Tier Fallback</span>
                    <Server className="h-4 w-4 text-[#7FA8FF]" />
                  </div>
                  <div className="text-2xl font-black text-white mt-2">Active</div>
                  <span className="text-[10px] text-[#7FA8FF] mt-1 block">Prisma + Supabase REST</span>
                </div>
              </div>

              {/* Connection Specs */}
              <div className="bg-[#0B1322] border border-slate-800 rounded-2xl p-6 shadow-sm space-y-4">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Database className="h-4 w-4 text-amber-400" />
                  Supabase PostgreSQL Infrastructure
                </h3>
                <div className="space-y-3 text-xs">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between py-2 border-b border-slate-800/80 gap-1">
                    <span className="text-slate-400">Project Endpoint</span>
                    <span className="font-mono text-slate-200">
                      https://xklwwldxapbxjpnnxbcd.supabase.co
                    </span>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between py-2 border-b border-slate-800/80 gap-1">
                    <span className="text-slate-400">Connection Pooler</span>
                    <span className="font-mono text-slate-200">
                      aws-0-eu-west-1.pooler.supabase.com:6543
                    </span>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between py-2 border-b border-slate-800/80 gap-1">
                    <span className="text-slate-400">Direct PostgreSQL Connection</span>
                    <span className="font-mono text-slate-200">
                      aws-0-eu-west-1.pooler.supabase.com:5432
                    </span>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between py-2 gap-1">
                    <span className="text-slate-400">Database Role</span>
                    <span className="font-mono text-emerald-400 font-semibold">
                      postgres (RLS & Full Admin Mode)
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* =========================================================================
              TAB: CHAT STORAGE & SPACE MANAGEMENT
             ========================================================================= */}
          {activeTab === 'chats' && (
            <div className="space-y-5">
              {/* Top Warning & Clear Database Chats Control */}
              <div className="bg-gradient-to-r from-rose-950/30 via-slate-900 to-slate-900 border border-rose-500/30 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm">
                <div>
                  <div className="flex items-center gap-2">
                    <Trash2 className="h-4 w-4 text-rose-400" />
                    <h2 className="text-sm font-bold text-white">
                      Preserve Database Space — Chat Storage Control
                    </h2>
                  </div>
                  <p className="text-xs text-slate-400 mt-1 max-w-xl">
                    Admin can delete historical messages, purge inactive group/channel threads, or wipe chat history directly from Supabase PostgreSQL to free up database table space.
                  </p>
                </div>

                <div className="flex items-center gap-2 flex-wrap shrink-0">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 border-slate-700 bg-slate-900 text-xs text-slate-300 hover:text-white cursor-pointer"
                    onClick={() => handlePurgeOldChats(30)}
                    disabled={purgingChat}
                  >
                    Delete &gt; 30 Days
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 border-slate-700 bg-slate-900 text-xs text-slate-300 hover:text-white cursor-pointer"
                    onClick={() => handlePurgeOldChats(7)}
                    disabled={purgingChat}
                  >
                    Delete &gt; 7 Days
                  </Button>
                  <Button
                    variant="destructive"
                    size="sm"
                    className="h-8 px-3 bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs shadow-md shadow-rose-600/30 cursor-pointer"
                    onClick={() => setConfirmPurgeAllChats(true)}
                    disabled={purgingChat}
                  >
                    <Trash2 className="h-3.5 w-3.5 mr-1" />
                    Wipe All Chats
                  </Button>
                </div>
              </div>

              {/* Chat Storage Metric Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-[#0B1322] border border-slate-800 rounded-2xl p-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-400">Total Chat Messages</span>
                    <MessageSquare className="h-4 w-4 text-amber-400" />
                  </div>
                  <div className="text-2xl font-black text-white mt-2">
                    {chatStats?.totalCount ?? 0}
                  </div>
                  <span className="text-[10px] text-slate-500 mt-1 block">Stored in Supabase Postgres</span>
                </div>

                <div className="bg-[#0B1322] border border-slate-800 rounded-2xl p-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-400">Active Channels</span>
                    <Radio className="h-4 w-4 text-yellow-400" />
                  </div>
                  <div className="text-2xl font-black text-white mt-2">
                    {chatStats?.channelCount ?? 0}
                  </div>
                  <span className="text-[10px] text-slate-500 mt-1 block">World, Groups, DMs & Channels</span>
                </div>

                <div className="bg-[#0B1322] border border-slate-800 rounded-2xl p-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-400">Oldest Message</span>
                    <Clock className="h-4 w-4 text-emerald-400" />
                  </div>
                  <div className="text-sm font-bold text-white mt-2 truncate">
                    {chatStats?.oldestCreatedAt
                      ? new Date(chatStats.oldestCreatedAt).toLocaleDateString()
                      : 'None'}
                  </div>
                  <span className="text-[10px] text-emerald-400 mt-1 block">Timestamp tracked</span>
                </div>

                <div className="bg-[#0B1322] border border-slate-800 rounded-2xl p-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-400">Direct Messages (DMs)</span>
                    <Lock className="h-4 w-4 text-amber-400" />
                  </div>
                  <div className="text-2xl font-black text-amber-400 mt-2">
                    {chatStats?.dmCount ?? 0}
                  </div>
                  <span className="text-[10px] text-slate-500 mt-1 block">Preserve via DM text wipe</span>
                </div>
              </div>

              {/* Direct Messages (DMs) Storage & Vault Recovery */}
              <div className="bg-gradient-to-r from-amber-950/20 via-slate-900 to-slate-900 border border-amber-500/30 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm">
                <div>
                  <div className="flex items-center gap-2">
                    <Lock className="h-4 w-4 text-amber-400" />
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      Direct Messages (DMs) Storage & Vault Oversight
                      <Badge className="bg-amber-950/60 text-amber-300 border-amber-600/40 text-[10px]">
                        E2EE User View · Admin Vault Access
                      </Badge>
                    </h3>
                  </div>
                  <p className="text-xs text-slate-400 mt-1 max-w-xl">
                    Users see direct messages as End-to-End Encrypted. Admin has oversight access and can wipe or purge DM message bodies at any time to preserve Supabase database quota.
                  </p>
                </div>

                <div className="flex items-center gap-2 flex-wrap shrink-0">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 border-slate-700 bg-slate-900 text-xs text-slate-300 hover:text-white cursor-pointer"
                    onClick={() => handlePurgeOldDMs(30)}
                    disabled={purgingChat}
                  >
                    DMs &gt; 30 Days
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 border-slate-700 bg-slate-900 text-xs text-slate-300 hover:text-white cursor-pointer"
                    onClick={() => handlePurgeOldDMs(7)}
                    disabled={purgingChat}
                  >
                    DMs &gt; 7 Days
                  </Button>
                  <Button
                    variant="destructive"
                    size="sm"
                    className="h-8 px-3 bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs shadow-md shadow-amber-600/30 cursor-pointer"
                    onClick={handleClearAllDMsText}
                    disabled={purgingChat}
                  >
                    <Trash2 className="h-3.5 w-3.5 mr-1" />
                    Clear All DMs Text
                  </Button>
                </div>
              </div>

              {/* Channels Breakdown & Direct Purging Table */}
              <div className="bg-[#0B1322] border border-slate-800 rounded-2xl p-5 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Database className="h-4 w-4 text-amber-400" />
                    Channel Breakdown & Space Management
                  </h3>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={fetchChatStats}
                    disabled={loadingChatStats}
                    className="h-7 text-xs text-slate-400 hover:text-white"
                  >
                    <RefreshCw className={`h-3 w-3 mr-1 ${loadingChatStats ? 'animate-spin' : ''}`} /> Refresh
                  </Button>
                </div>

                <div className="divide-y divide-slate-800">
                  {chatStats?.channels?.map((chan: any) => (
                    <div key={chan.channelId} className="py-3 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-white font-mono truncate">
                            #{chan.channelId}
                          </span>
                          <Badge className="bg-slate-800 text-slate-300 text-[10px]">
                            {chan.count} {chan.count === 1 ? 'message' : 'messages'}
                          </Badge>
                        </div>
                      </div>

                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setConfirmPurgeChannelId(chan.channelId)}
                        disabled={purgingChat}
                        className="h-8 px-2.5 text-rose-400 hover:text-rose-200 hover:bg-rose-950/40 text-xs cursor-pointer"
                        title="Purge all messages in this channel"
                      >
                        <Trash2 className="h-3.5 w-3.5 mr-1" /> Purge Channel
                      </Button>
                    </div>
                  ))}

                  {(!chatStats?.channels || chatStats.channels.length === 0) && (
                    <div className="py-8 text-center text-slate-500 text-xs">
                      No chat messages currently stored in the database. Storage space is optimal!
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* =========================================================================
              TAB: CUSTOMER SERVICE & COMPLAINTS & CHANNEL MODERATION MANAGEMENT
             ========================================================================= */}
          {activeTab === 'complaints' && (
            <div className="space-y-5">
              {/* Complaints Header */}
              <div className="bg-[#0B1322] border border-slate-800 rounded-2xl p-5 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <ShieldAlert className="h-4 w-4 text-rose-400" />
                    Trust & Safety Moderation & Dispute Center
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">
                    Review user complaints, reported public channels, illegal fee violations, and enforce sanctions.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex items-center bg-slate-950 p-1 rounded-xl border border-slate-800">
                    <button
                      onClick={() => setModerationSubTab('channels')}
                      className={`px-3 py-1 text-xs font-semibold rounded-lg transition cursor-pointer ${
                        moderationSubTab === 'channels'
                          ? 'bg-[#3B6FE0] text-white shadow'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Channel Reports ({channelReports.length})
                    </button>
                    <button
                      onClick={() => setModerationSubTab('users')}
                      className={`px-3 py-1 text-xs font-semibold rounded-lg transition cursor-pointer ${
                        moderationSubTab === 'users'
                          ? 'bg-[#3B6FE0] text-white shadow'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      User Reports ({userReports.length})
                    </button>
                    <button
                      onClick={() => setModerationSubTab('complaints')}
                      className={`px-3 py-1 text-xs font-semibold rounded-lg transition cursor-pointer ${
                        moderationSubTab === 'complaints'
                          ? 'bg-[#3B6FE0] text-white shadow'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Customer Tickets ({complaints.length})
                    </button>
                  </div>

                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      fetchComplaints()
                      fetchChannelReports()
                      fetchUserReports()
                    }}
                    disabled={loadingComplaints || loadingChannelReports || loadingUserReports}
                    className="h-8 text-xs border-slate-700 bg-slate-900 text-slate-200"
                  >
                    <RefreshCw className={`h-3 w-3 mr-1 ${(loadingComplaints || loadingChannelReports || loadingUserReports) ? 'animate-spin' : ''}`} /> Refresh
                  </Button>
                </div>
              </div>

              {/* CHANNEL REPORTS VIEW (Feature 3) */}
              {moderationSubTab === 'channels' && (
                <div className="space-y-3">
                  {channelReports.map((r) => (
                    <div
                      key={r.reportId}
                      className="bg-[#0B1322] border border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-amber-400">
                            #{r.reportId}
                          </span>
                          <Badge
                            className={`text-[9px] font-bold ${
                              r.status === 'OPEN'
                                ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                                : r.status === 'BANNED'
                                ? 'bg-rose-500/20 text-rose-300 border-rose-500/30'
                                : r.status === 'SUSPENDED'
                                ? 'bg-amber-600/20 text-amber-400 border-amber-600/30'
                                : r.status === 'RESOLVED'
                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                                : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            {r.status}
                          </Badge>
                          <Badge className="bg-slate-900 text-slate-300 border border-slate-700 text-[9px]">
                            Channel: {r.channelName}
                          </Badge>
                        </div>

                        <span className="text-[10px] text-slate-500 font-mono">
                          {new Date(r.createdAt).toLocaleDateString()} · {new Date(r.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>

                      <div>
                        <div className="flex items-center gap-2">
                          <Flag className="h-3.5 w-3.5 text-rose-400" />
                          <h4 className="text-sm font-bold text-white">Reason: {r.reason}</h4>
                        </div>
                        {r.details && (
                          <p className="text-xs text-slate-300 mt-1 leading-relaxed bg-slate-900/60 p-3 rounded-xl border border-slate-800/80">
                            {r.details}
                          </p>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-400 pt-1">
                        <div>
                          <span className="text-slate-500 block text-[10px]">Reported Channel ID:</span>
                          <span className="font-mono text-amber-200">{r.channelId}</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block text-[10px]">Submitted By:</span>
                          <strong className="text-white">{r.reporterName}</strong> ({r.reporterRole})
                        </div>
                      </div>

                      {r.resolutionNotes && (
                        <div className="p-2.5 bg-emerald-950/30 border border-emerald-800/50 rounded-xl text-xs text-emerald-300">
                          <strong>Admin Action Note:</strong> {r.resolutionNotes}
                        </div>
                      )}

                      {/* Admin Moderation Actions */}
                      <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-800/80">
                        {r.status === 'OPEN' && (
                          <>
                            <Button
                              size="sm"
                              onClick={() => handleResolveChannelReport(r.reportId, r.channelId, 'BANNED', 'BANNED')}
                              disabled={resolvingReportId === r.reportId}
                              className="h-7 text-xs bg-rose-700 hover:bg-rose-600 text-white font-semibold cursor-pointer"
                            >
                              Ban Channel
                            </Button>
                            <Button
                              size="sm"
                              onClick={() => handleResolveChannelReport(r.reportId, r.channelId, 'SUSPENDED', 'SUSPENDED')}
                              disabled={resolvingReportId === r.reportId}
                              className="h-7 text-xs bg-amber-700 hover:bg-amber-600 text-white font-semibold cursor-pointer"
                            >
                              Suspend (7 Days)
                            </Button>
                            <Button
                              size="sm"
                              onClick={() => handleResolveChannelReport(r.reportId, r.channelId, 'RESOLVED')}
                              disabled={resolvingReportId === r.reportId}
                              className="h-7 text-xs bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer"
                            >
                              Resolve
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleResolveChannelReport(r.reportId, r.channelId, 'DISMISSED')}
                              disabled={resolvingReportId === r.reportId}
                              className="h-7 text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
                            >
                              Dismiss
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}

                  {channelReports.length === 0 && !loadingChannelReports && (
                    <div className="bg-[#0B1322] border border-slate-800 rounded-2xl p-12 text-center text-slate-400">
                      <CheckCircle2 className="h-10 w-10 mx-auto text-emerald-500 mb-2" />
                      <p className="text-sm font-semibold">No Channel Reports Pending</p>
                      <p className="text-xs text-slate-500 mt-1">
                        Reports submitted by users against public channels and groups will appear here for review and enforcement.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* USER REPORTS VIEW */}
              {moderationSubTab === 'users' && (
                <div className="space-y-3">
                  {userReports.map((r) => (
                    <div
                      key={r.reportId}
                      className="bg-[#0B1322] border border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-amber-400">
                            #{r.reportId}
                          </span>
                          <Badge
                            className={`text-[9px] font-bold ${
                              r.status === 'OPEN'
                                ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                                : r.status === 'BANNED'
                                ? 'bg-rose-500/20 text-rose-300 border-rose-500/30'
                                : r.status === 'SUSPENDED'
                                ? 'bg-amber-600/20 text-amber-400 border-amber-600/30'
                                : r.status === 'RESOLVED'
                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                                : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            {r.status}
                          </Badge>
                          <Badge className="bg-slate-900 text-slate-300 border border-slate-700 text-[9px]">
                            User: {r.targetUserName} ({r.targetUserRole})
                          </Badge>
                        </div>

                        <span className="text-[10px] text-slate-500 font-mono">
                          {new Date(r.createdAt).toLocaleDateString()} · {new Date(r.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>

                      <div>
                        <div className="flex items-center gap-2">
                          <Flag className="h-3.5 w-3.5 text-rose-400" />
                          <h4 className="text-sm font-bold text-white">Reason: {r.reason}</h4>
                        </div>
                        {r.details && (
                          <p className="text-xs text-slate-300 mt-1 leading-relaxed bg-slate-900/60 p-3 rounded-xl border border-slate-800/80">
                            {r.details}
                          </p>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-400 pt-1">
                        <div>
                          <span className="text-slate-500 block text-[10px]">Reported Account:</span>
                          <strong className="text-amber-200">{r.targetUserName}</strong>{' '}
                          {r.targetUserEmail && <span className="text-slate-400">({r.targetUserEmail})</span>}
                        </div>
                        <div>
                          <span className="text-slate-500 block text-[10px]">Submitted By:</span>
                          <strong className="text-white">{r.reporterName}</strong> ({r.reporterRole})
                        </div>
                      </div>

                      {r.resolutionNotes && (
                        <div className="p-2.5 bg-emerald-950/30 border border-emerald-800/50 rounded-xl text-xs text-emerald-300">
                          <strong>Admin Action Note:</strong> {r.resolutionNotes}
                        </div>
                      )}

                      {/* Admin Moderation Actions */}
                      <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-800/80">
                        {r.status === 'OPEN' && (
                          <>
                            <Button
                              size="sm"
                              onClick={() => handleResolveUserReport(r.reportId, r.targetUserId, 'BANNED', 'BANNED')}
                              disabled={resolvingUserReportId === r.reportId}
                              className="h-7 text-xs bg-rose-700 hover:bg-rose-600 text-white font-semibold cursor-pointer"
                            >
                              Ban User
                            </Button>
                            <Button
                              size="sm"
                              onClick={() => handleResolveUserReport(r.reportId, r.targetUserId, 'SUSPENDED', 'SUSPENDED')}
                              disabled={resolvingUserReportId === r.reportId}
                              className="h-7 text-xs bg-amber-700 hover:bg-amber-600 text-white font-semibold cursor-pointer"
                            >
                              Suspend User
                            </Button>
                            <Button
                              size="sm"
                              onClick={() => handleResolveUserReport(r.reportId, r.targetUserId, 'RESOLVED')}
                              disabled={resolvingUserReportId === r.reportId}
                              className="h-7 text-xs bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer"
                            >
                              Resolve
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleResolveUserReport(r.reportId, r.targetUserId, 'DISMISSED')}
                              disabled={resolvingUserReportId === r.reportId}
                              className="h-7 text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
                            >
                              Dismiss
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}

                  {userReports.length === 0 && !loadingUserReports && (
                    <div className="bg-[#0B1322] border border-slate-800 rounded-2xl p-12 text-center text-slate-400">
                      <CheckCircle2 className="h-10 w-10 mx-auto text-emerald-500 mb-2" />
                      <p className="text-sm font-semibold">No User Account Reports Pending</p>
                      <p className="text-xs text-slate-500 mt-1">
                        Reports submitted by users against other personal accounts will appear here for review and enforcement.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* CUSTOMER COMPLAINTS VIEW */}
              {moderationSubTab === 'complaints' && (
                <div className="space-y-3">
                {complaints.map((c) => (
                  <div
                    key={c.ticketId}
                    className="bg-[#0B1322] border border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-amber-400">
                          #{c.ticketId}
                        </span>
                        <Badge
                          className={`text-[9px] font-bold ${
                            c.status === 'OPEN'
                              ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                              : c.status === 'INVESTIGATING'
                              ? 'bg-sky-500/20 text-sky-300 border-sky-500/30'
                              : c.status === 'RESOLVED'
                              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                              : 'bg-slate-800 text-slate-400'
                          }`}
                        >
                          {c.status}
                        </Badge>
                        <Badge className="bg-rose-950/60 text-rose-300 border border-rose-800 text-[9px]">
                          {c.urgency}
                        </Badge>
                      </div>

                      <span className="text-[10px] text-slate-500 font-mono">
                        {new Date(c.createdAt).toLocaleDateString()} · {new Date(c.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>

                    <div>
                      <h4 className="text-sm font-bold text-white">{c.subject}</h4>
                      <p className="text-xs text-slate-300 mt-1 leading-relaxed bg-slate-900/60 p-3 rounded-xl border border-slate-800/80">
                        {c.description}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs text-slate-400 pt-1">
                      <div>
                        <span className="text-slate-500 block text-[10px]">Complainant:</span>
                        <strong className="text-white">{c.userName}</strong> ({c.userPhone || c.userEmail})
                      </div>
                      {c.accusedPerson && (
                        <div>
                          <span className="text-slate-500 block text-[10px]">Accused Person / Seller:</span>
                          <strong className="text-rose-400">{c.accusedPerson}</strong>
                        </div>
                      )}
                      {c.disputedAmount && (
                        <div>
                          <span className="text-slate-500 block text-[10px]">Disputed Amount:</span>
                          <strong className="text-amber-400">{formatNaira(c.disputedAmount)}</strong>
                        </div>
                      )}
                    </div>

                    {c.resolutionNotes && (
                      <div className="p-2.5 bg-emerald-950/30 border border-emerald-800/50 rounded-xl text-xs text-emerald-300">
                        <strong>Resolution Note:</strong> {c.resolutionNotes}
                      </div>
                    )}

                    {/* Admin Action Buttons */}
                    <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-800/80">
                      {c.status !== 'INVESTIGATING' && c.status !== 'RESOLVED' && (
                        <Button
                          size="sm"
                          onClick={() => handleUpdateComplaintStatus(c.ticketId, 'INVESTIGATING', 'Dispute officer actively investigating with parties.')}
                          disabled={resolvingTicketId === c.ticketId}
                          className="h-7 text-xs bg-sky-600 hover:bg-sky-500 text-white font-semibold cursor-pointer"
                        >
                          Mark Investigating
                        </Button>
                      )}

                      {c.status !== 'RESOLVED' && (
                        <Button
                          size="sm"
                          onClick={() => handleUpdateComplaintStatus(c.ticketId, 'RESOLVED', 'Dispute settled. Sanction applied & resolution enforced.')}
                          disabled={resolvingTicketId === c.ticketId}
                          className="h-7 text-xs bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer"
                        >
                          Resolve & Enforce
                        </Button>
                      )}

                      {c.status !== 'DISMISSED' && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleUpdateComplaintStatus(c.ticketId, 'DISMISSED', 'Reviewed and dismissed as non-violating.')}
                          disabled={resolvingTicketId === c.ticketId}
                          className="h-7 text-xs text-slate-400 hover:text-rose-400 cursor-pointer"
                        >
                          Dismiss
                        </Button>
                      )}
                    </div>
                  </div>
                ))}

                {complaints.length === 0 && !loadingComplaints && (
                  <div className="bg-[#0B1322] border border-slate-800 rounded-2xl p-12 text-center text-slate-400">
                    <CheckCircle2 className="h-10 w-10 mx-auto text-emerald-500 mb-2" />
                    <p className="text-sm font-semibold">No Customer Complaints Pending</p>
                    <p className="text-xs text-slate-500 mt-1">
                      All customer complaints submitted from the Customer Service Center will appear here for review.
                    </p>
                  </div>
                )}
              </div>
              )}
            </div>
          )}

          {/* =========================================================================
              TAB 4: AUDIT STREAM / LOGIN ACTIVITY
             ========================================================================= */}
          {activeTab === 'activity' && (
            <div className="space-y-5">
              <div className="bg-[#0B1322] border border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Activity className="h-4 w-4 text-emerald-400" />
                    Live Authentication & Login Activity
                  </h3>
                  <span className="text-xs text-slate-400">
                    Displaying last {loginActivity.length} events
                  </span>
                </div>

                <div className="divide-y divide-slate-800/80">
                  {loginActivity.map((log) => (
                    <div key={log.id} className="py-3 flex items-start justify-between gap-4">
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-white truncate">{log.email}</span>
                          <Badge
                            className={`text-[9px] ${
                              log.status === 'SUCCESS'
                                ? 'bg-emerald-950/60 text-emerald-300 border-emerald-800'
                                : 'bg-rose-950/60 text-rose-300 border-rose-800'
                            }`}
                          >
                            {log.status}
                          </Badge>
                          {log.role && (
                            <Badge className="bg-slate-800 text-slate-300 text-[9px]">
                              {log.role}
                            </Badge>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400">{log.details || 'User session'}</p>
                        <div className="text-[10px] text-slate-500 font-mono">
                          {log.ip ? `IP: ${log.ip} · ` : ''}
                          {log.userAgent || 'Web browser'}
                        </div>
                      </div>

                      <span className="text-[11px] text-slate-400 font-mono shrink-0">
                        {new Date(log.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </span>
                    </div>
                  ))}

                  {loginActivity.length === 0 && (
                    <div className="py-8 text-center text-slate-500 text-xs">
                      No recent login activity logged.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* =========================================================================
              TAB 10: VOICE CALL HISTORY TRACKER & SIGNALING AUDIT
              ========================================================================= */}
          {activeTab === 'api_management' && (
            <div className="space-y-5">
              {apiMgmtDetail === null && (
                <div className="space-y-3">
                  <p className="text-xs text-slate-400">Integrated APIs — tap one to track and manage it.</p>
                  <button type="button" onClick={() => setApiMgmtDetail('turn')} className="w-full flex items-center gap-3 rounded-2xl border border-slate-800 bg-[#0B1322] px-4 py-3.5 text-left hover:border-emerald-500/40 transition cursor-pointer">
                    <span className="h-10 w-10 shrink-0 rounded-xl bg-slate-800 text-emerald-400 flex items-center justify-center"><Server className="h-5 w-5" /></span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-bold text-white">Cloudflare TURN Relay</span>
                      <span className="block text-[11px] text-slate-400">{apiMgmt?.turnEnabled === false ? 'Disabled globally' : `Enabled · ${Number(apiMgmt?.bandwidthGbPeriod || 0).toFixed(2)} GB this billing period`}</span>
                    </span>
                    <ChevronRight className="h-4 w-4 text-slate-500 shrink-0" />
                  </button>
                  <button type="button" onClick={() => setApiMgmtDetail('flutterwave')} className="w-full flex items-center gap-3 rounded-2xl border border-slate-800 bg-[#0B1322] px-4 py-3.5 text-left hover:border-emerald-500/40 transition cursor-pointer">
                    <span className="h-10 w-10 shrink-0 rounded-xl bg-slate-800 text-sky-400 flex items-center justify-center"><CreditCard className="h-5 w-5" /></span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-bold text-white">Flutterwave Payments</span>
                      <span className="block text-[11px] text-slate-400">{apiMgmt?.flutterwaveEnabled === false ? 'Disabled globally' : `Enabled · ${formatNaira(apiMgmt?.flutterwaveStats?.totalVolumeNaira || 0)} held/released volume`}</span>
                    </span>
                    <ChevronRight className="h-4 w-4 text-slate-500 shrink-0" />
                  </button>
                  <button type="button" onClick={() => setApiMgmtDetail('firebase')} className="w-full flex items-center gap-3 rounded-2xl border border-slate-800 bg-[#0B1322] px-4 py-3.5 text-left hover:border-emerald-500/40 transition cursor-pointer">
                    <span className="h-10 w-10 shrink-0 rounded-xl bg-slate-800 text-amber-400 flex items-center justify-center"><Flame className="h-5 w-5" /></span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-bold text-white">Firebase Cloud Messaging</span>
                      <span className="block text-[11px] text-slate-400">{apiMgmt?.firebaseEnabled === false ? 'Disabled globally' : apiMgmt?.firebaseProjectId ? `Configured · ${apiMgmt.firebaseProjectId}` : 'Not configured / unparseable key'}</span>
                    </span>
                    <ChevronRight className="h-4 w-4 text-slate-500 shrink-0" />
                  </button>
                  <button type="button" onClick={() => setApiMgmtDetail('supabase')} className="w-full flex items-center gap-3 rounded-2xl border border-slate-800 bg-[#0B1322] px-4 py-3.5 text-left hover:border-emerald-500/40 transition cursor-pointer">
                    <span className="h-10 w-10 shrink-0 rounded-xl bg-slate-800 text-teal-400 flex items-center justify-center"><Database className="h-5 w-5" /></span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-bold text-white">Supabase (Database, Auth & Realtime)</span>
                      <span className="block text-[11px] text-slate-400">{dbStatus?.connected ? `Connected · ${dbStatus.latencyMs ?? '—'}ms` : 'Not connected'}</span>
                    </span>
                    <ChevronRight className="h-4 w-4 text-slate-500 shrink-0" />
                  </button>
                  <button type="button" onClick={() => setApiMgmtDetail('didit')} className="w-full flex items-center gap-3 rounded-2xl border border-slate-800 bg-[#0B1322] px-4 py-3.5 text-left hover:border-emerald-500/40 transition cursor-pointer">
                    <span className="h-10 w-10 shrink-0 rounded-xl bg-slate-800 text-cyan-400 flex items-center justify-center"><ShieldCheck className="h-5 w-5" /></span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-bold text-white">Didit Identity Verification</span>
                      <span className="block text-[11px] text-slate-400">{apiMgmt?.diditConfigured ? 'Configured' : 'Not configured'}</span>
                    </span>
                    <ChevronRight className="h-4 w-4 text-slate-500 shrink-0" />
                  </button>
                  <button type="button" onClick={() => setApiMgmtDetail('resend')} className="w-full flex items-center gap-3 rounded-2xl border border-slate-800 bg-[#0B1322] px-4 py-3.5 text-left hover:border-emerald-500/40 transition cursor-pointer">
                    <span className="h-10 w-10 shrink-0 rounded-xl bg-slate-800 text-rose-400 flex items-center justify-center"><Mail className="h-5 w-5" /></span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-bold text-white">Resend Email</span>
                      <span className="block text-[11px] text-slate-400">{apiMgmt?.resendConfigured ? 'Configured' : 'Not configured (dev console fallback)'}</span>
                    </span>
                    <ChevronRight className="h-4 w-4 text-slate-500 shrink-0" />
                  </button>
                  <button type="button" onClick={() => setApiMgmtDetail('mapbox')} className="w-full flex items-center gap-3 rounded-2xl border border-slate-800 bg-[#0B1322] px-4 py-3.5 text-left hover:border-emerald-500/40 transition cursor-pointer">
                    <span className="h-10 w-10 shrink-0 rounded-xl bg-slate-800 text-indigo-400 flex items-center justify-center"><Map className="h-5 w-5" /></span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-bold text-white">Mapbox Maps</span>
                      <span className="block text-[11px] text-slate-400">{apiMgmt?.mapboxConfigured ? 'Configured' : 'Not configured'}</span>
                    </span>
                    <ChevronRight className="h-4 w-4 text-slate-500 shrink-0" />
                  </button>
                  <button type="button" onClick={() => setApiMgmtDetail('upstash')} className="w-full flex items-center gap-3 rounded-2xl border border-slate-800 bg-[#0B1322] px-4 py-3.5 text-left hover:border-emerald-500/40 transition cursor-pointer">
                    <span className="h-10 w-10 shrink-0 rounded-xl bg-slate-800 text-lime-400 flex items-center justify-center"><Activity className="h-5 w-5" /></span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-bold text-white">Upstash Redis (Rate Limiting)</span>
                      <span className="block text-[11px] text-slate-400">{apiMgmt?.upstashConfigured ? 'Configured (distributed limits)' : 'Not configured (in-memory limits)'}</span>
                    </span>
                    <ChevronRight className="h-4 w-4 text-slate-500 shrink-0" />
                  </button>
                </div>
              )}
              {apiMgmtDetail !== null && (
                <button
                  type="button"
                  onClick={() => setApiMgmtDetail(null)}
                  className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-700 bg-slate-900/80 text-xs font-bold text-slate-200 hover:text-emerald-300 hover:border-emerald-500/40 transition cursor-pointer"
                >
                  ← All APIs
                </button>
              )}
              {apiMgmtDetail === 'turn' && (
              <div className="bg-[#0B1322] border border-slate-800 rounded-2xl p-5 shadow-sm space-y-5">
                <div className="flex items-center gap-2">
                  <Server className="h-4 w-4 text-emerald-400" />
                  <h3 className="text-base font-bold text-white">API Management — TURN Relay</h3>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Globally enable or disable TURN relay credential issuance for all signed-in clients.
                  When ON, relay candidates are handed out as the connection fallback for symmetric-NAT
                  (carrier) pairs. When OFF, no relay candidates are issued and calls use STUN/direct
                  paths only — some carrier-to-carrier calls may then fail to connect.
                </p>

                <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-3">
                  <div>
                    <p className="text-sm font-bold text-white">TURN relay (global fallback)</p>
                    <p className="text-[11px] text-slate-400">
                      {loadingApiMgmt && !apiMgmt
                        ? 'Loading current setting…'
                        : apiMgmt?.turnEnabled === false
                          ? 'Disabled — no relay candidates are being issued.'
                          : 'Enabled — relay candidates are being issued.'}
                    </p>
                  </div>
                  <Switch
                    checked={!!apiMgmt?.turnEnabled}
                    onCheckedChange={handleToggleTurn}
                    disabled={loadingApiMgmt || togglingTurn || !apiMgmt}
                    aria-label="Toggle TURN relay globally"
                    className="data-[state=checked]:bg-emerald-500"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl border border-slate-800 bg-slate-900/50 px-3.5 py-3 space-y-1.5">
                    <p className="font-bold text-slate-200">Relay sources</p>
                    <p className={apiMgmt?.cloudflareApiConfigured ? 'text-emerald-400' : 'text-rose-400'}>
                      {apiMgmt?.cloudflareApiConfigured ? '✓' : '✗'} Cloudflare Calls API configured
                    </p>
                    <p className={apiMgmt?.staticTurnConfigured ? 'text-emerald-400' : 'text-slate-400'}>
                      {apiMgmt?.staticTurnConfigured ? '✓' : '—'} Static TURN env configured
                    </p>
                    <p className="text-slate-400">Cloudflare ephemeral fallback always appended when enabled</p>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-900/50 px-3.5 py-3 space-y-1.5">
                    <p className="font-bold text-slate-200">Usage (credentials issued)</p>
                    <p className="text-slate-300">Last 24 hours: <strong className="text-white">{apiMgmt?.credentialsIssued24h ?? 0}</strong></p>
                    <p className="text-slate-300">Last 7 days: <strong className="text-white">{apiMgmt?.credentialsIssued7d ?? 0}</strong></p>
                    <p className="text-slate-500">Issuance volume proxy — bandwidth analytics connects here next.</p>
                  </div>
                </div>

                {apiMgmt?.warning && (
                  <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs font-bold text-amber-300">
                    ⚠ {apiMgmt.warning}
                  </div>
                )}
                <div className="rounded-xl border border-slate-800 bg-slate-900/50 px-3.5 py-3 space-y-1.5 text-xs">
                  <p className="font-bold text-slate-200">Relayed bandwidth (client-reported)</p>
                  <p className="text-slate-300">Month-to-date: <strong className="text-white">{Number(apiMgmt?.bandwidthGbMonth || 0).toFixed(2)} GB</strong></p>
                  <p className="text-slate-300">Last 30 days: <strong className="text-white">{Number(apiMgmt?.bandwidthGb30d || 0).toFixed(2)} GB</strong></p>
                  <p className="text-slate-500">Measured from relay candidate-pair byte counters reported by connected clients; Cloudflare account totals in the dashboard should track closely.</p>
                  {apiMgmt?.cloudflareApiDiagnostics && (
                    <p className="text-slate-500">
                      Cloudflare API: {apiMgmt.cloudflareApiDiagnostics.configured ? 'configured' : 'not configured'}
                      {apiMgmt.cloudflareApiDiagnostics.lastError ? ` · last error: ${apiMgmt.cloudflareApiDiagnostics.lastError}` : ''}
                      {apiMgmt.cloudflareApiDiagnostics.lastSuccessAt ? ` · last success ${new Date(apiMgmt.cloudflareApiDiagnostics.lastSuccessAt).toLocaleString()}` : ''}
                    </p>
                  )}
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-900/50 px-3.5 py-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-slate-200">Billing period usage</p>
                    <p className="text-xs text-slate-300">
                      <strong className="text-white">{billingPeriodGb.toFixed(2)} GB</strong>
                      {' / '}{billingScaleMax} GB
                    </p>
                  </div>
                  <div className="h-3.5 w-full rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        billingPct >= 90
                          ? 'bg-gradient-to-r from-amber-500 to-rose-500'
                          : billingPct >= 75
                            ? 'bg-gradient-to-r from-amber-400 to-orange-500'
                            : billingPct >= 50
                              ? 'bg-gradient-to-r from-emerald-400 to-amber-400'
                              : 'bg-gradient-to-r from-emerald-500 to-teal-400'
                      }`}
                      style={{ width: `${billingPct}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-[10px] text-slate-500">
                    <span>0</span><span>250</span><span>500</span><span>750</span><span>{billingScaleMax} GB</span>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Period: {apiMgmt?.billingPeriodStart ? new Date(apiMgmt.billingPeriodStart).toLocaleDateString() : '—'}
                    {' → '}
                    {apiMgmt?.billingPeriodEnd ? new Date(apiMgmt.billingPeriodEnd).toLocaleDateString() : '—'}
                    {' '}· auto-resets monthly; manual reset starts a new period now.
                  </p>
                  {!confirmResetBilling ? (
                    <button
                      type="button"
                      onClick={() => setConfirmResetBilling(true)}
                      className="text-[11px] font-bold text-rose-300 hover:underline cursor-pointer"
                    >
                      Reset billing period
                    </button>
                  ) : (
                    <div className="flex items-center gap-2 text-[11px]">
                      <span className="font-semibold text-rose-300">Reset usage counter to 0 now?</span>
                      <button
                        type="button"
                        disabled={resettingBilling}
                        onClick={handleResetBillingPeriod}
                        className="rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold px-2.5 py-1 cursor-pointer disabled:opacity-50"
                      >
                        {resettingBilling ? 'Resetting…' : 'Yes, reset'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmResetBilling(false)}
                        className="rounded-lg border border-slate-700 text-slate-300 font-bold px-2.5 py-1 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-bold text-slate-200">Bandwidth warning checkpoints</p>
                  <div className="flex flex-wrap gap-1.5">
                    {(apiMgmt?.checkpointGb || [1, 5, 10, 25]).map((gb: number) => (
                      <Badge key={gb} className="bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[11px]">
                        {gb} GB
                      </Badge>
                    ))}
                  </div>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Relayed bandwidth is tracked from client reports above; the warning banner fires
                    when month-to-date usage crosses a checkpoint. Cloudflare account totals remain
                    the billing source of truth.
                  </p>
                  {apiMgmt?.updatedAt && (
                    <p className="text-[11px] text-slate-500">
                      Last changed by {apiMgmt.updatedBy || 'admin'} · {new Date(apiMgmt.updatedAt).toLocaleString()}
                    </p>
                  )}
                </div>
              </div>

              )}
              {apiMgmtDetail === 'flutterwave' && (
              <div className="bg-[#0B1322] border border-slate-800 rounded-2xl p-5 shadow-sm space-y-5">
                <div className="flex items-center gap-2">
                  <CreditCard className="h-4 w-4 text-emerald-400" />
                  <h3 className="text-base font-bold text-white">Flutterwave Payments</h3>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Globally enable or disable Flutterwave. When OFF, new checkouts and refund initiations are
                  blocked; webhooks/callbacks for already-paid transactions still settle into escrow so funds
                  are never stranded, and admin releases (internal bookkeeping) remain available.
                </p>
                <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-3">
                  <div>
                    <p className="text-sm font-bold text-white">Flutterwave API (global)</p>
                    <p className="text-[11px] text-slate-400">
                      {apiMgmt?.flutterwaveEnabled === false ? 'Disabled — new checkouts and refunds are blocked.' : 'Enabled — checkout and refunds are available.'}
                    </p>
                  </div>
                  <Switch
                    checked={!!apiMgmt?.flutterwaveEnabled}
                    onCheckedChange={handleToggleFlutterwave}
                    disabled={loadingApiMgmt || togglingFw || !apiMgmt}
                    aria-label="Toggle Flutterwave payments globally"
                    className="data-[state=checked]:bg-emerald-500"
                  />
                </div>
                <div className="rounded-xl border border-amber-800/50 bg-amber-950/20 px-4 py-3 space-y-3">
                  <div>
                    <p className="text-sm font-bold text-amber-200">Mapstar transaction fees (collected by Mapstar)</p>
                    <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                      Mapstar&rsquo;s own fee per provider (percent and/or fixed ₦, optional cap; 0 cap = uncapped), charged to the
                      payer on top of the deal amount and credited to the Star wallet. Applies per payment provider when
                      that provider is used; set 0 for no collection. Defaults are 0 — configure before enabling.
                    </p>
                  </div>
                  {(['FLUTTERWAVE', 'PAYSTACK', 'ESCROW_PAY', 'KETA_PAY'] as const).map((pid) => (
                    <div key={pid} className="space-y-1.5">
                      <p className="text-[11px] font-bold text-amber-100/80">{pid}</p>
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="text-[10px] text-slate-500">Percent %</label>
                          <Input
                            type="number"
                            min="0"
                            step="any"
                            inputMode="decimal"
                            value={mapstarRatesInput[pid]?.percent ?? ''}
                            onChange={(e) =>
                              setMapstarRatesInput((prev) => ({
                                ...prev,
                                [pid]: { percent: e.target.value, fixedNaira: prev[pid]?.fixedNaira ?? '0', capNaira: prev[pid]?.capNaira ?? '0' },
                              }))
                            }
                            placeholder={String((apiMgmt?.mapstarFeeRates as any)?.[pid]?.percent ?? 0)}
                            className="mt-0.5 h-9 text-xs bg-slate-900 border-slate-700 text-white rounded-xl"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-slate-500">Fixed ₦</label>
                          <Input
                            type="number"
                            min="0"
                            step="1"
                            inputMode="numeric"
                            value={mapstarRatesInput[pid]?.fixedNaira ?? ''}
                            onChange={(e) =>
                              setMapstarRatesInput((prev) => ({
                                ...prev,
                                [pid]: { percent: prev[pid]?.percent ?? '0', fixedNaira: e.target.value, capNaira: prev[pid]?.capNaira ?? '0' },
                              }))
                            }
                            placeholder={String((apiMgmt?.mapstarFeeRates as any)?.[pid]?.fixedNaira ?? 0)}
                            className="mt-0.5 h-9 text-xs bg-slate-900 border-slate-700 text-white rounded-xl"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-slate-500">Cap ₦ (0 = none)</label>
                          <Input
                            type="number"
                            min="0"
                            step="1"
                            inputMode="numeric"
                            value={mapstarRatesInput[pid]?.capNaira ?? ''}
                            onChange={(e) =>
                              setMapstarRatesInput((prev) => ({
                                ...prev,
                                [pid]: { percent: prev[pid]?.percent ?? '0', fixedNaira: prev[pid]?.fixedNaira ?? '0', capNaira: e.target.value },
                              }))
                            }
                            placeholder={String((apiMgmt?.mapstarFeeRates as any)?.[pid]?.capNaira ?? 0)}
                            className="mt-0.5 h-9 text-xs bg-slate-900 border-slate-700 text-white rounded-xl"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                  <Button
                    size="sm"
                    onClick={handleSaveMapstarRates}
                    disabled={savingMapstarRates || !apiMgmt}
                    className="h-8 px-3.5 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black rounded-xl cursor-pointer disabled:opacity-50"
                  >
                    {savingMapstarRates ? 'Saving…' : 'Save Mapstar fee rates'}
                  </Button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl border border-slate-800 bg-slate-900/50 px-3.5 py-3 space-y-1.5">
                    <p className="font-bold text-slate-200">Configuration</p>
                    <p className={apiMgmt?.flutterwaveConfigured ? 'text-emerald-400' : 'text-rose-400'}>
                      {apiMgmt?.flutterwaveConfigured ? '✓' : '✗'} Secret key configured
                    </p>
                    <p className={apiMgmt?.flutterwaveWebhookConfigured ? 'text-emerald-400' : 'text-rose-400'}>
                      {apiMgmt?.flutterwaveWebhookConfigured ? '✓' : '✗'} Webhook secret configured
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-900/50 px-3.5 py-3 space-y-1.5">
                    <p className="font-bold text-slate-200">Money tracked (held/released)</p>
                    <p className="text-slate-300">Volume: <strong className="text-white">{formatNaira(apiMgmt?.flutterwaveStats?.totalVolumeNaira || 0)}</strong></p>
                    <p className="text-slate-300">Flutterwave fees collected: <strong className="text-white">{formatNaira(apiMgmt?.flutterwaveStats?.flutterwaveFeesNaira || 0)}</strong></p>
                    <p className="text-slate-300">Mapstar fees retained: <strong className="text-white">{formatNaira(apiMgmt?.flutterwaveStats?.platformFeesNaira || 0)}</strong></p>
                    <p className="text-slate-300">Stamp duty collected: <strong className="text-white">{formatNaira(apiMgmt?.flutterwaveStats?.stampDutyNaira || 0)}</strong></p>
                    <p className="text-slate-300">Deposit still held: <strong className="text-white">{formatNaira(apiMgmt?.flutterwaveStats?.cautionHeldNaira || 0)}</strong></p>
                    <p className="text-slate-300">Seller receivable (held): <strong className="text-white">{formatNaira(apiMgmt?.flutterwaveStats?.landlordReceivableNaira || 0)}</strong></p>
                    <p className="text-slate-300">
                      Live NGN merchant balance:{' '}
                      <strong className="text-white">
                        {(() => {
                          const ngn = (apiMgmt?.flutterwaveBalances || []).find(
                            (b: any) => b.currency === 'NGN'
                          )
                          return ngn
                            ? `${formatNaira(Number(ngn.availableBalance) || 0)} available · ${formatNaira(Number(ngn.ledgerBalance) || 0)} ledger`
                            : 'Unavailable (check live key / permissions)'
                        })()}
                      </strong>
                    </p>
                    <p className="text-slate-500">Successful {apiMgmt?.flutterwaveStats?.successfulCount ?? 0} · Refunded {apiMgmt?.flutterwaveStats?.refundedCount ?? 0} · Pending {apiMgmt?.flutterwaveStats?.pendingCount ?? 0}</p>
                  </div>
                </div>
                <div className="space-y-2">
                  <p className="text-xs font-bold text-slate-200">Recent transactions — cost breakdown</p>
                  {(apiMgmt?.recentTransactions || []).length === 0 ? (
                    <p className="text-[11px] text-slate-500">No Flutterwave transactions yet.</p>
                  ) : (
                    (apiMgmt.recentTransactions as any[]).map((t: any) => (
                      <div key={t.id} className="rounded-xl border border-slate-800 bg-slate-900/50 px-3.5 py-3 space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-mono text-slate-300 truncate">{t.reference}</span>
                          <Badge className="bg-slate-800 text-slate-300 text-[10px] shrink-0">{t.status}</Badge>
                        </div>
                        <p className="text-xs text-slate-300">
                          {formatNaira(t.amountNaira || 0)}
                          {t.paidAt ? ` · ${new Date(t.paidAt).toLocaleString()}` : ` · ${new Date(t.createdAt).toLocaleString()}`}
                        </p>
                        {t.breakdown && (
                          <p className="text-[11px] text-slate-500 leading-relaxed">
                            Price {formatNaira(t.breakdown.annualRent || 0)} · Deposit {formatNaira(t.breakdown.cautionFee || 0)} · Stamp duty {formatNaira(t.breakdown.stampDuty || 0)} · Member service {formatNaira(t.breakdown.memberServiceFee || 0)} · Agreement {formatNaira(t.breakdown.agreementFee || 0)} · Mapstar success {formatNaira(t.breakdown.successFee || 0)} · Seller receives {formatNaira(t.breakdown.totalLandlordReceives || 0)}
                            {t.breakdown.providerFees?.appFee != null && <> · Flutterwave fee {formatNaira(t.breakdown.providerFees.appFee)}</>}
                            {t.providerTransactionId && <> · FW tx {t.providerTransactionId}</>}
                          </p>
                        )}
                        <p className="text-[10px] text-slate-600">Deal {t.dealId} · Buyer {t.buyerId || '—'} · Seller {t.sellerId || '—'}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
              )}
              {apiMgmtDetail === 'firebase' && (
                <div className="bg-[#0B1322] border border-slate-800 rounded-2xl p-5 shadow-sm space-y-5">
                  <div className="flex items-center gap-2">
                    <Flame className="h-4 w-4 text-amber-400" />
                    <h3 className="text-base font-bold text-white">Firebase Cloud Messaging (FCM)</h3>
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Native push delivery to the Android/iOS apps. Disabling stops native sends server-side;
                    the persistent watcher and Web Push paths are unaffected.
                  </p>
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-3">
                    <div>
                      <p className="text-sm font-bold text-white">Firebase push (global)</p>
                      <p className="text-[11px] text-slate-400">
                        {apiMgmt?.firebaseEnabled === false ? 'Disabled — native sends are blocked.' : 'Enabled — native sends are live.'}
                      </p>
                    </div>
                    <Switch
                      checked={!!apiMgmt?.firebaseEnabled}
                      onCheckedChange={handleToggleFirebase}
                      disabled={loadingApiMgmt || togglingFirebase || !apiMgmt}
                      aria-label="Toggle Firebase push globally"
                      className="data-[state=checked]:bg-emerald-500"
                    />
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-900/50 px-3.5 py-3 space-y-1.5 text-xs">
                    <p className={apiMgmt?.firebaseConfigured ? 'text-emerald-400' : 'text-rose-400'}>
                      {apiMgmt?.firebaseConfigured ? '✓' : '✗'} Service account configured
                    </p>
                    <p className={apiMgmt?.firebaseParseOk ? 'text-emerald-400' : 'text-rose-400'}>
                      {apiMgmt?.firebaseParseOk ? '✓' : '✗'} Service account parses (paste integrity)
                    </p>
                    <p className="text-slate-300">Project: <strong className="text-white">{apiMgmt?.firebaseProjectId || '—'}</strong> <span className="text-slate-500">(must be mapstar-pro)</span></p>
                    <p className="text-slate-300">Tokens registered (all users): <strong className="text-white">{apiMgmt?.firebaseTotalTokens ?? 0}</strong></p>
                    <p className="text-slate-300">
                      Last attempt:{' '}
                      {apiMgmt?.firebaseLastAttempt
                        ? `${new Date(apiMgmt.firebaseLastAttempt.at).toLocaleString()} · ${(apiMgmt.firebaseLastAttempt.results || []).join(', ')}`
                        : ' none recorded yet'}
                    </p>
                  </div>
                </div>
              )}
              {apiMgmtDetail === 'supabase' && (
                <div className="bg-[#0B1322] border border-slate-800 rounded-2xl p-5 shadow-sm space-y-4">
                  <div className="flex items-center gap-2">
                    <Database className="h-4 w-4 text-teal-400" />
                    <h3 className="text-base font-bold text-white">Supabase — Database, Auth & Realtime</h3>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-900/50 px-3.5 py-3 space-y-1.5 text-xs">
                    <p className={dbStatus?.connected ? 'text-emerald-400' : 'text-rose-400'}>
                      {dbStatus?.connected ? '✓' : '✗'} PostgreSQL connected{dbStatus?.latencyMs ? ` · ${dbStatus.latencyMs}ms` : ''}
                    </p>
                    <p className="text-slate-300">Users: <strong className="text-white">{dbStatus?.counts?.users ?? '—'}</strong> · Listings: <strong className="text-white">{dbStatus?.counts?.listings ?? '—'}</strong> · Chat messages: <strong className="text-white">{dbStatus?.counts?.chatMessages ?? '—'}</strong></p>
                    <p className="text-slate-500">Primary data store, auth sessions, and Realtime call pokes. Managed in the Database Hub.</p>
                  </div>
                  <Button size="sm" variant="outline" className="border-slate-700 text-xs text-slate-200 cursor-pointer" onClick={() => setActiveTab('database')}>
                    Open Database Hub
                  </Button>
                </div>
              )}
              {apiMgmtDetail === 'didit' && (
                <div className="bg-[#0B1322] border border-slate-800 rounded-2xl p-5 shadow-sm space-y-4">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-cyan-400" />
                    <h3 className="text-base font-bold text-white">Didit — Identity Verification</h3>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-900/50 px-3.5 py-3 space-y-1.5 text-xs">
                    <p className={apiMgmt?.diditConfigured ? 'text-emerald-400' : 'text-rose-400'}>
                      {apiMgmt?.diditConfigured ? '✓' : '✗'} API key + workflow configured
                    </p>
                    <p className="text-slate-300">Applications: <strong className="text-white">{verifications.length}</strong> · Pending: <strong className="text-white">{verifications.filter((v: any) => v.status === 'PENDING').length}</strong></p>
                  </div>
                  <Button size="sm" variant="outline" className="border-slate-700 text-xs text-slate-200 cursor-pointer" onClick={() => setActiveTab('verifications')}>
                    Open Applications to Sell
                  </Button>
                </div>
              )}
              {apiMgmtDetail === 'resend' && (
                <div className="bg-[#0B1322] border border-slate-800 rounded-2xl p-5 shadow-sm space-y-4">
                  <div className="flex items-center gap-2">
                    <Mail className="h-4 w-4 text-rose-400" />
                    <h3 className="text-base font-bold text-white">Resend — Transactional Email</h3>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-900/50 px-3.5 py-3 space-y-1.5 text-xs">
                    <p className={apiMgmt?.resendConfigured ? 'text-emerald-400' : 'text-rose-400'}>
                      {apiMgmt?.resendConfigured ? '✓' : '✗'} API key configured
                    </p>
                    <p className="text-slate-500">Used for account/auth and verification emails. When unset, messages fall back to server-console logging (dev mode). No toggle — email is core account infrastructure.</p>
                  </div>
                </div>
              )}
              {apiMgmtDetail === 'mapbox' && (
                <div className="bg-[#0B1322] border border-slate-800 rounded-2xl p-5 shadow-sm space-y-4">
                  <div className="flex items-center gap-2">
                    <Map className="h-4 w-4 text-indigo-400" />
                    <h3 className="text-base font-bold text-white">Mapbox — Maps</h3>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-900/50 px-3.5 py-3 space-y-1.5 text-xs">
                    <p className={apiMgmt?.mapboxConfigured ? 'text-emerald-400' : 'text-rose-400'}>
                      {apiMgmt?.mapboxConfigured ? '✓' : '✗'} Access token configured
                    </p>
                    <p className="text-slate-500">Used for the listings map. Public client token — set in Vercel env as NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN.</p>
                  </div>
                </div>
              )}
              {apiMgmtDetail === 'upstash' && (
                <div className="bg-[#0B1322] border border-slate-800 rounded-2xl p-5 shadow-sm space-y-4">
                  <div className="flex items-center gap-2">
                    <Activity className="h-4 w-4 text-lime-400" />
                    <h3 className="text-base font-bold text-white">Upstash Redis — Rate Limiting</h3>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-900/50 px-3.5 py-3 space-y-1.5 text-xs">
                    <p className={apiMgmt?.upstashConfigured ? 'text-emerald-400' : 'text-rose-400'}>
                      {apiMgmt?.upstashConfigured ? '✓' : '✗'} Distributed rate limiting configured
                    </p>
                    <p className="text-slate-500">When unset, rate limits fall back to per-instance memory. Set UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN in Vercel.</p>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'calls' && (
            <div className="space-y-6">
              {/* Header Banner */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-5 rounded-3xl bg-gradient-to-r from-[#0B1322] via-[#0E1B33] to-[#080F1C] border border-cyan-500/20 shadow-xl">
                <div>
                  <div className="flex items-center gap-2 mb-1.5">
                    <div className="h-8 w-8 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
                      <Phone className="h-4 w-4" />
                    </div>
                    <h2 className="text-lg font-bold text-white tracking-wide">
                      Live Voice Call History Tracker
                    </h2>
                    <Badge className="bg-cyan-500/20 text-cyan-300 border-cyan-500/30 text-[10px] font-mono">
                      WebRTC P2P
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-400 max-w-2xl leading-relaxed">
                    Audits all peer-to-peer audio calls across Mapstar in real-time, including caller &amp; receiver identity, durations, timestamps, and call completion metrics.
                  </p>
                </div>

                <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={fetchCallHistory}
                    disabled={loadingCalls}
                    className="border-slate-800 bg-slate-900/60 hover:bg-slate-800 text-xs font-semibold text-slate-300 cursor-pointer"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 mr-1.5 text-cyan-400 ${loadingCalls ? 'animate-spin' : ''}`} />
                    Refresh
                  </Button>
                  {callHistory.length > 0 && (
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => setConfirmClearCallsModal(true)}
                      className="bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-xs font-semibold cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5 mr-1.5 text-rose-400" />
                      Clear History
                    </Button>
                  )}
                </div>
              </div>

              {/* 4 Stat Overview Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
                {/* Total Calls */}
                <div className="p-4 rounded-2xl bg-[#0B1322]/90 border border-slate-800/80">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Total Calls</span>
                    <div className="h-7 w-7 rounded-lg bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-400">
                      <Phone className="h-3.5 w-3.5" />
                    </div>
                  </div>
                  <div className="text-2xl font-black text-white">{callStats.totalCalls || 0}</div>
                  <div className="text-[10px] text-slate-500 mt-1">Platform voice connections</div>
                </div>

                {/* Completed Calls */}
                <div className="p-4 rounded-2xl bg-[#0B1322]/90 border border-slate-800/80">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Completed</span>
                    <div className="h-7 w-7 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    </div>
                  </div>
                  <div className="text-2xl font-black text-emerald-400">{callStats.completedCalls || 0}</div>
                  <div className="text-[10px] text-emerald-500/80 mt-1">
                    {callStats.totalCalls > 0
                      ? `${Math.round((callStats.completedCalls / callStats.totalCalls) * 100)}% answer rate`
                      : 'No calls yet'}
                  </div>
                </div>

                {/* Missed / Declined */}
                <div className="p-4 rounded-2xl bg-[#0B1322]/90 border border-slate-800/80">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Unanswered</span>
                    <div className="h-7 w-7 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
                      <PhoneMissed className="h-3.5 w-3.5" />
                    </div>
                  </div>
                  <div className="text-2xl font-black text-amber-400">
                    {(callStats.missedCalls || 0) + (callStats.declinedCalls || 0)}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-1">
                    {callStats.missedCalls || 0} missed · {callStats.declinedCalls || 0} declined
                  </div>
                </div>

                {/* Talk Time */}
                <div className="p-4 rounded-2xl bg-[#0B1322]/90 border border-slate-800/80">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Talk Time</span>
                    <div className="h-7 w-7 rounded-lg bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400">
                      <Clock className="h-3.5 w-3.5" />
                    </div>
                  </div>
                  <div className="text-2xl font-black text-purple-300">
                    {formatCallDuration(callStats.totalDuration || 0)}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-1">
                    Avg: {formatCallDuration(callStats.avgDuration || 0)} / call
                  </div>
                </div>
              </div>

              {/* Filters and Search Bar */}
              <div className="p-4 rounded-2xl bg-[#0B1322]/90 border border-slate-800/80 space-y-3">
                <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
                  {/* Search */}
                  <div className="relative flex-1">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-500" />
                    <Input
                      value={callSearch}
                      onChange={(e) => setCallSearch(e.target.value)}
                      placeholder="Search caller, callee, email, channel or call ID..."
                      className="pl-9 bg-slate-900/80 border-slate-800 text-xs text-white placeholder:text-slate-500 rounded-xl focus:border-cyan-500 h-9"
                    />
                    {callSearch && (
                      <button
                        onClick={() => setCallSearch('')}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>

                  {/* Status Filters */}
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
                    {[
                      { id: 'ALL', label: `All (${callHistory.length})` },
                      { id: 'COMPLETED', label: `Completed (${callStats.completedCalls || 0})` },
                      { id: 'MISSED', label: `Missed (${callStats.missedCalls || 0})` },
                      { id: 'DECLINED', label: `Declined (${callStats.declinedCalls || 0})` },
                      { id: 'IN_PROGRESS', label: `Active (${callStats.activeCalls || 0})` },
                    ].map((f) => (
                      <button
                        key={f.id}
                        onClick={() => setCallFilter(f.id as any)}
                        className={`text-[11px] font-semibold px-2.5 py-1.5 rounded-lg transition whitespace-nowrap cursor-pointer ${
                          callFilter === f.id
                            ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                            : 'bg-slate-900/60 text-slate-400 border border-slate-800/80 hover:text-slate-200'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Call Records Stream */}
              <div className="space-y-3">
                {loadingCalls && callHistory.length === 0 ? (
                  <div className="p-12 text-center rounded-3xl bg-[#0B1322] border border-slate-800">
                    <Loader2 className="h-6 w-6 text-cyan-400 animate-spin mx-auto mb-2" />
                    <p className="text-xs text-slate-400">Loading call history logs...</p>
                  </div>
                ) : filteredCalls.length === 0 ? (
                  <div className="p-12 text-center rounded-3xl bg-[#0B1322] border border-slate-800">
                    <Phone className="h-8 w-8 text-slate-600 mx-auto mb-2.5" />
                    <h3 className="text-sm font-bold text-white mb-1">No call records found</h3>
                    <p className="text-xs text-slate-500 max-w-sm mx-auto">
                      {callSearch || callFilter !== 'ALL'
                        ? 'No calls match your active filter criteria. Try clearing search or selecting All.'
                        : 'No voice calls have been made on the platform yet. When users call each other, records will appear here in real time.'}
                    </p>
                  </div>
                ) : (
                  filteredCalls.map((call) => (
                    <div
                      key={call.callId}
                      className="p-4 rounded-2xl bg-[#0B1322]/90 border border-slate-800/80 hover:border-cyan-500/30 transition shadow-sm"
                    >
                      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3.5">
                        {/* Participants (Caller -> Callee) */}
                        <div className="flex flex-wrap items-center gap-3">
                          {/* Caller */}
                          <div className="flex items-center gap-2.5 min-w-[160px]">
                            <div className="h-9 w-9 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
                              <User className="h-4 w-4" />
                            </div>
                            <div>
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-bold text-white">{call.callerName}</span>
                                <Badge className="text-[9px] px-1 py-0 bg-slate-800 text-slate-300 border-slate-700">
                                  {call.callerRole || 'USER'}
                                </Badge>
                              </div>
                              <p className="text-[10px] text-slate-400 font-mono">
                                {call.callerEmail || call.callerId.slice(0, 10)}
                              </p>
                            </div>
                          </div>

                          {/* Direction Arrow */}
                          <div className="flex items-center justify-center px-1 text-cyan-400 shrink-0">
                            <ArrowRight className="h-4 w-4" />
                          </div>

                          {/* Callee */}
                          <div className="flex items-center gap-2.5 min-w-[160px]">
                            <div className="h-9 w-9 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
                              <User className="h-4 w-4" />
                            </div>
                            <div>
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-bold text-white">{call.calleeName}</span>
                                <Badge className="text-[9px] px-1 py-0 bg-slate-800 text-slate-300 border-slate-700">
                                  {call.calleeRole || 'USER'}
                                </Badge>
                              </div>
                              <p className="text-[10px] text-slate-400 font-mono">
                                {call.calleeEmail || call.calleeId.slice(0, 10)}
                              </p>
                            </div>
                          </div>
                        </div>

                        {/* Status, Duration, Time & Actions */}
                        <div className="flex flex-wrap items-center gap-2.5 self-end md:self-center shrink-0">
                          {/* Status Badge */}
                          {call.status === 'COMPLETED' && (
                            <Badge className="bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[10px] font-semibold flex items-center gap-1 py-1">
                              <CheckCircle2 className="h-3 w-3" />
                              <span>Completed</span>
                            </Badge>
                          )}
                          {call.status === 'MISSED' && (
                            <Badge className="bg-amber-500/15 text-amber-400 border border-amber-500/30 text-[10px] font-semibold flex items-center gap-1 py-1">
                              <PhoneMissed className="h-3 w-3" />
                              <span>Missed</span>
                            </Badge>
                          )}
                          {call.status === 'DECLINED' && (
                            <Badge className="bg-rose-500/15 text-rose-400 border border-rose-500/30 text-[10px] font-semibold flex items-center gap-1 py-1">
                              <PhoneOff className="h-3 w-3" />
                              <span>Declined</span>
                            </Badge>
                          )}
                          {(call.status === 'IN_PROGRESS' || call.status === 'RINGING') && (
                            <Badge className="bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 text-[10px] font-semibold flex items-center gap-1 py-1 animate-pulse">
                              <PhoneCall className="h-3 w-3" />
                              <span>{call.status === 'RINGING' ? 'Ringing...' : 'In Progress'}</span>
                            </Badge>
                          )}

                          {/* Duration */}
                          {call.duration > 0 ? (
                            <div className="flex items-center gap-1 text-[11px] font-mono text-slate-300 bg-slate-900 px-2 py-1 rounded-lg border border-slate-800">
                              <Clock className="h-3 w-3 text-slate-500" />
                              <span>{formatCallDuration(call.duration)}</span>
                            </div>
                          ) : (
                            <div className="text-[11px] font-mono text-slate-500 bg-slate-900/60 px-2 py-1 rounded-lg border border-slate-800/60">
                              0s
                            </div>
                          )}

                          {/* Date & Time */}
                          <div className="text-right">
                            <div className="text-[11px] text-slate-300 font-medium">
                              {new Date(call.createdAt).toLocaleDateString([], {
                                month: 'short',
                                day: 'numeric',
                              })}
                            </div>
                            <div className="text-[10px] text-slate-500 font-mono">
                              {new Date(call.createdAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </div>
                          </div>

                          {/* Delete Action */}
                          <button
                            onClick={() => handleDeleteCall(call.callId)}
                            disabled={deletingCallId === call.callId}
                            title="Delete call record"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                          >
                            {deletingCallId === call.callId ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </div>

                      {/* Call details subline */}
                      <div className="mt-2.5 pt-2 border-t border-slate-800/60 flex flex-wrap items-center justify-between text-[10px] text-slate-500 font-mono">
                        <span className="truncate max-w-xs">ID: {call.callId}</span>
                        {call.channelId && (
                          <span className="truncate max-w-xs text-slate-400">
                            Channel: {call.channelId}
                          </span>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

        </div>
      </div>

      {/* Confirmation Dialog: Delete User */}
      <Dialog
        open={Boolean(confirmDeleteUser)}
        onOpenChange={(open) => !open && setConfirmDeleteUser(null)}
      >
        <DialogContent className="max-w-md bg-[#0B1322] border border-slate-800 text-slate-100 rounded-3xl p-6">
          <DialogHeader>
            <div className="h-12 w-12 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400 mb-3 mx-auto">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <DialogTitle className="text-center text-lg font-bold text-white">
              Permanently Delete User Account?
            </DialogTitle>
            <DialogDescription className="text-center text-xs text-slate-400 mt-1.5 leading-relaxed">
              Are you sure you want to delete{' '}
              <strong className="text-white">{confirmDeleteUser?.email}</strong>?
              This will erase their profile, applications, and permissions from Supabase directly.
            </DialogDescription>
          </DialogHeader>

          <div className="flex items-center justify-end gap-2.5 mt-4">
            <Button
              variant="outline"
              size="sm"
              className="border-slate-800 text-xs"
              onClick={() => setConfirmDeleteUser(null)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              className="bg-rose-600 hover:bg-rose-500 text-xs font-semibold"
              onClick={() => confirmDeleteUser && handleDeleteUser(confirmDeleteUser)}
              disabled={Boolean(deletingUserId)}
            >
              {deletingUserId ? 'Deleting...' : 'Confirm Delete'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Confirmation Dialog: Clear All Listings */}
      <Dialog
        open={confirmClearAllListings}
        onOpenChange={setConfirmClearAllListings}
      >
        <DialogContent className="max-w-md bg-[#0B1322] border border-rose-500/30 text-slate-100 rounded-3xl p-6">
          <DialogHeader>
            <div className="h-12 w-12 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400 mb-3 mx-auto">
              <Trash2 className="h-6 w-6" />
            </div>
            <DialogTitle className="text-center text-lg font-bold text-white">
              Clear All Database Listings?
            </DialogTitle>
            <DialogDescription className="text-center text-xs text-slate-400 mt-1.5 leading-relaxed">
              This will purge all listings and associated property records from the Supabase database.
              You can re-populate verified listings at any time using the <strong>Seed Data</strong> button.
            </DialogDescription>
          </DialogHeader>

          <div className="flex items-center justify-end gap-2.5 mt-4">
            <Button
              variant="outline"
              size="sm"
              className="border-slate-800 text-xs"
              onClick={() => setConfirmClearAllListings(false)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              className="bg-rose-600 hover:bg-rose-500 text-xs font-bold shadow-md shadow-rose-600/30"
              onClick={handleClearAllListings}
              disabled={clearingListings}
            >
              {clearingListings ? 'Clearing...' : 'Yes, Clear All Listings'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Confirmation Dialog: Wipe Entire Database Clean */}
      <Dialog
        open={confirmWipeModal}
        onOpenChange={setConfirmWipeModal}
      >
        <DialogContent className="max-w-md bg-[#0B1322] border border-rose-500/40 text-slate-100 rounded-3xl p-6 shadow-2xl">
          <DialogHeader>
            <div className="h-12 w-12 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400 mb-3 mx-auto">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <DialogTitle className="text-center text-lg font-bold text-white">
              Wipe Database Clean?
            </DialogTitle>
            <DialogDescription className="text-center text-xs text-slate-400 mt-1.5 leading-relaxed">
              This will permanently delete ALL listings and ALL users (except the master administrator) directly from Supabase PostgreSQL. This cannot be undone.
            </DialogDescription>
          </DialogHeader>

          <div className="p-3 rounded-xl bg-rose-950/30 border border-rose-800/40 text-[11px] text-rose-300 my-2">
            <strong>Permanent Action:</strong> Supabase tables will be completely cleared. Only administrator accounts will be preserved.
          </div>

          <div className="flex items-center justify-end gap-2.5 mt-4">
            <Button
              variant="outline"
              size="sm"
              className="border-slate-800 text-xs"
              onClick={() => setConfirmWipeModal(false)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              className="bg-rose-600 hover:bg-rose-500 text-xs font-bold shadow-md shadow-rose-600/30"
              onClick={handleWipeDatabase}
              disabled={wipingDatabase}
            >
              {wipingDatabase ? 'Wiping Clean...' : 'Yes, Wipe Everything Clean'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Confirmation Dialog: Purge All Chat Messages (Preserve Space) */}
      <Dialog
        open={confirmPurgeAllChats}
        onOpenChange={setConfirmPurgeAllChats}
      >
        <DialogContent className="max-w-md bg-[#0B1322] border border-rose-500/40 text-slate-100 rounded-3xl p-6 shadow-2xl">
          <DialogHeader>
            <div className="h-12 w-12 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400 mb-3 mx-auto">
              <Trash2 className="h-6 w-6" />
            </div>
            <DialogTitle className="text-center text-lg font-bold text-white">
              Purge All Chat History?
            </DialogTitle>
            <DialogDescription className="text-center text-xs text-slate-400 mt-1.5 leading-relaxed">
              This will permanently delete ALL messages across World Square, Groups, Channels, and DMs from Supabase PostgreSQL to immediately reclaim database table space.
            </DialogDescription>
          </DialogHeader>

          <div className="p-3 rounded-xl bg-rose-950/30 border border-rose-800/40 text-[11px] text-rose-300 my-2">
            <strong>Space Preservation:</strong> Removes all {chatStats?.totalCount || 0} messages and resets table space.
          </div>

          <div className="flex items-center justify-end gap-2.5 mt-4">
            <Button
              variant="outline"
              size="sm"
              className="border-slate-800 text-xs"
              onClick={() => setConfirmPurgeAllChats(false)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              className="bg-rose-600 hover:bg-rose-500 text-xs font-bold shadow-md shadow-rose-600/30"
              onClick={handlePurgeAllChats}
              disabled={purgingChat}
            >
              {purgingChat ? 'Purging…' : 'Yes, Purge All Chats'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Confirmation Dialog: Purge Specific Channel */}
      <Dialog
        open={Boolean(confirmPurgeChannelId)}
        onOpenChange={(open) => !open && setConfirmPurgeChannelId(null)}
      >
        <DialogContent className="max-w-md bg-[#0B1322] border border-slate-800 text-slate-100 rounded-3xl p-6">
          <DialogHeader>
            <div className="h-12 w-12 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400 mb-3 mx-auto">
              <Trash2 className="h-6 w-6" />
            </div>
            <DialogTitle className="text-center text-lg font-bold text-white">
              Purge Channel #{confirmPurgeChannelId}?
            </DialogTitle>
            <DialogDescription className="text-center text-xs text-slate-400 mt-1.5 leading-relaxed">
              Permanently delete all messages in this channel from Supabase PostgreSQL to free up database storage.
            </DialogDescription>
          </DialogHeader>

          <div className="flex items-center justify-end gap-2.5 mt-4">
            <Button
              variant="outline"
              size="sm"
              className="border-slate-800 text-xs"
              onClick={() => setConfirmPurgeChannelId(null)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              className="bg-rose-600 hover:bg-rose-500 text-xs font-bold"
              onClick={() => confirmPurgeChannelId && handlePurgeChannel(confirmPurgeChannelId)}
              disabled={purgingChat}
            >
              {purgingChat ? 'Purging…' : 'Purge Channel'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Moderation Dialog: Suspend / Ban / Reinstate Personal User Account */}
      {moderatingUser && (
        <Dialog open={Boolean(moderatingUser)} onOpenChange={(open) => !open && setModeratingUser(null)}>
          <DialogContent className="max-w-md bg-[#0B1322] border border-slate-800 text-slate-100 rounded-3xl p-6 shadow-2xl">
            <DialogHeader>
              <div className="h-12 w-12 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 mb-2 mx-auto">
                {moderationTargetStatus === 'BANNED' ? (
                  <Ban className="h-6 w-6 text-rose-400" />
                ) : (
                  <PauseCircle className="h-6 w-6 text-amber-400" />
                )}
              </div>
              <DialogTitle className="text-center text-lg font-bold text-white">
                {moderationTargetStatus === 'BANNED'
                  ? 'Ban Personal Account'
                  : moderationTargetStatus === 'SUSPENDED'
                  ? 'Suspend Personal Account'
                  : 'Reinstate Account'}
              </DialogTitle>
              <DialogDescription className="text-center text-xs text-slate-400 mt-1">
                Sanctioning user: <strong className="text-white">{moderatingUser.fullName || moderatingUser.email}</strong> ({moderatingUser.email})
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 my-2 text-xs">
              <div>
                <label className="text-[11px] font-bold text-slate-300 block mb-1.5">Action Status:</label>
                <div className="grid grid-cols-3 gap-2">
                  {(['ACTIVE', 'SUSPENDED', 'BANNED'] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setModerationTargetStatus(s)}
                      className={`p-2 rounded-xl text-xs font-bold border transition cursor-pointer text-center ${
                        moderationTargetStatus === s
                          ? s === 'BANNED'
                            ? 'bg-rose-600 text-white border-rose-500'
                            : s === 'SUSPENDED'
                            ? 'bg-amber-600 text-white border-amber-500'
                            : 'bg-emerald-600 text-white border-emerald-500'
                          : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              {moderationTargetStatus !== 'ACTIVE' && (
                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">
                    Sanction Reason / Public Notice:
                  </label>
                  <textarea
                    rows={3}
                    value={moderationReasonInput}
                    onChange={(e) => setModerationReasonInput(e.target.value)}
                    placeholder="e.g. Commercial spam, fake listings, harassment, violating terms..."
                    className="w-full p-2.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 outline-none"
                  />
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {[
                      'Commercial spamming',
                      'Fake listing scam attempt',
                      'Harassment in community groups',
                      'Violating platform safety rules',
                    ].map((reason) => (
                      <button
                        key={reason}
                        type="button"
                        onClick={() => setModerationReasonInput(reason)}
                        className="text-[10px] px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 hover:bg-slate-700 cursor-pointer"
                      >
                        {reason}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5 mt-4">
              <Button
                variant="outline"
                size="sm"
                className="border-slate-800 text-xs"
                onClick={() => setModeratingUser(null)}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                disabled={savingUserModeration}
                onClick={() => handleModerateUserAccount(moderatingUser.id, moderationTargetStatus, moderationReasonInput)}
                className={`text-xs font-bold cursor-pointer ${
                  moderationTargetStatus === 'BANNED'
                    ? 'bg-rose-600 hover:bg-rose-500 text-white'
                    : moderationTargetStatus === 'SUSPENDED'
                    ? 'bg-amber-600 hover:bg-amber-500 text-white'
                    : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                }`}
              >
                {savingUserModeration ? 'Saving…' : `Confirm ${moderationTargetStatus}`}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* Resolve Appeal Dialog: Admin Decision & Response */}
      {resolvingAppeal && (() => {
        const isAccountAppeal = resolvingAppeal.appealType === 'ACCOUNT' || !resolvingAppeal.channelId
        const targetLabel = isAccountAppeal
          ? resolvingAppeal.ownerName || resolvingAppeal.ownerEmail
          : resolvingAppeal.channelName || resolvingAppeal.channelId
        return (
        <Dialog open={Boolean(resolvingAppeal)} onOpenChange={(open) => !open && setResolvingAppeal(null)}>
          <DialogContent className="max-w-md bg-[#0B1322] border border-slate-800 text-slate-100 rounded-3xl p-6 shadow-2xl">
            <DialogHeader>
              <div className="h-12 w-12 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 mb-2 mx-auto">
                <Scale className="h-6 w-6" />
              </div>
              <DialogTitle className="text-center text-lg font-bold text-white">
                Respond to Sanction Appeal
              </DialogTitle>
              <DialogDescription className="text-center text-xs text-slate-400 mt-1">
                {isAccountAppeal ? (
                  <>
                    Account: <strong className="text-white">{targetLabel}</strong> ({resolvingAppeal.ownerEmail})
                  </>
                ) : (
                  <>
                    Channel: <strong className="text-white">{targetLabel}</strong> ({resolvingAppeal.channelType || 'group'})
                  </>
                )}
              </DialogDescription>
            </DialogHeader>

            <form onSubmit={handleResolveAppealSubmit} className="space-y-4 my-2 text-xs">
              <div>
                <label className="text-[11px] font-bold text-slate-300 block mb-1.5">Official Decision:</label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setAppealDecision('APPROVE')
                      if (!appealAdminNotes || appealAdminNotes.includes('rejected')) {
                        setAppealAdminNotes(
                          isAccountAppeal
                            ? `Appeal approved after Trust & Safety review. Account for '${targetLabel}' has been reinstated to Active status.`
                            : `Appeal approved after compliance review. ${resolvingAppeal.channelType === 'channel' ? 'Channel' : 'Group'} '${targetLabel}' has been reinstated.`
                        )
                      }
                    }}
                    className={`p-2.5 rounded-xl text-xs font-bold border transition cursor-pointer flex items-center justify-center gap-1.5 ${
                      appealDecision === 'APPROVE'
                        ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>Approve &amp; Reinstate</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAppealDecision('REJECT')
                      if (!appealAdminNotes || appealAdminNotes.includes('approved')) {
                        setAppealAdminNotes(`Appeal rejected after review: repeated policy violations on Mapstar Trust & Safety guidelines.`)
                      }
                    }}
                    className={`p-2.5 rounded-xl text-xs font-bold border transition cursor-pointer flex items-center justify-center gap-1.5 ${
                      appealDecision === 'REJECT'
                        ? 'bg-rose-600 text-white border-rose-500 shadow-sm'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    <XCircle className="h-4 w-4" />
                    <span>Reject Appeal</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-300 block mb-1">
                  Admin Response Note (Visible to {isAccountAppeal ? 'Account Owner' : 'Channel Creator'}):
                </label>
                <textarea
                  rows={4}
                  required
                  value={appealAdminNotes}
                  onChange={(e) => setAppealAdminNotes(e.target.value)}
                  placeholder="Enter explanation or condition for the decision..."
                  className="w-full p-2.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="border-slate-800 text-xs"
                  onClick={() => setResolvingAppeal(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={submittingResolution}
                  className={`text-xs font-bold cursor-pointer ${
                    appealDecision === 'APPROVE'
                      ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                      : 'bg-rose-600 hover:bg-rose-500 text-white'
                  }`}
                >
                  {submittingResolution ? 'Submitting…' : `Submit ${appealDecision === 'APPROVE' ? 'Approval' : 'Rejection'}`}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
        )
      })()}

      {/* Direct Admin Response Dialog (Reply to Appeal without changing status) */}
      {replyingAppeal && (() => {
        const isAccountAppeal = replyingAppeal.appealType === 'ACCOUNT' || !replyingAppeal.channelId
        const targetLabel = isAccountAppeal
          ? replyingAppeal.ownerName || replyingAppeal.ownerEmail
          : replyingAppeal.channelName || replyingAppeal.channelId
        return (
          <Dialog open={Boolean(replyingAppeal)} onOpenChange={(open) => !open && setReplyingAppeal(null)}>
            <DialogContent className="max-w-md bg-[#0B1322] border border-slate-800 text-slate-100 rounded-3xl p-6 shadow-2xl">
              <DialogHeader>
                <div className="h-12 w-12 rounded-2xl bg-sky-500/10 border border-sky-500/30 flex items-center justify-center text-sky-400 mb-2 mx-auto">
                  <MessageSquareReply className="h-6 w-6" />
                </div>
                <DialogTitle className="text-center text-lg font-bold text-white">
                  Send Response to Appellant
                </DialogTitle>
                <DialogDescription className="text-center text-xs text-slate-400 mt-1">
                  Replying to <strong className="text-white">{targetLabel}</strong> · Appeal #{replyingAppeal.appealId}
                </DialogDescription>
              </DialogHeader>

              <form onSubmit={handleRespondAppealSubmit} className="space-y-4 my-2 text-xs">
                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">
                    Message from Admin (Visible to User):
                  </label>
                  <textarea
                    rows={4}
                    required
                    value={appealReplyMessage}
                    onChange={(e) => setAppealReplyMessage(e.target.value)}
                    placeholder="Write your response, request clarification, or explain next steps to the user..."
                    className="w-full p-2.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white placeholder:text-slate-500 focus:border-sky-400 outline-none"
                  />
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="border-slate-800 text-xs"
                    onClick={() => setReplyingAppeal(null)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={submittingReply}
                    className="bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold cursor-pointer"
                  >
                    {submittingReply ? 'Sending…' : 'Send Response to User'}
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
        )
      })()}
      {/* Confirmation Dialog: Clear All Voice Call History */}
      <Dialog open={confirmClearCallsModal} onOpenChange={setConfirmClearCallsModal}>
        <DialogContent className="max-w-md bg-[#0B1322] border border-rose-500/30 text-slate-100 rounded-3xl p-6 shadow-2xl">
          <DialogHeader>
            <div className="h-12 w-12 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400 mb-3 mx-auto">
              <Trash2 className="h-6 w-6" />
            </div>
            <DialogTitle className="text-center text-lg font-bold text-white">
              Clear All Voice Call History?
            </DialogTitle>
            <DialogDescription className="text-center text-xs text-slate-400 mt-1.5 leading-relaxed">
              This will permanently purge all voice call session records, durations, and connection logs from Supabase. Active ringing calls will also be terminated.
            </DialogDescription>
          </DialogHeader>

          <div className="flex items-center justify-end gap-2.5 mt-4">
            <Button
              variant="outline"
              size="sm"
              className="border-slate-800 text-xs"
              onClick={() => setConfirmClearCallsModal(false)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              className="bg-rose-600 hover:bg-rose-500 text-xs font-bold shadow-md shadow-rose-600/30"
              onClick={handleClearAllCalls}
              disabled={clearingCalls}
            >
              {clearingCalls ? 'Clearing...' : 'Yes, Clear Call History'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
