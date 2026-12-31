'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { GLOBAL_REFRESH_EVENT } from '@/components/mapstar/invisible-auto-refresh'
import { Wallet, ArrowUpRight, Sparkles, Loader2, CheckCircle2, Eye, EyeOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { toast } from 'sonner'

interface WalletDashboardProps {
  scope?: 'user' | 'super'
  title?: string
  headerSlot?: React.ReactNode
  onWalletLoaded?: (data: { starCredits: number; starCreditsPerPremiumListing: number }) => void
  onAddBankDetails?: () => void
}

// Module-level cache so revisiting Me (remounts) doesn't refetch the wallet
// every time. Invalidated explicitly after a withdrawal.
const walletCache = new Map<string, { at: number; data: any }>()
const WALLET_CACHE_TTL_MS = 60_000

export default function WalletDashboard({
  scope = 'user',
  title,
  headerSlot,
  onWalletLoaded,
  onAddBankDetails,
}: WalletDashboardProps) {
  const [totalBalanceNaira, setTotalBalanceNaira] = useState(0)
  const [subWallets, setSubWallets] = useState<any[]>([])
  const [starCredits, setStarCredits] = useState(0)
  const [starCreditsCost, setStarCreditsCost] = useState(500)
  const [withdrawals, setWithdrawals] = useState<any[]>([])
  const [pendingSettlement, setPendingSettlement] = useState(0)
  const [advancesOutstanding, setAdvancesOutstanding] = useState(0)
  const [totalEarnings, setTotalEarnings] = useState(0)
  const [bankAccount, setBankAccount] = useState<any>(null)
  const [payouts, setPayouts] = useState<any[]>([])
  const [dialogMode, setDialogMode] = useState<'withdraw' | 'speedup'>('withdraw')
  const [quote, setQuote] = useState<any>(null)
  const [quoting, setQuoting] = useState(false)
  const [loadingWallet, setLoadingWallet] = useState(true)
  const [showBalance, setShowBalance] = useState(true)

  const [withdrawOpen, setWithdrawOpen] = useState(false)
  const [provider, setProvider] = useState('FLUTTERWAVE')
  const [amountNaira, setAmountNaira] = useState('')
  const [bankName, setBankName] = useState('')
  const [accountNumber, setAccountNumber] = useState('')
  const [accountName, setAccountName] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const applyWalletData = useCallback(
    (data: any) => {
      setTotalBalanceNaira(data.totalBalanceNaira || 0)
      setSubWallets(data.subWallets || [])
      setStarCredits(data.starCredits ?? 0)
      setStarCreditsCost(data.starCreditsPerPremiumListing ?? 500)
      setWithdrawals(data.withdrawals || [])
      setPendingSettlement(Number(data.pendingSettlementNaira) || 0)
      setAdvancesOutstanding(Number(data.speedupAdvancesOutstandingNaira) || 0)
      setTotalEarnings(Number(data.totalEarningsNaira) || 0)
      setBankAccount(data.bankAccount || null)
      setPayouts(Array.isArray(data.payouts) ? data.payouts : [])
      onWalletLoaded?.({
        starCredits: data.starCredits ?? 0,
        starCreditsPerPremiumListing: data.starCreditsPerPremiumListing ?? 500,
      })
    },
    [onWalletLoaded]
  )

  const fetchWallets = useCallback(
    async (force = false) => {
      if (!force) {
        const cached = walletCache.get(scope)
        if (cached && Date.now() - cached.at < WALLET_CACHE_TTL_MS) {
          applyWalletData(cached.data)
          setLoadingWallet(false)
          return
        }
      }
      try {
        const url = scope === 'super' ? '/api/wallets?scope=super' : '/api/wallets'
        const res = await fetch(url, { cache: 'no-store' })
        if (!res.ok) return
        const data = await res.json()
        if (data.ok) {
          walletCache.set(scope, { at: Date.now(), data })
          applyWalletData(data)
        }
      } catch {} finally {
        setLoadingWallet(false)
      }
    },
    [scope, applyWalletData]
  )

  const refreshInFlightRef = useRef(false)

  useEffect(() => {
    fetchWallets()
  }, [fetchWallets])

  useEffect(() => {
    const onGlobalRefresh = async () => {
      if (document.visibilityState !== 'visible' || refreshInFlightRef.current) return
      refreshInFlightRef.current = true
      try {
        await fetchWallets(true)
      } finally {
        refreshInFlightRef.current = false
      }
    }
    window.addEventListener(GLOBAL_REFRESH_EVENT, onGlobalRefresh)
    return () => window.removeEventListener(GLOBAL_REFRESH_EVENT, onGlobalRefresh)
  }, [fetchWallets])

  async function handleWithdraw(e: React.FormEvent) {
    e.preventDefault()
    const netAmount = Math.round(Number(amountNaira))

    // Super wallet keeps the legacy manual-bank flow (admin-managed).
    if (scope === 'super') {
      setSubmitting(true)
      try {
        const res = await fetch('/api/wallets', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'withdraw',
            scope,
            provider,
            amountNaira: netAmount,
            bankName: bankName.trim(),
            accountNumber: accountNumber.trim(),
            accountName: accountName.trim(),
          }),
        })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || 'Withdrawal failed')
        toast.success(data.message || 'Withdrawal submitted!')
        setWithdrawOpen(false)
        setAmountNaira('')
        walletCache.delete(scope)
        fetchWallets(true)
      } catch (err: any) {
        toast.error(err?.message || 'Withdrawal failed')
      } finally {
        setSubmitting(false)
      }
      return
    }

    if (!Number.isFinite(netAmount) || netAmount < 100) {
      toast.error('Minimum payout is ₦100.')
      return
    }

    // Step 1: quote the live Flutterwave transfer fee (never hardcoded).
    if (!quote) {
      setQuoting(true)
      try {
        const res = await fetch('/api/wallets', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: dialogMode === 'speedup' ? 'quote-speedup' : 'quote-withdraw',
            amountNaira: netAmount,
          }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(data.error || 'Could not quote the transfer fee.')
        setQuote(data)
        toast.success(
          `Transfer fee ₦${Number(data.feeNaira || 0).toLocaleString()} — total debit ₦${Number(data.totalDebitNaira || 0).toLocaleString()}`
        )
      } catch (err: any) {
        toast.error(err?.message || 'Could not quote the transfer fee.')
      } finally {
        setQuoting(false)
      }
      return
    }

    // Step 2: confirm — pays out directly to the registered bank account.
    setSubmitting(true)
    try {
      const res = await fetch('/api/wallets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: dialogMode === 'speedup' ? 'speedup' : 'withdraw',
          scope,
          provider,
          amountNaira: netAmount,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Payout failed')
      toast.success(
        data.message ||
          (dialogMode === 'speedup' ? 'Speed Up submitted!' : 'Withdrawal submitted!')
      )
      setWithdrawOpen(false)
      setAmountNaira('')
      setQuote(null)
      walletCache.delete(scope)
      fetchWallets(true)
    } catch (err: any) {
      toast.error(err?.message || 'Payout failed')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleRefreshPayout(payoutId: string) {
    try {
      const res = await fetch('/api/wallets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'refresh-payout', payoutId }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Could not refresh payout status')
      toast.success(data.message || 'Payout status refreshed')
      walletCache.delete(scope)
      fetchWallets(true)
    } catch (err: any) {
      toast.error(err?.message || 'Could not refresh payout status')
    }
  }

  return (
    <div className="relative overflow-hidden bg-white dark:bg-[#0B1322] border border-slate-200 dark:border-slate-800 border-l-[4px] border-l-[#D4AF37] rounded-3xl p-5 sm:p-6 shadow-xl space-y-4">
      <span className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#C9A227]/80 to-transparent" />
      {headerSlot && (
        <div className="pb-4 border-b border-slate-100 dark:border-slate-800/80">
          {headerSlot}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#5F7291] dark:text-[#93A7C4] flex items-center gap-1.5">
            <Wallet className="h-3.5 w-3.5 text-[#3B6FE0] dark:text-[#7FA8FF]" />
            <span>{title || (scope === 'super' ? 'Admin Star Wallet' : 'Total Wallet Balance')}</span>
            <button
              type="button"
              onClick={() => setShowBalance((prev) => !prev)}
              aria-label={showBalance ? 'Hide balance' : 'Show balance'}
              title={showBalance ? 'Hide balance' : 'Show balance'}
              className="ml-1 p-1 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 text-[#5F7291] dark:text-[#93A7C4] cursor-pointer"
            >
              {showBalance ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            </button>
          </div>
          <div className="text-3xl font-black text-[#0F1B2D] dark:text-white mt-1 tracking-tight">
            {loadingWallet ? (
              <span className="block h-9 w-44 max-w-full rounded-lg bg-slate-200 dark:bg-slate-700 animate-pulse" />
            ) : showBalance ? (
              `₦${totalBalanceNaira.toLocaleString()}`
            ) : (
              '₦••••••'
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {scope === 'user' && (
            <div className="px-3 py-1.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-right">
              <div className="text-[10px] font-bold uppercase text-amber-700 dark:text-amber-300 flex items-center gap-1">
                <Sparkles className="h-3 w-3" /> Star Credits
              </div>
              <div className="text-sm font-extrabold text-amber-900 dark:text-amber-200">
                {loadingWallet ? (
                  <span className="block h-4 w-14 rounded bg-amber-200/70 dark:bg-amber-800/60 animate-pulse" />
                ) : (
                  `${starCredits.toLocaleString()} pts`
                )}
              </div>
            </div>
          )}
          {scope === 'user' && pendingSettlement > 0 && (
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setDialogMode('speedup')
                setQuote(null)
                setWithdrawOpen(true)
              }}
              className="h-9 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#0F1B2D] text-xs font-black cursor-pointer shadow-sm"
              title="Get pending earnings paid to your bank account now"
            >
              ⚡ Speed Up
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setDialogMode('withdraw')
              setQuote(null)
              setWithdrawOpen(true)
            }}
            className="h-9 px-4 rounded-xl bg-[#3B6FE0] hover:bg-[#2A54BF] text-white text-xs font-bold cursor-pointer"
          >
            <ArrowUpRight className="h-3.5 w-3.5 mr-1" /> Withdraw
          </Button>
        </div>
      </div>

      {/* Sub-Wallets Breakdown across Financial APIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {loadingWallet && subWallets.length === 0
          ? Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="p-3 rounded-2xl bg-[#F6F9FF] dark:bg-[#0F172A] border border-[#DCE7F7]/80 dark:border-slate-800 space-y-2"
              >
                <div className="h-3 w-16 rounded bg-slate-200 dark:bg-slate-700 animate-pulse" />
                <div className="h-4 w-20 rounded bg-slate-200 dark:bg-slate-700 animate-pulse" />
                <div className="h-2.5 w-12 rounded bg-slate-200 dark:bg-slate-700 animate-pulse" />
              </div>
            ))
          : subWallets.map((w) => (
          <div
            key={w.provider}
            className="p-3 rounded-2xl bg-[#F6F9FF] dark:bg-[#0F172A] border border-[#DCE7F7]/80 dark:border-slate-800 space-y-1"
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-bold text-[#0F1B2D] dark:text-white truncate">
                {w.label}
              </span>
              {w.status === 'COMING_SOON' ? (
                <Badge variant="outline" className="text-[8px] px-1 py-0">Soon</Badge>
              ) : (
                <CheckCircle2 className="h-3 w-3 text-emerald-500 shrink-0" />
              )}
            </div>
            <div className="text-sm font-extrabold text-[#2A54BF] dark:text-[#7FA8FF]">
              {showBalance ? `₦${Number(w.balanceNaira || 0).toLocaleString()}` : '₦••••'}
            </div>
            <div className="text-[9px] text-[#5F7291] dark:text-[#93A7C4]">{w.category}</div>
          </div>
        ))}
      </div>

      {scope === 'user' && (
        <div className="rounded-2xl bg-[#F6F9FF] dark:bg-[#0F172A] border border-[#DCE7F7]/80 dark:border-slate-800 px-3.5 py-3 space-y-1.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-[#5F7291] dark:text-[#93A7C4] font-semibold">Total earnings</span>
            <strong className="text-[#0F1B2D] dark:text-white">
              {loadingWallet ? '…' : showBalance ? `₦${totalEarnings.toLocaleString()}` : '₦••••••'}
            </strong>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#5F7291] dark:text-[#93A7C4] font-semibold">Pending settlement</span>
            <strong className="text-amber-700 dark:text-amber-300">
              {loadingWallet ? '…' : showBalance ? `₦${pendingSettlement.toLocaleString()}` : '₦••••••'}
            </strong>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#5F7291] dark:text-[#93A7C4] font-semibold">Available to withdraw</span>
            <strong className="text-emerald-700 dark:text-emerald-300">
              {loadingWallet ? '…' : showBalance ? `₦${totalBalanceNaira.toLocaleString()}` : '₦••••••'}
            </strong>
          </div>
          {advancesOutstanding > 0 && (
            <div className="flex items-center justify-between">
              <span className="text-[#5F7291] dark:text-[#93A7C4] font-semibold">Speed Up advances outstanding</span>
              <strong className="text-[#0F1B2D] dark:text-white">
                {showBalance ? `₦${advancesOutstanding.toLocaleString()}` : '₦••••••'}
              </strong>
            </div>
          )}
          <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/70 dark:border-slate-800">
            <span className="text-[#5F7291] dark:text-[#93A7C4] font-semibold">Payout bank account</span>
            {bankAccount ? (
              <span className="font-bold text-[#0F1B2D] dark:text-white truncate">
                {bankAccount.bankName} · {bankAccount.accountLast4}
                {bankAccount.verifiedAt ? ' · Verified' : ''}
              </span>
            ) : (
              <button
                type="button"
                onClick={() => onAddBankDetails?.()}
                className="font-bold text-[#3B6FE0] dark:text-[#7FA8FF] underline cursor-pointer shrink-0"
              >
                Add in Settings › Finance
              </button>
            )}
          </div>
          <p className="text-[11px] text-[#5F7291] dark:text-[#93A7C4] leading-relaxed">
            Earn Star Credits on every Mapstar Direct or Escrow transaction. Redeem {starCreditsCost} Star Credits for a Premium Listing via the floating My Listings button.
            Pending earnings settle into your available balance automatically; Speed Up pays them to your bank immediately with no second withdrawal needed.
          </p>
        </div>
      )}

      {scope === 'user' && payouts.length > 0 ? (
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#5F7291] dark:text-[#93A7C4]">
            Payout History
          </div>
          {payouts.slice(0, 6).map((p) => {
            const isPending = ['REQUESTED', 'FEE_QUOTED', 'APPROVED', 'PROCESSING'].includes(p.status)
            return (
              <div key={p.id} className="flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                <span className="truncate">
                  {p.kind === 'SPEEDUP' ? '⚡ Speed Up' : 'Withdrawal'} · {p.bankName || ''}{' '}
                  {p.accountLast4 || ''}
                </span>
                <span className="flex items-center gap-2 shrink-0">
                  <span className="font-mono font-bold">
                    ₦{Number(p.amountNaira).toLocaleString()} · Flutterwave processing fee: ₦{Number(p.feeNaira || 0).toLocaleString()} · {p.status}
                  </span>
                  {isPending && (
                    <button
                      type="button"
                      onClick={() => handleRefreshPayout(p.id)}
                      title="Refresh transfer status with Flutterwave"
                      className="underline text-[#3B6FE0] dark:text-[#7FA8FF] font-bold cursor-pointer"
                    >
                      Refresh
                    </button>
                  )}
                </span>
              </div>
            )
          })}
        </div>
      ) : withdrawals.length > 0 ? (
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#5F7291]">
            Recent Withdrawals
          </div>
          {withdrawals.slice(0, 3).map((wd) => (
            <div key={wd.id} className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300">
              <span>{wd.bankName} · {wd.accountNumber} ({wd.provider})</span>
              <span className="font-mono font-bold">₦{Number(wd.amountNaira).toLocaleString()} · {wd.status}</span>
            </div>
          ))}
        </div>
      ) : null}

      <Dialog open={withdrawOpen} onOpenChange={setWithdrawOpen}>
        <DialogContent className="max-w-md bg-white dark:bg-[#0B1322] border border-slate-200 dark:border-slate-800 rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              {dialogMode === 'speedup' ? 'Speed Up Payout' : 'Withdraw Funds'}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {scope === 'super'
                ? 'Transfer funds from your financial API sub-wallet to your Nigerian bank account.'
                : dialogMode === 'speedup'
                ? 'Pay your pending earnings directly to your registered bank account now. No further withdrawal is needed for this amount.'
                : 'Transfer your available balance to the bank account registered in Settings › Finance.'}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleWithdraw} className="space-y-3 mt-2">
            <div>
              <Label className="text-xs font-semibold">Source Sub-Wallet</Label>
              <select
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
                className="mt-1 w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-xs"
              >
                {subWallets
                  .filter((w) => w.status === 'ACTIVE')
                  .map((w) => (
                    <option key={w.provider} value={w.provider}>
                      {w.label} (₦{Number(w.balanceNaira || 0).toLocaleString()})
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <Label className="text-xs font-semibold">
                {scope === 'user' ? 'Amount you will receive (₦)' : 'Amount (₦)'}
              </Label>
              <Input
                type="number"
                min={100}
                required
                value={amountNaira}
                onChange={(e) => {
                  setAmountNaira(e.target.value)
                  setQuote(null)
                }}
                placeholder="e.g. 50000"
                className="mt-1 h-9 text-xs rounded-xl"
              />
            </div>
            {scope === 'user' &&
              (bankAccount ? (
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  To: <strong>{bankAccount.bankName} {bankAccount.accountLast4}</strong>
                  {bankAccount.accountName ? ` (${bankAccount.accountName})` : ''}
                </p>
              ) : (
                <p className="text-[11px] text-rose-600 dark:text-rose-400 font-semibold">
                  No bank account registered — add one in Settings › Finance first.
                </p>
              ))}
            {scope === 'user' && quote && (
              <div className="rounded-xl bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-3 space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Amount to receive</span>
                  <strong>₦{Number(quote.netNaira || 0).toLocaleString()}</strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Flutterwave processing fee:</span>
                  <strong>₦{Number(quote.feeNaira || 0).toLocaleString()}</strong>
                </div>
                <div className="flex items-center justify-between pt-1 border-t border-slate-200 dark:border-slate-800">
                  <span className="font-bold">Total debit</span>
                  <strong>₦{Number(quote.totalDebitNaira || 0).toLocaleString()}</strong>
                </div>
              </div>
            )}
            {scope === 'super' && (
              <>
                <div>
                  <Label className="text-xs font-semibold">Bank Name</Label>
                  <Input
                    required
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    placeholder="e.g. Access Bank, GTBank, OPay"
                    className="mt-1 h-9 text-xs rounded-xl"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label className="text-xs font-semibold">Account Number</Label>
                    <Input
                      required
                      maxLength={10}
                      value={accountNumber}
                      onChange={(e) => setAccountNumber(e.target.value)}
                      placeholder="10 digits"
                      className="mt-1 h-9 text-xs rounded-xl"
                    />
                  </div>
                  <div>
                    <Label className="text-xs font-semibold">Account Name</Label>
                    <Input
                      required
                      value={accountName}
                      onChange={(e) => setAccountName(e.target.value)}
                      placeholder="Full Name"
                      className="mt-1 h-9 text-xs rounded-xl"
                    />
                  </div>
                </div>
              </>
            )}
            <Button
              type="submit"
              disabled={submitting || quoting}
              className="w-full h-10 rounded-xl bg-[#3B6FE0] hover:bg-[#2A54BF] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              {submitting || quoting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : scope === 'super' ? (
                'Submit Withdrawal'
              ) : !quote ? (
                'Get fee quote'
              ) : dialogMode === 'speedup' ? (
                'Confirm Speed Up payout'
              ) : (
                'Confirm withdrawal'
              )}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
