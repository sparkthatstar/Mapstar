import { NextRequest, NextResponse } from 'next/server'
import { getAdminSession } from '@/lib/admin-auth'
import { getUserSession } from '@/lib/user-auth'
import {
  getAllVerificationApplications,
  processVerificationApplication,
} from '@/lib/verification'
import { db } from '@/lib/db'
import { LISTING_CATEGORIES, type ListingCategoryType } from '@/lib/categories'
import {
  getSellerCategoryState,
  setSellerCategoryStatus,
} from '@/lib/seller-categories'
import { checkRateLimit } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

async function limitAdminReq(req: NextRequest, prefix: string, max = 120): Promise<NextResponse | null> {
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

const PROCESS_ACTIONS = new Set([
  'APPROVE_NIN',
  'APPROVE_BVN',
  'APPROVE_ALL',
  'APPROVE_LANDLORD',
  'APPROVE_AGENT',
  'REJECT',
  'REVOKE',
])

async function verifyIsAdmin(): Promise<{ isAuthorized: boolean; email?: string }> {
  const session = await getAdminSession()
  if (session) return { isAuthorized: true, email: session.email }

  const user = await getUserSession()
  if (user && user.role === 'ADMIN') return { isAuthorized: true, email: user.email }

  return { isAuthorized: false }
}

/**
 * GET /api/admin/verifications
 * Returns Applications to List Properties and Verified Agents & Landlords.
 * (Identity verification applications are reviewed by admins here).
 */
export async function GET(req: NextRequest) {
  const limited = await limitAdminReq(req, 'admin-verifications-get')
  if (limited) return limited
  const auth = await verifyIsAdmin()
  if (!auth.isAuthorized) {
    return NextResponse.json({ error: 'Unauthorized — administrator privileges required' }, { status: 401 })
  }

  try {
    const allApps = await getAllVerificationApplications()

    // 1. Applications to list properties (Landlord / Agent)
    const listingApplications = allApps.filter((a) => a.type === 'LANDLORD' || a.type === 'AGENT')

    // 2. Approved Property Agents (and legacy LANDLORD/AGENT accounts)
    const verifiedUsers = await db.user.findMany({
      where: {
        OR: [
          { agent: { is: { approvalStatus: 'APPROVED' } } },
          { role: { in: ['LANDLORD', 'AGENT'] } },
        ],
      },
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        role: true,
        ninVerified: true,
        bvnVerified: true,
        updatedAt: true,
        landlord: {
          select: {
            properties: { select: { id: true } },
          },
        },
        agent: {
          select: {
            properties: { select: { id: true } },
          },
        },
      },
      orderBy: { updatedAt: 'desc' },
    })

    const verifiedAccounts = verifiedUsers.map((u) => {
      const isIdentityVerified = Boolean(u.ninVerified || u.bvnVerified)
      const propertiesCount =
        u.role === 'LANDLORD'
          ? u.landlord?.properties?.length || 0
          : u.agent?.properties?.length || 0

      // Match last application if any
      const matchingApp = listingApplications.find((a) => a.userId === u.id)

      return {
        id: u.id,
        email: u.email,
        fullName: u.fullName || u.email,
        phone: u.phone,
        role: u.role,
        isIdentityVerified,
        ninVerified: u.ninVerified,
        bvnVerified: u.bvnVerified,
        propertiesCount,
        applicationId: matchingApp?.id,
        businessName: matchingApp?.businessName,
        propertyOrOfficeAddress: matchingApp?.propertyOrOfficeAddress,
        approvedAt: matchingApp?.reviewedAt || u.updatedAt,
      }
    })

    // Enrich each application with its per-category privilege state
    // (latest ledger row per user+category wins).
    const categoryRows = await db.chatMessage
      .findMany({
        where: { channelId: 'system-seller-categories' },
        orderBy: { createdAt: 'desc' },
        take: 5000,
        select: { content: true },
      })
      .catch(() => [] as Array<{ content: string }>)
    const latestByUserCat = new Map<string, string>()
    for (const r of categoryRows as Array<{ content: string }>) {
      try {
        const p = JSON.parse(r.content)
        if (!p.userId || !p.category) continue
        const key = `${p.userId}:${p.category}`
        if (!latestByUserCat.has(key)) latestByUserCat.set(key, String(p.status || ''))
      } catch {}
    }
    const enrichedApplications = listingApplications.map((a: any) => {
      const pending: string[] = []
      const approved: string[] = []
      const rejected: string[] = []
      for (const cat of LISTING_CATEGORIES) {
        const s = latestByUserCat.get(`${a.userId}:${cat}`)
        if (s === 'PENDING') pending.push(cat)
        else if (s === 'APPROVED') approved.push(cat)
        else if (s === 'REJECTED') rejected.push(cat)
      }
      return { ...a, categoryApprovals: { pending, approved, rejected } }
    })

    return NextResponse.json({
      success: true,
      applications: enrichedApplications,
      listingApplications: enrichedApplications,
      verifiedAccounts,
      count: listingApplications.length,
      pendingCount: listingApplications.filter((a) => a.status === 'PENDING').length,
    })
  } catch (err: any) {
    console.error('Failed to fetch verification applications:', err)
    return NextResponse.json({ error: 'Failed to fetch listing applications' }, { status: 500 })
  }
}

