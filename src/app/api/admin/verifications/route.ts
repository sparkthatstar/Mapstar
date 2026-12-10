import { NextRequest, NextResponse } from 'next/server'
import { getAdminSession } from '@/lib/admin-auth'
import { getUserSession } from '@/lib/user-auth'
import {
  getAllVerificationApplications,
  processVerificationApplication,
} from '@/lib/verification'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'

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
 * (Identity verification is processed automatically via Persona API).
 */
export async function GET() {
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
      include: {
        landlord: {
          include: {
            properties: { select: { id: true } },
          },
        },
        agent: {
          include: {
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

    return NextResponse.json({
      success: true,
      applications: listingApplications,
      listingApplications,
      verifiedAccounts,
      count: listingApplications.length,
      pendingCount: listingApplications.filter((a) => a.status === 'PENDING').length,
    })
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Failed to fetch listing applications' }, { status: 500 })
  }
}

/**
 * POST /api/admin/verifications
 * Body: { applicationId, action, userId }
 */
export async function POST(req: NextRequest) {
  const auth = await verifyIsAdmin()
  if (!auth.isAuthorized) {
    return NextResponse.json({ error: 'Unauthorized — administrator privileges required' }, { status: 401 })
  }

  try {
    const body = await req.json()
    const { applicationId, action, userId } = body

    if (action === 'REVOKE_USER' && userId) {
      await db.user.update({
        where: { id: userId },
        data: { role: 'TENANT' },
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
        message: 'Listing privileges revoked. User reverted to Tenant.',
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

    if (!applicationId || !action) {
      return NextResponse.json({ error: 'applicationId and action are required' }, { status: 400 })
    }

    const result = await processVerificationApplication({
      applicationId,
      action,
      adminEmail: auth.email || process.env.ADMIN_EMAIL || 'admin@mapstar.ng',
    })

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
        await db.agent.upsert({
          where: { userId: app.userId },
          update: {
            approvalStatus: isApprove ? 'APPROVED' : 'REJECTED',
            approvedAt: isApprove ? new Date() : null,
            approvedBy: isApprove ? (auth.email || 'admin') : null,
            rejectionReason: isReject ? (body.rejectionReason || 'Application rejected by administrator') : null,
          },
          create: {
            userId: app.userId,
            approvalStatus: isApprove ? 'APPROVED' : 'REJECTED',
            approvedAt: isApprove ? new Date() : null,
            approvedBy: isApprove ? (auth.email || 'admin') : null,
            rejectionReason: isReject ? (body.rejectionReason || 'Application rejected by administrator') : null,
            agencyName: app.businessName || null,
          },
        })
      }
    }

    return NextResponse.json(result)
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Failed to process application' }, { status: 500 })
  }
}
