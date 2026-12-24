/**
 * Applies the Mapstar rate-limit bucket table during deploy.
 * Mirrors scripts/apply-payments-schema.mjs: defensive, idempotent, and never
 * blocks a build when the database is unreachable (the SQL file can be run
 * manually in Supabase's SQL editor instead).
 *
 * Usage: node scripts/apply-rate-limit-schema.mjs
 */
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { PrismaClient } from '@prisma/client'

const root = process.cwd()
const tablesFile = path.join(root, 'prisma', 'sql', 'rate_limit_table.sql')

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
  console.log('[rate-limit-schema] No real database URL configured; skipping schema apply.')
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

async function tableExists(url) {
  const prisma = new PrismaClient({
    datasources: { db: { url: withSsl(url) } },
    log: [],
  })
  try {
    const rows = await prisma.$queryRawUnsafe(
      `SELECT to_regclass('public."RateLimitBucket"')::text AS name`
    )
    return Boolean(rows && rows[0] && rows[0].name)
  } finally {
    await prisma.$disconnect().catch(() => {})
  }
}

async function main() {
  for (const url of candidates) {
    try {
      if (await tableExists(url)) {
        console.log('[rate-limit-schema] RateLimitBucket table already exists.')
        return
      }
      console.log('[rate-limit-schema] Creating RateLimitBucket table...')
      runSqlFile(tablesFile, url)
      console.log('[rate-limit-schema] RateLimitBucket table created.')
      return
    } catch (err) {
      console.warn(`[rate-limit-schema] Attempt failed: ${err.message}`)
    }
  }
  console.warn(
    '[rate-limit-schema] Could not apply RateLimitBucket table. Run prisma/sql/rate_limit_table.sql manually in Supabase.'
  )
}

main()
  .catch((err) => {
    console.warn(`[rate-limit-schema] Unexpected error: ${err?.message || err}`)
  })
  .finally(() => {
    // Always exit 0 so an unreachable DB does not block deployments.
    process.exit(0)
  })
