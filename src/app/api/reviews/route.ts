import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getUserSession } from '@/lib/user-auth'
import { checkRateLimit } from '@/lib/rate-limit'
import { normalizeCategory } from '@/lib/categories'

export const dynamic = 'force-dynamic'

function computeTier(overallRating: number | null, dealCount: number, memberSince: Date): string {
  const ageDays = (Date.now() - memberSince.getTime()) / (1000 * 60 * 60 * 24)
  if (!overallRating || dealCount < 3 || ageDays < 30) return 'NEW'
  if (overallRating >= 4.5 && dealCount >= 25 && ageDays >= 180) return 'GOLD'
  if (overallRating >= 4.0 && dealCount >= 10 && ageDays >= 90) return 'SILVER'
  if (overallRating >= 3.5 && dealCount >= 3 && ageDays >= 30) return 'BRONZE'
  return 'NEW'
}

/**
 * GET /api/reviews?userId=<id>&category=REAL_ESTATE|CARS|ELECTRONICS|FASHION|HOME_GOODS|OTHER_ITEMS
 * Returns evidence-based reviews for a user in a specific marketplace category.
 */
export async function GET(req: NextRequest) {
  const limit = await checkRateLimit(req, {
    prefix: 'reviews',
    maxAttempts: 120,
    windowMs: 60 * 1000,
  })
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many requests. Please wait a moment.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
    )
  }

  const { searchParams } = new URL(req.url)
  const userId = searchParams.get('userId')?.trim()
  const category = normalizeCategory(searchParams.get('category'))

  if (!userId || userId.length > 100) {
    return NextResponse.json({ error: 'userId is required' }, { status: 400 })
  }

  try {
    const reviews = await db.review.findMany({
      where: {
        revieweeId: userId,
        category,
      },
      include: {
        author: { select: { id: true, fullName: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 25,
    })

    return NextResponse.json({
      ok: true,
      reviews: reviews.map((r) => ({
        id: r.id,
        dealId: r.dealId,
        category: r.category,
        rating: r.rating,
        professionalism: r.professionalism,
        responsiveness: r.responsiveness,
        accuracy: r.accuracy,
        value: r.value,
        comment: r.comment,
        isAnonymous: r.isAnonymous,
        authorName: r.isAnonymous ? 'Verified Buyer/Member' : (r.author?.fullName || 'Verified Member'),
        createdAt: r.createdAt,
      })),
    })
  } catch (err: any) {
    console.error('GET /api/reviews error:', err)
    return NextResponse.json({ error: 'Failed to load reviews' }, { status: 500 })
  }
}

/**
 * POST /api/reviews
 * Strictly transaction-gated:
 *  - Reviewer must be authenticated
 *  - Deal must exist and have status === 'DEAL_COMPLETED'
 *  - Reviewer must be buyer or seller on the deal
 *  - Reviewee must be the other party on the deal
 *  - One review per (dealId, authorId, revieweeId)
 */
export async function POST(req: NextRequest) {
  const user = await getUserSession().catch(() => null)
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
  }

  const limit = await checkRateLimit(req, {
    prefix: 'reviews-post',
    maxAttempts: 20,
    windowMs: 60 * 60 * 1000,
    identifier: user.id,
  })
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many review submissions. Please wait a moment.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
    )
  }

  try {
    const body = await req.json().catch(() => ({}))
    const {
      dealId,
      rating,
      professionalism = rating,
      responsiveness = rating,
      accuracy = rating,
      value = rating,
      comment,
      isAnonymous = false,
    } = body

    if (
      typeof dealId !== 'string' ||
      !dealId.trim() ||
      dealId.length > 100 ||
      typeof comment !== 'string' ||
      comment.trim().length < 5 ||
      comment.length > 2000
    ) {
      return NextResponse.json(
        { error: 'dealId and a written review comment (5–2000 characters) are required' },
        { status: 400 }
      )
    }

    const numericRatings = [rating, professionalism, responsiveness, accuracy, value].map(Number)
    if (numericRatings.some((n) => !Number.isFinite(n) || n < 1 || n > 5)) {
      return NextResponse.json({ error: 'All ratings must be between 1 and 5' }, { status: 400 })
    }

    const deal = await db.deal.findUnique({
      where: { id: dealId.trim() },
      include: { listing: { select: { id: true, propertyId: true } } },
    })

    if (!deal) {
      return NextResponse.json({ error: 'Deal not found' }, { status: 404 })
    }

    if (deal.status !== 'DEAL_COMPLETED') {
      return NextResponse.json(
        { error: 'Reviews can only be submitted after a deal is marked DEAL_COMPLETED.' },
        { status: 403 }
      )
    }

    const MAPSTAR_METHODS = new Set(['FLUTTERWAVE', 'PAYSTACK', 'ESCROW'])
    if (!deal.paymentMethod || !MAPSTAR_METHODS.has(deal.paymentMethod)) {
      return NextResponse.json(
        { error: 'Verified reviews are only available for deals transacted through Mapstar (Direct Purchase or Escrow).' },
        { status: 403 }
      )
    }

    const isBuyer = deal.buyerId === user.id
    const isSeller = deal.sellerId === user.id
    if (!isBuyer && !isSeller) {
      return NextResponse.json(
        { error: 'Forbidden: Only participants in this deal can leave a review.' },
        { status: 403 }
      )
    }

    const revieweeId = isBuyer ? deal.sellerId : deal.buyerId

    const existing = await db.review.findUnique({
      where: {
        dealId_authorId_revieweeId: {
          dealId: deal.id,
          authorId: user.id,
          revieweeId,
        },
      },
    })

    if (existing) {
      return NextResponse.json(
        { error: 'You have already reviewed this participant for this deal.' },
        { status: 409 }
      )
    }

    const review = await db.review.create({
      data: {
        dealId: deal.id,
        authorId: user.id,
        revieweeId,
        listingId: deal.listingId,
        propertyId: deal.listing?.propertyId || null,
        category: deal.category,
        rating: Math.round(Number(rating)),
        professionalism: Math.round(Number(professionalism)),
        responsiveness: Math.round(Number(responsiveness)),
        accuracy: Math.round(Number(accuracy)),
        value: Math.round(Number(value)),
        comment: comment.trim(),
        isAnonymous: isAnonymous === true,
      },
    })

    // Recompute category-specific ReputationProfile from real review & deal records
    const [allCategoryReviews, completedDealsCount, revieweeUser] = await Promise.all([
      db.review.findMany({
        where: { revieweeId, category: deal.category },
        select: { rating: true },
      }),
      db.deal.count({
        where: { sellerId: revieweeId, category: deal.category, status: 'DEAL_COMPLETED' },
      }),
      db.user.findUnique({
        where: { id: revieweeId },
        select: { createdAt: true },
      }),
    ])

    const ratingCount = allCategoryReviews.length
    const overallRating =
      ratingCount > 0
        ? Number(
            (
              allCategoryReviews.reduce((acc, r) => acc + r.rating, 0) / ratingCount
            ).toFixed(2)
          )
        : null

    const tier = computeTier(
      overallRating,
      completedDealsCount,
      revieweeUser?.createdAt || new Date()
    )

    await db.reputationProfile.upsert({
      where: { userId_category: { userId: revieweeId, category: deal.category } },
      update: {
        overallRating,
        ratingCount,
        reviewCount: ratingCount,
        completedDealsCount,
        tier,
      },
      create: {
        userId: revieweeId,
        category: deal.category,
        overallRating,
        ratingCount,
        reviewCount: ratingCount,
        completedDealsCount,
        tier,
      },
    })

    return NextResponse.json({ ok: true, review }, { status: 201 })
  } catch (err: any) {
    console.error('POST /api/reviews error:', err)
    return NextResponse.json({ error: 'Failed to submit review' }, { status: 500 })
  }
}
