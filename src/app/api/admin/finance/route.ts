import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getAdminSession } from '@/lib/admin-auth'
import { getUserSession } from '@/lib/user-auth'
import { checkRateLimit } from '@/lib/rate-limit'
import {
  LEDGER_ACCOUNTS,
  getLedgerBalancesByAccount,
  runFinanceReconciliation,
  postJournal,
} from '@/lib/finance/ledger'

export const dynamic = 'force-dynamic'

async function verifyIsAdmin(): Promise<{ isAuthorized: boolean; email?: string }> {
  const session = await getAdminSession().catch(() => null)
  if (session) return { isAuthorized: true, email: session.email }
  const user = await getUserSession().catch(() => null)
  if (user && user.role === 'ADMIN') return { isAuthorized: true, email: user.email }
  return { isAuthorized: false }
}

const A = LEDGER_ACCOUNTS

export async function GET(req: NextRequest) {
  const auth = await verifyIsAdmin()
  if (!auth.isAuthorized) {
    return NextResponse.json({ error: 'Unauthorized — administrator privileges required' }, { status: 401 })
  }
  const limit = await checkRateLimit(req, {
    prefix: 'admin-finance-get',
    maxAttempts: 60,
    windowMs: 60 * 1000,
    identifier: auth.email,
  })
  if (!limit.allowed) {
    return NextResponse.json({ error: 'Too many requests. Please wait a moment.' }, { status: 429 })
  }

  const { searchParams } = new URL(req.url)
  const refQuery = (searchParams.get('ref') || '').trim().slice(0, 120)

  const [balances, reconciliation, paymentsAgg, payoutsAgg, alerts] = await Promise.all([
    getLedgerBalancesByAccount('NGN').catch(() => ({})),
    runFinanceReconciliation().catch(() => null),
    db.payment
      .groupBy({
        by: ['status'],
        _sum: { amountNaira: true },
        _count: { _all: true },
      })
      .catch(() => [] as any[]),
    db.sellerPayout
      .groupBy({
        by: ['status', 'kind'],
        _sum: { amountNaira: true, feeNaira: true, totalDebitNaira: true },
        _count: { _all: true },
      })
      .catch(() => [] as any[]),
    db.reconciliationAlert
      .findMany({ orderBy: { createdAt: 'desc' }, take: 100 })
      .catch(() => [] as any[]),
  ])

  const creditBal = (account: string) => {
    const b = (balances as any)[account]
    return b ? b.credit - b.debit : 0
  }
  const debitBal = (account: string) => {
    const b = (balances as any)[account]
    return b ? b.debit - b.credit : 0
  }

  const totalCustomerPaymentsNaira = (paymentsAgg as any[]).reduce(
    (s, r) => s + (Number(r._sum?.amountNaira) || 0),
    0
  )
  const successfulPayouts = (payoutsAgg as any[]).filter((r) => r.status === 'SUCCESSFUL')
  const totalWithdrawalsNaira = successfulPayouts.reduce(
    (s, r) => s + (Number(r._sum?.amountNaira) || 0),
    0
  )
  const totalSpeedupAdvancesNaira = successfulPayouts
    .filter((r) => r.kind === 'SPEEDUP')
    .reduce((s, r) => s + (Number(r._sum?.totalDebitNaira) || 0), 0)

  const accountQuery = (searchParams.get('account') || '').trim().slice(0, 80)
  const journalWhere: any = {}
  if (accountQuery) {
    journalWhere.account = accountQuery
  }
  if (refQuery) {
    journalWhere.OR = [
      { journalRef: { contains: refQuery } },
      { dealId: refQuery },
      { paymentId: refQuery },
      { payoutId: refQuery },
      { externalRef: refQuery },
    ]
  }
  const journalEntries = await db.financialLedgerEntry
    .findMany({
      where: journalWhere,
      orderBy: { createdAt: 'desc' },
      take: 120,
      select: {
        id: true,
        journalRef: true,
        lineIndex: true,
        account: true,
        ownerUserId: true,
        debitNaira: true,
        creditNaira: true,
        currency: true,
        dealId: true,
        paymentId: true,
        payoutId: true,
        externalRef: true,
        memo: true,
        createdAt: true,
      },
    })
    .catch(() => [] as any[])

  const sellerBalanceRows = await db.financialLedgerEntry
    .groupBy({
      by: ['ownerUserId', 'account'],
      where: { ownerUserId: { not: null }, currency: 'NGN' },
      _sum: { debitNaira: true, creditNaira: true },
    })
    .catch(() => [] as any[])
  const sellerBalancesMap = new Map<
    string,
    { pending: number; available: number; advances: number }
  >()
  for (const r of sellerBalanceRows as any[]) {
    if (!r.ownerUserId) continue
    const cur = sellerBalancesMap.get(r.ownerUserId) || {
      pending: 0,
      available: 0,
      advances: 0,
    }
    const netCredit = (Number(r._sum?.creditNaira) || 0) - (Number(r._sum?.debitNaira) || 0)
    if (r.account === A.PENDING_SELLER) cur.pending = netCredit
    else if (r.account === A.AVAILABLE_SELLER) cur.available = netCredit
    else if (r.account === A.SELLER_ADVANCES) cur.advances = -netCredit
    sellerBalancesMap.set(r.ownerUserId, cur)
  }
  const sellerBalances = [...sellerBalancesMap.entries()]
    .map(([userId, v]) => ({ userId, ...v }))
    .filter((s) => s.pending || s.available || s.advances)
    .slice(0, 50)

  const recentPayoutRows = await db.sellerPayout
    .findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        userId: true,
        kind: true,
        amountNaira: true,
        feeNaira: true,
        totalDebitNaira: true,
        status: true,
        reference: true,
        bankName: true,
        accountNumber: true,
        createdAt: true,
      },
    })
    .catch(() => [] as any[])
  const recentPayouts = (recentPayoutRows as any[]).map((p) => ({
    id: p.id,
    userId: p.userId,
    kind: p.kind,
    amountNaira: p.amountNaira,
    feeNaira: p.feeNaira,
    totalDebitNaira: p.totalDebitNaira,
    status: p.status,
    reference: p.reference,
    bankName: p.bankName,
    accountLast4: p.accountNumber ? `••••${String(p.accountNumber).slice(-4)}` : null,
    createdAt: p.createdAt?.toISOString?.() || p.createdAt,
  }))

  const recentPaymentRows = await db.payment
    .findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        reference: true,
        status: true,
        amountNaira: true,
        dealId: true,
        paidAt: true,
        breakdown: true,
      },
    })
    .catch(() => [] as any[])
  const recentPayments = (recentPaymentRows as any[]).map((p) => {
    const bd: any = p.breakdown || {}
    return {
      id: p.id,
      reference: p.reference,
      status: p.status,
      amountNaira: p.amountNaira,
      dealId: p.dealId,
      paidAt: p.paidAt?.toISOString?.() || p.paidAt || null,
      providerAppFee: bd.providerFees?.appFee ?? null,
      providerExpectedFee: bd.providerFees?.expectedFee ?? bd.providerProcessingFee ?? null,
      mapstarFee: bd.mapstarTransactionFee ?? null,
    }
  })

  // Profit & Loss (Mapstar as a business): income from fees Mapstar
  // collects vs expenses it bears (provider fees it absorbs on direct
  // payouts are recorded in the ledger processing-fees account; actual
  // Flutterwave app_fees are summed from payment breakdowns).
  const plPaymentRows = await db.payment
    .findMany({
      where: { paidAt: { not: null } },
      take: 2000,
      select: { breakdown: true, status: true, amountNaira: true },
    })
    .catch(() => [] as any[])
  let plSuccessFees = 0
  let plMemberServiceFees = 0
  let plAgreementFees = 0
  let plMapstarFees = 0
  let plProviderFeesActual = 0
  let plRefundsIssued = 0
  for (const p of plPaymentRows as any[]) {
    const bd: any = p.breakdown || {}
    plSuccessFees += Number(bd.successFee) || 0
    plMemberServiceFees += Number(bd.memberServiceFee) || 0
    plAgreementFees += Number(bd.agreementFee) || 0
    plMapstarFees += Number(bd.mapstarTransactionFee) || 0
    plProviderFeesActual += Number(bd.providerFees?.appFee) || 0
    if (p.status === 'REFUNDED') plRefundsIssued += Number(p.amountNaira) || 0
  }
  const plWithdrawalFees = -debitBal(A.WITHDRAWAL_FEES)
  // NOTE debitBal returns debit-credit; income accounts are credit-normal so
  // negate via totals below instead — recompute directly from balances:
  const plIncome = {
    successFees: plSuccessFees,
    memberServiceFees: plMemberServiceFees,
    agreementFees: plAgreementFees,
    mapstarTransactionFees: plMapstarFees,
    withdrawalFees: (balances as any)[A.WITHDRAWAL_FEES]
      ? Number((balances as any)[A.WITHDRAWAL_FEES].debit) || 0
      : 0,
  }
  const plTotalIncome = Object.values(plIncome).reduce((s, v) => s + v, 0)
  const plExpenses = {
    flutterwaveProcessingFees: plProviderFeesActual,
    refundsIssued: plRefundsIssued,
  }
  const plTotalExpenses = Object.values(plExpenses).reduce((s, v) => s + v, 0)
  const profitLoss = {
    income: plIncome,
    totalIncomeNaira: plTotalIncome,
    expenses: plExpenses,
    totalExpensesNaira: plTotalExpenses,
    profitNaira: plTotalIncome - plTotalExpenses,
  }

  return NextResponse.json({
    ok: true,
    profitLoss,
    sellerBalances,
    recentPayouts,
    recentPayments,
    totals: {
      totalCustomerPaymentsNaira,
      sellerLiabilitiesNaira:
        creditBal(A.PENDING_SELLER) + creditBal(A.AVAILABLE_SELLER),
      pendingSellerEarningsNaira: creditBal(A.PENDING_SELLER),
      availableSellerEarningsNaira: creditBal(A.AVAILABLE_SELLER),
      commissionRevenueNaira: creditBal(A.COMMISSION_REVENUE),
      withdrawalsNaira: totalWithdrawalsNaira,
      speedupAdvancesNaira: totalSpeedupAdvancesNaira,
      advancesOutstandingNaira: debitBal(A.SELLER_ADVANCES),
      withdrawalFeesNaira: debitBal(A.WITHDRAWAL_FEES),
      processingFeesNaira: -debitBal(A.PROCESSING_FEES),
      collectionBalanceNaira: debitBal(A.FLW_COLLECTION),
      payoutBalanceNaira: debitBal(A.FLW_PAYOUT),
    },
    accountBalances: balances,
    flutterwaveBalances: reconciliation?.flutterwaveBalances ?? null,
    discrepancies: reconciliation?.discrepancies ?? [],
    alerts: alerts as any[],
    journalEntries: journalEntries as any[],
    checkedAt: reconciliation?.checkedAt ?? new Date().toISOString(),
  })
}

