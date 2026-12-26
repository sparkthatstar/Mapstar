import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getUserSession } from '@/lib/user-auth'
import { getFeeConfig } from '@/lib/fees'
import { SUPER_WALLET_USER_ID } from '@/app/api/wallets/route'

export const dynamic = 'force-dynamic'

/**
 * POST /api/payments/flutterwave
 * - action: 'initialize' -> creates a Flutterwave payment link (or test checkout when FLUTTERWAVE_SECRET_KEY is not configured)
 * - action: 'verify' -> verifies payment, credits seller wallet & admin super wallet, awards Star Credits
 */
export async function POST(req: NextRequest) {
  const user = await getUserSession().catch(() => null)
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
  }

  const body = await req.json().catch(() => ({}))
  const action = String(body.action || 'initialize')
  const dealId = String(body.dealId || '').trim()

  if (!dealId) {
    return NextResponse.json({ error: 'dealId is required' }, { status: 400 })
  }

  const deal = await db.deal.findUnique({
    where: { id: dealId },
    include: {
      listing: { include: { property: { select: { title: true } } } },
    },
  })

  if (!deal) {
    return NextResponse.json({ error: 'Deal not found' }, { status: 404 })
  }

  if (deal.buyerId !== user.id && user.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Only the buyer can pay for this deal.' }, { status: 403 })
  }

  if (deal.status === 'CANCELLED') {
    return NextResponse.json({ error: 'Cancelled deals cannot be paid.' }, { status: 400 })
  }

  if (deal.paidAt) {
    return NextResponse.json({ ok: true, alreadyPaid: true, deal })
  }

  const rawKey = (process.env.FLUTTERWAVE_SECRET_KEY || process.env.FLW_SECRET_KEY || '')
    .trim()
    .replace(/^['"]|['"]$/g, '')
    .trim()
  const secretKey = rawKey

  if (secretKey && secretKey.startsWith('FLWPUBK')) {
    return NextResponse.json(
      { error: 'FLUTTERWAVE_SECRET_KEY is set to a Public Key (FLWPUBK...). Please replace it with your Secret Key (FLWSECK-...) in Vercel Environment Variables.' },
      { status: 500 }
    )
  }

  if (action === 'initialize') {
    const txRef = `MAPSTAR_FLW_${deal.id}_${Date.now()}`
    const amount = Number(body.amount) > 0 ? Math.round(Number(body.amount)) : deal.agreedPrice

    if (secretKey) {
      try {
        const origin = req.headers.get('origin') || 'https://mapstar1.vercel.app'
        const flwRes = await fetch('https://api.flutterwave.com/v3/payments', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${secretKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            tx_ref: txRef,
            amount,
            currency: 'NGN',
            redirect_url: `${origin}/?flw_tx_ref=${encodeURIComponent(txRef)}&dealId=${encodeURIComponent(deal.id)}`,
            customer: {
              email: user.email,
              name: user.fullName || user.email,
            },
            customizations: {
              title: 'Mapstar Direct Purchase',
              description: deal.listing?.property?.title || 'Mapstar Marketplace Purchase',
            },
            meta: {
              dealId: deal.id,
              buyerId: deal.buyerId,
              sellerId: deal.sellerId,
            },
          }),
        })
        const flwData = await flwRes.json().catch(() => ({}))
        if (!flwRes.ok || flwData.status !== 'success' || !flwData.data?.link) {
          return NextResponse.json(
            { error: flwData.message || 'Flutterwave payment initialization failed.' },
            { status: 502 }
          )
        }
        return NextResponse.json({
          ok: true,
          mode: 'live',
          txRef,
          amount,
          paymentLink: flwData.data.link,
        })
      } catch (err: any) {
        return NextResponse.json(
          { error: err?.message || 'Failed to connect to Flutterwave.' },
          { status: 502 }
        )
      }
    }

    // Fallback test/sandbox checkout when FLUTTERWAVE_SECRET_KEY is not yet configured
    return NextResponse.json({
      ok: true,
      mode: 'sandbox',
      txRef,
      amount,
      paymentLink: null,
    })
  }

  if (action === 'verify') {
    const transactionId = body.transactionId ? String(body.transactionId).trim() : null
    const txRef = String(body.txRef || `MAPSTAR_FLW_${deal.id}_${Date.now()}`).trim()
    let paidAmount = deal.agreedPrice

    if (secretKey && transactionId) {
      try {
        const verifyRes = await fetch(
          `https://api.flutterwave.com/v3/transactions/${encodeURIComponent(transactionId)}/verify`,
          {
            headers: { Authorization: `Bearer ${secretKey}` },
          }
        )
        const verifyData = await verifyRes.json().catch(() => ({}))
        if (
          !verifyRes.ok ||
          verifyData.status !== 'success' ||
          verifyData.data?.status !== 'successful' ||
          Number(verifyData.data?.amount) < deal.agreedPrice
        ) {
          return NextResponse.json(
            { error: 'Flutterwave payment verification failed or amount mismatch.' },
            { status: 400 }
          )
        }
        paidAmount = Math.round(Number(verifyData.data.amount))
      } catch (err: any) {
        return NextResponse.json(
          { error: err?.message || 'Error verifying Flutterwave transaction.' },
          { status: 502 }
        )
      }
    } else if (secretKey && !transactionId) {
      return NextResponse.json(
        { error: 'Flutterwave transactionId is required for live verification.' },
        { status: 400 }
      )
    }

    const feeConfig = await getFeeConfig()
    const platformFee = Math.round((paidAmount * feeConfig.successFeePercent) / 100)
    const sellerNet = Math.max(0, paidAmount - platformFee)
    const starCreditsAwarded = Math.max(1, Math.round(paidAmount * feeConfig.starCreditsPerNaira))

    const updatedDeal = await db.$transaction(async (tx) => {
      const d = await tx.deal.update({
        where: { id: deal.id },
        data: {
          paymentMethod: 'FLUTTERWAVE',
          paymentRef: txRef,
          paidAt: new Date(),
          starCreditsAwarded,
          status: 'INSPECTION_COMPLETED',
        },
      })

      await tx.wallet.upsert({
        where: { userId_provider: { userId: deal.sellerId, provider: 'FLUTTERWAVE' } },
        update: { balanceNaira: { increment: sellerNet } },
        create: {
          userId: deal.sellerId,
          provider: 'FLUTTERWAVE',
          balanceNaira: sellerNet,
        },
      })

      await tx.wallet.upsert({
        where: { userId_provider: { userId: SUPER_WALLET_USER_ID, provider: 'FLUTTERWAVE' } },
        update: { balanceNaira: { increment: platformFee } },
        create: {
          userId: SUPER_WALLET_USER_ID,
          provider: 'FLUTTERWAVE',
          balanceNaira: platformFee,
        },
      })

      await tx.user.update({
        where: { id: deal.sellerId },
        data: { starCredits: { increment: starCreditsAwarded } },
      })

      return d
    })

    return NextResponse.json({
      ok: true,
      deal: updatedDeal,
      sellerNet,
      platformFee,
      starCreditsAwarded,
      message: `Payment verified! Seller credited ₦${sellerNet.toLocaleString()} and earned ${starCreditsAwarded} Star Credits.`,
    })
  }

  return NextResponse.json({ error: 'Invalid action' }, { status: 400 })
}
