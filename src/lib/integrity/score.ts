import { db } from '@/lib/db'

export const MIS_MODEL_VERSION = 'v2.1'

export const CATEGORY_MEDIAN_NAIRA: Record<string, number> = {
  REAL_ESTATE: 600_000,
  CARS: 5_000_000,
  ELECTRONICS: 150_000,
  HOME_GOODS: 150_000,
  OTHER_ITEMS: 150_000,
  FASHION: 40_000,
}

const AGE_CURVE: Array<[number, number]> = [
  [0, 0],
  [1 / 12, 0],
  [1, 5],
  [2, 12],
  [3, 22],
  [4, 34],
  [5, 48],
  [6, 63],
  [7, 76],
  [8, 89],
  [9, 100],
]

const V_MAX_PER_DEAL = 2.0
const MS_PER_MONTH = 1000 * 60 * 60 * 24 * 30.4375
const MS_PER_YEAR = 1000 * 60 * 60 * 24 * 365.25

export interface MisEvidenceDeal {
  dealId: string
  agreementId?: string | null
  buyerId: string
  category: string
  netAmountNaira: number
  status: string
  paymentVerified: boolean
  refunded: boolean
  agentShare: number
  totalSharesOnDeal: number
}

export interface MisEvidenceReview {
  reviewId: string
  dealId?: string | null
  authorId: string
  rating: number
  verifiedDeal: boolean
  ageMonths: number
}

export interface MisEvidenceInput {
  deals: MisEvidenceDeal[]
  reviews: MisEvidenceReview[]
  activeYears: number
  kyc: {
    emailVerified: boolean
    phoneVerified: boolean
    govIdVerified: boolean
    livenessVerified: boolean
    professionalVerified: boolean
  }
  conduct: {
    workflowComplianceRate: number
    distinctBuyerInquiries: number
    fastResponseRate: number
    listingRenewalRate?: number
  }
  penalties: Array<{
    confirmed: boolean
    severity: string
    deduction?: number
    ageMonths: number
  }>
}

