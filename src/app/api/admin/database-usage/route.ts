import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getAdminSession } from '@/lib/admin-auth'
import { getUserSession } from '@/lib/user-auth'
import { checkRateLimit } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

async function verifyIsAdmin(): Promise<boolean> {
  const session = await getAdminSession().catch(() => null)
  if (session) return true
  const user = await getUserSession().catch(() => null)
  return Boolean(user && user.role === 'ADMIN')
}

// Supabase free-tier quotas (shared project limits).
const FREE_DB_LIMIT_BYTES = 500 * 1024 * 1024 // 500 MB database
const FREE_STORAGE_LIMIT_BYTES = 1024 * 1024 * 1024 // 1 GB file storage

function toNumber(v: any): number | null {
  if (v === null || v === undefined) return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

export async function GET(req: NextRequest) {
  if (!(await verifyIsAdmin())) {
    return NextResponse.json({ error: 'Unauthorized — administrator privileges required' }, { status: 401 })
  }
  const limit = await checkRateLimit(req, {
    prefix: 'admin-database-usage',
    maxAttempts: 60,
    windowMs: 60 * 1000,
  })
  if (!limit.allowed) {
    return NextResponse.json({ error: 'Too many requests. Please wait a moment.' }, { status: 429 })
  }

  const [dbSizeRows, storageRows, tableRows] = await Promise.all([
    db
      .$queryRaw<Array<{ bytes: bigint | number }>>`SELECT pg_database_size(current_database()) AS bytes`
      .catch(() => [] as Array<{ bytes: bigint | number }>),
    db
      .$queryRaw<Array<{ bytes: bigint | number | null }>>`SELECT COALESCE(SUM((metadata->>'size')::bigint), 0) AS bytes FROM storage.objects`
      .catch(() => [] as Array<{ bytes: bigint | number | null }>),
    db
      .$queryRaw<Array<{ name: string; bytes: bigint | number }>>`
        SELECT c.relname AS name, pg_total_relation_size(c.oid) AS bytes
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind = 'r'
        ORDER BY pg_total_relation_size(c.oid) DESC
        LIMIT 10
      `
      .catch(() => [] as Array<{ name: string; bytes: bigint | number }>),
  ])

  const dbSizeBytes = toNumber((dbSizeRows as any[])?.[0]?.bytes)
  const storageBytes = toNumber((storageRows as any[])?.[0]?.bytes)

  return NextResponse.json({
    ok: true,
    dbSizeBytes,
    storageBytes,
    dbFreeLimitBytes: FREE_DB_LIMIT_BYTES,
    storageFreeLimitBytes: FREE_STORAGE_LIMIT_BYTES,
    dbPercentUsed:
      dbSizeBytes !== null ? Math.min(100, (dbSizeBytes / FREE_DB_LIMIT_BYTES) * 100) : null,
    storagePercentUsed:
      storageBytes !== null
        ? Math.min(100, (storageBytes / FREE_STORAGE_LIMIT_BYTES) * 100)
        : null,
    topTables: (tableRows as any[]).map((r) => ({
      name: String(r.name),
      bytes: toNumber(r.bytes),
    })),
  })
}
