import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getAdminSession } from '@/lib/admin-auth'
import { getUserSession } from '@/lib/user-auth'
import { computeAgentMIS } from '@/lib/integrity/score'

export const dynamic = 'force-dynamic'

const SEVERITY_DEFAULTS: Record<string, number> = {
  MINOR: 10,
  MAJOR: 40,
  SERIOUS: 100,
  SEVERE_FRAUD: 200,
}

async function requireAdmin(): Promise<{ ok: boolean; label: string }> {
  const admin = await getAdminSession().catch(() => null)
  if (admin) return { ok: true, label: admin.email || 'admin' }
  const user = await getUserSession().catch(() => null)
  if (user && user.role === 'ADMIN') return { ok: true, label: user.email || user.id }
  return { ok: false, label: '' }
}

/**
 * GET /api/admin/integrity?userId=<id>
 * Admin-only view of MIS score, snapshots, and confirmed penalties.
 */
export async function GET(req: NextRequest) {
  const auth = await requireAdmin()
  if (!auth.ok) {
    return NextResponse.json({ error: 'Administrator privileges required.' }, { status: 401 })
  }

  const userId = new URL(req.url).searchParams.get('userId')?.trim()
  if (!userId) {
    return NextResponse.json({ error: 'userId is required' }, { status: 400 })
  }

  const [integrity, penalties, snapshots] = await Promise.all([
    computeAgentMIS(userId),
    (db as any).integrityPenalty
      ?.findMany?.({ where: { userId }, orderBy: { confirmedAt: 'desc' }, take: 25 })
      .catch(() => []) ?? Promise.resolve([]),
    (db as any).integrityScoreSnapshot
      ?.findMany?.({ where: { userId }, orderBy: { computedAt: 'desc' }, take: 20 })
      .catch(() => []) ?? Promise.resolve([]),
  ])

  return NextResponse.json({ ok: true, integrity, penalties, snapshots })
}

/**
 * POST /api/admin/integrity
 * Body:
 *  - action: 'ISSUE_PENALTY' | 'REVOKE_PENALTY' | 'RECOMPUTE'
 */
export async function POST(req: NextRequest) {
  const auth = await requireAdmin()
  if (!auth.ok) {
    return NextResponse.json({ error: 'Administrator privileges required.' }, { status: 401 })
  }

  const body = await req.json().catch(() => ({}))
  const action = String(body.action || '').trim()

  if (action === 'ISSUE_PENALTY') {
    const userId = String(body.userId || '').trim()
    const severity = String(body.severity || '').toUpperCase()
    const reason = String(body.reason || '').trim()
    if (!userId || !SEVERITY_DEFAULTS[severity] || reason.length < 5) {
      return NextResponse.json(
        { error: 'userId, valid severity (MINOR|MAJOR|SERIOUS|SEVERE_FRAUD), and reason (min 5 chars) are required' },
        { status: 400 }
      )
    }

    const deduction =
      severity === 'SEVERE_FRAUD' && Number(body.deduction) >= 150
        ? Math.round(Number(body.deduction))
        : SEVERITY_DEFAULTS[severity]

    const penalty = await (db as any).integrityPenalty.create({
      data: {
        userId,
        severity,
        deduction,
        reason,
        confirmedBy: auth.label,
      },
    })

    const integrity = await computeAgentMIS(userId)
    return NextResponse.json({ ok: true, penalty, integrity }, { status: 201 })
  }

  if (action === 'REVOKE_PENALTY') {
    const penaltyId = String(body.penaltyId || '').trim()
    const appealNotes = typeof body.appealNotes === 'string' ? body.appealNotes.trim() : undefined
    if (!penaltyId) {
      return NextResponse.json({ error: 'penaltyId is required' }, { status: 400 })
    }

    const updated = await (db as any).integrityPenalty.update({
      where: { id: penaltyId },
      data: {
        revokedAt: new Date(),
        revokedBy: auth.label,
        appealStatus: 'UPHELD',
        appealNotes,
      },
    })

    const integrity = await computeAgentMIS(updated.userId)
    return NextResponse.json({ ok: true, penalty: updated, integrity })
  }

  if (action === 'RECOMPUTE') {
    const userId = String(body.userId || '').trim()
    if (!userId) return NextResponse.json({ error: 'userId is required' }, { status: 400 })
    const integrity = await computeAgentMIS(userId)
    return NextResponse.json({ ok: true, integrity })
  }

  return NextResponse.json({ error: 'Invalid action' }, { status: 400 })
}
