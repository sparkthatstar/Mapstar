import { db } from '@/lib/db'
import {
  LEDGER_ACCOUNTS,
  validateBalanced,
  summarizeLines,
  type JournalLineInput,
} from './journal-math'
import {
  getFlutterwaveConfig,
  getFlutterwaveBalances,
  getTransferById,
  getTransferByReference,
} from '@/lib/payments/flutterwave'
import { getFeeConfig } from '@/lib/fees'

export { LEDGER_ACCOUNTS }

const A = LEDGER_ACCOUNTS

export interface PostJournalArgs {
  reference: string
  currency?: string
  lines: JournalLineInput[]
  memo?: string
  dealId?: string | null
  paymentId?: string | null
  payoutId?: string | null
  externalRef?: string | null
  createdBy?: string | null
}

export interface PostJournalResult {
  posted: boolean
  alreadyPosted?: boolean
  skipped?: boolean
}

/**
 * Post a balanced journal exactly once (unique journalRef+lineIndex).
 * Best-effort by design: if the ledger tables are not migrated yet (or the
 * DB hiccups), the failure is logged loudly and skipped so the underlying
 * money flow never breaks. Once `prisma/sql/financial_ledger.sql` is
 * applied (manually or via the build-time schema script), posting is
 * enforced and duplicates return { alreadyPosted: true }.
 *
 * Callers should post AFTER the primary operation commits, passing the
 * top-level db client (a failed insert inside a caller transaction would
 * otherwise abort that transaction).
 */
export async function postJournal(args: PostJournalArgs): Promise<PostJournalResult> {
  try {
    const lines = validateBalanced(args.lines)
    const existing = await db.financialLedgerEntry
      .findFirst({ where: { journalRef: args.reference }, select: { id: true } })
      .catch(() => null)
    if (existing) return { posted: false, alreadyPosted: true }
    await db.financialLedgerEntry.createMany({
      data: lines.map((l, i) => ({
        journalRef: args.reference,
        lineIndex: i,
        currency: args.currency || 'NGN',
        account: l.account,
        ownerUserId: l.ownerUserId,
        debitNaira: l.debitNaira,
        creditNaira: l.creditNaira,
        dealId: args.dealId || null,
        paymentId: args.paymentId || null,
        payoutId: args.payoutId || null,
        externalRef: args.externalRef || null,
        memo: args.memo || null,
        createdBy: args.createdBy || 'system',
      })),
    })
    return { posted: true }
  } catch (err: any) {
    if (err?.code === 'P2002') return { posted: false, alreadyPosted: true }
    console.error(
      `[FINANCE] Ledger post failed (ref=${args.reference}):`,
      err?.message || err
    )
    return { posted: false, skipped: true }
  }
}

/**
 * J1 — customer payment allocation (verified payments only).
 * Credits the seller share to pending (escrow) or available (direct),
 * Mapstar's commissions/fees to revenue, caution+stamp-duty to dispute
 * liabilities, and the expected provider fee to the processing-fee contra
 * account. Must balance: seller + platform + liabilities + providerFee
 * === chargedAmount. Callers compute components that satisfy this.
 */
export async function postPaymentAllocation(args: {
  paymentRef: string
  dealId?: string | null
  paymentId?: string | null
  sellerId?: string | null
  chargedAmountNaira: number
  sellerShareNaira: number
  platformFeesNaira: number
  liabilitiesNaira: number
  providerFeeNaira: number
  sellerAccount: typeof A.PENDING_SELLER | typeof A.AVAILABLE_SELLER
  externalRef?: string | null
  createdBy?: string
}): Promise<PostJournalResult> {
  return postJournal({
    reference: `PAY_${args.paymentRef}`,
    dealId: args.dealId,
    paymentId: args.paymentId,
    externalRef: args.externalRef,
    memo: 'Customer payment allocation',
    createdBy: args.createdBy || 'system',
    lines: [
      { account: A.FLW_COLLECTION, debitNaira: args.chargedAmountNaira },
      {
        account: args.sellerAccount,
        ownerUserId: args.sellerId,
        creditNaira: args.sellerShareNaira,
      },
      { account: A.COMMISSION_REVENUE, creditNaira: args.platformFeesNaira },
      { account: A.REFUND_LIABILITIES, creditNaira: args.liabilitiesNaira },
      { account: A.PROCESSING_FEES, creditNaira: args.providerFeeNaira },
    ],
  })
}

