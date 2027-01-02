import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getUserSession } from '@/lib/user-auth'
import { checkRateLimit } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

const DEAL_NEXT_STATUSES = new Set(['INSPECTION_SCHEDULED', 'INSPECTION_COMPLETED', 'DEAL_COMPLETED'])

// Two-way finalisation confirmations are ledger rows in the system channel
// (same no-migration pattern as star credits): one row per confirming user,
// recording which side (buyer/seller) they confirmed for. A deal finalises
// only when BOTH sides have confirmed (2/2) after payment was received.
const FINALISE_CHANNEL = 'system-deal-finalise'

/** Post a system-styled notice into the deal's DM so both parties see price/cancel events in chat. */
async function postDealChatNotice(deal: any, actor: any, text: string) {
  try {
    const channelId = `dm-${[deal.buyerId, deal.sellerId].sort().join('__')}`
    await db.chatMessage.create({
      data: {
        channelId,
        senderId: actor.id,
        senderName: actor.fullName || actor.email || 'User',
        senderRole: actor.role || 'MEMBER',
        content: `MAPSTAR_DEAL_NOTICE:${text}`,
      },
    })
  } catch {}
}

interface FinaliseConfirmation {
  userId: string
  side: 'buyer' | 'seller'
}

async function getFinaliseConfirmations(dealId: string): Promise<FinaliseConfirmation[]> {
  const rows = await db.chatMessage
    .findMany({
      where: {
        channelId: FINALISE_CHANNEL,
        content: { contains: `"dealId":"${dealId}"` },
      },
      orderBy: { createdAt: 'asc' },
      take: 50,
      select: { content: true, senderId: true },
    })
    .catch(() => [] as Array<{ content: string; senderId: string }>)
  const out: FinaliseConfirmation[] = []
  const seen = new Set<string>()
  for (const row of rows as Array<{ content: string; senderId: string }>) {
    try {
      const p = JSON.parse(row.content)
      if (p.dealId !== dealId) continue
      const side = p.side === 'buyer' ? 'buyer' : p.side === 'seller' ? 'seller' : null
      if (!side) continue
      const key = `${side}:${row.senderId}`
      if (seen.has(key)) continue
      seen.add(key)
      out.push({ userId: row.senderId, side })
    } catch {}
  }
  return out
}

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

    // Attach two-way finalisation confirmations for the banner (1/2, 2/2).
    const dealIds = new Set(deals.map((d: any) => d.id))
    const confirmationsByDeal: Record<string, FinaliseConfirmation[]> = {}
    if (dealIds.size > 0) {
      const ledgerRows = await db.chatMessage
        .findMany({
          where: { channelId: FINALISE_CHANNEL },
          orderBy: { createdAt: 'desc' },
          take: 2000,
          select: { content: true, senderId: true },
        })
        .catch(() => [] as Array<{ content: string; senderId: string }>)
      const seenKeys = new Set<string>()
      for (const row of ledgerRows as Array<{ content: string; senderId: string }>) {
        try {
          const p = JSON.parse(row.content)
          if (!dealIds.has(p.dealId)) continue
          const side = p.side === 'buyer' ? 'buyer' : p.side === 'seller' ? 'seller' : null
          if (!side) continue
          const key = `${p.dealId}:${side}:${row.senderId}`
          if (seenKeys.has(key)) continue
          seenKeys.add(key)
          ;(confirmationsByDeal[p.dealId] ||= []).push({ userId: row.senderId, side })
        } catch {}
      }
    }

    return NextResponse.json({
      ok: true,
      deals: deals.map((d: any) => ({
        ...d,
        finaliseConfirmations: confirmationsByDeal[d.id] || [],
      })),
    })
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
    if (!['CREATE', 'ADVANCE', 'CANCEL', 'RECORD_BANK_TRANSFER', 'EDIT_PRICE'].includes(action)) {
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

    if (action === 'EDIT_PRICE') {
      // Sellers can renegotiate the price live while negotiation is ongoing
      // (before any payment is received). Buyers see the new price in the
      // pinned deal banner (poll + update events).
      if (deal.sellerId !== user.id) {
        return NextResponse.json(
          { error: 'Only the seller can edit the deal price.' },
          { status: 403 }
        )
      }
      if (deal.status === 'CANCELLED' || deal.status === 'DEAL_COMPLETED') {
        return NextResponse.json(
          { error: 'This deal can no longer be renegotiated.' },
          { status: 400 }
        )
      }
      const paidPayment = await db.payment
        .findFirst({
          where: { dealId, status: { in: ['HELD', 'RELEASED'] } },
          select: { id: true },
        })
        .catch(() => null)
      if (deal.paidAt || paidPayment) {
        return NextResponse.json(
          { error: 'Price can only be changed before payment is received.' },
          { status: 400 }
        )
      }
      const newPrice = Math.round(Number(body.agreedPrice))
      if (!Number.isFinite(newPrice) || newPrice <= 0 || newPrice > 1e12) {
        return NextResponse.json(
          { error: 'Enter a valid price above ₦0.' },
          { status: 400 }
        )
      }
      const updated = await db.deal.update({
        where: { id: dealId },
        data: { agreedPrice: newPrice },
      })
      await postDealChatNotice(
        deal,
        user,
        `Price updated to ₦${newPrice.toLocaleString()} by the seller.`
      )
      return NextResponse.json({ ok: true, deal: updated, message: 'Price updated.' })
    }

    if (action === 'CANCEL') {
      if (deal.status === 'DEAL_COMPLETED') {
        return NextResponse.json({ error: 'Completed deals cannot be cancelled' }, { status: 400 })
      }
      const updated = await db.deal.update({
        where: { id: dealId },
        data: { status: 'CANCELLED', cancelledAt: new Date() },
      })
      await postDealChatNotice(
        deal,
        user,
        `This deal has been cancelled by the ${user.id === deal.sellerId ? 'seller' : 'customer'}.`
      )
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
      const side: 'buyer' | 'seller' | null =
        user.id === deal.buyerId
          ? 'buyer'
          : user.id === deal.sellerId || user.role === 'ADMIN'
          ? 'seller'
          : null
      if (!side) {
        return NextResponse.json(
          { error: 'Only deal participants (or an administrator) can finalise this deal.' },
          { status: 403 }
        )
      }

      // Payment must have been received before any confirmation counts:
      // direct in-app payment sets deal.paidAt; escrow payments sit in
      // HELD/RELEASED on the Payment rows.
      const paidPayment = await db.payment
        .findFirst({
          where: { dealId, status: { in: ['HELD', 'RELEASED'] } },
          select: { id: true },
        })
        .catch(() => null)
      if (!deal.paidAt && !paidPayment) {
        return NextResponse.json(
          { error: 'Payment has not been received yet.' },
          { status: 400 }
        )
      }

      // Two-way finalisation: record this side's confirmation (idempotent
      // per user+side); the deal completes only at 2/2.
      const before = await getFinaliseConfirmations(dealId)
      if (!before.some((c) => c.side === side && c.userId === user.id)) {
        await db.chatMessage
          .create({
            data: {
              channelId: FINALISE_CHANNEL,
              senderId: user.id,
              senderName: user.fullName || user.email || 'User',
              senderRole: (user.role as any) || 'MEMBER',
              content: JSON.stringify({
                dealId,
                side,
                at: new Date().toISOString(),
              }),
            },
          })
          .catch(() => {})
      }
      const confirmations = await getFinaliseConfirmations(dealId)
      const confirmedSides = new Set(confirmations.map((c) => c.side))
      if (!(confirmedSides.has('buyer') && confirmedSides.has('seller'))) {
        return NextResponse.json({
          ok: true,
          pendingFinaliseConfirmation: true,
          confirmations,
          deal,
        })
      }
      // 2/2 confirmed — fall through to the completion update below.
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
