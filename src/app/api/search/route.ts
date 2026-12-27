import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { checkRateLimit } from '@/lib/rate-limit'
import { interpretSearchQuery } from '@/lib/smart-search/model'
import { validateSearchInterpretation } from '@/lib/smart-search/schema'
import { getCategoryMeta, normalizeCategory, type ListingCategoryType } from '@/lib/categories'
import { getStateCenter } from '@/lib/nigeria-states'

export const dynamic = 'force-dynamic'

export const NO_RESULTS_MESSAGE =
  "Sorry, we couldn't find any listings matching your search right now. Please try again later."

export async function POST(req: NextRequest) {
  const limit = await checkRateLimit(req, {
    prefix: 'smart-search-query',
    maxAttempts: 60,
    windowMs: 60 * 1000,
  })
  if (!limit.allowed) {
    return NextResponse.json(
      { ok: false, errorType: 'RATE_LIMIT', error: 'Too many searches. Please wait a moment.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
    )
  }

  try {
    const body = await req.json().catch(() => ({}))
    const rawQuery = typeof body.query === 'string' ? body.query.trim() : ''
    const page = Math.max(1, Number(body.page) || 1)
    const limitNum = Math.min(50, Math.max(1, Number(body.limit) || 24))

    let interpretation = body.interpretation
      ? validateSearchInterpretation(body.interpretation)
      : rawQuery.length >= 2
      ? { ok: true as const, data: interpretSearchQuery(rawQuery) }
      : { ok: false as const, error: 'Please enter a search description.' }

    if (!interpretation.ok) {
      return NextResponse.json(
        { ok: false, errorType: 'INVALID_CRITERIA', error: interpretation.error },
        { status: 400 }
      )
    }

    const criteria = interpretation.data

    // Parameterized Prisma where clause (strictly excludes DELISTED)
    const where: any = {
      status: { in: ['AVAILABLE', 'COMING_SOON', 'VERIFIED', 'UNDER_INSPECTION', 'RECENTLY_LET'] },
    }
    if (criteria.category) {
      where.category = criteria.category
    }
    if (criteria.minPrice !== null || criteria.maxPrice !== null) {
      where.annualRent = {}
      if (criteria.minPrice !== null) where.annualRent.gte = criteria.minPrice
      if (criteria.maxPrice !== null) where.annualRent.lte = criteria.maxPrice
    }
    if (criteria.withoutAgent === true) {
      where.agentFee = 0
    }

    const dbListings = await db.listing.findMany({
      where,
      select: {
        id: true,
        category: true,
        status: true,
        annualRent: true,
        cautionFee: true,
        legalFee: true,
        agentFee: true,
        availableFrom: true,
        comingSoon: true,
        featured: true,
        physicallyVerified: true,
        photoCount: true,
        has360Tour: true,
        videoUrl: true,
        hasVideoWalkthrough: true,
        fairPriceBadge: true,
        inspectionCount: true,
        photoUrlsJson: true,
        details: true,
        propertyId: true,
        sellerId: true,
        seller: {
          select: {
            id: true,
            fullName: true,
            role: true,
            agent: { select: { id: true, approvalStatus: true, agencyName: true } },
            reputations: { select: { category: true, overallRating: true, reviewCount: true } },
          },
        },
        property: {
          select: {
            title: true,
            description: true,
            propertyType: true,
            city: true,
            state: true,
            area: true,
            address: true,
            latitude: true,
            longitude: true,
            bedrooms: true,
            bathrooms: true,
            toilets: true,
            parkingSpaces: true,
            furnished: true,
            hasBorehole: true,
            hasPrepaidMeter: true,
            hasInsideToilet: true,
            hasCCTV: true,
            hasGenerator: true,
            hasWiFi: true,
            agent: {
              select: {
                user: {
                  select: {
                    id: true,
                    fullName: true,
                    role: true,
                    agent: { select: { id: true, approvalStatus: true, agencyName: true } },
                    reputations: { select: { category: true, overallRating: true, reviewCount: true } },
                  },
                },
              },
            },
            landlord: {
              select: {
                user: {
                  select: {
                    id: true,
                    fullName: true,
                    role: true,
                    agent: { select: { id: true, approvalStatus: true, agencyName: true } },
                    reputations: { select: { category: true, overallRating: true, reviewCount: true } },
                  },
                },
              },
            },
          },
        },
      },
      orderBy:
        criteria.sort === 'price_asc'
          ? { annualRent: 'asc' }
          : criteria.sort === 'price_desc'
          ? { annualRent: 'desc' }
          : { createdAt: 'desc' },
      take: 150,
    })

    const mapped = dbListings.map((l: any) => {
      let photos: string[] = []
      try {
        photos = JSON.parse(l.photoUrlsJson || '[]')
      } catch {
        photos = []
      }
      const category: ListingCategoryType = normalizeCategory(l.category)
      const details = l.details && typeof l.details === 'object' ? l.details : {}
      const ownerUser = l.seller || l.property?.agent?.user || l.property?.landlord?.user || null
      const repForCategory = Array.isArray(ownerUser?.reputations)
        ? ownerUser.reputations.find((r: any) => r.category === category)
        : null

      if (category !== 'REAL_ESTATE' || !l.property) {
        const itemCity = details.city || 'Lagos'
        const coords = getStateCenter(details.state || itemCity)
        const categoryMeta = getCategoryMeta(category)
        return {
          id: l.id,
          category,
          propertyId: null,
          sellerId: ownerUser?.id || l.sellerId || null,
          sellerName: ownerUser?.fullName || 'Mapstar Seller',
          sellerRole: ownerUser?.role || 'MEMBER',
          details,
          title: details.title || categoryMeta.label,
          description: details.description || '',
          propertyType: details.subcategory || details.condition || categoryMeta.shortLabel,
          city: itemCity,
          state: details.state || itemCity,
          area: details.area || itemCity,
          address: `${details.area || itemCity}, ${itemCity}`,
          latitude: coords[0],
          longitude: coords[1],
          bedrooms: 0,
          bathrooms: 0,
          toilets: 0,
          parkingSpaces: 0,
          furnished: false,
          hasBorehole: false,
          hasPrepaidMeter: false,
          hasInsideToilet: false,
          hasCCTV: false,
          hasGenerator: false,
          hasWiFi: false,
          status: l.status,
          annualRent: l.annualRent,
          cautionFee: 0,
          legalFee: 0,
          agentFee: 0,
          availableFrom: l.availableFrom ? l.availableFrom.toISOString() : new Date().toISOString(),
          comingSoon: false,
          featured: l.featured,
          physicallyVerified: false,
          photoCount: l.photoCount || photos.length,
          has360Tour: false,
          hasVideoWalkthrough: Boolean(l.videoUrl || l.hasVideoWalkthrough),
          videoUrl: l.videoUrl || undefined,
          fairPriceBadge: false,
          inspectionCount: l.inspectionCount || 0,
          rating: repForCategory?.overallRating ?? null,
          reviewsCount: repForCategory?.reviewCount ?? 0,
          photoUrls: photos.length > 0 ? photos : ['/lodge-exterior.jpg'],
        }
      }

      return {
        id: l.id,
        category: 'REAL_ESTATE' as const,
        propertyId: l.propertyId,
        sellerId: ownerUser?.id || l.sellerId || null,
        sellerName: ownerUser?.agent?.agencyName || ownerUser?.fullName || 'Mapstar Seller',
        sellerRole: ownerUser?.role || 'AGENT',
        details,
        title: l.property.title,
        description: l.property.description,
        propertyType: l.property.propertyType,
        city: l.property.city,
        state: l.property.state,
        area: l.property.area,
        address: l.property.address,
        latitude: l.property.latitude,
        longitude: l.property.longitude,
        bedrooms: l.property.bedrooms,
        bathrooms: l.property.bathrooms,
        toilets: l.property.toilets,
        parkingSpaces: l.property.parkingSpaces,
        furnished: l.property.furnished,
        hasBorehole: l.property.hasBorehole,
        hasPrepaidMeter: l.property.hasPrepaidMeter,
        hasInsideToilet: l.property.hasInsideToilet,
        hasCCTV: l.property.hasCCTV,
        hasGenerator: l.property.hasGenerator,
        hasWiFi: l.property.hasWiFi,
        status: l.status,
        annualRent: l.annualRent,
        cautionFee: l.cautionFee,
        legalFee: l.legalFee,
        agentFee: l.agentFee,
        availableFrom: l.availableFrom ? l.availableFrom.toISOString() : new Date().toISOString(),
        comingSoon: l.comingSoon,
        featured: l.featured,
        physicallyVerified: l.physicallyVerified,
        photoCount: l.photoCount || photos.length,
        has360Tour: l.has360Tour,
        hasVideoWalkthrough: Boolean(l.videoUrl || l.hasVideoWalkthrough),
        videoUrl: l.videoUrl || undefined,
        fairPriceBadge: l.fairPriceBadge,
        inspectionCount: l.inspectionCount,
        rating: repForCategory?.overallRating ?? null,
        reviewsCount: repForCategory?.reviewCount ?? 0,
        photoUrls: photos.length > 0 ? photos : ['/lodge-exterior.jpg', '/lodge-room.jpg'],
      }
    })

    // Filter by extracted attributes without silently dropping filters
    const filtered = mapped.filter((item: any) => {
      if (criteria.location.area) {
        const a = criteria.location.area.toLowerCase()
        if (!`${item.area} ${item.city} ${item.address}`.toLowerCase().includes(a)) return false
      } else if (criteria.location.city) {
        const c = criteria.location.city.toLowerCase()
        if (!`${item.city} ${item.state} ${item.area}`.toLowerCase().includes(c)) return false
      } else if (criteria.location.state) {
        const s = criteria.location.state.toLowerCase()
        if (!`${item.state} ${item.city}`.toLowerCase().includes(s)) return false
      }

      if (criteria.bedrooms !== null && item.category === 'REAL_ESTATE') {
        if (item.bedrooms !== criteria.bedrooms) return false
      }
      if (criteria.furnished !== null && item.category === 'REAL_ESTATE') {
        if (Boolean(item.furnished) !== criteria.furnished) return false
      }

      const haystack = [
        item.title,
        item.description,
        item.propertyType,
        item.details?.make,
        item.details?.model,
        item.details?.brand,
        item.details?.color,
        item.details?.condition,
        item.details?.year,
        item.details?.subcategory,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()

      if (criteria.brand && !haystack.includes(criteria.brand.toLowerCase())) return false
      if (criteria.model && !haystack.includes(criteria.model.toLowerCase())) return false
      if (criteria.color && !haystack.includes(criteria.color.toLowerCase())) return false
      if (criteria.year && !haystack.includes(String(criteria.year))) return false
      if (criteria.condition && !haystack.includes(criteria.condition.toLowerCase())) return false

      return true
    })

    const total = filtered.length
    const start = (page - 1) * limitNum
    const paginated = filtered.slice(start, start + limitNum)

    return NextResponse.json({
      ok: true,
      interpretation: criteria,
      listings: paginated,
      total,
      page,
      limit: limitNum,
      emptyMessage: total === 0 ? NO_RESULTS_MESSAGE : null,
    })
  } catch (err: any) {
    console.error('POST /api/search error:', err)
    return NextResponse.json(
      { ok: false, errorType: 'DATABASE_ERROR', error: 'Search failed due to a server error. Please try again.' },
      { status: 500 }
    )
  }
}
