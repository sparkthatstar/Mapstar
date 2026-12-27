import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getUserSession } from '@/lib/user-auth'
import { checkRateLimit } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

/**
 * POST /api/listings/renew
 * Body: { listingId?: string, all?: boolean }
 * Confirms that an agent/seller's active listing(s) are still available,
 * updating `lastRenewedAt` to improve visibility.
 */
export async function POST(req: NextRequest) {
  const user = await getUserSession().catch(() => null)
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
  }

  const limit = await checkRateLimit(req, {
    prefix: 'listings-renew',
    maxAttempts: 60,
    windowMs: 60 * 1000,
    identifier: user.id,
  })
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many renewal requests. Please wait a moment.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
    )
  }

  try {
    const body = await req.json().catch(() => ({}))
    const listingId = typeof body?.listingId === 'string' ? body.listingId.trim() : ''
    const renewAll = Boolean(body?.all)

    if (!listingId && !renewAll) {
      return NextResponse.json(
        { error: 'Specify listingId or all: true' },
        { status: 400 }
      )
    }

    const now = new Date()

    if (renewAll) {
      const result = await db.listing.updateMany({
        where: {
          status: { not: 'DELISTED' },
          OR: [
            { sellerId: user.id },
            { property: { agent: { userId: user.id } } },
            { property: { landlord: { userId: user.id } } },
          ],
        },
        data: {
          lastRenewedAt: now,
        },
      })

      return NextResponse.json({
        ok: true,
        renewedCount: result.count,
        lastRenewedAt: now.toISOString(),
        message:
          result.count > 0
            ? `Renewed ${result.count} listing${result.count === 1 ? '' : 's'}! Availability confirmed and visibility boosted.`
            : 'No active listings found to renew.',
      })
    }

    const listing = await db.listing.findUnique({
      where: { id: listingId },
      include: {
        property: {
          select: {
            agent: { select: { userId: true } },
            landlord: { select: { userId: true } },
          },
        },
      },
    })

    if (!listing) {
      return NextResponse.json({ error: 'Listing not found' }, { status: 404 })
    }

    if (listing.status === 'DELISTED') {
      return NextResponse.json({ error: 'Delisted listings cannot be renewed.' }, { status: 400 })
    }

    const isOwner =
      listing.sellerId === user.id ||
      listing.property?.agent?.userId === user.id ||
      listing.property?.landlord?.userId === user.id

    if (!isOwner && user.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    await db.listing.update({
      where: { id: listing.id },
      data: { lastRenewedAt: now },
    })

    return NextResponse.json({
      ok: true,
      renewedCount: 1,
      listingId: listing.id,
      lastRenewedAt: now.toISOString(),
      message: 'Listing renewed! Availability confirmed and visibility boosted.',
    })
  } catch (err: any) {
    console.error('POST /api/listings/renew error:', err)
    return NextResponse.json({ error: 'Failed to renew listing' }, { status: 500 })
  }
}
