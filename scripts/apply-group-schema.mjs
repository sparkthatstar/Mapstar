/**
 * Applies the Mapstar Group Chat tables + RLS policies to the configured
 * Supabase PostgreSQL database during deployment.
 *
 * The script is intentionally defensive: if no real database URL is
 * configured (e.g. local demo template env) it exits cleanly, and if the
 * database is temporarily unreachable the build continues (the deployment
 * logs explain what to run manually).
 *
 * Usage: node scripts/apply-group-schema.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { PrismaClient } from '@prisma/client'

const root = process.cwd()
const tablesFile = path.join(root, 'prisma', 'sql', 'group_chat_tables.sql')
const securityFile = path.join(root, 'prisma', 'sql', 'group_chat_security.sql')

function isValidUrl(value) {
  if (!value) return false
  const trimmed = value.trim()
  return (
    trimmed.startsWith('postgres://') ||
    trimmed.startsWith('postgresql://')
  ) && !trimmed.includes('<<<') && !trimmed.includes('[YOUR-') && !trimmed.includes('<REGION>')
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
  console.log('[group-schema] No real database URL configured; skipping schema apply.')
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
      `SELECT to_regclass('public."GroupChat"')::text AS name`
    )
    return Boolean(rows && rows[0] && rows[0].name)
  } finally {
    await prisma.$disconnect().catch(() => {})
  }
}

async function main() {
  // 1. Create tables once (guarded by table existence check so re-deploys are safe).
  let tablesUrl = null
  for (const url of candidates) {
    try {
      const exists = await tableExists(url)
      if (exists) {
        console.log('[group-schema] Group chat tables already exist.')
        tablesUrl = url
        break
      }
      console.log('[group-schema] Creating group chat tables...')
      runSqlFile(tablesFile, url)
      console.log('[group-schema] Group chat tables created.')
      tablesUrl = url
      break
    } catch (err) {
      console.warn(`[group-schema] Table setup attempt failed: ${err.message}`)
    }
  }

  if (!tablesUrl) {
    console.warn('[group-schema] Could not apply group chat tables. Run prisma/sql/group_chat_tables.sql manually.')
    return
  }

  // 2. Security policies + private storage bucket (idempotent, applied every deploy).
  const securityTargets = Array.from(new Set([tablesUrl, ...candidates]))
  for (const url of securityTargets) {
    try {
      runSqlFile(securityFile, url)
      console.log('[group-schema] RLS policies and private media bucket are in sync.')
      return
    } catch (err) {
      console.warn(`[group-schema] Security policy apply attempt failed: ${err.message}`)
    }
  }
  console.warn('[group-schema] Could not apply RLS policies. Run prisma/sql/group_chat_security.sql manually in Supabase.')
}

main()
  .catch((err) => {
    console.warn(`[group-schema] Unexpected error: ${err?.message || err}`)
  })
  .finally(() => {
    // Always exit 0 so an unreachable DB does not block shipping other UI fixes.
    process.exit(0)
  })
