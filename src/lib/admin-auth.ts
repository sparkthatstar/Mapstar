import { cookies } from 'next/headers'
import {
  ADMIN_COOKIE_NAME as COOKIE_NAME,
  ADMIN_COOKIE_OPTIONS as COOKIE_OPTIONS,
} from './admin-constants'
import { db } from './db'
import { verifyPassword } from './user-auth'
import { getSessionSecret, safeEqual, signPayload, verifySignature } from './session-secret'

// Re-export so existing imports keep working
export const ADMIN_COOKIE_NAME = COOKIE_NAME
export const ADMIN_COOKIE_OPTIONS = COOKIE_OPTIONS

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000 // 7 days

const ADMIN_SECRET_ENV = ['ADMIN_SESSION_SECRET', 'USER_SESSION_SECRET']

export interface AdminSession {
  email: string
  expiresAt: number
}

/**
 * Admin sessions are signed with a server-only secret. There is deliberately
 * no built-in fallback: a missing secret disables admin sessions rather than
 * letting anyone forge a cookie.
 */
function getSecret(): string | null {
  return getSessionSecret(ADMIN_SECRET_ENV)
}

function requireSecret(): string {
  const secret = getSecret()
  if (!secret) {
    throw new Error(
      'ADMIN_SESSION_SECRET is not configured (or is shorter than 32 characters).'
    )
  }
  return secret
}

/**
 * Authenticates an administrator against the User table in PostgreSQL.
 *
 * The env-provided ADMIN_EMAIL / ADMIN_PASSWORD pair is the bootstrap
 * credential and only works for an existing ADMIN user. There are no
 * hardcoded accounts and no auto-creation: use `bun run scripts/seed.ts`
 * to create the administrator.
 */
export async function verifyCredentials(email: string, password: string): Promise<boolean> {
  const inputEmail = (email || '').trim().toLowerCase()
  const inputPassword = (password || '').trim()

  if (!inputEmail || !inputPassword) {
    return false
  }

  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase()
  const adminPassword = process.env.ADMIN_PASSWORD?.trim()
  const isBootstrapEmail = Boolean(adminEmail) && inputEmail === adminEmail

  let user
  try {
    user = await db.user.findUnique({ where: { email: inputEmail } })
  } catch (err) {
    // Fail closed: never grant a session when the database is unreachable.
    console.error('[auth] Admin login database error:', err)
    return false
  }

  // The account must already exist and hold the ADMIN role. Nothing is
  // created or promoted here, so knowing a password alone is not enough.
  if (!user || user.role !== 'ADMIN') {
    return false
  }

  // Optional bootstrap credential: only valid for the configured ADMIN_EMAIL.
  if (isBootstrapEmail && adminPassword && safeEqual(inputPassword, adminPassword)) {
    return true
  }

  // Normal path: the admin's own hashed password. This keeps existing
  // administrators able to sign in even if ADMIN_PASSWORD is not set.
  return Boolean(user.passwordHash) && verifyPassword(inputPassword, user.passwordHash)
}

export function createSessionCookie(email: string): string {
  const secret = requireSecret()
  const expiresAt = Date.now() + SESSION_TTL_MS
  const emailB64 = Buffer.from(email.toLowerCase()).toString('base64url')
  const payload = `${emailB64}.${expiresAt}`
  return `${payload}.${signPayload(payload, secret)}`
}

export function verifySessionCookie(value: string | undefined): AdminSession | null {
  if (!value) return null
  const secret = getSecret()
  if (!secret) return null
  const parts = value.split('.')
  if (parts.length !== 3) return null
  const [emailB64, expiryStr, sig] = parts
  if (!verifySignature(`${emailB64}.${expiryStr}`, sig, secret)) return null
  const expiresAt = Number(expiryStr)
  if (!Number.isFinite(expiresAt) || Date.now() > expiresAt) return null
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
  return verifySessionCookie(cookie)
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
