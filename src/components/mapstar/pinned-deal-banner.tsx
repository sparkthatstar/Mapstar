'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import {
  Handshake,
  X,
  XCircle,
  ShoppingBag,
  CheckCircle2,
  Star,
  CreditCard,
  Shield,
  Building2,
  AlertTriangle,
  Loader2,
  Sparkles,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Pencil,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { toast } from 'sonner'

interface PinnedDealBannerProps {
  currentUserId: string
  currentUserRole?: string
  otherUserId?: string
  listingId?: string
  dealId?: string
  onOpenListingDetail?: (listingId: string) => void
  onDealUpdated?: () => void
}

const MAPSTAR_METHODS = new Set(['FLUTTERWAVE', 'PAYSTACK', 'ESCROW'])

export default function PinnedDealBanner({
  currentUserId,
  currentUserRole,
  otherUserId,
  listingId,
  dealId,
  onDealUpdated,
}: PinnedDealBannerProps) {
  const [activeDeals, setActiveDeals] = useState<any[]>([])
  const [selectedIdx, setSelectedIdx] = useState(0)
  const [finalisedDeal, setFinalisedDeal] = useState<any | null>(null)
  const [busy, setBusy] = useState(false)
  const [purchaseOpen, setPurchaseOpen] = useState(false)
  const [delistPromptOpen, setDelistPromptOpen] = useState(false)
  const [reviewOpen, setReviewOpen] = useState(false)
  const [reviewRating, setReviewRating] = useState(5)
  const [reviewComment, setReviewComment] = useState('')
  const [flwModalOpen, setFlwModalOpen] = useState(false)
  const [flwPaymentLink, setFlwPaymentLink] = useState<string | null>(null)
  const [flwTxRef, setFlwTxRef] = useState<string | null>(null)
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false)
  const [editingPrice, setEditingPrice] = useState(false)
  const dealTouchRef = useRef<{ x: number; y: number } | null>(null)
  const [priceDraft, setPriceDraft] = useState('')
  const [savingPrice, setSavingPrice] = useState(false)

  const deal = activeDeals[Math.min(selectedIdx, Math.max(0, activeDeals.length - 1))] || null

  const loadMatchingDeal = useCallback(async () => {
    if (!currentUserId || !otherUserId) {
      setActiveDeals([])
      return
    }
    try {
      const res = await fetch('/api/deals')
      if (!res.ok) return
      const data = await res.json()
      const deals: any[] = data.deals || []
      const matches = deals.filter((d) => {
        if (d.status === 'CANCELLED' || d.status === 'DEAL_COMPLETED') return false
        return (
          (d.buyerId === currentUserId && d.sellerId === otherUserId) ||
          (d.sellerId === currentUserId && d.buyerId === otherUserId)
        )
      })
      setActiveDeals(matches)
      const preferredIdx = dealId
        ? matches.findIndex((d) => d.id === dealId)
        : listingId
          ? matches.findIndex((d) => d.listingId === listingId)
          : -1
      if (preferredIdx >= 0) setSelectedIdx(preferredIdx)

      // Surface the latest completed deal for this pair as a persistent
      // green "Deal has been finalized" strip (unless dismissed).
      const completedMatches = deals.filter((d) => {
        if (d.status !== 'DEAL_COMPLETED') return false
        return (
          (d.buyerId === currentUserId && d.sellerId === otherUserId) ||
          (d.sellerId === currentUserId && d.buyerId === otherUserId)
        )
      })
      const completedPick =
        (dealId ? completedMatches.find((d) => d.id === dealId) : null) ||
        (listingId ? completedMatches.find((d) => d.listingId === listingId) : null) ||
        completedMatches[0] ||
        null
      if (completedPick) {
        let dismissed = false
        try {
          dismissed = !!localStorage.getItem(
            `mapstar_finalised_dismissed_${completedPick.id}`
          )
        } catch {}
        setFinalisedDeal(dismissed ? null : completedPick)
      }
    } catch {}
  }, [currentUserId, otherUserId, listingId, dealId])

  useEffect(() => {
    loadMatchingDeal()
    const t = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      loadMatchingDeal()
    }, 10000)
    return () => clearInterval(t)
  }, [loadMatchingDeal])

  useEffect(() => {
    const onDealCreated = () => {
      loadMatchingDeal()
    }
    window.addEventListener('mapstar:deal-created', onDealCreated)
    window.addEventListener('mapstar:deal-updated', onDealCreated)
    return () => {
      window.removeEventListener('mapstar:deal-created', onDealCreated)
      window.removeEventListener('mapstar:deal-updated', onDealCreated)
    }
  }, [loadMatchingDeal])

  const activeDeal = deal || finalisedDeal
  if (!activeDeal) return null

  const isBuyer = activeDeal.buyerId === currentUserId
  const isSeller = activeDeal.sellerId === currentUserId || currentUserRole === 'ADMIN'
  const listingTitle =
    activeDeal.listing?.property?.title ||
    activeDeal.listing?.details?.title ||
    'Marketplace Deal'
  const isPaid = Boolean(
    activeDeal.paidAt ||
      (Array.isArray(activeDeal.payments) &&
        activeDeal.payments.some((p: any) => p.status === 'HELD' || p.status === 'RELEASED'))
  )
  const isCompleted = activeDeal.status === 'DEAL_COMPLETED'
  const isMapstarPaid = Boolean(activeDeal.paymentMethod && MAPSTAR_METHODS.has(activeDeal.paymentMethod))
  const alreadyReviewed = Array.isArray(activeDeal.reviews)
    ? activeDeal.reviews.some((r: any) => r.authorId === currentUserId)
    : false
  const finaliseConfirmations: Array<{ userId: string; side: string }> = Array.isArray(
    (activeDeal as any).finaliseConfirmations
  )
    ? (activeDeal as any).finaliseConfirmations
    : []
  const buyerConfirmed = finaliseConfirmations.some(
    (c) => c.side === 'buyer' || c.userId === activeDeal.buyerId
  )
  const sellerConfirmed = finaliseConfirmations.some(
    (c) => c.side === 'seller' || c.userId === activeDeal.sellerId
  )
  const confirmedCount = (buyerConfirmed ? 1 : 0) + (sellerConfirmed ? 1 : 0)
  const iConfirmed =
    finaliseConfirmations.some((c) => c.userId === currentUserId) ||
    (currentUserRole === 'ADMIN' && sellerConfirmed)

  const stageNumber = isCompleted ? 3 : isPaid || activeDeal.status === 'INSPECTION_COMPLETED' ? 2 : 1
  const stageLabel =
    stageNumber === 1
      ? 'Negotiation in progress'
      : stageNumber === 2
      ? '2 · Purchase'
      : '3 · Finalised'

  async function handleCancelDeal() {
    if (!deal) return
    setBusy(true)
    try {
      const res = await fetch('/api/deals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'CANCEL', dealId: deal.id }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Could not cancel deal')
      toast.success('Deal cancelled and unpinned.')
      setCancelConfirmOpen(false)
      setActiveDeals((prev) => prev.filter((d) => d.id !== deal.id))
      setSelectedIdx(0)
      onDealUpdated?.()
    } catch (err: any) {
      toast.error(err?.message || 'Failed to cancel deal')
    } finally {
      setBusy(false)
    }
  }

  async function verifyFlutterwavePayment(txRef?: string | null, transactionId?: string | number | null) {
    setBusy(true)
    try {
      const verifyRes = await fetch('/api/payments/flutterwave', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'verify',
          dealId: deal.id,
          txRef: txRef || flwTxRef,
          transactionId: transactionId ? String(transactionId) : undefined,
        }),
      })
      const verifyData = await verifyRes.json()
      if (!verifyRes.ok) throw new Error(verifyData.error || 'Payment verification failed')
      toast.success(verifyData.message || 'Flutterwave payment completed!')
      setFlwModalOpen(false)
      setFlwPaymentLink(null)
      setPurchaseOpen(false)
      await loadMatchingDeal()
    } catch (err: any) {
      toast.error(err?.message || 'Flutterwave verification failed')
    } finally {
      setBusy(false)
    }
  }

  function loadFlutterwaveInlineScript(): Promise<void> {
    return new Promise((resolve, reject) => {
      if (typeof window === 'undefined') return reject(new Error('Window unavailable'))
      if ((window as any).FlutterwaveCheckout) return resolve()
      const existing = document.querySelector('script[src="https://checkout.flutterwave.com/v3.js"]')
      if (existing) {
        existing.addEventListener('load', () => resolve(), { once: true })
        existing.addEventListener('error', () => reject(new Error('Failed to load Flutterwave')), { once: true })
        return
      }
      const script = document.createElement('script')
      script.src = 'https://checkout.flutterwave.com/v3.js'
      script.async = true
      script.onload = () => resolve()
      script.onerror = () => reject(new Error('Failed to load Flutterwave checkout script'))
      document.body.appendChild(script)
    })
  }

  async function handleFlutterwavePurchase() {
    setBusy(true)
    try {
      const initRes = await fetch('/api/payments/flutterwave', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'initialize', dealId: deal.id }),
      })
      const initData = await initRes.json()
      if (!initRes.ok) throw new Error(initData.error || 'Flutterwave init failed')

      if (initData.mode === 'live') {
        setFlwTxRef(initData.txRef || null)

        // Prefer Flutterwave Inline in-page modal when public key is configured
        if (initData.publicKey) {
          try {
            await loadFlutterwaveInlineScript()
            setPurchaseOpen(false)
            ;(window as any).FlutterwaveCheckout({
              public_key: initData.publicKey,
              tx_ref: initData.txRef,
              amount: initData.amount,
              currency: 'NGN',
              payment_options: 'card, banktransfer, ussd, account, opay',
              customer: initData.customer || {},
              customizations: {
                title: 'Mapstar Direct Purchase',
                description: initData.listingTitle || 'Mapstar Marketplace Purchase',
              },
              callback: async (response: any) => {
                await verifyFlutterwavePayment(initData.txRef, response?.transaction_id)
              },
              onclose: () => {
                setBusy(false)
              },
            })
            return
          } catch {
            // Fall through to in-app iframe checkout modal
          }
        }

        // In-app embedded checkout modal (never kicks user out of Mapstar)
        if (initData.paymentLink) {
          setFlwPaymentLink(initData.paymentLink)
          setPurchaseOpen(false)
          setFlwModalOpen(true)
          return
        }
      }

      // Sandbox / test checkout verification
      await verifyFlutterwavePayment(initData.txRef, null)
    } catch (err: any) {
      toast.error(err?.message || 'Flutterwave payment failed')
    } finally {
      setBusy(false)
    }
  }

  async function handleBankTransfer() {
    setBusy(true)
    try {
      const res = await fetch('/api/deals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'RECORD_BANK_TRANSFER', dealId: deal.id }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to record bank transfer')
      toast.info(data.message)
      setPurchaseOpen(false)
      await loadMatchingDeal()
    } catch (err: any) {
      toast.error(err?.message || 'Error recording transfer')
    } finally {
      setBusy(false)
    }
  }

  async function handleSavePrice() {
    if (!deal || savingPrice) return
    const newPrice = Math.round(Number(priceDraft.replace(/[^\d]/g, '')))
    if (!Number.isFinite(newPrice) || newPrice <= 0) {
      toast.error('Enter a valid price above ₦0.')
      return
    }
    setSavingPrice(true)
    try {
      const res = await fetch('/api/deals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'EDIT_PRICE', dealId: deal.id, agreedPrice: newPrice }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Could not update price')
      toast.success('Price updated — the buyer sees the new price in this chat.')
      setEditingPrice(false)
      window.dispatchEvent(
        new CustomEvent('mapstar:deal-updated', { detail: { dealId: deal.id } })
      )
      await loadMatchingDeal()
    } catch (err: any) {
      toast.error(err?.message || 'Could not update price')
    } finally {
      setSavingPrice(false)
    }
  }

  async function handleFinaliseDeal() {
    if (!deal) return
    if (!isPaid) {
      toast.error('Payment has not been received yet.')
      return
    }
    const targetDeal = deal
    setBusy(true)
    try {
      const res = await fetch('/api/deals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'ADVANCE',
          dealId: targetDeal.id,
          nextStatus: 'DEAL_COMPLETED',
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Could not finalise deal')
      if (data.pendingFinaliseConfirmation) {
        toast.success(
          'Your confirmation is recorded (1/2). Waiting for the other party to finalise.'
        )
        await loadMatchingDeal()
        return
      }
      toast.success('Deal finalised and unpinned!')
      // Automatically unpin and disappear from the chat header
      setActiveDeals((prev) => prev.filter((d) => d.id !== targetDeal.id))
      setSelectedIdx(0)
      onDealUpdated?.()
      if (isSeller) {
        setFinalisedDeal(targetDeal)
        setDelistPromptOpen(true)
      } else if (isBuyer && isMapstarPaid && !alreadyReviewed) {
        setFinalisedDeal(targetDeal)
        setReviewOpen(true)
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to finalise deal')
    } finally {
      setBusy(false)
    }
  }

  async function handleDelistListing() {
    const target = deal || finalisedDeal
    if (!target) return
    setBusy(true)
    try {
      const res = await fetch(`/api/listings?listingId=${encodeURIComponent(target.listingId)}`, {
        method: 'DELETE',
      })
      if (!res.ok) throw new Error('Could not delist listing')
      toast.success('Listing has been delisted.')
      window.dispatchEvent(new CustomEvent('mapstar:listings-changed'))
      setDelistPromptOpen(false)
      setFinalisedDeal(null)
    } catch (err: any) {
      toast.error(err?.message || 'Failed to delist listing')
    } finally {
      setBusy(false)
    }
  }

  async function handleSubmitReview(e: React.FormEvent) {
    e.preventDefault()
    const target = deal || finalisedDeal
    if (!target) return
    setBusy(true)
    try {
      const res = await fetch('/api/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dealId: target.id,
          rating: reviewRating,
          comment: reviewComment.trim(),
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to submit review')
      toast.success('Verified review submitted!')
      setReviewOpen(false)
      setFinalisedDeal(null)
      setReviewComment('')
      await loadMatchingDeal()
    } catch (err: any) {
      toast.error(err?.message || 'Review submission failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      {!deal && finalisedDeal && (
        <div className="px-4 py-2.5 bg-emerald-50 dark:bg-emerald-950/40 border-b border-emerald-200 dark:border-emerald-900 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="font-bold text-emerald-800 dark:text-emerald-200 shrink-0">
              Deal has been finalized
            </span>
            <span className="text-emerald-700/80 dark:text-emerald-300/80 truncate max-w-[180px] sm:max-w-[260px]">
              {listingTitle}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {isSeller && (
              <Button
                type="button"
                size="sm"
                onClick={() => setDelistPromptOpen(true)}
                className="h-7 px-2.5 text-[11px] font-bold text-rose-600 border-rose-300 hover:bg-rose-50 dark:border-rose-900/60 dark:hover:bg-rose-950/30 rounded-lg cursor-pointer"
                variant="outline"
              >
                Delist listing
              </Button>
            )}
            {isBuyer && isMapstarPaid && !alreadyReviewed && (
              <Button
                type="button"
                size="sm"
                onClick={() => setReviewOpen(true)}
                className="h-7 px-2.5 text-[11px] font-bold bg-amber-500 hover:bg-amber-600 text-white rounded-lg cursor-pointer"
              >
                <Star className="h-3.5 w-3.5 mr-1" /> Leave Review
              </Button>
            )}
            <button
              type="button"
              title="Dismiss"
              onClick={() => {
                try {
                  localStorage.setItem(
                    `mapstar_finalised_dismissed_${finalisedDeal.id}`,
                    '1'
                  )
                } catch {}
                setFinalisedDeal(null)
              }}
              className="p-1 rounded-md text-emerald-600/70 hover:text-emerald-700 hover:bg-emerald-100/70 dark:hover:bg-emerald-900/50 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
      {deal && (
      <div
        data-no-swipe="true"
        onTouchStart={(e) => {
          dealTouchRef.current = { x: e.touches[0]?.clientX ?? 0, y: e.touches[0]?.clientY ?? 0 }
        }}
        onTouchEnd={(e) => {
          const start = dealTouchRef.current
          dealTouchRef.current = null
          if (!start || activeDeals.length <= 1) return
          const dx = (e.changedTouches[0]?.clientX ?? start.x) - start.x
          const dy = (e.changedTouches[0]?.clientY ?? start.y) - start.y
          if (Math.abs(dy) > Math.abs(dx) || Math.abs(dx) < 50) return
          if (dx < 0) setSelectedIdx((p) => (p < activeDeals.length - 1 ? p + 1 : 0))
          else setSelectedIdx((p) => (p > 0 ? p - 1 : activeDeals.length - 1))
        }}
        className="px-4 py-2.5 bg-[#EAF0FE]/90 dark:bg-[#101A2B] border-b border-[#DCE7F7] dark:border-[#223250] flex flex-col gap-1.5 text-xs"
      >
        {activeDeals.length > 1 && (
          <div className="flex items-center justify-between gap-2 pb-1 border-b border-[#DCE7F7]/70 dark:border-[#223250]">
            <span className="text-[11px] font-bold text-[#2A54BF] dark:text-[#7FA8FF]">
              {activeDeals.length} Active Deals in this chat · Showing {Math.min(selectedIdx + 1, activeDeals.length)} of {activeDeals.length}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setSelectedIdx((prev) => (prev > 0 ? prev - 1 : activeDeals.length - 1))}
                className="h-6 w-6 rounded-lg bg-white dark:bg-[#16233A] border border-[#DCE7F7] dark:border-[#223250] flex items-center justify-center text-[#0F1B2D] dark:text-white hover:bg-[#F6F9FF] cursor-pointer"
                title="Previous deal"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setSelectedIdx((prev) => (prev < activeDeals.length - 1 ? prev + 1 : 0))}
                className="h-6 w-6 rounded-lg bg-white dark:bg-[#16233A] border border-[#DCE7F7] dark:border-[#223250] flex items-center justify-center text-[#0F1B2D] dark:text-white hover:bg-[#F6F9FF] cursor-pointer"
                title="Next deal"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Handshake className="h-4 w-4 text-[#3B6FE0] dark:text-[#7FA8FF] shrink-0" />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                title="View listing"
                onClick={() => onOpenListingDetail?.(deal.listingId)}
                className="font-bold text-[#0F1B2D] dark:text-[#EAF2FF] underline decoration-[#3B6FE0]/60 underline-offset-2 truncate max-w-[180px] sm:max-w-[260px] text-left cursor-pointer hover:text-[#3B6FE0] dark:hover:text-[#7FA8FF]"
              >
                {listingTitle}
              </button>
              <Badge className="bg-[#3B6FE0] text-white text-[10px] px-2 py-0">
                {stageLabel}
              </Badge>
              {editingPrice ? (
                <span className="inline-flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                  <span className="font-bold text-[#2A54BF] dark:text-[#7FA8FF]">₦</span>
                  <Input
                    type="number"
                    inputMode="numeric"
                    value={priceDraft}
                    onChange={(e) => setPriceDraft(e.target.value)}
                    disabled={savingPrice}
                    autoFocus
                    className="h-7 w-28 text-xs font-bold rounded-lg bg-white dark:bg-[#0B1322]"
                  />
                  <Button
                    type="button"
                    size="sm"
                    disabled={savingPrice}
                    onClick={handleSavePrice}
                    className="h-7 px-2.5 text-[11px] font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg cursor-pointer disabled:opacity-60"
                  >
                    {savingPrice ? 'Saving…' : 'Save'}
                  </Button>
                  <button
                    type="button"
                    disabled={savingPrice}
                    onClick={() => setEditingPrice(false)}
                    aria-label="Cancel price edit"
                    className="h-7 w-7 rounded-lg border border-slate-300 dark:border-slate-700 flex items-center justify-center cursor-pointer disabled:opacity-60"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </span>
              ) : (
                <span className="font-mono font-bold text-[#2A54BF] dark:text-[#7FA8FF] inline-flex items-center gap-1">
                  ₦{Number(deal.agreedPrice || 0).toLocaleString()}
                  {isSeller && !isCompleted && !isPaid && (
                    <button
                      type="button"
                      title="Edit price while negotiating"
                      aria-label="Edit price"
                      onClick={(e) => {
                        e.stopPropagation()
                        setPriceDraft(String(deal.agreedPrice || ''))
                        setEditingPrice(true)
                      }}
                      className="p-1 rounded-md text-[#3B6FE0] dark:text-[#7FA8FF] hover:bg-[#3B6FE0]/10 cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  )}
                </span>
              )}
              {deal.paymentMethod && (
                <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                  {deal.paymentMethod === 'BANK_TRANSFER' ? 'Bank Transfer (Unverified)' : deal.paymentMethod}
                </Badge>
              )}
            </div>
          </div>
        </div>
        </div>

        <div className="w-full flex items-center justify-between gap-3 pt-1">
          {!isCompleted ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => setCancelConfirmOpen(true)}
              className="h-8.5 px-3.5 text-xs font-bold text-rose-600 border-rose-200 hover:bg-rose-50 dark:border-rose-900/60 dark:hover:bg-rose-950/30 rounded-xl cursor-pointer"
            >
              <XCircle className="h-3.5 w-3.5 mr-1.5" /> Cancel Deal
            </Button>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2 shrink-0 ml-auto">
            {!isCompleted && isBuyer && !isPaid && (
              <Button
                type="button"
                size="sm"
                disabled={busy}
                onClick={() => setPurchaseOpen(true)}
                className="h-8.5 px-4 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl cursor-pointer shadow-sm"
              >
                <ShoppingBag className="h-3.5 w-3.5 mr-1.5" /> Purchase
              </Button>
            )}

            {!isCompleted && isBuyer && isPaid && (
              <Button
                type="button"
                size="sm"
                disabled={busy || iConfirmed}
                onClick={handleFinaliseDeal}
                className={`h-8.5 px-4 text-xs font-bold bg-[#3B6FE0] hover:bg-[#2A54BF] text-white rounded-xl cursor-pointer shadow-sm ${iConfirmed ? 'opacity-60' : ''}`}
              >
                <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />
                {iConfirmed ? `Waiting for seller… (${confirmedCount}/2)` : `Finalise (${confirmedCount}/2)`}
              </Button>
            )}

            {!isCompleted && isSeller && (
              <Button
                type="button"
                size="sm"
                disabled={busy || (isPaid && iConfirmed)}
                onClick={handleFinaliseDeal}
                title={isPaid ? undefined : 'Available in full once payment is received'}
                className={
                  isPaid
                    ? `h-8.5 px-4 text-xs font-bold bg-[#3B6FE0] hover:bg-[#2A54BF] text-white rounded-xl cursor-pointer shadow-sm ${iConfirmed ? 'opacity-60' : ''}`
                    : 'h-8.5 px-4 text-xs font-bold bg-[#3B6FE0]/15 text-[#3B6FE0]/60 border border-[#3B6FE0]/25 hover:bg-[#3B6FE0]/25 dark:bg-[#3B6FE0]/10 dark:text-[#7FA8FF]/70 rounded-xl cursor-pointer'
                }
              >
                <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />
                {isPaid
                  ? iConfirmed
                    ? `Waiting for buyer… (${confirmedCount}/2)`
                    : `Finalise Deal (${confirmedCount}/2)`
                  : `Finalise Deal (${confirmedCount}/2)`}
              </Button>
            )}

            {isCompleted && isBuyer && isMapstarPaid && !alreadyReviewed && (
              <Button
                type="button"
                size="sm"
                onClick={() => setReviewOpen(true)}
                className="h-8.5 px-3.5 text-xs font-bold bg-amber-500 hover:bg-amber-600 text-white rounded-xl cursor-pointer"
              >
                <Star className="h-3.5 w-3.5 mr-1.5" /> Leave Review
              </Button>
            )}

            {isCompleted && isBuyer && !isMapstarPaid && (
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Off-platform transfer (reviews unavailable)
              </span>
            )}
          </div>
        </div>
      </div>
      )}

      {/* Cancel Deal Confirmation Modal */}
      <Dialog open={cancelConfirmOpen} onOpenChange={setCancelConfirmOpen}>
        <DialogContent className="max-w-sm bg-white dark:bg-[#0B1322] border border-[#DCE7F7] dark:border-[#223250] rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-rose-600 dark:text-rose-400">
              Cancel Deal?
            </DialogTitle>
            <DialogDescription className="text-xs">
              Are you sure you want to cancel this deal for {listingTitle}? The pinned deal will be removed from this chat.
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-2 mt-3">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setCancelConfirmOpen(false)}
              className="flex-1 h-9 text-xs rounded-xl cursor-pointer"
            >
              Keep Deal
            </Button>
            <Button
              type="button"
              disabled={busy}
              onClick={handleCancelDeal}
              className="flex-1 h-9 text-xs bg-rose-600 hover:bg-rose-700 text-white rounded-xl cursor-pointer"
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Yes, Cancel Deal'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Stage 2: Purchase Payment Options Modal */}
      <Dialog open={purchaseOpen} onOpenChange={setPurchaseOpen}>
        <DialogContent className="max-w-md bg-white dark:bg-[#0B1322] border border-[#DCE7F7] dark:border-[#223250] rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-extrabold">Choose Payment Method</DialogTitle>
            <DialogDescription className="text-xs">
              {listingTitle} · ₦{Number(activeDeal.agreedPrice || 0).toLocaleString()}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 mt-2">
            {/* 1. Direct Purchase */}
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#5F7291]">
                Direct Purchase (Earns Star Credits &amp; Verified Reviews)
              </div>
              <Button
                type="button"
                disabled={busy}
                onClick={handleFlutterwavePurchase}
                className="w-full justify-between h-11 bg-[#F5A623] hover:bg-[#E09416] text-slate-950 font-bold rounded-xl cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <CreditCard className="h-4 w-4" /> Pay with Flutterwave
                </span>
                <span className="text-[10px] bg-black/15 px-2 py-0.5 rounded-full">Active</span>
              </Button>
              <Button
                type="button"
                disabled
                variant="outline"
                className="w-full justify-between h-10 rounded-xl opacity-60"
              >
                <span className="flex items-center gap-2">
                  <CreditCard className="h-4 w-4" /> Paystack
                </span>
                <Badge variant="outline" className="text-[10px]">Coming Soon</Badge>
              </Button>
            </div>

            {/* 2. Escrow Protected Purchase */}
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#5F7291]">
                Escrow Protected Purchase
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Button type="button" disabled variant="outline" className="justify-between h-10 rounded-xl opacity-60 text-xs">
                  <span className="flex items-center gap-1.5"><Shield className="h-3.5 w-3.5" /> EscrowPay</span>
                  <span className="text-[9px]">Soon</span>
                </Button>
                <Button type="button" disabled variant="outline" className="justify-between h-10 rounded-xl opacity-60 text-xs">
                  <span className="flex items-center gap-1.5"><Sparkles className="h-3.5 w-3.5" /> KetaPay</span>
                  <span className="text-[9px]">Soon</span>
                </Button>
              </div>
              <p className="text-[10px] text-[#5F7291]">More escrow providers coming soon.</p>
            </div>

            {/* 3. Direct Bank Transfer */}
            <div className="p-3 rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 space-y-2">
              <div className="flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
                <div>
                  <div className="font-bold">Direct Bank Transfer to Seller&apos;s Account</div>
                  <p className="text-[11px] opacity-90 mt-0.5">
                    Note: Mapstar can neither account for nor verify this purchase. Star Credits and verified reviews are not available for direct bank transfers.
                  </p>
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={handleBankTransfer}
                className="w-full h-9 text-xs font-semibold rounded-xl cursor-pointer"
              >
                <Building2 className="h-3.5 w-3.5 mr-1.5" /> Record Direct Bank Transfer
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Stage 3: Delist Listing Prompt after Finalising Deal */}
      <Dialog open={delistPromptOpen} onOpenChange={setDelistPromptOpen}>
        <DialogContent className="max-w-sm bg-white dark:bg-[#0B1322] border border-[#DCE7F7] dark:border-[#223250] rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Delist Listing?</DialogTitle>
            <DialogDescription className="text-xs">
              This deal has been finalised. Would you like to remove &ldquo;{listingTitle}&rdquo; from public listings now?
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-2 mt-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDelistPromptOpen(false)}
              className="flex-1 h-9 text-xs rounded-xl cursor-pointer"
            >
              Keep Listed
            </Button>
            <Button
              type="button"
              disabled={busy}
              onClick={handleDelistListing}
              className="flex-1 h-9 text-xs bg-rose-600 hover:bg-rose-700 text-white rounded-xl cursor-pointer"
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <><Trash2 className="h-3.5 w-3.5 mr-1" /> Yes, Delist</>}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* In-App Flutterwave Checkout Modal */}
      <Dialog open={flwModalOpen} onOpenChange={setFlwModalOpen}>
        <DialogContent className="max-w-lg h-[82vh] flex flex-col p-0 overflow-hidden bg-white dark:bg-[#0B1322] border border-[#DCE7F7] dark:border-[#223250] rounded-3xl">
          <DialogHeader className="px-5 pt-4 pb-3 border-b border-slate-200 dark:border-slate-800 shrink-0">
            <DialogTitle className="text-sm font-bold flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-amber-500" />
              Flutterwave Secure Checkout
            </DialogTitle>
            <DialogDescription className="text-[11px]">
              Complete your payment below inside Mapstar, then tap Verify Payment.
            </DialogDescription>
          </DialogHeader>
          <div className="flex-1 min-h-0 bg-white">
            {flwPaymentLink && (
              <iframe
                src={flwPaymentLink}
                title="Flutterwave Checkout"
                className="w-full h-full border-0"
                allow="payment *"
              />
            )}
          </div>
          <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#080F1C] flex items-center justify-between gap-2 shrink-0">
            {flwPaymentLink && (
              <a
                href={flwPaymentLink}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] font-semibold text-[#3B6FE0] hover:underline"
              >
                Open in browser
              </a>
            )}
            <Button
              type="button"
              disabled={busy}
              onClick={() => verifyFlutterwavePayment(flwTxRef, null)}
              className="ml-auto h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />}
              Verify Payment
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Stage 3: Verified Review Modal (Mapstar transactions only) */}
      <Dialog open={reviewOpen} onOpenChange={setReviewOpen}>
        <DialogContent className="max-w-md bg-white dark:bg-[#0B1322] border border-[#DCE7F7] dark:border-[#223250] rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Leave Verified Review</DialogTitle>
            <DialogDescription className="text-xs">{listingTitle}</DialogDescription>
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
              <Label htmlFor="deal-review-comment" className="text-xs font-semibold">
                Comment (min 5 characters)
              </Label>
              <Textarea
                id="deal-review-comment"
                required
                minLength={5}
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                placeholder="Share your experience with this transaction..."
                className="mt-1 text-xs rounded-xl min-h-[80px]"
              />
            </div>
            <Button
              type="submit"
              disabled={busy}
              className="w-full h-10 rounded-xl bg-[#3B6FE0] hover:bg-[#2A54BF] text-white text-xs font-bold cursor-pointer"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Submit Verified Review'}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
