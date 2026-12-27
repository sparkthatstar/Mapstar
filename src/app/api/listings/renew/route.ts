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
      const renewWhere: any = {
        status: { not: 'DELISTED' },
        OR: [
          { sellerId: user.id },
          { property: { agent: { userId: user.id } } },
          { property: { landlord: { userId: user.id } } },
        ],
      }
      let renewedCount = 0
      try {
        const result = await db.listing.updateMany({
          where: renewWhere,
          data: { lastRenewedAt: now },
        })
        renewedCount = result.count
        // Dual-write into details JSON (best effort) — see single-renew note.
        try {
          const rows = await db.listing.findMany({
            where: renewWhere,
            select: { id: true, details: true },
          })
          for (const row of rows) {
            const d =
              row.details && typeof row.details === 'object' ? (row.details as any) : {}
            await db.listing.update({
              where: { id: row.id },
              data: { details: { ...d, lastRenewedAt: now.toISOString() } as any },
              select: { id: true },
            })
          }
        } catch {}
      } catch (err: any) {
        // P2022 = lastRenewedAt column not migrated yet (see
        // prisma/sql/integrity_tables.sql). Fall back to storing the
        // renewal timestamp inside the existing details JSON column so
        // renewing keeps working until the migration is run.
        if ((err as any)?.code !== 'P2022') throw err
        const rows = await db.listing.findMany({
          where: renewWhere,
          select: { id: true, details: true },
        })
        for (const row of rows) {
          const d =
            row.details && typeof row.details === 'object' ? (row.details as any) : {}
          await db.listing.update({
            where: { id: row.id },
            data: { details: { ...d, lastRenewedAt: now.toISOString() } as any },
            select: { id: true },
          })
          renewedCount += 1
        }
      }

      return NextResponse.json({
        ok: true,
        renewedCount,
        lastRenewedAt: now.toISOString(),
        message:
          renewedCount > 0
            ? `Renewed ${renewedCount} listing${renewedCount === 1 ? '' : 's'}! Availability confirmed and visibility boosted.`
            : 'No active listings found to renew.',
      })
    }

    // Explicit select (not bare findUnique): avoids requiring every scalar
    // column (e.g. lastRenewedAt) to exist before the migration is run.
    const listing = await db.listing.findUnique({
      where: { id: listingId },
      select: {
        id: true,
        status: true,
        sellerId: true,
        details: true,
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

    try {
      await db.listing.update({
        where: { id: listing.id },
        data: { lastRenewedAt: now },
      })
      // Dual-write into details JSON (best effort): the public catalog
      // query does not select lastRenewedAt, so this keeps the renewed
      // timestamp visible in the UI whether or not the column is migrated.
      try {
        const d0 =
          listing.details && typeof listing.details === 'object'
            ? (listing.details as any)
            : {}
        await db.listing.update({
          where: { id: listing.id },
          data: { details: { ...d0, lastRenewedAt: now.toISOString() } as any },
          select: { id: true },
        })
      } catch {}
    } catch (err: any) {
      // P2022 = lastRenewedAt column not migrated yet (see
      // prisma/sql/integrity_tables.sql). Fall back to the details JSON
      // column so renewing keeps working until the migration is run.
      if ((err as any)?.code !== 'P2022') throw err
      const d =
        listing.details && typeof listing.details === 'object'
          ? (listing.details as any)
          : {}
      await db.listing.update({
        where: { id: listing.id },
        data: { details: { ...d, lastRenewedAt: now.toISOString() } as any },
        select: { id: true },
      })
    }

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
