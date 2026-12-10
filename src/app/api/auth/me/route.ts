import { NextResponse } from 'next/server'
import { getUserSession } from '@/lib/user-auth'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'

/**
 * GET /api/auth/me
 * Returns current authenticated user or { user: null }
 */
export async function GET() {
  try {
    const user = await getUserSession()
    if (!user) {
      return NextResponse.json({ ok: true, user: null })
    }

    const dbUser = await db.user.findUnique({
      where: { id: user.id },
      select: {
        canSellCars: true,
        role: true,
        status: true,
        agent: { select: { approvalStatus: true } },
      },
    }).catch(() => null)

    return NextResponse.json({
      ok: true,
      user: {
        ...user,
        role: (dbUser?.role as any) || user.role,
        status: (dbUser?.status as any) || user.status,
        canSellCars: dbUser?.canSellCars ?? true,
        agentApprovalStatus: (dbUser?.agent?.approvalStatus as any) || null,
      },
    })
  } catch (error: any) {
    return NextResponse.json({ ok: false, user: null })
  }
}
