/**
 * Safe, idempotent migration script for former LANDLORD accounts.
 *
 * Rules:
 * 1. Dry-run by default. Pass `--apply` to commit changes to the database.
 * 2. Preserves ALL historical Property, Listing, and Agreement records.
 * 3. Former LANDLORD users WITH existing properties/listings:
 *    - Primary role converted to TENANT
 *    - Agent profile created/preserved with approvalStatus = 'PENDING' (NEVER auto-approved)
 *    - Property.agentId linked if null; Listing.sellerId backfilled to User.id
 * 4. Former LANDLORD users WITHOUT any properties/listings:
 *    - Primary role converted to TENANT (no Agent profile created)
 *
 * Usage:
 *   npx tsx scripts/migrate-former-landlords.ts          # dry run
 *   npx tsx scripts/migrate-former-landlords.ts --apply  # execute
 */

import { PrismaClient } from '@prisma/client'

const db = new PrismaClient()
const shouldApply = process.argv.includes('--apply')

async function main() {
  console.log(`=== Former Landlord Migration (${shouldApply ? 'APPLY' : 'DRY RUN'}) ===`)

  const formerLandlords = await db.user.findMany({
    where: { role: 'LANDLORD' },
    include: {
      landlord: {
        include: {
          properties: {
            include: { listings: { select: { id: true, sellerId: true } } },
          },
        },
      },
      agent: true,
    },
  })

  console.log(`Found ${formerLandlords.length} user(s) with role = LANDLORD.`)

  let convertedWithPendingAgent = 0
  let convertedToTenantOnly = 0
  let listingsBackfilled = 0

  for (const user of formerLandlords) {
    const properties = user.landlord?.properties ?? []
    const hasHistory = properties.length > 0

    if (hasHistory) {
      convertedWithPendingAgent++
      console.log(
        `[PENDING AGENT] ${user.email} (${user.id}) — ${properties.length} historical propert${properties.length === 1 ? 'y' : 'ies'}`
      )

      if (shouldApply) {
        await db.$transaction(async (tx) => {
          const agent = await tx.agent.upsert({
            where: { userId: user.id },
            update: {},
            create: {
              userId: user.id,
              approvalStatus: 'PENDING',
            },
          })

          await tx.user.update({
            where: { id: user.id },
            data: { role: 'TENANT' },
          })

          for (const prop of properties) {
            if (!prop.agentId) {
              await tx.property.update({
                where: { id: prop.id },
                data: { agentId: agent.id },
              })
            }
            for (const listing of prop.listings) {
              if (!listing.sellerId) {
                await tx.listing.update({
                  where: { id: listing.id },
                  data: { sellerId: user.id },
                })
                listingsBackfilled++
              }
            }
          }
        })
      }
    } else {
      convertedToTenantOnly++
      console.log(`[TENANT ONLY] ${user.email} (${user.id}) — 0 properties`)

      if (shouldApply) {
        await db.user.update({
          where: { id: user.id },
          data: { role: 'TENANT' },
        })
      }
    }
  }

  // Also backfill sellerId on any existing REAL_ESTATE listings that don't have sellerId yet
  const unlinkedListings = await db.listing.findMany({
    where: { sellerId: null, propertyId: { not: null } },
    include: {
      property: {
        include: {
          agent: { select: { userId: true } },
          landlord: { select: { userId: true } },
        },
      },
    },
  })

  console.log(`Found ${unlinkedListings.length} listing(s) missing sellerId backfill.`)

  if (shouldApply) {
    for (const listing of unlinkedListings) {
      const ownerId = listing.property?.agent?.userId || listing.property?.landlord?.userId
      if (ownerId) {
        await db.listing.update({
          where: { id: listing.id },
          data: { sellerId: ownerId },
        })
        listingsBackfilled++
      }
    }
  }

  console.log('Summary:', {
    mode: shouldApply ? 'APPLIED' : 'DRY_RUN',
    convertedWithPendingAgent,
    convertedToTenantOnly,
    listingsBackfilled,
  })
}

main()
  .catch((err) => {
    console.error('Migration error:', err)
    process.exit(1)
  })
  .finally(async () => {
    await db.$disconnect()
  })