/** J2 — escrow release: pending seller entitlement becomes available. */
export async function postReleaseToAvailable(args: {
  paymentRef: string
  dealId?: string | null
  paymentId?: string | null
  sellerId?: string | null
  amountNaira: number
}): Promise<PostJournalResult> {
  if (args.amountNaira <= 0) return { posted: false, skipped: true }
  return postJournal({
    reference: `REL_${args.paymentRef}`,
    dealId: args.dealId,
    paymentId: args.paymentId,
    memo: 'Escrow release: pending to available',
    lines: [
      {
        account: A.PENDING_SELLER,
        ownerUserId: args.sellerId,
        debitNaira: args.amountNaira,
      },
      {
        account: A.AVAILABLE_SELLER,
        ownerUserId: args.sellerId,
        creditNaira: args.amountNaira,
      },
    ],
  })
}

/** Reserve a payout against available balance (WITHDRAW) or as an advance (SPEEDUP). */
export async function postPayoutReserveJournal(args: {
  payoutReference: string
  payoutId: string
  sellerId: string
  kind: 'WITHDRAW' | 'SPEEDUP'
  totalDebitNaira: number
}): Promise<PostJournalResult> {
  const debitAccount =
    args.kind === 'SPEEDUP' ? A.SELLER_ADVANCES : A.AVAILABLE_SELLER
  return postJournal({
    reference: `PO_RESERVE_${args.payoutReference}`,
    payoutId: args.payoutId,
    memo: args.kind === 'SPEEDUP' ? 'Speed Up advance reserved' : 'Withdrawal reserved',
    lines: [
      { account: debitAccount, ownerUserId: args.sellerId, debitNaira: args.totalDebitNaira },
      { account: A.PAYOUT_CLEARING, creditNaira: args.totalDebitNaira },
    ],
  })
}

/** Successful payout: clearing -> Flutterwave payout balance + withdrawal fee revenue. */
export async function postPayoutSuccessJournal(args: {
  payoutReference: string
  payoutId: string
  netNaira: number
  feeNaira: number
}): Promise<PostJournalResult> {
  return postJournal({
    reference: `PO_SUCCESS_${args.payoutReference}`,
    payoutId: args.payoutId,
    memo: 'Bank transfer successful',
    lines: [
      { account: A.PAYOUT_CLEARING, debitNaira: args.netNaira },
      { account: A.WITHDRAWAL_FEES, debitNaira: args.feeNaira },
      {
        account: A.FLW_PAYOUT,
        creditNaira: args.netNaira + args.feeNaira,
      },
    ],
  })
}

/** Failed/reversed payout: restore the reserved entitlement. */
export async function postPayoutFailureJournal(args: {
  payoutReference: string
  payoutId: string
  sellerId: string
  kind: 'WITHDRAW' | 'SPEEDUP'
  totalDebitNaira: number
  reversed?: boolean
}): Promise<PostJournalResult> {
  const creditAccount =
    args.kind === 'SPEEDUP' ? A.SELLER_ADVANCES : A.AVAILABLE_SELLER
  return postJournal({
    reference: `PO_FAIL_${args.payoutReference}`,
    payoutId: args.payoutId,
    memo: args.reversed ? 'Transfer reversed: entitlement restored' : 'Transfer failed: entitlement restored',
    lines: [
      { account: A.PAYOUT_CLEARING, debitNaira: args.totalDebitNaira },
      {
        account: creditAccount,
        ownerUserId: args.sellerId,
        creditNaira: args.totalDebitNaira,
      },
    ],
  })
}

