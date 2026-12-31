import { NextRequest, NextResponse } from 'next/server'
import { checkRateLimit } from '@/lib/rate-limit'
import { getFlutterwaveConfig, listNigeriaBanks } from '@/lib/payments/flutterwave'

export const dynamic = 'force-dynamic'

const FALLBACK_BANKS = [
  { code: '044', name: 'Access Bank' },
  { code: '058', name: 'Guaranty Trust Bank' },
  { code: '057', name: 'Zenith Bank' },
  { code: '011', name: 'First Bank' },
  { code: '033', name: 'United Bank for Africa' },
  { code: '070', name: 'Fidelity Bank' },
  { code: '032', name: 'Union Bank' },
  { code: '072', name: 'Sterling Bank' },
  { code: '035', name: 'Wema Bank' },
  { code: '076', name: 'Polaris Bank' },
  { code: '221', name: 'Stanbic IBTC' },
  { code: '082', name: 'Keystone Bank' },
  { code: '999992', name: 'OPay' },
  { code: '999991', name: 'PalmPay' },
  { code: '090267', name: 'Kuda' },
  { code: '090405', name: 'Moniepoint' },
]

let cached: { at: number; banks: Array<{ code: string; name: string }> } | null = null
const CACHE_TTL_MS = 60 * 60 * 1000

export async function GET(req: NextRequest) {
  const limit = await checkRateLimit(req, {
    prefix: 'finance-banks',
    maxAttempts: 60,
    windowMs: 60 * 1000,
  })
  if (!limit.allowed) {
    return NextResponse.json({ error: 'Too many requests. Please wait a moment.' }, { status: 429 })
  }

  if (!cached || Date.now() - cached.at > CACHE_TTL_MS) {
    let banks = FALLBACK_BANKS
    const config = getFlutterwaveConfig()
    if (config) {
      try {
        const live = await listNigeriaBanks(config)
        if (live.length > 0) banks = live
      } catch {}
    }
    cached = { at: Date.now(), banks }
  }

  return NextResponse.json(
    { ok: true, banks: cached.banks },
    { headers: { 'Cache-Control': 'public, max-age=3600' } }
  )
}
