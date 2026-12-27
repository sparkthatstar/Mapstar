import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getUserSession } from '@/lib/user-auth'
import { checkRateLimit } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

const DEAL_NEXT_STATUSES = new Set(['INSPECTION_SCHEDULED', 'INSPECTION_COMPLETED', 'DEAL_COMPLETED'])

/**
 * GET /api/deals
 * Returns deals where the signed-in user is buyer or seller.
 */
export async function GET(req: NextRequest) {
  const user = await getUserSession().catch(() => null)
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
  }

  const limit = await checkRateLimit(req, {
    prefix: 'deals-get',
    maxAttempts: 120,
    windowMs: 60 * 1000,
    identifier: user.id,
  })
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many requests. Please wait a moment.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
    )
  }

  try {
    const deals = await db.deal.findMany({
      where: {
        OR: [{ buyerId: user.id }, { sellerId: user.id }],
      },
      include: {
        listing: {
          select: {
            id: true,
            category: true,
            annualRent: true,
            cautionFee: true,
            details: true,
            property: { select: { title: true, city: true, area: true } },
          },
        },
        buyer: { select: { id: true, fullName: true, email: true } },
        seller: { select: { id: true, fullName: true, email: true } },
        reviews: { select: { id: true, authorId: true, revieweeId: true, rating: true } },
        payments: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            reference: true,
            provider: true,
            amountNaira: true,
            currency: true,
            status: true,
            breakdown: true,
            providerRef: true,
            paidAt: true,
            releasedAt: true,
            refundedAt: true,
            failureReason: true,
            createdAt: true,
            updatedAt: true,
          },
        },
      },
      orderBy: { updatedAt: 'desc' },
    })

    return NextResponse.json({ ok: true, deals })
  } catch (err: any) {
    console.error('GET /api/deals error:', err)
    return NextResponse.json({ error: 'Failed to load deals' }, { status: 500 })
  }
}

/**
 * POST /api/deals
 * Body:
 *  - action: 'CREATE' | 'ADVANCE' | 'CANCEL'
 *  - listingId (for CREATE)
 *  - dealId, nextStatus (for ADVANCE)
 */
