import crypto from 'node:crypto'
import { db } from '@/lib/db'
import { sendEmail } from '@/lib/email'
import { renderOtpEmail, type OtpEmailPurpose } from '@/lib/email-templates'

export type EmailOtpPurpose = OtpEmailPurpose

export const EMAIL_OTP_TTL_MINUTES = 10
export const EMAIL_OTP_RESEND_COOLDOWN_SECONDS = 60
export const EMAIL_OTP_MAX_ATTEMPTS = 5

const OTP_TTL_MS = EMAIL_OTP_TTL_MINUTES * 60 * 1000
const OTP_RESEND_COOLDOWN_MS = EMAIL_OTP_RESEND_COOLDOWN_SECONDS * 1000
const OTP_CLEANUP_AGE_MS = 24 * 60 * 60 * 1000

export interface IssueEmailOtpParams {
  email: string
  purpose: EmailOtpPurpose
  name?: string | null
  /** When true, reject if a code was issued to this email/purpose recently. */
  enforceCooldown?: boolean
}

export interface IssueEmailOtpResult {
  expiresAt: number
  cooldownSeconds: number
  transport?: string
}

export type VerifyEmailOtpResult =
  | { ok: true }
  | {
      ok: false
      reason: 'invalid' | 'expired' | 'locked'
      attemptsRemaining?: number
    }

export class EmailOtpCooldownError extends Error {
  retryAfterSeconds: number
  constructor(retryAfterSeconds: number) {
    super('Please wait before requesting another verification code.')
    this.name = 'EmailOtpCooldownError'
    this.retryAfterSeconds = retryAfterSeconds
  }
}

export function normalizeOtpEmail(email: unknown): string {
  return typeof email === 'string' ? email.trim().toLowerCase() : ''
}

function otpSecret(): string {
  const secret = (
    process.env.EMAIL_OTP_SECRET ||
    process.env.USER_SESSION_SECRET ||
    process.env.ADMIN_SESSION_SECRET ||
    ''
  ).trim()
  // In production the session secrets are required; never hash OTPs with an
  // empty key. Outside production a deterministic dev fallback keeps local
  // flows testable.
  if (secret) return secret
  if (process.env.NODE_ENV === 'production') {
    throw new Error('OTP signing secret is not configured.')
  }
  return 'mapstar-local-dev-otp-secret'
}

function hashCode(email: string, purpose: EmailOtpPurpose, code: string): string {
  return crypto
    .createHmac('sha256', otpSecret())
    .update(`${purpose}:${email}:${code}`)
    .digest('hex')
}

function safeEqualHex(a: string, b: string): boolean {
  try {
    const left = Buffer.from(a, 'hex')
    const right = Buffer.from(b, 'hex')
    return left.length === right.length && crypto.timingSafeEqual(left, right)
  } catch {
    return false
  }
}

/**
 * Creates and emails a single-use 6-digit OTP. Only an HMAC hash of the code
 * is stored; the raw code is never persisted or returned to callers.
 */
