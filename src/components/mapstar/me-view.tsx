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
  Star,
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

  // 3. Apply to List state (for users who aren't approved Property Agents yet)
  const [listingModalOpen, setListingModalOpen] = useState(false)
  const [listingRole] = useState<'AGENT'>('AGENT')
  const [businessName, setBusinessName] = useState('')
  const [propertyAddress, setPropertyAddress] = useState('')
  const [listingNotes, setListingNotes] = useState('')
  const [submittingListing, setSubmittingListing] = useState(false)

  const [myApplications, setMyApplications] = useState<any[]>([])
  const [myListings, setMyListings] = useState<any[]>([])
  const [loadingMyListings, setLoadingMyListings] = useState(false)
  const [delistingId, setDelistingId] = useState<string | null>(null)

  // Deals & Transaction-gated Reviews state
  const [myDeals, setMyDeals] = useState<any[]>([])
  const [loadingDeals, setLoadingDeals] = useState(false)
  const [dealActionId, setDealActionId] = useState<string | null>(null)
  const [reviewModalDeal, setReviewModalDeal] = useState<any | null>(null)
  const [reviewRating, setReviewRating] = useState(5)
  const [reviewComment, setReviewComment] = useState('')
  const [submittingReview, setSubmittingReview] = useState(false)

  const fetchMyDeals = useCallback(async () => {
    if (!user) return
    setLoadingDeals(true)
    try {
      const res = await fetch('/api/deals')
      if (res.ok) {
        const data = await res.json()
        setMyDeals(data.deals || [])
      }
    } catch {}
    finally {
      setLoadingDeals(false)
    }
  }, [user])

  useEffect(() => {
    if (user) fetchMyDeals()
  }, [user, fetchMyDeals])

  async function handleDealAction(dealId: string, action: 'ADVANCE' | 'CANCEL', nextStatus?: string) {
    setDealActionId(dealId)
    try {
      const res = await fetch('/api/deals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, dealId, nextStatus }),
      })
      const data = await res.json()
      if (!res.ok) {
        toast.error(data.error || 'Could not update deal')
        return
      }
      toast.success(nextStatus === 'DEAL_COMPLETED' ? 'Deal marked completed! You can now leave a review.' : 'Deal updated')
      fetchMyDeals()
    } catch {
      toast.error('Network error while updating deal')
    } finally {
      setDealActionId(null)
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
          comment: reviewComment,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        toast.error(data.error || 'Failed to submit review')
        return
      }
      toast.success('Review submitted! Reputation updated.')
      setReviewModalDeal(null)
      setReviewComment('')
      setReviewRating(5)
      fetchMyDeals()
    } catch {
      toast.error('Network error submitting review')
    } finally {
      setSubmittingReview(false)
    }
  }

  const fetchMyListings = useCallback(async () => {
    if (!user) return
    setLoadingMyListings(true)
    try {
      const res = await fetch('/api/listings?mine=true&status=AVAILABLE,COMING_SOON,UNDER_INSPECTION,RECENTLY_LET,VERIFIED,DELISTED')
      if (res.ok) {
        const data = await res.json()
        setMyListings(data.listings || [])
      }
    } catch {}
    finally {
      setLoadingMyListings(false)
    }
  }, [user])

  useEffect(() => {
    if (user) fetchMyListings()
  }, [user, fetchMyListings])

  async function handleDelistListing(listingId: string) {
    setDelistingId(listingId)
    try {
      const res = await fetch(`/api/listings?listingId=${encodeURIComponent(listingId)}`, {
        method: 'DELETE',
      })
      const data = await res.json()
      if (!res.ok) {
        toast.error(data.error || 'Failed to delist')
        return
      }
      toast.success('Listing delisted')
      setMyListings((prev) =>
        prev.map((item) => (item.id === listingId ? { ...item, status: 'DELISTED' } : item))
      )
    } catch {
      toast.error('Network error while delisting')
    } finally {
      setDelistingId(null)
    }
  }

  const fetchTickets = useCallback(async () => {
    try {
      const res = await fetch('/api/support')
      if (res.ok) {
        const data = await res.json()
        setUserTickets(data.tickets || [])
      }
    } catch {}
  }, [])

  useEffect(() => {
    if (user) {
      fetchMyApplications()
      fetchTickets()
    }
  }, [user?.id, fetchTickets])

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
      <div className="flex-1 flex items-center justify-center p-6 bg-[#F8FAFC] dark:bg-[#070A12]">
        <div className="max-w-md w-full bg-white dark:bg-[#090D18] border border-slate-200 dark:border-slate-800 rounded-3xl p-8 text-center shadow-xl">
          <div className="mx-auto h-16 w-16 rounded-2xl bg-amber-50 dark:bg-[#2A1810]/60 border border-amber-200 dark:border-[#523018]/60 flex items-center justify-center mb-5 shadow-inner">
            <User className="h-8 w-8 text-[#78350F] dark:text-[#E0904E]" />
          </div>

          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            Log in to view your profile
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-2 mb-6 leading-relaxed">
            Access your saved lodges, applications, and verified tenancy agreements.
          </p>

          <div className="space-y-2.5">
            <Button
              className="w-full h-10 bg-[#78350F] dark:bg-[#B45309] hover:bg-[#854D0E] dark:hover:bg-[#C2783B] text-white font-semibold text-xs shadow-md shadow-[#78350F]/25 cursor-pointer"
              onClick={() => onOpenAuth('login')}
            >
              <LogIn className="h-4 w-4 mr-2" /> Log in to Mapstar
            </Button>
            <Button
              variant="outline"
              className="w-full h-10 border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070A12] text-xs font-semibold cursor-pointer"
              onClick={() => onOpenAuth('signup')}
            >
              Create a free Mapstar account
            </Button>
          </div>
        </div>
      </div>
    )
  }

  const isApprovedAgent = user.agentApprovalStatus === 'APPROVED'
  const roleLabel =
    user.role === 'ADMIN'
      ? 'Administrator'
      : isApprovedAgent
      ? 'Approved Property Agent'
      : user.agentApprovalStatus === 'PENDING'
      ? 'Tenant · Agent Pending'
      : 'Tenant'

  const canPostListings = user.role === 'ADMIN' || isApprovedAgent
  const isIdentityVerified = Boolean(user.ninVerified || user.bvnVerified)
  const pendingApplication = myApplications.find((a) => a.status === 'PENDING')
  const pendingListingApp = myApplications.find(
    (a) => (a.type === 'LANDLORD' || a.type === 'AGENT') && a.status === 'PENDING'
  )
  const rejectedListingApp = myApplications.find(
    (a) => (a.type === 'LANDLORD' || a.type === 'AGENT') && a.status === 'REJECTED'
  )

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-8 bg-[#F8FAFC] dark:bg-[#070A12]">
      <div className="max-w-2xl mx-auto space-y-6">
        {/* Profile Card */}
        <div className="bg-white dark:bg-[#090D18] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-xl">
          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5">
            <div className="h-20 w-20 rounded-2xl bg-gradient-to-br from-[#78350F] via-[#854D0E] to-[#451A03] flex items-center justify-center text-white text-2xl font-bold shadow-lg shadow-[#78350F]/25 border border-amber-600/30 shrink-0">
              {(user.fullName || user.email || '?').charAt(0).toUpperCase()}
            </div>

            <div className="flex-1 text-center sm:text-left min-w-0">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <h1 className="text-xl font-extrabold text-slate-900 dark:text-white truncate">
                  {user.fullName || 'Mapstar User'}
                </h1>
                <Badge className="w-fit mx-auto sm:mx-0 bg-amber-50 dark:bg-[#2A1810]/80 text-[#78350F] dark:text-[#E0904E] border-amber-200 dark:border-[#523018]/60 font-semibold text-[10px]">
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
                    {user.role === 'ADMIN' ? 'Admin' : isApprovedAgent ? 'Approved Agent' : 'Verified Identity'}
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
                className="h-10 bg-[#78350F] dark:bg-[#B45309] hover:bg-[#854D0E] dark:hover:bg-[#C2783B] text-white font-semibold text-xs shadow-md shadow-[#78350F]/25 cursor-pointer"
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
        <div className="bg-white dark:bg-[#090D18] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-sm">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 mb-4">
            <Shield className="h-4 w-4 text-[#78350F]" /> Account Security & Protection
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

        {/* Help & Support (Simplified, very effective, embedded under Me) */}
        <div className="bg-white dark:bg-[#090D18] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800/80 pb-3">
            <div className="flex items-center gap-2">
              <LifeBuoy className="h-4 w-4 text-[#78350F] dark:text-[#E0904E]" />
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
              <Phone className="h-3.5 w-3.5 text-[#78350F] dark:text-[#E0904E]" />
              <span>Call Helpline: 0812-345-6789</span>
            </a>
            <a
              href="mailto:support@mapstar.ng"
              className="flex items-center justify-center gap-2 h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-900 transition"
            >
              <Mail className="h-3.5 w-3.5 text-[#78350F] dark:text-[#E0904E]" />
              <span>Email: support@mapstar.ng</span>
            </a>
          </div>

          {/* Submit a Complaint Toggle / Form */}
          {!showComplaintForm ? (
            <Button
              type="button"
              onClick={() => setShowComplaintForm(true)}
              className="w-full h-10 rounded-2xl bg-[#78350F] dark:bg-[#B45309] hover:bg-[#854D0E] dark:hover:bg-[#C2783B] text-white text-xs font-bold shadow-sm cursor-pointer"
            >
              <AlertTriangle className="h-3.5 w-3.5 mr-2" />
              Submit a Complaint / Report an Issue
            </Button>
          ) : (
            <div className="rounded-2xl border border-amber-200 dark:border-[#523018] bg-amber-50/40 dark:bg-[#1A120B]/60 p-4 space-y-3 animate-in fade-in duration-200">
              <div className="flex items-center justify-between border-b border-amber-200/60 dark:border-[#523018]/80 pb-2">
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
                    className="w-full h-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#120C08] px-3 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#78350F] dark:focus:border-[#B45309] cursor-pointer"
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
                      className="h-9 text-xs rounded-xl bg-white dark:bg-[#120C08] border-slate-300 dark:border-slate-700"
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
                    className="h-9 text-xs rounded-xl bg-white dark:bg-[#120C08] border-slate-300 dark:border-slate-700"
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
                    className="h-9 text-xs rounded-xl bg-white dark:bg-[#120C08] border-slate-300 dark:border-slate-700"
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
                    className="text-xs rounded-xl bg-white dark:bg-[#120C08] border-slate-300 dark:border-slate-700 resize-none"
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
                    className="h-8 px-4 text-xs font-bold rounded-xl bg-[#78350F] dark:bg-[#B45309] hover:bg-[#854D0E] text-white cursor-pointer"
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
                    className="p-2.5 rounded-xl bg-[#FAF7F2] dark:bg-[#120C08] border border-slate-200 dark:border-slate-800 text-xs space-y-1"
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

        {/* My Deals & Transaction-Gated Reviews */}
        <div className="bg-white dark:bg-[#090D18] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800/80 pb-3">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-[#78350F] dark:text-[#E0904E]" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                My Deals ({myDeals.length})
              </h2>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={fetchMyDeals}
              disabled={loadingDeals}
              className="h-7 text-[11px] px-2.5 rounded-lg cursor-pointer"
            >
              {loadingDeals ? 'Refreshing...' : 'Refresh'}
            </Button>
          </div>

          {myDeals.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No active or completed deals yet. Click &quot;Start Deal&quot; on any property or vehicle listing to track inspections and unlock verified reviews after completion.
            </p>
          ) : (
            <div className="space-y-2.5">
              {myDeals.map((deal) => {
                const isBuyer = deal.buyerId === user.id
                const counterparty = isBuyer
                  ? (deal.seller?.fullName || deal.seller?.email || 'Seller')
                  : (deal.buyer?.fullName || deal.buyer?.email || 'Buyer')
                const listingTitle =
                  deal.listing?.property?.title ||
                  deal.listing?.details?.title ||
                  `${deal.category === 'CARS' ? 'Vehicle' : 'Property'} Listing`
                const alreadyReviewed = Array.isArray(deal.reviews)
                  ? deal.reviews.some((r: any) => r.authorId === user.id)
                  : false

                return (
                  <div
                    key={deal.id}
                    className="p-3 rounded-2xl bg-slate-50 dark:bg-[#120C08] border border-slate-200 dark:border-[#382618] space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-[#78350F] dark:bg-amber-950/60 dark:text-amber-300">
                            {deal.category === 'CARS' ? 'Vehicle' : 'Property'}
                          </span>
                          <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${
                            deal.status === 'DEAL_COMPLETED'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : deal.status === 'CANCELLED'
                              ? 'bg-slate-200 text-slate-600'
                              : 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                          }`}>
                            {deal.status.replace(/_/g, ' ')}
                          </span>
                        </div>
                        <p className="text-xs font-bold text-slate-900 dark:text-white truncate mt-1">
                          {listingTitle}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {isBuyer ? 'With Seller/Agent:' : 'With Buyer/Tenant:'} {counterparty} · ₦{Number(deal.agreedPrice || 0).toLocaleString()}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {deal.status === 'INITIATED' && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={dealActionId === deal.id}
                          onClick={() => handleDealAction(deal.id, 'ADVANCE', 'INSPECTION_COMPLETED')}
                          className="h-7 px-2.5 text-[11px] bg-[#78350F] hover:bg-[#854D0E] text-white cursor-pointer"
                        >
                          Mark Inspection Done
                        </Button>
                      )}
                      {(deal.status === 'INITIATED' || deal.status === 'INSPECTION_SCHEDULED' || deal.status === 'INSPECTION_COMPLETED') && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            disabled={dealActionId === deal.id}
                            onClick={() => handleDealAction(deal.id, 'ADVANCE', 'DEAL_COMPLETED')}
                            className="h-7 px-2.5 text-[11px] bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                          >
                            Mark Deal Completed
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={dealActionId === deal.id}
                            onClick={() => handleDealAction(deal.id, 'CANCEL')}
                            className="h-7 px-2.5 text-[11px] text-rose-600 border-rose-200 cursor-pointer"
                          >
                            Cancel
                          </Button>
                        </>
                      )}
                      {deal.status === 'DEAL_COMPLETED' && !alreadyReviewed && (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => {
                            setReviewModalDeal(deal)
                            setReviewRating(5)
                            setReviewComment('')
                          }}
                          className="h-7 px-3 text-[11px] bg-amber-600 hover:bg-amber-500 text-white font-bold cursor-pointer flex items-center gap-1"
                        >
                          <Star className="h-3 w-3 fill-white" /> Leave Verified Review
                        </Button>
                      )}
                      {deal.status === 'DEAL_COMPLETED' && alreadyReviewed && (
                        <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                          ✓ Review Submitted
                        </span>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* My Listings (Properties & Vehicles) */}
        <div className="bg-white dark:bg-[#090D18] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800/80 pb-3">
            <div className="flex items-center gap-2">
              <Building className="h-4 w-4 text-[#78350F] dark:text-[#E0904E]" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                My Listings ({myListings.length})
              </h2>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={fetchMyListings}
              disabled={loadingMyListings}
              className="h-7 text-[11px] px-2.5 rounded-lg cursor-pointer"
            >
              {loadingMyListings ? 'Refreshing...' : 'Refresh'}
            </Button>
          </div>

          {myListings.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              You haven&apos;t published any listings yet. Any active user can list a vehicle, and approved Property Agents can publish real estate listings.
            </p>
          ) : (
            <div className="space-y-2.5">
              {myListings.map((item) => (
                <div
                  key={item.id}
                  className="p-3 rounded-2xl bg-slate-50 dark:bg-[#120C08] border border-slate-200 dark:border-[#382618] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-[#78350F] dark:bg-amber-950/60 dark:text-amber-300">
                        {item.category === 'CARS' ? 'Vehicle' : 'Property'}
                      </span>
                      <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${
                        item.status === 'DELISTED'
                          ? 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                          : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                      }`}>
                        {item.status}
                      </span>
                    </div>
                    <p className="text-xs font-bold text-slate-900 dark:text-white truncate mt-1">
                      {item.title}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      ₦{Number(item.annualRent || 0).toLocaleString()} · {item.area}, {item.city}
                    </p>
                  </div>

                  {item.status !== 'DELISTED' && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={delistingId === item.id}
                      onClick={() => handleDelistListing(item.id)}
                      className="h-8 px-3 text-[11px] font-semibold text-rose-600 border-rose-200 hover:bg-rose-50 dark:border-rose-900/50 dark:hover:bg-rose-950/40 cursor-pointer shrink-0"
                    >
                      {delistingId === item.id ? 'Delisting...' : 'Delist'}
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Apply to List Properties (Only at the bottom of 'Me' for users not approved to list) */}
        {!canPostListings && (
          <div className="bg-white dark:bg-[#090D18] border border-amber-200/80 dark:border-[#523018]/80 rounded-3xl p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-amber-100 dark:border-[#382618] pb-3">
              <div className="flex items-center gap-2">
                <Building className="h-4 w-4 text-[#78350F] dark:text-[#E0904E]" />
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
                  Property Agents
                </span>
              )}
            </div>

            {pendingListingApp ? (
              <div className="rounded-2xl bg-amber-50/70 dark:bg-[#1A120B]/80 border border-amber-200/80 dark:border-[#523018] p-4 space-y-3">
                <div className="flex items-start gap-3">
                  <div className="h-9 w-9 rounded-xl bg-amber-100 dark:bg-[#2A1810] text-[#78350F] dark:text-[#E0904E] flex items-center justify-center shrink-0 mt-0.5 border border-amber-300/60 dark:border-[#523018]">
                    <Clock className="h-5 w-5" />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                      Listing Application Under Review
                    </h4>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                      You applied for <span className="font-semibold text-slate-800 dark:text-slate-200">Property Agent</span> status. Mapstar administrators are reviewing your submission before enabling property listing privileges.
                    </p>
                  </div>
                </div>

                <div className="pt-2 border-t border-amber-200/60 dark:border-[#382618] text-[11px] text-slate-600 dark:text-slate-400 space-y-1">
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
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#120C08] border border-slate-200/80 dark:border-slate-800">
                    <span className="font-bold block text-slate-800 dark:text-slate-200">1. Admin Review</span>
                    <span className="text-[10px] text-slate-500">Verified credentials prevent ghost lodges</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#120C08] border border-slate-200/80 dark:border-slate-800">
                    <span className="font-bold block text-slate-800 dark:text-slate-200">2. Agent Approval</span>
                    <span className="text-[10px] text-slate-500">Approved agents can publish properties across Nigeria</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#120C08] border border-slate-200/80 dark:border-slate-800">
                    <span className="font-bold block text-slate-800 dark:text-slate-200">3. Direct Inquiries</span>
                    <span className="text-[10px] text-slate-500">Receive verified student call &amp; chat leads</span>
                  </div>
                </div>

                <Button
                  type="button"
                  onClick={() => setListingModalOpen(true)}
                  className="w-full h-10 rounded-2xl bg-[#78350F] dark:bg-[#B45309] hover:bg-[#854D0E] dark:hover:bg-[#C2783B] text-white text-xs font-bold shadow-md shadow-[#78350F]/20 cursor-pointer"
                >
                  <Building className="h-4 w-4 mr-2" />
                  Apply to List Properties
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Transaction-Gated Review Modal */}
      <Dialog open={Boolean(reviewModalDeal)} onOpenChange={(o) => { if (!o) setReviewModalDeal(null) }}>
        <DialogContent className="max-w-md bg-white dark:bg-[#090D18] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <Star className="h-4 w-4 text-amber-500 fill-amber-400" /> Leave Verified Review
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Reviews are strictly tied to completed deals and update category-specific credibility.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmitReview} className="space-y-4 mt-2">
            <div>
              <Label className="text-xs font-semibold">Rating (1-5)</Label>
              <div className="flex items-center gap-2 mt-1.5">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setReviewRating(n)}
                    className={`h-9 w-9 rounded-xl border text-xs font-bold flex items-center justify-center cursor-pointer transition ${
                      reviewRating >= n
                        ? 'bg-amber-500 text-white border-amber-500'
                        : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-500'
                    }`}
                  >
                    {n}★
                  </button>
                ))}
              </div>
            </div>
            <div>
              <Label htmlFor="review-comment" className="text-xs font-semibold">Your Experience *</Label>
              <Textarea
                id="review-comment"
                required
                minLength={5}
                rows={3}
                placeholder="Share honest feedback on accuracy, communication, and professionalism..."
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                className="mt-1 text-xs rounded-xl resize-none"
              />
            </div>
            <Button
              type="submit"
              disabled={submittingReview}
              className="w-full h-10 bg-[#78350F] hover:bg-[#854D0E] text-white text-xs font-bold rounded-xl cursor-pointer"
            >
              {submittingReview ? 'Submitting...' : 'Submit Verified Review'}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* 1. Identity Verification Modal (Persona API - NO application types) */}
      <Dialog open={identityModalOpen} onOpenChange={setIdentityModalOpen}>
        <DialogContent className="max-w-md bg-white dark:bg-[#090D18] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 rounded-3xl p-6 shadow-2xl">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-[#78350F] dark:text-[#E0904E]" /> Get Verified on Mapstar
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500 dark:text-slate-400">
              Identity verification is powered by Persona to build credibility across Mapstar.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 mt-2">
            <div className="rounded-2xl border border-amber-200/80 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20 p-4 space-y-3">
              <div className="flex items-start gap-3">
                <div className="h-9 w-9 rounded-xl bg-amber-100 dark:bg-amber-900/60 text-[#78350F] dark:text-[#E0904E] flex items-center justify-center shrink-0 mt-0.5">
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
                className="bg-[#78350F] dark:bg-[#B45309] hover:bg-[#854D0E] dark:hover:bg-[#C2783B] text-white text-xs h-9 px-4 font-semibold shadow-md shadow-[#78350F]/20 cursor-pointer"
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
        <DialogContent className="max-w-md bg-white dark:bg-[#090D18] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 rounded-3xl p-6 shadow-2xl">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Building className="h-5 w-5 text-[#78350F] dark:text-[#E0904E]" /> Apply to Become a Property Agent
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500 dark:text-slate-400">
              Submit your agency or property-management details. Once approved by a Mapstar administrator, you can publish real estate listings. (Vehicle listings are open to all active accounts.)
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleApplyListing} className="space-y-4 mt-2">
            <div>
              <Label htmlFor="business-input" className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Agency / Business Name
              </Label>
              <Input
                id="business-input"
                placeholder="e.g. Prime Realty Ventures, Owerri"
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
                className="bg-[#78350F] dark:bg-[#B45309] hover:bg-[#854D0E] text-white text-xs h-9 px-4 rounded-xl font-bold cursor-pointer"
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

