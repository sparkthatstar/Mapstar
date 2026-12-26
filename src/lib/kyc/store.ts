import { db } from '@/lib/db'
import { getDiditConfig, getDiditDecision } from '@/lib/kyc/didit'

/**
 * Webhook idempotency: records a provider event exactly once.
 * Returns true when this is the first time we see the event.
 */
export async function recordWebhookEventOnce(
  provider: string,
  eventId: string,
  eventType?: string | null
): Promise<boolean> {
  try {
    await db.webhookEvent.create({
      data: { provider, eventId, eventType: eventType || null },
    })
    return true
  } catch (err: unknown) {
    const code = (err as { code?: string } | null)?.code
    if (code === 'P2002') return false
    throw err
  }
}

/** Releases an idempotency record so a failed event can be retried. */
export async function releaseWebhookEvent(provider: string, eventId: string): Promise<void> {
  try {
    await db.webhookEvent.deleteMany({ where: { provider, eventId } })
  } catch {
    // best-effort cleanup; Didit's next retry will simply be treated as a duplicate
  }
}

export interface ApplyDiditStatusInput {
  sessionId: string
  status: string
  decision?: unknown
  /** Didit event created_at (Unix seconds). Used to ignore out-of-order events. */
  eventCreatedAt?: number | null
  environment?: string | null
}

export interface ApplyDiditStatusResult {
  sessionFound: boolean
  updated: boolean
  stale?: boolean
  userId?: string
  status?: string
}

/**
 * Applies a Didit status change to our KycSession row and, on approval, flips
 * the user's identity-verified flag so the rest of Mapstar trusts the check.
 * Safe to call twice with the same status.
 */
export async function applyDiditStatus(
  input: ApplyDiditStatusInput
): Promise<ApplyDiditStatusResult> {
  const session = await db.kycSession.findUnique({
    where: { providerSessionId: input.sessionId },
  })
  if (!session) {
    return { sessionFound: false, updated: false }
  }

  const incomingMs =
    typeof input.eventCreatedAt === 'number' && Number.isFinite(input.eventCreatedAt)
      ? input.eventCreatedAt * 1000
      : Date.now()
  if (session.lastEventAt && incomingMs < session.lastEventAt.getTime()) {
    return { sessionFound: true, updated: false, stale: true, userId: session.userId, status: session.status }
  }

  const data: Record<string, unknown> = {
    status: input.status,
    lastEventAt: new Date(incomingMs),
  }
  if (input.decision !== undefined && input.decision !== null) {
    data.decision = input.decision as object
  }
  if (input.environment) {
    data.environment = input.environment
  }

  await db.kycSession.update({ where: { id: session.id }, data })

  if (input.status === 'Approved') {
    await db.user.updateMany({
      where: { id: session.userId },
      data: { ninVerified: true },
    })
  }

  return {
    sessionFound: true,
    updated: true,
    userId: session.userId,
    status: input.status,
  }
}

/**
 * Reconciles a session against Didit's authoritative decision endpoint.
 * Called from the redirect callback so the user sees the result even if the
 * webhook is delayed, and as a safe fallback when webhooks are not set up.
 */
export async function reconcileDiditSession(sessionId: string): Promise<ApplyDiditStatusResult | null> {
  const config = getDiditConfig()
  if (!config) return null

  const session = await db.kycSession.findUnique({
    where: { providerSessionId: sessionId },
  })
  if (!session) return { sessionFound: false, updated: false }

  // Terminal states never change; skip the outbound call.
  if (session.status === 'Approved' || session.status === 'Declined' || session.status === 'Expired' || session.status === 'Kyc Expired') {
    return { sessionFound: true, updated: false, userId: session.userId, status: session.status }
  }

  const decision = await getDiditDecision(config, sessionId)
  const status = typeof decision.status === 'string' ? decision.status : null
  if (!status) return { sessionFound: true, updated: false, userId: session.userId, status: session.status }

  return applyDiditStatus({
    sessionId,
    status,
    decision,
    environment: typeof session.environment === 'string' ? session.environment : null,
  })
}