export interface MisResult {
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

function finiteOr(val: unknown, fallback = 0): number {
  const n = Number(val)
  return Number.isFinite(n) ? n : fallback
}

function clamp(min: number, max: number, val: unknown): number {
  const n = finiteOr(val, min)
  return Math.max(min, Math.min(max, n))
}

export function computeAgeScore(activeYearsRaw: number): number {
  const activeYears = Math.max(0, finiteOr(activeYearsRaw, 0))
  if (activeYears <= 1 / 12) return 0
  if (activeYears >= 9) return 100
  for (let i = 1; i < AGE_CURVE.length; i++) {
    const [y0, p0] = AGE_CURVE[i - 1]
    const [y1, p1] = AGE_CURVE[i]
    if (activeYears <= y1) {
      return p0 + ((activeYears - y0) / (y1 - y0)) * (p1 - p0)
    }
  }
  return 100
}

export function computeKycScore(kyc: MisEvidenceInput['kyc']): number {
  let k = 0
  if (kyc.emailVerified) k += 5
  if (kyc.phoneVerified) k += 10
  if (kyc.govIdVerified) k += 25
  if (kyc.livenessVerified) k += 5
  if (kyc.professionalVerified) k += 5
  return k
}

export function computeConductScore(
  conduct: MisEvidenceInput['conduct'],
  verifiedDealsCount: number
): number {
  if (verifiedDealsCount <= 0) return 0
  const dealSampleScale = Math.min(1, verifiedDealsCount / 5)
  const workflowScore = 25 * clamp(0, 1, conduct.workflowComplianceRate) * dealSampleScale

  const inquiries = Math.max(0, finiteOr(conduct.distinctBuyerInquiries, 0))
  const responseScore =
    inquiries >= 3
      ? 25 *
        clamp(0, 1, conduct.fastResponseRate) *
        Math.min(1, inquiries / 5) *
        Math.min(1, verifiedDealsCount / 3)
      : 0

  // Small availability-renewal signal (max +3 pts within the 50-pt Conduct cap)
  const renewalScore = 3 * clamp(0, 1, conduct.listingRenewalRate ?? 0) * Math.min(1, verifiedDealsCount / 3)

  return clamp(0, 50, workflowScore + responseScore + renewalScore)
}

export function computePenaltyScore(penalties: MisEvidenceInput['penalties']): number {
  let total = 0
  for (const p of penalties) {
    if (!p || !p.confirmed) continue
    const age = Math.max(0, finiteOr(p.ageMonths, 0))
    if (p.severity === 'MINOR' && age < 12) {
      total += 10 * (1 - age / 12)
    } else if (p.severity === 'MAJOR' && age < 36) {
      total += 40 * (1 - age / 36)
    } else if (p.severity === 'SERIOUS' && age < 60) {
      total += 100 * (1 - age / 60)
    } else if (p.severity === 'SEVERE_FRAUD') {
      total += Math.max(150, finiteOr(p.deduction, 200))
    }
  }
  return total
}

export function calculateMISFromEvidence(agent: MisEvidenceInput): MisResult {
  // 1. Deduplicate reviews (1 per dealId+authorId; edits update original)
  const seenReviews = new Map<string, MisEvidenceReview>()
  for (const r of agent.reviews || []) {
    if (!r) continue
    const key = r.dealId ? `${r.dealId}:${r.authorId}` : r.reviewId
    if (key) seenReviews.set(key, r)
  }

  // 2. Deduplicate deals by agreementId || dealId
  const seenDeals = new Map<string, MisEvidenceDeal>()
  for (const d of agent.deals || []) {
    if (!d) continue
    const key = d.agreementId || d.dealId
    if (key && !seenDeals.has(key)) seenDeals.set(key, d)
  }

  const buyerDealCounts = new Map<string, number>()
  let nEff = 0
  let vEff = 0
  let verifiedDealsCount = 0

  for (const d of seenDeals.values()) {
    if (d.status !== 'DEAL_COMPLETED') continue
    if (d.refunded) continue
    if (!d.paymentVerified) continue

    const netAmount = finiteOr(d.netAmountNaira, 0)
    if (netAmount <= 0) continue

    const rawShare = clamp(0, 1, d.agentShare)
    const totalShares = Math.max(1, finiteOr(d.totalSharesOnDeal, 1))
    const share = rawShare / totalShares
    if (share <= 0) continue

    const kBuyer = (buyerDealCounts.get(d.buyerId) || 0) + 1
    buyerDealCounts.set(d.buyerId, kBuyer)
    const repeatWeight = 1 / Math.sqrt(kBuyer)

    const median = CATEGORY_MEDIAN_NAIRA[d.category] || 600_000
    const sizeRamp = Math.min(1, netAmount / (0.15 * median))
    const valueUnits = Math.min(V_MAX_PER_DEAL, Math.pow(netAmount / median, 0.75))

    let suppression = 0
    for (const r of seenReviews.values()) {
      if (r.dealId === d.dealId && (r.rating === 1 || r.rating === 2)) {
        const age = Math.max(0, finiteOr(r.ageMonths, 0))
        const factor = Math.max(0, 1 - age / 24)
        suppression = Math.max(suppression, factor)
      }
    }

    const activeFactor = 1 - suppression
    nEff += share * repeatWeight * sizeRamp * activeFactor
    vEff += share * repeatWeight * valueUnits * activeFactor
    verifiedDealsCount += 1
  }

  const dq = 75 * (1 - Math.exp(-nEff / 22))
  const dv = 75 * (1 - Math.exp(-vEff / 18))
  const D = dq + dv

  // 3. Reviews (3-star strictly neutral; repeat damping on both positive & negative)
  const authorPosCount = new Map<string, number>()
  const authorNegCount = new Map<string, number>()
  const verifiedReviewers = new Set<string>()
  let sPos = 0
  let sNeg = 0

  for (const r of seenReviews.values()) {
    const rating = finiteOr(r.rating, 3)
    const age = Math.max(0, finiteOr(r.ageMonths, 0))
    if (r.verifiedDeal && r.authorId) verifiedReviewers.add(r.authorId)

    if (rating >= 4) {
      if (!r.verifiedDeal) continue
      const baseSignal = rating >= 5 ? 1.0 : 0.5
      const k = (authorPosCount.get(r.authorId) || 0) + 1
      authorPosCount.set(r.authorId, k)
      sPos += baseSignal * (1 / k) * Math.pow(2, -age / 36)
    } else if (rating <= 2) {
      const baseSignal = rating <= 1 ? 4.0 : 2.0
      const negWeight = r.verifiedDeal ? 1.0 : 0.25
      const k = (authorNegCount.get(r.authorId) || 0) + 1
      authorNegCount.set(r.authorId, k)
      sNeg += baseSignal * negWeight * (1 / k) * Math.max(0, 1 - age / 24)
    }
  }

  const rPos = 150 * (1 - Math.exp(-sPos / 20))
  const rNeg = 250 * (1 - Math.exp(-sNeg / 12))
  const R = rPos - rNeg

  const A = computeAgeScore(agent.activeYears)
  const K = computeKycScore(agent.kyc)
  const C = computeConductScore(agent.conduct, verifiedDealsCount)
  const P = computePenaltyScore(agent.penalties)

  const mis = Math.round(clamp(200, 1000, 500 + D + R + A + K + C - P))

  const band: MisResult['band'] =
    mis >= 900
      ? 'EXCEPTIONAL'
      : mis >= 800
      ? 'VERY_HIGH'
      : mis >= 700
      ? 'STRONG'
      : mis >= 550
      ? 'DEVELOPING'
      : mis >= 450
      ? 'NEW_BASELINE'
      : 'AT_RISK'

  const ecDeals = Math.min(1, verifiedDealsCount / 10)
  const ecReviews = Math.min(1, verifiedReviewers.size / 8)
  const ecKyc = K / 50
  const ecTenure = Math.min(1, Math.max(0, finiteOr(agent.activeYears, 0)) / 2)
  let confidence = 0.45 * ecDeals + 0.35 * ecReviews + 0.1 * ecKyc + 0.1 * ecTenure
  if (verifiedDealsCount === 0) confidence = Math.min(0.15, confidence)
  confidence = Number(confidence.toFixed(2))

  const confidenceBand: MisResult['confidenceBand'] =
    confidence >= 0.8
      ? 'INSTITUTIONAL'
      : confidence >= 0.55
      ? 'HIGH'
      : confidence >= 0.3
      ? 'MODERATE'
      : 'LOW'

  return {
    modelVersion: MIS_MODEL_VERSION,
    mis,
    band,
    confidence,
    confidenceBand,
    components: {
      baseline: 500,
      transactions: Number(D.toFixed(1)),
      transactionsQty: Number(dq.toFixed(1)),
      transactionsValue: Number(dv.toFixed(1)),
      reviews: Number(R.toFixed(1)),
      reviewsPositive: Number(rPos.toFixed(1)),
      reviewsNegative: Number(rNeg.toFixed(1)),
      accountAge: Number(A.toFixed(1)),
      kyc: K,
      conduct: Number(C.toFixed(1)),
      penalties: Number(P.toFixed(1)),
    },
    stats: {
      verifiedDealsCount,
      uniqueVerifiedReviewers: verifiedReviewers.size,
    },
  }
}

/**
 * Computes MIS for a Mapstar user from verified Prisma records and persists
 * an audit snapshot when IntegrityScoreSnapshot table is available.
 */
// Short-lived per-instance cache: recomputing MIS scans all seller deals,
// payments, reviews and DM history, which made the Me profile (and every
// reputation consumer) slow on repeat visits, especially from the APK.
const misCache = new Map<string, { at: number; result: MisResult }>()
const MIS_CACHE_TTL_MS = 60_000

export async function computeAgentMIS(userId: string): Promise<MisResult | null> {
  const now = Date.now()
  const cached = misCache.get(userId)
  if (cached && now - cached.at < MIS_CACHE_TTL_MS) return cached.result
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      status: true,
      emailVerified: true,
      ninVerified: true,
      bvnVerified: true,
      phone: true,
      createdAt: true,
      agent: {
        select: {
          approvalStatus: true,
          licenseNumber: true,
        },
      },
    },
  })
  if (!user) return null

  const [deals, reviews, latestKyc, dmMessages, penalties, activeListings] = await Promise.all([
    db.deal.findMany({
      where: { sellerId: userId },
      include: {
        payments: {
          select: {
            status: true,
            amountNaira: true,
            breakdown: true,
            providerTransactionId: true,
          },
        },
      },
    }),
    db.review.findMany({
      where: { revieweeId: userId },
      select: {
        id: true,
        dealId: true,
        authorId: true,
        rating: true,
        createdAt: true,
        deal: {
          select: {
            paymentMethod: true,
            paidAt: true,
          },
        },
      },
    }),
    db.kycSession
      .findFirst({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        select: { status: true, decision: true },
      })
      .catch(() => null),
    db.chatMessage
      .findMany({
        where: {
          channelId: { startsWith: 'dm-' },
          OR: [{ senderId: userId }, { channelId: { contains: userId } }],
        },
        orderBy: { createdAt: 'asc' },
        take: 400,
        select: { channelId: true, senderId: true, createdAt: true },
      })
      .catch(() => []),
    (db as any).integrityPenalty
      ?.findMany?.({
        where: { userId, revokedAt: null },
        select: { severity: true, deduction: true, confirmedAt: true },
      })
      .catch(() => []) ?? Promise.resolve([]),
    db.listing
      .findMany({
        where: {
          status: { not: 'DELISTED' },
          OR: [{ sellerId: userId }, { property: { agent: { userId } } }],
        },
        select: { lastRenewedAt: true },
      })
      .catch(() => []),
  ])

  const verifiedMethods = new Set(['FLUTTERWAVE', 'PAYSTACK', 'ESCROW'])
  const evidenceDeals: MisEvidenceDeal[] = []
  let compliantDeals = 0
  let completedDeals = 0

  for (const d of deals) {
    const hasVerifiedPayment =
      d.payments.some((p) => p.status === 'HELD' || p.status === 'RELEASED') ||
      Boolean(d.paidAt && d.paymentMethod && verifiedMethods.has(d.paymentMethod))
    const isRefunded = d.payments.some((p) => p.status === 'REFUNDED' || p.status === 'REFUNDING')

    // Net property/item value excluding platform/agreement/stamp fees if recorded
    const firstPaid = d.payments.find((p) => p.status === 'HELD' || p.status === 'RELEASED')
    const bd = firstPaid?.breakdown as Record<string, any> | null
    const netAmountNaira =
      bd && typeof bd.annualRentNaira === 'number' && bd.annualRentNaira > 0
        ? bd.annualRentNaira
        : d.agreedPrice

    if (d.status === 'DEAL_COMPLETED' && !isRefunded && hasVerifiedPayment) {
      completedDeals++
      compliantDeals++
    }

    evidenceDeals.push({
      dealId: d.id,
      agreementId: null,
      buyerId: d.buyerId,
      category: d.category,
      netAmountNaira,
      status: d.status,
      paymentVerified: hasVerifiedPayment,
      refunded: isRefunded,
      agentShare: 1,
      totalSharesOnDeal: 1,
    })
  }

  const evidenceReviews: MisEvidenceReview[] = reviews.map((r) => {
    const ageMonths = Math.max(0, (now - new Date(r.createdAt).getTime()) / MS_PER_MONTH)
    const isVerified = Boolean(
      r.dealId &&
        r.deal?.paidAt &&
        r.deal?.paymentMethod &&
        verifiedMethods.has(r.deal.paymentMethod)
    )
    return {
      reviewId: r.id,
      dealId: r.dealId,
      authorId: r.authorId,
      rating: r.rating,
      verifiedDeal: isVerified,
      ageMonths,
    }
  })

  // Calculate DM response latency per buyer channel
  const channelMap = new Map<string, { firstBuyerAt?: number; firstAgentReplyAt?: number }>()
  for (const m of dmMessages) {
    const entry = channelMap.get(m.channelId) || {}
    const ts = new Date(m.createdAt).getTime()
    if (m.senderId !== userId) {
      if (!entry.firstBuyerAt) entry.firstBuyerAt = ts
    } else if (entry.firstBuyerAt && !entry.firstAgentReplyAt && ts >= entry.firstBuyerAt) {
      entry.firstAgentReplyAt = ts
    }
    channelMap.set(m.channelId, entry)
  }
  let distinctInquiries = 0
  let fastReplies = 0
  for (const entry of channelMap.values()) {
    if (entry.firstBuyerAt) {
      distinctInquiries++
      if (
        entry.firstAgentReplyAt &&
        entry.firstAgentReplyAt - entry.firstBuyerAt <= 2 * 60 * 60 * 1000
      ) {
        fastReplies++
      }
    }
  }

  const decisionObj = (latestKyc?.decision as Record<string, any> | null) || null
  const livenessVerified = Boolean(
    latestKyc?.status === 'Approved' &&
      (decisionObj?.liveness?.status === 'Approved' || decisionObj?.liveness_status === 'Approved')
  )
  const isSuspendedOrBanned = user.status === 'SUSPENDED' || user.status === 'BANNED'
  const activeYears = isSuspendedOrBanned
    ? 0
    : Math.max(0, (now - new Date(user.createdAt).getTime()) / MS_PER_YEAR)

    const fourteenDaysAgo = now - 14 * 24 * 60 * 60 * 1000
    const renewedCount = activeListings.filter(
      (l: any) => l.lastRenewedAt && new Date(l.lastRenewedAt).getTime() >= fourteenDaysAgo
    ).length

    const result = calculateMISFromEvidence({
    deals: evidenceDeals,
    reviews: evidenceReviews,
    activeYears,
    kyc: {
      emailVerified: Boolean(user.emailVerified),
      phoneVerified: Boolean(user.phone && user.emailVerified),
      govIdVerified: Boolean(user.ninVerified || user.bvnVerified || latestKyc?.status === 'Approved'),
      livenessVerified,
      professionalVerified: Boolean(
        user.agent?.approvalStatus === 'APPROVED' && user.agent?.licenseNumber
      ),
    },
    conduct: {
      workflowComplianceRate: completedDeals > 0 ? compliantDeals / completedDeals : 0,
      distinctBuyerInquiries: distinctInquiries,
      fastResponseRate: distinctInquiries > 0 ? fastReplies / distinctInquiries : 0,
      listingRenewalRate: activeListings.length > 0 ? renewedCount / activeListings.length : 0,
    },
    penalties: (penalties || []).map((p: any) => ({
      confirmed: true,
      severity: p.severity,
      deduction: p.deduction,
      ageMonths: Math.max(0, (now - new Date(p.confirmedAt).getTime()) / MS_PER_MONTH),
    })),
  })

  // Best-effort snapshot persistence (throttled to at most once per 6h per user)
  try {
    const snapModel = (db as any).integrityScoreSnapshot
    if (snapModel) {
      const latestSnap = await snapModel.findFirst({
        where: { userId },
        orderBy: { computedAt: 'desc' },
        select: { mis: true, computedAt: true },
      })
      const sixHoursAgo = now - 6 * 60 * 60 * 1000
      if (
        !latestSnap ||
        latestSnap.mis !== result.mis ||
        new Date(latestSnap.computedAt).getTime() < sixHoursAgo
      ) {
        await snapModel.create({
          data: {
            userId,
            modelVersion: result.modelVersion,
            mis: result.mis,
            confidence: result.confidence,
            confidenceBand: result.confidenceBand,
            components: result.components,
          },
        })
      }
    }
  } catch {
    // Non-fatal if snapshot table isn't migrated yet
  }

  misCache.set(userId, { at: now, result })
  return result
}
