import { NextRequest, NextResponse } from 'next/server'
import { getFeeConfig, updateFeeConfig, DEFAULT_FEES, FeeConfig } from '@/lib/fees'
import { getApiSettings } from '@/lib/api-settings'
import { getAdminSession } from '@/lib/admin-auth'
import { checkRateLimit } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

/**
 * GET /api/fees — public; returns the current fee configuration.
 */
export async function GET() {
  const config = await getFeeConfig()
  const settings = await getApiSettings().catch(() => null)
  return NextResponse.json({
    config,
    providerFeeRates: settings?.providerFeeRates ?? {},
    mapstarFeeRates: settings?.mapstarFeeRates ?? {},
  })
}

/**
 * PATCH /api/fees — admin-only; updates fee configuration.
 * Requires a valid admin session cookie.
 */
export async function PATCH(req: NextRequest) {
  const session = await getAdminSession()
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized — admin session required' }, { status: 401 })
  }

  try {
    const limit = await checkRateLimit(req, {
      prefix: 'fees-patch',
      maxAttempts: 30,
      windowMs: 60 * 1000,
      identifier: session.email,
    })
    if (!limit.allowed) {
      return NextResponse.json(
        { error: 'Too many requests. Please wait a moment.' },
        { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
      )
    }

    const body = await req.json().catch(() => ({}))
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
    }

    const percentFields: Array<keyof FeeConfig> = ['successFeePercent', 'stampDutyPercent', 'fairPriceTolerancePercent']
    const nairaFields: Array<keyof FeeConfig> = [
      'memberServiceFeeNaira',
      'agreementFeeNaira',
      'featuredBoost7DayNaira',
      'featuredBoost14DayNaira',
      'verifiedAgentAnnualNaira',
      'referralBountyNaira',
    ]
    const countFields: Array<keyof FeeConfig> = ['firstTimeLandlordListingCap']
    const patch: Partial<FeeConfig> = {}

    for (const key of percentFields) {
      if (body[key] === undefined) continue
      const value = Number(body[key])
      if (typeof body[key] !== 'number' || !Number.isFinite(value) || value < 0 || value > 100) {
        return NextResponse.json({ error: `Invalid ${String(key)}` }, { status: 400 })
      }
      ;(patch as any)[key] = value
    }
    for (const key of nairaFields) {
      if (body[key] === undefined) continue
      const value = Number(body[key])
      if (typeof body[key] !== 'number' || !Number.isFinite(value) || value < 0 || value > 1e12) {
        return NextResponse.json({ error: `Invalid ${String(key)}` }, { status: 400 })
      }
      ;(patch as any)[key] = value
    }
    for (const key of countFields) {
      if (body[key] === undefined) continue
      const value = Number(body[key])
      if (typeof body[key] !== 'number' || !Number.isInteger(value) || value < 0 || value > 100000) {
        return NextResponse.json({ error: `Invalid ${String(key)}` }, { status: 400 })
      }
      ;(patch as any)[key] = value
    }
    if (body.firstAgreementFreePerLandlord !== undefined) {
      if (typeof body.firstAgreementFreePerLandlord !== 'boolean') {
        return NextResponse.json({ error: 'Invalid firstAgreementFreePerLandlord' }, { status: 400 })
      }
      patch.firstAgreementFreePerLandlord = body.firstAgreementFreePerLandlord
    }
    if (typeof body.starCreditsPerNaira === 'number' && Number.isFinite(body.starCreditsPerNaira) && body.starCreditsPerNaira >= 0) {
      patch.starCreditsPerNaira = body.starCreditsPerNaira
    }
    if (typeof body.starCreditsPerPremiumListing === 'number' && Number.isFinite(body.starCreditsPerPremiumListing) && body.starCreditsPerPremiumListing >= 1) {
      patch.starCreditsPerPremiumListing = Math.round(body.starCreditsPerPremiumListing)
    }

    if (patch.successFeePercent !== undefined && (patch.successFeePercent < 0 || patch.successFeePercent > 20)) {
      return NextResponse.json({ error: 'successFeePercent must be 0–20' }, { status: 400 })
    }
    if (patch.stampDutyPercent !== undefined && (patch.stampDutyPercent < 0 || patch.stampDutyPercent > 5)) {
      return NextResponse.json({ error: 'stampDutyPercent must be 0–5' }, { status: 400 })
    }

    if (Object.keys(patch).length === 0) {
      return NextResponse.json({ error: 'No valid fee fields provided' }, { status: 400 })
    }

    const updated = await updateFeeConfig(patch, session.email)
    return NextResponse.json({ config: updated, updatedBy: session.email })
  } catch (err: any) {
    console.error('PATCH /api/fees error:', err)
    return NextResponse.json({ error: 'Failed to update fee configuration' }, { status: 500 })
  }
}
