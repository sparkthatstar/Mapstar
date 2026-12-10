import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'

/**
 * GET /api/reputation?userId=<id>
 * Returns evidence-based, category-specific credibility metrics (REAL_ESTATE vs CARS)
 * and Agent profile status. Never fabricates ratings or deal counts.
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const userId = searchParams.get('userId')?.trim()

  if (!userId) {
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

    const [realEstateActiveCount, carsActiveCount] = await Promise.all([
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
      db.listing.count({
        where: {
          category: 'CARS',
          sellerId: userId,
          status: { in: ['AVAILABLE', 'COMING_SOON', 'VERIFIED', 'UNDER_INSPECTION'] },
        },
      }),
    ])

    const realEstateRep = user.reputations.find((r) => r.category === 'REAL_ESTATE')
    const carsRep = user.reputations.find((r) => r.category === 'CARS')

    return NextResponse.json({
      ok: true,
      user: {
        id: user.id,
        fullName: user.fullName || 'Mapstar Member',
        role: user.role,
        status: user.status,
        ninVerified: user.ninVerified,
        bvnVerified: user.bvnVerified,
        memberSince: user.createdAt,
      },
      agent: user.agent || null,
      credibility: {
        REAL_ESTATE: {
          overallRating: realEstateRep?.ratingCount ? realEstateRep.overallRating : null,
          ratingCount: realEstateRep?.ratingCount ?? 0,
          reviewCount: realEstateRep?.reviewCount ?? 0,
          completedDealsCount: realEstateRep?.completedDealsCount ?? 0,
          tier: realEstateRep?.tier ?? 'NEW',
          activeListingsCount: realEstateActiveCount,
        },
        CARS: {
          overallRating: carsRep?.ratingCount ? carsRep.overallRating : null,
          ratingCount: carsRep?.ratingCount ?? 0,
          reviewCount: carsRep?.reviewCount ?? 0,
          completedDealsCount: carsRep?.completedDealsCount ?? 0,
          tier: carsRep?.tier ?? 'NEW',
          activeListingsCount: carsActiveCount,
        },
      },
    })
  } catch (err: any) {
    console.error('GET /api/reputation error:', err)
    return NextResponse.json(
      { error: err?.message || 'Failed to load reputation profile' },
      { status: 500 }
    )
  }
}
