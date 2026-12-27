import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getAdminSession } from '@/lib/admin-auth'
import { getUserSession } from '@/lib/user-auth'
import { MockListing } from '@/lib/mock-data'
import { checkRateLimit } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

const LISTING_STATUSES = new Set(['AVAILABLE', 'COMING_SOON', 'UNDER_INSPECTION', 'RECENTLY_LET', 'VERIFIED', 'DELISTED'])

async function limitAdminReq(req: NextRequest, prefix: string, max = 120) {
  const limit = await checkRateLimit(req, {
    prefix,
    maxAttempts: max,
    windowMs: 60 * 1000,
  })
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many requests. Please wait a moment.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
    )
  }
  return null
}

async function verifyIsAdmin(): Promise<{ isAuthorized: boolean; email?: string }> {
  const session = await getAdminSession()
  if (session) return { isAuthorized: true, email: session.email }

  const user = await getUserSession()
  if (user && user.role === 'ADMIN') return { isAuthorized: true, email: user.email }

  return { isAuthorized: false }
}

function mapDatabaseRecordToMock(l: any): MockListing {
  const prop = l.property || {}
  let photos: string[] = []
  try {
    photos = JSON.parse(l.photoUrlsJson || '[]')
  } catch {
    photos = []
  }

  const isOwnerVerified = Boolean(
    prop.landlord?.user?.ninVerified ||
    prop.landlord?.user?.bvnVerified ||
    prop.agent?.user?.ninVerified ||
    prop.agent?.user?.bvnVerified
  )

  const grade: 'GRADE_I' | 'GRADE_II' | 'GRADE_III' = l.physicallyVerified
    ? 'GRADE_III'
    : isOwnerVerified
    ? 'GRADE_II'
    : 'GRADE_I'

  return {
    id: l.id,
    propertyId: l.propertyId,
    title: prop.title || 'Verified Listing',
    description: prop.description || '',
    propertyType: prop.propertyType || 'SELF_CONTAINED',
    city: prop.city || 'Owerri',
    state: prop.state || 'Imo',
    area: prop.area || 'Eziobodo',
    address: prop.address || '',
    latitude: prop.latitude || 5.497,
    longitude: prop.longitude || 7.025,
    bedrooms: prop.bedrooms ?? 1,
    bathrooms: prop.bathrooms ?? 1,
    toilets: prop.toilets ?? 1,
    parkingSpaces: prop.parkingSpaces ?? 0,
    furnished: !!prop.furnished,
    hasBorehole: !!prop.hasBorehole,
    hasPrepaidMeter: !!prop.hasPrepaidMeter,
    hasInsideToilet: !!prop.hasInsideToilet,
    hasCCTV: !!prop.hasCCTV,
    hasGenerator: !!prop.hasGenerator,
    hasWiFi: !!prop.hasWiFi,
    status: l.status as any,
    annualRent: l.annualRent,
    cautionFee: l.cautionFee,
    legalFee: l.legalFee,
    agentFee: l.agentFee,
    availableFrom: l.availableFrom || new Date().toISOString(),
    vacatingDate: l.vacatingDate || undefined,
    comingSoon: !!l.comingSoon,
    featured: !!l.featured,
    physicallyVerified: !!l.physicallyVerified,
    lastVerifiedAt: l.lastVerifiedAt || undefined,
    photoCount: l.photoCount || photos.length,
    has360Tour: !!l.has360Tour,
    hasVideoWalkthrough: Boolean(l.videoUrl || l.hasVideoWalkthrough),
    videoUrl: l.videoUrl || undefined,
    fairPriceBadge: !!l.fairPriceBadge,
    inspectionCount: l.inspectionCount || 0,
    rating: 4.8,
    reviewsCount: 0,
    photoUrls: photos,
    grade,
  }
}

/**
 * GET /api/admin/listings
 * Returns listings with their full property details from Supabase PostgreSQL via Prisma.
 */
