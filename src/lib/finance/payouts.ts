import { db } from '@/lib/db'
import {
  getFlutterwaveConfig,
  getFlutterwaveBalances,
  getTransferFee,
  initiateBankTransfer,
  FlutterwaveError,
} from '@/lib/payments/flutterwave'
import {
  postPayoutReserveJournal,
  postPayoutSuccessJournal,
  postPayoutFailureJournal,
  postPayoutReversalJournal,
  postSpeedupSatisfyJournal,
  createReconciliationAlert,
} from './ledger'

export type PayoutStatus =
  | 'REQUESTED'
  | 'FEE_QUOTED'
  | 'APPROVED'
  | 'PROCESSING'
  | 'SUCCESSFUL'
  | 'FAILED'
  | 'REVERSED'

export type PayoutOutcome = 'SUCCESSFUL' | 'FAILED' | 'REVERSED'

/**
 * Quote the live Flutterwave bank-transfer fee for a net payout amount.
 * Never hardcodes fees: when no Flutterwave key is configured (sandbox
 * without keys), the quote is ₦0 and marked as such.
 */
export async function quotePayoutFee(netAmountNaira: number): Promise<{
  feeNaira: number
  mode: 'live' | 'sandbox'
}> {
  const config = getFlutterwaveConfig()
  if (!config) return { feeNaira: 0, mode: 'sandbox' }
  const fee = await getTransferFee(config, netAmountNaira)
  return { feeNaira: fee, mode: 'live' }
}

/**
 * Initiate the bank transfer for a payout whose funds are already reserved.
 * - Definitive rejection (non-transient FlutterwaveError) → FAILED + restore.
 * - Transient/ambiguous failure → left PROCESSING with the SAME reference;
 *   retry/refresh must reuse it (Flutterwave refuses duplicate references),
 *   never a fresh payout.
 * - No Flutterwave key configured → stays FEE_QUOTED (recorded, not sent).
 */
export async function initiatePayoutTransfer(
  payout: any,
  appOrigin: string
): Promise<{ initiated: boolean; ambiguous?: boolean; failed?: boolean; transfer?: any }> {
  const config = getFlutterwaveConfig()
  if (!config) return { initiated: false }
  try {
    const transfer = await initiateBankTransfer(config, {
      amountNaira: payout.amountNaira,
      accountBank: payout.bankCode,
      accountNumber: payout.accountNumber,
      reference: payout.reference,
      narration:
        payout.kind === 'SPEEDUP'
          ? 'Mapstar Speed Up payout'
          : 'Mapstar seller payout',
      beneficiaryName: payout.accountName || undefined,
      callbackUrl: `${appOrigin}/api/webhooks/flutterwave`,
    })
    await db.sellerPayout
      .update({
        where: { id: payout.id },
        data: {
          status: 'PROCESSING',
          flutterwaveId: transfer.id,
          flutterwaveRef: payout.reference,
        },
      })
      .catch(() => {})
    return { initiated: true, transfer }
  } catch (err: any) {
    const transient =
      err instanceof FlutterwaveError ? err.transient : true
    if (transient) {
      console.error(
        '[FINANCE] Transfer initiation ambiguous (ref=%s); leaving PROCESSING for verification:',
        payout.reference,
        err?.message || err
      )
      await db.sellerPayout
        .update({
          where: { id: payout.id },
          data: { status: 'PROCESSING', flutterwaveRef: payout.reference },
        })
        .catch(() => {})
      return { initiated: false, ambiguous: true }
    }
    const providerMessage =
      (err as any)?.message || 'Flutterwave rejected the transfer'
    const testNote = config.secretKey.startsWith('FLWSECK_TEST-')
      ? ' (test-mode key — real bank transfers need a live FLWSECK key)'
      : /whitelist/i.test(providerMessage)
      ? ' — Flutterwave requires IP whitelisting for transfers: whitelist your server egress IP in Dashboard → Settings → Security → IP Whitelisting. Vercel serverless has no fixed IP: use Vercel Static Egress IPs, or set FLW_TRANSFER_PROXY_URL to the relay in scripts/flutterwave-relay.mjs (whitelist the relay IP).'
      : ''
    console.error(
      '[FINANCE] Transfer initiation definitively rejected (ref=%s):',
      payout.reference,
      providerMessage
    )
    await applyPayoutOutcome(
      payout.id,
      'FAILED',
      `Flutterwave rejected the transfer: ${providerMessage}`
    )
    return { initiated: false, failed: true, errorMessage: `${providerMessage}${testNote}` }
  }
}

/**
 * Pre-flight check: can the Flutterwave payout balance cover this debit?
 * Uses the live NGN available balance. When Flutterwave is unconfigured
 * (sandbox/manual recording) the check passes; when the balance endpoint
 * returns an unexpected shape, initiation remains the authority.
 */
export async function checkFlutterwavePayoutBalance(
  totalDebitNaira: number
): Promise<{ ok: boolean; availableBalance: number | null; configured: boolean }> {
  const config = getFlutterwaveConfig()
  if (!config) return { ok: true, availableBalance: null, configured: false }
  const balances = await getFlutterwaveBalances(config)
  const ngn = balances.find((b) => b.currency === 'NGN')
  const available = ngn?.availableBalance ?? null
  if (available === null) return { ok: true, availableBalance: null, configured: true }
  return { ok: available >= totalDebitNaira, availableBalance: available, configured: true }
}

