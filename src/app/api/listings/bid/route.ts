import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getUserSession } from '@/lib/user-auth'
import { getAuctionMinimumBid, isAuctionEnded, isVehicleAuction, type VehicleBid } from '@/lib/auction'
import { checkRateLimit } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

/**
 * POST /api/listings/bid
 * Places an atomic bid on a vehicle auction listing.
 */
export async function POST(req: NextRequest) {
  try {
    const user = await getUserSession()
    if (!user) {
      return NextResponse.json(
        { error: 'Please sign in to place a bid on this vehicle.' },
        { status: 401 }
      )
    }

    const limit = await checkRateLimit(req, {
      prefix: 'listing-bid',
      maxAttempts: 30,
      windowMs: 60 * 1000,
      identifier: user.id,
    })
    if (!limit.allowed) {
      return NextResponse.json(
        { error: 'Too many bid attempts. Please wait a moment.' },
        { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
      )
    }

    const dbUser = await db.user.findUnique({
      where: { id: user.id },
      select: { id: true, status: true, fullName: true, email: true },
    })

    if (!dbUser || dbUser.status !== 'ACTIVE') {
      return NextResponse.json({ error: 'Your account is not active.' }, { status: 403 })
    }

    const body = await req.json().catch(() => ({}))
    const listingId = typeof body?.listingId === 'string' ? body.listingId.trim() : ''
    const amount = Math.round(Number(body?.amount))

    if (
      !listingId ||
      listingId.length > 100 ||
      !/^[A-Za-z0-9_-]+$/.test(listingId) ||
      !Number.isFinite(amount) ||
      amount <= 0 ||
      amount > 1e15
    ) {
      return NextResponse.json(
        { error: 'Valid listingId and bid amount are required.' },
        { status: 400 }
      )
    }

    const placeBid = async () => {
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          return await db.$transaction(
            async (tx) => {
      const listing = await tx.listing.findUnique({
        where: { id: listingId },
        select: {
          id: true,
          category: true,
          sellerId: true,
          status: true,
          annualRent: true,
          details: true,
        },
      })

      if (!listing) {
        return { error: 'Listing not found.', status: 404 as const }
      }

      if (listing.category !== 'CARS') {
        return { error: 'Bidding is only enabled for vehicle auction listings.', status: 400 as const }
      }

      if (listing.status === 'DELISTED' || listing.status === 'RECENTLY_LET') {
        return { error: 'This vehicle listing is no longer active.', status: 400 as const }
      }

      if (listing.sellerId === dbUser.id) {
        return { error: 'You cannot bid on your own vehicle.', status: 400 as const }
      }

      const details = (listing.details && typeof listing.details === 'object'
        ? { ...(listing.details as Record<string, any>) }
        : {}) as Record<string, any>

      if (!isVehicleAuction(details)) {
        return { error: 'This vehicle is listed for direct sale, not auction.', status: 400 as const }
      }

      if (isAuctionEnded(details)) {
        return { error: 'This vehicle auction has already ended.', status: 400 as const }
      }

      const minBid = getAuctionMinimumBid(details)
      if (amount < minBid) {
        return {
          error: `Your bid must be at least ₦${minBid.toLocaleString()}.`,
          status: 400 as const,
        }
      }

      const bidderName = dbUser.fullName || dbUser.email?.split('@')[0] || 'Verified Bidder'
      const newBid: VehicleBid = {
        id: `bid_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        bidderId: dbUser.id,
        bidderName,
        amount,
        createdAt: new Date().toISOString(),
      }

      const existingBids: VehicleBid[] = Array.isArray(details.bids) ? details.bids : []
      const updatedDetails: Record<string, any> = {
        ...details,
        currentBid: amount,
        bidCount: (Number(details.bidCount) || 0) + 1,
        highestBidderId: dbUser.id,
        highestBidderName: bidderName,
        bids: [newBid, ...existingBids].slice(0, 50),
      }

      const updated = await tx.listing.update({
        where: { id: listing.id },
        data: {
          annualRent: amount,
          details: updatedDetails,
        },
        select: {
          id: true,
          annualRent: true,
          details: true,
        },
      })

      return { ok: true as const, listing: updated, bid: newBid }
            },
            { isolationLevel: 'Serializable' }
          )
        } catch (err: any) {
          // Serialization conflict from concurrent bids: re-read and retry so
          // a lower/stale bid can never overwrite the current highest bid.
          if (err?.code === 'P2034' && attempt < 2) continue
          throw err
        }
      }
      throw new Error('Bid could not be placed because of concurrent activity.')
    }

    const result = await placeBid()

    if ('error' in result) {
      return NextResponse.json({ error: result.error }, { status: result.status })
    }

    return NextResponse.json({
      success: true,
      listingId: result.listing.id,
      annualRent: result.listing.annualRent,
      details: result.listing.details,
      bid: result.bid,
      message: `Bid of ₦${amount.toLocaleString()} placed successfully!`,
    })
  } catch (err: any) {
    console.error('POST /api/listings/bid error:', err)
    return NextResponse.json(
      { error: 'Failed to place bid.' },
      { status: 500 }
    )
  }
}
