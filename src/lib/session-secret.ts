import { createHash, createHmac, timingSafeEqual } from 'crypto'

const MIN_SECRET_LENGTH = 32

/**
 * Resolves a session-signing secret from the environment.
 *
 * Fails closed: returns null when no usable secret is configured. Callers must
 * treat null as "sessions unavailable" instead of falling back to a built-in
 * value, which would let anyone sign their own session cookie.
 */
export function getSessionSecret(envNames: string[]): string | null {
  for (const name of envNames) {
    const value = process.env[name]?.trim()
    if (!value) continue
    if (value.length < MIN_SECRET_LENGTH) {
      console.error(
        `[auth] ${name} is ${value.length} characters; it must be at least ${MIN_SECRET_LENGTH}. Ignoring it.`
      )
      continue
    }
    return value
  }

  console.error(
    `[auth] No usable session secret found (looked for: ${envNames.join(', ')}). ` +
      'Signing and verifying sessions is disabled until one is configured.'
  )
  return null
}

export function signPayload(payload: string, secret: string): string {
  return createHmac('sha256', secret).update(payload).digest('hex')
}

export function verifySignature(payload: string, signature: string, secret: string): boolean {
  if (!signature) return false
  return safeEqual(signature, signPayload(payload, secret))
}

/**
 * Constant-time string comparison that does not leak length information.
 */
export function safeEqual(a: string, b: string): boolean {
  try {
    const ha = createHash('sha256').update(a).digest()
    const hb = createHash('sha256').update(b).digest()
    return timingSafeEqual(ha, hb)
  } catch {
    return false
  }
}
