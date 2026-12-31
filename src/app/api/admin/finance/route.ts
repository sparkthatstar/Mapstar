import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getAdminSession } from '@/lib/admin-auth'
import { getUserSession } from '@/lib/user-auth'
import { checkRateLimit } from '@/lib/rate-limit'
import {
  LEDGER_ACCOUNTS,
  getLedgerBalancesByAccount,
  runFinanceReconciliation,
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

  const journalWhere: any = {}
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

  return NextResponse.json({
    ok: true,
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
  if (action === 'run-reconciliation') {
    const result = await runFinanceReconciliation().catch(() => null)
    return NextResponse.json({ success: true, result })
  }
  return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
}
