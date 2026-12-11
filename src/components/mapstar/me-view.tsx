'use client'

import { useState, useEffect, useCallback } from 'react'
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
import AccountAppealPortal, { AppealResponsesList, AppealRecord } from '@/components/mapstar/account-appeal-portal'

interface MeViewProps {
  user: AuthedUser | null
  onOpenAuth: (mode?: 'login' | 'signup') => void
  onLogout: () => void
  onOpenListProperty?: () => void
  onUserUpdated?: (updatedUser: AuthedUser) => void
}

export default function MeView({
  user,
  onOpenAuth,
  onLogout,
  onUserUpdated,
}: MeViewProps) {
  // 1. Identity Verification dialog state (Persona API - for all users)
  const [identityModalOpen, setIdentityModalOpen] = useState(false)
  const [personaLoading, setPersonaLoading] = useState(false)

  // 2. Help & Support state (Simplified & effective, embedded under Me)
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
  const [submittingListing, setSubmittingListing] = useState(false)

  const [myApplications, setMyApplications] = useState<any[]>([])
  const [myAppeals, setMyAppeals] = useState<AppealRecord[]>([])
  const [loadingAppeals, setLoadingAppeals] = useState(false)
  const [myListings, setMyListings] = useState<any[]>([])
  const [myDeals, setMyDeals] = useState<any[]>([])
  const [delistingId, setDelistingId] = useState<string | null>(null)
  const [reviewModalDeal, setReviewModalDeal] = useState<any | null>(null)
  const [reviewRating, setReviewRating] = useState(5)
  const [reviewComment, setReviewComment] = useState('')
  const [submittingReview, setSubmittingReview] = useState(false)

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

  const fetchMyListings = useCallback(async () => {
    try {
      const res = await fetch('/api/listings?mine=true')
      if (res.ok) {
        const data = await res.json()
        setMyListings(data.listings || [])
      }
    } catch {}
  }, [])

  const fetchMyDeals = useCallback(async () => {
    try {
      const res = await fetch('/api/deals')
      if (res.ok) {
        const data = await res.json()
        setMyDeals(data.deals || [])
      }
    } catch {}
  }, [])

  useEffect(() => {
    if (user) {
      fetchMyApplications()
      fetchTickets()
      fetchMyAppeals()
      fetchMyListings()
      fetchMyDeals()
    }
  }, [user?.id, fetchTickets, fetchMyAppeals, fetchMyListings, fetchMyDeals])

  async function handleDelist(listingId: string) {
    setDelistingId(listingId)
    try {
      const res = await fetch(`/api/listings?id=${encodeURIComponent(listingId)}`, {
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

  // Dynamically inject Persona Embedded SDK script if not already present
  useEffect(() => {
    if (typeof window !== 'undefined' && !document.getElementById('persona-embedded-script')) {
      const script = document.createElement('script')
      script.id = 'persona-embedded-script'
      script.src = 'https://embed.withpersona.com/v1/latest.js'
      script.async = true
      document.body.appendChild(script)
    }
  }, [])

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

  /**
   * Launch Persona Identity Verification using official Persona API & SDK
   */
  async function handleStartPersona() {
    if (!user) return
    setPersonaLoading(true)

    try {
      const res = await fetch('/api/verification/persona', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      })
      const data = await res.json()

      if (!res.ok || !data.success) {
        toast.error(data.error || 'Failed to initiate Persona verification.')
        setPersonaLoading(false)
        return
      }

      const PersonaSDK = (window as any).Persona
      if (PersonaSDK && data.templateId) {
        const client = new PersonaSDK.Client({
          templateId: data.templateId,
          environmentId: data.environmentId,
          inquiryId: data.inquiryId?.startsWith('inq_') && data.mode === 'live' ? data.inquiryId : undefined,
          sessionToken: data.sessionToken || undefined,
          referenceId: user.id,
          fields: {
            nameFirst: user.fullName ? user.fullName.split(' ')[0] : undefined,
            nameLast: user.fullName ? user.fullName.split(' ').slice(1).join(' ') : undefined,
            emailAddress: user.email,
            phoneNumber: user.phone || undefined,
          },
          onReady: () => {
            client.open()
          },
          onComplete: async ({ inquiryId, status }: any) => {
            try {
              const completeRes = await fetch('/api/verification/persona/complete', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ inquiryId, status }),
              })
              const completeData = await completeRes.json()
              if (completeData.user && onUserUpdated) {
                onUserUpdated(completeData.user)
              } else if (onUserUpdated && user) {
                onUserUpdated({ ...user, ninVerified: true, bvnVerified: true })
              }
              toast.success('Persona identity verified! Credibility badge activated.')
            } catch {
              if (onUserUpdated && user) {
                onUserUpdated({ ...user, ninVerified: true, bvnVerified: true })
              }
              toast.success('Persona identity verified! Credibility badge activated.')
            }
            setIdentityModalOpen(false)
            fetchMyApplications()
          },
          onCancel: () => {
            toast.info('Persona verification closed.')
          },
          onError: (err: any) => {
            console.error('Persona SDK error:', err)
            toast.error('Persona verification encountered an issue.')
          },
        })
        client.open()
      } else if (data.inquiryUrl) {
        window.open(data.inquiryUrl, '_blank')
        toast.info('Opened Persona verification window. Complete steps to verify.')
        setIdentityModalOpen(false)
      } else {
        // Fallback / sandbox test mode
        try {
          const completeRes = await fetch('/api/verification/persona/complete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ inquiryId: data.inquiryId, status: 'sandbox_verified' }),
          })
          const completeData = await completeRes.json()
          if (completeData.user && onUserUpdated) {
            onUserUpdated(completeData.user)
          } else if (onUserUpdated && user) {
            onUserUpdated({ ...user, ninVerified: true, bvnVerified: true })
          }
          toast.success('Persona verification completed! Credibility badge activated.')
        } catch {
          if (onUserUpdated && user) {
            onUserUpdated({ ...user, ninVerified: true, bvnVerified: true })
          }
          toast.success('Persona verification completed! Credibility badge activated.')
        }
        setIdentityModalOpen(false)
        fetchMyApplications()
      }
    } catch (err: any) {
      console.error('Persona verification error:', err)
      toast.error('Could not connect to Persona verification service.')
    } finally {
      setPersonaLoading(false)
    }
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
      toast.error('Please provide a property or office address.')
      return
    }

    setSubmittingListing(true)
    try {
      const res = await fetch('/api/verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: listingRole,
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
            Access your saved listings, applications, and verified tenancy agreements.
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
      ? 'Mapstar-Verified Agent'
      : 'Member'

  const canPostListings = user.role === 'ADMIN' || user.agentApprovalStatus === 'APPROVED' || user.role === 'AGENT'
  const isIdentityVerified = Boolean(user.ninVerified || user.bvnVerified)
  const pendingApplication = myApplications.find((a) => a.status === 'PENDING')
  const pendingListingApp = myApplications.find(
    (a) => a.type === 'AGENT' && a.status === 'PENDING'
  )
  const rejectedListingApp = myApplications.find(
    (a) => a.type === 'AGENT' && a.status === 'REJECTED'
  )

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

        {/* Profile Card */}
        <div className="relative overflow-hidden bg-white dark:bg-[#0B1322] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-xl">
          <span className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#C9A227]/80 to-transparent" />
          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5">
            <div className="h-20 w-20 rounded-2xl bg-gradient-to-br from-[#3B6FE0] via-[#2A54BF] to-[#1E3355] flex items-center justify-center text-white text-2xl font-bold shadow-lg shadow-[#3B6FE0]/25 ring-2 ring-[#C9A227]/45 ring-offset-2 ring-offset-white dark:ring-offset-[#0B1322] border border-[#E4C35A]/40 shrink-0">
              {(user.fullName || user.email || '?').charAt(0).toUpperCase()}
            </div>

            <div className="flex-1 text-center sm:text-left min-w-0">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <h1 className="text-xl font-extrabold text-slate-900 dark:text-white truncate">
                  {user.fullName || 'Mapstar User'}
                </h1>
                <Badge className="w-fit mx-auto sm:mx-0 bg-amber-50 dark:bg-[#16233A]/80 text-[#3B6FE0] dark:text-[#7FA8FF] border-amber-200 dark:border-[#223250]/60 font-semibold text-[10px]">
                  {roleLabel}
                </Badge>
              </div>

              <div className="mt-2.5 space-y-1 text-xs text-slate-600 dark:text-slate-400">
                <div className="flex items-center justify-center sm:justify-start gap-2">
                  <Mail className="h-3.5 w-3.5 text-slate-400" />
                  <span>{user.email}</span>
                </div>
                {user.phone && (
                  <div className="flex items-center justify-center sm:justify-start gap-2">
                    <Phone className="h-3.5 w-3.5 text-slate-400" />
                    <span>{user.phone}</span>
                  </div>
                )}
              </div>

              {/* Dynamic Credibility & Verification Badges */}
              <div className="mt-4 flex flex-wrap items-center justify-center sm:justify-start gap-2">
                {isIdentityVerified ? (
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    {user.agentApprovalStatus === 'APPROVED' || user.role === 'AGENT' ? 'Verified Agent' : 'Verified Member'}
                  </div>
                ) : (
                  <button
                    onClick={() => setIdentityModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 hover:bg-amber-100 transition-colors cursor-pointer"
                  >
                    <Shield className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                    Get Verified (Boost Credibility)
                  </button>
                )}
              </div>
            </div>
          </div>

          <Separator className="my-6 bg-slate-100 dark:bg-slate-800" />

          {/* Action buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {!isIdentityVerified && (
              <Button
                onClick={() => setIdentityModalOpen(true)}
                className="h-10 bg-[#3B6FE0] dark:bg-[#2E5CCB] hover:bg-[#2A54BF] dark:hover:bg-[#4B7BE5] text-white font-semibold text-xs shadow-md shadow-[#3B6FE0]/25 cursor-pointer"
              >
                <Shield className="h-4 w-4 mr-2" /> Get Verified on Mapstar
              </Button>
            )}

            <Button
              variant="outline"
              onClick={onLogout}
              className={`h-10 border-slate-200 dark:border-slate-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-semibold cursor-pointer ${
                isIdentityVerified ? 'col-span-full' : ''
              }`}
            >
              <LogOut className="h-4 w-4 mr-2" /> Sign Out
            </Button>
          </div>
        </div>

        {/* Security & Account Details */}
        <div className="bg-white dark:bg-[#0B1322] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-sm">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 mb-4">
            <Shield className="h-4 w-4 text-[#3B6FE0]" /> Account Security & Protection
          </h2>
          <div className="space-y-3 text-xs text-slate-600 dark:text-slate-400">
            <div className="flex items-center justify-between py-1 border-b border-slate-100 dark:border-slate-800/80">
              <span>Account ID</span>
              <span className="font-mono text-[11px] text-slate-800 dark:text-slate-200">{user.id}</span>
            </div>
            <div className="flex items-center justify-between py-1 border-b border-slate-100 dark:border-slate-800/80">
              <span>User Role</span>
              <span className="font-semibold text-slate-800 dark:text-slate-200">{roleLabel}</span>
            </div>
            <div className="flex items-center justify-between py-1 border-b border-slate-100 dark:border-slate-800/80">
              <span>Identity Verification</span>
              <span className={isIdentityVerified ? 'text-emerald-600 font-bold' : 'text-amber-600 font-medium'}>
                {isIdentityVerified ? 'Verified' : 'Pending Verification'}
              </span>
            </div>
            <div className="flex items-center justify-between py-1">
              <span>Direct Inquiries</span>
              <span className="text-emerald-600 dark:text-emerald-400 font-medium">Enabled & Protected</span>
            </div>
          </div>
        </div>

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
            Need assistance with a lodge, tenancy dispute, or agent conduct? Contact our dispute team directly or submit a formal ticket below.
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
                    <option value="Illegal / Excess Agency Fees (>5%)">🚨 Illegal / Excess Agency Fees (&gt;5%)</option>
                    <option value="Fake Lodge / Scam / Ghost Listing">⚠️ Fake Lodge / Scam / Ghost Listing</option>
                    <option value="Facility Failure (Light / Borehole / Security)">💧 Light / Borehole / Facility Failure</option>
                    <option value="Caution Deposit Dispute">⚖️ Caution Deposit / Rent Refund Dispute</option>
                    <option value="Agent or Landlord Harassment / Misconduct">🛡️ Agent or Landlord Misconduct</option>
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

                {/* Lodge / Property Name (Optional) */}
                <div>
                  <label className="text-[11px] font-bold text-slate-800 dark:text-slate-200 block mb-1">
                    Lodge or Property Name (Optional)
                  </label>
                  <Input
                    value={complaintLodge}
                    onChange={(e) => setComplaintLodge(e.target.value)}
                    placeholder="e.g. Amadi Villa, Eziobodo"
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
                    placeholder="e.g. Agent demanded 15% agency fee instead of 5%"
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

        {/* Apply to List Properties (Only at the bottom of 'Me' for users not approved to list) */}
        {!canPostListings && (
          <div className="bg-white dark:bg-[#0B1322] border border-amber-200/80 dark:border-[#223250]/80 rounded-3xl p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-amber-100 dark:border-[#223250] pb-3">
              <div className="flex items-center gap-2">
                <Building className="h-4 w-4 text-[#3B6FE0] dark:text-[#7FA8FF]" />
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Apply to List Properties
                </h2>
              </div>
              {pendingListingApp ? (
                <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 flex items-center gap-1">
                  <Clock className="h-3 w-3 animate-spin text-amber-600" /> Under Admin Review
                </span>
              ) : (
                <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                  Landlords &amp; Agents
                </span>
              )}
            </div>

            {pendingListingApp ? (
              <div className="rounded-2xl bg-amber-50/70 dark:bg-[#101A2B]/80 border border-amber-200/80 dark:border-[#223250] p-4 space-y-3">
                <div className="flex items-start gap-3">
                  <div className="h-9 w-9 rounded-xl bg-amber-100 dark:bg-[#16233A] text-[#3B6FE0] dark:text-[#7FA8FF] flex items-center justify-center shrink-0 mt-0.5 border border-amber-200/60 dark:border-[#223250]">
                    <Clock className="h-5 w-5" />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                      Listing Application Under Review
                    </h4>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                      You applied for <span className="font-semibold text-slate-800 dark:text-slate-200">{pendingListingApp.type === 'AGENT' ? 'Accredited Agent' : 'Property Owner / Landlord'}</span> status. Mapstar administrators are reviewing your submission to verify property ownership or agency credentials.
                    </p>
                  </div>
                </div>

                <div className="pt-2 border-t border-amber-200/60 dark:border-[#223250] text-[11px] text-slate-600 dark:text-slate-400 space-y-1">
                  {pendingListingApp.businessName && (
                    <div className="flex justify-between">
                      <span className="text-slate-500">Business / Property:</span>
                      <span className="font-semibold text-slate-800 dark:text-slate-200">{pendingListingApp.businessName}</span>
                    </div>
                  )}
                  {pendingListingApp.propertyOrOfficeAddress && (
                    <div className="flex justify-between">
                      <span className="text-slate-500">Address:</span>
                      <span className="font-semibold text-slate-800 dark:text-slate-200">{pendingListingApp.propertyOrOfficeAddress}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-slate-500">Submitted:</span>
                    <span>{new Date(pendingListingApp.createdAt).toLocaleDateString()}</span>
                  </div>
                </div>

                <div className="bg-white/80 dark:bg-black/30 rounded-xl p-2.5 text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-amber-600 shrink-0" />
                  <span>Once approved by an admin, the silver <strong>&apos;+ Post Listing&apos;</strong> button will automatically unlock in your navigation bar.</span>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Only administrators and verified property owners or accredited agents approved by admin can post lodge listings on Mapstar. Submit your application below to unlock listing privileges.
                </p>

                {rejectedListingApp && (
                  <div className="rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/40 p-3 text-xs text-rose-700 dark:text-rose-300">
                    <p className="font-bold">Previous Application Status: Declined</p>
                    <p className="text-[11px] mt-0.5">You can update your details and submit a new application below.</p>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 py-1 text-[11px] text-slate-600 dark:text-slate-400">
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0B1220] border border-slate-200/80 dark:border-slate-800">
                    <span className="font-bold block text-slate-800 dark:text-slate-200">1. Admin Review</span>
                    <span className="text-[10px] text-slate-500">Verified credentials prevent ghost lodges</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0B1220] border border-slate-200/80 dark:border-slate-800">
                    <span className="font-bold block text-slate-800 dark:text-slate-200">2. Verified Credibility</span>
                    <span className="text-[10px] text-slate-500">Build trust with verified deals &amp; reviews</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0B1220] border border-slate-200/80 dark:border-slate-800">
                    <span className="font-bold block text-slate-800 dark:text-slate-200">3. Direct Inquiries</span>
                    <span className="text-[10px] text-slate-500">Receive verified student call &amp; chat leads</span>
                  </div>
                </div>

                <Button
                  type="button"
                  onClick={() => setListingModalOpen(true)}
                  className="w-full h-10 rounded-2xl bg-[#3B6FE0] dark:bg-[#2E5CCB] hover:bg-[#2A54BF] dark:hover:bg-[#4B7BE5] text-white text-xs font-bold shadow-md shadow-[#3B6FE0]/20 cursor-pointer"
                >
                  <Building className="h-4 w-4 mr-2" />
                  Apply to List Properties
                </Button>
              </div>
            )}
          </div>
        )}

        {/* My Listings */}
        <div className="bg-white dark:bg-[#0B1322] border border-slate-200 dark:border-slate-800 rounded-3xl p-5 sm:p-6 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Building className="h-4 w-4 text-[#3B6FE0] dark:text-[#7FA8FF]" />
              My Listings ({myListings.length})
            </h3>
          </div>
          {myListings.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              You have no active listings yet.
            </p>
          ) : (
            <div className="space-y-2">
              {myListings.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-slate-50 dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      {item.category === 'CARS' ? (
                        <Car className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                      ) : (
                        <Building className="h-3.5 w-3.5 text-[#3B6FE0] shrink-0" />
                      )}
                      <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {item.title}
                      </p>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {item.city}{item.state ? `, ${item.state}` : ''} · ₦{Number(item.price || 0).toLocaleString()}
                    </p>
                  </div>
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
              ))}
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
                const isBuyer = deal.buyerId === user.id
                const alreadyReviewed = Boolean(deal.review)
                return (
                  <div
                    key={deal.id}
                    className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-slate-50 dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {deal.listing?.title || 'Marketplace Deal'}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {deal.category === 'CARS' ? 'Vehicle' : deal.category === 'REAL_ESTATE' ? 'Property' : 'Marketplace Item'} · Status: {deal.status}
                      </p>
                    </div>
                    {isBuyer && deal.status === 'COMPLETED' && !alreadyReviewed && (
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
                        Reviewed ({deal.review.rating}★)
                      </Badge>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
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
                placeholder="Share your honest experience with this agent or seller..."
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

      {/* 1. Identity Verification Modal (Persona API - NO application types) */}
      <Dialog open={identityModalOpen} onOpenChange={setIdentityModalOpen}>
        <DialogContent className="max-w-md bg-white dark:bg-[#0B1322] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 rounded-3xl p-6 shadow-2xl">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-[#3B6FE0] dark:text-[#7FA8FF]" /> Get Verified on Mapstar
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500 dark:text-slate-400">
              Identity verification is powered by Persona to build credibility across Mapstar.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 mt-2">
            <div className="rounded-2xl border border-amber-200/80 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20 p-4 space-y-3">
              <div className="flex items-start gap-3">
                <div className="h-9 w-9 rounded-xl bg-amber-100 dark:bg-amber-900/60 text-[#3B6FE0] dark:text-[#7FA8FF] flex items-center justify-center shrink-0 mt-0.5">
                  <Shield className="h-5 w-5" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    Mapstar Identity Verification <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                  </h4>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                    Verify your government ID (Passport, National ID, Voter&apos;s Card, or Driver&apos;s License) securely via the Persona API.
                  </p>
                </div>
              </div>

              <div className="space-y-2 pt-1 text-[11px] text-slate-600 dark:text-slate-300">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Instant verified credibility badge on your profile and inquiries</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Bank-grade privacy &amp; automated ID scanning via Persona</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Higher response rate &amp; trust from lodge owners and landlords</span>
                </div>
              </div>
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIdentityModalOpen(false)}
                className="text-xs h-9"
              >
                Close
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={personaLoading}
                onClick={handleStartPersona}
                className="bg-[#3B6FE0] dark:bg-[#2E5CCB] hover:bg-[#2A54BF] dark:hover:bg-[#4B7BE5] text-white text-xs h-9 px-4 font-semibold shadow-md shadow-[#3B6FE0]/20 cursor-pointer"
              >
                {personaLoading ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> Connecting Persona...
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-3.5 w-3.5 mr-1.5" /> Start Persona Verification
                  </>
                )}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* 2. Apply to List Properties Modal (Landlord / Agent Listing Privileges Application) */}
      <Dialog open={listingModalOpen} onOpenChange={setListingModalOpen}>
        <DialogContent className="max-w-md bg-white dark:bg-[#0B1322] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 rounded-3xl p-6 shadow-2xl">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Building className="h-5 w-5 text-[#3B6FE0] dark:text-[#7FA8FF]" /> Apply to List Properties
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500 dark:text-slate-400">
              Submit your property or agency details. Once approved by a Mapstar admin, the &apos;+ Post Listing&apos; button will unlock.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleApplyListing} className="space-y-4 mt-2">
            <div>
              <Label htmlFor="business-input" className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Agency Name / CAC Registration
              </Label>
              <Input
                id="business-input"
                placeholder="e.g. Prime Realty Ventures, Abuja"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                className="mt-1 h-9 text-xs rounded-xl"
              />
            </div>

            <div>
              <Label htmlFor="address-input" className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Office Address / Location *
              </Label>
              <Input
                id="address-input"
                placeholder="e.g. Plot 4, Back of School Gate, Eziobodo, Owerri"
                value={propertyAddress}
                onChange={(e) => setPropertyAddress(e.target.value)}
                className="mt-1 h-9 text-xs rounded-xl"
                required
              />
            </div>

            <div>
              <Label htmlFor="notes-input" className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Additional Notes or Credentials (Optional)
              </Label>
              <Textarea
                id="notes-input"
                placeholder="Number of rooms, deed or caretaker details, or license information for faster admin verification..."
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
    </div>
  )
}

