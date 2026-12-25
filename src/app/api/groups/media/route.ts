import { NextRequest, NextResponse } from 'next/server'
import { GroupApiError, enforceGroupRateLimit, handleGroupError, requireGroupUser, requireMembership } from '@/lib/group-auth'
import { downloadGroupMedia, parseGroupMediaUrl } from '@/lib/group-media'

export const dynamic = 'force-dynamic'

/**
 * Authenticated proxy for private group media. The stored media URL points at
 * `/api/groups/media?path=<groupId>/<file>`; only current members of that group
 * are allowed to fetch the object.
 */
export async function GET(req: NextRequest) {
  try {
    const user = await requireGroupUser()
    await enforceGroupRateLimit(req, user, 'group-media-get', 240)
    const { searchParams } = new URL(req.url)
    const path = (searchParams.get('path') || '').trim()
    const parsed = parseGroupMediaUrl(`/api/groups/media?path=${encodeURIComponent(path)}`)
    if (!parsed) throw new GroupApiError('Media not found.', 404)

    await requireMembership(parsed.groupId, user.id)

    const file = await downloadGroupMedia(parsed.path)
    if (!file) throw new GroupApiError('Media not found or storage is unavailable.', 404)

    const filename = parsed.path.split('/').pop() || 'group-media'
    const ext = /\.([a-z0-9]{1,8})$/i.exec(filename)?.[1]?.toLowerCase() || ''
    const blockedExt = ['html', 'htm', 'xhtml', 'svg', 'svgz', 'js', 'mjs', 'xml'].includes(ext)
    const rawType = (file.contentType || 'application/octet-stream').toLowerCase().split(';')[0].trim()
    const blockedType =
      rawType === 'text/html' ||
      rawType === 'application/xhtml+xml' ||
      rawType === 'image/svg+xml' ||
      rawType === 'application/javascript' ||
      rawType === 'text/javascript' ||
      rawType === 'text/xml' ||
      rawType === 'application/xml'
    const safeInline =
      !blockedExt &&
      !blockedType &&
      (/^(image|video|audio)\//.test(rawType) ||
        rawType === 'application/pdf' ||
        rawType === 'text/plain' ||
        rawType === 'text/csv')
    const contentType = blockedExt || blockedType ? 'application/octet-stream' : rawType
    const forceDownload = searchParams.get('download') === '1' || !safeInline
    const disposition = forceDownload ? 'attachment' : 'inline'
    return new Response(new Uint8Array(file.buffer), {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(file.buffer.length),
        'Cache-Control': 'private, max-age=3600',
        'Content-Disposition': `${disposition}; filename="${filename.replace(/["\\\r\n]/g, '_')}"`,
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'Cross-Origin-Resource-Policy': 'same-origin',
      },
    })
  } catch (error) {
    if (error instanceof GroupApiError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    return handleGroupError(error)
  }
}
