# Mapstar Upgrade — Migration Notes

## What to delete

### Code to delete
- src/app/api/verification/persona/route.ts (no more Persona)
- src/app/api/verification/persona/complete/route.ts
- src/app/api/verification/persona/webhook/route.ts
- src/lib/verification.ts
- src/app/api/verification/route.ts (no manual NIN/BVN)
- src/app/api/fees/route.ts (no fee-cap promise)
- src/app/api/admin/verifications/route.ts

### Schema fields to drop
- Landlord: verifiedAt, cacNumber, idType, idNumber, utilityBillUrl
- Agent: licenseNumber, backgroundCheck, verificationExpires
- User: ninVerified, bvnVerified
- Listing: agentFeeCap, fairPriceBadge, featured
- FeeConfig (whole model)
- VerificationApplication (whole model)
- StampDutyReceipt (whole model)
- Agreement (whole model, unless re-added for escrow)

### Critical: rotate all committed secrets

Before deploying anything new:
- Admin passwords (Mapking001, Mapstar777!#Secure$Admin2026): remove from code, generate new env-var-only admin password, force logout all admin sessions
- User session secret (mapstar-user-session-fallback-secret-2026): rotate, force logout all users
- Admin session secret: rotate
- VAPID public + private keys: generate new pair, old subscribers re-subscribe
- Supabase service role key: rotate, update all server-side code to read from env
- Supabase URL hardcoded fallback (xklwwldxapbxjpnnxbcd.supabase.co): remove, fail closed if env missing
- Hardcoded user ID fallback (cmwxgqxc00000x7w0usndp6qa) in admin-dashboard.tsx: remove, fail closed

## What to migrate

### Users -> Users
- id, email, phone, passwordHash, fullName, avatarUrl: direct copy
- role: TENANT/LANDLORD/AGENT/ADMIN stay, add SELLER for car-only sellers
- status: direct copy
- ninVerified, bvnVerified: dropped (reputation starts fresh)
- createdAt -> memberSince: rename, copy value
- New users get ReputationProfile row on first login post-migration with all-zero aggregates

### Properties + Listings -> Listing (polymorphic)

Current schema has separate Property (geo + beds/baths) and Listing (price + status + photos). New schema merges into one polymorphic Listing table.

- Property.lat, lng -> Listing.latitude, longitude: MUST re-geocode from Property.address (current values are random jitter)
- Property.city, area -> Listing.stateId, lgaId, area: parse city string -> match to State/LGA seed, unmatched -> flag for manual review
- Property.propertyType, bedrooms, etc -> Listing.details (jsonb): pack into JSON
- Listing.photoUrlsJson (string) -> Listing.photoUrls (text[]): JSON.parse -> array
- Listing.annualRent -> Listing.price: rename
- Listing.landlordId, agentId -> Listing.sellerId: use landlord.userId or agent.userId, set sellerRoleAtListing accordingly
- Listing.status -> Listing.status: map old values to new enum

### ChatMessage (god table) -> split into 7 tables

Parse [TAG:json] prefixes and route:
- [CHANNEL_META: -> ChatThread
- [MEMBERSHIP_META: -> ChatParticipant
- [MODERATION_META: -> drop (moderation lives in Report now)
- [CHANNEL_REPORT: / [USER_REPORT: -> Report
- [APPEAL_META: / [APPEAL_RESPONSE: / [APPEAL_RESOLUTION: -> drop (replaced by Report + admin resolution)
- [COMPLAINT_TICKET: -> Report (reason=OTHER)
- [CALL_INITIATE: / [CALL_STATUS: / [CALL_SIGNAL: / [INCOMING_CALL: / [CALL_LOG: -> ChatMessage in DEAL-type ChatThread
- [PUSH_SUBSCRIPTION: -> PushSubscription
- [USER_NOTIFICATION_PREF: -> drop
- (no tag, plain message) -> ChatMessage

Migration is intentionally lossy. Old moderation/appeal system was broken. Start fresh.

### Notifications -> Notification table

Same pattern, parse [TAG: prefix, route to new Notification table.

## What to build new (no migration)

- State + Lga tables + seed (36 states + FCT + 774 LGAs, scripts/seed-nigeria-geo.ts)
- ReputationProfile (one row per user, created on signup or first-login-post-migration)
- Deal (new, no existing deals)
- EscrowTransaction (new)
- Review (old model existed but had zero rows)
- ChatThread / ChatParticipant (new, replaced by parsing old ChatMessage tags)
- PushSubscription (new)
- AdminAction audit log (new)

## Phased rollout plan

### Phase 0 — Security lockdown (~5 days)
1. Rotate all committed secrets
2. Remove hardcoded master admin passwords from user-auth.ts and admin-auth.ts
3. Remove previewCode and token from /api/auth/forgot-password response
4. Remove userId query/body fallback from all /api/chat, /api/call, /api/notifications, /api/push-subscription routes
5. Lock down Supabase RLS policies
6. Remove Caddyfile SSRF block
7. Force-deploy with clean rebuild

### Phase 1 — Schema migration (~10 days)
1. Create new Prisma schema, keep old tables temporarily
2. Add new tables: State, Lga, ReputationProfile, Deal, EscrowTransaction, Review, ChatThread, ChatParticipant, PushSubscription, Notification, AdminAction, Admin
3. Seed State + Lga data
4. Run migration scripts
5. Re-geocode all existing listings
6. Build dual-write layer
7. Deploy, old UI still works

### Phase 2 — New API layer (~15 days)
1. Rewrite all /api/* routes against new schema
2. Implement review gating logic (server-side enforcement)
3. Implement reputation aggregation
4. Implement Paystack escrow integration
5. Implement deal state machine
6. Implement Supabase Realtime for chat/call/notifications
7. Cut over UI to new API, archive old tables

### Phase 3 — New UI (~20 days)
1. Build reputation profile UI + tier badges
2. Build review submission UI (multi-dimensional, photo upload, blind reveal)
3. Build car listing form + detail view
4. Build state/LGA cascade picker + geocoding
5. Build escrow flow UI
6. Build deal timeline UI
7. Split 5 god components

### Phase 4 — Hardening & launch (~10 days)
1. Re-enable TypeScript strict mode and ESLint at build time
2. Add test suite (Vitest + Playwright)
3. Add rate limiting (Upstash Redis)
4. Add security headers in next.config.ts
5. Rename middleware.ts -> proxy.ts
6. Remove dead deps
7. Load test
8. Penetration test
9. Soft launch, hard launch after 1 week stable

## Total timeline: ~12 weeks

### Cuts if timeline slips
- Phase 3 god-component splitting (defer to post-launch)
- Phase 4 test suite (defer to post-launch, accept risk)
- Phase 2 Supabase Realtime (keep polling temporarily if load low, max 1000 users)

### Never cut
- Phase 0 security fixes (non-negotiable)
- Phase 1 data migration (foundation)
- Phase 2 review gating (without it, reputation is worthless)
