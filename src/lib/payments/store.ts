import crypto from 'node:crypto'
import { db } from '@/lib/db'
import { getFeeConfig } from '@/lib/fees'
import {
  createStandardCheckout,
  FlutterwaveError,
  getFlutterwaveConfig,
  refundTransaction,
  verifyTransactionById,
  verifyTransactionByReference,
  type FlutterwaveTransaction,
} from '@/lib/payments/flutterwave'
import { computeTenancyBreakdown, type TenancyBreakdown } from '@/lib/payments/tenancy'
import { isFlutterwaveEnabled, getApiSettings, computeProviderFeeNaira } from '@/lib/api-settings'
import {
  postPaymentAllocation,
  postReleaseToAvailable,
  postJournal,
  createReconciliationAlert,
  LEDGER_ACCOUNTS,
} from '@/lib/finance/ledger'

export const PAYMENT_STATUSES = {
  PENDING: 'PENDING',
  HELD: 'HELD',
  RELEASED: 'RELEASED',
  REFUNDING: 'REFUNDING',
  REFUNDED: 'REFUNDED',
  FAILED: 'FAILED',
} as const

const ACTIVE_CHECKOUT_REUSE_WINDOW_MS = 30 * 60 * 1000
const FAILED_TRANSACTION_STATUSES = new Set([
  'failed',
  'cancelled',
  'canceled',
  'declined',
  'abandoned',
  'reversed',
])

function generatePaymentReference(): string {
  return `mapstar_${crypto.randomBytes(16).toString('hex')}`
}

function safeFluentLog(scope: string, err: unknown) {
  if (err instanceof FlutterwaveError) {
    // Log only the HTTP class/message; never request payloads or credentials.
    console.error(`[payments] ${scope}: Flutterwave ${err.status}${err.transient ? ' (transient)' : ''}`)
  } else {
    console.error(`[payments] ${scope}: unexpected error`)
  }
}