export async function reservePayoutLedger(payout: any): Promise<void> {
  await postPayoutReserveJournal({
    payoutReference: payout.reference,
    payoutId: payout.id,
    sellerId: payout.userId,
    kind: payout.kind === 'SPEEDUP' ? 'SPEEDUP' : 'WITHDRAW',
    totalDebitNaira: payout.totalDebitNaira,
  }).catch((err) => console.error('[FINANCE] reserve journal failed:', err?.message || err))
}

/**
 * Apply a verified transfer outcome exactly once.
 * Terminal payouts ignore repeats, except SUCCESSFUL → REVERSED which posts
 * reversing journals and restores the seller entitlement.
 */
export async function applyPayoutOutcome(
  payoutIdOrReference: string,
  outcome: PayoutOutcome,
  reason?: string
): Promise<any | null> {
  const payout = await db.sellerPayout
    .findFirst({
      where: {
        OR: [{ id: payoutIdOrReference }, { reference: payoutIdOrReference }],
      },
    })
    .catch(() => null)
  if (!payout) return null

  const terminal = ['SUCCESSFUL', 'FAILED', 'REVERSED'].includes(payout.status)
  if (terminal && !(payout.status === 'SUCCESSFUL' && outcome === 'REVERSED')) {
    return payout
  }

  const kind = payout.kind === 'SPEEDUP' ? 'SPEEDUP' : 'WITHDRAW'

  if (payout.status === 'SUCCESSFUL' && outcome === 'REVERSED') {
    await db.sellerPayout.update({ where: { id: payout.id }, data: { status: 'REVERSED' } })
    await postPayoutReversalJournal({
      payoutReference: payout.reference,
      payoutId: payout.id,
      sellerId: payout.userId,
      kind,
      netNaira: payout.amountNaira,
      feeNaira: payout.feeNaira,
      totalDebitNaira: payout.totalDebitNaira,
    }).catch(() => {})
    if (kind === 'WITHDRAW') {
      await db.wallet
        .updateMany({
          where: { userId: payout.userId, provider: payout.provider },
          data: { balanceNaira: { increment: payout.totalDebitNaira } },
        })
        .catch(() => {})
    } else {
      // Re-open the pending entitlement satisfied by this advance.
      await postJournalReopenAdvance(payout)
    }
    await createReconciliationAlert({
      type: 'PAYOUT_REVERSED',
      reference: payout.reference,
      amountNaira: payout.amountNaira,
      account: payout.provider,
      reason: reason || 'Transfer reversed after success; entitlement restored',
    })
    return db.sellerPayout.findUnique({ where: { id: payout.id } }).catch(() => payout)
  }

  await db.sellerPayout.update({ where: { id: payout.id }, data: { status: outcome } })

  if (outcome === 'SUCCESSFUL') {
    await postPayoutSuccessJournal({
      payoutReference: payout.reference,
      payoutId: payout.id,
      netNaira: payout.amountNaira,
      feeNaira: payout.feeNaira,
    }).catch(() => {})
    if (kind === 'SPEEDUP') {
      await postSpeedupSatisfyJournal({
        payoutReference: payout.reference,
        payoutId: payout.id,
        sellerId: payout.userId,
        dealId: payout.dealId,
        paymentId: payout.paymentId,
        totalDebitNaira: payout.totalDebitNaira,
      }).catch(() => {})
    }
  } else {
    // FAILED / REVERSED from a non-terminal state: restore entitlement.
    if (kind === 'WITHDRAW') {
      await db.wallet
        .updateMany({
          where: { userId: payout.userId, provider: payout.provider },
          data: { balanceNaira: { increment: payout.totalDebitNaira } },
        })
        .catch(() => {})
    }
    await postPayoutFailureJournal({
      payoutReference: payout.reference,
      payoutId: payout.id,
      sellerId: payout.userId,
      kind,
      totalDebitNaira: payout.totalDebitNaira,
      reversed: outcome === 'REVERSED',
    }).catch(() => {})
    await createReconciliationAlert({
      type: outcome === 'FAILED' ? 'PAYOUT_FAILED' : 'PAYOUT_REVERSED',
      reference: payout.reference,
      amountNaira: payout.amountNaira,
      account: payout.provider,
      reason: reason || `Transfer ${outcome.toLowerCase()}; entitlement restored`,
    })
  }

  return db.sellerPayout.findUnique({ where: { id: payout.id } }).catch(() => payout)
}

async function postJournalReopenAdvance(payout: any): Promise<void> {
  const { postJournal, LEDGER_ACCOUNTS } = await import('./ledger')
  await postJournal({
    reference: `PO_REOPEN_${payout.reference}`,
    payoutId: payout.id,
    dealId: payout.dealId,
    paymentId: payout.paymentId,
    memo: 'Reversed Speed Up: pending entitlement reopened',
    lines: [
      {
        account: LEDGER_ACCOUNTS.SELLER_ADVANCES,
        ownerUserId: payout.userId,
        debitNaira: payout.totalDebitNaira,
      },
      {
        account: LEDGER_ACCOUNTS.PENDING_SELLER,
        ownerUserId: payout.userId,
        creditNaira: payout.totalDebitNaira,
      },
    ],
  }).catch(() => {})
}
