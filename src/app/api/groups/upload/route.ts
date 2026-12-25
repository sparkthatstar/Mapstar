import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { GroupApiError, handleGroupError, requireGroupUser, requireMembership } from '@/lib/group-auth'
import { safeExtension, uploadGroupMedia } from '@/lib/group-media'
import { checkRateLimit } from '@/lib/rate-limit'
import { inspectMediaSignature } from '@/lib/media-signature'

export const dynamic = 'force-dynamic'

const MAX_INLINE_FALLBACK_BYTES = 1.5 * 1024 * 1024

const IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/gif',
])
const VIDEO_TYPES = new Set([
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
])
const VIDEO_EXTS = new Set(['mp4', 'm4v', 'mov', 'webm', 'mkv', 'avi', '3gp', '3g2', 'ogv', 'mpeg', 'mpg', 'ts', 'flv', 'wmv'])
const BLOCKED_FILE_TYPES = new Set([
  'text/html',
  'application/xhtml+xml',
  'image/svg+xml',
  'application/javascript',
  'text/javascript',
  'application/x-msdownload',
  'application/x-msdos-program',
  'application/x-sh',
  'application/x-executable',
  'application/x-shockwave-flash',
  'application/java-archive',
])
const BLOCKED_FILE_EXTS = new Set([
  'exe',
  'bat',
  'cmd',
  'com',
  'msi',
  'sh',
  'html',
  'htm',
  'xhtml',
  'svg',
  'svgz',
  'js',
  'mjs',
  'vbs',
  'ps1',
  'jar',
  'swf',
  'hta',
  'lnk',
])
const AUDIO_TYPES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/wav',
  'audio/x-wav',
  'audio/webm',
  'audio/ogg',
])

const IMAGE_MIME_BY_EXT: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
}
const VIDEO_MIME_BY_EXT: Record<string, string> = {
  mp4: 'video/mp4',
  m4v: 'video/x-m4v',
  mov: 'video/quicktime',
  webm: 'video/webm',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo',
  '3gp': 'video/3gpp',
  '3g2': 'video/3gpp2',
  ogv: 'video/ogg',
  mpeg: 'video/mpeg',
  mpg: 'video/mpeg',
  ts: 'video/mp2t',
  flv: 'video/x-flv',
  wmv: 'video/x-ms-wmv',
}
const AUDIO_MIME_BY_EXT: Record<string, string> = {
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  webm: 'audio/webm',
}
const FILE_MIME_BY_EXT: Record<string, string> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  zip: 'application/zip',
  rar: 'application/vnd.rar',
  '7z': 'application/x-7z-compressed',
  txt: 'text/plain',
  csv: 'text/csv',
}

