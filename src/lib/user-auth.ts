import { cookies } from 'next/headers'
import { createHmac, createHash, scryptSync, randomBytes, timingSafeEqual } from 'crypto'
import { db } from './db'
import { issueEmailOtp, verifyEmailOtp, EmailOtpCooldownError } from './email-otp'

export const USER_COOKIE_NAME = 'mapstar_user_session'

export const USER_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  maxAge: 60 * 60 * 24 * 7, // 7 days
}

export interface AuthedUser {
  id: string
  email: string
  fullName: string | null
  phone?: string | null
  role: 'MEMBER' | 'LANDLORD' | 'AGENT' | 'ADMIN'
  status?: 'ACTIVE' | 'SUSPENDED' | 'BANNED'
  suspensionReason?: string | null
  ninVerified?: boolean
  bvnVerified?: boolean
  emailVerified?: boolean
  canSellCars?: boolean
  agentApprovalStatus?: 'PENDING' | 'APPROVED' | 'REJECTED' | null
  avatarUrl?: string | null
  createdAt?: string
  updatedAt?: string
}

export class AccountSanctionedError extends Error {
  user: AuthedUser
  constructor(message: string, user: AuthedUser) {
    super(message)
    this.name = 'AccountSanctionedError'
    this.user = user
  }
}

interface StoredUser extends AuthedUser {
  passwordHash: string
  createdAt: string
}

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000 // 7 days

// In-memory cache for server-side session revocations
const revokedBeforeMap = new Map<string, number>()

export async function revokeUserSessions(userId: string, cutoffMs: number = Date.now()): Promise<void> {
  revokedBeforeMap.set(userId, cutoffMs)
  try {
    await db.chatMessage.create({
      data: {
        channelId: 'system-session-revocation',
        senderId: userId,
        senderName: 'System',
        senderRole: 'MEMBER' as any,
        content: `[SESSION_REVOKED_BEFORE:${cutoffMs}]`,
      },
    })
  } catch {}
}

async function isSessionRevoked(userId: string, issuedAt: number): Promise<boolean> {
  const cached = revokedBeforeMap.get(userId)
  if (cached && issuedAt < cached) return true
  try {
    const latest = await db.chatMessage.findFirst({
      where: {
        channelId: 'system-session-revocation',
        senderId: userId,
        content: { startsWith: '[SESSION_REVOKED_BEFORE:' },
      },
      orderBy: { createdAt: 'desc' },
      select: { content: true },
    })
    if (latest) {
      const m = latest.content.match(/\[SESSION_REVOKED_BEFORE:(\d+)\]/)
      if (m?.[1]) {
        const cutoff = Number(m[1])
        revokedBeforeMap.set(userId, cutoff)
        if (issuedAt < cutoff) return true
      }
    }
  } catch {}
  return false
}

function getSecret(): string {
  const secret = process.env.USER_SESSION_SECRET?.trim()
  if (!secret) {
    throw new Error('USER_SESSION_SECRET environment variable is required')
  }
  return secret
}

function sign(payload: string): string {
  return createHmac('sha256', getSecret()).update(payload).digest('hex')
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex')
  const hash = scryptSync(password, salt, 64).toString('hex')
  return `${salt}:${hash}`
}

export function verifyPassword(password: string, stored: string): boolean {
  try {
    const parts = stored.split(':')
    if (parts.length === 3 && parts[2] === 'sha256') {
      const [salt, expectedHash] = parts
      const computed = createHash('sha256').update(salt + password).digest('hex')
      return timingSafeEqual(Buffer.from(expectedHash, 'hex'), Buffer.from(computed, 'hex'))
    }
    const [salt, hash] = parts
    if (!salt || !hash) return false
    const computed = scryptSync(password, salt, 64).toString('hex')
    return timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(computed, 'hex'))
  } catch {
    return false
  }
}

