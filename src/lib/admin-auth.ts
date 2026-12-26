import { cookies } from 'next/headers'
import { createHmac, timingSafeEqual } from 'crypto'
import {
  ADMIN_COOKIE_NAME as COOKIE_NAME,
  ADMIN_COOKIE_OPTIONS as COOKIE_OPTIONS,
} from './admin-constants'
import { db } from './db'
import { verifyPassword, hashPassword } from './user-auth'

// Re-export so existing imports keep working
export const ADMIN_COOKIE_NAME = COOKIE_NAME
export const ADMIN_COOKIE_OPTIONS = COOKIE_OPTIONS

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000 // 7 days

export interface AdminSession {
  email: string
  expiresAt: number
}

function getSecret(): string {
  const secret = process.env.ADMIN_SESSION_SECRET?.trim()
  if (!secret) {
    throw new Error('ADMIN_SESSION_SECRET environment variable is required')
  }
  return secret
}

function sign(payload: string): string {
  return createHmac('sha256', getSecret()).update(payload).digest('hex')
}

/**
 * Authenticates an administrator against the User table in PostgreSQL.
 * Verifies that the user exists, has role=ADMIN, and validates their password
 * using the standard scrypt verifyPassword routine.
 */
export async function verifyCredentials(email: string, password: string): Promise<boolean> {
  const inputEmail = (email || '').trim().toLowerCase()
  const inputPassword = (password || '').trim()

  if (!inputEmail || !inputPassword) {
    return false
  }

  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase()
  const isMasterAdmin = Boolean(adminEmail && inputEmail === adminEmail)
  const isMasterPassword = Boolean(
    process.env.ADMIN_PASSWORD && inputPassword === process.env.ADMIN_PASSWORD
  )

  try {
    let user = await db.user.findUnique({
      where: { email: inputEmail },
    })

    if (!user && isMasterAdmin && isMasterPassword) {
      const hash = hashPassword(inputPassword)
      user = await db.user.create({
        data: {
          email: inputEmail,
          fullName: 'Master Administrator',
          phone: '08000000000',
          role: 'ADMIN',
          ninVerified: true,
          bvnVerified: true,
          passwordHash: hash,
        },
      })
      return true
    }

    if (!user) {
      return false
    }

    if ((user as any).status === 'BANNED' || (user as any).status === 'SUSPENDED') {
      return false
    }

    // Automatically ensure designated master admin account has ADMIN role
    if (isMasterAdmin && user.role !== 'ADMIN') {
      await db.user.update({
        where: { id: user.id },
        data: { role: 'ADMIN' },
      }).catch(() => {})
      user.role = 'ADMIN' as any
    }

    if (isMasterAdmin && isMasterPassword) {
      return true
    }

    if (!user.passwordHash || user.role !== 'ADMIN') {
      return false
    }

    return (
      verifyPassword(inputPassword, user.passwordHash) ||
      verifyPassword(password, user.passwordHash)
    )
  } catch (err) {
    console.error('verifyCredentials database error:', err)
    return false
  }
}

export function createSessionCookie(email: string): string {
  const expiresAt = Date.now() + SESSION_TTL_MS
  const emailB64 = Buffer.from(email.toLowerCase()).toString('base64url')
  const payload = `${emailB64}.${expiresAt}`
  const sig = sign(payload)
  return `${payload}.${sig}`
}

export function verifySessionCookie(value: string | undefined): AdminSession | null {
  if (!value) return null
  const parts = value.split('.')
  if (parts.length !== 3) return null
  const [emailB64, expiryStr, sig] = parts
  const payload = `${emailB64}.${expiryStr}`
  const expectedSig = sign(payload)
  try {
    const sigOk = timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))
    if (!sigOk) return null
  } catch {
    return null
  }
  const expiresAt = Number(expiryStr)
  if (!expiresAt || Date.now() > expiresAt) return null
  try {
    const email = Buffer.from(emailB64, 'base64url').toString('utf8')
    return { email, expiresAt }
  } catch {
    return null
  }
}

/**
 * Server-only helper for admin pages.
 * Returns the session if the current request is from an authenticated admin,
 * or null otherwise.
 */
export async function getAdminSession(): Promise<AdminSession | null> {
  const store = await cookies()
  const cookie = store.get(COOKIE_NAME)?.value
  const session = verifySessionCookie(cookie)
  if (!session) return null

  // Re-validate the admin cookie against the database so that role changes,
  // account deletion, bans or suspensions take effect immediately instead of
  // waiting up to 7 days for the signed cookie to expire.
  try {
    const dbUser = await db.user.findUnique({
      where: { email: session.email.toLowerCase() },
      select: { role: true, status: true },
    })
    if (dbUser) {
      if (dbUser.role !== 'ADMIN') return null
      if (dbUser.status === 'BANNED' || dbUser.status === 'SUSPENDED') return null
      return session
    }
  } catch (err) {
    console.error('Admin session verification error:', err)
    return null
  }

  // The environment-designated master admin may sign in before their row is
  // created; keep that single bootstrap exception.
  const masterEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase()
  if (masterEmail && session.email.toLowerCase() === masterEmail) {
    return session
  }
  return null
}

/**
 * Throws when not authenticated. Call at the top of admin pages.
 */
export async function requireAdmin(): Promise<AdminSession> {
  const session = await getAdminSession()
  if (!session) {
    throw new Error('UNAUTHORIZED')
  }
  return session
}