/** Speed Up satisfaction: the advance satisfies the pending entitlement (no second payout at settlement). */
export async function postSpeedupSatisfyJournal(args: {
  payoutReference: string
  payoutId: string
  sellerId: string
  dealId?: string | null
  paymentId?: string | null
  totalDebitNaira: number
}): Promise<PostJournalResult> {
  return postJournal({
    reference: `PO_SATISFY_${args.payoutReference}`,
    payoutId: args.payoutId,
    dealId: args.dealId,
    paymentId: args.paymentId,
    memo: 'Speed Up advance satisfies pending entitlement',
    lines: [
      {
        account: A.PENDING_SELLER,
        ownerUserId: args.sellerId,
        debitNaira: args.totalDebitNaira,
      },
      {
        account: A.SELLER_ADVANCES,
        ownerUserId: args.sellerId,
        creditNaira: args.totalDebitNaira,
      },
    ],
  })
}

/** Reverse a successful payout (transfer reversed after success). */
export async function postPayoutReversalJournal(args: {
  payoutReference: string
  payoutId: string
  sellerId: string
  kind: 'WITHDRAW' | 'SPEEDUP'
  netNaira: number
  feeNaira: number
  totalDebitNaira: number
}): Promise<PostJournalResult> {
  const creditAccount =
    args.kind === 'SPEEDUP' ? A.SELLER_ADVANCES : A.AVAILABLE_SELLER
  return postJournal({
    reference: `PO_REVERSE_${args.payoutReference}`,
    payoutId: args.payoutId,
    memo: 'Successful transfer reversed by provider',
    lines: [
      { account: A.FLW_PAYOUT, debitNaira: args.netNaira + args.feeNaira },
      { account: A.PAYOUT_CLEARING, creditNaira: args.netNaira },
      { account: A.WITHDRAWAL_FEES, creditNaira: args.feeNaira },
      {
        account: creditAccount,
        ownerUserId: args.sellerId,
        creditNaira: args.totalDebitNaira,
      },
    ],
  })
}

export interface AccountTotals {
  debit: number
  credit: number
  /** debit - credit */
  netDebit: number
}

export async function getLedgerBalancesByAccount(
  currency = 'NGN'
): Promise<Record<string, AccountTotals>> {
  const rows = await db.financialLedgerEntry
    .groupBy({
      by: ['account'],
      where: { currency },
      _sum: { debitNaira: true, creditNaira: true },
    })
    .catch(() => [] as Array<{ account: string; _sum: { debitNaira: number | null; creditNaira: number | null } }>)
  const out: Record<string, AccountTotals> = {}
  for (const r of rows as any[]) {
    const debit = Number(r._sum?.debitNaira) || 0
    const credit = Number(r._sum?.creditNaira) || 0
    out[r.account] = { debit, credit, netDebit: debit - credit }
  }
  return out
}

export interface SellerFinanceSummary {
  pendingNaira: number
  availableNaira: number
  advancesOutstandingNaira: number
  ledgerActive: boolean
}

export async function getSellerLedgerSummary(
  userId: string
): Promise<SellerFinanceSummary> {
  const rows = await db.financialLedgerEntry
    .groupBy({
      by: ['account'],
      where: { ownerUserId: userId, currency: 'NGN' },
      _sum: { debitNaira: true, creditNaira: true },
    })
    .catch(() => null)
  if (!rows) {
    return { pendingNaira: 0, availableNaira: 0, advancesOutstandingNaira: 0, ledgerActive: false }
  }
  const byAccount = summarizeLines(
    (rows as any[]).map((r) => ({
      account: r.account,
      debitNaira: Number(r._sum?.debitNaira) || 0,
      creditNaira: Number(r._sum?.creditNaira) || 0,
    }))
  )
  const creditBalance = (account: string) =>
    -((byAccount.get(account)?.netDebit ?? 0))
  const debitBalance = (account: string) => byAccount.get(account)?.netDebit ?? 0
  return {
    pendingNaira: Math.max(0, creditBalance(A.PENDING_SELLER)),
    availableNaira: Math.max(0, creditBalance(A.AVAILABLE_SELLER)),
    advancesOutstandingNaira: Math.max(0, debitBalance(A.SELLER_ADVANCES)),
    ledgerActive: true,
  }
}