export function createUserSessionCookie(user: AuthedUser): string {
  const now = Date.now()
  const expiresAt = now + SESSION_TTL_MS
  const payload = {
    u: {
      id: user.id,
      email: user.email.toLowerCase(),
      fullName: user.fullName,
      phone: user.phone || null,
      role: user.role,
      ninVerified: !!user.ninVerified,
      bvnVerified: !!user.bvnVerified,
      avatarUrl: user.avatarUrl || null,
    },
    iat: now,
    exp: expiresAt,
  }
  const serialized = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const sig = sign(serialized)
  return `${serialized}.${sig}`
}

function verifyUserSessionCookiePayload(
  cookieValue: string | undefined
): { user: AuthedUser; iat: number } | null {
  if (!cookieValue) return null
  const parts = cookieValue.split('.')
  if (parts.length !== 2) return null
  const [serialized, sig] = parts
  let expectedSig: string
  try {
    expectedSig = sign(serialized)
  } catch {
    // USER_SESSION_SECRET missing/misconfigured: fail closed as "no session"
    // instead of throwing through every authenticated route.
    return null
  }

  try {
    const ok = timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))
    if (!ok) return null
  } catch {
    return null
  }

  try {
    const raw = Buffer.from(serialized, 'base64url').toString('utf8')
    const data = JSON.parse(raw)
    if (!data || !data.exp || Date.now() > data.exp) return null
    const iat = typeof data.iat === 'number' ? data.iat : data.exp - SESSION_TTL_MS
    return { user: data.u as AuthedUser, iat }
  } catch {
    return null
  }
}

export function verifyUserSessionCookie(cookieValue: string | undefined): AuthedUser | null {
  return verifyUserSessionCookiePayload(cookieValue)?.user || null
}

const APPEAL_TOKEN_TTL_MS = 24 * 60 * 60 * 1000 // 24 hours

export function createAppealToken(user: { id: string; email: string }): string {
  const payload = {
    uid: user.id,
    email: user.email.toLowerCase(),
    purpose: 'account-appeal',
    exp: Date.now() + APPEAL_TOKEN_TTL_MS,
  }
  const serialized = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const sig = sign(`appeal:${serialized}`)
  return `${serialized}.${sig}`
}

export function verifyAppealToken(token: string | null | undefined): { userId: string; email: string } | null {
  if (!token) return null
  const parts = token.split('.')
  if (parts.length !== 2) return null
  const [serialized, sig] = parts
  const expectedSig = sign(`appeal:${serialized}`)
  try {
    const ok = timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))
    if (!ok) return null
    const raw = Buffer.from(serialized, 'base64url').toString('utf8')
    const data = JSON.parse(raw)
    if (!data || data.purpose !== 'account-appeal' || !data.uid || !data.exp || Date.now() > data.exp) {
      return null
    }
    return { userId: String(data.uid), email: String(data.email || '') }
  } catch {
    return null
  }
}

