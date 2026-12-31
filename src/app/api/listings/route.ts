import { NextRequest, NextResponse } from 'next/server'
import { MockListing } from '@/lib/mock-data'
import {
  getUserSession,
  updateUserRole,
  createUserSessionCookie,
  USER_COOKIE_NAME,
  USER_COOKIE_OPTIONS,
} from '@/lib/user-auth'
import { getAdminSession } from '@/lib/admin-auth'
import { checkRateLimit } from '@/lib/rate-limit'
import { db } from '@/lib/db'
import { getStateCenter } from '@/lib/nigeria-states'
import {
  getCategoryMeta,
  isValidCategory,
  normalizeCategory,
  type ListingCategoryType,
} from '@/lib/categories'
import {
  getSellerCategoryState,
  canListCategoryForUser,
} from '@/lib/seller-categories'

export const dynamic = 'force-dynamic'

const LISTING_ID_RE = /^[A-Za-z0-9_-]{1,100}$/

// Least-privilege seller fields for the public catalog. Never select emails,
// password hashes, phone numbers, or KYC flags for publicly returned listings.
const PUBLIC_USER_SELECT = {
  id: true,
  fullName: true,
  role: true,
  agent: { select: { id: true, approvalStatus: true, agencyName: true } },
  reputations: { select: { category: true, overallRating: true, reviewCount: true } },
} as const

async function limitListings(
  req: NextRequest,
  prefix: string,
  maxAttempts: number,
  identifier?: string
): Promise<NextResponse | null> {
  const limit = await checkRateLimit(req, {
    prefix,
    maxAttempts,
    windowMs: 60 * 1000,
    ...(identifier ? { identifier } : {}),
  })
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many requests. Please wait a moment.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
    )
  }
  return null
}

// Coordinates map for center of cities/areas
const AREA_COORDINATES: Record<string, [number, number]> = {
  Owerri: [5.497, 7.025],
  Ikenegbu: [5.497, 7.025],
  Aladinma: [5.493, 7.038],
  Eziobodo: [5.385, 6.993],
  Ihiagwa: [5.402, 7.008],
  Umuguma: [5.478, 6.985],
  Enugu: [6.454, 7.516],
  'Independence Layout': [6.438, 7.525],
  'New Haven': [6.452, 7.519],
  Ogui: [6.446, 7.502],
  Abakpa: [6.482, 7.534],
}

/**
 * GET /api/listings
 * Reads live listings directly from Supabase PostgreSQL via Prisma.
 *
 * Query params: city, area, type, minRent, maxRent, verified, featured, status, sort, userLat, userLng
 */
