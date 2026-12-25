import { randomBytes } from 'crypto'
import { GroupApiError } from '@/lib/group-auth'

export const GROUP_MEDIA_BUCKET = 'group-media'

export function getSupabaseConfig() {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '')
  const key = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    ''
  ).trim()
  return { url, key }
}

export function supabaseStorageReady() {
  const { url, key } = getSupabaseConfig()
  if (!url || !key) return false
  if (/your-|<<<|placeholder|example/i.test(url) || /your-|<<<|placeholder|example/i.test(key)) {
    return false
  }
  return true
}

/** Builds the authenticated media proxy URL stored on group messages. */
export function groupMediaProxyUrl(storedPath: string) {
  return `/api/groups/media?path=${encodeURIComponent(storedPath)}`
}

/**
 * Extracts the storage path + owning group from a stored media URL.
 * Rejects path traversal segments and malformed object keys.
 */
export function parseGroupMediaUrl(mediaUrl?: string | null): { path: string; groupId: string } | null {
  if (!mediaUrl) return null
  try {
    const url = new URL(mediaUrl, 'http://mapstar.local')
    if (url.pathname !== '/api/groups/media') return null
    const path = url.searchParams.get('path') || ''
    const match = /^([A-Za-z0-9_-]{8,64})\/([A-Za-z0-9_-][A-Za-z0-9._-]{0,160})$/.exec(path)
    if (!match) return null
    if (match[2].includes('..')) return null
    return { groupId: match[1], path }
  } catch {
    return null
  }
}

export function isInlineDataUrl(mediaUrl?: string | null) {
  return typeof mediaUrl === 'string' && mediaUrl.startsWith('data:')
}

// Explicit MIME allowlist for inline data-URL fallbacks. It mirrors the upload
// routes' allowed media/document types and deliberately excludes active web
// content (SVG, HTML/XHTML, XML, JavaScript, executables).
const SAFE_INLINE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
  'video/mp4',
  'video/m4v',
  'video/x-m4v',
  'video/webm',
  'video/quicktime',
  'video/x-matroska',
  'video/x-msvideo',
  'video/avi',
  'video/3gpp',
  'video/3gpp2',
  'video/ogg',
  'video/mpeg',
  'video/mp2t',
  'video/x-flv',
  'video/x-ms-wmv',
  'audio/mpeg',
  'audio/mp3',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/wav',
  'audio/x-wav',
  'audio/webm',
  'audio/ogg',
  'application/pdf',
  'application/msword',
  'application/vnd.ms-excel',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/zip',
  'application/x-zip-compressed',
  'application/vnd.rar',
  'application/x-rar-compressed',
  'application/x-7z-compressed',
  'text/plain',
  'text/csv',
  'application/octet-stream',
])

function isSafeInlineMimeType(mime: string) {
  return SAFE_INLINE_MIME_TYPES.has(mime.toLowerCase())
}

export function isValidGroupMediaUrl(mediaUrl?: string | null) {
  if (!mediaUrl) return false
  if (parseGroupMediaUrl(mediaUrl)) return true
  if (isInlineDataUrl(mediaUrl)) {
    if (mediaUrl.length > 4 * 1024 * 1024) return false
    // Accept inline upload fallbacks for media and safe document types only;
    // SVG/HTML/XML/script data URLs must never be accepted from clients.
    const match =
      /^data:([a-z0-9][a-z0-9.+-]*\/[a-z0-9][a-z0-9.+-]*);base64,([A-Za-z0-9+/]+={0,2})$/i.exec(mediaUrl)
    if (!match) return false
    return isSafeInlineMimeType(match[1])
  }
  return false
}

export function safeExtension(nameOrMime: string, fallback = 'bin') {
  const mime = nameOrMime.toLowerCase()
  const map: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'image/avif': 'avif',
    'video/mp4': 'mp4',
    'video/m4v': 'm4v',
    'video/x-m4v': 'm4v',
    'video/webm': 'webm',
    'video/quicktime': 'mov',
    'video/x-matroska': 'mkv',
    'video/x-msvideo': 'avi',
    'video/avi': 'avi',
    'video/3gpp': '3gp',
    'video/3gpp2': '3g2',
    'video/ogg': 'ogv',
    'video/mpeg': 'mpeg',
    'video/mp2t': 'ts',
    'video/x-flv': 'flv',
    'video/x-ms-wmv': 'wmv',
    'audio/mpeg': 'mp3',
    'audio/mp3': 'mp3',
    'audio/mp4': 'm4a',
    'audio/m4a': 'm4a',
    'audio/x-m4a': 'm4a',
    'audio/wav': 'wav',
    'audio/x-wav': 'wav',
    'audio/webm': 'webm',
    'audio/ogg': 'ogg',
    'application/pdf': 'pdf',
    'application/msword': 'doc',
    'application/vnd.ms-excel': 'xls',
    'application/vnd.ms-powerpoint': 'ppt',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
    'application/zip': 'zip',
    'application/x-zip-compressed': 'zip',
    'application/vnd.rar': 'rar',
    'application/x-rar-compressed': 'rar',
    'application/x-7z-compressed': '7z',
    'text/plain': 'txt',
    'text/csv': 'csv',
  }
  if (map[mime]) return map[mime]
  const ext = /\.([a-z0-9]{1,8})$/i.exec(nameOrMime)
  if (ext) return ext[1].toLowerCase()
  return fallback
}