const LIMITS: Record<string, number> = {
  image: 10 * 1024 * 1024,
  gif: 10 * 1024 * 1024,
  avatar: 6 * 1024 * 1024,
  video: 50 * 1024 * 1024,
  audio: 15 * 1024 * 1024,
  file: 25 * 1024 * 1024,
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireGroupUser()
    const limit = await checkRateLimit(req, {
      prefix: 'group-upload',
      maxAttempts: 80,
      windowMs: 10 * 60 * 1000,
      identifier: user.id,
    })
    if (!limit.allowed) {
      return NextResponse.json(
        { error: 'Too many uploads. Please wait a moment and try again.' },
        { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
      )
    }

    const formData = await req.formData()
    const groupId = String(formData.get('groupId') || '').trim()
    const file = formData.get('file') as File | null
    if (!groupId) throw new GroupApiError('Group ID is required.', 400)
    if (groupId.length > 100 || !/^[A-Za-z0-9_-]+$/.test(groupId)) {
      throw new GroupApiError('Invalid Group ID.', 400)
    }
    if (!file || typeof file === 'string') throw new GroupApiError('Choose a file to upload.', 400)

    const membership = await requireMembership(groupId, user.id)
    const group = await db.groupChat.findUnique({ where: { id: groupId }, select: { allowMemberMedia: true } })
    if (!group) throw new GroupApiError('This group no longer exists.', 404)

    const declaredKind = String(formData.get('kind') || '').toLowerCase().trim()
    if (declaredKind.length > 20) throw new GroupApiError('Invalid media kind.', 400)
    const rawContentType = (file.type || '').toLowerCase().split(';')[0].trim()
    const rawExt = safeExtension(file.name || '', 'bin')
    const isGenericType = !rawContentType || rawContentType === 'application/octet-stream'
    let contentType = rawContentType || 'application/octet-stream'

    let kind = declaredKind
    if (!kind) {
      if (IMAGE_TYPES.has(contentType) || IMAGE_MIME_BY_EXT[rawExt]) {
        kind = contentType === 'image/gif' || IMAGE_MIME_BY_EXT[rawExt] === 'image/gif' ? 'gif' : 'image'
      } else if (VIDEO_TYPES.has(contentType) || VIDEO_EXTS.has(rawExt)) {
        kind = 'video'
      } else if (AUDIO_TYPES.has(contentType) || AUDIO_MIME_BY_EXT[rawExt]) {
        kind = 'audio'
      } else {
        kind = 'file'
      }
    }

    // Browsers/OSes sometimes report generic `application/octet-stream` (or
    // an empty type) for real media/documents. Infer the canonical MIME type
    // from the extension, which is then verified against the file magic bytes.
    if (isGenericType) {
      const inferred =
        kind === 'video' || kind === 'gif'
          ? kind === 'gif'
            ? IMAGE_MIME_BY_EXT[rawExt]
            : VIDEO_MIME_BY_EXT[rawExt]
          : kind === 'image' || kind === 'avatar'
          ? IMAGE_MIME_BY_EXT[rawExt]
          : kind === 'audio'
          ? AUDIO_MIME_BY_EXT[rawExt]
          : FILE_MIME_BY_EXT[rawExt]
      if (inferred) contentType = inferred
    }
    const ext = safeExtension(contentType, rawExt)

    if (kind === 'avatar') {
      if (membership.role !== 'ADMIN') {
        throw new GroupApiError('Only group admins can change the group photo.', 403)
      }
      if (!IMAGE_TYPES.has(contentType)) {
        throw new GroupApiError('Group photo must be a PNG, JPEG, WebP, AVIF or GIF image.', 415)
      }
    } else {
      if (membership.role !== 'ADMIN' && !group.allowMemberMedia) {
        throw new GroupApiError('Only group admins can share media in this group.', 403)
      }
      if (kind === 'image' || kind === 'gif') {
        if (!IMAGE_TYPES.has(contentType)) {
          throw new GroupApiError('Unsupported image type. Use JPEG, PNG, WebP, AVIF or GIF.', 415)
        }
      } else if (kind === 'video') {
        if (!VIDEO_TYPES.has(contentType)) {
          throw new GroupApiError('Unsupported video type. Use MP4, WebM, MOV, MKV, AVI, M4V or 3GP.', 415)
        }
      } else if (kind === 'audio') {
        if (!AUDIO_TYPES.has(contentType)) {
          throw new GroupApiError('Unsupported audio type. Use MP3, M4A, WAV, WebM or OGG.', 415)
        }
      } else {
        kind = 'file'
        if (
          BLOCKED_FILE_TYPES.has(contentType) ||
          BLOCKED_FILE_EXTS.has(rawExt) ||
          BLOCKED_FILE_EXTS.has(ext)
        ) {
          throw new GroupApiError('Executable or active web files cannot be shared for security reasons.', 415)
        }
      }
    }

    const maxBytes = LIMITS[kind] || LIMITS.file
    if (file.size > maxBytes) {
      throw new GroupApiError(
        `That file is too large. Maximum size is ${Math.round(maxBytes / (1024 * 1024))} MB.`,
        413
      )
    }
    if (file.size === 0) throw new GroupApiError('That file is empty.', 400)

    const buffer = Buffer.from(await file.arrayBuffer())
    const signature = inspectMediaSignature(buffer, contentType)
    if (kind === 'file') {
      // Document types with known magic bytes (PDF, Office, archives) must match;
      // text/generic/unknown documents remain allowed and are served safely.
      if (signature === 'invalid') {
        throw new GroupApiError('File contents do not match the declared document type.', 415)
      }
    } else if (signature !== 'valid') {
      throw new GroupApiError('File contents do not match the declared media type.', 415)
    }

    const safeFileName =
      typeof file.name === 'string' && file.name.trim()
        ? file.name.trim().replace(/[<>"'/\\\r\n\0]/g, '_').slice(0, 150)
        : `file.${ext}`
    const uploaded = await uploadGroupMedia({
      groupId,
      buffer,
      contentType: contentType || 'application/octet-stream',
      ext,
    })

    if (uploaded) {
      return NextResponse.json({
        success: true,
        url: uploaded.url,
        name: safeFileName,
        mime: contentType,
        size: buffer.length,
        kind,
      })
    }

    if (buffer.length > MAX_INLINE_FALLBACK_BYTES) {
      throw new GroupApiError(
        'Cloud media storage is unavailable and this file is too large for the temporary direct fallback. Please try again shortly.',
        503
      )
    }

    return NextResponse.json({
      success: true,
      url: `data:${contentType || 'application/octet-stream'};base64,${buffer.toString('base64')}`,
      name: safeFileName,
      mime: contentType,
      size: buffer.length,
      kind,
      fallback: true,
    })
  } catch (error) {
    return handleGroupError(error)
  }
}
