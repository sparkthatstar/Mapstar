import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getUserSession } from '@/lib/user-auth'
import { getAdminSession } from '@/lib/admin-auth'
import { checkRateLimit } from '@/lib/rate-limit'
import {
  checkAntiScrapingLimits,
  getUserPhoneVisibility,
  hashIdentifier,
  hasUserInteraction,
  logPhoneRevealEvent,
} from '@/lib/phone-privacy'

export const dynamic = 'force-dynamic'

function getClientIp(req: NextRequest): string {
  return (
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip') ||
    'unknown'
  )
}

/**
 * POST /api/privacy/phone/reveal
 * Body: { targetUserId }
 * Independently verifies requester authorization, target's privacy setting,
 * and anti-scraping limits before returning a phone number.
 */
export async function POST(req: NextRequest) {
  const ip = getClientIp(req)
  const ipHash = hashIdentifier(ip)

  const ipLimit = await checkRateLimit(req, {
    prefix: 'phone-reveal-ip',
    maxAttempts: 15,
    windowMs: 15 * 60 * 1000,
  })
  if (!ipLimit.allowed) {
    return NextResponse.json(
      { ok: false, error: 'Too many phone reveal requests. Please try again later.' },
      { status: 429, headers: { 'Retry-After': String(ipLimit.retryAfterSeconds) } }
    )
  }

  let currentUser = null
  let adminSession = null
  try { currentUser = await getUserSession() } catch {}
  try { adminSession = await getAdminSession() } catch {}
  const isAdmin = Boolean(adminSession || currentUser?.role === 'ADMIN')

  const body = await req.json().catch(() => ({}))
  const targetUserId = typeof body.targetUserId === 'string' ? body.targetUserId.trim() : ''

  if (!targetUserId) {
    return NextResponse.json({ ok: false, error: 'targetUserId is required.' }, { status: 400 })
  }

  const targetUser = await db.user.findUnique({
    where: { id: targetUserId },
    select: { id: true, phone: true },
  })

  if (!targetUser) {
    return NextResponse.json({ ok: false, error: 'User not found.' }, { status: 404 })
  }

  if (!targetUser.phone) {
    return NextResponse.json({ ok: false, error: 'This user has not added a phone number.' }, { status: 404 })
  }

  const isOwner = Boolean(currentUser && currentUser.id === targetUserId)
  if (isOwner || isAdmin) {
    await logPhoneRevealEvent({
      requesterId: currentUser?.id || (isAdmin ? 'admin' : null),
      ipHash,
      targetUserId,
      allowed: true,
      reason: isOwner ? 'owner' : 'admin',
    })
    return NextResponse.json({ ok: true, phone: targetUser.phone })
  }

  const visibility = await getUserPhoneVisibility(targetUserId)

  if (visibility === 'PRIVATE') {
    await logPhoneRevealEvent({
      requesterId: currentUser?.id || null,
      ipHash,
      targetUserId,
      allowed: false,
      reason: 'private_setting',
    })
    return NextResponse.json(
      { ok: false, error: 'Phone number is set to Private. Please use in-app messaging or voice call.' },
      { status: 403 }
    )
  }

  if ((visibility === 'REGISTERED' || visibility === 'CONNECTIONS') && !currentUser) {
    await logPhoneRevealEvent({
      requesterId: null,
      ipHash,
      targetUserId,
      allowed: false,
      reason: 'auth_required',
    })
    return NextResponse.json(
      { ok: false, error: 'Please sign in to reveal this user’s phone number.' },
      { status: 401 }
    )
  }

  if (visibility === 'CONNECTIONS' && currentUser) {
    const connected = await hasUserInteraction(currentUser.id, targetUserId)
    if (!connected) {
      await logPhoneRevealEvent({
        requesterId: currentUser.id,
        ipHash,
        targetUserId,
        allowed: false,
        reason: 'no_prior_interaction',
      })
      return NextResponse.json(
        {
          ok: false,
          error: 'Phone number is only visible to users who have messaged or transacted with this member.',
        },
        { status: 403 }
      )
    }
  }

  // Anti-scraping per-user & distinct-profile limits
  const actorKey = currentUser?.id ? `u:${currentUser.id}` : `ip:${ipHash}`
  const antiScrape = checkAntiScrapingLimits({ actorKey, targetUserId })
  if (!antiScrape.allowed) {
    await logPhoneRevealEvent({
      requesterId: currentUser?.id || null,
      ipHash,
      targetUserId,
      allowed: false,
      reason: 'anti_scrape_blocked',
    })
    return NextResponse.json(
      { ok: false, error: antiScrape.reason || 'Rate limit exceeded.' },
      { status: 429, headers: { 'Retry-After': String(antiScrape.retryAfterSeconds || 900) } }
    )
  }

  await logPhoneRevealEvent({
    requesterId: currentUser?.id || null,
    ipHash,
    targetUserId,
    allowed: true,
    reason: `visibility_${visibility.toLowerCase()}`,
  })

  return NextResponse.json({ ok: true, phone: targetUser.phone })
}