export async function getUserSession(): Promise<AuthedUser | null> {
  const cookieStore = await cookies()
  const cookie = cookieStore.get(USER_COOKIE_NAME)?.value
  const verifiedPayload = verifyUserSessionCookiePayload(cookie)
  const user = verifiedPayload?.user || null
  if (user && verifiedPayload) {
    if (await isSessionRevoked(user.id, verifiedPayload.iat)) {
      return null
    }
    // Re-verify against database so that verifications or role updates take effect immediately
    try {
      const dbUser = await db.user.findUnique({
        where: { id: user.id },
        select: {
          id: true,
          email: true,
          fullName: true,
          phone: true,
          role: true,
          status: true,
          suspensionReason: true,
          ninVerified: true,
          bvnVerified: true,
          emailVerified: true,
          avatarUrl: true,
          createdAt: true,
          updatedAt: true,
          agent: { select: { approvalStatus: true } },
        },
      })
      if (!dbUser) {
        // Account no longer exists: never trust stale cookie claims.
        return null
      }
      if ((dbUser as any).emailVerified === false) {
        // Unverified accounts must complete email OTP verification first.
        return null
      }
      const status = ((dbUser as any).status as string) || 'ACTIVE'
      if (status === 'BANNED' || status === 'SUSPENDED') {
        // Sanctioned accounts must not keep using an existing session.
        return null
      }
      return {
        id: dbUser.id,
        email: dbUser.email,
        fullName: dbUser.fullName,
        phone: dbUser.phone,
        role: ((dbUser.role as string) === 'TENANT' ? 'MEMBER' : dbUser.role) as any,
        status: status as any,
        suspensionReason: (dbUser as any).suspensionReason || null,
        ninVerified: !!dbUser.ninVerified,
        bvnVerified: !!dbUser.bvnVerified,
        emailVerified: (dbUser as any).emailVerified !== false,
        avatarUrl: dbUser.avatarUrl,
        agentApprovalStatus: ((dbUser as any).agent?.approvalStatus as any) || null,
        createdAt: dbUser.createdAt.toISOString(),
        updatedAt: dbUser.updatedAt.toISOString(),
      }
    } catch {
      // Fail closed if session revalidation against the database fails.
      return null
    }
  }

  // Admin session fallback: allow seamless admin access on main app
  try {
    const adminCookie = cookieStore.get('mapstar_admin_session')?.value
    if (adminCookie) {
      const { verifySessionCookie } = await import('./admin-auth')
      const verifiedAdmin = verifySessionCookie(adminCookie)
      if (verifiedAdmin?.email) {
        const adminUser = await findUserByEmail(verifiedAdmin.email)
        if (
          adminUser &&
          adminUser.role === 'ADMIN' &&
          adminUser.emailVerified !== false &&
          adminUser.status !== 'BANNED' &&
          adminUser.status !== 'SUSPENDED'
        ) {
          const { passwordHash: _, ...authed } = adminUser
          return authed
        }
      }
    }
  } catch {}

  return null
}

export async function findUserByEmail(email: string): Promise<StoredUser | null> {
  const normalized = (email || '').trim().toLowerCase()
  if (!normalized) return null

  try {
    const dbUser = await db.user.findUnique({
      where: { email: normalized },
    })

    if (!dbUser) return null

    return {
      id: dbUser.id,
      email: dbUser.email,
      fullName: dbUser.fullName,
      phone: dbUser.phone,
      role: dbUser.role as any,
      status: ((dbUser as any).status as any) || 'ACTIVE',
      suspensionReason: (dbUser as any).suspensionReason || null,
      ninVerified: dbUser.ninVerified,
      bvnVerified: dbUser.bvnVerified,
      emailVerified: (dbUser as any).emailVerified !== false,
      avatarUrl: dbUser.avatarUrl,
      passwordHash: dbUser.passwordHash || '',
      createdAt: dbUser.createdAt.toISOString(),
    }
  } catch (err: any) {
    // Pre-migration fallback: if the database enum still holds legacy values
    // (e.g. 'TENANT' before the MEMBER rename), Prisma's enum parsing throws.
    // Read the row raw (role as text) so existing accounts can still log in
    // until the migration is applied, normalizing the legacy role name.
    try {
      const rows = await db.$queryRaw<any[]>`
        SELECT "id", "email", "fullName", "phone", "role"::text AS "role",
               "status", "suspensionReason", "ninVerified", "bvnVerified",
               "emailVerified", "avatarUrl", "passwordHash", "createdAt"
        FROM "User"
        WHERE "email" = ${normalized}
        LIMIT 1
      `
      const r = rows?.[0]
      if (!r) return null
      return {
        id: r.id,
        email: r.email,
        fullName: r.fullName,
        phone: r.phone,
        role: (r.role === 'TENANT' ? 'MEMBER' : r.role) as any,
        status: r.status || 'ACTIVE',
        suspensionReason: r.suspensionReason || null,
        ninVerified: !!r.ninVerified,
        bvnVerified: !!r.bvnVerified,
        emailVerified: r.emailVerified !== false,
        avatarUrl: r.avatarUrl,
        passwordHash: r.passwordHash || '',
        createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt),
      }
    } catch {}
    console.error('findUserByEmail database error:', err)
    throw err
  }
}