function parseProviderDate(value: string | null): Date | null {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

export interface CheckoutUser {
  id: string
  email: string
  fullName?: string | null
  phone?: string | null
}

export type InitiateCheckoutResult =
  | {
      ok: true
      status: number
      paymentId: string
      reference: string
      checkoutUrl: string
      amountNaira: number
      breakdown: TenancyBreakdown
      reused: boolean
    }
  | { ok: false; status: number; error: string }

/**
 * Creates (or reuses a recent) Flutterwave Standard Checkout for a tenancy
 * deal. Fees are always computed server-side from the listing + FeeConfig and
 * stored on the Payment row before the provider is called.
 */
export async function initiateTenancyCheckout(input: {
  user: CheckoutUser
  dealId: string
  appOrigin: string
}): Promise<InitiateCheckoutResult> {
  const { user, dealId, appOrigin } = input

  const config = getFlutterwaveConfig()
  if (!config || !config.webhookSecret) {
    return { ok: false, status: 503, error: 'Online payment is not configured yet.' }
  }
  if (!(await isFlutterwaveEnabled().catch(() => true))) {
    return { ok: false, status: 503, error: 'Online payments are temporarily unavailable.' }
  }

  const deal = await db.deal.findUnique({
    where: { id: dealId },
    include: { listing: true },
  })
  if (!deal) {
    return { ok: false, status: 404, error: 'Deal not found' }
  }
  if (deal.buyerId !== user.id) {
    return { ok: false, status: 403, error: 'Only the buyer can pay for this deal.' }
  }
  if (deal.category !== 'REAL_ESTATE' || deal.listing?.category !== 'REAL_ESTATE') {
    return { ok: false, status: 400, error: 'Escrow checkout is only available for eligible property deals.' }
  }
  if (deal.status === 'CANCELLED') {
    return { ok: false, status: 400, error: 'This deal has been cancelled.' }
  }

  let breakdown: TenancyBreakdown
  try {
    const feeConfig = await getFeeConfig()
    breakdown = computeTenancyBreakdown({
      annualRent: Number(deal.agreedPrice) || Number(deal.listing.annualRent),
      cautionFee: Number(deal.listing.cautionFee || 0),
      config: feeConfig,
    })
  } catch {
    return { ok: false, status: 400, error: 'Listing fees could not be calculated.' }
  }

  // Snapshot Mapstar's own per-provider transaction fee (admin-configured)
  // and gross it onto the payer's charge. The provider's own processing
  // fee is NOT configured or grossed up — Mapstar does not control what
  // Flutterwave charges; its actual app_fee is recorded at HELD only.
  const feeSettings = await getApiSettings().catch(() => null)
  const mapstarRate = feeSettings?.mapstarFeeRates?.FLUTTERWAVE
  breakdown.providerId = 'FLUTTERWAVE'
  breakdown.mapstarFeePercent = mapstarRate?.percent ?? 0
  breakdown.mapstarFeeFixedNaira = mapstarRate?.fixedNaira ?? 0
  breakdown.mapstarFeeCapNaira = mapstarRate?.capNaira ?? 0
  breakdown.mapstarTransactionFee = computeProviderFeeNaira(
    mapstarRate,
    breakdown.totalMemberPays
  )
  // NOTE: the provider's own processing fee is NOT grossed onto the payer
  // and NOT configured here — Mapstar does not control what Flutterwave
  // charges; Flutterwave deducts its actual fee from settlement and we
  // record it at HELD for reporting only.
  const chargedAmount = breakdown.totalMemberPays + breakdown.mapstarTransactionFee

  const existingPayments = await db.payment.findMany({
    where: { dealId },
    orderBy: { createdAt: 'desc' },
  })

  if (existingPayments.some((p) => p.status === 'HELD' || p.status === 'RELEASED')) {
    return { ok: false, status: 409, error: 'This deal has already been paid.' }
  }
  if (existingPayments.some((p) => p.status === 'REFUNDING' || p.status === 'REFUNDED')) {
    return { ok: false, status: 409, error: 'This payment has already been processed or refunded.' }
  }

  const reuseThreshold = Date.now() - ACTIVE_CHECKOUT_REUSE_WINDOW_MS
  const reusable = existingPayments.find(
    (p) =>
      p.status === 'PENDING' &&
      p.checkoutUrl &&
      p.amountNaira === chargedAmount &&
      p.currency === 'NGN' &&
      p.createdAt.getTime() > reuseThreshold
  )
  if (reusable && reusable.checkoutUrl) {
    return {
      ok: true,
      status: 200,
      paymentId: reusable.id,
      reference: reusable.reference,
      checkoutUrl: reusable.checkoutUrl,
      amountNaira: reusable.amountNaira,
      breakdown,
      reused: true,
    }
  }

  // Retire stale/failed/replaced checkout attempts so they cannot be reused.
  await db.payment.updateMany({
    where: { dealId, status: 'PENDING' },
    data: { status: 'FAILED', failureReason: 'Checkout expired or replaced.' },
  })

  const reference = generatePaymentReference()
  const payment = await db.payment.create({
    data: {
      reference,
      dealId,
      provider: 'flutterwave',
      amountNaira: chargedAmount,
      currency: 'NGN',
      status: 'PENDING',
      breakdown: breakdown as any,
    },
  })

  try {
    const checkout = await createStandardCheckout({
      config,
      reference,
      amountNaira: chargedAmount,
      currency: 'NGN',
      redirectUrl: `${appOrigin}/api/payments/callback`,
      customer: {
        email: user.email,
        name: user.fullName || user.email,
        phone: user.phone || undefined,
      },
      description: 'Secure escrow payment: price, deposit, statutory fees and Mapstar fees',
      meta: {
        dealId: deal.id,
        listingId: deal.listingId,
        paymentId: payment.id,
        userId: user.id,
      },
    })

    const updated = await db.payment.update({
      where: { id: payment.id },
      data: { checkoutUrl: checkout.checkoutUrl, providerRef: reference },
    })

    return {
      ok: true,
      status: 200,
      paymentId: updated.id,
      reference: updated.reference,
      checkoutUrl: checkout.checkoutUrl,
      amountNaira: updated.amountNaira,
      breakdown,
      reused: false,
    }
  } catch (err) {
    await db.payment
      .updateMany({
        where: { id: payment.id, status: 'PENDING' },
        data: { status: 'FAILED', failureReason: 'Could not start payment checkout.' },
      })
      .catch(() => {})
    safeFluentLog('create checkout', err)
    return { ok: false, status: 502, error: 'Could not start online payment. Please try again.' }
  }
}

export interface ReconcileResult {
  status: 'not_found' | 'already_processed' | 'held' | 'pending' | 'failed' | 'mismatch'
  payment: any | null
}

/**
 * Authoritatively verifies a payment with Flutterwave and applies the result
 * idempotently. Never trusts a redirect query string or webhook body status:
 * the transaction is always re-fetched from Flutterwave and matched on
 * reference, amount and currency before escrow is marked HELD.
 */
export async function reconcilePaymentByReference(input: {
  reference: string
  providerTransactionId?: string | null
}): Promise<ReconcileResult> {
  const reference = (input.reference || '').trim()
  if (!reference) return { status: 'not_found', payment: null }

  const payment = await db.payment.findUnique({ where: { reference } })
  if (!payment) return { status: 'not_found', payment: null }

  if (payment.status !== 'PENDING') {
    if (
      payment.status === 'HELD' ||
      payment.status === 'RELEASED' ||
      payment.status === 'REFUNDING' ||
      payment.status === 'REFUNDED'
    ) {
      return { status: 'already_processed', payment }
    }
    return { status: 'failed', payment }
  }

  const config = getFlutterwaveConfig()
  if (!config) {
    throw new FlutterwaveError('Flutterwave is not configured', 503, false)
  }

  let txn: FlutterwaveTransaction
  try {
    txn = await verifyTransactionByReference(config, payment.reference)
  } catch (err) {
    if (input.providerTransactionId) {
      txn = await verifyTransactionById(config, String(input.providerTransactionId))
    } else {
      throw err
    }
  }

  const amountMatches = Math.abs(Number(txn.amount) - payment.amountNaira) < 0.01
  const currencyMatches = txn.currency.toUpperCase() === payment.currency.toUpperCase()
  const referenceMatches = txn.txRef === payment.reference

  if (!amountMatches || !currencyMatches || !referenceMatches) {
    await db.payment.updateMany({
      where: { id: payment.id, status: 'PENDING' },
      data: {
        status: 'FAILED',
        failureReason: 'Payment verification mismatch. Please contact support.',
      },
    })
    const latest = await db.payment.findUnique({ where: { id: payment.id } })
    return { status: 'mismatch', payment: latest }
  }

  const providerStatus = txn.status.toLowerCase()

  if (providerStatus === 'successful') {
    const paidAt = parseProviderDate(txn.createdAt) || new Date()
    const applied = await db.$transaction(async (tx) => {
      const updated = await tx.payment.updateMany({
        where: { id: payment.id, status: 'PENDING' },
        data: {
          status: 'HELD',
          paidAt,
          providerTransactionId: txn.id,
          providerRef: txn.txRef,
          failureReason: null,
          // Record what Flutterwave itself collected (app fee etc.) inside
          // the existing breakdown JSON for admin cost tracking.
          breakdown: {
            ...((payment.breakdown as any) || {}),
            providerFees: {
              appFee: txn.appFee,
              expectedFee: (payment.breakdown as any)?.providerProcessingFee ?? null,
              chargedAmount: txn.chargedAmount,
              merchantFee: txn.merchantFee,
              paymentType: txn.paymentType,
              recordedAt: new Date().toISOString(),
            },
          } as any,
        },
      })
      if (updated.count === 0) return false
      await tx.deal.updateMany({
        where: { id: payment.dealId, status: 'INITIATED' },
        data: { status: 'INSPECTION_SCHEDULED' },
      })

      // Credit Mapstar's platform fees (success + member service + agreement
      // + own transaction fee) to the Star Wallet projection. This claim
      // runs exactly once per payment (status-guarded updateMany above),
      // so the Star Wallet now corresponds to fees actually charged.
      const bdPlatform: any = payment.breakdown || {}
      const platformCredit =
        (Number(bdPlatform.successFee) || 0) +
        (Number(bdPlatform.memberServiceFee) || 0) +
        (Number(bdPlatform.agreementFee) || 0) +
        (Number(bdPlatform.mapstarTransactionFee) || 0)
      if (platformCredit > 0) {
        await tx.wallet.upsert({
          where: {
            userId_provider: {
              userId: 'SUPER_ADMIN_WALLET',
              provider: 'FLUTTERWAVE',
            },
          },
          update: { balanceNaira: { increment: platformCredit } },
          create: {
            userId: 'SUPER_ADMIN_WALLET',
            provider: 'FLUTTERWAVE',
            balanceNaira: platformCredit,
          },
        })
      }
      return true
    })

    const latest = await db.payment.findUnique({ where: { id: payment.id } })

    if (applied) {
      // Double-entry allocation of the verified payment (idempotent by
      // payment reference; best-effort until ledger tables are migrated).
      try {
        const bd: any = ((latest as any)?.breakdown as any) || {}
        const sellerId = await db.deal
          .findUnique({ where: { id: payment.dealId }, select: { sellerId: true } })
          .then((d) => d?.sellerId || null)
          .catch(() => null)
        await postPaymentAllocation({
          paymentRef: payment.reference,
          dealId: payment.dealId,
          paymentId: payment.id,
          sellerId,
          chargedAmountNaira: payment.amountNaira,
          sellerShareNaira: Number(bd.totalLandlordReceives) || 0,
          platformFeesNaira:
            (Number(bd.successFee) || 0) +
            (Number(bd.memberServiceFee) || 0) +
            (Number(bd.agreementFee) || 0) +
            (Number(bd.mapstarTransactionFee) || 0),
          liabilitiesNaira: (Number(bd.cautionFee) || 0) + (Number(bd.stampDuty) || 0),
          providerFeeNaira: Number(bd.providerProcessingFee) || 0,
          sellerAccount: LEDGER_ACCOUNTS.PENDING_SELLER,
          externalRef: (latest as any)?.providerTransactionId || null,
          createdBy: 'escrow-reconcile',
        })
      } catch (err: any) {
        console.error('[FINANCE] HELD allocation post failed:', err?.message || err)
      }
    }

    return { status: applied ? 'held' : 'already_processed', payment: latest }
  }

  if (FAILED_TRANSACTION_STATUSES.has(providerStatus)) {
    await db.payment.updateMany({
      where: { id: payment.id, status: 'PENDING' },
      data: { status: 'FAILED', failureReason: 'Payment was not successful.' },
    })
    const latest = await db.payment.findUnique({ where: { id: payment.id } })
    return { status: 'failed', payment: latest }
  }

  // Processing / pending / unknown non-terminal status: leave PENDING.
  return { status: 'pending', payment }
}

export type AdminPaymentActionResult =
  | { ok: true; status: number; payment: any; message?: string }
  | { ok: false; status: number; error: string }

/**
 * Admin confirms handover/inspection and releases escrow funds to the
 * landlord/seller account (phase 1 is admin-managed; no automated transfer).
 */
export async function releaseEscrowPayment(input: {
  paymentId: string
  adminEmail: string
}): Promise<AdminPaymentActionResult> {
  const payment = await db.payment.findUnique({
    where: { id: input.paymentId },
    include: {
      deal: {
        select: { id: true, sellerId: true, category: true, status: true },
      },
    },
  })
  if (!payment) return { ok: false, status: 404, error: 'Payment not found' }
  if (payment.status !== 'HELD') {
    return {
      ok: false,
      status: 409,
      error:
        payment.status === 'RELEASED'
          ? 'This payment was already released.'
          : 'Only payments held in escrow can be released.',
    }
  }

  let releaseCreditAmount = 0
  const released = await db.$transaction(async (tx) => {
    const claimed = await tx.payment.updateMany({
      where: { id: payment.id, status: 'HELD' },
      data: {
        status: 'RELEASED',
        releasedAt: new Date(),
        releasedBy: input.adminEmail,
        failureReason: null,
      },
    })
    if (claimed.count === 0) return false

    const dealUpdated = await tx.deal.updateMany({
      where: {
        id: payment.dealId,
        status: { in: ['INITIATED', 'INSPECTION_SCHEDULED', 'INSPECTION_COMPLETED'] },
      },
      data: { status: 'DEAL_COMPLETED', completedAt: new Date() },
    })

    if (dealUpdated.count > 0 && payment.deal?.sellerId && payment.deal?.category) {
      await tx.reputationProfile.upsert({
        where: {
          userId_category: {
            userId: payment.deal.sellerId,
            category: payment.deal.category,
          },
        },
        update: { completedDealsCount: { increment: 1 } },
        create: {
          userId: payment.deal.sellerId,
          category: payment.deal.category,
          completedDealsCount: 1,
          tier: 'NEW',
        },
      })
    }

    // Credit the seller wallet with the released landlord share, net of any
    // Speed Up advances already paid against this payment (no double-pay:
    // advanced amounts bypass the wallet entirely).
    if (payment.deal?.sellerId) {
      const bd: any = payment.breakdown || {}
      const landlordShare = Number(bd.totalLandlordReceives) || 0
      const advancesAgg = await tx.sellerPayout.aggregate({
        where: {
          paymentId: payment.id,
          kind: 'SPEEDUP',
          status: { notIn: ['FAILED', 'REVERSED'] },
        },
        _sum: { totalDebitNaira: true },
      }).catch(() => null)
      const advancesTaken = Number((advancesAgg as any)?._sum?.totalDebitNaira) || 0
      const creditAmount = Math.max(0, landlordShare - advancesTaken)
      releaseCreditAmount = creditAmount
      if (creditAmount > 0) {
        await tx.wallet.upsert({
          where: {
            userId_provider: {
              userId: payment.deal.sellerId,
              provider: 'FLUTTERWAVE',
            },
          },
          update: { balanceNaira: { increment: creditAmount } },
          create: {
            userId: payment.deal.sellerId,
            provider: 'FLUTTERWAVE',
            balanceNaira: creditAmount,
          },
        })
      }
    }
    return true
  })

  if (!released) {
    return { ok: false, status: 409, error: 'Payment status changed. Refresh and try again.' }
  }

  if (releaseCreditAmount > 0 && payment.deal?.sellerId) {
    await postReleaseToAvailable({
      paymentRef: payment.reference,
      dealId: payment.dealId,
      paymentId: payment.id,
      sellerId: payment.deal.sellerId,
      amountNaira: releaseCreditAmount,
    }).catch((err: any) =>
      console.error('[FINANCE] release journal failed:', err?.message || err)
    )
  }

  const updated = await db.payment.findUnique({ where: { id: payment.id } })
  return { ok: true, status: 200, payment: updated }
}

/**
 * Admin refunds a held escrow payment through Flutterwave. Uses REFUNDING as
 * an intermediate claim so double-clicks/retries cannot issue two refunds.
 */
export async function refundEscrowPayment(input: {
  paymentId: string
  adminEmail: string
}): Promise<AdminPaymentActionResult> {
  const payment = await db.payment.findUnique({ where: { id: input.paymentId } })
  if (!payment) return { ok: false, status: 404, error: 'Payment not found' }
  if (payment.status !== 'HELD') {
    return {
      ok: false,
      status: 409,
      error:
        payment.status === 'REFUNDING'
          ? 'A refund is already pending confirmation for this payment.'
          : 'Only payments held in escrow can be refunded.',
    }
  }
  if (!payment.providerTransactionId) {
    return { ok: false, status: 400, error: 'Missing Flutterwave transaction id for this payment.' }
  }

  const config = getFlutterwaveConfig()
  if (!config) {
    return { ok: false, status: 503, error: 'Online payment is not configured yet.' }
  }
  if (!(await isFlutterwaveEnabled().catch(() => true))) {
    return {
      ok: false,
      status: 503,
      error: 'Flutterwave payments are currently disabled. Re-enable them in Star Power → API Management to issue refunds.',
    }
  }

  const claimed = await db.payment.updateMany({
    where: { id: payment.id, status: 'HELD' },
    data: { status: 'REFUNDING', failureReason: null },
  })
  if (claimed.count === 0) {
    return { ok: false, status: 409, error: 'Payment status changed. Refresh and try again.' }
  }

  try {
    const refund = await refundTransaction(
      config,
      payment.providerTransactionId,
      payment.amountNaira,
      `Mapstar escrow refund ${payment.reference}`
    )

    let refundApplied = false
    await db.$transaction(async (tx) => {
      const updated = await tx.payment.updateMany({
        where: { id: payment.id, status: 'REFUNDING' },
        data: {
          status: 'REFUNDED',
          refundedAt: new Date(),
          refundedBy: input.adminEmail,
          providerRefundId: refund.providerRefundId,
          failureReason: null,
        },
      })
      if (updated.count > 0) {
        refundApplied = true
        await tx.deal.updateMany({
          where: { id: payment.dealId, status: { not: 'CANCELLED' } },
          data: { status: 'CANCELLED', cancelledAt: new Date() },
        })
      }
    })

    if (refundApplied) {
      try {
        const bd: any = payment.breakdown || {}
        const sellerId = await db.deal
          .findUnique({ where: { id: payment.dealId }, select: { sellerId: true } })
          .then((d) => d?.sellerId || null)
          .catch(() => null)
        await postJournal({
          reference: `REFUND_${payment.reference}`,
          dealId: payment.dealId,
          paymentId: payment.id,
          externalRef: refund.providerRefundId,
          memo: 'Escrow refund reversal',
          createdBy: input.adminEmail,
          lines: [
            {
              account: LEDGER_ACCOUNTS.PENDING_SELLER,
              ownerUserId: sellerId,
              debitNaira: Number(bd.totalLandlordReceives) || 0,
            },
            {
              account: LEDGER_ACCOUNTS.COMMISSION_REVENUE,
              debitNaira:
                (Number(bd.successFee) || 0) +
                (Number(bd.memberServiceFee) || 0) +
                (Number(bd.agreementFee) || 0) +
                (Number(bd.mapstarTransactionFee) || 0),
            },
            {
              account: LEDGER_ACCOUNTS.REFUND_LIABILITIES,
              debitNaira: (Number(bd.cautionFee) || 0) + (Number(bd.stampDuty) || 0),
            },
            {
              account: LEDGER_ACCOUNTS.PROCESSING_FEES,
              debitNaira: Number(bd.providerProcessingFee) || 0,
            },
            { account: LEDGER_ACCOUNTS.FLW_COLLECTION, creditNaira: payment.amountNaira },
          ],
        })
        const advAgg = await db.sellerPayout
          .aggregate({
            where: {
              paymentId: payment.id,
              kind: 'SPEEDUP',
              status: { notIn: ['FAILED', 'REVERSED'] },
            },
            _sum: { totalDebitNaira: true },
          })
          .catch(() => null)
        if ((Number((advAgg as any)?._sum?.totalDebitNaira) || 0) > 0) {
          await createReconciliationAlert({
            type: 'REFUND_AFTER_SPEEDUP',
            reference: payment.reference,
            amountNaira: payment.amountNaira,
            reason:
              'Escrow refunded after a Speed Up advance was taken against this payment; the advance already satisfied the entitlement — review manually, do not auto-recover from the seller.',
          })
        }
      } catch (err: any) {
        console.error('[FINANCE] refund reversal post failed:', err?.message || err)
      }
    }

    const updated = await db.payment.findUnique({ where: { id: payment.id } })
    return { ok: true, status: 200, payment: updated }
  } catch (err) {
    if (err instanceof FlutterwaveError && !err.transient) {
      await db.payment
        .updateMany({
          where: { id: payment.id, status: 'REFUNDING' },
          data: {
            status: 'HELD',
            failureReason: 'Flutterwave rejected the refund. Payment remains held in escrow.',
          },
        })
        .catch(() => {})
      safeFluentLog('refund rejected', err)
      return {
        ok: false,
        status: 502,
        error: 'Flutterwave rejected the refund. The payment is still held in escrow.',
      }
    }

    // Network/timeout/5xx: the refund may have been accepted. Keep REFUNDING
    // so an admin does not trigger a second refund; reconcile in dashboard.
    await db.payment
      .updateMany({
        where: { id: payment.id, status: 'REFUNDING' },
        data: {
          failureReason:
            'Refund status unknown. Check the Flutterwave dashboard before retrying.',
        },
      })
      .catch(() => {})
    safeFluentLog('refund uncertain', err)
    return {
      ok: false,
      status: 502,
      error: 'Refund could not be confirmed. Check the Flutterwave dashboard before retrying.',
    }
  }
}

/** Admin-triggered authoritative re-verification for a pending payment. */
export async function verifyPendingPayment(input: {
  paymentId: string
}): Promise<AdminPaymentActionResult> {
  const payment = await db.payment.findUnique({ where: { id: input.paymentId } })
  if (!payment) return { ok: false, status: 404, error: 'Payment not found' }
  if (payment.status !== 'PENDING') {
    return { ok: false, status: 409, error: 'Only pending payments can be re-verified.' }
  }
  try {
    const result = await reconcilePaymentByReference({ reference: payment.reference })
    return {
      ok: true,
      status: 200,
      payment: result.payment,
      message:
        result.status === 'held'
          ? 'Payment verified and now held in escrow.'
          : result.status === 'failed'
            ? 'Flutterwave reports this payment was not successful.'
            : result.status === 'mismatch'
              ? 'Payment mismatch detected and flagged for review.'
              : 'Payment is still pending at Flutterwave.',
    }
  } catch (err) {
    safeFluentLog('verify pending', err)
    return { ok: false, status: 502, error: 'Could not verify payment with Flutterwave. Please try again.' }
  }
}
