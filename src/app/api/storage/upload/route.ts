import { NextRequest, NextResponse } from 'next/server'
import { getUserSession } from '@/lib/user-auth'
import { createClient } from '@supabase/supabase-js'

export const dynamic = 'force-dynamic'

function getSupabaseUrl(): string {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  if (!url) throw new Error('NEXT_PUBLIC_SUPABASE_URL environment variable is required')
  return url
}

function getSupabaseKey(): string {
  return process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''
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

  try {
    const formData = await req.formData()
    const file = formData.get('file') as File | null
    const type = (formData.get('type') as string) || 'image' // 'image' | 'video'

    if (!file) {
      return NextResponse.json({ error: 'No file provided in upload request.' }, { status: 400 })
    }

    const bytes = await file.arrayBuffer()
    const buffer = Buffer.from(bytes)

    const fileExt = file.name.split('.').pop() || (type === 'video' ? 'mp4' : 'jpg')
    const fileName = `${type}s/${user.id}_${Date.now()}_${Math.random().toString(36).substring(2, 8)}.${fileExt}`
    const contentType = file.type || (type === 'video' ? 'video/mp4' : 'image/jpeg')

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
            'x-upsert': 'true',
          },
          body: buffer,
        })

        if (res.ok) {
          const publicUrl = `${supabaseUrl}/storage/v1/object/public/listings/${fileName}`
          return NextResponse.json({
            success: true,
            url: publicUrl,
            type,
            name: file.name,
          })
        } else {
          const errText = await res.text()
          console.warn('Storage upload HTTP response error:', errText)
        }
      } catch (uploadErr: any) {
        console.warn('Storage fetch upload failed:', uploadErr)
      }
    }

    // 2. Fallback: If cloud storage connection fails, provide data URI
    const base64Data = buffer.toString('base64')
    const fallbackUrl = `data:${contentType};base64,${base64Data}`

    return NextResponse.json({
      success: true,
      url: fallbackUrl,
      type,
      name: file.name,
      fallback: true,
    })
  } catch (err: any) {
    console.error('Storage upload route error:', err)
    return NextResponse.json({ error: err.message || 'File upload failed' }, { status: 500 })
  }
}
