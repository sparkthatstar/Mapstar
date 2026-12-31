import crypto from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getUserSession } from '@/lib/user-auth'
import { getAdminSession } from '@/lib/admin-auth'
import { getFeeConfig } from '@/lib/fees'
import {
  getSellerLedgerSummary,
  computePendingEntitlements,
} from '@/lib/finance/ledger'
import {
  quotePayoutFee,
  initiatePayoutTransfer,
  reservePayoutLedger,
  applyPayoutOutcome,
  checkFlutterwavePayoutBalance,
} from '@/lib/finance/payouts'
import {
  getFlutterwaveConfig,
  getTransferById,
  getTransferByReference,
} from '@/lib/payments/flutterwave'

export const dynamic = 'force-dynamic'

export const FINANCIAL_PROVIDERS = [
  { id: 'FLUTTERWAVE', label: 'Flutterwave', status: 'ACTIVE', category: 'Direct Purchase' },
  { id: 'PAYSTACK', label: 'Paystack', status: 'COMING_SOON', category: 'Direct Purchase' },
  { id: 'ESCROW_PAY', label: 'EscrowPay', status: 'COMING_SOON', category: 'Escrow Protected' },
  { id: 'KETA_PAY', label: 'KetaPay', status: 'COMING_SOON', category: 'Escrow Protected' },
] as const

export const SUPER_WALLET_USER_ID = 'SUPER_ADMIN_WALLET'

