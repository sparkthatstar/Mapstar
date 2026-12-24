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
    const disposition = searchParams.get('download') === '1' ? 'attachment' : 'inline'
    return new Response(new Uint8Array(file.buffer), {
      status: 200,
      headers: {
        'Content-Type': file.contentType,
        'Content-Length': String(file.buffer.length),
        'Cache-Control': 'private, max-age=3600',
        'Content-Disposition': `${disposition}; filename="${filename.replace(/["\\\r\n]/g, '_')}"`,
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch (error) {
    if (error instanceof GroupApiError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    return handleGroupError(error)
  }
}