/**
 * Makes sure the private group-media bucket exists. The SQL bootstrap creates
 * it too, but deployments where the DB role cannot touch the storage schema
 * can still self-heal through the Storage API.
 */
async function ensureGroupMediaBucket(url: string, key: string): Promise<boolean> {
  try {
    const res = await fetch(`${url}/storage/v1/bucket`, {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: GROUP_MEDIA_BUCKET,
        name: GROUP_MEDIA_BUCKET,
        public: false,
        file_size_limit: 52428800,
      }),
    })
    if (res.ok) return true
    const text = await res.text().catch(() => '')
    // Already existing bucket is fine; surface anything else in server logs.
    if (/already exists|duplicate/i.test(text)) return true
    console.warn('[group-media] bucket setup failed:', res.status, text.slice(0, 300))
    return false
  } catch (err: any) {
    console.warn('[group-media] bucket setup error:', err?.message || err)
    return false
  }
}

/** Uploads a buffer into the private group-media bucket under the group folder. */
export async function uploadGroupMedia(params: {
  groupId: string
  buffer: Buffer
  contentType: string
  ext: string
}): Promise<{ url: string; path: string } | null> {
  if (!supabaseStorageReady()) return null
  const { url, key } = getSupabaseConfig()
  const fileName = `${Date.now()}_${randomBytes(8).toString('hex')}.${params.ext}`
  const storedPath = `${params.groupId}/${fileName}`

  const putObject = () =>
    fetch(`${url}/storage/v1/object/${GROUP_MEDIA_BUCKET}/${storedPath}`, {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': params.contentType || 'application/octet-stream',
        'x-upsert': 'false',
      },
      body: params.buffer as any,
    })

  try {
    let res = await putObject()
    if (!res.ok) {
      const text = await res.text().catch(() => '')
      console.warn('[group-media] upload failed:', res.status, text.slice(0, 300))
      if (res.status === 404 || /bucket/i.test(text)) {
        await ensureGroupMediaBucket(url, key)
        res = await putObject()
        if (res.ok) return { url: groupMediaProxyUrl(storedPath), path: storedPath }
        const retryText = await res.text().catch(() => '')
        console.warn('[group-media] retry failed:', res.status, retryText.slice(0, 300))
      }
      return null
    }
    return { url: groupMediaProxyUrl(storedPath), path: storedPath }
  } catch (err: any) {
    console.warn('[group-media] upload error:', err?.message || err)
    return null
  }
}

/** Copies a stored media object into another group folder (used when forwarding). */
export async function copyGroupMediaToGroup(
  mediaUrl: string,
  targetGroupId: string
): Promise<{ url: string } | null> {
  if (isInlineDataUrl(mediaUrl)) return null
  const parsed = parseGroupMediaUrl(mediaUrl)
  if (!parsed) return null
  if (!supabaseStorageReady()) {
    throw new GroupApiError('Media forwarding is temporarily unavailable because cloud storage is not configured.', 503)
  }
  const { url, key } = getSupabaseConfig()
  const existingExt = /\.([A-Za-z0-9]{1,8})$/.exec(parsed.path)?.[1] || 'bin'
  const newPath = `${targetGroupId}/${Date.now()}_${Math.random().toString(36).slice(2, 10)}.${existingExt}`
  try {
    const res = await fetch(`${url}/storage/v1/object/copy`, {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        bucketId: GROUP_MEDIA_BUCKET,
        sourceKey: parsed.path,
        destinationKey: newPath,
      }),
    })
    if (!res.ok) {
      const text = await res.text().catch(() => '')
      console.warn('[group-media] copy failed:', res.status, text.slice(0, 300))
      throw new GroupApiError('Could not forward this media right now. Please try again.', 502)
    }
    return { url: groupMediaProxyUrl(newPath) }
  } catch (err: any) {
    if (err instanceof GroupApiError) throw err
    throw new GroupApiError('Could not forward this media right now. Please try again.', 502)
  }
}

/** Downloads a media object from the private bucket for the auth proxy route. */
export async function downloadGroupMedia(storedPath: string) {
  if (!supabaseStorageReady()) return null
  const { url, key } = getSupabaseConfig()
  const res = await fetch(
    `${url}/storage/v1/object/authenticated/${GROUP_MEDIA_BUCKET}/${storedPath}`,
    {
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
      },
      cache: 'no-store',
    }
  )
  if (!res.ok) return null
  const buffer = Buffer.from(await res.arrayBuffer())
  return {
    buffer,
    contentType: res.headers.get('content-type') || 'application/octet-stream',
  }
}