export async function GET(req: NextRequest) {
  const user = await getUserSession().catch(() => null)
  const adminSession = await getAdminSession().catch(() => null)
  const isAdmin = Boolean(adminSession || user?.role === 'ADMIN')

  if (!user && !adminSession) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
  }

  const { searchParams } = new URL(req.url)
  const wantSuper = searchParams.get('scope') === 'super'

  if (wantSuper) {
    if (!isAdmin) {
      return NextResponse.json({ error: 'Admin privileges required' }, { status: 403 })
    }
    const [wallets, withdrawals, feeConfig] = await Promise.all([
      db.wallet.findMany({ where: { userId: SUPER_WALLET_USER_ID } }),
      db.withdrawalRequest.findMany({
        where: { userId: SUPER_WALLET_USER_ID },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
      getFeeConfig(),
    ])
    const subWallets = FINANCIAL_PROVIDERS.map((p) => {
      const row = wallets.find((w) => w.provider === p.id)
      return {
        provider: p.id,
        label: p.label,
        status: p.status,
        category: p.category,
        balanceNaira: row?.balanceNaira ?? 0,
      }
    })
    const totalBalanceNaira = subWallets.reduce((sum, w) => sum + w.balanceNaira, 0)
    return NextResponse.json({
      ok: true,
      scope: 'super',
      totalBalanceNaira,
      subWallets,
      withdrawals,
      starCreditsPerNaira: feeConfig.starCreditsPerNaira,
      starCreditsPerPremiumListing: feeConfig.starCreditsPerPremiumListing,
    })
  }

  const targetUserId = user?.id
  if (!targetUserId) {
    return NextResponse.json({ error: 'User session required' }, { status: 401 })
  }

  const [dbUser, wallets, withdrawals, feeConfig] = await Promise.all([
    db.user.findUnique({
      where: { id: targetUserId },
      select: {
        starCredits: true,
        bankCode: true,
        bankName: true,
        bankAccountNumber: true,
        bankAccountName: true,
        bankVerifiedAt: true,
      },
    }),
    db.wallet.findMany({ where: { userId: targetUserId } }),
    db.withdrawalRequest.findMany({
      where: { userId: targetUserId },
      orderBy: { createdAt: 'desc' },
      take: 20,
    }),
    getFeeConfig(),
  ])

  const subWallets = FINANCIAL_PROVIDERS.map((p) => {
    const row = wallets.find((w) => w.provider === p.id)
    return {
      provider: p.id,
      label: p.label,
      status: p.status,
      category: p.category,
      balanceNaira: row?.balanceNaira ?? 0,
    }
  })

  const totalBalanceNaira = subWallets.reduce((sum, w) => sum + w.balanceNaira, 0)

  const [ledgerSummary, pendingEntitlements, payoutRows] = await Promise.all([
    getSellerLedgerSummary(targetUserId).catch(() => null),
    computePendingEntitlements(targetUserId).catch(() => []),
    db.sellerPayout
      .findMany({ where: { userId: targetUserId }, orderBy: { createdAt: 'desc' }, take: 50 })
      .catch(() => [] as any[]),
  ])
  const flwWallet = wallets.find((w) => w.provider === 'FLUTTERWAVE')
  const availableNaira = flwWallet?.balanceNaira ?? 0
  const pendingSettlementNaira = pendingEntitlements.reduce(
    (s, p) => s + p.remainingNaira,
    0
  )
  const successfulPayouts = (payoutRows as any[]).filter((p) => p.status === 'SUCCESSFUL')
  const speedupAdvancesOutstandingNaira = ledgerSummary?.ledgerActive
    ? ledgerSummary.advancesOutstandingNaira
    : (payoutRows as any[])
        .filter(
          (p) =>
            p.kind === 'SPEEDUP' &&
            ['REQUESTED', 'FEE_QUOTED', 'APPROVED', 'PROCESSING'].includes(p.status)
        )
        .reduce((s, p) => s + (Number(p.totalDebitNaira) || 0), 0)
  const totalEarningsNaira =
    pendingSettlementNaira +
    availableNaira +
    successfulPayouts.reduce((s, p) => s + (Number(p.totalDebitNaira) || 0), 0)
  const bankAccount =
    (dbUser as any)?.bankCode && (dbUser as any)?.bankAccountNumber
      ? {
          bankCode: (dbUser as any).bankCode,
          bankName: (dbUser as any).bankName || (dbUser as any).bankCode,
          accountName: (dbUser as any).bankAccountName || null,
          accountLast4: `••••${String((dbUser as any).bankAccountNumber).slice(-4)}`,
          verifiedAt: (dbUser as any).bankVerifiedAt
            ? new Date((dbUser as any).bankVerifiedAt).toISOString()
            : null,
        }
      : null
  const payouts = (payoutRows as any[]).map((p) => ({
    id: p.id,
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

  return NextResponse.json({
    ok: true,
    totalBalanceNaira,
    subWallets,
    starCredits: dbUser?.starCredits ?? 0,
    starCreditsPerNaira: feeConfig.starCreditsPerNaira,
    starCreditsPerPremiumListing: feeConfig.starCreditsPerPremiumListing,
    withdrawals,
    pendingSettlementNaira,
    availableNaira,
    speedupAdvancesOutstandingNaira,
    totalEarningsNaira,
    bankAccount,
    payouts,
  })
}

export async function POST(req: NextRequest) {
  const user = await getUserSession().catch(() => null)
  const adminSession = await getAdminSession().catch(() => null)
  const isAdmin = Boolean(adminSession || user?.role === 'ADMIN')

  if (!user && !adminSession) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
  }

  const body = await req.json().catch(() => ({}))
  const action = String(body.action || '')

  if (action === 'quote-withdraw' || action === 'quote-speedup') {
    if (!user?.id) {
      return NextResponse.json({ error: 'User session required' }, { status: 401 })
    }
    const netAmount = Math.round(Number(body.amountNaira))
    if (!Number.isFinite(netAmount) || netAmount < 100) {
      return NextResponse.json({ error: 'Minimum payout is ₦100.' }, { status: 400 })
    }
    try {
      const quote = await quotePayoutFee(netAmount)
      return NextResponse.json({
        ok: true,
        feeNaira: quote.feeNaira,
        netNaira: netAmount,
        totalDebitNaira: netAmount + quote.feeNaira,
        mode: quote.mode,
      })
    } catch (err: any) {
      return NextResponse.json(
        { error: err?.message || 'Could not quote the transfer fee. Please try again.' },
        { status: 502 }
      )
    }
  }

  if (action === 'refresh-payout') {
    if (!user?.id) {
      return NextResponse.json({ error: 'User session required' }, { status: 401 })
    }
    const payoutId = String(body.payoutId || '').trim()
    if (!payoutId) {
      return NextResponse.json({ error: 'payoutId is required' }, { status: 400 })
    }
    const payout = await db.sellerPayout
      .findFirst({ where: { id: payoutId, userId: user.id } })
      .catch(() => null)
    if (!payout) {
      return NextResponse.json({ error: 'Payout not found' }, { status: 404 })
    }
    const config = getFlutterwaveConfig()
    if (!config) {
      return NextResponse.json({
        ok: true,
        payout,
        message: 'Flutterwave is not configured; payout status unchanged.',
      })
    }
    try {
      const t = payout.flutterwaveId
        ? await getTransferById(config, payout.flutterwaveId).catch(() => null)
        : await getTransferByReference(config, payout.reference)
      if (!t) {
        return NextResponse.json({
          ok: true,
          payout,
          message: 'Flutterwave has no transfer with this reference yet.',
        })
      }
      const st = String(t.status || '').toUpperCase()
      if (st === 'SUCCESSFUL' || st === 'SUCCESS') {
        const updated = await applyPayoutOutcome(payout.id, 'SUCCESSFUL')
        return NextResponse.json({ ok: true, payout: updated })
      }
      if (st === 'FAILED' || st === 'REVERSED') {
        const updated = await applyPayoutOutcome(
          payout.id,
          st === 'FAILED' ? 'FAILED' : 'REVERSED'
        )
        return NextResponse.json({ ok: true, payout: updated })
      }
      return NextResponse.json({ ok: true, payout, flutterwaveStatus: t.status })
    } catch (err: any) {
      return NextResponse.json(
        { error: err?.message || 'Could not refresh payout status.' },
        { status: 502 }
      )
    }
  }

  if (action === 'speedup') {
    if (!user?.id) {
      return NextResponse.json({ error: 'User session required' }, { status: 401 })
    }
    const netAmount = Math.round(Number(body.amountNaira))
    if (!Number.isFinite(netAmount) || netAmount < 100) {
      return NextResponse.json({ error: 'Minimum payout is ₦100.' }, { status: 400 })
    }
    const bankUser = await db.user
      .findUnique({
        where: { id: user.id },
        select: {
          bankCode: true,
          bankName: true,
          bankAccountNumber: true,
          bankAccountName: true,
        },
      })
      .catch(() => null)
    if (!bankUser?.bankCode || !bankUser?.bankAccountNumber) {
      return NextResponse.json(
        { error: 'Add your bank details in Settings › Finance before using Speed Up.' },
        { status: 400 }
      )
    }
    let quote: { feeNaira: number; mode: string }
    try {
      quote = await quotePayoutFee(netAmount)
    } catch (err: any) {
      return NextResponse.json(
        { error: err?.message || 'Could not quote the transfer fee. Please try again.' },
        { status: 502 }
      )
    }
    const totalDebit = netAmount + quote.feeNaira
    const entitlements = await computePendingEntitlements(user.id).catch(() => [])
    const totalPending = entitlements.reduce((s, p) => s + p.remainingNaira, 0)
    if (totalDebit > totalPending) {
      return NextResponse.json(
        {
          error: `You can only speed up up to your pending earnings (₦${totalPending.toLocaleString()}).`,
        },
        { status: 400 }
      )
    }
    const flwBalance = await checkFlutterwavePayoutBalance(totalDebit).catch(() => ({
      ok: true,
      availableBalance: null,
      configured: false,
    }))
    if (!flwBalance.ok) {
      return NextResponse.json(
        {
          error: `Flutterwave payout balance is currently ₦${Number(flwBalance.availableBalance || 0).toLocaleString()}, but this Speed Up needs ₦${totalDebit.toLocaleString()} including fees. Settlements may still be pending — try again once funds settle.`,
        },
        { status: 409 }
      )
    }
    const chosen =
      entitlements.find((p) => p.remainingNaira >= totalDebit) || entitlements[0]
    const reference = `MP_SPEEDUP_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`
    const payout = await db.sellerPayout.create({
      data: {
        userId: user.id,
        provider: 'FLUTTERWAVE',
        kind: 'SPEEDUP',
        amountNaira: netAmount,
        feeNaira: quote.feeNaira,
        totalDebitNaira: totalDebit,
        bankCode: bankUser.bankCode,
        bankName: bankUser.bankName || bankUser.bankCode,
        accountNumber: bankUser.bankAccountNumber,
        accountName: bankUser.bankAccountName || null,
        status: 'FEE_QUOTED',
        reference,
        dealId: chosen?.dealId || null,
        paymentId: chosen?.paymentId || null,
      },
    })
    await reservePayoutLedger(payout).catch(() => {})
    const origin = req.headers.get('origin') || 'https://mapstar1.vercel.app'
    const initiated = await initiatePayoutTransfer(payout, origin)
    if (initiated.failed) {
      return NextResponse.json(
        {
          error: `Speed Up transfer was rejected by Flutterwave: ${initiated.errorMessage || 'rejected'}. Your pending earnings are unchanged.`,
        },
        { status: 502 }
      )
    }
    const refreshed = await db.sellerPayout
      .findUnique({ where: { id: payout.id } })
      .catch(() => payout)
    return NextResponse.json({
      ok: true,
      payout: refreshed,
      feeNaira: quote.feeNaira,
      message: initiated.initiated
        ? 'Speed Up payout submitted directly to your bank account. No further withdrawal is needed for this amount.'
        : initiated.ambiguous
        ? 'Speed Up is processing — we are verifying the transfer outcome with Flutterwave.'
        : 'Speed Up recorded. The bank transfer will be sent once Flutterwave is configured.',
    })
  }

  if (action === 'withdraw') {
    const useSuper = body.scope === 'super'
    if (useSuper && !isAdmin) {
      return NextResponse.json({ error: 'Admin privileges required' }, { status: 403 })
    }
    const walletOwnerId = useSuper ? SUPER_WALLET_USER_ID : user?.id
    if (!walletOwnerId) {
      return NextResponse.json({ error: 'User session required' }, { status: 401 })
    }

    // Seller withdrawals pay out via a real Flutterwave bank transfer to the
    // bank account registered in Settings › Finance. The transfer fee is
    // quoted live from Flutterwave and debited together with the amount.
    if (!useSuper) {
      if (!user?.id) {
        return NextResponse.json({ error: 'User session required' }, { status: 401 })
      }
      const netAmount = Math.round(Number(body.amountNaira))
      if (!Number.isFinite(netAmount) || netAmount < 100) {
        return NextResponse.json({ error: 'Minimum withdrawal is ₦100.' }, { status: 400 })
      }
      const bankUser = await db.user
        .findUnique({
          where: { id: user.id },
          select: {
            bankCode: true,
            bankName: true,
            bankAccountNumber: true,
            bankAccountName: true,
          },
        })
        .catch(() => null)
      if (!bankUser?.bankCode || !bankUser?.bankAccountNumber) {
        return NextResponse.json(
          { error: 'Add your bank details in Settings › Finance before withdrawing.' },
          { status: 400 }
        )
      }
      let quote: { feeNaira: number; mode: string }
      try {
        quote = await quotePayoutFee(netAmount)
      } catch (err: any) {
        return NextResponse.json(
          { error: err?.message || 'Could not quote the transfer fee. Please try again.' },
          { status: 502 }
        )
      }
      const feeNaira = quote.feeNaira
      const totalDebit = netAmount + feeNaira

      const flwBalance = await checkFlutterwavePayoutBalance(totalDebit).catch(() => ({
        ok: true,
        availableBalance: null,
        configured: false,
      }))
      if (!flwBalance.ok) {
        return NextResponse.json(
          {
            error: `Flutterwave payout balance is currently ₦${Number(flwBalance.availableBalance || 0).toLocaleString()}, but this withdrawal needs ₦${totalDebit.toLocaleString()} including fees. Settlements may still be pending — try again once funds settle.`,
          },
          { status: 409 }
        )
      }

      const reference = `MP_PAYOUT_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`
      const origin = req.headers.get('origin') || 'https://mapstar1.vercel.app'

      const created = await db.$transaction(async (tx) => {
        const debited = await tx.wallet.updateMany({
          where: {
            userId: user.id,
            provider: 'FLUTTERWAVE',
            balanceNaira: { gte: totalDebit },
          },
          data: { balanceNaira: { decrement: totalDebit } },
        })
        if (debited.count === 0) {
          return { error: 'Insufficient available balance.', status: 409 as const }
        }
        const payout = await tx.sellerPayout.create({
          data: {
            userId: user.id,
            provider: 'FLUTTERWAVE',
            kind: 'WITHDRAW',
            amountNaira: netAmount,
            feeNaira,
            totalDebitNaira: totalDebit,
            bankCode: bankUser.bankCode,
            bankName: bankUser.bankName || bankUser.bankCode,
            accountNumber: bankUser.bankAccountNumber,
            accountName: bankUser.bankAccountName || null,
            status: 'FEE_QUOTED',
            reference,
          },
        })
        await tx.withdrawalRequest.create({
          data: {
            userId: user.id,
            provider: 'FLUTTERWAVE',
            amountNaira: netAmount,
            bankName: bankUser.bankName || bankUser.bankCode,
            accountNumber: bankUser.bankAccountNumber,
            accountName: bankUser.bankAccountName || null,
            status: 'PROCESSING',
            reference,
          },
        })
        return { ok: true as const, payout }
      })

      if ('error' in created) {
        return NextResponse.json({ error: created.error }, { status: created.status })
      }

      await reservePayoutLedger(created.payout).catch(() => {})
      const initiated = await initiatePayoutTransfer(created.payout, origin)
      if (initiated.failed) {
        return NextResponse.json(
          {
            error: `Bank transfer was rejected by Flutterwave: ${initiated.errorMessage || 'rejected'}. Your balance has been restored.`,
          },
          { status: 502 }
        )
      }
      const refreshed = await db.sellerPayout
        .findUnique({ where: { id: created.payout.id } })
        .catch(() => created.payout)
      return NextResponse.json({
        ok: true,
        payout: refreshed,
        feeNaira,
        message: initiated.initiated
          ? `Withdrawal of ₦${netAmount.toLocaleString()} submitted to your bank account (fee ₦${feeNaira.toLocaleString()}).`
          : initiated.ambiguous
          ? 'Withdrawal is processing — we are verifying the transfer outcome with Flutterwave.'
          : 'Withdrawal recorded. The bank transfer will be sent once Flutterwave is configured.',
      })
    }

    const provider = String(body.provider || 'FLUTTERWAVE').toUpperCase()
    const amountNaira = Math.round(Number(body.amountNaira))
    const bankName = String(body.bankName || '').trim()
    const accountNumber = String(body.accountNumber || '').trim()
    const accountName = String(body.accountName || '').trim()

    if (!Number.isFinite(amountNaira) || amountNaira < 100) {
      return NextResponse.json({ error: 'Minimum withdrawal is ₦100.' }, { status: 400 })
    }
    if (!bankName || !/^\d{10}$/.test(accountNumber) || !accountName) {
      return NextResponse.json(
        { error: 'Valid bank name, 10-digit account number, and account name are required.' },
        { status: 400 }
      )
    }

    const result = await db.$transaction(async (tx) => {
      const wallet = await tx.wallet.findUnique({
        where: { userId_provider: { userId: walletOwnerId, provider } },
      })
      if (!wallet || wallet.balanceNaira < amountNaira) {
        return { error: 'Insufficient balance in this wallet.', status: 400 as const }
      }
      await tx.wallet.update({
        where: { id: wallet.id },
        data: { balanceNaira: { decrement: amountNaira } },
      })
      const withdrawal = await tx.withdrawalRequest.create({
        data: {
          userId: walletOwnerId,
          provider,
          amountNaira,
          bankName,
          accountNumber,
          accountName,
          status: 'PROCESSING',
          reference: `WD_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        },
      })
      return { ok: true as const, withdrawal }
    })

    if ('error' in result) {
      return NextResponse.json({ error: result.error }, { status: result.status })
    }

    return NextResponse.json({
      ok: true,
      withdrawal: result.withdrawal,
      message: `Withdrawal of ₦${amountNaira.toLocaleString()} submitted from ${provider} wallet.`,
    })
  }

  if (action === 'redeem_premium') {
    if (!user?.id) {
      return NextResponse.json({ error: 'User session required' }, { status: 401 })
    }
    const listingId = String(body.listingId || '').trim()
    if (!listingId) {
      return NextResponse.json({ error: 'listingId is required' }, { status: 400 })
    }

    const feeConfig = await getFeeConfig()
    const cost = feeConfig.starCreditsPerPremiumListing

    const result = await db.$transaction(async (tx) => {
      const dbUser = await tx.user.findUnique({
        where: { id: user.id },
        select: { id: true, starCredits: true },
      })
      if (!dbUser || dbUser.starCredits < cost) {
        return {
          error: `You need ${cost} Star Credits to redeem a Premium Listing (you have ${dbUser?.starCredits ?? 0}).`,
          status: 400 as const,
        }
      }
      const listing = await tx.listing.findUnique({
        where: { id: listingId },
        include: { property: { include: { agent: true, landlord: true } } },
      })
      if (!listing) {
        return { error: 'Listing not found.', status: 404 as const }
      }
      const ownerId = listing.sellerId || listing.property?.agent?.userId || listing.property?.landlord?.userId
      if (ownerId !== user.id && !isAdmin) {
        return { error: 'You can only redeem Star Credits on your own listing.', status: 403 as const }
      }
      if (listing.featured) {
        return { error: 'This listing is already a Premium Listing.', status: 400 as const }
      }

      const updatedUser = await tx.user.update({
        where: { id: user.id },
        data: { starCredits: { decrement: cost } },
        select: { starCredits: true },
      })
      await tx.listing.update({
        where: { id: listingId },
        data: { featured: true },
      })
      return { ok: true as const, starCredits: updatedUser.starCredits }
    })

    if ('error' in result) {
      return NextResponse.json({ error: result.error }, { status: result.status })
    }

    return NextResponse.json({
      ok: true,
      starCredits: result.starCredits,
      message: 'Listing upgraded to Premium using Star Credits!',
    })
  }

  return NextResponse.json({ error: 'Invalid action' }, { status: 400 })
}
