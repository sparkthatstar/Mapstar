'use client'

import React, { useEffect, useState } from 'react'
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
  ShieldCheck,
  CheckCircle2,
  Mail,
  Calendar,
  Building,
  User,
  Copy,
  ExternalLink,
  Lock,
  Star,
  Car,
} from 'lucide-react'
import { toast } from 'sonner'
import { AuthedUser } from '@/components/mapstar/login-signup-dialog'

export interface UserProfileData {
  id: string
  fullName: string
  email?: string
  phone?: string
  role?: string
  status?: 'ACTIVE' | 'SUSPENDED' | 'BANNED'
  suspensionReason?: string | null
  avatarUrl?: string | null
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
  onStartCall?: (targetUser: UserProfileData) => void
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
  const [repData, setRepData] = useState<any>(null)
  const [repLoading, setRepLoading] = useState(false)
  const [reviewsCategory, setReviewsCategory] = useState<'REAL_ESTATE' | 'CARS'>('REAL_ESTATE')
  const [reviews, setReviews] = useState<any[]>([])

  useEffect(() => {
    if (!open || !profileUser?.id) {
      setRepData(null)
      setReviews([])
      return
    }
    let cancelled = false
    setRepLoading(true)
    Promise.all([
      fetch(`/api/reputation?userId=${encodeURIComponent(profileUser.id)}`).then((r) => (r.ok ? r.json() : null)),
      fetch(`/api/reviews?userId=${encodeURIComponent(profileUser.id)}&category=${reviewsCategory}`).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([rep, rev]) => {
        if (!cancelled) {
          if (rep?.ok) setRepData(rep)
          if (rev?.ok) setReviews(rev.reviews || [])
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setRepLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, profileUser?.id, reviewsCategory])

  if (!profileUser) return null

  const isMe = currentUser?.id === profileUser.id
  const isVerified = Boolean(profileUser.ninVerified || profileUser.bvnVerified)
  const initial = (profileUser.fullName || profileUser.email || 'U').charAt(0).toUpperCase()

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
    onOpenChange(false)
    if (onStartDM) {
      onStartDM(profileUser)
    }
  }

  const handleCallClick = () => {
    if (!currentUser && onOpenAuth) {
      onOpenAuth('login')
      return
    }
    if (isMe) {
      toast.info('You cannot call yourself.')
      return
    }
    onOpenChange(false)
    if (onStartCall) {
      onStartCall(profileUser)
    }
  }

  const roleBadgeColor = () => {
    switch (profileUser.role) {
      case 'ADMIN':
        return 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300'
      case 'LANDLORD':
        return 'bg-amber-100 text-[#78350F] border-amber-300 dark:bg-amber-950/60 dark:text-amber-300'
      case 'AGENT':
        return 'bg-purple-100 text-purple-800 border-purple-300 dark:bg-purple-950/60 dark:text-purple-300'
      default:
        return 'bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-950/60 dark:text-blue-300'
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md p-0 overflow-hidden rounded-3xl bg-[#FAF7F2] dark:bg-[#1A120B] border border-[#E5DAC8] dark:border-[#382618] text-[#271810] dark:text-[#FAF6F0] shadow-2xl">
        <DialogHeader className="sr-only">
          <DialogTitle>{profileUser.fullName || 'User Profile'}</DialogTitle>
        </DialogHeader>

        {/* WhatsApp-Style Hero Header */}
        <div className="relative bg-gradient-to-br from-[#78350F] via-[#854D0E] to-[#451A03] p-6 pt-8 pb-10 text-white flex flex-col items-center justify-center">
          {/* Avatar Container */}
          <div className="relative">
            {profileUser.avatarUrl ? (
              <img
                src={profileUser.avatarUrl}
                alt={profileUser.fullName}
                className="h-24 w-24 rounded-full object-cover border-4 border-white/90 shadow-xl"
              />
            ) : (
              <div className="h-24 w-24 rounded-full bg-amber-100 text-[#78350F] border-4 border-white/90 shadow-xl flex items-center justify-center text-3xl font-extrabold">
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
            {profileUser.role === 'ADMIN' && (
              <span className="text-[10px] bg-rose-600 text-white px-1.5 py-0.5 rounded-full font-bold">
                ADMIN
              </span>
            )}
          </h3>

          <div className="flex items-center gap-2 mt-1">
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${roleBadgeColor()}`}
            >
              {profileUser.role || 'TENANT'}
            </span>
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
        <div className="bg-white dark:bg-[#120C08] border-b border-[#E5DAC8]/70 dark:border-[#2D1B10] px-4 py-3 flex items-center justify-around">
          <button
            onClick={handleMessageClick}
            disabled={isMe}
            className="flex flex-col items-center gap-1 text-[#78350F] dark:text-amber-400 hover:opacity-80 transition disabled:opacity-40 cursor-pointer"
          >
            <div className="h-10 w-10 rounded-full bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-900/60 flex items-center justify-center shadow-xs">
              <MessageSquare className="h-5 w-5" />
            </div>
            <span className="text-[11px] font-bold">Message</span>
          </button>

          <button
            onClick={handleCallClick}
            disabled={isMe}
            className="flex flex-col items-center gap-1 text-emerald-600 dark:text-emerald-400 hover:opacity-80 transition disabled:opacity-40 cursor-pointer"
          >
            <div className="h-10 w-10 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900/60 flex items-center justify-center shadow-xs">
              <Phone className="h-5 w-5" />
            </div>
            <span className="text-[11px] font-bold">Audio Call</span>
          </button>

          {profileUser.phone && (
            <button
              onClick={() => copyToClipboard(profileUser.phone!, 'Phone number')}
              className="flex flex-col items-center gap-1 text-[#7C6859] dark:text-[#B8A598] hover:opacity-80 transition cursor-pointer"
            >
              <div className="h-10 w-10 rounded-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center shadow-xs">
                <Copy className="h-5 w-5" />
              </div>
              <span className="text-[11px] font-bold">Copy Info</span>
            </button>
          )}
        </div>

        {/* Profile Details Cards */}
        <div className="p-4 space-y-3 max-h-[48vh] overflow-y-auto">
          {/* About / Bio Section */}
          <div className="p-3 bg-white dark:bg-[#120C08] rounded-2xl border border-[#E5DAC8]/70 dark:border-[#2D1B10] space-y-1">
            <span className="text-[10px] font-bold text-[#7C6859] uppercase tracking-wider block">
              About
            </span>
            <p className="text-xs text-[#271810] dark:text-[#FAF6F0] leading-relaxed">
              {repData?.agent?.bio ||
                profileUser.bio ||
                (repData?.agent?.approvalStatus === 'APPROVED'
                  ? `Approved Property Agent${repData.agent.agencyName ? ` · ${repData.agent.agencyName}` : ''} on Mapstar.`
                  : 'Member on Mapstar Marketplace.')}
            </p>
          </div>

          {/* Evidence-Based Category-Specific Credibility */}
          <div className="p-3 bg-white dark:bg-[#120C08] rounded-2xl border border-[#E5DAC8]/70 dark:border-[#2D1B10] space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold text-[#7C6859] uppercase tracking-wider">
                Marketplace Credibility
              </span>
              {repData?.agent?.approvalStatus === 'APPROVED' && (
                <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                  Approved Property Agent
                </span>
              )}
            </div>

            {repLoading ? (
              <p className="text-[11px] text-[#7C6859]">Loading credibility records...</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {/* Real Estate Credibility */}
                <div className="rounded-xl border border-[#E5DAC8]/70 dark:border-[#2D1B10] bg-[#FAF7F2] dark:bg-[#1A120B] p-2.5 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-[#78350F] dark:text-[#E0904E] flex items-center gap-1">
                      <Building className="h-3 w-3" /> Property Agent
                    </span>
                    <span className="text-[9px] font-semibold px-1.5 py-0.2 rounded bg-white dark:bg-[#120C08] border border-[#E5DAC8] dark:border-[#382618]">
                      {repData?.credibility?.REAL_ESTATE?.tier || 'NEW'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 text-xs font-bold text-[#271810] dark:text-[#FAF6F0]">
                    <Star className="h-3.5 w-3.5 text-amber-500 fill-amber-400" />
                    {repData?.credibility?.REAL_ESTATE?.overallRating !== null &&
                    repData?.credibility?.REAL_ESTATE?.overallRating !== undefined ? (
                      <span>
                        {Number(repData.credibility.REAL_ESTATE.overallRating).toFixed(1)} (
                        {repData.credibility.REAL_ESTATE.reviewCount} reviews)
                      </span>
                    ) : (
                      <span className="text-[11px] font-medium text-[#7C6859]">No reviews yet</span>
                    )}
                  </div>
                  <div className="text-[10px] text-[#7C6859] dark:text-[#B8A598]">
                    {repData?.credibility?.REAL_ESTATE?.completedDealsCount ?? 0} completed deals ·{' '}
                    {repData?.credibility?.REAL_ESTATE?.activeListingsCount ?? 0} active listings
                  </div>
                </div>

                {/* Vehicle Seller Credibility */}
                <div className="rounded-xl border border-[#E5DAC8]/70 dark:border-[#2D1B10] bg-[#FAF7F2] dark:bg-[#1A120B] p-2.5 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-[#78350F] dark:text-[#E0904E] flex items-center gap-1">
                      <Car className="h-3 w-3" /> Vehicle Seller
                    </span>
                    <span className="text-[9px] font-semibold px-1.5 py-0.2 rounded bg-white dark:bg-[#120C08] border border-[#E5DAC8] dark:border-[#382618]">
                      {repData?.credibility?.CARS?.tier || 'NEW'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 text-xs font-bold text-[#271810] dark:text-[#FAF6F0]">
                    <Star className="h-3.5 w-3.5 text-amber-500 fill-amber-400" />
                    {repData?.credibility?.CARS?.overallRating !== null &&
                    repData?.credibility?.CARS?.overallRating !== undefined ? (
                      <span>
                        {Number(repData.credibility.CARS.overallRating).toFixed(1)} (
                        {repData.credibility.CARS.reviewCount} reviews)
                      </span>
                    ) : (
                      <span className="text-[11px] font-medium text-[#7C6859]">No reviews yet</span>
                    )}
                  </div>
                  <div className="text-[10px] text-[#7C6859] dark:text-[#B8A598]">
                    {repData?.credibility?.CARS?.completedDealsCount ?? 0} completed deals ·{' '}
                    {repData?.credibility?.CARS?.activeListingsCount ?? 0} active listings
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Category-Specific Verified Reviews */}
          <div className="p-3 bg-white dark:bg-[#120C08] rounded-2xl border border-[#E5DAC8]/70 dark:border-[#2D1B10] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold text-[#7C6859] uppercase tracking-wider">
                Verified Reviews
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setReviewsCategory('REAL_ESTATE')}
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-bold cursor-pointer ${
                    reviewsCategory === 'REAL_ESTATE'
                      ? 'bg-[#78350F] text-white'
                      : 'bg-[#FAF7F2] dark:bg-[#1A120B] text-[#7C6859]'
                  }`}
                >
                  Property
                </button>
                <button
                  type="button"
                  onClick={() => setReviewsCategory('CARS')}
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-bold cursor-pointer ${
                    reviewsCategory === 'CARS'
                      ? 'bg-[#78350F] text-white'
                      : 'bg-[#FAF7F2] dark:bg-[#1A120B] text-[#7C6859]'
                  }`}
                >
                  Vehicle
                </button>
              </div>
            </div>

            {reviews.length === 0 ? (
              <p className="text-[11px] text-[#7C6859] dark:text-[#B8A598]">
                No verified {reviewsCategory === 'CARS' ? 'vehicle' : 'property'} reviews yet.
              </p>
            ) : (
              <div className="space-y-2">
                {reviews.slice(0, 5).map((rev) => (
                  <div key={rev.id} className="p-2 rounded-xl bg-[#FAF7F2] dark:bg-[#1A120B] border border-[#E5DAC8]/60 dark:border-[#2D1B10] space-y-1">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="font-bold text-[#271810] dark:text-[#FAF6F0]">{rev.authorName}</span>
                      <span className="font-bold text-amber-600">{rev.rating}★</span>
                    </div>
                    <p className="text-[11px] text-[#3B2314] dark:text-[#D4C3B3] leading-snug">{rev.comment}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Contact Details */}
          <div className="p-3 bg-white dark:bg-[#120C08] rounded-2xl border border-[#E5DAC8]/70 dark:border-[#2D1B10] space-y-2.5">
            <span className="text-[10px] font-bold text-[#7C6859] uppercase tracking-wider block">
              Contact & Info
            </span>

            {profileUser.phone && (
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <Phone className="h-3.5 w-3.5 text-[#78350F] dark:text-amber-400" />
                  <span className="font-semibold">{profileUser.phone}</span>
                </div>
                <button
                  onClick={() => copyToClipboard(profileUser.phone!, 'Phone number')}
                  className="text-[10px] font-bold text-[#78350F] underline hover:text-amber-700 cursor-pointer"
                >
                  Copy
                </button>
              </div>
            )}

            {profileUser.email && (
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 truncate">
                  <Mail className="h-3.5 w-3.5 text-[#78350F] dark:text-amber-400 shrink-0" />
                  <span className="truncate">{profileUser.email}</span>
                </div>
                <button
                  onClick={() => copyToClipboard(profileUser.email!, 'Email address')}
                  className="text-[10px] font-bold text-[#78350F] underline hover:text-amber-700 shrink-0 ml-2 cursor-pointer"
                >
                  Copy
                </button>
              </div>
            )}

            {profileUser.createdAt && (
              <div className="flex items-center gap-2 text-xs text-[#7C6859] pt-1 border-t border-[#E5DAC8]/50">
                <Calendar className="h-3.5 w-3.5 text-[#7C6859]" />
                <span>
                  Member since {new Date(profileUser.createdAt).toLocaleDateString([], { month: 'short', year: 'numeric' })}
                </span>
              </div>
            )}
          </div>

          {/* Properties / Listings Count if Landlord or Agent */}
          {(profileUser.role === 'LANDLORD' || profileUser.role === 'AGENT') && (
            <div className="p-3 bg-amber-50/80 dark:bg-amber-950/40 rounded-2xl border border-amber-200 dark:border-amber-900/60 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 text-[#78350F] dark:text-amber-300 font-bold">
                <Building className="h-4 w-4" />
                <span>Verified Listings Hosted</span>
              </div>
              <span className="px-2 py-0.5 bg-[#78350F] text-white font-extrabold text-xs rounded-full">
                {profileUser.listingsCount || 0}
              </span>
            </div>
          )}

          {/* Privacy & Safety Note */}
          <div className="flex items-center justify-center gap-1.5 text-[10px] text-[#7C6859] text-center pt-1">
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
        <div className="p-3 bg-white dark:bg-[#1A120B] border-t border-[#E5DAC8]/70 dark:border-[#382618] flex justify-end">
          <Button
            size="sm"
            onClick={() => onOpenChange(false)}
            className="h-8 px-4 bg-[#78350F] hover:bg-[#854D0E] text-white font-bold text-xs rounded-xl cursor-pointer"
          >
            Close
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
