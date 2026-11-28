import { NextRequest, NextResponse } from 'next/server'
import {
  getUserSession,
  createUserSessionCookie,
  USER_COOKIE_NAME,
  USER_COOKIE_OPTIONS,
} from '@/lib/user-auth'
import { approvePersonaVerification } from '@/lib/verification'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'

/**
 * POST /api/verification/persona/complete
 * Called when Persona verification client flow successfully completes.
 */
export async function POST(req: NextRequest) {
  const user = await getUserSession()
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const body = await req.json().catch(() => ({}))
    const { inquiryId, status } = body

    await approvePersonaVerification({
      userId: user.id,
      inquiryId,
      status: status || 'completed',
    })

    const updatedDbUser = await db.user.findUnique({
      where: { id: user.id },
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        role: true,
        ninVerified: true,
        bvnVerified: true,
        avatarUrl: true,
        createdAt: true,
        updatedAt: true,
      },
    })

    const updatedUser = updatedDbUser
      ? {
          id: updatedDbUser.id,
          email: updatedDbUser.email,
          fullName: updatedDbUser.fullName,
          phone: updatedDbUser.phone,
          role: updatedDbUser.role as any,
          ninVerified: !!updatedDbUser.ninVerified,
          bvnVerified: !!updatedDbUser.bvnVerified,
          avatarUrl: updatedDbUser.avatarUrl,
          createdAt: updatedDbUser.createdAt.toISOString(),
          updatedAt: updatedDbUser.updatedAt.toISOString(),
        }
      : {
          ...user,
          ninVerified: true,
          bvnVerified: true,
        }

    const response = NextResponse.json({
      success: true,
      user: updatedUser,
      message: 'Persona identity verification completed successfully. Credibility badge activated.',
    })

    const newCookie = createUserSessionCookie(updatedUser)
    response.cookies.set(USER_COOKIE_NAME, newCookie, USER_COOKIE_OPTIONS)

    return response
  } catch (err: any) {
    console.error('Error completing Persona verification:', err)
    return NextResponse.json(
      { error: err.message || 'Failed to update verification status' },
      { status: 500 }
    )
  }
}