export async function registerUser(data: {
  email: string
  password: string
  fullName: string
  phone?: string
  role?: 'MEMBER' | 'LANDLORD' | 'AGENT' | 'ADMIN'
}): Promise<AuthedUser> {
  const normalizedEmail = (data.email || '').trim().toLowerCase()
  if (!normalizedEmail) {
    throw new Error('Email is required')
  }

  const passwordHash = hashPassword(data.password)
  const trimmedName = (data.fullName || '').trim()
  const sanitizedPhone = data.phone?.trim() || null
  const role = (data.role || 'MEMBER') as any

  try {
    // Field-specific pre-checks: email and phone are both @unique, and a
    // phone conflict must not be misreported as an email conflict.
    const existingByEmail = await db.user.findFirst({
      where: { email: normalizedEmail },
      select: { id: true },
    })
    if (existingByEmail) {
      throw new Error('An account with this email already exists')
    }

    if (sanitizedPhone) {
      const existingByPhone = await db.user.findFirst({
        where: { phone: sanitizedPhone },
        select: { id: true },
      })
      if (existingByPhone) {
        throw new Error('An account with this phone number already exists')
      }
    }

    const created = await db.user.create({
      data: {
        email: normalizedEmail,
        fullName: trimmedName,
        phone: sanitizedPhone,
        role,
        passwordHash,
        // New accounts must verify ownership of their email via OTP before
        // a session is issued. Existing accounts were grandfathered as true.
        emailVerified: false,
      },
    })

    return {
      id: created.id,
      email: created.email,
      fullName: created.fullName,
      phone: created.phone,
      role: created.role as any,
      ninVerified: created.ninVerified,
      bvnVerified: created.bvnVerified,
      emailVerified: false,
      avatarUrl: created.avatarUrl,
    }
  } catch (err: any) {
    console.error('registerUser database error:', err)
    if (err?.code === 'P2002' || err?.message?.includes('Unique constraint')) {
      const target = err?.meta?.target
      const fields = Array.isArray(target) ? target.join(' ') : String(target || '')
      if (fields.includes('phone')) {
        throw new Error('An account with this phone number already exists')
      }
      if (fields.includes('email')) {
        throw new Error('An account with this email already exists')
      }
      throw new Error('An account with this email or phone number already exists')
    }
    throw err
  }
}

