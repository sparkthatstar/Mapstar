import { NextRequest, NextResponse } from 'next/server'
import { runFinanceReconciliation } from '@/lib/finance/ledger'

export const dynamic = 'force-dynamic'

/**
 * Daily automated Flutterwave ↔ ledger reconciliation (Vercel Cron,
 * see vercel.json). Protected by CRON_SECRET when configured: Vercel Cron
 * sends `Authorization: Bearer <CRON_SECRET>` automatically when the
 * CRON_SECRET env var is set. Records discrepancies as alerts; never
 * edits financial records.
 */
export async function GET(req: NextRequest) {
  const configuredSecret = (process.env.CRON_SECRET || '').trim()
  if (!configuredSecret) {
    console.error('[cron/reconcile-finance] CRON_SECRET is not configured; refusing to run.')
    return NextResponse.json({ error: 'Cron secret not configured' }, { status: 503 })
  }
  const authHeader = req.headers.get('authorization') || ''
  const provided = authHeader.startsWith('Bearer ')
    ? authHeader.slice('Bearer '.length).trim()
    : req.headers.get('x-cron-secret') || ''
  if (provided !== configuredSecret) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const result = await runFinanceReconciliation().catch((err) => {
    console.error('[cron/reconcile-finance] failed:', err?.message || err)
    return null
  })
  if (!result) {
    return NextResponse.json({ ok: false, error: 'Reconciliation failed' }, { status: 500 })
  }
  return NextResponse.json({
    ok: true,
    checkedAt: result.checkedAt,
    alertsCreated: result.alertsCreated,
    discrepancyCount: result.discrepancies.length,
  })
}
