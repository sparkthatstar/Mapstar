import { NextRequest, NextResponse } from 'next/server'
import { createHmac, timingSafeEqual } from 'crypto'
import { approvePersonaVerification } from '@/lib/verification'

export const dynamic = 'force-dynamic'

/** Reject replays older than this. */
const MAX_SIGNATURE_AGE_MS = 5 * 60 * 1000

/**
 * Persona signs webhooks with the `Persona-Signature` header:
 *   t=<unix seconds>,v1=<hex hmac sha256 of "<t>.<raw body>">
 * See https://docs.withpersona.com/docs/webhooks
 */
function verifyPersonaSignature(
  rawBody: string,
  header: string | null,
  secret: string
): boolean {
  if (!header) return false

  const parts = header.split(',').map((p) => p.trim())
  const timestamp = parts.find((p) => p.startsWith('t='))?.slice(2)
  const signatures = parts.filter((p) => p.startsWith('v1=')).map((p) => p.slice(3))

  if (!timestamp || signatures.length === 0) return false

  const parsed = Number(timestamp)
  if (!Number.isFinite(parsed)) return false

  // Persona sends seconds; tolerate millisecond timestamps too.
  const sentAtMs = parsed > 1e12 ? parsed : parsed * 1000
  if (Math.abs(Date.now() - sentAtMs) > MAX_SIGNATURE_AGE_MS) return false

  const expected = createHmac('sha256', secret)
    .update(`${timestamp}.${rawBody}`)
    .digest('hex')

  return signatures.some((candidate) => {
    try {
      const a = Buffer.from(candidate, 'hex')
      const b = Buffer.from(expected, 'hex')
      return a.length === b.length && timingSafeEqual(a, b)
    } catch {
      return false
    }
  })
}

/**
 * POST /api/verification/persona/webhook
 * Receives webhook callbacks from Persona Identity API.
 *
 * The payload decides whether someone is marked identity-verified, so it MUST
 * be authenticated. Fails closed: without PERSONA_WEBHOOK_SECRET the endpoint
 * refuses to process anything.
 */
export async function POST(req: NextRequest) {
  const secret = process.env.PERSONA_WEBHOOK_SECRET?.trim()

  if (!secret) {
    console.error(
      '[persona] PERSONA_WEBHOOK_SECRET is not configured. Rejecting webhook. ' +
        'Set it in the environment to enable automatic verification.'
    )
    return NextResponse.json(
      { error: 'Webhook verification is not configured' },
      { status: 503 }
    )
  }

  const rawBody = await req.text()

  if (!verifyPersonaSignature(rawBody, req.headers.get('persona-signature'), secret)) {
    console.warn('[persona] Rejected webhook with a missing or invalid signature')
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 })
  }

  try {
    const payload = JSON.parse(rawBody)
    const eventName = payload?.data?.attributes?.name || payload?.event

    // Extract referenceId (Mapstar userId) and inquiryId from Persona payload
    const inquiryData = payload?.data?.attributes?.payload?.data || payload?.data
    const referenceId = inquiryData?.attributes?.referenceId
    const inquiryId = inquiryData?.id

    if (referenceId && (eventName === 'inquiry.approved' || eventName === 'inquiry.completed')) {
      await approvePersonaVerification({
        userId: referenceId,
        inquiryId,
        status: 'approved',
      })
    }

    return NextResponse.json({ received: true })
  } catch (err: any) {
    console.error('Persona webhook error:', err)
    return NextResponse.json({ error: 'Webhook processing error' }, { status: 400 })
  }
}
