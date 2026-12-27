import path from 'node:path'
import { spawnSync } from 'node:child_process'

const root = process.cwd()
const tablesFile = path.join(root, 'prisma', 'sql', 'integrity_tables.sql')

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
  console.log('[integrity-schema] No real database URL configured; skipping schema apply.')
  process.exit(0)
}

for (const rawUrl of candidates) {
  const result = spawnSync(
    process.execPath,
    [
      path.join(root, 'node_modules', 'prisma', 'build', 'index.js'),
      'db',
      'execute',
      '--file',
      tablesFile,
    ],
    {
      cwd: root,
      env: { ...process.env, DATABASE_URL: withSsl(rawUrl) },
      encoding: 'utf8',
    }
  )
  if (result.status === 0) {
    console.log('[integrity-schema] MIS tables are in sync.')
    process.exit(0)
  }
}

console.warn('[integrity-schema] Could not apply integrity_tables.sql during build; run it in Supabase SQL editor if needed.')