export async function issueEmailOtp({
  email,
  purpose,
  name,
  enforceCooldown = false,
}: IssueEmailOtpParams): Promise<IssueEmailOtpResult> {
  const normalizedEmail = normalizeOtpEmail(email)
  if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new Error('A valid email address is required.')
  }

  const now = new Date()

  if (enforceCooldown) {
    const latest = await db.emailOtp.findFirst({
      where: { email: normalizedEmail, purpose, consumedAt: null },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    })
    if (latest) {
      const elapsed = now.getTime() - latest.createdAt.getTime()
      if (elapsed < OTP_RESEND_COOLDOWN_MS) {
        throw new EmailOtpCooldownError(
          Math.max(1, Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsed) / 1000))
        )
      }
    }
  }

  const code = crypto.randomInt(100000, 1000000).toString()
  const expiresAt = new Date(now.getTime() + OTP_TTL_MS)

  const record = await db.emailOtp.create({
    data: {
      email: normalizedEmail,
      purpose,
      codeHash: hashCode(normalizedEmail, purpose, code),
      expiresAt,
    },
    select: { id: true },
  })

  const template = renderOtpEmail({
    name,
    code,
    purpose,
    expiresInMinutes: EMAIL_OTP_TTL_MINUTES,
  })

  let transport: string | undefined
  try {
    const sent = await sendEmail({
      to: normalizedEmail,
      subject: template.subject,
      body: template.text,
      html: template.html,
    })
    transport = sent.transport
  } catch (err) {
    // Never leave an unusable code behind if delivery failed; previously
    // issued unused codes stay valid until they expire.
    await db.emailOtp.delete({ where: { id: record.id } }).catch(() => {})
    throw err
  }

  // Delivery succeeded: rotate out any previous unused codes for this
  // email + purpose so only the freshly delivered code can be redeemed.
  await db.emailOtp
    .updateMany({
      where: {
        email: normalizedEmail,
        purpose,
        consumedAt: null,
        id: { not: record.id },
      },
      data: { consumedAt: now },
    })
    .catch(() => {})

  // Best-effort cleanup of old expired records.
  db.emailOtp
    .deleteMany({ where: { expiresAt: { lt: new Date(now.getTime() - OTP_CLEANUP_AGE_MS) } } })
    .catch(() => {})

  return {
    expiresAt: expiresAt.getTime(),
    cooldownSeconds: EMAIL_OTP_RESEND_COOLDOWN_SECONDS,
    transport,
  }
}

/**
 * Verifies a 6-digit OTP. Attempts are capped per code, codes expire after
 * 10 minutes, and a successful verification consumes the code atomically.
 */
export async function verifyEmailOtp({
  email,
  purpose,
  code,
}: {
  email: string
  purpose: EmailOtpPurpose
  code: string
}): Promise<VerifyEmailOtpResult> {
  const normalizedEmail = normalizeOtpEmail(email)
  const cleanCode = typeof code === 'string' ? code.trim() : ''
  if (!normalizedEmail || !/^\d{6}$/.test(cleanCode)) {
    return { ok: false, reason: 'invalid' }
  }

  const now = new Date()
  const record = await db.emailOtp.findFirst({
    where: {
      email: normalizedEmail,
      purpose,
      consumedAt: null,
      expiresAt: { gt: now },
    },
    orderBy: { createdAt: 'desc' },
    select: { id: true, codeHash: true, attempts: true },
  })

  if (!record) {
    return { ok: false, reason: 'expired' }
  }

  if (record.attempts >= EMAIL_OTP_MAX_ATTEMPTS) {
    await db.emailOtp
      .update({ where: { id: record.id }, data: { consumedAt: now } })
      .catch(() => {})
    return { ok: false, reason: 'locked', attemptsRemaining: 0 }
  }

  const candidateHash = hashCode(normalizedEmail, purpose, cleanCode)
  if (!safeEqualHex(record.codeHash, candidateHash)) {
    const updated = await db.emailOtp
      .update({
        where: { id: record.id },
        data: { attempts: { increment: 1 } },
        select: { attempts: true },
      })
      .catch(() => null)
    return {
      ok: false,
      reason: 'invalid',
      attemptsRemaining: Math.max(0, EMAIL_OTP_MAX_ATTEMPTS - (updated?.attempts ?? record.attempts + 1)),
    }
  }

  // Atomic single-use consumption. If another request consumed it first,
  // verification must fail.
  const consumed = await db.emailOtp.updateMany({
    where: { id: record.id, consumedAt: null },
    data: { consumedAt: now },
  })
  if (consumed.count === 0) {
    return { ok: false, reason: 'invalid' }
  }

  await db.emailOtp
    .updateMany({
      where: {
        email: normalizedEmail,
        purpose,
        consumedAt: null,
        id: { not: record.id },
      },
      data: { consumedAt: now },
    })
    .catch(() => {})

  return { ok: true }
}
