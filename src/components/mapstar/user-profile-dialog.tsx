'use client'

import React, { useState, useEffect } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import {
  MessageSquare,
  Phone,
  Video,
  ShieldCheck,
  CheckCircle2,
  Mail,
  Calendar,
  Building,
  User,
  Copy,
  ExternalLink,
  Lock,
  Flag,
  Loader2,
  AlertTriangle,
  Car,
  Star,
} from 'lucide-react'
import { toast } from 'sonner'
import IntegrityScoreCard, { type IntegrityScoreData } from '@/components/mapstar/integrity-score-card'
import { requestCallMediaPermission } from '@/lib/native-calls'
import { AuthedUser } from '@/components/mapstar/login-signup-dialog'

export interface UserProfileData {
  id: string
  fullName: string
  email?: string
  phone?: string
  hasPhone?: boolean
  phoneVisibility?: string
  canRevealPhone?: boolean
  role?: string
  status?: 'ACTIVE' | 'SUSPENDED' | 'BANNED'
  suspensionReason?: string | null
  avatarUrl?: string | null
  identityVerified?: boolean
  ninVerified?: boolean
  bvnVerified?: boolean
  createdAt?: string
  listingsCount?: number
  bio?: string
}

interface UserProfileDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  profileUser: UserProfileData | null
  loading?: boolean
  currentUser: AuthedUser | null
  onStartDM?: (targetUser: UserProfileData) => void
  onStartCall?: (targetUser: UserProfileData, opts?: { video?: boolean }) => void
  onOpenAuth?: (mode?: 'login' | 'signup') => void
}

