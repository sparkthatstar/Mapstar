'use client'

import { useState, useEffect, useCallback } from 'react'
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
}: WalletDashboardProps) {
  const [totalBalanceNaira, setTotalBalanceNaira] = useState(0)
  const [subWallets, setSubWallets] = useState<any[]>([])
  const [starCredits, setStarCredits] = useState(0)
  const [starCreditsCost, setStarCreditsCost] = useState(500)
  const [withdrawals, setWithdrawals] = useState<any[]>([])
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

  useEffect(() => {
    fetchWallets()
  }, [fetchWallets])

  async function handleWithdraw(e: React.FormEvent) {
    e.preventDefault()
    setSubmitting(true)
    try {
      const res = await fetch('/api/wallets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'withdraw',
          scope,
          provider,
          amountNaira: Number(amountNaira),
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
            <span>{title || (scope === 'super' ? 'Admin Super Wallet' : 'Total Wallet Balance')}</span>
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
          <Button
            type="button"
            size="sm"
            onClick={() => setWithdrawOpen(true)}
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
        <p className="text-[11px] text-[#5F7291] dark:text-[#93A7C4]">
          Earn Star Credits on every Mapstar Direct or Escrow transaction. Redeem {starCreditsCost} Star Credits for a Premium Listing under My Listings below.
        </p>
      )}

      {withdrawals.length > 0 && (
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
      )}

      <Dialog open={withdrawOpen} onOpenChange={setWithdrawOpen}>
        <DialogContent className="max-w-md bg-white dark:bg-[#0B1322] border border-slate-200 dark:border-slate-800 rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Withdraw Funds</DialogTitle>
            <DialogDescription className="text-xs">
              Transfer funds from your financial API sub-wallet to your Nigerian bank account.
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
              <Label className="text-xs font-semibold">Amount (₦)</Label>
              <Input
                type="number"
                min={100}
                required
                value={amountNaira}
                onChange={(e) => setAmountNaira(e.target.value)}
                placeholder="e.g. 50000"
                className="mt-1 h-9 text-xs rounded-xl"
              />
            </div>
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
            <Button
              type="submit"
              disabled={submitting}
              className="w-full h-10 rounded-xl bg-[#3B6FE0] hover:bg-[#2A54BF] text-white text-xs font-bold cursor-pointer"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Submit Withdrawal'}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
