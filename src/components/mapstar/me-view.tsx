'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { GLOBAL_REFRESH_EVENT } from '@/components/mapstar/invisible-auto-refresh'
import { createPortal } from 'react-dom'
import {
  User,
  Shield,
  ShieldCheck,
  CheckCircle2,
  Building,
  Plus,
  LogOut,
  Mail,
  Phone,
  Clock,
  Send,
  Loader2,
  LogIn,
  BadgeCheck,
  Sparkles,
  LifeBuoy,
  AlertTriangle,
  X,
  Scale,
  ShieldAlert,
  RefreshCw,
  Car,
  Handshake,
  Star,
  Trash2,
  CreditCard,
  Receipt,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { toast } from 'sonner'
import { AuthedUser } from '@/components/mapstar/login-signup-dialog'
import { formatNaira } from '@/lib/mock-data'
import { LISTING_CATEGORIES, MARKETPLACE_CATEGORIES } from '@/lib/categories'
import AccountAppealPortal, { AppealResponsesList, AppealRecord } from '@/components/mapstar/account-appeal-portal'
import WalletDashboard from '@/components/mapstar/wallet-dashboard'
import IntegrityScoreCard from '@/components/mapstar/integrity-score-card'

interface MeViewProps {
  user: AuthedUser | null
  onOpenAuth: (mode?: 'login' | 'signup') => void
  onLogout: () => void
  onOpenListProperty?: () => void
  onUserUpdated?: (updatedUser: AuthedUser) => void
  onOpenListingDetail?: (listingId: string) => void
  onOpenSettings?: () => void
}

function paymentStatusLabel(status: string): string {
  switch (status) {
    case 'HELD':
      return 'Paid · held in escrow'
    case 'RELEASED':
      return 'Released to seller'
    case 'REFUNDING':
      return 'Refund processing'
    case 'REFUNDED':
      return 'Refunded'
    case 'FAILED':
      return 'Payment failed'
    default:
      return 'Payment pending'
  }
}

function paymentBadgeClass(status: string): string {
  switch (status) {
    case 'HELD':
      return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
    case 'RELEASED':
      return 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
    case 'REFUNDED':
      return 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
    case 'FAILED':
      return 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
    default:
      return 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
  }
}

function dealStatusLabel(status: string): string {
  switch (status) {
    case 'INITIATED':
      return 'Initiated'
    case 'INSPECTION_SCHEDULED':
      return 'Inspection scheduled'
    case 'INSPECTION_COMPLETED':
      return 'Inspection completed'
    case 'DEAL_COMPLETED':
    case 'COMPLETED':
      return 'Completed'
    case 'CANCELLED':
      return 'Cancelled'
    default:
      return status
  }
}

function formatReceiptDate(value: unknown): string {
  if (!value) return '—'
  const date = new Date(String(value))
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString()
}

export default function MeView({
  user,
  onOpenAuth,
  onLogout,
  onUserUpdated,
  onOpenListingDetail,
  onOpenSettings,
}: MeViewProps) {
  // 1. Help & Support state (Simplified & effective, embedded under Me)
  const [showComplaintForm, setShowComplaintForm] = useState(false)
  const [complaintCategory, setComplaintCategory] = useState('')
  const [otherCategory, setOtherCategory] = useState('')
  const [complaintSubject, setComplaintSubject] = useState('')
  const [complaintLodge, setComplaintLodge] = useState('')
  const [complaintDetails, setComplaintDetails] = useState('')
  const [submittingComplaint, setSubmittingComplaint] = useState(false)
  const [userTickets, setUserTickets] = useState<any[]>([])

  // 3. Apply to List state (for users who aren't approved to list)
  const [listingModalOpen, setListingModalOpen] = useState(false)
  const [listingRole] = useState<'AGENT'>('AGENT')
  const [businessName, setBusinessName] = useState('')
  const [propertyAddress, setPropertyAddress] = useState('')
  const [listingNotes, setListingNotes] = useState('')
  const [applyCategories, setApplyCategories] = useState<string[]>(['REAL_ESTATE'])
  const [submittingListing, setSubmittingListing] = useState(false)

  const [myApplications, setMyApplications] = useState<any[]>([])
  const [myAppeals, setMyAppeals] = useState<AppealRecord[]>([])
  const [loadingAppeals, setLoadingAppeals] = useState(false)
  const [myListings, setMyListings] = useState<any[]>([])
  const [myListingsSheetOpen, setMyListingsSheetOpen] = useState(false)
  const [myDeals, setMyDeals] = useState<any[]>([])
  const [receiptDeal, setReceiptDeal] = useState<any | null>(null)
  const [startingPaymentDealId, setStartingPaymentDealId] = useState<string | null>(null)
  const [delistingId, setDelistingId] = useState<string | null>(null)
  const [reviewModalDeal, setReviewModalDeal] = useState<any | null>(null)
  const [reviewRating, setReviewRating] = useState(5)
  const [reviewComment, setReviewComment] = useState('')
  const [submittingReview, setSubmittingReview] = useState(false)
  const [phoneVisibility, setPhoneVisibility] = useState<'EVERYONE' | 'REGISTERED' | 'CONNECTIONS' | 'PRIVATE'>('PRIVATE')
  const [savingPhonePrivacy, setSavingPhonePrivacy] = useState(false)
  const [starCredits, setStarCredits] = useState(0)
  const [starCreditsCost, setStarCreditsCost] = useState(500)
  const [redeemingId, setRedeemingId] = useState<string | null>(null)
  const [renewingId, setRenewingId] = useState<string | null>(null)
  const [renewingAll, setRenewingAll] = useState(false)
  const [kycStatus, setKycStatus] = useState<{
    configured: boolean
    verified: boolean
    status: string | null
  } | null>(null)
  const [startingKyc, setStartingKyc] = useState(false)

  const fetchMyAppeals = useCallback(async () => {
    setLoadingAppeals(true)
    try {
      const res = await fetch('/api/chat?action=my-appeals', { cache: 'no-store' })
      if (res.ok) {
        const data = await res.json()
        setMyAppeals(data.appeals || [])
        if (data.accountStatus && user && data.accountStatus !== user.status && onUserUpdated) {
          onUserUpdated({
            ...user,
            status: data.accountStatus,
            suspensionReason: data.suspensionReason || null,
          })
        }
      }
    } catch {} finally {
      setLoadingAppeals(false)
    }
  }, [user?.id, user?.status, onUserUpdated])

  const fetchTickets = useCallback(async () => {
    try {
      const res = await fetch('/api/support')
      if (res.ok) {
        const data = await res.json()
        setUserTickets(data.tickets || [])
      }
    } catch {}
  }, [])

  const myListingsFetchedAtRef = useRef(0)

  const fetchMyListings = useCallback(async () => {
    myListingsFetchedAtRef.current = Date.now()
    try {
      const res = await fetch('/api/listings?mine=true', { cache: 'no-store' })
      if (res.ok) {
        const data = await res.json()
        setMyListings(data.listings || [])
      }
    } catch {}
  }, [])

  const fetchMyDeals = useCallback(async () => {
    try {
      const res = await fetch('/api/deals', { cache: 'no-store' })
      if (res.ok) {
        const data = await res.json()
        const deals = data.deals || []
        setMyDeals(deals)
        return deals as any[]
      }
    } catch {}
    return null
  }, [])

  const fetchPhonePrivacy = useCallback(async () => {
    try {
      const res = await fetch('/api/privacy/phone')
      if (res.ok) {
        const data = await res.json()
        if (data?.visibility) setPhoneVisibility(data.visibility)
      }
    } catch {}
  }, [])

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

  const fetchKycStatus = useCallback(async (): Promise<boolean> => {
    try {
      const res = await fetch('/api/kyc/status', { cache: 'no-store' })
      if (!res.ok) return false
      const data = await res.json()
      setKycStatus({
        configured: Boolean(data.configured),
        verified: Boolean(data.verified),
        status: data.session?.status || null,
      })
      return Boolean(data.verified)
    } catch {
      return false
    }
  }, [])

  useEffect(() => {
    if (user) {
      // Critical profile data first; secondary panels (tickets, appeals,
      // applications, privacy, KYC) load during idle time so the profile
      // paints immediately — important on slower APK WebViews.
      fetchMyListings()
      fetchMyDeals()
      const w = window as any
      const defer = (cb: () => void) => {
        if (typeof w.requestIdleCallback === 'function') {
          w.requestIdleCallback(cb, { timeout: 1500 })
        } else {
          window.setTimeout(cb, 300)
        }
      }
      defer(() => {
        fetchMyApplications()
        fetchTickets()
        fetchMyAppeals()
        fetchPhonePrivacy()
        fetchKycStatus()
      })
    }
  }, [user?.id, fetchTickets, fetchMyAppeals, fetchMyListings, fetchMyDeals, fetchPhonePrivacy, fetchKycStatus])

  // Actively track the agent's listings while Me is open: refetch when the
  // app regains focus/visibility, immediately when a listing is created or
  // delisted anywhere in the app ('mapstar:listings-changed'), and every
  // 30s as a backstop (e.g. admin moderation or status changes from deals).
  useEffect(() => {
    if (!user) return
    const refresh = () => {
      if (Date.now() - myListingsFetchedAtRef.current < 5000) return
      fetchMyListings()
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    const onChanged = () => fetchMyListings()
    let globalInFlight = false
    const onGlobalRefresh = async () => {
      if (document.visibilityState !== 'visible' || globalInFlight) return
      globalInFlight = true
      try {
        await Promise.allSettled([fetchMyListings(), fetchMyDeals()])
      } finally {
        globalInFlight = false
      }
    }
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('mapstar:listings-changed', onChanged)
    window.addEventListener(GLOBAL_REFRESH_EVENT, onGlobalRefresh)
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') refresh()
    }, 30000)
    return () => {
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('mapstar:listings-changed', onChanged)
      window.removeEventListener(GLOBAL_REFRESH_EVENT, onGlobalRefresh)
      clearInterval(t)
    }
  }, [user?.id, fetchMyListings, fetchMyDeals])

  // Keep the local user object in sync once Didit confirms the identity.
  useEffect(() => {
    if (
      kycStatus?.verified &&
      user &&
      !user.ninVerified &&
      !user.bvnVerified &&
      onUserUpdated
    ) {
      onUserUpdated({ ...user, ninVerified: true })
    }
  }, [kycStatus?.verified, user, onUserUpdated])

  // After returning from the Didit hosted flow, poll briefly while the webhook
  // / reconciliation settles, then strip the one-shot query param.
  useEffect(() => {
    if (typeof window === 'undefined') return
    const url = new URL(window.location.href)
    if (url.searchParams.get('verification') !== 'return') return
    url.searchParams.delete('verification')
    window.history.replaceState({}, '', url.pathname + url.search + url.hash)
    if (!user) return

    let cancelled = false
    let attempts = 0
    const poll = async () => {
      attempts += 1
      const verified = await fetchKycStatus()
      if (cancelled || verified || attempts >= 5) return
      window.setTimeout(poll, 2500)
    }
    poll()
    return () => {
      cancelled = true
    }
  }, [user?.id, fetchKycStatus])

  // After returning from Flutterwave hosted checkout, poll My Deals briefly
  // while callback/webhook reconciliation settles, then strip the one-shot
  // query param so the result is not re-polled on refresh.
  useEffect(() => {
    if (typeof window === 'undefined') return
    const url = new URL(window.location.href)
    if (url.searchParams.get('payment') !== 'return') return
    url.searchParams.delete('payment')
    window.history.replaceState({}, '', url.pathname + url.search + url.hash)
    if (!user) return

    let cancelled = false
    let attempts = 0
    const poll = async () => {
      attempts += 1
      const deals = await fetchMyDeals()
      if (cancelled) return
      const hasPending = Boolean(
        deals?.some(
          (deal: any) =>
            Array.isArray(deal.payments) &&
            deal.payments.some((p: any) => p.status === 'PENDING')
        )
      )
      if (!hasPending || attempts >= 6) return
      window.setTimeout(poll, 2500)
    }
    poll()
    return () => {
      cancelled = true
    }
  }, [user?.id, fetchMyDeals])

  async function handleStartPayment(deal: any) {
    if (startingPaymentDealId) return
    setStartingPaymentDealId(deal.id)
    try {
      const res = await fetch('/api/payments/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dealId: deal.id }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok && typeof data.checkoutUrl === 'string') {
        try {
          const url = new URL(data.checkoutUrl)
          if (url.protocol !== 'https:') throw new Error('Invalid protocol')
          window.location.assign(url.toString())
          return
        } catch {
          toast.error('Received an invalid checkout link. Please try again.')
          return
        }
      }
      toast.error(data.error || 'Could not start online payment')
    } catch {
      toast.error('Network error while starting payment')
    } finally {
      setStartingPaymentDealId(null)
    }
  }

  async function handleStartKyc() {
    if (startingKyc) return
    setStartingKyc(true)
    try {
      const res = await fetch('/api/kyc/start', { method: 'POST' })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data.url) {
        window.location.href = data.url as string
        return
      }
      toast.error(data.error || 'Could not start identity verification.')
    } catch {
      toast.error('Network error starting identity verification.')
    } finally {
      setStartingKyc(false)
    }
  }

  async function handleRenewListing(listingId?: string) {
    if (listingId) {
      setRenewingId(listingId)
    } else {
      setRenewingAll(true)
    }
    try {
      const res = await fetch('/api/listings/renew', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(listingId ? { listingId } : { all: true }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data.ok) {
        toast.success(data.message || 'Listing renewed!')
        const ts = data.lastRenewedAt || new Date().toISOString()
        setMyListings((prev) =>
          prev.map((l) => (!listingId || l.id === listingId ? { ...l, lastRenewedAt: ts } : l))
        )
      } else {
        toast.error(data.error || 'Could not renew listing')
      }
    } catch {
      toast.error('Network error while renewing listing')
    } finally {
      setRenewingId(null)
      setRenewingAll(false)
    }
  }

  async function handleRedeemPremium(listingId: string) {
    setRedeemingId(listingId)
    try {
      const res = await fetch('/api/wallets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'redeem_premium', listingId }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data.ok) {
        toast.success(data.message || 'Upgraded to Premium Listing!')
        if (typeof data.starCredits === 'number') setStarCredits(data.starCredits)
        setMyListings((prev) => prev.map((l) => (l.id === listingId ? { ...l, featured: true } : l)))
      } else {
        toast.error(data.error || 'Could not redeem Star Credits')
      }
    } catch {
      toast.error('Network error while redeeming Star Credits')
    } finally {
      setRedeemingId(null)
    }
  }

  async function handleDelist(listingId: string) {
    setDelistingId(listingId)
    try {
      const res = await fetch(`/api/listings?listingId=${encodeURIComponent(listingId)}`, {
        method: 'DELETE',
      })
      if (res.ok) {
        toast.success('Listing removed')
        setMyListings((prev) => prev.filter((item) => item.id !== listingId))
      } else {
        const data = await res.json().catch(() => ({}))
        toast.error(data.error || 'Failed to remove listing')
      }
    } catch {
      toast.error('Network error while removing listing')
    } finally {
      setDelistingId(null)
    }
  }

  async function handleSubmitReview(e: React.FormEvent) {
    e.preventDefault()
    if (!reviewModalDeal) return
    setSubmittingReview(true)
    try {
      const res = await fetch('/api/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dealId: reviewModalDeal.id,
          rating: reviewRating,
          comment: reviewComment.trim(),
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok) {
        toast.success('Verified review submitted!')
        setReviewModalDeal(null)
        setReviewRating(5)
        setReviewComment('')
        fetchMyDeals()
      } else {
        toast.error(data.error || 'Failed to submit review')
      }
    } catch {
      toast.error('Network error while submitting review')
    } finally {
      setSubmittingReview(false)
    }
  }

  async function fetchMyApplications() {
    try {
      const res = await fetch('/api/verification')
      if (res.ok) {
        const data = await res.json()
        setMyApplications(data.applications || [])
        // If user status in DB has been verified, update client user state immediately
        if (data.userStatus && onUserUpdated && user) {
          if (
            (data.userStatus.ninVerified && !user.ninVerified) ||
            (data.userStatus.bvnVerified && !user.bvnVerified) ||
            (data.userStatus.role && data.userStatus.role !== user.role)
          ) {
            onUserUpdated({
              ...user,
              ninVerified: !!data.userStatus.ninVerified,
              bvnVerified: !!data.userStatus.bvnVerified,
              role: data.userStatus.role || user.role,
            })
          }
        }
      }
    } catch {}
  }

  async function handleComplaintSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!complaintCategory) {
      toast.error('Please select a complaint category.')
      return
    }
    const finalCategory =
      complaintCategory === 'OTHER'
        ? otherCategory.trim() || 'Other Issue'
        : complaintCategory

    if (!complaintSubject.trim() || !complaintDetails.trim()) {
      toast.error('Please provide a subject and details for your complaint.')
      return
    }

    setSubmittingComplaint(true)
    try {
      const res = await fetch('/api/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: finalCategory,
          subject: complaintSubject.trim(),
          description: complaintDetails.trim(),
          lodgeName: complaintLodge.trim() || undefined,
        }),
      })

      const data = await res.json()
      if (res.ok && data.success) {
        toast.success('Complaint submitted! Our dispute officers will investigate promptly.')
        setShowComplaintForm(false)
        setComplaintCategory('')
        setOtherCategory('')
        setComplaintSubject('')
        setComplaintLodge('')
        setComplaintDetails('')
        fetchTickets()
      } else {
        toast.error(data.error || 'Failed to submit complaint.')
      }
    } catch {
      toast.error('Network error submitting complaint.')
    } finally {
      setSubmittingComplaint(false)
    }
  }

  async function handleApplyListing(e: React.FormEvent) {
    e.preventDefault()
    if (!propertyAddress.trim()) {
      toast.error('Please provide a business or office address.')
      return
    }
    if (applyCategories.length === 0) {
      toast.error('Please select at least one category you intend to list in.')
      return
    }

    setSubmittingListing(true)
    try {
      const res = await fetch('/api/verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: listingRole,
          categories: applyCategories,
          businessName: businessName.trim() || undefined,
          propertyOrOfficeAddress: propertyAddress.trim(),
          notes: listingNotes.trim() || undefined,
        }),
      })

      const data = await res.json()
      if (res.ok && data.success) {
        toast.success(
          data.message ||
            'Application submitted! Mapstar administrators will review and grant listing access.'
        )
        setListingModalOpen(false)
        setBusinessName('')
        setPropertyAddress('')
        setListingNotes('')
        setApplyCategories(['REAL_ESTATE'])
        fetchMyApplications()
      } else {
        toast.error(data.error || 'Failed to submit listing application.')
      }
    } catch {
      toast.error('Network error submitting application. Please try again.')
    } finally {
      setSubmittingListing(false)
    }
  }

  if (!user) {
    return (
      <div className="flex-1 flex items-center justify-center p-6 bg-[#F8FAFC] dark:bg-[#080F1C]">
        <div className="auth-card max-w-md w-full bg-white dark:bg-[#0B1322] rounded-3xl p-8 text-center">
          <div className="mx-auto h-16 w-16 rounded-2xl bg-gradient-to-br from-[#FCF6E2] to-[#F3E2AC] dark:from-[#16233A]/80 dark:to-[#1B2B45] border border-[#E4C35A]/70 dark:border-[#C9A227]/30 flex items-center justify-center mb-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]">
            <User className="h-8 w-8 text-[#3B6FE0] dark:text-[#7FA8FF]" />
          </div>

          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            Log in to view your profile
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-2 mb-6 leading-relaxed">
            Access your saved listings, applications, and verified agreements.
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

  const roleLabel =
    user.role === 'ADMIN'
      ? 'Administrator'
      : user.agentApprovalStatus === 'APPROVED' || user.role === 'AGENT'
      ? 'Verified Seller'
      : 'Member'

  // Listing privileges: applied-and-approved accounts only (mirrors the
  // Post Listing button gate in page.tsx and the listings API rule).
  const canPostListings =
    (!user.status || user.status === 'ACTIVE') &&
    (user.role === 'ADMIN' ||
      user.agentApprovalStatus === 'APPROVED' ||
      ((user as any).approvedCategories?.length ?? 0) > 0)

  // Anyone approved to list in at least one category gets the floating
  // My Listings button — the same factor gating the Post Listing button
  // (per-category approvals from /api/auth/me, legacy grants expanded
  // server-side). Existing sellers with listings always see it too.
  const canAccessMyListings =
    (!user.status || user.status === 'ACTIVE') &&
    (user.role === 'ADMIN' ||
      user.agentApprovalStatus === 'APPROVED' ||
      ((user as any).approvedCategories?.length ?? 0) > 0 ||
      myListings.length > 0)
  // Integrity score is a sellers-only feature (like wallet/Post/My Listings):
  // shown only to approved sellers, not merely anyone with listings.
  const isApprovedSeller =
    (!user.status || user.status === 'ACTIVE') &&
    (user.role === 'ADMIN' ||
      user.agentApprovalStatus === 'APPROVED' ||
      ((user as any).approvedCategories?.length ?? 0) > 0)
  const isIdentityVerified = Boolean(user.ninVerified || user.bvnVerified)
  const kycInProgress = Boolean(
    kycStatus?.status &&
      !['Approved', 'Declined', 'Expired', 'Kyc Expired'].includes(kycStatus.status)
  )

  const isAgentOrAdmin =
    user.role === 'ADMIN' || user.agentApprovalStatus === 'APPROVED' || user.role === 'AGENT'

  function renderMyListingItem(item: any) {
    return (
      <div
        key={item.id}
        className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 space-y-2.5"
      >
        <button
          type="button"
          onClick={() => {
            setMyListingsSheetOpen(false)
            onOpenListingDetail?.(item.id)
          }}
          title="View listing"
          className="block w-full text-left cursor-pointer"
        >
          <div className="flex items-start gap-1.5">
            {item.category === 'CARS' ? (
              <Car className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <Building className="h-3.5 w-3.5 text-[#3B6FE0] shrink-0 mt-0.5" />
            )}
            <p className="text-[13px] leading-snug font-semibold text-slate-900 dark:text-white break-words">
              {item.title}
            </p>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 break-words">
            {item.city}{item.state ? `, ${item.state}` : ''} · ₦{Number(item.price || item.annualRent || 0).toLocaleString()}
          </p>
          {item.lastRenewedAt && (
            <p className="text-[10px] text-emerald-700 dark:text-emerald-400 mt-0.5 break-words">
              Last renewed: {new Date(item.lastRenewedAt).toLocaleString('en-NG', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
            </p>
          )}
        </button>
        <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-200/70 dark:border-slate-800 pt-2.5">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={renewingId === item.id || renewingAll}
            onClick={() => handleRenewListing(item.id)}
            title="Confirm availability and improve visibility"
            className="h-8 px-2.5 text-[11px] text-[#2A54BF] border-[#DCE7F7] hover:bg-[#EAF0FE] dark:text-[#7FA8FF] dark:border-[#223250] rounded-xl cursor-pointer"
          >
            {renewingId === item.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Renew'}
          </Button>
          {item.featured ? (
            <Badge className="bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 text-[10px]">
              ★ Premium
            </Badge>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={redeemingId === item.id || starCredits < starCreditsCost}
              onClick={() => handleRedeemPremium(item.id)}
              title={`Redeem ${starCreditsCost} Star Credits for Premium Listing`}
              className="h-8 px-2.5 text-[11px] text-amber-700 border-amber-300 hover:bg-amber-50 dark:text-amber-300 dark:border-amber-800/60 rounded-xl cursor-pointer"
            >
              {redeemingId === item.id ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <>
                  <Sparkles className="h-3 w-3 mr-1" /> Boost ({starCreditsCost} pts)
                </>
              )}
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={delistingId === item.id}
            onClick={() => handleDelist(item.id)}
            className="h-8 px-2.5 text-[11px] text-rose-600 border-rose-200 hover:bg-rose-50 dark:border-rose-900/60 dark:hover:bg-rose-950/30 rounded-xl shrink-0"
          >
            {delistingId === item.id ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <>
                <Trash2 className="h-3.5 w-3.5 mr-1" /> Delist
              </>
            )}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-8 bg-[#F8FAFC] dark:bg-[#080F1C]">
      <div className="max-w-2xl mx-auto space-y-6">
        {/* Account Sanction Appeal Portal (Shown prominently if account is BANNED or SUSPENDED) */}
        {(user.status === 'BANNED' || user.status === 'SUSPENDED') && (
          <div className="bg-white dark:bg-[#0B1322] border-2 border-rose-300 dark:border-rose-800/70 rounded-3xl p-5 sm:p-6 shadow-xl">
            <div className="flex items-center gap-2 mb-3">
              <ShieldAlert className="h-5 w-5 text-rose-600 dark:text-rose-400" />
              <h2 className="text-base font-extrabold text-rose-800 dark:text-rose-300">
                Account Sanction &amp; Appeal Center
              </h2>
            </div>
            <AccountAppealPortal
              sanctionedUser={{
                id: user.id,
                email: user.email,
                fullName: user.fullName,
                phone: user.phone,
                status: user.status,
                suspensionReason: user.suspensionReason,
              }}
              onReinstated={async () => {
                try {
                  const res = await fetch('/api/auth/me', { cache: 'no-store' })
                  const d = await res.json()
                  if (d.user && onUserUpdated) onUserUpdated(d.user)
                } catch {}
                fetchMyAppeals()
              }}
            />
          </div>
        )}

        {/* Merged Profile & Wallet Card (or compact Profile Card for Members) */}
        {canAccessMyListings ? (
          <WalletDashboard
            scope={user.role === 'ADMIN' ? 'super' : 'user'}
            title={user.role === 'ADMIN' ? 'Star Wallet Balance' : 'Total Wallet Balance'}
            onAddBankDetails={() => onOpenSettings?.()}
            onWalletLoaded={({ starCredits: sc, starCreditsPerPremiumListing: cost }) => {
              setStarCredits(sc)
              setStarCreditsCost(cost)
            }}
            headerSlot={
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <div className="h-11 w-11 rounded-xl text-base bg-gradient-to-br from-[#3B6FE0] via-[#2A54BF] to-[#1E3355] flex items-center justify-center text-white font-bold shadow-md shadow-[#3B6FE0]/25 ring-2 ring-[#C9A227]/50 ring-offset-2 ring-offset-white dark:ring-offset-[#0B1322] border border-[#E4C35A]/40 shrink-0">
                    {(user.fullName || user.email || '?').charAt(0).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white truncate">
                        {user.fullName || 'Mapstar User'}
                      </h1>
                      <Badge className="bg-amber-50 dark:bg-[#16233A]/80 text-[#3B6FE0] dark:text-[#7FA8FF] border-amber-200 dark:border-[#223250]/60 font-semibold text-[10px]">
                        {roleLabel}
                      </Badge>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1.5 truncate">
                        <Mail className="h-3 w-3 text-slate-400 shrink-0" />
                        <span className="truncate">{user.email}</span>
                      </span>
                      {user.phone && (
                        <span className="inline-flex items-center gap-1.5">
                          <Phone className="h-3 w-3 text-slate-400 shrink-0" />
                          <span>{user.phone}</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                {isApprovedSeller && <IntegrityScoreCard userId={user.id} compact />}
              </div>
            }
          />
        ) : (
          <div className="relative overflow-hidden bg-white dark:bg-[#0B1322] border border-slate-200 dark:border-slate-800 border-l-[4px] border-l-[#D4AF37] rounded-3xl shadow-xl p-5 sm:p-6">
            <span className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#C9A227]/80 to-transparent" />
            <div className="flex items-center gap-3.5">
              <div className="h-12 w-12 rounded-xl text-lg bg-gradient-to-br from-[#3B6FE0] via-[#2A54BF] to-[#1E3355] flex items-center justify-center text-white font-bold shadow-lg shadow-[#3B6FE0]/25 ring-2 ring-[#C9A227]/50 ring-offset-2 ring-offset-white dark:ring-offset-[#0B1322] border border-[#E4C35A]/40 shrink-0">
                {(user.fullName || user.email || '?').charAt(0).toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white truncate">
                    {user.fullName || 'Mapstar User'}
                  </h1>
                  <Badge className="bg-amber-50 dark:bg-[#16233A]/80 text-[#3B6FE0] dark:text-[#7FA8FF] border-amber-200 dark:border-[#223250]/60 font-semibold text-[10px]">
                    {roleLabel}
                  </Badge>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-600 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1.5 truncate">
                    <Mail className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <span className="truncate">{user.email}</span>
                  </span>
                  {user.phone && (
                    <span className="inline-flex items-center gap-1.5">
                      <Phone className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      <span>{user.phone}</span>
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Identity Verification (Didit KYC) */}
        {!isIdentityVerified && (
          <div className="bg-white dark:bg-[#0B1322] border border-slate-200 dark:border-slate-800 rounded-3xl p-5 sm:p-6 shadow-sm">
            <div className="flex items-start gap-3">
              <div className="h-10 w-10 rounded-xl bg-[#EEF4FF] dark:bg-[#16233A] flex items-center justify-center shrink-0">
                <ShieldCheck className="h-5 w-5 text-[#3B6FE0] dark:text-[#7FA8FF]" />
              </div>
              <div className="flex-1 min-w-0">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Verify your identity
                </h2>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Complete a quick ID and selfie check powered by Didit to earn your
                  Verified badge and unlock verified member privileges.
                </p>
                {kycInProgress && (
                  <p className="mt-2 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                    {kycStatus?.status === 'In Review'
                      ? 'Your verification is in review. This page updates once a decision is made.'
                      : 'Your verification is started but not finished. Continue to complete it.'}
                  </p>
                )}
                {kycStatus?.status === 'Declined' && (
                  <p className="mt-2 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                    Your previous verification attempt was declined. You can try again.
                  </p>
                )}
                {kycStatus && !kycStatus.configured ? (
                  <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                    Identity verification is not configured on this server yet.
                  </p>
                ) : (
                  <Button
                    type="button"
                    onClick={handleStartKyc}
                    disabled={startingKyc || !kycStatus?.configured}
                    className="mt-3 h-9 bg-[#3B6FE0] hover:bg-[#2A54BF] dark:bg-[#2E5CCB] dark:hover:bg-[#4B7BE5] text-white text-xs font-semibold cursor-pointer"
                  >
                    {startingKyc ? (
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    ) : (
                      <ShieldCheck className="h-4 w-4 mr-2" />
                    )}
                    {kycInProgress ? 'Continue verification' : 'Verify with Didit'}
                  </Button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* My Sanction Appeals & Admin Responses (for any past/active Account or Group/Channel appeals) */}
        {myAppeals.length > 0 && user.status !== 'BANNED' && user.status !== 'SUSPENDED' && (
          <div className="bg-white dark:bg-[#0B1322] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-sm space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800/80 pb-3">
              <div className="flex items-center gap-2">
                <Scale className="h-4 w-4 text-[#3B6FE0] dark:text-[#7FA8FF]" />
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  My Sanction Appeals &amp; Admin Responses ({myAppeals.length})
                </h2>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={fetchMyAppeals}
                disabled={loadingAppeals}
                className="h-7 px-2 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 mr-1 ${loadingAppeals ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
            </div>

            <div className="space-y-3">
              {myAppeals.map((appeal) => {
                const isPending = (appeal.status || 'PENDING') === 'PENDING'
                const isApproved = appeal.status === 'APPROVED'
                return (
                  <div
                    key={appeal.appealId}
                    className="rounded-2xl bg-[#F6F9FF] dark:bg-[#0B1220] border border-[#DCE7F7] dark:border-[#223250] p-3.5 space-y-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-[#0F1B2D] dark:text-[#EAF2FF]">
                          {appeal.appealType === 'ACCOUNT'
                            ? 'Personal Account Appeal'
                            : `${appeal.channelType === 'channel' ? 'Channel' : 'Group'}: ${appeal.channelName || appeal.channelId}`}
                        </span>
                        <span className="font-mono text-[10px] text-slate-500">#{appeal.appealId}</span>
                      </div>
                      <Badge
                        className={`text-[10px] font-bold ${
                          isPending
                            ? 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300'
                            : isApproved
                            ? 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300'
                        }`}
                      >
                        {isPending ? 'Pending Review' : isApproved ? 'Approved' : 'Rejected'}
                      </Badge>
                    </div>
                    <div className="text-[11px] text-slate-700 dark:text-slate-300 bg-white dark:bg-[#101A2B] border border-slate-200/80 dark:border-slate-800 rounded-xl p-2.5 italic">
                      &ldquo;{appeal.explanation}&rdquo;
                    </div>
                    <AppealResponsesList appeal={appeal} />
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* Help & Support (Simplified, very effective, embedded under Me) */}
        <div className="bg-white dark:bg-[#0B1322] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800/80 pb-3">
            <div className="flex items-center gap-2">
              <LifeBuoy className="h-4 w-4 text-[#3B6FE0] dark:text-[#7FA8FF]" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Help & Dispute Support
              </h2>
            </div>
            <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" /> Support Active
            </span>
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Need assistance with a listing, transaction dispute, or seller conduct? Contact our dispute team directly or submit a formal ticket below.
          </p>

          {/* Quick Contact Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <a
              href="tel:+2348123456789"
              className="flex items-center justify-center gap-2 h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-900 transition"
            >
              <Phone className="h-3.5 w-3.5 text-[#3B6FE0] dark:text-[#7FA8FF]" />
              <span>Call Helpline: 0812-345-6789</span>
            </a>
            <a
              href="mailto:support@mapstar.ng"
              className="flex items-center justify-center gap-2 h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-900 transition"
            >
              <Mail className="h-3.5 w-3.5 text-[#3B6FE0] dark:text-[#7FA8FF]" />
              <span>Email: support@mapstar.ng</span>
            </a>
          </div>

          {/* Submit a Complaint Toggle / Form */}
          {!showComplaintForm ? (
            <Button
              type="button"
              onClick={() => setShowComplaintForm(true)}
              className="w-full h-10 rounded-2xl bg-[#3B6FE0] dark:bg-[#2E5CCB] hover:bg-[#2A54BF] dark:hover:bg-[#4B7BE5] text-white text-xs font-bold shadow-sm cursor-pointer"
            >
              <AlertTriangle className="h-3.5 w-3.5 mr-2" />
              Submit a Complaint / Report an Issue
            </Button>
          ) : (
            <div className="rounded-2xl border border-amber-200 dark:border-[#223250] bg-amber-50/40 dark:bg-[#101A2B]/60 p-4 space-y-3 animate-in fade-in duration-200">
              <div className="flex items-center justify-between border-b border-amber-200/60 dark:border-[#223250]/80 pb-2">
                <span className="text-xs font-bold text-amber-950 dark:text-amber-100 flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                  File Formal Complaint
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setShowComplaintForm(false)
                    setOtherCategory('')
                  }}
                  className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-1 rounded-md"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleComplaintSubmit} className="space-y-3">
                {/* 1. Complaint Category Dropdown */}
                <div>
                  <label className="text-[11px] font-bold text-slate-800 dark:text-slate-200 block mb-1">
                    Complaint Category *
                  </label>
                  <select
                    value={complaintCategory}
                    onChange={(e) => setComplaintCategory(e.target.value)}
                    className="w-full h-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#3B6FE0] dark:focus:border-[#2E5CCB] cursor-pointer"
                    required
                  >
                    <option value="">-- Select a Category --</option>
                    <option value="Unfair / Excess Fees">🚨 Unfair / Excess Fees</option>
                    <option value="Fake Listing / Scam / Misleading Item">⚠️ Fake Listing / Scam / Misleading Item</option>
                    <option value="Item / Service Not as Described">📦 Item / Service Not as Described</option>
                    <option value="Payment / Deposit / Refund Dispute">⚖️ Payment / Deposit / Refund Dispute</option>
                    <option value="Seller Harassment / Misconduct">🛡️ Seller Harassment / Misconduct</option>
                    <option value="App Support & Account Help">💬 App Support & Account Help</option>
                    <option value="OTHER">📝 Other (Please specify)</option>
                  </select>
                </div>

                {/* If OTHER is selected, show specify input */}
                {complaintCategory === 'OTHER' && (
                  <div className="animate-in fade-in duration-150">
                    <label className="text-[11px] font-bold text-slate-800 dark:text-slate-200 block mb-1">
                      Specify Category *
                    </label>
                    <Input
                      value={otherCategory}
                      onChange={(e) => setOtherCategory(e.target.value)}
                      placeholder="e.g. Broken gate, noise dispute, unauthorized lock..."
                      className="h-9 text-xs rounded-xl bg-white dark:bg-[#0B1220] border-slate-300 dark:border-slate-700"
                      required
                    />
                  </div>
                )}

                {/* Listing / Item Name (Optional) */}
                <div>
                  <label className="text-[11px] font-bold text-slate-800 dark:text-slate-200 block mb-1">
                    Listing / Item Name (Optional)
                  </label>
                  <Input
                    value={complaintLodge}
                    onChange={(e) => setComplaintLodge(e.target.value)}
                    placeholder="e.g. iPhone 15 Pro or 2-bedroom flat"
                    className="h-9 text-xs rounded-xl bg-white dark:bg-[#0B1220] border-slate-300 dark:border-slate-700"
                  />
                </div>

                {/* Subject / Summary */}
                <div>
                  <label className="text-[11px] font-bold text-slate-800 dark:text-slate-200 block mb-1">
                    Subject / Short Summary *
                  </label>
                  <Input
                    value={complaintSubject}
                    onChange={(e) => setComplaintSubject(e.target.value)}
                    placeholder="e.g. Seller requested payment outside the app"
                    className="h-9 text-xs rounded-xl bg-white dark:bg-[#0B1220] border-slate-300 dark:border-slate-700"
                    required
                  />
                </div>

                {/* Detailed Description */}
                <div>
                  <label className="text-[11px] font-bold text-slate-800 dark:text-slate-200 block mb-1">
                    Complaint Details *
                  </label>
                  <Textarea
                    value={complaintDetails}
                    onChange={(e) => setComplaintDetails(e.target.value)}
                    placeholder="Describe what occurred, dates, and names of individuals involved..."
                    rows={3}
                    className="text-xs rounded-xl bg-white dark:bg-[#0B1220] border-slate-300 dark:border-slate-700 resize-none"
                    required
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setShowComplaintForm(false)
                      setOtherCategory('')
                    }}
                    className="h-8 text-xs rounded-xl"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={submittingComplaint}
                    className="h-8 px-4 text-xs font-bold rounded-xl bg-[#3B6FE0] dark:bg-[#2E5CCB] hover:bg-[#2A54BF] text-white cursor-pointer"
                  >
                    {submittingComplaint ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> Submitting...
                      </>
                    ) : (
                      <>
                        <Send className="h-3.5 w-3.5 mr-1.5" /> Submit Complaint
                      </>
                    )}
                  </Button>
                </div>
              </form>
            </div>
          )}

          {/* User's recent submitted tickets list */}
          {userTickets.length > 0 && (
            <div className="pt-2 space-y-2 border-t border-slate-100 dark:border-slate-800/80">
              <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block">
                My Submitted Dispute Tickets ({userTickets.length})
              </span>
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {userTickets.map((ticket) => (
                  <div
                    key={ticket.ticketId}
                    className="p-2.5 rounded-xl bg-[#F6F9FF] dark:bg-[#0B1220] border border-slate-200 dark:border-slate-800 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-800 dark:text-slate-200 truncate">
                        {ticket.subject}
                      </span>
                      <span
                        className={`text-[9px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider shrink-0 ${
                          ticket.status === 'RESOLVED'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : ticket.status === 'INVESTIGATING'
                            ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                        }`}
                      >
                        {ticket.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-1">
                      {ticket.category}: {ticket.description}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>


        {/* My Deals & Verified Reviews */}
        <div className="bg-white dark:bg-[#0B1322] border border-slate-200 dark:border-slate-800 rounded-3xl p-5 sm:p-6 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Handshake className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              My Deals &amp; Verified Reviews ({myDeals.length})
            </h3>
          </div>
          {myDeals.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No completed or active deals yet. Reviews can only be left after a verified deal.
            </p>
          ) : (
            <div className="space-y-2">
              {myDeals.map((deal) => {
                const isBuyer = deal.buyerId === user?.id
                const payment = Array.isArray(deal.payments) ? deal.payments[0] : null
                const isRealEstate = deal.category === 'REAL_ESTATE'
                const existingReview =
                  deal.review ||
                  (Array.isArray(deal.reviews)
                    ? deal.reviews.find((r: any) => r.authorId === user?.id)
                    : null)
                const alreadyReviewed = Boolean(existingReview)
                const canPay =
                  isBuyer &&
                  isRealEstate &&
                  deal.status !== 'CANCELLED' &&
                  deal.status !== 'DEAL_COMPLETED' &&
                  deal.status !== 'COMPLETED' &&
                  (!payment || payment.status === 'PENDING' || payment.status === 'FAILED')
                const showReceipt =
                  isRealEstate &&
                  Boolean(payment) &&
                  ['HELD', 'RELEASED', 'REFUNDING', 'REFUNDED'].includes(payment.status)
                const listingTitle =
                  deal.listing?.property?.title || deal.listing?.title || 'Marketplace Deal'
                const categoryLabel =
                  deal.category === 'CARS'
                    ? 'Vehicle'
                    : deal.category === 'REAL_ESTATE'
                      ? 'House'
                      : 'Marketplace Item'
                return (
                  <div
                    key={deal.id}
                    className="p-3 rounded-2xl bg-slate-50 dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {listingTitle}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {categoryLabel} · Status: {dealStatusLabel(deal.status)}
                        </p>
                        {isRealEstate && payment && (
                          <div className="mt-2 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge className={paymentBadgeClass(payment.status) + ' text-[10px]'}>
                                {paymentStatusLabel(payment.status)}
                              </Badge>
                              <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                                {formatNaira(Number(payment.amountNaira) || 0)}
                              </span>
                              <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 break-all">
                                Ref: {payment.reference}
                              </span>
                            </div>
                            {payment.status === 'PENDING' && (
                              <p className="text-[10px] text-amber-600 dark:text-amber-400">
                                Complete checkout to secure this purchase. Funds stay in Mapstar escrow until handover is confirmed.
                              </p>
                            )}
                            {payment.status === 'HELD' && (
                              <p className="text-[10px] text-emerald-700 dark:text-emerald-400">
                                Funds are held in escrow. Mapstar releases them to the seller after inspection and handover.
                              </p>
                            )}
                            {payment.status === 'RELEASED' && (
                              <p className="text-[10px] text-blue-700 dark:text-blue-400">
                                Escrow funds have been released to the seller.
                              </p>
                            )}
                            {payment.status === 'REFUNDED' && (
                              <p className="text-[10px] text-slate-600 dark:text-slate-400">
                                This payment was refunded.
                              </p>
                            )}
                            {payment.status === 'FAILED' && payment.failureReason && (
                              <p className="text-[10px] text-rose-600 dark:text-rose-400">
                                {payment.failureReason}
                              </p>
                            )}
                          </div>
                        )}
                        {isRealEstate && !payment && deal.status !== 'CANCELLED' && (
                          <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1.5">
                            {isBuyer
                              ? 'No escrow payment yet. Tap Pay now to check out securely via Flutterwave.'
                              : 'Waiting for the buyer to complete escrow checkout.'}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center sm:justify-end gap-1.5 shrink-0">
                        {canPay && (
                          <Button
                            type="button"
                            size="sm"
                            disabled={startingPaymentDealId === deal.id}
                            onClick={() => handleStartPayment(deal)}
                            className="h-8 px-3 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl"
                          >
                            {startingPaymentDealId === deal.id ? (
                              <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                            ) : (
                              <CreditCard className="h-3.5 w-3.5 mr-1" />
                            )}
                            {payment ? 'Retry payment' : 'Pay now'}
                          </Button>
                        )}
                        {showReceipt && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setReceiptDeal(deal)}
                            className="h-8 px-3 text-[11px] rounded-xl"
                          >
                            <Receipt className="h-3.5 w-3.5 mr-1" /> Receipt
                          </Button>
                        )}
                        {isBuyer &&
                          (deal.status === 'DEAL_COMPLETED' || deal.status === 'COMPLETED') &&
                          !alreadyReviewed && (
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => {
                                setReviewModalDeal(deal)
                                setReviewRating(5)
                                setReviewComment('')
                              }}
                              className="h-8 px-3 text-[11px] bg-[#3B6FE0] hover:bg-[#2A54BF] text-white rounded-xl shrink-0"
                            >
                              <Star className="h-3.5 w-3.5 mr-1" /> Leave Review
                            </Button>
                          )}
                        {alreadyReviewed && (
                          <Badge className="bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 text-[10px]">
                            Reviewed ({existingReview?.rating ?? 5}★)
                          </Badge>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        <Dialog open={Boolean(receiptDeal)} onOpenChange={(open) => !open && setReceiptDeal(null)}>
          <DialogContent className="max-w-md bg-white dark:bg-[#0B1322] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 rounded-3xl p-6 shadow-2xl">
            <DialogHeader>
              <DialogTitle className="text-base font-bold flex items-center gap-2">
                <Receipt className="h-4 w-4 text-emerald-600 dark:text-emerald-400" /> Payment Receipt
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500 dark:text-slate-400">
                {receiptDeal?.listing?.property?.title || receiptDeal?.listing?.title || 'Transaction Deal'}
              </DialogDescription>
            </DialogHeader>
            {(() => {
              const payment = receiptDeal && Array.isArray(receiptDeal.payments) ? receiptDeal.payments[0] : null
              if (!payment) return null
              const b = (payment.breakdown || {}) as Record<string, any>
              const row = (label: string, value: any, bold = false) => (
                <div key={label} className="flex items-center justify-between gap-3 text-xs">
                  <span className={bold ? 'font-semibold text-slate-900 dark:text-white' : 'text-slate-500 dark:text-slate-400'}>
                    {label}
                  </span>
                  <span className={bold ? 'font-extrabold text-[#2A54BF] dark:text-[#7FA8FF] tabular-nums' : 'font-medium text-slate-800 dark:text-slate-200 tabular-nums'}>
                    {formatNaira(Number(value) || 0)}
                  </span>
                </div>
              )
              return (
                <div className="space-y-3 mt-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500 dark:text-slate-400">Escrow status</span>
                    <Badge className={paymentBadgeClass(payment.status) + ' text-[10px]'}>
                      {paymentStatusLabel(payment.status)}
                    </Badge>
                  </div>
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0F172A] p-3 space-y-2">
                    {row('Property price', b.annualRent)}
                    {row('Deposit', b.cautionFee)}
                    {row('Stamp duty', b.stampDuty)}
                    {row('Member service fee', b.memberServiceFee)}
                    {row('Agreement + e-sign fee', b.agreementFee)}
                    <Separator className="my-1" />
                    {row('Total paid into escrow', payment.amountNaira, true)}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 space-y-1">
                    <div className="flex justify-between gap-3">
                      <span>Reference</span>
                      <span className="font-mono break-all text-right">{payment.reference}</span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span>Paid at</span>
                      <span>{formatReceiptDate(payment.paidAt)}</span>
                    </div>
                    {payment.releasedAt && (
                      <div className="flex justify-between gap-3">
                        <span>Released at</span>
                        <span>{formatReceiptDate(payment.releasedAt)}</span>
                      </div>
                    )}
                    {payment.refundedAt && (
                      <div className="flex justify-between gap-3">
                        <span>Refunded at</span>
                        <span>{formatReceiptDate(payment.refundedAt)}</span>
                      </div>
                    )}
                  </div>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">
                    Funds are held with Flutterwave until Mapstar confirms inspection/handover. The seller receives the property price less the Mapstar success fee; statutory stamp duty and service fees are included in the total above.
                  </p>
                </div>
              )
            })()}
          </DialogContent>
        </Dialog>

        {!canPostListings && (
          <Button
            type="button"
            onClick={() => setListingModalOpen(true)}
            className="w-full h-10 rounded-2xl bg-[#3B6FE0] dark:bg-[#2E5CCB] hover:bg-[#2A54BF] dark:hover:bg-[#4B7BE5] text-white text-xs font-bold shadow-md shadow-[#3B6FE0]/20 cursor-pointer"
          >
            <Building className="h-4 w-4 mr-2" />
            Apply to Sell on Mapstar
          </Button>
        )}
      </div>

      {/* Verified Review Modal */}
      <Dialog open={Boolean(reviewModalDeal)} onOpenChange={(open) => !open && setReviewModalDeal(null)}>
        <DialogContent className="max-w-md bg-white dark:bg-[#0B1322] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 rounded-3xl p-6 shadow-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Leave Verified Review</DialogTitle>
            <DialogDescription className="text-xs text-slate-500 dark:text-slate-400">
              {reviewModalDeal?.listing?.title || 'Rate your completed transaction'}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmitReview} className="space-y-4 mt-2">
            <div>
              <Label className="text-xs font-semibold">Rating</Label>
              <div className="flex items-center gap-1.5 mt-1.5">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setReviewRating(star)}
                    className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Star
                      className={`h-5 w-5 ${
                        star <= reviewRating ? 'text-amber-400 fill-amber-400' : 'text-slate-300 dark:text-slate-600'
                      }`}
                    />
                  </button>
                ))}
              </div>
            </div>
            <div>
              <Label htmlFor="review-comment" className="text-xs font-semibold">
                Comment (Optional)
              </Label>
              <Textarea
                id="review-comment"
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                placeholder="Share your honest experience with this seller..."
                className="mt-1 text-xs rounded-xl min-h-[80px]"
              />
            </div>
            <Button
              type="submit"
              disabled={submittingReview}
              className="w-full h-10 rounded-xl bg-[#3B6FE0] hover:bg-[#2A54BF] text-white text-xs font-bold"
            >
              {submittingReview ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Submit Verified Review'}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* Apply to List Properties Modal (Landlord / Agent Listing Privileges Application) */}
      <Dialog open={listingModalOpen} onOpenChange={setListingModalOpen}>
        <DialogContent className="max-w-md bg-white dark:bg-[#0B1322] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 rounded-3xl p-6 shadow-2xl">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Building className="h-5 w-5 text-[#3B6FE0] dark:text-[#7FA8FF]" /> Apply to Sell on Mapstar
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500 dark:text-slate-400">
              Submit your business or property details. Once approved by a Mapstar admin, the &apos;+ Post Listing&apos; button will unlock.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleApplyListing} className="space-y-4 mt-2">
            <div>
              <Label htmlFor="business-input" className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Business Name / CAC Registration
              </Label>
              <Input
                id="business-input"
                placeholder="e.g. Prime Ventures Ltd, Abuja"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                className="mt-1 h-9 text-xs rounded-xl"
              />
            </div>

            <div>
              <Label htmlFor="address-input" className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Business / Listing Address *
              </Label>
              <Input
                id="address-input"
                placeholder="e.g. 12 Market Road, Owerri"
                value={propertyAddress}
                onChange={(e) => setPropertyAddress(e.target.value)}
                className="mt-1 h-9 text-xs rounded-xl"
                required
              />
            </div>

            <div>
              <Label className="text-xs font-semibold text-slate-800 dark:text-slate-200 block">
                Categories you intend to list in *
              </Label>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Each category needs its own admin approval. You can only publish listings in categories approved for you.
              </p>
              <div className="grid grid-cols-2 gap-2 mt-2">
                {LISTING_CATEGORIES.map((catId) => {
                  const checked = applyCategories.includes(catId)
                  return (
                    <label
                      key={catId}
                      className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer transition ${
                        checked
                          ? 'border-[#C9A227] bg-[#FBF3D5] text-[#7A5C00] dark:bg-[#2A2110] dark:text-[#E4C35A]'
                          : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setApplyCategories((prev) =>
                            e.target.checked
                              ? [...prev, catId]
                              : prev.filter((c) => c !== catId)
                          )
                        }
                        className="h-3.5 w-3.5 accent-[#3B6FE0]"
                      />
                      {MARKETPLACE_CATEGORIES[catId].shortLabel}
                    </label>
                  )
                })}
              </div>
            </div>

            <div>
              <Label htmlFor="notes-input" className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Additional Notes or Credentials (Optional)
              </Label>
              <Textarea
                id="notes-input"
                placeholder="Business details, product categories, or license information for faster admin verification..."
                rows={2}
                value={listingNotes}
                onChange={(e) => setListingNotes(e.target.value)}
                className="mt-1 text-xs rounded-xl resize-none"
              />
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setListingModalOpen(false)}
                className="text-xs h-9 rounded-xl cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={submittingListing}
                className="bg-[#3B6FE0] dark:bg-[#2E5CCB] hover:bg-[#2A54BF] text-white text-xs h-9 px-4 rounded-xl font-bold cursor-pointer"
              >
                {submittingListing ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> Submitting...
                  </>
                ) : (
                  <>
                    <Send className="h-3.5 w-3.5 mr-1.5" /> Submit Listing Application
                  </>
                )}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Floating My Listings shortcut (bottom-right) + sheet.
          Portalled to document.body so ancestor transforms/clipping in
          the scroll container can never hide or misposition it. */}
      {createPortal(
        <>
      {canAccessMyListings && !myListingsSheetOpen && (
        <button
          type="button"
          onClick={() => setMyListingsSheetOpen(true)}
          aria-label="Open my listings"
          title="My Listings"
          className="fixed right-4 z-[80] h-14 w-14 rounded-full bg-[#0F1E3D] dark:bg-[#16233A] text-white shadow-[0_10px_28px_-8px_rgba(15,30,61,0.55)] ring-2 ring-[#D4AF37]/70 flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
          style={{ bottom: 'calc(env(safe-area-inset-bottom) + 7rem)' }}
        >
          <Building className="h-6 w-6" />
          {myListings.length > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-[#D4AF37] text-[#0F1E3D] text-[10px] font-black flex items-center justify-center">
              {myListings.length}
            </span>
          )}
        </button>
      )}

      {canAccessMyListings && myListingsSheetOpen && (
        <div className="fixed inset-0 z-50">
          <button
            type="button"
            aria-label="Close my listings"
            onClick={() => setMyListingsSheetOpen(false)}
            className="absolute inset-0 bg-black/50 cursor-pointer"
          />
          <div className="absolute inset-x-0 bottom-0 max-h-[85dvh] flex flex-col bg-[#F8FAFC] dark:bg-[#0B1322] rounded-t-3xl border-t border-[#DCE7F7] dark:border-[#223250] shadow-2xl animate-in slide-in-from-bottom duration-300">
            <div className="shrink-0 flex items-center justify-between gap-2 px-4 pt-4 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Building className="h-4 w-4 text-[#3B6FE0] dark:text-[#7FA8FF]" />
                  My Listings ({myListings.length})
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Tap a listing to view it
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {myListings.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={renewingAll}
                    onClick={() => handleRenewListing()}
                    className="h-8 px-3 text-[11px] font-bold border-[#3B6FE0]/40 text-[#2A54BF] hover:bg-[#EAF0FE] dark:text-[#7FA8FF] dark:border-[#223250] dark:hover:bg-[#16233A] rounded-xl cursor-pointer"
                  >
                    {renewingAll ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                    ) : null}
                    Renew All
                  </Button>
                )}
                <button
                  type="button"
                  aria-label="Close"
                  onClick={() => setMyListingsSheetOpen(false)}
                  className="h-8 w-8 rounded-full bg-slate-100 dark:bg-[#16233A] text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div
              className="flex-1 overflow-y-auto p-4 space-y-2"
              style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 1rem)' }}
            >
              {myListings.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-8">
                  You have no active listings yet.
                </p>
              ) : (
                myListings.map((item) => renderMyListingItem(item))
              )}
            </div>
          </div>
        </div>
      )}
        </>,
        document.body
      )}
    </div>
  )
}

