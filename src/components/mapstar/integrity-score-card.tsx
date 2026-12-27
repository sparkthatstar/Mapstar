'use client'

import { useEffect, useState } from 'react'
import { ShieldCheck, ChevronDown, Info } from 'lucide-react'
import { Badge } from '@/components/ui/badge'

export interface IntegrityScoreData {
  modelVersion: string
  mis: number
  band: 'EXCEPTIONAL' | 'VERY_HIGH' | 'STRONG' | 'DEVELOPING' | 'NEW_BASELINE' | 'AT_RISK'
  confidence: number
  confidenceBand: 'INSTITUTIONAL' | 'HIGH' | 'MODERATE' | 'LOW'
  components: {
    baseline: number
    transactions: number
    transactionsQty: number
    transactionsValue: number
    reviews: number
    reviewsPositive: number
    reviewsNegative: number
    accountAge: number
    kyc: number
    conduct: number
    penalties: number
  }
  stats: {
    verifiedDealsCount: number
    uniqueVerifiedReviewers: number
  }
}

const BAND_META: Record<
  IntegrityScoreData['band'],
  { label: string; colorClass: string; barClass: string }
> = {
  EXCEPTIONAL: {
    label: 'Exceptional',
    colorClass: 'text-emerald-600 dark:text-emerald-400',
    barClass: 'from-emerald-500 to-[#D4AF37]',
  },
  VERY_HIGH: {
    label: 'Very High',
    colorClass: 'text-[#2A54BF] dark:text-[#7FA8FF]',
    barClass: 'from-[#3B6FE0] to-[#D4AF37]',
  },
  STRONG: {
    label: 'Strong',
    colorClass: 'text-[#2A54BF] dark:text-[#7FA8FF]',
    barClass: 'from-[#3B6FE0] to-sky-400',
  },
  DEVELOPING: {
    label: 'Developing',
    colorClass: 'text-amber-600 dark:text-[#E4C35A]',
    barClass: 'from-[#C9A227] to-[#F5D76E]',
  },
  NEW_BASELINE: {
    label: 'New Baseline',
    colorClass: 'text-slate-700 dark:text-slate-300',
    barClass: 'from-slate-400 to-[#3B6FE0]',
  },
  AT_RISK: {
    label: 'At Risk',
    colorClass: 'text-rose-600 dark:text-rose-400',
    barClass: 'from-rose-600 to-amber-500',
  },
}

const CONFIDENCE_LABELS: Record<IntegrityScoreData['confidenceBand'], string> = {
  INSTITUTIONAL: 'Institutional Evidence',
  HIGH: 'High Evidence',
  MODERATE: 'Moderate Evidence',
  LOW: 'Low Evidence',
}

// Module-level cache so revisiting Me (remounts) doesn't refetch and make
// the server recompute the full MIS evidence scan every time.
const integrityCache = new Map<string, { at: number; data: IntegrityScoreData }>()
const INTEGRITY_CACHE_TTL_MS = 60_000

