import { NextRequest, NextResponse } from 'next/server'
import { verifyDiditWebhook } from '@/lib/kyc/didit'
import {
  applyDiditStatus,
  recordWebhookEventOnce,
  releaseWebhookEvent,
} from '@/lib/kyc/store'

export const dynamic = 'force-dynamic'

/**
 * POST /api/webhooks/didit
 * Receives Didit session webhooks. Verifies the HMAC signature against the
 * raw body, deduplicates on event_id, and applies the status idempotently.
 *
 * Configure this URL in the Didit Business Console -> API & Webhooks, and put
 * the destination's signing secret in DIDIT_WEBHOOK_SECRET.
 * Docs: https://docs.didit.me/integration/webhooks
 */
export async function POST(req: NextRequest) {
  const secret = (process.env.DIDIT_WEBHOOK_SECRET || '').trim()
  if (!secret) {
    return NextResponse.json({ error: 'Didit webhook is not configured' }, { status: 503 })
  }

  // Read the exact raw body before any parsing so X-Signature can be checked.
  const rawBody = await req.text()

  const verified = verifyDiditWebhook({
    rawBody,
    headers: req.headers,
    secret,
  })
  if (!verified.valid || !verified.payload) {
    return NextResponse.json({ error: 'Invalid webhook signature' }, { status: 401 })
  }

  const payload = verified.payload
  const eventId = typeof payload.event_id === 'string' ? payload.event_id : ''
  const eventType = typeof payload.webhook_type === 'string' ? payload.webhook_type : ''
  if (!eventId) {
    // Nothing to deduplicate on; acknowledge so Didit does not retry forever.
    return NextResponse.json({ ok: true })
  }

  // Only session status/data events are relevant to identity verification.
  if (eventType !== 'status.updated' && eventType !== 'data.updated') {
    return NextResponse.json({ ok: true, ignored: true })
  }

  const sessionId = typeof payload.session_id === 'string' ? payload.session_id : ''
  const status = typeof payload.status === 'string' ? payload.status : ''
  if (!sessionId || !status) {
    return NextResponse.json({ ok: true })
  }

  let firstDelivery = false
  try {
    firstDelivery = await recordWebhookEventOnce('didit', eventId, eventType)
  } catch {
    return NextResponse.json({ error: 'Temporary processing error' }, { status: 500 })
  }
  if (!firstDelivery) {
    return NextResponse.json({ ok: true, duplicate: true })
  }

  try {
    await applyDiditStatus({
      sessionId,
      status,
      decision: payload.decision,
      eventCreatedAt: typeof payload.created_at === 'number' ? payload.created_at : null,
      environment: typeof payload.environment === 'string' ? payload.environment : null,
    })
  } catch {
    // Let Didit retry: release the idempotency key and fail.
    await releaseWebhookEvent('didit', eventId)
    return NextResponse.json({ error: 'Temporary processing error' }, { status: 500 })
  }

  return NextResponse.json({ ok: true })
}
