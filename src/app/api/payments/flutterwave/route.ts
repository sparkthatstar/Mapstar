import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getUserSession } from '@/lib/user-auth'
import { getFeeConfig } from '@/lib/fees'
import { getApiSettings, computeProviderFeeNaira } from '@/lib/api-settings'
import { postPaymentAllocation, LEDGER_ACCOUNTS } from '@/lib/finance/ledger'
import { SUPER_WALLET_USER_ID } from '@/app/api/wallets/route'

export const dynamic = 'force-dynamic'

function normalizeFlwKey(raw: string | undefined): string {
  const cleaned = (raw || '')
    .trim()
    .replace(/^['"]|['"]$/g, '')
    .replace(/^Bearer\s+/i, '')
    .trim()
  if (
    !cleaned ||
    cleaned.includes('<<<') ||
    cleaned.includes('[YOUR-') ||
    cleaned.includes('<YOUR-') ||
    cleaned === '""' ||
    cleaned === "''"
  ) {
    return ''
  }
  return cleaned
}

function resolveFlwSecretCandidates(): Array<{ source: 'FLUTTERWAVE_SECRET_KEY' | 'FLW_SECRET_KEY'; key: string }> {
  const raw: Array<{ source: 'FLUTTERWAVE_SECRET_KEY' | 'FLW_SECRET_KEY'; key: string }> = []
  const primary = normalizeFlwKey(process.env.FLUTTERWAVE_SECRET_KEY)
  const secondary = normalizeFlwKey(process.env.FLW_SECRET_KEY)
  if (primary) raw.push({ source: 'FLUTTERWAVE_SECRET_KEY', key: primary })
  if (secondary && secondary !== primary) raw.push({ source: 'FLW_SECRET_KEY', key: secondary })
  // Prefer valid v3 FLWSECK-* keys first
  return raw.sort((a, b) => Number(b.key.startsWith('FLWSECK')) - Number(a.key.startsWith('FLWSECK')))
}

function describeKeyFormat(key: string): string {
  if (key.startsWith('FLWSECK_TEST-')) return 'FLWSECK_TEST-*'
  if (key.startsWith('FLWSECK-')) return 'FLWSECK-*'
  if (key.startsWith('FLWPUBK')) return 'FLWPUBK-* (Public Key)'
  return `non-v3 format (len=${key.length})`
}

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

  const candidates = resolveFlwSecretCandidates()
  const v3Candidates = candidates.filter((c) => !c.key.startsWith('FLWPUBK'))
  const secretKey = v3Candidates[0]?.key || ''

  if (candidates.length > 0 && v3Candidates.length === 0) {
    return NextResponse.json(
      {
        error: `${candidates[0].source} is set to a Public Key (FLWPUBK...). Replace it with your Flutterwave v3 Secret Key (FLWSECK-... or FLWSECK_TEST-...) in Vercel Environment Variables and redeploy.`,
      },
      { status: 500 }
    )
  }

  if (action === 'initialize') {
    const txRef = `MAPSTAR_FLW_${deal.id}_${Date.now()}`
    const baseAmount = Number(body.amount) > 0 ? Math.round(Number(body.amount)) : deal.agreedPrice
    const feeSettings = await getApiSettings().catch(() => null)
    const mapstarFeeEstimate = computeProviderFeeNaira(
      feeSettings?.mapstarFeeRates?.FLUTTERWAVE,
      baseAmount
    )
    // Gross up ONLY Mapstar's own per-provider transaction fee onto the
    // payer's charge. Flutterwave's own processing fee is not configured
    // or grossed up — Mapstar does not control what the provider charges;
    // it is deducted by Flutterwave from settlement and recorded at verify.
    const amount = baseAmount + mapstarFeeEstimate

    if (v3Candidates.length > 0) {
      const origin = req.headers.get('origin') || 'https://mapstar1.vercel.app'
      let lastError = 'Flutterwave payment initialization failed.'

      for (const candidate of v3Candidates) {
        try {
          const flwRes = await fetch('https://api.flutterwave.com/v3/payments', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${candidate.key}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              tx_ref: txRef,
              amount,
              currency: 'NGN',
              payment_options: 'card,banktransfer,ussd,account,opay',
              redirect_url: `${origin}/?flw_tx_ref=${encodeURIComponent(txRef)}&dealId=${encodeURIComponent(deal.id)}`,
              customer: {
                email: user.email,
                name: user.fullName || user.email,
                ...(user.phone ? { phone_number: user.phone } : {}),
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
          if (flwRes.ok && flwData.status === 'success' && flwData.data?.link) {
            const pubKey =
              normalizeFlwKey(process.env.NEXT_PUBLIC_FLUTTERWAVE_PUBLIC_KEY) ||
              normalizeFlwKey(process.env.FLUTTERWAVE_PUBLIC_KEY) ||
              normalizeFlwKey(process.env.FLW_PUBLIC_KEY)
            return NextResponse.json({
              ok: true,
              mode: 'live',
              txRef,
              amount,
              mapstarFeeEstimate,
              baseAmount,
              paymentLink: flwData.data.link,
              publicKey: pubKey.startsWith('FLWPUBK') ? pubKey : null,
              customer: {
                email: user.email,
                name: user.fullName || user.email,
                ...(user.phone ? { phone_number: user.phone } : {}),
              },
              listingTitle: deal.listing?.property?.title || 'Mapstar Marketplace Purchase',
            })
          }

          const msg = String(flwData.message || 'Flutterwave payment initialization failed.')
          if (flwRes.status === 401 || /invalid authori[sz]ation key/i.test(msg)) {
            lastError = `Flutterwave rejected ${candidate.source} (${describeKeyFormat(candidate.key)}): ${msg}. Ensure it is a valid v3 Secret Key (FLWSECK-... or FLWSECK_TEST-..., not a Public Key, Encryption Key, or v4 Client Secret) and redeploy after saving in Vercel.`
            continue
          }

          return NextResponse.json({ error: msg }, { status: 502 })
        } catch (err: any) {
          lastError = err?.message || 'Failed to connect to Flutterwave.'
        }
      }

      return NextResponse.json({ error: lastError }, { status: 502 })
    }

    // Fallback test/sandbox checkout when FLUTTERWAVE_SECRET_KEY is not yet configured
    return NextResponse.json({
      ok: true,
      mode: 'sandbox',
      txRef,
      amount,
      mapstarFeeEstimate,
      baseAmount,
      paymentLink: null,
    })
  }

  if (action === 'verify') {
    const transactionId = body.transactionId ? String(body.transactionId).trim() : null
    const txRef = String(body.txRef || '').trim()
    let paidAmount = deal.agreedPrice
    let actualProviderFee = 0

    if (secretKey && (transactionId || txRef)) {
      try {
        const verifyUrl = transactionId
          ? `https://api.flutterwave.com/v3/transactions/${encodeURIComponent(transactionId)}/verify`
          : `https://api.flutterwave.com/v3/transactions/verify_by_reference?tx_ref=${encodeURIComponent(txRef)}`
        const verifyRes = await fetch(verifyUrl, {
          headers: { Authorization: `Bearer ${secretKey}` },
        })
        const verifyData = await verifyRes.json().catch(() => ({}))
        if (
          !verifyRes.ok ||
          verifyData.status !== 'success' ||
          verifyData.data?.status !== 'successful' ||
          Number(verifyData.data?.amount) < deal.agreedPrice
        ) {
          return NextResponse.json(
            { error: 'Payment not yet confirmed by Flutterwave. If you just paid, wait a moment and tap Verify again.' },
            { status: 400 }
          )
        }
        paidAmount = Math.round(Number(verifyData.data.amount))
        const flwFeeRaw = Number(verifyData.data?.app_fee ?? verifyData.data?.fee)
        if (Number.isFinite(flwFeeRaw) && flwFeeRaw > 0) {
          actualProviderFee = Math.round(flwFeeRaw)
        }
      } catch (err: any) {
        return NextResponse.json(
          { error: err?.message || 'Error verifying Flutterwave transaction.' },
          { status: 502 }
        )
      }
    } else if (secretKey && !transactionId && !txRef) {
      return NextResponse.json(
        { error: 'Flutterwave transactionId or txRef is required for live verification.' },
        { status: 400 }
      )
    }

    const feeConfig = await getFeeConfig()
    // Fee model (per admin configuration):
    //  - Flutterwave's processing fee is whatever Flutterwave deducts from
    //    settlement (Mapstar does not control or configure it, and it is
    //    NOT grossed onto the payer or deducted from Mapstar's credits);
    //    the actual app_fee is reported for reconciliation only.
    //  - Mapstar's own per-provider transaction fee (admin-configured
    //    percent/fixed) is collected from the payer (grossed up at
    //    initiation) and credited to the Star Wallet on top of the
    //    success-fee commission.
    // Base is the pre-fee deal amount; paidAmount from Flutterwave is the
    // gross charged total (base + Mapstar fee) for post-change payments.
    const baseAmount = deal.agreedPrice
    const successFee = Math.round((baseAmount * feeConfig.successFeePercent) / 100)
    const feeSettings = await getApiSettings().catch(() => null)
    const expectedProviderFee = computeProviderFeeNaira(
      feeSettings?.providerFeeRates?.FLUTTERWAVE,
      baseAmount
    )
    const mapstarFee = computeProviderFeeNaira(
      feeSettings?.mapstarFeeRates?.FLUTTERWAVE,
      baseAmount
    )
    const platformFee = successFee + mapstarFee
    const sellerNet = Math.max(0, baseAmount - successFee)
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

    // Double-entry allocation for this verified payment (idempotent by
    // payment reference; seller share is immediately available here because
    // the wallet was credited in the transaction above).
    try {
      await postPaymentAllocation({
        paymentRef: txRef || deal.paymentRef || deal.id,
        dealId: deal.id,
        sellerId: deal.sellerId,
        chargedAmountNaira: paidAmount,
        sellerShareNaira: sellerNet,
        platformFeesNaira: platformFee,
        liabilitiesNaira: 0,
        providerFeeNaira: 0,
        sellerAccount: LEDGER_ACCOUNTS.AVAILABLE_SELLER,
        externalRef: transactionId ? String(transactionId) : txRef || null,
        createdBy: 'flutterwave-verify',
      })
    } catch (err: any) {
      console.error('[FINANCE] direct payment allocation post failed:', err?.message || err)
    }

    return NextResponse.json({
      ok: true,
      deal: updatedDeal,
      sellerNet,
      platformFee,
      successFee,
      mapstarFee,
      providerFee: expectedProviderFee,
      actualProviderFee,
      expectedProviderFee,
      starCreditsAwarded,
      message: `Payment verified! Seller credited ₦${sellerNet.toLocaleString()} and earned ${starCreditsAwarded} Star Credits.`,
    })
  }

  return NextResponse.json({ error: 'Invalid action' }, { status: 400 })
}
