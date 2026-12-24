import { NextRequest, NextResponse } from 'next/server'
import {
  getFlutterwaveWebhookSecret,
  verifyFlutterwaveWebhookSignature,
} from '@/lib/payments/flutterwave'
import { reconcilePaymentByReference } from '@/lib/payments/store'
import { recordWebhookEventOnce, releaseWebhookEvent } from '@/lib/kyc/store'

export const dynamic = 'force-dynamic'

const MAX_WEBHOOK_BODY_BYTES = 1_000_000

/**
 * POST /api/webhooks/flutterwave
 *
 * Flutterwave webhooks are authenticated by the `verif-hash` header, which
 * must match the Secret Hash configured in the Flutterwave dashboard
 * (FLUTTERWAVE_WEBHOOK_SECRET). The payload is never trusted as proof of
 * payment: the transaction is re-fetched from Flutterwave's verify endpoint
 * before escrow is marked HELD. Deliveries are deduplicated idempotently.
 */
export async function POST(req: NextRequest) {
  const secret = getFlutterwaveWebhookSecret()
  if (!secret) {
    return NextResponse.json({ error: 'Webhook is not configured' }, { status: 503 })
  }

  const contentLength = Number(req.headers.get('content-length') || 0)
  if (Number.isFinite(contentLength) && contentLength > MAX_WEBHOOK_BODY_BYTES) {
    return NextResponse.json({ error: 'Payload too large' }, { status: 413 })
  }

  const rawBody = await req.text()
  if (rawBody.length > MAX_WEBHOOK_BODY_BYTES) {
    return NextResponse.json({ error: 'Payload too large' }, { status: 413 })
  }

  const signatureValid = verifyFlutterwaveWebhookSignature({
    headerHash: req.headers.get('verif-hash'),
    secret,
  })
  if (!signatureValid) {
    return NextResponse.json({ error: 'Invalid webhook signature' }, { status: 401 })
  }

  let payload: any
  try {
    payload = JSON.parse(rawBody)
  } catch {
    return NextResponse.json({ error: 'Invalid webhook payload' }, { status: 400 })
  }
  if (!payload || typeof payload !== 'object') {
    return NextResponse.json({ error: 'Invalid webhook payload' }, { status: 400 })
  }

  const event = typeof payload.event === 'string' ? payload.event : ''
  if (event !== 'charge.completed') {
    return NextResponse.json({ ok: true, ignored: true })
  }

  const data = payload.data && typeof payload.data === 'object' ? payload.data : null
  if (!data) return NextResponse.json({ ok: true, ignored: true })

  const txRef = typeof data.tx_ref === 'string' ? data.tx_ref.trim() : ''
  const providerTransactionId =
    typeof data.id === 'number' || typeof data.id === 'string' ? String(data.id) : ''
  if (!txRef) {
    return NextResponse.json({ ok: true, ignored: true })
  }

  const eventStatus = typeof data.status === 'string' ? data.status : ''
  const eventId = `${event}:${providerTransactionId || txRef}:${eventStatus}`.slice(0, 200)
  const eventType = event.slice(0, 80)

  let firstDelivery = false
  try {
    firstDelivery = await recordWebhookEventOnce('flutterwave', eventId, eventType)
  } catch {
    return NextResponse.json({ error: 'Temporary processing error' }, { status: 500 })
  }
  if (!firstDelivery) {
    return NextResponse.json({ ok: true, duplicate: true })
  }

  try {
    await reconcilePaymentByReference({
      reference: txRef,
      providerTransactionId: providerTransactionId || null,
    })
  } catch (err) {
    // Let Flutterwave retry: release the idempotency key and fail.
    await releaseWebhookEvent('flutterwave', eventId)
    console.error(
      '[API /api/webhooks/flutterwave] processing error:',
      err instanceof Error ? err.name : 'unknown'
    )
    return NextResponse.json({ error: 'Temporary processing error' }, { status: 500 })
  }

  return NextResponse.json({ ok: true })
}