/**
 * POST /api/admin/verifications
 * Body: { applicationId, action, userId }
 */
export async function POST(req: NextRequest) {
  const limited = await limitAdminReq(req, 'admin-verifications-post', 60)
  if (limited) return limited
  const auth = await verifyIsAdmin()
  if (!auth.isAuthorized) {
    return NextResponse.json({ error: 'Unauthorized — administrator privileges required' }, { status: 401 })
  }

  try {
    const body = await req.json().catch(() => ({}))
    const { applicationId, action, userId } = body || {}

    if (typeof action !== 'string' || !action.trim()) {
      return NextResponse.json({ error: 'Action is required' }, { status: 400 })
    }

    const validTargetActions = new Set([
      'GRANT_USER',
      'REVOKE_USER',
      'APPROVE_CATEGORY',
      'REJECT_CATEGORY',
      'CLEAR_QUEUE',
      ...PROCESS_ACTIONS,
    ])
    if (!validTargetActions.has(action)) {
      return NextResponse.json({ error: 'Unsupported verification action' }, { status: 400 })
    }

    if (action === 'REVOKE_USER' || action === 'GRANT_USER') {
      if (typeof userId !== 'string' || !userId.trim()) {
        return NextResponse.json({ error: 'Valid userId is required' }, { status: 400 })
      }
      const targetUser = await db.user.findUnique({
        where: { id: userId },
        select: { id: true, role: true },
      })
      if (!targetUser) {
        return NextResponse.json({ error: 'User not found' }, { status: 404 })
      }
      if (targetUser.role === 'ADMIN') {
        return NextResponse.json(
          { error: 'Administrator accounts cannot be modified through verification actions.' },
          { status: 400 }
        )
      }
    }

    if (applicationId !== undefined && (typeof applicationId !== 'string' || applicationId.length > 100)) {
      return NextResponse.json({ error: 'Invalid applicationId' }, { status: 400 })
    }

    if (action === 'REVOKE_USER' && userId) {
      await db.user.update({
        where: { id: userId },
        data: { role: 'MEMBER' },
      })
      await db.agent.updateMany({
        where: { userId },
        data: {
          approvalStatus: 'REJECTED',
          approvedAt: null,
          approvedBy: null,
          rejectionReason: 'Listing privileges revoked by administrator',
        },
      })
      if (applicationId) {
        await db.verificationApplication.update({
          where: { id: applicationId },
          data: { status: 'REVOKED', reviewedAt: new Date(), reviewedBy: auth.email },
        })
      } else {
        await db.verificationApplication.updateMany({
          where: {
            userId,
            type: { in: ['LANDLORD', 'AGENT'] },
            status: 'APPROVED',
          },
          data: { status: 'REVOKED', reviewedAt: new Date(), reviewedBy: auth.email },
        })
      }
      return NextResponse.json({
        success: true,
        message: 'Listing privileges revoked. User reverted to Member.',
      })
    }

    if (action === 'GRANT_USER' && userId) {
      const targetRole = body.role === 'AGENT' ? 'AGENT' : 'LANDLORD'
      await db.user.update({
        where: { id: userId },
        data: { role: targetRole },
      })
      return NextResponse.json({
        success: true,
        role: targetRole,
        message: `Listing privileges granted as ${targetRole}.`,
      })
    }

    if (action === 'CLEAR_QUEUE') {
      const pendingApps = await db.verificationApplication.findMany({
        where: { type: { in: ['LANDLORD', 'AGENT'] }, status: 'PENDING' },
        select: { id: true, userId: true },
      })
      const affectedUserIds = [...new Set(pendingApps.map((a) => a.userId))]
      for (const uid of affectedUserIds) {
        const state = await getSellerCategoryState(uid).catch(() => null)
        if (state) {
          for (const [cat, st] of state.byCategory) {
            if (st === 'PENDING') {
              await setSellerCategoryStatus({
                userId: uid,
                category: cat,
                status: 'CLEARED',
                updatedBy: auth.email,
              }).catch(() => {})
            }
          }
        }
      }
      if (pendingApps.length > 0) {
        await db.verificationApplication
          .deleteMany({ where: { id: { in: pendingApps.map((a) => a.id) } } })
          .catch(() => {})
      }
      if (affectedUserIds.length > 0) {
        await db.agent
          .updateMany({
            where: { userId: { in: affectedUserIds }, approvalStatus: 'PENDING' },
            data: {
              approvalStatus: 'REJECTED',
              rejectionReason: 'Application queue cleared by administrator',
            },
          })
          .catch(() => {})
      }
      return NextResponse.json({
        success: true,
        clearedCount: pendingApps.length,
        message: `Cleared ${pendingApps.length} pending application(s) from the review queue.`,
      })
    }

    if (action === 'APPROVE_CATEGORY' || action === 'REJECT_CATEGORY') {
      const category = body?.category
      if (!applicationId || typeof applicationId !== 'string') {
        return NextResponse.json({ error: 'applicationId is required' }, { status: 400 })
      }
      if (
        typeof category !== 'string' ||
        !(LISTING_CATEGORIES as string[]).includes(category)
      ) {
        return NextResponse.json({ error: 'Valid category is required' }, { status: 400 })
      }
      const appRow = await db.verificationApplication.findUnique({
        where: { id: applicationId },
        select: { userId: true, type: true },
      })
      if (!appRow) {
        return NextResponse.json({ error: 'Application not found' }, { status: 404 })
      }
      const cat = category as ListingCategoryType
      const status = action === 'APPROVE_CATEGORY' ? 'APPROVED' : 'REJECTED'
      await setSellerCategoryStatus({
        userId: appRow.userId,
        category: cat,
        status: status as 'APPROVED' | 'REJECTED',
        updatedBy: auth.email,
      })
      if (status === 'APPROVED') {
        await db.user
          .update({
            where: { id: appRow.userId },
            data: { role: 'AGENT', ninVerified: true, bvnVerified: true } as any,
          })
          .catch(() => {})
        await db.agent
          .upsert({
            where: { userId: appRow.userId },
            update: {
              approvalStatus: 'APPROVED',
              approvedAt: new Date(),
              approvedBy: auth.email || 'admin',
              rejectionReason: null,
            },
            create: {
              userId: appRow.userId,
              approvalStatus: 'APPROVED',
              approvedAt: new Date(),
              approvedBy: auth.email || 'admin',
            },
          })
          .catch(() => {})
      }
      // Settle the application once no categories remain pending for the user.
      const stateAfter = await getSellerCategoryState(appRow.userId).catch(() => null)
      if (stateAfter) {
        const vals = [...stateAfter.byCategory.values()]
        if (!vals.includes('PENDING')) {
          await db.verificationApplication
            .update({
              where: { id: applicationId },
              data: {
                status: vals.includes('APPROVED') ? 'APPROVED' : 'REJECTED',
                reviewedAt: new Date(),
                reviewedBy: auth.email,
              },
            })
            .catch(() => {})
        }
      }
      return NextResponse.json({
        success: true,
        category: cat,
        status,
        message: `${cat} ${status.toLowerCase()} for seller.`,
      })
    }

    if (!applicationId || !action) {
      return NextResponse.json({ error: 'applicationId and action are required' }, { status: 400 })
    }

    const result = await processVerificationApplication({
      applicationId,
      action: action as any,
      adminEmail: auth.email || process.env.ADMIN_EMAIL || 'admin@mapstar.ng',
    })

    if (!result.success) {
      return NextResponse.json({ error: result.message || 'Verification action failed' }, { status: 400 })
    }

    // Sync Agent.approvalStatus when an AGENT/LANDLORD listing application is approved or rejected
    const app = await db.verificationApplication.findUnique({
      where: { id: applicationId },
      select: { userId: true, type: true, businessName: true },
    })
    if (app && (app.type === 'AGENT' || app.type === 'LANDLORD')) {
      const normalizedAction = String(action).toUpperCase()
      const isApprove = normalizedAction.startsWith('APPROVE')
      const isReject = normalizedAction.startsWith('REJECT')
      if (isApprove || isReject) {
        const rejectionReason =
          typeof body.rejectionReason === 'string'
            ? body.rejectionReason.trim().slice(0, 500)
            : null
        await db.agent.upsert({
          where: { userId: app.userId },
          update: {
            approvalStatus: isApprove ? 'APPROVED' : 'REJECTED',
            approvedAt: isApprove ? new Date() : null,
            approvedBy: isApprove ? (auth.email || 'admin') : null,
            rejectionReason: isReject ? (rejectionReason || 'Application rejected by administrator') : null,
          },
          create: {
            userId: app.userId,
            approvalStatus: isApprove ? 'APPROVED' : 'REJECTED',
            approvedAt: isApprove ? new Date() : null,
            approvedBy: isApprove ? (auth.email || 'admin') : null,
            rejectionReason: isReject ? (rejectionReason || 'Application rejected by administrator') : null,
            agencyName: app.businessName || null,
          },
        })
      }
    }

    return NextResponse.json(result)
  } catch (err: any) {
    console.error('Failed to process application:', err)
    return NextResponse.json({ error: 'Failed to process application' }, { status: 500 })
  }
}
