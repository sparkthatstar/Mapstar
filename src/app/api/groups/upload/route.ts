import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { GroupApiError, handleGroupError, requireGroupUser, requireMembership } from '@/lib/group-auth'
import { safeExtension, uploadGroupMedia } from '@/lib/group-media'
import { checkRateLimit } from '@/lib/rate-limit'
import { matchesMediaSignature } from '@/lib/media-signature'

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
])
const BLOCKED_FILE_EXTS = new Set(['exe', 'bat', 'cmd', 'com', 'msi', 'sh', 'html', 'htm', 'svg', 'js', 'mjs', 'vbs', 'ps1'])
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
const FILE_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
  'text/csv',
  'application/zip',
  'application/x-zip-compressed',
  'application/x-rar-compressed',
  'application/vnd.rar',
  'application/x-7z-compressed',
  'application/octet-stream',
])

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
    const contentType = (file.type || 'application/octet-stream').toLowerCase().split(';')[0].trim()
    const ext = safeExtension(contentType, safeExtension(file.name || '', 'bin'))

    let kind = declaredKind
    if (!kind) {
      if (IMAGE_TYPES.has(contentType)) kind = contentType === 'image/gif' ? 'gif' : 'image'
      else if (VIDEO_TYPES.has(contentType) || contentType.startsWith('video/') || VIDEO_EXTS.has(ext)) kind = 'video'
      else if (AUDIO_TYPES.has(contentType)) kind = 'audio'
      else kind = 'file'
    }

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
        if (!VIDEO_TYPES.has(contentType) && !contentType.startsWith('video/') && !VIDEO_EXTS.has(ext)) {
          throw new GroupApiError('Unsupported video type. Use MP4, WebM, MOV, MKV, AVI, M4V or 3GP.', 415)
        }
      } else if (kind === 'audio') {
        if (!AUDIO_TYPES.has(contentType)) {
          throw new GroupApiError('Unsupported audio type. Use MP3, M4A, WAV, WebM or OGG.', 415)
        }
      } else {
        kind = 'file'
        if (BLOCKED_FILE_TYPES.has(contentType) || BLOCKED_FILE_EXTS.has(ext)) {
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
    if (kind !== 'file' && !contentType.startsWith('video/') && !matchesMediaSignature(buffer, contentType)) {
      throw new GroupApiError('File contents do not match the declared media type.', 415)
    }
    if (kind === 'video' && contentType !== 'application/octet-stream' && !matchesMediaSignature(buffer, contentType)) {
      throw new GroupApiError('File contents do not match the declared video type.', 415)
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
