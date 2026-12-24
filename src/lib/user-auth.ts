import { cookies } from 'next/headers'
import { createHmac, createHash, scryptSync, randomBytes, randomInt, timingSafeEqual } from 'crypto'
import { db } from './db'
import { sendEmail } from './email'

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

interface PasswordResetRecord {
  email: string
  code: string // 6-digit verification code
  token: string // URL reset token
  expiresAt: number
  createdAt: string
}

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000 // 7 days
const RESET_TOKEN_TTL_MS = 15 * 60 * 1000 // 15 minutes

// In-memory store for pending password reset requests (fallback) & session revocations
const resetTokenStore = new Map<string, PasswordResetRecord>()
const resetAttemptStore = new Map<string, { count: number; resetAt: number }>()
const revokedBeforeMap = new Map<string, number>()

const MAX_RESET_ATTEMPTS = 10
const RESET_ATTEMPT_WINDOW_MS = 15 * 60 * 1000

function hashResetSecret(val: string): string {
  return createHash('sha256').update(val).digest('hex')
}

function safeHashEquals(aHex: string, bHex: string): boolean {
  try {
    const a = Buffer.from(aHex, 'hex')
    const b = Buffer.from(bHex, 'hex')
    return a.length === b.length && timingSafeEqual(a, b)
  } catch {
    return false
  }
}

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

function cleanExpiredResetTokens(): void {
  const now = Date.now()
  for (const [key, val] of resetTokenStore.entries()) {
    if (val.expiresAt <= now) {
      resetTokenStore.delete(key)
    }
  }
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
          avatarUrl: true,
          createdAt: true,
          updatedAt: true,
        },
      })
      if (!dbUser) {
        // Account no longer exists: never trust stale cookie claims.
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
        avatarUrl: dbUser.avatarUrl,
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
               "avatarUrl", "passwordHash", "createdAt"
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
            passwordHash: hash,
          },
          update: {
            role: 'ADMIN',
            ninVerified: true,
            bvnVerified: true,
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
        data: { role: 'ADMIN', passwordHash: newHash },
      })
      user.role = 'ADMIN' as any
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
// Password Reset (Forgot Password) Management
// ---------------------------------------------------------------------

export async function createPasswordResetRequest(email: string): Promise<{
  code: string
  token: string
  expiresAt: number
} | null> {
  const normalizedEmail = email.trim().toLowerCase()
  const user = await findUserByEmail(normalizedEmail)

  // Never reveal whether an account exists for this email address.
  if (!user) {
    return null
  }

  cleanExpiredResetTokens()

  const code = randomInt(100000, 1000000).toString()
  const token = randomBytes(24).toString('hex')
  const expiresAt = Date.now() + RESET_TOKEN_TTL_MS

  resetTokenStore.set(normalizedEmail, {
    email: normalizedEmail,
    code,
    token,
    expiresAt,
    createdAt: new Date().toISOString(),
  })
  resetAttemptStore.delete(normalizedEmail)

  // Persist hashed reset token in PostgreSQL so serverless instances share state
  try {
    await db.chatMessage.create({
      data: {
        channelId: 'system-password-resets',
        senderId: user.id,
        senderName: 'System',
        senderRole: 'MEMBER' as any,
        content: `[RESET_TOKEN:${JSON.stringify({
          email: normalizedEmail,
          codeHash: hashResetSecret(code),
          tokenHash: hashResetSecret(token),
          expiresAt,
        })}]`,
      },
    })
  } catch {}

  const subject = 'Reset Your Mapstar Password'
  const message = `Hello ${user.fullName || 'Mapstar User'},\n\nYour 6-digit password reset code is: ${code}\nAlternatively, use token: ${token}\nThis code expires in 15 minutes.`

  try {
    await sendEmail({
      to: normalizedEmail,
      subject,
      body: message,
    })
  } catch (err) {
    // Log server-side only; the API response stays uniform for all emails.
    console.error('Password reset email delivery failed:', err)
  }

  return { code, token, expiresAt }
}

function isResetAttemptLimited(normalizedEmail: string): boolean {
  const rec = resetAttemptStore.get(normalizedEmail)
  if (!rec) return false
  if (rec.resetAt <= Date.now()) {
    resetAttemptStore.delete(normalizedEmail)
    return false
  }
  return rec.count >= MAX_RESET_ATTEMPTS
}

function recordResetAttemptFailure(normalizedEmail: string): void {
  const now = Date.now()
  const rec = resetAttemptStore.get(normalizedEmail)
  if (!rec || rec.resetAt <= now) {
    resetAttemptStore.set(normalizedEmail, {
      count: 1,
      resetAt: now + RESET_ATTEMPT_WINDOW_MS,
    })
  } else {
    rec.count += 1
  }
}

export async function verifyResetCode(email: string, codeOrToken: string): Promise<boolean> {
  const normalizedEmail = email.trim().toLowerCase()
  const trimmed = codeOrToken.trim()

  cleanExpiredResetTokens()

  if (!normalizedEmail || !trimmed || isResetAttemptLimited(normalizedEmail)) {
    return false
  }

  let matched = false

  const record = resetTokenStore.get(normalizedEmail)
  if (record && record.expiresAt > Date.now()) {
    const candidateHash = hashResetSecret(trimmed)
    if (
      safeHashEquals(hashResetSecret(record.code), candidateHash) ||
      safeHashEquals(hashResetSecret(record.token), candidateHash)
    ) {
      matched = true
    }
  }

  if (!matched) {
    try {
      const candidateHash = hashResetSecret(trimmed)
      const rows = await db.chatMessage.findMany({
        where: {
          channelId: 'system-password-resets',
          content: { contains: `"email":"${normalizedEmail}"` },
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: { content: true },
      })
      for (const row of rows) {
        const m = row.content.match(/\[RESET_TOKEN:(.*?)\]/)
        if (m?.[1]) {
          try {
            const parsed = JSON.parse(m[1])
            if (
              parsed.email === normalizedEmail &&
              parsed.expiresAt > Date.now() &&
              (safeHashEquals(String(parsed.codeHash || ''), candidateHash) ||
                safeHashEquals(String(parsed.tokenHash || ''), candidateHash))
            ) {
              matched = true
              break
            }
          } catch {}
        }
      }
    } catch {}
  }

  if (!matched) {
    recordResetAttemptFailure(normalizedEmail)
    return false
  }

  resetAttemptStore.delete(normalizedEmail)
  return true
}

export async function resetPasswordWithCode(
  email: string,
  codeOrToken: string,
  newPassword: string
): Promise<AuthedUser> {
  const normalizedEmail = email.trim().toLowerCase()

  const isValid = await verifyResetCode(normalizedEmail, codeOrToken)
  if (!isValid) {
    throw new Error('Invalid or expired reset code. Please request a new one.')
  }

  if (newPassword.length < 8) {
    throw new Error('New password must be at least 8 characters.')
  }

  const newHash = hashPassword(newPassword)

  try {
    const updated = await db.user.update({
      where: { email: normalizedEmail },
      data: { passwordHash: newHash },
    })

    resetTokenStore.delete(normalizedEmail)
    resetAttemptStore.delete(normalizedEmail)
    await db.chatMessage.deleteMany({
      where: { channelId: 'system-password-resets', senderId: updated.id },
    }).catch(() => {})
    await revokeUserSessions(updated.id, Date.now() - 1)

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
    console.error('resetPasswordWithCode database error:', err)
    throw err
  }
}
