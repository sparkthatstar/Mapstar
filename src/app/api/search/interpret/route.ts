import { NextRequest, NextResponse } from 'next/server'
import { checkRateLimit } from '@/lib/rate-limit'
import { interpretSearchQuery } from '@/lib/smart-search/model'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  const limit = await checkRateLimit(req, {
    prefix: 'smart-search-interpret',
    maxAttempts: 120,
    windowMs: 60 * 1000,
  })
  if (!limit.allowed) {
    return NextResponse.json(
      { ok: false, error: 'Too many search requests. Please wait a moment.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
    )
  }

  try {
    const body = await req.json().catch(() => ({}))
    const query = typeof body.query === 'string' ? body.query.trim() : ''

    if (!query || query.length < 2) {
      return NextResponse.json(
        { ok: false, error: 'Please enter at least 2 characters to search.' },
        { status: 400 }
      )
    }

    const interpretation = interpretSearchQuery(query)
    return NextResponse.json({ ok: true, interpretation })
  } catch (err: any) {
    console.error('POST /api/search/interpret error:', err)
    return NextResponse.json(
      { ok: false, error: 'Unable to interpret search query right now.' },
      { status: 500 }
    )
  }
}
