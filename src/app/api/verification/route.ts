import { NextRequest, NextResponse } from 'next/server'
import { getUserSession } from '@/lib/user-auth'
import {
  submitVerificationApplication,
  getUserVerificationApplications,
} from '@/lib/verification'
import { checkRateLimit } from '@/lib/rate-limit'
import { LISTING_CATEGORIES, type ListingCategoryType } from '@/lib/categories'
import { setSellerCategoryStatus } from '@/lib/seller-categories'

export const dynamic = 'force-dynamic'

const ALLOWED_VERIFICATION_TYPES = new Set(['IDENTITY', 'AGENT', 'LANDLORD'])

function cleanField(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

/**
 * GET /api/verification
 * Returns current user's submitted verification applications.
 */
export async function GET(req?: NextRequest) {
  const user = await getUserSession()
  if (!user) {
    return NextResponse.json({ error: 'Please log in to view verification status' }, { status: 401 })
  }
  if (req) {
    const limit = await checkRateLimit(req, {
      prefix: 'verification-get',
      maxAttempts: 90,
      windowMs: 60 * 1000,
      identifier: user.id,
    })
    if (!limit.allowed) {
      return NextResponse.json(
        { error: 'Too many requests. Please wait a moment.' },
        { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
      )
    }
  }

  try {
    const apps = await getUserVerificationApplications(user.id)
    return NextResponse.json({
      success: true,
      applications: apps,
      userStatus: {
        ninVerified: !!user.ninVerified,
        bvnVerified: !!user.bvnVerified,
        role: user.role,
      },
    })
  } catch (err: any) {
    console.error('[API /api/verification GET error]', err)
    return NextResponse.json({ error: 'Failed to fetch verification status' }, { status: 500 })
  }
}

/**
 * POST /api/verification
 * Body: { type: 'IDENTITY' | 'LANDLORD' | 'AGENT', nin, bvn, businessName, propertyOrOfficeAddress, notes }
 */
export async function POST(req: NextRequest) {
  const user = await getUserSession()
  if (!user) {
    return NextResponse.json({ error: 'Please log in to apply for verification' }, { status: 401 })
  }

  const limit = await checkRateLimit(req, {
    prefix: 'verification-submit',
    maxAttempts: 10,
    windowMs: 15 * 60 * 1000,
    identifier: user.id,
  })
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many verification attempts. Please wait before trying again.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
    )
  }

  try {
    const body = await req.json().catch(() => ({}))
    const type = body?.type === undefined ? 'IDENTITY' : body.type
    if (typeof type !== 'string' || !ALLOWED_VERIFICATION_TYPES.has(type)) {
      return NextResponse.json({ error: 'Invalid verification type.' }, { status: 400 })
    }

    const ninRaw = body?.nin
    const bvnRaw = body?.bvn
    if (ninRaw !== undefined && ninRaw !== null && ninRaw !== '' && typeof ninRaw !== 'string') {
      return NextResponse.json({ error: 'NIN must be an 11-digit number.' }, { status: 400 })
    }
    if (bvnRaw !== undefined && bvnRaw !== null && bvnRaw !== '' && typeof bvnRaw !== 'string') {
      return NextResponse.json({ error: 'BVN must be an 11-digit number.' }, { status: 400 })
    }

    const ninDigits = typeof ninRaw === 'string' ? ninRaw.replace(/\s+/g, '') : ''
    const bvnDigits = typeof bvnRaw === 'string' ? bvnRaw.replace(/\s+/g, '') : ''

    if (ninDigits && !/^\d{11}$/.test(ninDigits)) {
      return NextResponse.json({ error: 'NIN must be an 11-digit number.' }, { status: 400 })
    }

    if (bvnDigits && !/^\d{11}$/.test(bvnDigits)) {
      return NextResponse.json({ error: 'BVN must be an 11-digit number.' }, { status: 400 })
    }

    const requestedCategories: ListingCategoryType[] = Array.isArray(body?.categories)
      ? (body.categories as unknown[]).filter(
          (c): c is ListingCategoryType =>
            typeof c === 'string' && (LISTING_CATEGORIES as string[]).includes(c)
        )
      : []

    const businessName = cleanField(body?.businessName, 120)
    const propertyOrOfficeAddress = cleanField(body?.propertyOrOfficeAddress, 300)
    const notes = cleanField(body?.notes, 1000)

    const normalizedType = (type === 'LANDLORD' ? 'AGENT' : type) as 'IDENTITY' | 'AGENT'

    const application = await submitVerificationApplication({
      userId: user.id,
      userEmail: user.email,
      fullName: user.fullName || user.email,
      phone: user.phone || undefined,
      type: normalizedType,
      nin: ninDigits || undefined,
      bvn: bvnDigits || undefined,
      businessName: businessName || undefined,
      propertyOrOfficeAddress: propertyOrOfficeAddress || undefined,
      notes: notes || undefined,
    })

    if (normalizedType === 'AGENT') {
      const { db } = await import('@/lib/db')
      const existingAgent = await db.agent
        .findUnique({
          where: { userId: user.id },
          select: { approvalStatus: true },
        })
        .catch(() => null)
      // Never downgrade an already-approved agent back to PENDING on re-apply.
      const keepApproved = existingAgent?.approvalStatus === 'APPROVED'
      await db.agent.upsert({
        where: { userId: user.id },
        update: {
          approvalStatus: keepApproved ? undefined : 'PENDING',
          agencyName: businessName || undefined,
          bio: notes || undefined,
          rejectionReason: keepApproved ? undefined : null,
        },
        create: {
          userId: user.id,
          approvalStatus: 'PENDING',
          agencyName: businessName || null,
          bio: notes || null,
        },
      })

      // Per-category privileges: record a PENDING ledger entry for every
      // category the applicant intends to list into. Admins approve per
      // category in Star Power → Applications to Sell.
      for (const category of requestedCategories) {
        await setSellerCategoryStatus({
          userId: user.id,
          category,
          status: 'PENDING',
          updatedBy: user.email,
        }).catch(() => {})
      }
    }

    return NextResponse.json({
      success: true,
      message: 'Verification application submitted successfully. Mapstar administrators will process it shortly.',
      application,
    })
  } catch (err: any) {
    console.error('[API /api/verification POST error]', err)
    return NextResponse.json({ error: 'Failed to submit verification application' }, { status: 500 })
  }
}
