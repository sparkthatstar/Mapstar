/**
 * Applies the Mapstar email OTP table and User.emailVerified column during
 * deploy. Mirrors scripts/apply-rate-limit-schema.mjs: defensive, idempotent,
 * and never blocks a build when the database is unreachable (the SQL file can
 * be run manually in Supabase's SQL editor instead).
 *
 * Usage: node scripts/apply-email-otp-schema.mjs
 */
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const root = process.cwd()
const sqlFile = path.join(root, 'prisma', 'sql', 'email_otp.sql')

function isValidUrl(value) {
  if (!value) return false
  const trimmed = value.trim()
  return (
    (trimmed.startsWith('postgres://') || trimmed.startsWith('postgresql://')) &&
    !trimmed.includes('<<<') &&
    !trimmed.includes('[YOUR-') &&
    !trimmed.includes('<REGION>')
  )
}

function withSsl(url) {
  if (url.includes('sslmode=')) return url
  return `${url}${url.includes('?') ? '&' : '?'}sslmode=require`
}

const candidates = Array.from(
  new Set(
    [process.env.DIRECT_URL, process.env.DATABASE_URL]
      .filter(isValidUrl)
      .map((u) => u.trim())
  )
)

if (candidates.length === 0) {
  console.log('[email-otp-schema] No real database URL configured; skipping schema apply.')
  process.exit(0)
}

function runSqlFile(file, url) {
  const result = spawnSync(
    process.execPath,
    [
      path.join(root, 'node_modules', 'prisma', 'build', 'index.js'),
      'db',
      'execute',
      '--file',
      file,
      '--url',
      withSsl(url),
    ],
    {
      cwd: root,
      env: { ...process.env, DATABASE_URL: withSsl(url), DIRECT_URL: withSsl(url) },
      encoding: 'utf8',
      timeout: 90000,
    }
  )
  if (result.status !== 0) {
    throw new Error(
      `${result.stderr || result.stdout || 'prisma db execute failed'}`.trim().slice(0, 800)
    )
  }
}

for (const url of candidates) {
  try {
    console.log('[email-otp-schema] Ensuring EmailOtp table and User.emailVerified column...')
    runSqlFile(sqlFile, url)
    console.log('[email-otp-schema] Email OTP schema is in sync.')
    process.exit(0)
  } catch (err) {
    console.warn(`[email-otp-schema] Attempt failed: ${err.message}`)
  }
}

console.warn(
  '[email-otp-schema] Could not apply EmailOtp schema. Run prisma/sql/email_otp.sql manually in Supabase.'
)
process.exit(0)
