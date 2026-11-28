import { NextRequest, NextResponse } from 'next/server'
import { getUserSession } from '@/lib/user-auth'
import { createClient } from '@supabase/supabase-js'

export const dynamic = 'force-dynamic'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://xklwwldxapbxjpnnxbcd.supabase.co'
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''

function getSupabaseClient() {
  if (!supabaseUrl || !supabaseKey) return null
  try {
    return createClient(supabaseUrl, supabaseKey)
  } catch (err) {
    console.warn('Failed to initialize Supabase client:', err)
    return null
  }
}

/**
 * POST /api/storage/upload
 * Uploads photos and videos for property listings to Supabase storage.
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

    const supabase = getSupabaseClient()

    if (supabase) {
      // Ensure 'listings' bucket exists or upload to public bucket
      const bucketName = 'listings'
      const { data, error } = await supabase.storage.from(bucketName).upload(fileName, buffer, {
        contentType,
        upsert: true,
      })

      if (!error && data) {
        const { data: publicUrlData } = supabase.storage.from(bucketName).getPublicUrl(data.path)
        return NextResponse.json({
          success: true,
          url: publicUrlData.publicUrl,
          type,
          name: file.name,
        })
      } else {
        console.warn('Supabase storage upload error:', error?.message)
      }
    }

    // Fallback: If Supabase Storage keys or bucket are not configured, return base64 data URI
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
