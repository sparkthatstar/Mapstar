import { NextRequest, NextResponse } from 'next/server'
import { getUserSession } from '@/lib/user-auth'
import { checkRateLimit } from '@/lib/rate-limit'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'

async function limitSaved(
  req: NextRequest,
  prefix: string,
  userId: string,
  maxAttempts: number
): Promise<NextResponse | null> {
  const limit = await checkRateLimit(req, {
    prefix,
    maxAttempts,
    windowMs: 60 * 1000,
    identifier: userId,
  })
  if (!limit.allowed) {
    return NextResponse.json(
      { ok: false, error: 'Too many requests. Please wait a moment.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
    )
  }
  return null
}

const LISTING_ID_RE = /^[A-Za-z0-9_-]{1,100}$/

/**
 * Saved listings (bookmarks) synced to the signed-in user's account.
 *
 * GET    /api/saved-listings            -> { ok, listingIds }
 * POST   /api/saved-listings { listingId } -> save a listing
 * DELETE /api/saved-listings?listingId=... -> remove one (no listingId = clear all)
 *
 * Guests keep saves in localStorage only; signed-in users sync here so their
 * saved listings follow them across devices.
 */
export async function GET(req: NextRequest) {
  try {
    const user = await getUserSession()
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Authentication required' }, { status: 401 })
    }
    const limited = await limitSaved(req, 'saved-listings-get', user.id, 180)
    if (limited) return limited

    const saved = await db.savedListing.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'asc' },
      select: { listingId: true },
    })

    return NextResponse.json({ ok: true, listingIds: saved.map((s) => s.listingId) })
  } catch (error: any) {
    console.error('GET /api/saved-listings error:', error)
    return NextResponse.json({ ok: false, error: 'Failed to load saved listings' }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getUserSession()
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Authentication required' }, { status: 401 })
    }

    const limited = await limitSaved(req, 'saved-listings-post', user.id, 90)
    if (limited) return limited

    const body = await req.json().catch(() => ({} as any))
    const listingId = typeof body?.listingId === 'string' ? body.listingId.trim() : ''
    if (!listingId || !LISTING_ID_RE.test(listingId)) {
      return NextResponse.json({ ok: false, error: 'Valid listingId is required' }, { status: 400 })
    }

    const listing = await db.listing.findUnique({ where: { id: listingId }, select: { id: true } })
    if (!listing) {
      return NextResponse.json({ ok: false, error: 'Listing not found' }, { status: 404 })
    }

    await db.savedListing.upsert({
      where: { userId_listingId: { userId: user.id, listingId } },
      create: { userId: user.id, listingId },
      update: {},
    })

    return NextResponse.json({ ok: true, listingId }, { status: 201 })
  } catch (error: any) {
    console.error('POST /api/saved-listings error:', error)
    return NextResponse.json({ ok: false, error: 'Failed to save listing' }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const user = await getUserSession()
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Authentication required' }, { status: 401 })
    }

    const limited = await limitSaved(req, 'saved-listings-delete', user.id, 90)
    if (limited) return limited

    const rawListingId =
      req.nextUrl.searchParams.get('listingId') ||
      ((await req.json().catch(() => ({} as any)))?.listingId as string | undefined)
    const listingId = typeof rawListingId === 'string' ? rawListingId.trim() : ''
    if (rawListingId && !LISTING_ID_RE.test(listingId)) {
      return NextResponse.json({ ok: false, error: 'Invalid listingId' }, { status: 400 })
    }

    if (listingId) {
      await db.savedListing.deleteMany({ where: { userId: user.id, listingId } })
    } else {
      await db.savedListing.deleteMany({ where: { userId: user.id } })
    }

    return NextResponse.json({ ok: true })
  } catch (error: any) {
    console.error('DELETE /api/saved-listings error:', error)
    return NextResponse.json({ ok: false, error: 'Failed to remove saved listing' }, { status: 500 })
  }
}
