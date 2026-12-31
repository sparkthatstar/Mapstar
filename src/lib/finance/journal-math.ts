/**
 * Pure double-entry journal math for Mapstar's financial ledger.
 * No DB imports — safe to unit-test in isolation (scripts/test-finance-ledger.mjs).
 *
 * Conventions:
 * - All amounts are whole naira integers.
 * - Every journal must balance: sum(debits) === sum(credits).
 * - Balances are derived signed sums (debit - credit). Asset accounts
 *   (Flutterwave balances, advances receivable) are debit-negative-normal;
 *   liability/revenue accounts are credit-normal (net shown as
 *   credit - debit in summaries).
 */

export const LEDGER_ACCOUNTS = {
  FLW_COLLECTION: 'flutterwave_collection',
  FLW_PAYOUT: 'flutterwave_payout_balance',
  PENDING_SELLER: 'pending_seller_payables',
  AVAILABLE_SELLER: 'available_seller_payables',
  COMMISSION_REVENUE: 'mapstar_commission_revenue',
  WITHDRAWAL_FEES: 'seller_withdrawal_fees',
  PROCESSING_FEES: 'flutterwave_processing_fees',
  PAYOUT_CLEARING: 'payout_clearing',
  SELLER_ADVANCES: 'seller_advances',
  REFUND_LIABILITIES: 'refund_dispute_liabilities',
} as const

export type LedgerAccountName =
  (typeof LEDGER_ACCOUNTS)[keyof typeof LEDGER_ACCOUNTS]

export interface JournalLineInput {
  account: string
  ownerUserId?: string | null
  debitNaira?: number
  creditNaira?: number
}

export interface JournalLine {
  account: string
  ownerUserId: string | null
  debitNaira: number
  creditNaira: number
}

export function normalizeLines(lines: JournalLineInput[]): JournalLine[] {
  return lines
    .map((l) => ({
      account: String(l.account || '').trim(),
      ownerUserId: l.ownerUserId || null,
      debitNaira: Math.round(Number(l.debitNaira) || 0),
      creditNaira: Math.round(Number(l.creditNaira) || 0),
    }))
    .filter((l) => l.account && (l.debitNaira > 0 || l.creditNaira > 0))
}

/** Throws unless every line is one-sided and the journal balances. */
export function validateBalanced(lines: JournalLineInput[]): JournalLine[] {
  const normalized = normalizeLines(lines)
  if (normalized.length === 0) throw new Error('Journal has no lines')
  let debits = 0
  let credits = 0
  for (const l of normalized) {
    if (l.debitNaira < 0 || l.creditNaira < 0) {
      throw new Error(`Journal line for ${l.account} has a negative amount`)
    }
    if (l.debitNaira > 0 && l.creditNaira > 0) {
      throw new Error(`Journal line for ${l.account} has both debit and credit`)
    }
    debits += l.debitNaira
    credits += l.creditNaira
  }
  if (debits !== credits) {
    throw new Error(`Journal does not balance: debits ${debits} != credits ${credits}`)
  }
  if (!Number.isSafeInteger(debits) || debits <= 0) {
    throw new Error('Journal total is out of range')
  }
  return normalized
}

export interface AccountBalance {
  debit: number
  credit: number
  /** debit - credit */
  netDebit: number
}

export function summarizeLines(
  lines: Array<{ account: string; debitNaira: number; creditNaira: number }>
): Map<string, AccountBalance> {
  const out = new Map<string, AccountBalance>()
  for (const l of lines) {
    const cur = out.get(l.account) || { debit: 0, credit: 0, netDebit: 0 }
    cur.debit += Number(l.debitNaira) || 0
    cur.credit += Number(l.creditNaira) || 0
    cur.netDebit = cur.debit - cur.credit
    out.set(l.account, cur)
  }
  return out
}

/** Provider/Mapstar fee for an amount from a {percent, fixedNaira, capNaira} rate. */
export function computeFeeFromRate(
  rate: { percent?: number; fixedNaira?: number; capNaira?: number } | undefined | null,
  amountNaira: number
): number {
  if (!rate || !Number.isFinite(amountNaira) || amountNaira <= 0) return 0
  const percent = Number(rate.percent) || 0
  const fixed = Math.max(0, Math.round(Number(rate.fixedNaira) || 0))
  const cap = Math.max(0, Math.round(Number(rate.capNaira) || 0))
  let fee = Math.round((amountNaira * percent) / 100) + fixed
  if (cap > 0) fee = Math.min(fee, cap)
  return Math.max(0, fee)
}