export default function UserProfileDialog({
  open,
  onOpenChange,
  profileUser,
  loading = false,
  currentUser,
  onStartDM,
  onStartCall,
  onOpenAuth,
}: UserProfileDialogProps) {
  const [showReportForm, setShowReportForm] = useState(false)
  const [reportReason, setReportReason] = useState('Scam or fake listing')
  const [reportDetails, setReportDetails] = useState('')
  const [submittingReport, setSubmittingReport] = useState(false)
  const [reputation, setReputation] = useState<{ REAL_ESTATE?: any; CARS?: any }>({})
  const [integrity, setIntegrity] = useState<IntegrityScoreData | null>(null)
  const [reviews, setReviews] = useState<any[]>([])
  const [reviewTab, setReviewTab] = useState<'REAL_ESTATE' | 'CARS'>('REAL_ESTATE')
  const [revealedPhone, setRevealedPhone] = useState<string | null>(null)
  const [revealingPhone, setRevealingPhone] = useState(false)
  const [revealError, setRevealError] = useState<string | null>(null)

  useEffect(() => {
    setRevealedPhone(null)
    setRevealError(null)
  }, [open, profileUser?.id])

  async function handleRevealPhone() {
    if (!profileUser?.id) return
    if (!currentUser && profileUser.phoneVisibility !== 'EVERYONE' && onOpenAuth) {
      onOpenAuth('login')
      return
    }
    setRevealingPhone(true)
    setRevealError(null)
    try {
      const res = await fetch('/api/privacy/phone/reveal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetUserId: profileUser.id }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data.ok && data.phone) {
        setRevealedPhone(data.phone)
      } else {
        setRevealError(data.error || 'Unable to reveal phone number.')
        toast.error(data.error || 'Unable to reveal phone number.')
      }
    } catch {
      setRevealError('Network error while revealing phone number.')
    } finally {
      setRevealingPhone(false)
    }
  }

  useEffect(() => {
    setShowReportForm(false)
    setReportDetails('')
    setReportReason('Scam or fake listing')
  }, [open, profileUser?.id])

  useEffect(() => {
    if (!open || !profileUser?.id) return
    let cancelled = false
    fetch(`/api/reputation?userId=${encodeURIComponent(profileUser.id)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled) {
          const map: { REAL_ESTATE?: any; CARS?: any } = {}
          // Current /api/reputation shape: credibility keyed by category.
          const credibility = data?.credibility
          if (credibility && typeof credibility === 'object') {
            for (const cat of ['REAL_ESTATE', 'CARS'] as const) {
              const source = credibility[cat]
              if (source) {
                map[cat] = {
                  ...source,
                  averageRating: source.overallRating,
                  completedDeals: source.completedDealsCount,
                }
              }
            }
          }
          // Legacy shape retained for compatibility with older responses.
          if (Array.isArray(data?.profiles)) {
            for (const p of data.profiles) {
              if (p.category === 'REAL_ESTATE') map.REAL_ESTATE = p
              if (p.category === 'CARS') map.CARS = p
            }
          }
          setReputation(map)
          setIntegrity(data?.integrity || null)
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [open, profileUser?.id])

  useEffect(() => {
    if (!open || !profileUser?.id) return
    let cancelled = false
    fetch(`/api/reviews?userId=${encodeURIComponent(profileUser.id)}&category=${reviewTab}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data?.reviews) {
          setReviews(data.reviews)
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [open, profileUser?.id, reviewTab])

  if (!profileUser) return null

  const isMe = currentUser?.id === profileUser.id
  // Members cannot start a DM or call with Mapstar Admin. Admin can contact
  // users, and approved sellers keep listing-support access.
  // Only Admin can contact another Admin. Every other role is blocked from
  // messaging or calling a Mapstar Admin account.
  const isMemberBlockedFromAdmin =
    Boolean(currentUser) && currentUser?.role !== 'ADMIN' && profileUser.role === 'ADMIN'
  const isVerified = Boolean(
    profileUser.identityVerified ?? (profileUser.ninVerified || profileUser.bvnVerified)
  )
  const initial = (profileUser.fullName || profileUser.email || 'U').charAt(0).toUpperCase()

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!currentUser) {
      if (onOpenAuth) onOpenAuth('login')
      return
    }
    if (isMe) {
      toast.info('You cannot report your own account.')
      return
    }
    setSubmittingReport(true)
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'report-user',
          targetUserId: profileUser.id,
          targetUserName: profileUser.fullName,
          targetUserEmail: profileUser.email,
          targetUserRole: profileUser.role,
          reason: reportReason,
          details: reportDetails.trim(),
        }),
      })
      const data = await res.json()
      if (res.ok && data.success) {
        toast.success(data.message || 'User report submitted to Mapstar Trust & Safety.')
        setShowReportForm(false)
        setReportDetails('')
      } else {
        toast.error(data.error || 'Failed to submit user report')
      }
    } catch (err: any) {
      toast.error('Error submitting report: ' + (err?.message || 'Unknown error'))
    } finally {
      setSubmittingReport(false)
    }
  }

  const copyToClipboard = (text: string, label: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(text)
      toast.success(`${label} copied to clipboard`)
    }
  }

  const handleMessageClick = () => {
    if (!currentUser && onOpenAuth) {
      onOpenAuth('login')
      return
    }
    if (isMe) {
      toast.info('You cannot send a direct message to yourself.')
      return
    }
    if (isMemberBlockedFromAdmin) {
      toast.info('Direct messages to Mapstar Admin are not allowed. Please use Help & Support.')
      return
    }
    onOpenChange(false)
    if (onStartDM) {
      onStartDM(profileUser)
    }
  }

  const handleCallClick = async (video = false) => {
    if (!currentUser && onOpenAuth) {
      onOpenAuth('login')
      return
    }
    if (isMe) {
      toast.info('You cannot call yourself.')
      return
    }
    if (isMemberBlockedFromAdmin) {
      toast.info('Calls to Mapstar Admin are not allowed.')
      return
    }
    // Ask for mic/camera right here, inside the tap gesture.
    if (!(await requestCallMediaPermission(video))) return
    onOpenChange(false)
    if (onStartCall) {
      onStartCall(profileUser, { video })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto p-0 rounded-3xl bg-[#F6F9FF] dark:bg-[#101A2B] border border-[#DCE7F7] dark:border-[#223250] text-[#0F1B2D] dark:text-[#EAF2FF] shadow-2xl">
        <DialogHeader className="sr-only">
          <DialogTitle>{profileUser.fullName || 'User Profile'}</DialogTitle>
        </DialogHeader>

        {/* WhatsApp-Style Hero Header */}
        <div className="relative bg-gradient-to-br from-[#3B6FE0] via-[#2A54BF] to-[#1E3355] p-6 pt-8 pb-10 text-white flex flex-col items-center justify-center">
          {/* Avatar Container */}
          <div className="relative">
            {profileUser.avatarUrl ? (
              <img
                src={profileUser.avatarUrl}
                alt={profileUser.fullName}
                className="h-24 w-24 rounded-full object-cover border-4 border-white/90 shadow-xl"
              />
            ) : (
              <div className="h-24 w-24 rounded-full bg-amber-100 text-[#3B6FE0] border-4 border-white/90 shadow-xl flex items-center justify-center text-3xl font-extrabold">
                {initial}
              </div>
            )}
            {isVerified && (
              <div
                className="absolute bottom-1 right-1 bg-emerald-500 text-white p-1 rounded-full shadow-md border-2 border-white"
                title="Verified Identity"
              >
                <CheckCircle2 className="h-4 w-4" />
              </div>
            )}
          </div>

          {/* User Name & Role */}
          <h3 className="mt-3 text-lg font-extrabold flex items-center gap-1.5 text-center text-white">
            <span>{profileUser.fullName || 'Mapstar User'}</span>
          </h3>

          <div className="flex items-center gap-2 mt-1">
            {profileUser.status && profileUser.status !== 'ACTIVE' && (
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                profileUser.status === 'BANNED'
                  ? 'bg-rose-950/80 text-rose-300 border-rose-600'
                  : 'bg-amber-950/80 text-amber-300 border-amber-600'
              }`}>
                {profileUser.status}
              </span>
            )}
            {isVerified && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 flex items-center gap-1">
                <ShieldCheck className="h-3 w-3" /> Verified
              </span>
            )}
          </div>
        </div>

        {/* WhatsApp Quick Actions Bar */}
        <div className="bg-white dark:bg-[#0B1220] border-b border-[#DCE7F7]/70 dark:border-[#14213A] px-4 py-3 flex items-center justify-around">
          <button
            onClick={handleMessageClick}
            disabled={isMe || isMemberBlockedFromAdmin}
            title={isMemberBlockedFromAdmin ? 'You cannot message Mapstar Admin' : 'Send a direct message'}
            className="flex flex-col items-center gap-1 text-[#3B6FE0] dark:text-amber-400 hover:opacity-80 transition disabled:opacity-40 cursor-pointer"
          >
            <div className="h-10 w-10 rounded-full bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-900/60 flex items-center justify-center shadow-xs">
              <MessageSquare className="h-5 w-5" />
            </div>
            <span className="text-[11px] font-bold">Message</span>
          </button>

          <button
            onClick={() => handleCallClick(false)}
            disabled={isMe || isMemberBlockedFromAdmin}
            title={isMemberBlockedFromAdmin ? 'You cannot call Mapstar Admin' : 'Start an in-app voice call'}
            className="flex flex-col items-center gap-1 text-emerald-600 dark:text-emerald-400 hover:opacity-80 transition disabled:opacity-40 cursor-pointer"
          >
            <div className="h-10 w-10 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900/60 flex items-center justify-center shadow-xs">
              <Phone className="h-5 w-5" />
            </div>
            <span className="text-[11px] font-bold">Audio Call</span>
          </button>

          <button
            onClick={() => handleCallClick(true)}
            disabled={isMe || isMemberBlockedFromAdmin}
            title={isMemberBlockedFromAdmin ? 'You cannot call Mapstar Admin' : 'Start an in-app video call'}
            className="flex flex-col items-center gap-1 text-[#3B6FE0] dark:text-[#7FA8FF] hover:opacity-80 transition disabled:opacity-40 cursor-pointer"
          >
            <div className="h-10 w-10 rounded-full bg-[#EAF0FE] dark:bg-[#16233A] border border-[#DCE7F7] dark:border-[#223250] flex items-center justify-center shadow-xs">
              <Video className="h-5 w-5" />
            </div>
            <span className="text-[11px] font-bold">Video Call</span>
          </button>

          {(profileUser.phone || revealedPhone) && (
            <button
              onClick={() => copyToClipboard((revealedPhone || profileUser.phone)!, 'Phone number')}
              className="flex flex-col items-center gap-1 text-[#5F7291] dark:text-[#93A7C4] hover:opacity-80 transition cursor-pointer"
            >
              <div className="h-10 w-10 rounded-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center shadow-xs">
                <Copy className="h-5 w-5" />
              </div>
              <span className="text-[11px] font-bold">Copy Info</span>
            </button>
          )}

          {!isMe && profileUser.role !== 'ADMIN' && (
            <button
              onClick={() => {
                if (!currentUser && onOpenAuth) {
                  onOpenAuth('login')
                  return
                }
                setShowReportForm((prev) => !prev)
              }}
              className="flex flex-col items-center gap-1 text-rose-600 dark:text-rose-400 hover:opacity-80 transition cursor-pointer"
            >
              <div className={`h-10 w-10 rounded-full border flex items-center justify-center shadow-xs ${
                showReportForm
                  ? 'bg-rose-600 text-white border-rose-600'
                  : 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-900/60'
              }`}>
                <Flag className="h-5 w-5" />
              </div>
              <span className="text-[11px] font-bold">Report</span>
            </button>
          )}
        </div>

        {/* Inline Report User Form (WhatsApp-style Report Contact) */}
        {showReportForm && !isMe && (
          <form
            onSubmit={handleReportSubmit}
            className="mx-4 mt-3 p-3.5 rounded-2xl bg-rose-50/90 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 space-y-2.5 text-xs"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 font-bold text-rose-800 dark:text-rose-300">
                <AlertTriangle className="h-4 w-4 text-rose-600" />
                <span>Report {profileUser.fullName || 'User'} to Trust &amp; Safety</span>
              </div>
              <button
                type="button"
                onClick={() => setShowReportForm(false)}
                className="text-[11px] font-semibold text-rose-700 dark:text-rose-300 hover:underline cursor-pointer"
              >
                Cancel
              </button>
            </div>

            <div>
              <label className="text-[11px] font-bold text-[#0F1B2D] dark:text-slate-200 block mb-1">
                Reason for Report
              </label>
              <select
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                className="w-full h-8 px-2.5 rounded-xl bg-white dark:bg-[#0B1220] border border-rose-200 dark:border-rose-900/60 text-xs text-[#0F1B2D] dark:text-slate-100 outline-none"
              >
                <option value="Scam or fake listing">Scam or fake listing</option>
                <option value="Harassment or abusive language">Harassment or abusive language</option>
                <option value="Spam or unauthorized advertising">Spam or unauthorized advertising</option>
                <option value="Impersonation or fake identity">Impersonation or fake identity</option>
                <option value="Suspicious payment request">Suspicious payment request</option>
                <option value="Other policy violation">Other policy violation</option>
              </select>
            </div>

            <div>
              <label className="text-[11px] font-bold text-[#0F1B2D] dark:text-slate-200 block mb-1">
                Additional Details (Optional)
              </label>
              <textarea
                rows={2}
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                placeholder="Describe what happened so Mapstar Admin can investigate..."
                className="w-full p-2 rounded-xl bg-white dark:bg-[#0B1220] border border-rose-200 dark:border-rose-900/60 text-xs text-[#0F1B2D] dark:text-slate-100 placeholder:text-[#5F7291] outline-none"
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="submit"
                size="sm"
                disabled={submittingReport}
                className="h-8 px-3.5 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-xl cursor-pointer inline-flex items-center gap-1.5"
              >
                {submittingReport ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Submitting…</span>
                  </>
                ) : (
                  <>
                    <Flag className="h-3.5 w-3.5" />
                    <span>Submit User Report</span>
                  </>
                )}
              </Button>
            </div>
          </form>
        )}

        {/* Profile Details Cards */}
        <div className="p-4 space-y-3 max-h-[48vh] overflow-y-auto">
          {/* About / Bio Section */}
          <div className="p-3 bg-white dark:bg-[#0B1220] rounded-2xl border border-[#DCE7F7]/70 dark:border-[#14213A] space-y-1">
            <span className="text-[10px] font-bold text-[#5F7291] uppercase tracking-wider block">
              About
            </span>
            <p className="text-xs text-[#0F1B2D] dark:text-[#EAF2FF] leading-relaxed">
              {profileUser.bio ||
                (profileUser.role === 'AGENT'
                  ? 'Verified Seller on Mapstar Marketplace.'
                  : 'Member on Mapstar Marketplace.')}
            </p>
          </div>

          {/* Mapstar Integrity Score (MIS) — sellers only; the card shows
              its skeleton structure while the score loads */}
          {(profileUser.role === 'ADMIN' ||
            profileUser.role === 'AGENT' ||
            profileUser.role === 'LANDLORD' ||
            (profileUser as any).agentApprovalStatus === 'APPROVED' ||
            ((profileUser as any).approvedCategories?.length ?? 0) > 0) && (
            <IntegrityScoreCard userId={profileUser.id} initialData={integrity} compact />
          )}

          {/* Contact Details */}
          <div className="p-3 bg-white dark:bg-[#0B1220] rounded-2xl border border-[#DCE7F7]/70 dark:border-[#14213A] space-y-2.5">
            <span className="text-[10px] font-bold text-[#5F7291] uppercase tracking-wider block">
              Contact & Info
            </span>

            {(profileUser.phone || revealedPhone) ? (
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <Phone className="h-3.5 w-3.5 text-[#3B6FE0] dark:text-amber-400" />
                  <span className="font-semibold">{revealedPhone || profileUser.phone}</span>
                </div>
                <div className="flex items-center gap-2">
                  <a
                    href={`tel:${revealedPhone || profileUser.phone}`}
                    className="text-[10px] font-bold text-emerald-600 underline hover:text-emerald-700"
                  >
                    Call
                  </a>
                  <button
                    onClick={() => copyToClipboard((revealedPhone || profileUser.phone)!, 'Phone number')}
                    className="text-[10px] font-bold text-[#3B6FE0] underline hover:text-amber-700 cursor-pointer"
                  >
                    Copy
                  </button>
                </div>
              </div>
            ) : profileUser.hasPhone && profileUser.canRevealPhone ? (
              <div className="flex items-center justify-between text-xs gap-2">
                <div className="flex items-center gap-2 text-[#5F7291]">
                  <Phone className="h-3.5 w-3.5 text-[#3B6FE0] dark:text-amber-400" />
                  <span>Phone hidden for privacy</span>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={revealingPhone}
                  onClick={handleRevealPhone}
                  className="h-7 px-2.5 text-[11px] font-semibold rounded-xl cursor-pointer"
                >
                  {revealingPhone ? 'Revealing...' : 'Show Phone Number'}
                </Button>
              </div>
            ) : profileUser.hasPhone ? (
              <div className="text-[11px] text-[#5F7291] dark:text-[#93A7C4] flex items-center gap-2">
                <Lock className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                <span>{revealError || 'Phone number is private. Use Message or Voice Call.'}</span>
              </div>
            ) : null}

            {profileUser.email && (
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 truncate">
                  <Mail className="h-3.5 w-3.5 text-[#3B6FE0] dark:text-amber-400 shrink-0" />
                  <span className="truncate">{profileUser.email}</span>
                </div>
                <button
                  onClick={() => copyToClipboard(profileUser.email!, 'Email address')}
                  className="text-[10px] font-bold text-[#3B6FE0] underline hover:text-amber-700 shrink-0 ml-2 cursor-pointer"
                >
                  Copy
                </button>
              </div>
            )}

            {profileUser.createdAt && (
              <div className="flex items-center gap-2 text-xs text-[#5F7291] pt-1 border-t border-[#DCE7F7]/50">
                <Calendar className="h-3.5 w-3.5 text-[#5F7291]" />
                <span>
                  Member since {new Date(profileUser.createdAt).toLocaleDateString([], { month: 'short', year: 'numeric' })}
                </span>
              </div>
            )}
          </div>

          {/* Category-Specific Credibility Cards */}
          <div className="grid grid-cols-2 gap-2">
            <div className="p-2.5 bg-white dark:bg-[#0B1220] rounded-2xl border border-[#DCE7F7]/70 dark:border-[#14213A]">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#3B6FE0] dark:text-[#7FA8FF]">
                <Building className="h-3.5 w-3.5" />
                <span>Property Seller</span>
              </div>
              <p className="text-[11px] text-[#5F7291] dark:text-[#93A7C4] mt-1">
                {reputation.REAL_ESTATE?.reviewCount > 0
                  ? `${Number(reputation.REAL_ESTATE.averageRating || 0).toFixed(1)}★ (${reputation.REAL_ESTATE.reviewCount} reviews) · ${reputation.REAL_ESTATE.completedDeals || 0} deals`
                  : `${reputation.REAL_ESTATE?.completedDeals || 0} completed deals`}
              </p>
            </div>
            <div className="p-2.5 bg-white dark:bg-[#0B1220] rounded-2xl border border-[#DCE7F7]/70 dark:border-[#14213A]">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                <Car className="h-3.5 w-3.5" />
                <span>Vehicle Seller</span>
              </div>
              <p className="text-[11px] text-[#5F7291] dark:text-[#93A7C4] mt-1">
                {reputation.CARS?.reviewCount > 0
                  ? `${Number(reputation.CARS.averageRating || 0).toFixed(1)}★ (${reputation.CARS.reviewCount} reviews) · ${reputation.CARS.completedDeals || 0} deals`
                  : `${reputation.CARS?.completedDeals || 0} completed deals`}
              </p>
            </div>
          </div>

          {/* Verified Reviews */}
          <div className="p-3 bg-white dark:bg-[#0B1220] rounded-2xl border border-[#DCE7F7]/70 dark:border-[#14213A] space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold text-[#5F7291] uppercase tracking-wider">
                Verified Reviews
              </span>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => setReviewTab('REAL_ESTATE')}
                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold cursor-pointer ${
                    reviewTab === 'REAL_ESTATE'
                      ? 'bg-[#3B6FE0] text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Property
                </button>
                <button
                  type="button"
                  onClick={() => setReviewTab('CARS')}
                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold cursor-pointer ${
                    reviewTab === 'CARS'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Vehicle
                </button>
              </div>
            </div>
            {reviews.length === 0 ? (
              <p className="text-[11px] text-[#5F7291] dark:text-[#93A7C4]">
                No verified {reviewTab === 'CARS' ? 'vehicle' : 'property'} seller reviews yet.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-28 overflow-y-auto">
                {reviews.slice(0, 5).map((rev) => (
                  <div key={rev.id} className="text-[11px] border-t border-slate-100 dark:border-slate-800 pt-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#0F1B2D] dark:text-white">
                        {rev.reviewer?.fullName || 'Verified Buyer'}
                      </span>
                      <span className="flex items-center gap-0.5 text-amber-500 font-bold">
                        <Star className="h-3 w-3 fill-amber-400 text-amber-400" /> {rev.rating}
                      </span>
                    </div>
                    {rev.comment && (
                      <p className="text-[#5F7291] dark:text-[#93A7C4] mt-0.5">{rev.comment}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Privacy & Safety Note */}
          <div className="flex items-center justify-center gap-1.5 text-[10px] text-[#5F7291] text-center pt-1">
            <Lock className="h-3 w-3 text-emerald-600" />
            <span>Mapstar Trust & Safety End-to-End Verified</span>
          </div>
        </div>

        {/* Admin Moderation Panel (visible only to Mapstar Admin) */}
        {currentUser?.role === 'ADMIN' && !isMe && (
          <div className="p-3.5 bg-slate-900 border-t border-slate-800 text-slate-100 flex items-center justify-between gap-2">
            <div className="text-xs">
              <span className="font-bold text-amber-400 block text-[11px]">Admin Moderation</span>
              <span className="text-[10px] text-slate-400">Account: {profileUser.status || 'ACTIVE'}</span>
            </div>
            <div className="flex items-center gap-1.5">
              {profileUser.status === 'ACTIVE' || !profileUser.status ? (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={async () => {
                      const reason = prompt('Reason for suspension:', 'Community policy review')
                      if (reason !== null) {
                        try {
                          const res = await fetch('/api/admin/users', {
                            method: 'PATCH',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ id: profileUser.id, status: 'SUSPENDED', suspensionReason: reason }),
                          })
                          if (res.ok) {
                            toast.success('User account suspended')
                            profileUser.status = 'SUSPENDED'
                            profileUser.suspensionReason = reason
                          }
                        } catch {}
                      }
                    }}
                    className="h-7 px-2.5 text-[11px] bg-amber-950/70 border-amber-800 text-amber-300 hover:bg-amber-900 cursor-pointer"
                  >
                    Suspend
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={async () => {
                      const reason = prompt('Reason for permanent ban:', 'Terms of service violation')
                      if (reason !== null) {
                        try {
                          const res = await fetch('/api/admin/users', {
                            method: 'PATCH',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ id: profileUser.id, status: 'BANNED', suspensionReason: reason }),
                          })
                          if (res.ok) {
                            toast.success('User account banned')
                            profileUser.status = 'BANNED'
                            profileUser.suspensionReason = reason
                          }
                        } catch {}
                      }
                    }}
                    className="h-7 px-2.5 text-[11px] bg-rose-950/70 border-rose-800 text-rose-300 hover:bg-rose-900 cursor-pointer"
                  >
                    Ban
                  </Button>
                </>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    try {
                      const res = await fetch('/api/admin/users', {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ id: profileUser.id, status: 'ACTIVE' }),
                      })
                      if (res.ok) {
                        toast.success('User account reinstated to Active')
                        profileUser.status = 'ACTIVE'
                        profileUser.suspensionReason = null
                      }
                    } catch {}
                  }}
                  className="h-7 px-2.5 text-[11px] bg-emerald-950/70 border-emerald-800 text-emerald-300 hover:bg-emerald-900 cursor-pointer"
                >
                  Reinstate
                </Button>
              )}
            </div>
          </div>
        )}

        {/* Footer Close */}
        <div className="p-3 bg-white dark:bg-[#101A2B] border-t border-[#DCE7F7]/70 dark:border-[#223250] flex justify-end">
          <Button
            size="sm"
            onClick={() => onOpenChange(false)}
            className="h-8 px-4 bg-[#3B6FE0] hover:bg-[#2A54BF] text-white font-bold text-xs rounded-xl cursor-pointer"
          >
            Close
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
