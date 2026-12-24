/**
 * Applies the Mapstar KYC (Didit) + webhook idempotency tables during deploy.
 * Mirrors scripts/apply-group-schema.mjs: defensive, idempotent, and never
 * blocks a build when the database is unreachable (the SQL file can be run
 * manually in Supabase's SQL editor instead).
 *
 * Usage: node scripts/apply-kyc-schema.mjs
 */
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { PrismaClient } from '@prisma/client'

const root = process.cwd()
const tablesFile = path.join(root, 'prisma', 'sql', 'kyc_tables.sql')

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
  console.log('[kyc-schema] No real database URL configured; skipping schema apply.')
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
      `SELECT to_regclass('public."KycSession"')::text AS name, to_regclass('public."WebhookEvent"')::text AS webhooks`
    )
    return Boolean(rows && rows[0] && rows[0].name && rows[0].webhooks)
  } finally {
    await prisma.$disconnect().catch(() => {})
  }
}

async function main() {
  for (const url of candidates) {
    try {
      if (await tableExists(url)) {
        console.log('[kyc-schema] KYC tables already exist.')
        return
      }
      console.log('[kyc-schema] Creating KYC session + webhook tables...')
      runSqlFile(tablesFile, url)
      console.log('[kyc-schema] KYC tables created.')
      return
    } catch (err) {
      console.warn(`[kyc-schema] Attempt failed: ${err.message}`)
    }
  }
  console.warn('[kyc-schema] Could not apply KYC tables. Run prisma/sql/kyc_tables.sql manually in Supabase.')
}

main()
  .catch((err) => {
    console.warn(`[kyc-schema] Unexpected error: ${err?.message || err}`)
  })
  .finally(() => {
    // Always exit 0 so an unreachable DB does not block deployments.
    process.exit(0)
  })