export async function authenticateUser(email: string, password: string): Promise<AuthedUser | null> {
  const normalizedEmail = (email || '').trim().toLowerCase()
  if (!normalizedEmail || !password) return null

  // Master Admin auto-fallback & sync:
  // If logging in as the designated master administrator, ensure ADMIN role is active
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase()
  const isMasterAdmin = Boolean(adminEmail && normalizedEmail === adminEmail)
  const isMasterPassword = Boolean(
    process.env.ADMIN_PASSWORD && password === process.env.ADMIN_PASSWORD
  )

  const user = await findUserByEmail(normalizedEmail)
  if (!user || !user.passwordHash) {
    if (isMasterAdmin && isMasterPassword) {
      try {
        const hash = hashPassword(password)
        const created = await db.user.upsert({
          where: { email: normalizedEmail },
          create: {
            email: normalizedEmail,
            fullName: 'Master Administrator',
            phone: '08000000000',
            role: 'ADMIN',
            ninVerified: true,
            bvnVerified: true,
            emailVerified: true,
            passwordHash: hash,
          },
          update: {
            role: 'ADMIN',
            ninVerified: true,
            bvnVerified: true,
            emailVerified: true,
            passwordHash: hash,
          },
        })
        const { passwordHash: _, ...authed } = created
        return authed as any
      } catch (e) {
        console.error('Master admin auto-seed error:', e)
      }
    }
    return null
  }

  let isMatch =
    verifyPassword(password, user.passwordHash) ||
    verifyPassword(password.trim(), user.passwordHash)

  // Allow master password fallback for the designated admin email
  if (!isMatch && isMasterAdmin && isMasterPassword) {
    isMatch = true
    try {
      const newHash = hashPassword(password)
      await db.user.update({
        where: { id: user.id },
        data: { role: 'ADMIN', passwordHash: newHash, emailVerified: true },
      })
      user.role = 'ADMIN' as any
      user.emailVerified = true
    } catch {}
  }

  if (!isMatch) {
    return null
  }

  // If master admin user had a different role (e.g. LANDLORD), automatically elevate to ADMIN
  if (isMasterAdmin && user.role !== 'ADMIN') {
    try {
      await db.user.update({
        where: { id: user.id },
        data: { role: 'ADMIN' },
      })
      user.role = 'ADMIN' as any
    } catch {}
  }

  // Check if account is banned or suspended
  const { passwordHash: _, ...authed } = user
  if (user.status === 'BANNED') {
    throw new AccountSanctionedError(
      `This account has been permanently banned by Mapstar Trust & Safety. Reason: ${user.suspensionReason || 'Terms of Service violation'}`,
      authed
    )
  }
  if (user.status === 'SUSPENDED') {
    throw new AccountSanctionedError(
      `This account has been temporarily suspended by Mapstar Trust & Safety. Reason: ${user.suspensionReason || 'Terms of Service violation'}`,
      authed
    )
  }

  return authed
}

export async function listAllUsers(): Promise<AuthedUser[]> {
  try {
    const dbUsers = await db.user.findMany({
      orderBy: { createdAt: 'desc' },
    })

    return dbUsers.map((u) => ({
      id: u.id,
      email: u.email,
      fullName: u.fullName,
      phone: u.phone,
      role: u.role as any,
      status: ((u as any).status as any) || 'ACTIVE',
      suspensionReason: (u as any).suspensionReason || null,
      ninVerified: u.ninVerified,
      bvnVerified: u.bvnVerified,
      avatarUrl: u.avatarUrl,
      createdAt: u.createdAt ? u.createdAt.toISOString() : undefined,
      updatedAt: u.updatedAt ? u.updatedAt.toISOString() : undefined,
    }))
  } catch (err: any) {
    console.error('listAllUsers database error:', err)
    throw err
  }
}

export async function deleteUserAccount(id: string): Promise<{ success: boolean; message: string }> {
  try {
    // Delete dependent relations first to protect FK constraints
    await db.review.deleteMany({ where: { authorId: id } }).catch(() => {})
    await db.report.deleteMany({ where: { reporterId: id } }).catch(() => {})
    await db.savedSearch.deleteMany({ where: { userId: id } }).catch(() => {})
    await db.referral.deleteMany({ where: { referrerId: id } }).catch(() => {})
    await db.landlord.deleteMany({ where: { userId: id } }).catch(() => {})
    await db.agent.deleteMany({ where: { userId: id } }).catch(() => {})
    await db.user.delete({ where: { id } })

    return {
      success: true,
      message: 'User account deleted successfully',
    }
  } catch (err: any) {
    console.error('deleteUserAccount database error:', err)
    throw err
  }
}

export async function updateUserRole(
  userId: string,
  newRole: 'LANDLORD' | 'AGENT' | 'MEMBER'
): Promise<AuthedUser | null> {
  try {
    const updated = await db.user.update({
      where: { id: userId },
      data: { role: newRole as any },
    })

    return {
      id: updated.id,
      email: updated.email,
      fullName: updated.fullName,
      phone: updated.phone,
      role: updated.role as any,
      ninVerified: updated.ninVerified,
      bvnVerified: updated.bvnVerified,
      avatarUrl: updated.avatarUrl,
    }
  } catch (err: any) {
    console.error('updateUserRole database error:', err)
    throw err
  }
}

