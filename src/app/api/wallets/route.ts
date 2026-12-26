import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getUserSession } from '@/lib/user-auth'
import { getAdminSession } from '@/lib/admin-auth'
import { getFeeConfig } from '@/lib/fees'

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
    db.user.findUnique({ where: { id: targetUserId }, select: { starCredits: true } }),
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

  return NextResponse.json({
    ok: true,
    totalBalanceNaira,
    subWallets,
    starCredits: dbUser?.starCredits ?? 0,
    starCreditsPerNaira: feeConfig.starCreditsPerNaira,
    starCreditsPerPremiumListing: feeConfig.starCreditsPerPremiumListing,
    withdrawals,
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

  if (action === 'withdraw') {
    const useSuper = body.scope === 'super'
    if (useSuper && !isAdmin) {
      return NextResponse.json({ error: 'Admin privileges required' }, { status: 403 })
    }
    const walletOwnerId = useSuper ? SUPER_WALLET_USER_ID : user?.id
    if (!walletOwnerId) {
      return NextResponse.json({ error: 'User session required' }, { status: 401 })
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
