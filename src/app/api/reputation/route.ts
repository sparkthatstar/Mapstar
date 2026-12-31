import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { checkRateLimit } from '@/lib/rate-limit'
import { LISTING_CATEGORIES, type ListingCategoryType } from '@/lib/categories'
import { computeAgentMIS } from '@/lib/integrity/score'
import { resolveApprovedCategories } from '@/lib/seller-categories'

export const dynamic = 'force-dynamic'

/**
 * GET /api/reputation?userId=<id>
 * Returns evidence-based, category-specific credibility metrics (REAL_ESTATE vs CARS)
 * and Agent profile status. Never fabricates ratings or deal counts.
 */
export async function GET(req: NextRequest) {
  const limit = await checkRateLimit(req, {
    prefix: 'reputation',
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

  if (!userId || userId.length > 100) {
    return NextResponse.json({ error: 'userId is required' }, { status: 400 })
  }

  try {
    const user = await db.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        fullName: true,
        role: true,
        status: true,
        canSellCars: true,
        ninVerified: true,
        bvnVerified: true,
        createdAt: true,
        agent: {
          select: {
            id: true,
            approvalStatus: true,
            approvedAt: true,
            agencyName: true,
            agencyLogo: true,
            bio: true,
          },
        },
        reputations: {
          select: {
            category: true,
            overallRating: true,
            ratingCount: true,
            reviewCount: true,
            completedDealsCount: true,
            tier: true,
          },
        },
      },
    })

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }

    const [realEstateActiveCount, otherCategoryCounts] = await Promise.all([
      db.listing.count({
        where: {
          category: 'REAL_ESTATE',
          status: { in: ['AVAILABLE', 'COMING_SOON', 'VERIFIED', 'UNDER_INSPECTION'] },
          OR: [
            { sellerId: userId },
            ...(user.agent ? [{ property: { agentId: user.agent.id } }] : []),
          ],
        },
      }),
      db.listing.groupBy({
        by: ['category'],
        where: {
          category: { not: 'REAL_ESTATE' },
          sellerId: userId,
          status: { in: ['AVAILABLE', 'COMING_SOON', 'VERIFIED', 'UNDER_INSPECTION'] },
        },
        _count: { _all: true },
      }),
    ])

    const activeCountByCategory: Record<ListingCategoryType, number> = {
      REAL_ESTATE: realEstateActiveCount,
      CARS: 0,
      ELECTRONICS: 0,
      FASHION: 0,
      HOME_GOODS: 0,
      OTHER_ITEMS: 0,
    }
    for (const row of otherCategoryCounts) {
      const cat = row.category as ListingCategoryType
      if (cat in activeCountByCategory) {
        activeCountByCategory[cat] = row._count._all
      }
    }

    // Integrity score is a sellers-only feature: only compute/return it for
    // approved sellers (admin, approved agent/landlord roles, or approved
    // for at least one category). Everyone else gets null.
    const approvedCats = await resolveApprovedCategories({
      id: user.id,
      role: user.role,
      canSellCars: (user as any).canSellCars ?? true,
      agentApprovalStatus: (user.agent as any)?.approvalStatus || null,
    }).catch(() => [] as string[])
    const isSeller =
      user.role === 'ADMIN' ||
      user.role === 'AGENT' ||
      user.role === 'LANDLORD' ||
      (user.agent as any)?.approvalStatus === 'APPROVED' ||
      approvedCats.length > 0
    const integrity = isSeller ? await computeAgentMIS(userId).catch(() => null) : null

    const credibility: Record<string, any> = {}
    for (const cat of LISTING_CATEGORIES) {
      const rep = user.reputations.find((r) => r.category === cat)
      credibility[cat] = {
        overallRating: rep?.ratingCount ? rep.overallRating : null,
        ratingCount: rep?.ratingCount ?? 0,
        reviewCount: rep?.reviewCount ?? 0,
        completedDealsCount: rep?.completedDealsCount ?? 0,
        tier: rep?.tier ?? 'NEW',
        activeListingsCount: activeCountByCategory[cat] ?? 0,
      }
    }

    return NextResponse.json({
      ok: true,
      user: {
        id: user.id,
        fullName: user.fullName || 'Mapstar Member',
        role: user.role,
        status: user.status,
        identityVerified: Boolean(user.ninVerified || user.bvnVerified),
        memberSince: user.createdAt,
      },
      agent: user.agent || null,
      credibility,
      integrity,
    }, { headers: { 'Cache-Control': 'private, max-age=30, stale-while-revalidate=60' } })
  } catch (err: any) {
    console.error('GET /api/reputation error:', err)
    return NextResponse.json({ error: 'Failed to load reputation profile' }, { status: 500 })
  }
}