export async function POST(req: NextRequest) {
  const auth = await verifyIsAdmin()
  if (!auth.isAuthorized) {
    return NextResponse.json({ error: 'Unauthorized — administrator privileges required' }, { status: 401 })
  }
  const body = await req.json().catch(() => ({}))
  const action = String(body?.action || '')
  if (action === 'resolve-alert') {
    const alertId = typeof body?.alertId === 'string' ? body.alertId.trim() : ''
    if (!alertId) {
      return NextResponse.json({ error: 'alertId is required' }, { status: 400 })
    }
    await db.reconciliationAlert
      .updateMany({
        where: { id: alertId, status: 'OPEN' },
        data: { status: 'RESOLVED', resolvedAt: new Date(), resolvedBy: auth.email || 'admin' },
      })
      .catch(() => {})
    return NextResponse.json({ success: true })
  }
  if (action === 'adjustment') {
    // Authorised correction journal: balanced, immutable, with reason +
    // admin audit. Lines: [{account, debitNaira?, creditNaira?, ownerUserId?}]
    const reference =
      typeof body?.reference === 'string' && body.reference.trim()
        ? body.reference.trim().slice(0, 120)
        : `ADJ_${Date.now()}`
    const memo = typeof body?.memo === 'string' ? body.memo.trim().slice(0, 300) : ''
    if (!memo) {
      return NextResponse.json({ error: 'A reason/memo is required for adjustments' }, { status: 400 })
    }
    const rawLines = Array.isArray(body?.lines) ? body.lines : []
    const lines = rawLines
      .map((l: any) => ({
        account: String(l?.account || '').trim(),
        ownerUserId: l?.ownerUserId ? String(l.ownerUserId).trim() : null,
        debitNaira: Math.round(Number(l?.debitNaira) || 0),
        creditNaira: Math.round(Number(l?.creditNaira) || 0),
      }))
      .filter((l: any) => l.account)
    if (lines.length < 2) {
      return NextResponse.json({ error: 'At least two adjustment lines are required' }, { status: 400 })
    }
    const result = await postJournal({
      reference,
      lines,
      memo: `Adjustment: ${memo}`,
      createdBy: auth.email || 'admin',
    })
    if (result.skipped) {
      return NextResponse.json(
        { error: 'Ledger unavailable — run prisma/sql/financial_ledger.sql first.' },
        { status: 502 }
      )
    }
    return NextResponse.json({
      success: true,
      reference,
      alreadyPosted: result.alreadyPosted || false,
      message: result.alreadyPosted
        ? 'Adjustment already posted with that reference.'
        : 'Adjustment journal posted.',
    })
  }
  if (action === 'run-reconciliation') {
    const result = await runFinanceReconciliation().catch(() => null)
    return NextResponse.json({ success: true, result })
  }
  return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
}