export async function GET(req: NextRequest) {
  const limited = await limitListings(req, 'listings-get', 180)
  if (limited) return limited
  const { searchParams } = new URL(req.url)
  const categoryParam = searchParams.get('category')
  const city = searchParams.get('city')
  const area = searchParams.get('area')
  const type = searchParams.get('type')
  const minRent = searchParams.get('minRent') ? Number(searchParams.get('minRent')) : null
  const maxRent = searchParams.get('maxRent') ? Number(searchParams.get('maxRent')) : null
  const verified = searchParams.get('verified') === 'true'
  const featured = searchParams.get('featured') === 'true'
  const fairPriceOnly = searchParams.get('fairPrice') === 'true'
  const has360 = searchParams.get('has360') === 'true'
  const hasVideo = searchParams.get('hasVideo') === 'true'
  const furnished = searchParams.get('furnished') === 'true'
  const statusParam = searchParams.get('status')
  let statuses = statusParam ? statusParam.split(',') : ['AVAILABLE', 'COMING_SOON', 'VERIFIED', 'UNDER_INSPECTION', 'RECENTLY_LET']
  // Delisted listings are visible only to administrators (admin endpoints
  // return them separately with a Delisted badge); never from the public API.
  if (statuses.includes('DELISTED')) {
    let requesterIsAdmin = false
    try {
      const sessionUser = await getUserSession()
      requesterIsAdmin = sessionUser?.role === 'ADMIN'
    } catch {}
    const adminSession = await getAdminSession().catch(() => null)
    if (!requesterIsAdmin && !adminSession) {
      statuses = statuses.filter((s) => s !== 'DELISTED')
    }
  }
  const sort = searchParams.get('sort') || 'newest'
  const userLat = searchParams.get('userLat') ? Number(searchParams.get('userLat')) : null
  const userLng = searchParams.get('userLng') ? Number(searchParams.get('userLng')) : null

  const mineOnly = searchParams.get('mine') === 'true'
  let mineUserId: string | null = null
  if (mineOnly) {
    const sessionUser = await getUserSession().catch(() => null)
    if (!sessionUser) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }
    mineUserId = sessionUser.id
  }

  let results: MockListing[] = []

  // Fetch live listings from Supabase PostgreSQL via Prisma
  try {
    const whereClause: any = {}
    if (isValidCategory(categoryParam)) {
      whereClause.category = categoryParam.toUpperCase()
    }
    if (mineUserId) {
      whereClause.OR = [
        { sellerId: mineUserId },
        { property: { agent: { userId: mineUserId } } },
        { property: { landlord: { userId: mineUserId } } },
      ]
    }

    const dbListings = await db.listing.findMany({
      where: Object.keys(whereClause).length > 0 ? whereClause : undefined,
      select: {
        id: true,
        category: true,
        propertyId: true,
        sellerId: true,
        details: true,
        status: true,
        annualRent: true,
        cautionFee: true,
        legalFee: true,
        agentFee: true,
        availableFrom: true,
        vacatingDate: true,
        comingSoon: true,
        featured: true,
        physicallyVerified: true,
        lastVerifiedAt: true,
        photoCount: true,
        has360Tour: true,
        hasVideoWalkthrough: true,
        videoUrl: true,
        fairPriceBadge: true,
        inspectionCount: true,
        photoUrlsJson: true,
        seller: { select: PUBLIC_USER_SELECT },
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
            landlord: {
              select: {
                verifiedAt: true,
                user: { select: PUBLIC_USER_SELECT },
              },
            },
            agent: {
              select: {
                approvalStatus: true,
                verifiedAt: true,
                user: { select: PUBLIC_USER_SELECT },
              },
            },
          },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    })

    results = dbListings.map((l: any) => {
      let photos: string[] = []
      try {
        photos = JSON.parse(l.photoUrlsJson || '[]')
      } catch {
        photos = []
      }

      const category: ListingCategoryType = normalizeCategory(l.category)
      const details = (l.details && typeof l.details === 'object') ? l.details : {}

      const ownerUser =
        l.seller ||
        l.property?.agent?.user ||
        l.property?.landlord?.user ||
        null

      const repForCategory = Array.isArray(ownerUser?.reputations)
        ? ownerUser.reputations.find((r: any) => r.category === category)
        : null

      if (category !== 'REAL_ESTATE' || !l.property) {
        const itemCity = details.city || 'Lagos'
        const coords = AREA_COORDINATES[details.area || itemCity] || AREA_COORDINATES[itemCity] || getStateCenter(details.state || itemCity)
        const categoryMeta = getCategoryMeta(category)
        const defaultTitle =
          category === 'CARS'
            ? `${details.year || ''} ${details.make || ''} ${details.model || ''}`.trim() || 'Vehicle Listing'
            : categoryMeta.label
        const fallbackType =
          category === 'CARS'
            ? details.condition || 'Vehicle'
            : details.subcategory || details.condition || categoryMeta.shortLabel
        return {
          id: l.id,
          category,
          propertyId: null,
          sellerId: ownerUser?.id || l.sellerId || null,
          sellerName: ownerUser?.fullName || 'Mapstar Seller',
          sellerRole: ownerUser?.role || 'MEMBER',
          sellerApprovalStatus: null,
          details,
          title: details.title || defaultTitle,
          description: details.description || '',
          propertyType: fallbackType,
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
          status: l.status as any,
          annualRent: l.annualRent,
          cautionFee: 0,
          legalFee: 0,
          agentFee: 0,
          availableFrom: l.availableFrom ? l.availableFrom.toISOString() : new Date().toISOString(),
          lastRenewedAt: l.lastRenewedAt ? l.lastRenewedAt.toISOString() : (details as any)?.lastRenewedAt || undefined,
          vacatingDate: undefined,
          comingSoon: false,
          featured: l.featured,
          physicallyVerified: false,
          lastVerifiedAt: undefined,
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
        category: 'REAL_ESTATE',
        propertyId: l.propertyId,
        sellerId: ownerUser?.id || l.sellerId || null,
        sellerName: ownerUser?.agent?.agencyName || ownerUser?.fullName || 'Mapstar Seller',
        sellerRole: ownerUser?.role || 'AGENT',
        sellerApprovalStatus: ownerUser?.agent?.approvalStatus || l.property?.agent?.approvalStatus || null,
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
        status: l.status as any,
        annualRent: l.annualRent,
        cautionFee: l.cautionFee,
        legalFee: l.legalFee,
        agentFee: l.agentFee,
        availableFrom: l.availableFrom ? l.availableFrom.toISOString() : new Date().toISOString(),
        lastRenewedAt: l.lastRenewedAt ? l.lastRenewedAt.toISOString() : (details as any)?.lastRenewedAt || undefined,
        vacatingDate: l.vacatingDate ? l.vacatingDate.toISOString() : undefined,
        comingSoon: l.comingSoon,
        featured: l.featured,
        physicallyVerified: l.physicallyVerified,
        lastVerifiedAt: l.lastVerifiedAt ? l.lastVerifiedAt.toISOString() : undefined,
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
  } catch (err: any) {
    console.error('GET /api/listings database error:', err)
    return NextResponse.json(
      { error: 'Failed to fetch listings from database' },
      { status: 500 }
    )
  }

  // Filtering
  if (city) results = results.filter((l) => l.city === city)
  if (area) results = results.filter((l) => l.area === area)
  if (type) results = results.filter((l) => l.propertyType === type)
  if (minRent !== null) results = results.filter((l) => l.annualRent >= minRent)
  if (maxRent !== null) results = results.filter((l) => l.annualRent <= maxRent)
  if (verified) results = results.filter((l) => l.physicallyVerified)
  if (featured) results = results.filter((l) => l.featured)
  if (fairPriceOnly) results = results.filter((l) => l.fairPriceBadge)
  if (has360) results = results.filter((l) => l.has360Tour)
  if (hasVideo) results = results.filter((l) => l.hasVideoWalkthrough)
  if (furnished) results = results.filter((l) => l.furnished)
  results = results.filter((l) => statuses.includes(l.status))

  switch (sort) {
    case 'price_asc':
      results.sort((a, b) => a.annualRent - b.annualRent)
      break
    case 'price_desc':
      results.sort((a, b) => b.annualRent - a.annualRent)
      break
    case 'distance':
      if (userLat !== null && userLng !== null) {
        results.sort((a, b) => {
          const da = haversine(userLat, userLng, a.latitude, a.longitude)
          const db = haversine(userLat, userLng, b.latitude, b.longitude)
          return da - db
        })
      }
      break
    case 'newest':
    default:
      // My Listings keeps DB creation order (newest first) so a just-posted
      // listing is immediately visible instead of buried below renewed ones.
      if (!mineOnly) {
        results.sort((a, b) => {
          if (Boolean(a.featured) !== Boolean(b.featured)) return a.featured ? -1 : 1
          const aTime = a.lastRenewedAt ? new Date(a.lastRenewedAt).getTime() : 0
          const bTime = b.lastRenewedAt ? new Date(b.lastRenewedAt).getTime() : 0
          return bTime - aTime
        })
      }
      break
  }

  const isPrivateCatalogRequest =
    mineOnly ||
    (statusParam ? statusParam.split(',').some((s) => s.trim() === 'DELISTED') : false)

  return NextResponse.json(
    {
      listings: results,
      count: results.length,
      fromDatabase: true,
    },
    {
      headers: isPrivateCatalogRequest
        ? { 'Cache-Control': 'private, no-store' }
        : { 'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60' },
    }
  )
}

/**
 * POST /api/listings
 * Create a new property listing directly in Supabase PostgreSQL via Prisma.
 */
export async function POST(req: NextRequest) {
  try {
    const user = await getUserSession()

    if (!user) {
      return NextResponse.json(
        { error: 'You must be logged in to post a property listing.' },
        { status: 401 }
      )
    }

    const limited = await limitListings(req, 'listings-post', 30, user.id)
    if (limited) return limited

    // Enforce listing permission by category:
    // - REAL_ESTATE: Only Admin or Agent with approvalStatus === 'APPROVED'
    // - CARS & Marketplace items: Any active registered user with selling privileges
    const body = await req.json().catch(() => ({}))
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
    }
    const category: ListingCategoryType = normalizeCategory(body.category)

    const dbUser = await db.user.findUnique({
      where: { id: user.id },
      select: {
        id: true,
        role: true,
        status: true,
        canSellCars: true,
        ninVerified: true,
        bvnVerified: true,
        agent: { select: { id: true, approvalStatus: true } },
      },
    })

    if (!dbUser || dbUser.status !== 'ACTIVE') {
      return NextResponse.json(
        { error: 'Your account is not active.' },
        { status: 403 }
      )
    }

    // Per-category listing privileges: each category needs its own admin
    // approval (ledger-backed). Users with no ledger rows keep legacy rules
    // (approved agents: houses; canSellCars: vehicles; any active: items).
    const categoryState = await getSellerCategoryState(user.id).catch(() => null)
    const canListThisCategory = canListCategoryForUser(
      {
        id: user.id,
        role: dbUser.role,
        canSellCars: dbUser.canSellCars,
        agentApprovalStatus: dbUser.agent?.approvalStatus || null,
      },
      category,
      categoryState
    )
    if (!canListThisCategory) {
      return NextResponse.json(
        {
          error:
            category === 'REAL_ESTATE'
              ? 'Only sellers approved for Houses and Administrators can publish house listings. Please apply for approval under "Me".'
              : 'Your account is not approved to list in this category yet. Apply for approval under "Me".',
        },
        { status: 403 }
      )
    }

    if (category === 'REAL_ESTATE') {
    } else if (category === 'CARS') {

      const {
        title,
        description = '',
        make,
        model,
        year,
        mileage,
        transmission,
        fuelType,
        condition,
        price,
        saleType = 'DIRECT_SALE',
        startingBid,
        bidIncrement,
        reservePrice,
        auctionEndsAt,
        city,
        state,
        area,
        photos = [],
        videoUrl = '',
      } = body

      const isAuction = saleType === 'AUCTION'
      const effectivePrice = isAuction ? Number(startingBid || price) : Number(price)

      if (!title || !make || !model || !year || !effectivePrice || effectivePrice <= 0 || !city) {
        return NextResponse.json(
          {
            error: isAuction
              ? 'Missing required vehicle auction fields (title, make, model, year, startingBid, city)'
              : 'Missing required vehicle fields (title, make, model, year, price, city)',
          },
          { status: 400 }
        )
      }

      if ((!Array.isArray(photos) || photos.length === 0) && !videoUrl) {
        return NextResponse.json(
          { error: 'At least one photo or video of the vehicle is required.' },
          { status: 400 }
        )
      }

      const resolvedAuctionEndsAt = isAuction
        ? (auctionEndsAt && !Number.isNaN(new Date(auctionEndsAt).getTime())
            ? new Date(auctionEndsAt).toISOString()
            : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString())
        : null

      const createdCar = await db.listing.create({
        data: {
          category: 'CARS',
          propertyId: null,
          sellerId: user.id,
          status: 'AVAILABLE',
          annualRent: effectivePrice,
          photoCount: photos.length,
          hasVideoWalkthrough: Boolean(videoUrl),
          photoUrlsJson: JSON.stringify(photos),
          videoUrl: videoUrl || null,
          details: {
            title: String(title).trim(),
            description: String(description || '').trim(),
            make: String(make).trim(),
            model: String(model).trim(),
            year: Number(year),
            mileage: mileage ? Number(mileage) : null,
            transmission: transmission || 'Automatic',
            fuelType: fuelType || 'Petrol',
            condition: condition || 'Foreign Used',
            saleType: isAuction ? 'AUCTION' : 'DIRECT_SALE',
            ...(isAuction
              ? {
                  startingBid: effectivePrice,
                  currentBid: effectivePrice,
                  bidIncrement: Math.max(1000, Number(bidIncrement) || 50000),
                  reservePrice: reservePrice ? Number(reservePrice) : null,
                  auctionEndsAt: resolvedAuctionEndsAt,
                  bidCount: 0,
                  bids: [],
                  highestBidderId: null,
                  highestBidderName: null,
                }
              : {}),
            city: String(city).trim(),
            state: String(state || city).trim(),
            area: String(area || city).trim(),
          },
        },
      })

      return NextResponse.json({
        success: true,
        listing: createdCar,
        message: isAuction
          ? 'Vehicle auction published successfully.'
          : 'Vehicle listing published successfully.',
      }, { status: 201 })
    } else {
      if (dbUser.role !== 'ADMIN' && !dbUser.canSellCars) {
        return NextResponse.json(
          { error: 'Marketplace listing privileges are currently suspended for this account.' },
          { status: 403 }
        )
      }

      const {
        title,
        description = '',
        subcategory = '',
        brand = '',
        condition = 'Brand New',
        deliveryOption = 'Local Pickup',
        negotiable = false,
        quantity = 1,
        price,
        city,
        state,
        area,
        photos = [],
        videoUrl = '',
      } = body

      const numericPrice = Number(price)
      if (!title || !numericPrice || numericPrice <= 0 || !city) {
        return NextResponse.json(
          { error: 'Missing required item fields (title, price, city)' },
          { status: 400 }
        )
      }

      if ((!Array.isArray(photos) || photos.length === 0) && !videoUrl) {
        return NextResponse.json(
          { error: 'At least one photo or video of the item is required.' },
          { status: 400 }
        )
      }

      const categoryMeta = getCategoryMeta(category)
      const createdItem = await db.listing.create({
        data: {
          category,
          propertyId: null,
          sellerId: user.id,
          status: 'AVAILABLE',
          annualRent: numericPrice,
          photoCount: photos.length,
          hasVideoWalkthrough: Boolean(videoUrl),
          photoUrlsJson: JSON.stringify(photos),
          videoUrl: videoUrl || null,
          details: {
            title: String(title).trim(),
            description: String(description || '').trim(),
            subcategory: String(subcategory || categoryMeta.subcategories[0] || categoryMeta.shortLabel).trim(),
            brand: String(brand || '').trim() || null,
            condition: String(condition || 'Brand New').trim(),
            deliveryOption: String(deliveryOption || 'Local Pickup').trim(),
            negotiable: Boolean(negotiable),
            quantity: Math.max(1, Number(quantity) || 1),
            city: String(city).trim(),
            state: String(state || city).trim(),
            area: String(area || city).trim(),
          },
        },
      })

      return NextResponse.json({
        success: true,
        listing: createdItem,
        message: `${categoryMeta.label} listing published successfully.`,
      }, { status: 201 })
    }

    const {
      title,
      description = '',
      propertyType,
      city,
      state,
      area,
      address,
      annualRent,
      agentFee: rawAgentFee,
      cautionFee,
      furnished,
      hasBorehole,
      hasPrepaidMeter,
      hasInsideToilet,
      hasCCTV,
      hasGenerator,
      hasWiFi,
      customAmenities = [],
      status,
      photos = [],
      videoUrl = '',
    } = body

    if (!title || !propertyType || !city || !area || !annualRent) {
      return NextResponse.json(
        { error: 'Missing required listing fields (title, propertyType, city, area, rent)' },
        { status: 400 }
      )
    }

    if ((!Array.isArray(photos) || photos.length === 0) && !videoUrl) {
      return NextResponse.json(
        { error: 'At least one photo or video is required to publish this listing.' },
        { status: 400 }
      )
    }

    const rentNumber = Number(annualRent)
    const cautionNumber = Number(cautionFee) || 0
    const agentFee = rawAgentFee !== undefined && rawAgentFee !== null && rawAgentFee !== ''
      ? Math.max(0, Number(rawAgentFee) || 0)
      : 0
    const sanitizedCustomAmenities = Array.isArray(customAmenities)
      ? customAmenities.map((a: any) => String(a).trim()).filter(Boolean).slice(0, 20)
      : []

    // Determine approximate coordinates with a slight random jitter
    const resolvedState = String(state || (city === 'Owerri' ? 'Imo' : city === 'Enugu' ? 'Enugu' : 'FCT Abuja')).trim()
    const baseCoords = AREA_COORDINATES[area] || AREA_COORDINATES[city] || getStateCenter(resolvedState)
    const jitterLat = (Math.random() - 0.5) * 0.008
    const jitterLng = (Math.random() - 0.5) * 0.008
    const finalLat = Number((baseCoords[0] + jitterLat).toFixed(6))
    const finalLng = Number((baseCoords[1] + jitterLng).toFixed(6))

    const propertyId = `prop_${Date.now()}`

    const newListing: MockListing = {
      id: `list_${Date.now()}`,
      category: 'REAL_ESTATE',
      propertyId,
      sellerId: user.id,
      sellerName: user.fullName || user.email,
      sellerRole: dbUser.role,
      sellerApprovalStatus: dbUser.agent?.approvalStatus || (dbUser.role === 'ADMIN' ? 'APPROVED' : null),
      details: sanitizedCustomAmenities.length > 0 ? { customAmenities: sanitizedCustomAmenities } : null,
      title: title.trim(),
      description: description.trim() || `${propertyType} listing in ${area}, ${city}.`,
      propertyType,
      city: city.trim(),
      state: resolvedState,
      area: area.trim(),
      address: address?.trim() || `${area}, ${city}`,
      latitude: finalLat,
      longitude: finalLng,
      bedrooms: propertyType.includes('TWO') ? 2 : propertyType.includes('THREE') ? 3 : 1,
      bathrooms: 1,
      toilets: 1,
      parkingSpaces: 1,
      furnished: !!furnished,
      hasBorehole: !!hasBorehole,
      hasPrepaidMeter: !!hasPrepaidMeter,
      hasInsideToilet: !!hasInsideToilet,
      hasCCTV: !!hasCCTV,
      hasGenerator: !!hasGenerator,
      hasWiFi: !!hasWiFi,
      status: status || 'AVAILABLE',
      annualRent: rentNumber,
      cautionFee: cautionNumber,
      legalFee: Math.round(rentNumber * 0.05),
      agentFee: agentFee,
      availableFrom: new Date().toISOString(),
      comingSoon: status === 'COMING_SOON',
      featured: false,
      physicallyVerified: false,
      photoCount: photos.length,
      has360Tour: false,
      hasVideoWalkthrough: Boolean(videoUrl),
      videoUrl: videoUrl || undefined,
      fairPriceBadge: true,
      inspectionCount: 0,
      rating: null,
      reviewsCount: 0,
      photoUrls: photos,
    }

    // Link approved agent profile (never create Landlord profile)
    let agentId: string | undefined = dbUser.agent?.id
    if (!agentId) {
      const agent = await db.agent.upsert({
        where: { userId: user.id },
        update: {},
        create: {
          userId: user.id,
          approvalStatus: dbUser.role === 'ADMIN' ? 'APPROVED' : 'PENDING',
          approvedAt: dbUser.role === 'ADMIN' ? new Date() : null,
          approvedBy: dbUser.role === 'ADMIN' ? user.email : null,
        },
      })
      agentId = agent.id
    }

    // Persist directly to Supabase PostgreSQL via Prisma
    await db.property.create({
      data: {
        id: propertyId,
        agentId,
        title: newListing.title,
        description: newListing.description,
        propertyType: newListing.propertyType as any,
        city: newListing.city,
        state: newListing.state,
        area: newListing.area,
        address: newListing.address,
        latitude: newListing.latitude,
        longitude: newListing.longitude,
        bedrooms: newListing.bedrooms,
        bathrooms: newListing.bathrooms,
        toilets: newListing.toilets,
        parkingSpaces: newListing.parkingSpaces,
        furnished: newListing.furnished,
        hasBorehole: newListing.hasBorehole,
        hasPrepaidMeter: newListing.hasPrepaidMeter,
        hasInsideToilet: newListing.hasInsideToilet,
        hasCCTV: newListing.hasCCTV,
        hasGenerator: newListing.hasGenerator,
        hasWiFi: newListing.hasWiFi,
        listings: {
          create: {
            id: newListing.id,
            category: 'REAL_ESTATE',
            sellerId: user.id,
            details: sanitizedCustomAmenities.length > 0 ? { customAmenities: sanitizedCustomAmenities } : undefined,
            status: newListing.status as any,
            annualRent: newListing.annualRent,
            cautionFee: newListing.cautionFee,
            legalFee: newListing.legalFee,
            agentFee: newListing.agentFee,
            comingSoon: newListing.comingSoon,
            featured: newListing.featured,
            physicallyVerified: false,
            fairPriceBadge: newListing.fairPriceBadge,
            photoUrlsJson: JSON.stringify(photos),
            videoUrl: videoUrl || null,
            hasVideoWalkthrough: Boolean(videoUrl),
          },
        },
      },
    })

    const response = NextResponse.json({ ok: true, listing: newListing, user })

    return response
  } catch (err: any) {
    console.error('POST /api/listings database error:', err)
    return NextResponse.json(
      { error: 'Failed to create listing in database' },
      { status: 500 }
    )
  }
}

/**
 * PATCH /api/listings
 * Allows admin to physically verify a listing and upgrade it to Grade III.
 */
export async function PATCH(req: NextRequest) {
  try {
    let adminSession = null
    let user = null
    try { adminSession = await getAdminSession() } catch {}
    try { user = await getUserSession() } catch {}
    const isAdmin = Boolean(adminSession || (user && user.role === 'ADMIN'))

    if (!isAdmin) {
      return NextResponse.json({ error: 'Administrator privileges required.' }, { status: 403 })
    }

    const limited = await limitListings(req, 'listings-patch', 60, user?.id)
    if (limited) return limited

    const body = await req.json().catch(() => ({}))
    const listingId = typeof body?.listingId === 'string' ? body.listingId.trim() : ''
    const action = typeof body?.action === 'string' ? body.action : ''

    if (!listingId || !LISTING_ID_RE.test(listingId)) {
      return NextResponse.json({ error: 'Valid listingId is required' }, { status: 400 })
    }

    if (action === 'UPGRADE_GRADE_III' || action === 'PHYSICALLY_CONFIRM') {
      const updated = await db.listing.update({
        where: { id: listingId },
        data: {
          physicallyVerified: true,
          lastVerifiedAt: new Date(),
        },
        include: {
          property: true,
        },
      })

      return NextResponse.json({
        success: true,
        message: `Listing "${updated.property?.title || listingId}" successfully upgraded to Grade III (Physically Confirmed by Mapstar).`,
        listingId: updated.id,
        physicallyVerified: true,
        grade: 'GRADE_III',
      })
    }

    return NextResponse.json({ error: 'Unrecognized action' }, { status: 400 })
  } catch (err: any) {
    console.error('PATCH /api/listings error:', err)
    return NextResponse.json({ error: 'Failed to update listing' }, { status: 500 })
  }
}

/**
 * DELETE /api/listings?listingId=<id>
 * Allows listing owner or administrator to delist/delete a listing.
 */
export async function DELETE(req: NextRequest) {
  try {
    let adminSession = null
    let user = null
    try { adminSession = await getAdminSession() } catch {}
    try { user = await getUserSession() } catch {}
    const isAdmin = Boolean(adminSession || (user && user.role === 'ADMIN'))

    if (!isAdmin && !user) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 })
    }

    const limited = await limitListings(req, 'listings-delete', 60, user?.id)
    if (limited) return limited

    const { searchParams } = new URL(req.url)
    const listingId = searchParams.get('listingId')?.trim()
    if (!listingId || !LISTING_ID_RE.test(listingId)) {
      return NextResponse.json({ error: 'Valid listingId is required' }, { status: 400 })
    }

    // Explicit select (not bare findUnique): a bare query selects every
    // scalar column, so a not-yet-migrated column (e.g. lastRenewedAt)
    // would fail delisting entirely with P2022.
    const existing = await db.listing.findUnique({
      where: { id: listingId },
      select: {
        id: true,
        sellerId: true,
        status: true,
        property: {
          select: {
            agent: { select: { userId: true } },
            landlord: { select: { userId: true } },
          },
        },
      },
    })

    if (!existing) {
      return NextResponse.json({ error: 'Listing not found' }, { status: 404 })
    }

    const ownerUserId =
      existing.sellerId ||
      existing.property?.agent?.userId ||
      existing.property?.landlord?.userId

    if (!isAdmin && (!user || ownerUserId !== user.id)) {
      return NextResponse.json(
        { error: 'Forbidden: You can only delete your own listings.' },
        { status: 403 }
      )
    }

    // select only id in the result so a not-yet-migrated column
    // (e.g. lastRenewedAt) cannot fail the RETURNING clause with P2022.
    await db.listing.update({
      where: { id: listingId },
      data: { status: 'DELISTED' },
      select: { id: true },
    })

    return NextResponse.json({
      success: true,
      message: 'Listing has been delisted.',
      listingId,
    })
  } catch (err: any) {
    console.error('DELETE /api/listings error:', err)
    return NextResponse.json({ error: 'Failed to delete listing' }, { status: 500 })
  }
}

function haversine(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLng = ((lng2 - lng1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(a))
}