// ---------------------------------------------------------------------
// Email verification & Password Reset (OTP) Management
// ---------------------------------------------------------------------

/**
 * Marks an account's email as verified after a valid signup OTP and returns
 * the sanitized account record.
 */
export async function markEmailVerified(email: string): Promise<AuthedUser | null> {
  const normalizedEmail = (email || '').trim().toLowerCase()
  if (!normalizedEmail) return null

  try {
    const updated = await db.user.update({
      where: { email: normalizedEmail },
      data: { emailVerified: true },
    })
    return {
      id: updated.id,
      email: updated.email,
      fullName: updated.fullName,
      phone: updated.phone,
      role: updated.role as any,
      status: (updated as any).status || 'ACTIVE',
      suspensionReason: (updated as any).suspensionReason || null,
      ninVerified: updated.ninVerified,
      bvnVerified: updated.bvnVerified,
      emailVerified: true,
      avatarUrl: updated.avatarUrl,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    }
  } catch (err: any) {
    console.error('markEmailVerified database error:', err)
    throw err
  }
}

/**
 * Issues a 6-digit password reset OTP via the configured SMTP transport.
 * Unknown emails resolve without side effects so callers can keep a uniform
 * response and avoid account enumeration.
 */
export async function createPasswordResetRequest(email: string): Promise<void> {
  const normalizedEmail = email.trim().toLowerCase()
  const user = await findUserByEmail(normalizedEmail)

  // Never reveal whether an account exists for this email address.
  if (!user) {
    return
  }

  try {
    await issueEmailOtp({
      email: normalizedEmail,
      purpose: 'PASSWORD_RESET',
      name: user.fullName,
      enforceCooldown: true,
    })
  } catch (err) {
    // Existing in-flight code within the cooldown window: keep the generic
    // success response without sending a duplicate email.
    if (err instanceof EmailOtpCooldownError) {
      return
    }
    // Log server-side only; the API response stays uniform for all emails.
    console.error(
      'Password reset email delivery failed:',
      err instanceof Error ? err.message : 'unknown error'
    )
  }
}

export async function resetPasswordWithCode(
  email: string,
  code: string,
  newPassword: string
): Promise<AuthedUser> {
  const normalizedEmail = email.trim().toLowerCase()

  if (newPassword.length < 8) {
    throw new Error('New password must be at least 8 characters.')
  }

  const verdict = await verifyEmailOtp({
    email: normalizedEmail,
    purpose: 'PASSWORD_RESET',
    code,
  })

  if (!verdict.ok) {
    if (verdict.reason === 'locked' || verdict.attemptsRemaining === 0) {
      throw new Error('Too many incorrect reset attempts. Please request a new code.')
    }
    throw new Error('Invalid or expired reset code. Please request a new one.')
  }

  const newHash = hashPassword(newPassword)

  try {
    const updated = await db.user.update({
      where: { email: normalizedEmail },
      data: {
        passwordHash: newHash,
        // Possession of the emailed code proves ownership of the address.
        emailVerified: true,
      },
    })

    await revokeUserSessions(updated.id, Date.now() - 1)

    return {
      id: updated.id,
      email: updated.email,
      fullName: updated.fullName,
      phone: updated.phone,
      role: updated.role as any,
      status: (updated as any).status || 'ACTIVE',
      suspensionReason: (updated as any).suspensionReason || null,
      ninVerified: updated.ninVerified,
      bvnVerified: updated.bvnVerified,
      emailVerified: true,
      avatarUrl: updated.avatarUrl,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    }
  } catch (err: any) {
    console.error('resetPasswordWithCode database error:', err)
    throw err
  }
}