export default function IntegrityScoreCard({
  userId,
  initialData,
  compact = false,
}: {
  userId: string
  initialData?: IntegrityScoreData | null
  compact?: boolean
}) {
  const [data, setData] = useState<IntegrityScoreData | null>(initialData ?? null)
  const [expanded, setExpanded] = useState(false)

  useEffect(() => {
    if (initialData) {
      setData(initialData)
      return
    }
    if (!userId) return
    const cached = integrityCache.get(userId)
    if (cached && Date.now() - cached.at < INTEGRITY_CACHE_TTL_MS) {
      setData(cached.data)
      return
    }
    let cancelled = false
    fetch(`/api/reputation?userId=${encodeURIComponent(userId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((res) => {
        if (cancelled || !res?.integrity) return
        integrityCache.set(userId, { at: Date.now(), data: res.integrity })
        setData(res.integrity)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [userId, initialData])

  if (!data) {
    // Render the card structure immediately with shimmer placeholders
    // while the score computes, instead of popping in all at once.
    return (
      <div
        aria-busy="true"
        className={`rounded-2xl border border-[#DCE7F7] dark:border-[#223250] bg-[#F6F9FF]/80 dark:bg-[#080F1C]/80 ${
          compact ? 'p-3' : 'p-4'
        } space-y-2.5`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="h-7 w-7 rounded-lg bg-slate-200 dark:bg-slate-700 animate-pulse shrink-0" />
            <div className="min-w-0 space-y-1.5">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#0F1B2D] dark:text-[#EAF2FF] truncate">
                Mapstar Integrity Score
              </div>
              <div className="h-2.5 w-36 max-w-full rounded bg-slate-200 dark:bg-slate-700 animate-pulse" />
            </div>
          </div>
          <div className="h-7 w-12 rounded bg-slate-200 dark:bg-slate-700 animate-pulse shrink-0" />
        </div>
        <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-700 animate-pulse" />
        <div className="h-2.5 w-52 max-w-full rounded bg-slate-200 dark:bg-slate-700 animate-pulse" />
      </div>
    )
  }

  const meta = BAND_META[data.band] || BAND_META.NEW_BASELINE
  const pct = Math.max(0, Math.min(100, ((data.mis - 200) / 800) * 100))

  return (
    <div
      className={`rounded-2xl border border-[#DCE7F7] dark:border-[#223250] bg-[#F6F9FF]/80 dark:bg-[#080F1C]/80 ${
        compact ? 'p-3' : 'p-4'
      } space-y-2.5`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="h-7 w-7 rounded-lg bg-[#0F1E3D] text-[#F5D76E] flex items-center justify-center shrink-0 border border-[#D4AF37]/50">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#0F1B2D] dark:text-[#EAF2FF] truncate">
              Mapstar Integrity Score
            </div>
            <div className="text-[10px] text-[#5F7291] dark:text-[#93A7C4]">
              Scale 200–1,000 · {CONFIDENCE_LABELS[data.confidenceBand]} ({Math.round(data.confidence * 100)}%)
            </div>
          </div>
        </div>

        <div className="text-right shrink-0">
          <div className={`text-xl font-black leading-none ${meta.colorClass}`}>{data.mis}</div>
          <Badge className="mt-1 bg-white dark:bg-[#101A2B] text-[#0F1B2D] dark:text-[#EAF2FF] border border-[#DCE7F7] dark:border-[#223250] text-[9px] font-bold px-1.5 py-0">
            {meta.label}
          </Badge>
        </div>
      </div>

      {/* Progress gauge from 200 to 1,000 */}
      <div className="space-y-1">
        <div className="h-2 w-full rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
          <div
            className={`h-full rounded-full bg-gradient-to-r ${meta.barClass} transition-all duration-500`}
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-[9px] font-mono text-[#5F7291] dark:text-[#93A7C4]">
          <span>200</span>
          <span>500 Start</span>
          <span>700</span>
          <span>1,000</span>
        </div>
      </div>

      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center justify-between text-[11px] font-semibold text-[#2A54BF] dark:text-[#7FA8FF] hover:underline pt-0.5 cursor-pointer"
      >
        <span className="inline-flex items-center gap-1">
          <Info className="h-3 w-3" />
          Score Breakdown
        </span>
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${expanded ? 'rotate-180' : ''}`} />
      </button>

      {expanded && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 pt-1 text-[10px]">
          <div className="rounded-lg bg-white dark:bg-[#101A2B] border border-[#DCE7F7]/80 dark:border-[#223250] px-2 py-1.5">
            <div className="text-[#5F7291] dark:text-[#93A7C4]">Verified Deals</div>
            <div className="font-bold text-[#0F1B2D] dark:text-white">+{data.components.transactions} / 150</div>
          </div>
          <div className="rounded-lg bg-white dark:bg-[#101A2B] border border-[#DCE7F7]/80 dark:border-[#223250] px-2 py-1.5">
            <div className="text-[#5F7291] dark:text-[#93A7C4]">Reviews</div>
            <div className={`font-bold ${data.components.reviews < 0 ? 'text-rose-500' : 'text-[#0F1B2D] dark:text-white'}`}>
              {data.components.reviews >= 0 ? `+${data.components.reviews}` : data.components.reviews} / 150
            </div>
          </div>
          <div className="rounded-lg bg-white dark:bg-[#101A2B] border border-[#DCE7F7]/80 dark:border-[#223250] px-2 py-1.5">
            <div className="text-[#5F7291] dark:text-[#93A7C4]">Active Age</div>
            <div className="font-bold text-[#0F1B2D] dark:text-white">+{data.components.accountAge} / 100</div>
          </div>
          <div className="rounded-lg bg-white dark:bg-[#101A2B] border border-[#DCE7F7]/80 dark:border-[#223250] px-2 py-1.5">
            <div className="text-[#5F7291] dark:text-[#93A7C4]">KYC</div>
            <div className="font-bold text-[#0F1B2D] dark:text-white">+{data.components.kyc} / 50</div>
          </div>
          <div className="rounded-lg bg-white dark:bg-[#101A2B] border border-[#DCE7F7]/80 dark:border-[#223250] px-2 py-1.5">
            <div className="text-[#5F7291] dark:text-[#93A7C4]">Conduct</div>
            <div className="font-bold text-[#0F1B2D] dark:text-white">+{data.components.conduct} / 50</div>
          </div>
          <div className="rounded-lg bg-white dark:bg-[#101A2B] border border-[#DCE7F7]/80 dark:border-[#223250] px-2 py-1.5">
            <div className="text-[#5F7291] dark:text-[#93A7C4]">Penalties</div>
            <div className={`font-bold ${data.components.penalties > 0 ? 'text-rose-500' : 'text-[#0F1B2D] dark:text-white'}`}>
              -{data.components.penalties}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
