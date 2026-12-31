import { db } from './db'
import { LISTING_CATEGORIES, type ListingCategoryType } from './categories'

/**
 * Per-category seller listing privileges, stored as append-only ledger rows
 * in the chatMessage system channel 'system-seller-categories' (the same
 * no-migration pattern as API settings / star credits). The latest row per
 * (user, category) wins.
 *
 * Legacy fallback: users with NO ledger rows keep the pre-existing rules —
 * approved agents may list anything, members with canSellCars may list
 * vehicles, and any active user may list other marketplace items. Houses
 * always required admin/approved-agent.
 */

const CHANNEL = 'system-seller-categories'

export type SellerCategoryStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CLEARED'

export interface SellerCategoryState {
  hasLedger: boolean
  byCategory: Map<ListingCategoryType, SellerCategoryStatus>
}

export interface SellerPrivilegeUser {
  id: string
  role?: string | null
  canSellCars?: boolean | null
  agentApprovalStatus?: string | null
}

function isCategory(value: unknown): value is ListingCategoryType {
  return (
    typeof value === 'string' &&
    (LISTING_CATEGORIES as string[]).includes(value)
  )
}

export async function getSellerCategoryState(
  userId: string
): Promise<SellerCategoryState> {
  const rows = await db.chatMessage
    .findMany({
      where: { channelId: CHANNEL, senderId: userId },
      orderBy: { createdAt: 'desc' },
      take: 300,
      select: { content: true },
    })
    .catch(() => [] as Array<{ content: string }>)
  const byCategory = new Map<ListingCategoryType, SellerCategoryStatus>()
  for (const row of rows as Array<{ content: string }>) {
    try {
      const p = JSON.parse(row.content)
      if (!isCategory(p.category)) continue
      if (byCategory.has(p.category)) continue
      const status = p.status
      if (
        status === 'PENDING' ||
        status === 'APPROVED' ||
        status === 'REJECTED' ||
        status === 'CLEARED'
      ) {
        byCategory.set(p.category, status)
      }
    } catch {}
  }
  return { hasLedger: byCategory.size > 0, byCategory }
}

export async function setSellerCategoryStatus(args: {
  userId: string
  category: ListingCategoryType
  status: SellerCategoryStatus
  updatedBy?: string
}): Promise<void> {
  await db.chatMessage.create({
    data: {
      channelId: CHANNEL,
      senderId: args.userId,
      senderName: 'Seller categories',
      senderRole: 'MEMBER' as any,
      content: JSON.stringify({
        userId: args.userId,
        category: args.category,
        status: args.status,
        by: args.updatedBy || 'system',
        at: new Date().toISOString(),
      }),
    },
  })
}

export function legacyApprovedCategories(
  user: SellerPrivilegeUser
): ListingCategoryType[] {
  if (user.role === 'ADMIN') return [...LISTING_CATEGORIES]
  if (user.agentApprovalStatus === 'APPROVED') return [...LISTING_CATEGORIES]
  // Legacy role grants (pre-ledger approvals set the account role directly).
  if (user.role === 'AGENT' || user.role === 'LANDLORD') return [...LISTING_CATEGORIES]
  // Everyone else keeps only their pre-existing vehicle privilege; every
  // other category requires its own admin approval (ledger above).
  return user.canSellCars !== false ? ['CARS'] : []
}

/** Categories this user is currently approved to list (ledger-first). */
export async function resolveApprovedCategories(
  user: SellerPrivilegeUser
): Promise<ListingCategoryType[]> {
  if (user.role === 'ADMIN') return [...LISTING_CATEGORIES]
  const state = await getSellerCategoryState(user.id).catch(() => ({
    hasLedger: false,
    byCategory: new Map(),
  }))
  if (state.hasLedger) {
    return LISTING_CATEGORIES.filter((c) => state.byCategory.get(c) === 'APPROVED')
  }
  return legacyApprovedCategories(user)
}

export function canListCategoryForUser(
  user: SellerPrivilegeUser,
  category: ListingCategoryType,
  state: SellerCategoryState | null
): boolean {
  if (user.role === 'ADMIN') return true
  if (state?.hasLedger) return state.byCategory.get(category) === 'APPROVED'
  // Legacy rules (no per-category ledger rows yet for this user)
  if (category === 'REAL_ESTATE') return user.agentApprovalStatus === 'APPROVED'
  if (category === 'CARS') return user.canSellCars !== false
  return (
    user.agentApprovalStatus === 'APPROVED' ||
    user.role === 'AGENT' ||
    user.role === 'LANDLORD'
  )
}
