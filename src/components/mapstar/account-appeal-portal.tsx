'use client'

import { useState, useEffect, useCallback } from 'react'
import {
  Scale,
  ShieldAlert,
  CheckCircle2,
  XCircle,
  Clock,
  Send,
  RefreshCw,
  MessageSquareReply,
  ArrowLeft,
  Loader2,
  Plus,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { toast } from 'sonner'

export interface SanctionedUserInfo {
  id: string
  email: string
  fullName?: string | null
  phone?: string | null
  status?: 'ACTIVE' | 'SUSPENDED' | 'BANNED'
  suspensionReason?: string | null
}

export interface AppealResponseItem {
  responseId?: string
  appealId: string
  message: string
  respondedBy?: string
  respondedByName?: string
  respondedAt?: string
}

export interface AppealRecord {
  appealId: string
  appealType?: 'ACCOUNT' | 'CHANNEL'
  channelId?: string
  channelName?: string
  channelType?: string
  userId?: string
  ownerId?: string
  ownerName?: string
  ownerEmail?: string
  ownerPhone?: string
  sanctionType?: string
  sanctionReason?: string
  explanation: string
  status: 'PENDING' | 'APPROVED' | 'REJECTED'
  adminNotes?: string | null
  resolvedAt?: string | null
  resolvedBy?: string | null
  createdAt?: string
  responses?: AppealResponseItem[]
}

interface AccountAppealPortalProps {
  sanctionedUser: SanctionedUserInfo
  appealToken?: string | null
  onBackToLogin?: () => void
  onReinstated?: () => void
  compact?: boolean
}

export function AppealResponsesList({ appeal }: { appeal: AppealRecord }) {
  const responses = Array.isArray(appeal.responses) ? appeal.responses : []
  const hasResolution = Boolean(appeal.adminNotes || (appeal.status && appeal.status !== 'PENDING'))

  if (responses.length === 0 && !hasResolution) {
    return (
      <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-900/40 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-300 flex items-center gap-2">
        <Clock className="h-3.5 w-3.5 shrink-0" />
        <span>Waiting for Mapstar Admin review. Any response from the admin will appear here.</span>
      </div>
    )
  }

  return (
    <div className="space-y-2">
      {responses.map((resp, idx) => (
        <div
          key={resp.responseId || `${appeal.appealId}-resp-${idx}`}
          className="rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/60 p-2.5 text-xs space-y-1"
        >
          <div className="flex items-center justify-between gap-2 text-[10px] text-sky-700 dark:text-sky-300 font-bold">
            <span className="inline-flex items-center gap-1">
              <MessageSquareReply className="h-3 w-3" />
              Admin Response · {resp.respondedByName || resp.respondedBy || 'Mapstar Admin'}
            </span>
            {resp.respondedAt && (
              <span className="font-normal opacity-80">
                {new Date(resp.respondedAt).toLocaleString()}
              </span>
            )}
          </div>
          <p className="text-slate-800 dark:text-slate-200 text-[11px] leading-relaxed whitespace-pre-wrap">
            {resp.message}
          </p>
        </div>
      ))}

      {hasResolution && (
        <div
          className={`rounded-xl border p-2.5 text-xs space-y-1 ${
            appeal.status === 'APPROVED'
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60'
              : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/60'
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-[10px] font-bold">
            <span
              className={`inline-flex items-center gap-1 ${
                appeal.status === 'APPROVED'
                  ? 'text-emerald-700 dark:text-emerald-300'
                  : 'text-rose-700 dark:text-rose-300'
              }`}
            >
              {appeal.status === 'APPROVED' ? (
                <CheckCircle2 className="h-3 w-3" />
              ) : (
                <XCircle className="h-3 w-3" />
              )}
              Official Admin Decision: {appeal.status}
            </span>
            {appeal.resolvedAt && (
              <span className="font-normal text-slate-500 dark:text-slate-400">
                {new Date(appeal.resolvedAt).toLocaleString()}
              </span>
            )}
          </div>
          {appeal.adminNotes && (
            <p className="text-[11px] text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
              <strong>Admin Response:</strong> {appeal.adminNotes}
            </p>
          )}
        </div>
      )}
    </div>
  )
}

export default function AccountAppealPortal({
  sanctionedUser,
  appealToken,
  onBackToLogin,
  onReinstated,
  compact = false,
}: AccountAppealPortalProps) {
  const [appeals, setAppeals] = useState<AppealRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [accountStatus, setAccountStatus] = useState<'ACTIVE' | 'SUSPENDED' | 'BANNED'>(
    sanctionedUser.status || 'BANNED'
  )
  const [suspensionReason, setSuspensionReason] = useState<string>(
    sanctionedUser.suspensionReason || 'Terms of Service violation'
  )

  const [explanation, setExplanation] = useState('')
  const [contactPhone, setContactPhone] = useState(sanctionedUser.phone || '')
  const [contactEmail, setContactEmail] = useState(sanctionedUser.email || '')
  const [submitting, setSubmitting] = useState(false)
  const [showNewForm, setShowNewForm] = useState(false)

  const fetchMyAppeals = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const headers: Record<string, string> = {}
      if (appealToken) headers['x-appeal-token'] = appealToken

      const res = await fetch('/api/chat?action=my-appeals', {
        headers,
        cache: 'no-store',
      })
      if (res.ok) {
        const data = await res.json()
        const accountAppeals = (data.appeals || []).filter(
          (a: AppealRecord) => a.appealType === 'ACCOUNT' || !a.channelId
        )
        setAppeals(accountAppeals)
        if (data.accountStatus) {
          setAccountStatus(data.accountStatus)
        }
        if (data.suspensionReason) {
          setSuspensionReason(data.suspensionReason)
        }
      }
    } catch {
      // ignore transient network errors
    } finally {
      if (!silent) setLoading(false)
    }
  }, [appealToken])

  useEffect(() => {
    fetchMyAppeals(false)
  }, [fetchMyAppeals])

  useEffect(() => {
    if (accountStatus === 'ACTIVE') return
    const timer = setInterval(() => {
      fetchMyAppeals(true)
    }, 6000)
    return () => clearInterval(timer)
  }, [accountStatus, fetchMyAppeals])

  async function handleSubmitAppeal(e: React.FormEvent) {
    e.preventDefault()
    if (!explanation.trim()) {
      toast.error('Please enter your appeal explanation.')
      return
    }

    setSubmitting(true)
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      }
      if (appealToken) headers['x-appeal-token'] = appealToken

      const res = await fetch('/api/chat', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'submit-appeal',
          appealType: 'ACCOUNT',
          explanation: explanation.trim(),
          contactPhone: contactPhone.trim(),
          contactEmail: contactEmail.trim(),
          sanctionReason: suspensionReason,
        }),
      })
      const data = await res.json()
      if (res.ok && data.success) {
        toast.success('Appeal submitted! It has been received in Star Power for Admin review.')
        setExplanation('')
        setShowNewForm(false)
        await fetchMyAppeals(true)
      } else {
        toast.error(data.error || 'Failed to submit appeal.')
      }
    } catch (err: any) {
      toast.error(err?.message || 'Error submitting appeal.')
    } finally {
      setSubmitting(false)
    }
  }

  const hasPendingAppeal = appeals.some((a) => (a.status || 'PENDING') === 'PENDING')
  const shouldShowForm = accountStatus !== 'ACTIVE' && (!hasPendingAppeal || showNewForm)

  return (
    <div className={`space-y-4 ${compact ? 'text-xs' : 'text-xs sm:text-sm'}`}>
      {/* Account Status Banner */}
      {accountStatus === 'ACTIVE' ? (
        <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-bold text-sm">
            <CheckCircle2 className="h-5 w-5 shrink-0" />
            <span>Account Reinstated!</span>
          </div>
          <p className="text-xs text-emerald-800 dark:text-emerald-200 leading-relaxed">
            An administrator has approved your appeal and restored your account to Active status.
          </p>
          {onReinstated && (
            <Button
              type="button"
              size="sm"
              onClick={onReinstated}
              className="h-8 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl cursor-pointer"
            >
              Continue &amp; Sign In
            </Button>
          )}
        </div>
      ) : (
        <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 p-3.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-rose-700 dark:text-rose-300 font-bold text-xs sm:text-sm">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>
                {accountStatus === 'SUSPENDED'
                  ? 'Account Temporarily Suspended'
                  : 'Account Permanently Banned'}
              </span>
            </div>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => fetchMyAppeals(false)}
              className="h-7 px-2 text-[11px] text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/40 cursor-pointer"
              title="Check for new admin responses"
            >
              <RefreshCw className={`h-3 w-3 mr-1 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          </div>
          <div className="text-[11px] text-rose-800 dark:text-rose-200">
            <span className="font-semibold">Account:</span> {sanctionedUser.fullName || sanctionedUser.email} ({sanctionedUser.email})
          </div>
          <div className="text-[11px] text-rose-800 dark:text-rose-200">
            <span className="font-semibold">Reason:</span> {suspensionReason}
          </div>
        </div>
      )}

      {/* Existing Appeals & Admin Responses */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold text-[#0F1B2D] dark:text-[#EAF2FF] flex items-center gap-1.5">
            <Scale className="h-3.5 w-3.5 text-[#3B6FE0] dark:text-[#7FA8FF]" />
            <span>Your Appeals &amp; Admin Responses ({appeals.length})</span>
          </h4>
          {hasPendingAppeal && accountStatus !== 'ACTIVE' && (
            <button
              type="button"
              onClick={() => setShowNewForm((prev) => !prev)}
              className="text-[11px] font-semibold text-[#3B6FE0] dark:text-[#7FA8FF] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="h-3 w-3" />
              {showNewForm ? 'Hide Form' : 'Submit Follow-Up Appeal'}
            </button>
          )}
        </div>

        {loading && appeals.length === 0 ? (
          <div className="py-4 text-center text-xs text-[#5F7291] dark:text-[#93A7C4] flex items-center justify-center gap-2">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading appeal status...
          </div>
        ) : appeals.length === 0 ? (
          <div className="rounded-xl bg-[#F6F9FF] dark:bg-[#0B1220] border border-[#DCE7F7] dark:border-[#223250] p-3 text-[11px] text-[#5F7291] dark:text-[#93A7C4]">
            You have not submitted an appeal yet. Use the form below to send your appeal directly to Mapstar Star Power Admin Review.
          </div>
        ) : (
          <div className="space-y-2.5 max-h-64 overflow-y-auto pr-0.5">
            {appeals.map((appeal) => {
              const isPending = (appeal.status || 'PENDING') === 'PENDING'
              const isApproved = appeal.status === 'APPROVED'
              return (
                <div
                  key={appeal.appealId}
                  className="rounded-2xl bg-[#F6F9FF] dark:bg-[#0B1220] border border-[#DCE7F7] dark:border-[#223250] p-3 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-bold text-[#3B6FE0] dark:text-[#7FA8FF]">
                      #{appeal.appealId}
                    </span>
                    <Badge
                      className={`text-[10px] font-bold ${
                        isPending
                          ? 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
                          : isApproved
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                          : 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800'
                      }`}
                    >
                      {isPending ? 'Pending Review' : isApproved ? 'Approved' : 'Rejected'}
                    </Badge>
                  </div>

                  <div className="text-[11px] text-[#0F1B2D] dark:text-[#EAF2FF] bg-white dark:bg-[#101A2B] border border-[#DCE7F7]/80 dark:border-[#223250] rounded-xl p-2.5 italic">
                    &ldquo;{appeal.explanation}&rdquo;
                  </div>

                  <AppealResponsesList appeal={appeal} />
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Submit Appeal Form */}
      {shouldShowForm && (
        <form onSubmit={handleSubmitAppeal} className="space-y-3 pt-2 border-t border-[#DCE7F7] dark:border-[#223250]">
          <div>
            <label className="text-xs font-bold text-[#0F1B2D] dark:text-[#EAF2FF] block mb-1">
              Submit Account Ban Appeal to Star Power *
            </label>
            <textarea
              rows={3}
              required
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
              placeholder="Explain why your account should be reinstated, clarify what happened, or describe corrective steps taken..."
              className="w-full p-2.5 rounded-xl bg-[#F6F9FF] dark:bg-[#0B1220] border border-[#DCE7F7] dark:border-[#223250] text-xs text-[#0F1B2D] dark:text-[#EAF2FF] placeholder:text-[#5F7291] dark:placeholder:text-[#93A7C4] focus:border-[#3B6FE0] dark:focus:border-[#2E5CCB] outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="text-[11px] font-bold text-[#0F1B2D] dark:text-[#EAF2FF] block mb-1">
                WhatsApp / Phone:
              </label>
              <Input
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder="+234 803 123 4567"
                className="h-8 text-xs bg-[#F6F9FF] dark:bg-[#0B1220] border-[#DCE7F7] dark:border-[#223250] rounded-xl"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-[#0F1B2D] dark:text-[#EAF2FF] block mb-1">
                Contact Email:
              </label>
              <Input
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder="you@example.com"
                className="h-8 text-xs bg-[#F6F9FF] dark:bg-[#0B1220] border-[#DCE7F7] dark:border-[#223250] rounded-xl"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            {onBackToLogin ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onBackToLogin}
                className="h-8 text-xs rounded-xl cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5 mr-1" /> Back to Login
              </Button>
            ) : (
              <span />
            )}
            <Button
              type="submit"
              size="sm"
              disabled={submitting}
              className="h-8 px-4 bg-[#3B6FE0] hover:bg-[#2A54BF] dark:bg-[#2E5CCB] dark:hover:bg-[#4B7BE5] text-white font-bold text-xs rounded-xl shadow-sm cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> Submitting…
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5 mr-1.5" /> Submit Appeal
                </>
              )}
            </Button>
          </div>
        </form>
      )}

      {!shouldShowForm && onBackToLogin && accountStatus !== 'ACTIVE' && (
        <div className="pt-1 flex justify-start">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onBackToLogin}
            className="h-8 text-xs rounded-xl cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5 mr-1" /> Back to Login
          </Button>
        </div>
      )}
    </div>
  )
}