export async function GET(req: NextRequest) {
  const limited = await limitAdminReq(req, 'admin-listings-get')
  if (limited) return limited
  const auth = await verifyIsAdmin()
  if (!auth.isAuthorized) {
    return NextResponse.json({ error: 'Unauthorized — administrator privileges required' }, { status: 401 })
  }

  try {
    const dbListings = await db.listing.findMany({
      include: {
        property: {
          include: {
            landlord: {
              select: { user: { select: { ninVerified: true, bvnVerified: true } } },
            },
            agent: {
              select: { user: { select: { ninVerified: true, bvnVerified: true } } },
            },
          },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    })

    const mapped = dbListings.map(mapDatabaseRecordToMock)
    return NextResponse.json({ listings: mapped, count: mapped.length, fromDatabase: true })
  } catch (err: any) {
    console.error('Failed to fetch admin listings:', err)
    return NextResponse.json(
      { error: 'Failed to fetch listings from database' },
      { status: 500 }
    )
  }
}

/**
 * PATCH /api/admin/listings
 * Update an existing listing (toggle featured, verified status, fair price, availability) via Prisma.
 */
export async function PATCH(req: NextRequest) {
  const limited = await limitAdminReq(req, 'admin-listings-patch')
  if (limited) return limited
  const auth = await verifyIsAdmin()
  if (!auth.isAuthorized) {
    return NextResponse.json({ error: 'Unauthorized — administrator privileges required' }, { status: 401 })
  }

  try {
    const body = await req.json().catch(() => ({}))
    const { id, featured, physicallyVerified, fairPriceBadge, status } = body

    if (!id || typeof id !== 'string' || id.length > 100) {
      return NextResponse.json({ error: 'Valid listing ID is required' }, { status: 400 })
    }

    const data: Record<string, any> = {}
    if (typeof featured === 'boolean') data.featured = featured
    if (typeof physicallyVerified === 'boolean') {
      data.physicallyVerified = physicallyVerified
      if (physicallyVerified) {
        data.lastVerifiedAt = new Date()
      }
    }
    if (typeof fairPriceBadge === 'boolean') data.fairPriceBadge = fairPriceBadge
    if (status !== undefined) {
      if (typeof status !== 'string' || !LISTING_STATUSES.has(status)) {
        return NextResponse.json({ error: 'Invalid listing status' }, { status: 400 })
      }
      data.status = status
    }
    if (Object.keys(data).length === 0) {
      return NextResponse.json({ error: 'No valid listing fields provided' }, { status: 400 })
    }

    const updated = await db.listing.update({
      where: { id },
      data,
      select: {
        id: true,
        propertyId: true,
        category: true,
        sellerId: true,
        status: true,
        annualRent: true,
        featured: true,
        physicallyVerified: true,
        fairPriceBadge: true,
        lastVerifiedAt: true,
        updatedAt: true,
      },
    })
    return NextResponse.json({ success: true, listing: updated })
  } catch (err: any) {
    console.error('Failed to update listing:', err)
    return NextResponse.json(
      { error: 'Failed to update listing' },
      { status: 500 }
    )
  }
}

/**
 * DELETE /api/admin/listings
 * Delete an individual listing OR clear all listings directly from PostgreSQL via Prisma.
 */
export async function DELETE(req: NextRequest) {
  const limited = await limitAdminReq(req, 'admin-listings-delete', 30)
  if (limited) return limited
  const auth = await verifyIsAdmin()
  if (!auth.isAuthorized) {
    return NextResponse.json({ error: 'Unauthorized — administrator privileges required' }, { status: 401 })
  }

  try {
    const { searchParams } = new URL(req.url)
    const urlId = searchParams.get('id')
    const clearAllParam = searchParams.get('clearAll') === 'true'

    const body = await req.json().catch(() => ({}))
    const rawId = urlId || body.id
    const id = typeof rawId === 'string' ? rawId.trim().slice(0, 100) : ''
    const isClearAll = clearAllParam || body.clearAll === true

    // Action 1: Clear all listings and properties directly from PostgreSQL
    if (isClearAll) {
      await db.review.updateMany({ where: { dealId: { not: null } }, data: { dealId: null } })
      await db.deal.deleteMany({})
      const res = await db.listing.deleteMany({})
      await db.property.deleteMany({})

      return NextResponse.json({
        success: true,
        message: 'All listings and properties have been cleared from the database directly.',
        count: res.count,
      })
    }

    // Action 2: Delete single listing
    if (!id) {
      return NextResponse.json({ error: 'Valid listing ID is required' }, { status: 400 })
    }

    await db.review.updateMany({ where: { deal: { listingId: id } }, data: { dealId: null } })
    await db.deal.deleteMany({ where: { listingId: id } })
    await db.listing.delete({ where: { id } })
    return NextResponse.json({ success: true, message: `Listing ${id} deleted successfully.` })
  } catch (err: any) {
    console.error('Failed to delete listing(s):', err)
    return NextResponse.json(
      { error: 'Failed to delete listing(s)' },
      { status: 500 }
    )
  }
}
