import type { FeeConfig } from '@/lib/fees'

/**
 * Server-authoritative tenancy escrow fee breakdown.
 *
 * Matches the total shown on the listing detail screen:
 *   annual rent + caution fee + stamp duty + member service fee + agreement fee
 *
 * The success fee is Mapstar's commission deducted from what the landlord
 * receives; it is not added on top of the member total.
 */
export interface TenancyBreakdown {
  annualRent: number
  cautionFee: number
  stampDuty: number
  memberServiceFee: number
  agreementFee: number
  successFee: number
  totalMemberPays: number
  totalLandlordReceives: number
  currency: 'NGN'
  /** Snapshot of the configured provider processing-fee rate (admin-set). */
  providerId?: string
  providerFeePercent?: number
  providerFeeFixedNaira?: number
  providerFeeCapNaira?: number
  /** Expected provider fee on this transaction, grossed up onto the
   *  payer's charge (the provider deducts it from settlement). */
  providerProcessingFee?: number
  /** Snapshot of Mapstar's own per-provider transaction fee rate. */
  mapstarFeePercent?: number
  mapstarFeeFixedNaira?: number
  mapstarFeeCapNaira?: number
  /** Mapstar's own fee collected from the payer on this transaction. */
  mapstarTransactionFee?: number
}

const MAX_AMOUNT_NAIRA = 1_000_000_000_000

function requireWholeNaira(value: unknown, label: string): number {
  const num = Number(value)
  if (!Number.isFinite(num) || !Number.isInteger(num) || num < 0 || num > MAX_AMOUNT_NAIRA) {
    throw new Error(`Invalid ${label}`)
  }
  return num
}

function requireNonNegativeRate(value: unknown, label: string): number {
  const num = Number(value)
  if (!Number.isFinite(num) || num < 0 || num > 100) {
    throw new Error(`Invalid ${label}`)
  }
  return num
}

export function computeTenancyBreakdown(input: {
  annualRent: number
  cautionFee: number
  config: FeeConfig
}): TenancyBreakdown {
  const annualRent = requireWholeNaira(input.annualRent, 'annual rent')
  const cautionFee = requireWholeNaira(input.cautionFee || 0, 'caution fee')
  const successFeePercent = requireNonNegativeRate(input.config.successFeePercent, 'success fee percent')
  const stampDutyPercent = requireNonNegativeRate(input.config.stampDutyPercent, 'stamp duty percent')
  const memberServiceFee = requireWholeNaira(input.config.memberServiceFeeNaira, 'member service fee')
  const agreementFee = requireWholeNaira(input.config.agreementFeeNaira, 'agreement fee')

  if (annualRent <= 0) {
    throw new Error('Listing does not have a valid annual rent')
  }

  const successFee = Math.round((annualRent * successFeePercent) / 100)
  const stampDuty = Math.round((annualRent * stampDutyPercent) / 100)
  const totalMemberPays = annualRent + cautionFee + stampDuty + memberServiceFee + agreementFee
  const totalLandlordReceives = annualRent - successFee

  if (
    !Number.isSafeInteger(totalMemberPays) ||
    totalMemberPays <= 0 ||
    totalMemberPays > MAX_AMOUNT_NAIRA
  ) {
    throw new Error('Tenancy total is out of range')
  }

  return {
    annualRent,
    cautionFee,
    stampDuty,
    memberServiceFee,
    agreementFee,
    successFee,
    totalMemberPays,
    totalLandlordReceives,
    currency: 'NGN',
  }
}