export interface PendingEntitlement {
  paymentId: string
  dealId: string | null
  remainingNaira: number
}

/**
 * Remaining SPEED UP-eligible pending entitlement per held escrow payment.
 * Ledger-first (pending payables net per payment); falls back to HELD
 * payment breakdowns minus non-failed Speed Up debits when the ledger has
 * no rows for the user yet (pre-migration environments).
 */
export async function computePendingEntitlements(
  userId: string
): Promise<PendingEntitlement[]> {
  const ledgerRows = await db.financialLedgerEntry
    .groupBy({
      by: ['paymentId'],
      where: {
        ownerUserId: userId,
        account: A.PENDING_SELLER,
        currency: 'NGN',
        paymentId: { not: null },
      },
      _sum: { debitNaira: true, creditNaira: true },
    })
    .catch(() => null)

  if (ledgerRows && (ledgerRows as any[]).length > 0) {
    const out: PendingEntitlement[] = []
    for (const r of ledgerRows as any[]) {
      const remaining =
        (Number(r._sum?.creditNaira) || 0) - (Number(r._sum?.debitNaira) || 0)
      if (remaining > 0 && r.paymentId) {
        out.push({
          paymentId: r.paymentId,
          dealId: null,
          remainingNaira: remaining,
        })
      }
    }
    if (out.length > 0) return out
  }

  const held = await db.payment
    .findMany({
      where: { status: 'HELD', deal: { sellerId: userId } },
      orderBy: { createdAt: 'asc' },
      select: { id: true, dealId: true, breakdown: true },
    })
    .catch(() => [] as any[])
  if (!held || (held as any[]).length === 0) return []
  const paymentIds = (held as any[]).map((p) => p.id)
  const speedups = await db.sellerPayout
    .findMany({
      where: {
        userId,
        kind: 'SPEEDUP',
        paymentId: { in: paymentIds },
        status: { notIn: ['FAILED', 'REVERSED'] },
      },
      select: { paymentId: true, totalDebitNaira: true },
    })
    .catch(() => [] as Array<{ paymentId: string | null; totalDebitNaira: number }>)
  const taken = new Map<string, number>()
  for (const s of speedups as any[]) {
    if (!s.paymentId) continue
    taken.set(s.paymentId, (taken.get(s.paymentId) || 0) + (Number(s.totalDebitNaira) || 0))
  }
  const out: PendingEntitlement[] = []
  for (const p of held as any[]) {
    const bd: any = p.breakdown || {}
    const share = Number(bd.totalLandlordReceives) || 0
    const remaining = share - (taken.get(p.id) || 0)
    if (remaining > 0) {
      out.push({ paymentId: p.id, dealId: p.dealId || null, remainingNaira: remaining })
    }
  }
  return out
}

export async function createReconciliationAlert(args: {
  type: string
  reference?: string | null
  amountNaira?: number | null
  currency?: string
  account?: string | null
  reason: string
}): Promise<void> {
  try {
    if (args.reference) {
      const existing = await db.reconciliationAlert.findFirst({
        where: { type: args.type, reference: args.reference, status: 'OPEN' },
        select: { id: true },
      })
      if (existing) return
    }
    await db.reconciliationAlert.create({
      data: {
        type: args.type,
        reference: args.reference || null,
        amountNaira: args.amountNaira ?? null,
        currency: args.currency || 'NGN',
        account: args.account || null,
        reason: args.reason.slice(0, 1000),
      },
    })
  } catch (err: any) {
    console.error('[FINANCE] Alert create failed:', err?.message || err)
  }
}

