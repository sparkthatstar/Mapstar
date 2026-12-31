import { NextRequest, NextResponse } from 'next/server'
import { getUserSession } from '@/lib/user-auth'
import { db } from '@/lib/db'
import { resolveApprovedCategories } from '@/lib/seller-categories'
import { checkRateLimit } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

/**
 * GET /api/auth/me
 * Returns current authenticated user or { user: null }
 */
export async function GET(req: NextRequest) {
  const limit = await checkRateLimit(req, {
    prefix: 'auth-me',
    maxAttempts: 300,
    windowMs: 60 * 1000,
  })
  if (!limit.allowed) {
    return NextResponse.json(
      { ok: false, error: 'Too many requests. Please wait a moment.' },
      {
        status: 429,
        headers: {
          'Retry-After': String(limit.retryAfterSeconds),
          'Cache-Control': 'no-store',
        },
      }
    )
  }

  try {
    const user = await getUserSession()
    if (!user) {
      return NextResponse.json(
        { ok: true, user: null },
        { headers: { 'Cache-Control': 'no-store' } }
      )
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

    return NextResponse.json(
      {
        ok: true,
        user: {
          ...user,
          role: (dbUser?.role as any) || user.role,
          status: (dbUser?.status as any) || user.status,
          canSellCars: dbUser?.canSellCars ?? true,
          agentApprovalStatus: (dbUser?.agent?.approvalStatus as any) || (user as any).agentApprovalStatus || null,
          approvedCategories: await resolveApprovedCategories({
            id: user.id,
            role: (dbUser?.role as any) || user.role,
            canSellCars: dbUser?.canSellCars ?? true,
            agentApprovalStatus:
              (dbUser?.agent?.approvalStatus as any) ||
              (user as any).agentApprovalStatus ||
              null,
          }).catch(() => [] as string[]),
        },
      },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  } catch (error: any) {
    return NextResponse.json(
      { ok: false, user: null },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  }
}