export async function POST(req: NextRequest) {
  const user = await getUserSession().catch(() => null)
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
  }

  const limit = await checkRateLimit(req, {
    prefix: 'deals-post',
    maxAttempts: 60,
    windowMs: 60 * 1000,
    identifier: user.id,
  })
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many requests. Please wait a moment.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
    )
  }

  try {
    const body = await req.json().catch(() => ({}))
    const action = typeof body?.action === 'string' ? body.action : 'CREATE'
    if (!['CREATE', 'ADVANCE', 'CANCEL'].includes(action)) {
      return NextResponse.json({ error: 'Invalid action' }, { status: 400 })
    }

    if (action === 'CREATE') {
      const listingId = typeof body.listingId === 'string' ? body.listingId.trim().slice(0, 100) : ''
      if (!listingId) {
        return NextResponse.json({ error: 'listingId is required' }, { status: 400 })
      }

      let requestedPrice: number | null = null
      if (body.agreedPrice !== undefined && body.agreedPrice !== null && body.agreedPrice !== '') {
        requestedPrice = Number(body.agreedPrice)
        if (!Number.isFinite(requestedPrice) || requestedPrice <= 0 || requestedPrice > 1e15) {
          return NextResponse.json({ error: 'agreedPrice must be a positive number' }, { status: 400 })
        }
      }

      // Explicit select (not bare findUnique): a bare query selects every
      // scalar column, so a not-yet-migrated column (e.g. lastRenewedAt)
      // would fail the whole deal creation with P2022.
      const listing = await db.listing.findUnique({
        where: { id: listingId },
        select: {
          id: true,
          category: true,
          annualRent: true,
          status: true,
          sellerId: true,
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
        return NextResponse.json({ error: 'This listing is no longer available.' }, { status: 400 })
      }

      const sellerId =
        listing.sellerId ||
        listing.property?.agent?.userId ||
        listing.property?.landlord?.userId

      if (!sellerId) {
        return NextResponse.json({ error: 'Listing seller could not be resolved' }, { status: 400 })
      }

      if (sellerId === user.id) {
        return NextResponse.json({ error: 'You cannot initiate a deal on your own listing' }, { status: 400 })
      }

      const existingActive = await db.deal.findFirst({
        where: {
          listingId,
          buyerId: user.id,
          status: { in: ['INITIATED', 'INSPECTION_SCHEDULED', 'INSPECTION_COMPLETED'] },
        },
      })

      if (existingActive) {
        return NextResponse.json({ ok: true, deal: existingActive, existing: true })
      }

      const agreedPrice = requestedPrice !== null ? requestedPrice : Number(listing.annualRent)
      if (!Number.isFinite(agreedPrice) || agreedPrice <= 0) {
        return NextResponse.json({ error: 'Listing does not have a valid price' }, { status: 400 })
      }

      const deal = await db.deal.create({
        data: {
          listingId,
          category: listing.category,
          buyerId: user.id,
          sellerId,
          agreedPrice,
          status: 'INITIATED',
        },
      })

      return NextResponse.json({ ok: true, deal }, { status: 201 })
    }

    // ADVANCE or CANCEL an existing deal
    const dealId = typeof body.dealId === 'string' ? body.dealId.trim().slice(0, 100) : ''
    if (!dealId) {
      return NextResponse.json({ error: 'dealId is required' }, { status: 400 })
    }

    const deal = await db.deal.findUnique({ where: { id: dealId } })
    if (!deal) {
      return NextResponse.json({ error: 'Deal not found' }, { status: 404 })
    }

    const isParticipant = deal.buyerId === user.id || deal.sellerId === user.id
    if (!isParticipant && user.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Forbidden: Only deal participants can update this deal' }, { status: 403 })
    }

    if (action === 'RECORD_BANK_TRANSFER') {
      if (deal.buyerId !== user.id && deal.sellerId !== user.id && user.role !== 'ADMIN') {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
      }
      if (deal.status === 'CANCELLED') {
        return NextResponse.json({ error: 'Cancelled deals cannot be updated.' }, { status: 400 })
      }
      const updated = await db.deal.update({
        where: { id: dealId },
        data: {
          paymentMethod: 'BANK_TRANSFER',
          paidAt: new Date(),
          status: 'INSPECTION_COMPLETED',
        },
      })
      return NextResponse.json({
        ok: true,
        deal: updated,
        message: 'Bank transfer recorded. Note: Mapstar can neither account for nor verify this purchase.',
      })
    }

    if (action === 'CANCEL') {
      if (deal.status === 'DEAL_COMPLETED') {
        return NextResponse.json({ error: 'Completed deals cannot be cancelled' }, { status: 400 })
      }
      const updated = await db.deal.update({
        where: { id: dealId },
        data: { status: 'CANCELLED', cancelledAt: new Date() },
      })
      return NextResponse.json({ ok: true, deal: updated })
    }

    const nextStatus = typeof body.nextStatus === 'string' ? body.nextStatus : ''
    if (!DEAL_NEXT_STATUSES.has(nextStatus)) {
      return NextResponse.json({ error: 'Invalid nextStatus' }, { status: 400 })
    }

    const allowedTransitions: Record<string, string[]> = {
      INITIATED: ['INSPECTION_SCHEDULED', 'INSPECTION_COMPLETED', 'DEAL_COMPLETED'],
      INSPECTION_SCHEDULED: ['INSPECTION_COMPLETED', 'DEAL_COMPLETED'],
      INSPECTION_COMPLETED: ['DEAL_COMPLETED'],
    }

    if (!allowedTransitions[deal.status]?.includes(nextStatus)) {
      return NextResponse.json(
        { error: `Invalid deal transition from ${deal.status} to ${nextStatus}` },
        { status: 400 }
      )
    }

    if (nextStatus === 'DEAL_COMPLETED') {
      if (!deal.paidAt) {
        return NextResponse.json(
          { error: 'A transaction must occur before the deal can be finalised.' },
          { status: 400 }
        )
      }
      if (deal.buyerId !== user.id && deal.sellerId !== user.id && user.role !== 'ADMIN') {
        return NextResponse.json(
          { error: 'Only deal participants (or an administrator) can finalise this deal.' },
          { status: 403 }
        )
      }
    }

    const updated = await db.deal.update({
      where: { id: dealId },
      data: {
        status: nextStatus,
        completedAt: nextStatus === 'DEAL_COMPLETED' ? new Date() : undefined,
      },
    })

    if (nextStatus === 'DEAL_COMPLETED') {
      await db.reputationProfile.upsert({
        where: { userId_category: { userId: deal.sellerId, category: deal.category } },
        update: { completedDealsCount: { increment: 1 } },
        create: {
          userId: deal.sellerId,
          category: deal.category,
          completedDealsCount: 1,
          tier: 'NEW',
        },
      })
    }

    return NextResponse.json({ ok: true, deal: updated })
  } catch (err: any) {
    console.error('POST /api/deals error:', err)
    return NextResponse.json({ error: 'Failed to process deal' }, { status: 500 })
  }
}
