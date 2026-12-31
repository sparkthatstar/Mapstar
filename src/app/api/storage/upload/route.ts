import { NextRequest, NextResponse } from 'next/server'
import { randomBytes } from 'crypto'
import { getUserSession } from '@/lib/user-auth'
import { checkRateLimit } from '@/lib/rate-limit'
import { matchesMediaSignature } from '@/lib/media-signature'

export const dynamic = 'force-dynamic'

function getSupabaseUrl(): string {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  if (!url) throw new Error('NEXT_PUBLIC_SUPABASE_URL environment variable is required')
  return url
}

function getSupabaseKey(): string {
  return process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''
}

const MAX_IMAGE_BYTES = 10 * 1024 * 1024 // 10 MB
const MAX_VIDEO_BYTES = 50 * 1024 * 1024 // 50 MB
const MAX_AUDIO_BYTES = 15 * 1024 * 1024 // 15 MB
/**
 * When cloud storage is unavailable we fall back to an inline data URL. That
 * value is stored in the database, so keep it small or a listing row can grow
 * into megabytes.
 */
const MAX_INLINE_FALLBACK_BYTES = 2 * 1024 * 1024 // 2 MB

const IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/gif',
])

const VIDEO_TYPES = new Set(['video/mp4', 'video/webm', 'video/quicktime'])

const AUDIO_TYPES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/ogg',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
])

const EXTENSION_BY_TYPE: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'audio/webm': 'webm',
  'audio/mp4': 'm4a',
  'audio/m4a': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/ogg': 'ogg',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
}

/**
 * POST /api/storage/upload
 * Uploads photos and videos for property listings to cloud storage.
 */
export async function POST(req: NextRequest) {
  const user = await getUserSession()
  if (!user) {
    return NextResponse.json({ error: 'You must be logged in to upload media.' }, { status: 401 })
  }

  const limit = await checkRateLimit(req, {
    prefix: 'storage-upload',
    maxAttempts: 40,
    windowMs: 10 * 60 * 1000,
    identifier: user.id,
  })
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many uploads. Please wait a moment and try again.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
    )
  }

  try {
    const formData = await req.formData()
    const file = formData.get('file') as File | null
    const rawType = formData.get('type') as string
    const type = rawType === 'video' ? 'video' : rawType === 'audio' ? 'audio' : 'image'

    if (!file || typeof file === 'string') {
      return NextResponse.json({ error: 'No file provided in upload request.' }, { status: 400 })
    }

    const contentType = (file.type || '').toLowerCase().split(';')[0].trim()
    const allowedTypes =
      type === 'video' ? VIDEO_TYPES : type === 'audio' ? AUDIO_TYPES : IMAGE_TYPES

    if (!allowedTypes.has(contentType)) {
      return NextResponse.json(
        {
          error:
            type === 'video'
              ? 'Unsupported video type. Use MP4, WebM or MOV.'
              : type === 'audio'
              ? 'Unsupported audio type. Use WebM, M4A, OGG, MP3 or WAV.'
              : 'Unsupported image type. Use JPEG, PNG, WebP, AVIF or GIF.',
        },
        { status: 415 }
      )
    }

    const maxBytes =
      type === 'video' ? MAX_VIDEO_BYTES : type === 'audio' ? MAX_AUDIO_BYTES : MAX_IMAGE_BYTES
    if (file.size > maxBytes) {
      return NextResponse.json(
        { error: `File is too large. Maximum size is ${Math.round(maxBytes / (1024 * 1024))} MB.` },
        { status: 413 }
      )
    }

    const buffer = Buffer.from(await file.arrayBuffer())

    if (buffer.length === 0) {
      return NextResponse.json({ error: 'The uploaded file is empty.' }, { status: 400 })
    }

    if (!matchesMediaSignature(buffer, contentType)) {
      return NextResponse.json(
        { error: 'File contents do not match the declared media type.' },
        { status: 415 }
      )
    }

    const fileExt =
      EXTENSION_BY_TYPE[contentType] ||
      (type === 'video' ? 'mp4' : type === 'audio' ? 'webm' : 'jpg')
    const safeOwnerId = user.id.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80) || 'user'
    const fileName = `${type}s/${safeOwnerId}_${Date.now()}_${randomBytes(8).toString('hex')}.${fileExt}`
    const safeFileName =
      typeof file.name === 'string' && file.name.trim()
        ? file.name.trim().replace(/[<>"'/\\\r\n\0]/g, '_').slice(0, 150)
        : `${type}.${fileExt}`

    // 1. Upload directly to storage endpoint using fetch
    const supabaseUrl = getSupabaseUrl()
    const supabaseKey = getSupabaseKey()
    if (supabaseUrl && supabaseKey) {
      try {
        const uploadUrl = `${supabaseUrl}/storage/v1/object/listings/${fileName}`
        const res = await fetch(uploadUrl, {
          method: 'POST',
          headers: {
            apikey: supabaseKey,
            Authorization: `Bearer ${supabaseKey}`,
            'Content-Type': contentType,
            'x-upsert': 'false',
          },
          body: buffer,
        })

        if (res.ok) {
          const publicUrl = `${supabaseUrl}/storage/v1/object/public/listings/${fileName}`
          return NextResponse.json({
            success: true,
            url: publicUrl,
            type,
            name: safeFileName,
          })
        } else {
          const errText = await res.text()
          console.warn('Storage upload HTTP response error:', errText)
        }
      } catch (uploadErr: any) {
        console.warn('Storage fetch upload failed:', uploadErr)
      }
    }

    // 2. Fallback: if cloud storage is unreachable, inline small files only.
    if (buffer.length > MAX_INLINE_FALLBACK_BYTES) {
      return NextResponse.json(
        {
          error:
            'Cloud media storage is unavailable, and this file is too large to store inline. Please try again shortly.',
        },
        { status: 503 }
      )
    }

    const base64Data = buffer.toString('base64')
    const fallbackUrl = `data:${contentType};base64,${base64Data}`

    return NextResponse.json({
      success: true,
      url: fallbackUrl,
      type,
      name: safeFileName,
      fallback: true,
    })
  } catch (err: any) {
    console.error('Storage upload route error:', err)
    return NextResponse.json({ error: 'File upload failed' }, { status: 500 })
  }
}
