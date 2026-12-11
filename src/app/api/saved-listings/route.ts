import { NextRequest, NextResponse } from 'next/server'
import { getUserSession } from '@/lib/user-auth'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'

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
export async function GET() {
  try {
    const user = await getUserSession()
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Authentication required' }, { status: 401 })
    }

    const saved = await db.savedListing.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'asc' },
      select: { listingId: true },
    })

    return NextResponse.json({ ok: true, listingIds: saved.map((s) => s.listingId) })
  } catch (error: any) {
    console.error('GET /api/saved-listings error:', error)
    return NextResponse.json({ ok: false, error: error?.message || 'Failed to load saved listings' }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getUserSession()
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Authentication required' }, { status: 401 })
    }

    const { listingId } = await req.json().catch(() => ({} as any))
    if (!listingId || typeof listingId !== 'string') {
      return NextResponse.json({ ok: false, error: 'listingId is required' }, { status: 400 })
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
    return NextResponse.json({ ok: false, error: error?.message || 'Failed to save listing' }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const user = await getUserSession()
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Authentication required' }, { status: 401 })
    }

    const listingId =
      req.nextUrl.searchParams.get('listingId') ||
      ((await req.json().catch(() => ({} as any)))?.listingId as string | undefined)

    if (listingId) {
      await db.savedListing.deleteMany({ where: { userId: user.id, listingId } })
    } else {
      await db.savedListing.deleteMany({ where: { userId: user.id } })
    }

    return NextResponse.json({ ok: true })
  } catch (error: any) {
    console.error('DELETE /api/saved-listings error:', error)
    return NextResponse.json({ ok: false, error: error?.message || 'Failed to remove saved listing' }, { status: 500 })
  }
}