export interface ReconciliationResult {
  checkedAt: string
  alertsCreated: number
  discrepancies: Array<{
    type: string
    reference?: string | null
    amountNaira?: number | null
    account?: string | null
    reason: string
  }>
  flutterwaveBalances: Array<{
    currency: string
    availableBalance: number | null
    ledgerBalance: number | null
  }> | null
  accountBalances: Record<string, AccountTotals>
}

/**
 * Automated reconciliation (also run on-demand from the admin Finance tab
 * and daily via Vercel Cron). Compares internal projections against the
 * ledger and Flutterwave, records discrepancies as alerts, and NEVER
 * silently edits financial records to force agreement.
 */
export async function runFinanceReconciliation(): Promise<ReconciliationResult> {
  const discrepancies: ReconciliationResult['discrepancies'] = []
  let alertsCreated = 0
  const record = async (d: ReconciliationResult['discrepancies'][number]) => {
    discrepancies.push(d)
    const before = await db.reconciliationAlert
      .count({ where: { type: d.type, reference: d.reference || null, status: 'OPEN' } })
      .catch(() => 0)
    await createReconciliationAlert({
      type: d.type,
      reference: d.reference,
      amountNaira: d.amountNaira,
      account: d.account,
      reason: d.reason,
    })
    if (before === 0) alertsCreated += 1
  }

  const accountBalances = await getLedgerBalancesByAccount('NGN').catch(() => ({}))

  // 1) Journal imbalance check (should be impossible via postJournal).
  const journalRows = await db.financialLedgerEntry
    .groupBy({
      by: ['journalRef'],
      _sum: { debitNaira: true, creditNaira: true },
    })
    .catch(() => [] as any[])
  for (const r of journalRows as any[]) {
    const debits = Number(r._sum?.debitNaira) || 0
    const credits = Number(r._sum?.creditNaira) || 0
    if (debits !== credits) {
      await record({
        type: 'JOURNAL_IMBALANCE',
        reference: r.journalRef,
        amountNaira: Math.abs(debits - credits),
        reason: `Journal ${r.journalRef} debits ${debits} != credits ${credits}`,
      })
    }
  }

  // 2) Wallet projection vs ledger available payable, per seller.
  const wallets = await db.wallet
    .findMany({ where: { provider: 'FLUTTERWAVE' }, take: 500, select: { userId: true, balanceNaira: true } })
    .catch(() => [] as any[])
  for (const w of wallets as any[]) {
    if (!w.userId || w.userId === 'SUPER_ADMIN_WALLET') continue
    const summary = await getSellerLedgerSummary(w.userId).catch(() => null)
    if (!summary?.ledgerActive) continue
    if (summary.availableNaira !== Number(w.balanceNaira || 0)) {
      await record({
        type: 'WALLET_LEDGER_MISMATCH',
        reference: w.userId,
        amountNaira: Math.abs(summary.availableNaira - Number(w.balanceNaira || 0)),
        account: A.AVAILABLE_SELLER,
        reason: `Wallet projection ${w.balanceNaira} != ledger available ${summary.availableNaira} for user ${w.userId}`,
      })
    }
  }

  // 3) Stale payouts stuck in non-terminal states.
  const staleSince = new Date(Date.now() - 48 * 60 * 60 * 1000)
  const stalePayouts = await db.sellerPayout
    .findMany({
      where: {
        status: { in: ['REQUESTED', 'FEE_QUOTED', 'APPROVED', 'PROCESSING'] },
        createdAt: { lt: staleSince },
      },
      take: 100,
      select: { id: true, reference: true, status: true, amountNaira: true, userId: true },
    })
    .catch(() => [] as any[])
  for (const p of stalePayouts as any[]) {
    await record({
      type: 'STALE_PAYOUT',
      reference: p.reference,
      amountNaira: Number(p.amountNaira) || null,
      reason: `Payout ${p.reference} stuck in ${p.status} for over 48h (user ${p.userId})`,
    })
  }

  // 3b) Tie-outs since ledger go-live (earliest journal entry): payment
  // records vs ledger collection, seller liabilities, and commission
  // revenue. Pre-ledger history is excluded by the cutoff.
  const goLiveRow = await db.financialLedgerEntry
    .findFirst({ orderBy: { createdAt: 'asc' }, select: { createdAt: true } })
    .catch(() => null)
  if (goLiveRow) {
    const goLive = goLiveRow.createdAt
    const bal = (account: string) => accountBalances[account] || { debit: 0, credit: 0, netDebit: 0 }

    const paidAgg = await db.payment
      .groupBy({
        by: ['status'],
        where: { paidAt: { gte: goLive }, status: { in: ['HELD', 'RELEASED', 'REFUNDED'] } },
        _sum: { amountNaira: true },
      })
      .catch(() => [] as any[])
    const expectedCollection = (paidAgg as any[]).reduce(
      (s, r) => s + (Number(r._sum?.amountNaira) || 0),
      0
    )
    const ledgerCollection = bal(A.FLW_COLLECTION).netDebit
    if (expectedCollection !== ledgerCollection) {
      await record({
        type: 'COLLECTION_TIEOUT_MISMATCH',
        amountNaira: Math.abs(expectedCollection - ledgerCollection),
        account: A.FLW_COLLECTION,
        reason: `Verified payments since ledger go-live total ${expectedCollection} but ledger collection balance is ${ledgerCollection}`,
      })
    }

    // Seller liabilities + revenue expecteds from payment/deal records.
    const feeConfig = await getFeeConfig().catch(() => null)
    const successPct = Number(feeConfig?.successFeePercent) || 0
    const escrowPayments = await db.payment
      .findMany({
        where: { paidAt: { gte: goLive }, status: { in: ['HELD', 'RELEASED'] } },
        select: { breakdown: true },
        take: 1000,
      })
      .catch(() => [] as any[])
    let expectedSellerShares = 0
    let expectedRevenue = 0
    for (const p of escrowPayments as any[]) {
      const bd: any = p.breakdown || {}
      expectedSellerShares += Number(bd.totalLandlordReceives) || 0
      expectedRevenue +=
        (Number(bd.successFee) || 0) +
        (Number(bd.memberServiceFee) || 0) +
        (Number(bd.agreementFee) || 0) +
        (Number(bd.mapstarTransactionFee) || 0)
    }
    const directDeals = await db.deal
      .findMany({
        where: { paidAt: { gte: goLive }, paymentMethod: 'FLUTTERWAVE' },
        select: { agreedPrice: true },
        take: 1000,
      })
      .catch(() => [] as any[])
    // Direct (in-app) deals have no Payment rows; their seller share is
    // agreedPrice less the success commission at current config.
    const dealPaymentIds = new Set<string>()
    const escrowWithIds = await db.payment
      .findMany({
        where: { paidAt: { gte: goLive }, status: { in: ['HELD', 'RELEASED'] } },
        select: { dealId: true },
        take: 1000,
      })
      .catch(() => [] as any[])
    for (const p of escrowWithIds as any[]) dealPaymentIds.add(p.dealId)
    const allDirectDeals = await db.deal
      .findMany({
        where: { paidAt: { gte: goLive }, paymentMethod: 'FLUTTERWAVE' },
        select: { id: true, agreedPrice: true },
        take: 1000,
      })
      .catch(() => [] as any[])
    for (const d of allDirectDeals as any[]) {
      if (dealPaymentIds.has(d.id)) continue
      const base = Number(d.agreedPrice) || 0
      const successFee = Math.round((base * successPct) / 100)
      expectedSellerShares += Math.max(0, base - successFee)
      expectedRevenue += successFee
    }

    const speedupAgg = await db.sellerPayout
      .groupBy({
        by: ['kind'],
        where: { createdAt: { gte: goLive }, status: { notIn: ['FAILED', 'REVERSED'] } },
        _sum: { totalDebitNaira: true },
      })
      .catch(() => [] as any[])
    const speedupDebits = (speedupAgg as any[])
      .filter((r) => r.kind === 'SPEEDUP')
      .reduce((s, r) => s + (Number(r._sum?.totalDebitNaira) || 0), 0)
    const withdrawDebits = (speedupAgg as any[])
      .filter((r) => r.kind === 'WITHDRAW')
      .reduce((s, r) => s + (Number(r._sum?.totalDebitNaira) || 0), 0)

    const expectedLiabilities = Math.max(
      0,
      expectedSellerShares - speedupDebits - withdrawDebits
    )
    const ledgerLiabilities =
      -bal(A.PENDING_SELLER).netDebit + -bal(A.AVAILABLE_SELLER).netDebit
    if (expectedLiabilities !== ledgerLiabilities) {
      await record({
        type: 'SELLER_LIABILITY_MISMATCH',
        amountNaira: Math.abs(expectedLiabilities - ledgerLiabilities),
        account: A.AVAILABLE_SELLER,
        reason: `Expected seller liabilities ${expectedLiabilities} (payment shares minus Speed Up/withdrawal debits) vs ledger ${ledgerLiabilities}`,
      })
    }

    const ledgerRevenue = -bal(A.COMMISSION_REVENUE).netDebit
    if (expectedRevenue !== ledgerRevenue) {
      await record({
        type: 'REVENUE_ALLOCATION_MISMATCH',
        amountNaira: Math.abs(expectedRevenue - ledgerRevenue),
        account: A.COMMISSION_REVENUE,
        reason: `Expected commission revenue ${expectedRevenue} from payment breakdowns vs ledger ${ledgerRevenue} (direct-deal portion uses current success %; rate changes since payment can explain small differences)`,
      })
    }
  }

  // 3c) Transfers in progress vs Flutterwave's recorded outcome.
  const flwConfig = getFlutterwaveConfig()
  if (flwConfig) {
    const inProgress = await db.sellerPayout
      .findMany({
        where: { status: { in: ['PROCESSING', 'APPROVED'] } },
        take: 50,
        select: { id: true, reference: true, flutterwaveId: true, amountNaira: true, createdAt: true },
      })
      .catch(() => [] as any[])
    for (const p of inProgress as any[]) {
      try {
        const t = p.flutterwaveId
          ? await getTransferById(flwConfig, p.flutterwaveId)
          : await getTransferByReference(flwConfig, p.reference)
        const flwStatus = String(t?.status || '').toUpperCase()
        if (!t && Date.now() - new Date(p.createdAt).getTime() > 24 * 60 * 60 * 1000) {
          await record({
            type: 'TRANSFER_NOT_FOUND',
            reference: p.reference,
            amountNaira: Number(p.amountNaira) || null,
            reason: `Payout ${p.reference} is PROCESSING locally but Flutterwave has no transfer with that reference after 24h`,
          })
        } else if (['SUCCESSFUL', 'FAILED', 'REVERSED'].includes(flwStatus)) {
          await record({
            type: 'TRANSFER_STATE_MISMATCH',
            reference: p.reference,
            amountNaira: Number(p.amountNaira) || null,
            reason: `Payout ${p.reference} is PROCESSING locally but Flutterwave reports ${flwStatus}; refresh the payout to apply`,
          })
        }
      } catch {}
    }
  }

  // 4) Flutterwave live balances (external source of truth for funds).
  let flutterwaveBalances: ReconciliationResult['flutterwaveBalances'] = null
  const config = getFlutterwaveConfig()
  if (config) {
    try {
      flutterwaveBalances = await getFlutterwaveBalances(config)
    } catch (err: any) {
      await record({
        type: 'FLUTTERWAVE_API_ERROR',
        reason: `Flutterwave balances fetch failed: ${err?.message || 'unknown error'}`,
      })
    }
  }

  return {
    checkedAt: new Date().toISOString(),
    alertsCreated,
    discrepancies,
    flutterwaveBalances,
    accountBalances,
  }
}
