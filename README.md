# Mapstar

> Nigeria's verified marketplace for property, vehicles, electronics, fashion, home goods & more.

A live map and marketplace for verified listings across Nigeria — green stars = available now, orange = coming soon, red = physically verified by Mapstar. Secure escrow payments, e-signed agreements, and transparent fees.

## What's built (this scaffold)

- **Map-first home interface** with star-shaped colored pins (green/orange/blue/grey/red)
- **Map ↔ List toggle** with stateful filter/sort preservation
- **Advanced filter panel** — price, category, property type, amenities, trust signals, sort
- **Listing detail modal** with full fee breakdown computed live from the admin FeeConfig table
- **Admin portal** at `/admin` — separated from the public app, no link visible to buyers/sellers
- **Admin login** with HTTP-only signed cookie session (7-day TTL, HMAC-SHA256)
- **6-tab admin dashboard**: Overview, Fee Configuration, Listings, Users, Reports Queue, Analytics
- **FeeConfig table** — admin-regulated single-row table; all fee calculations read from here at runtime
- **Server-side auth enforcement** on `PATCH /api/fees` — 401 without admin session
- **Supabase-ready Prisma schema** with PostGIS extension (raw SQL in `supabase/schema.sql`)
- **API routes**: `GET/PATCH /api/fees`, `GET /api/listings`, `POST /api/admin/login`, `POST /api/admin/logout`
- **Mock seed data**: mock listings across Owerri & Enugu anchor neighborhoods
- **Middleware** adds `X-Robots-Tag: noindex` on `/admin/*` so search engines never index it

## Tech stack

| Layer | Choice |
|---|---|
| Framework | Next.js 16 + TypeScript |
| Styling | Tailwind CSS 4 + shadcn/ui |
| Map | react-leaflet + OpenStreetMap (swap to Mapbox in production via `NEXT_PUBLIC_MAPBOX_TOKEN`) |
| DB | Prisma ORM + SQLite (dev) / PostgreSQL (Supabase, prod) |
| Geo | PostGIS extension (raw SQL; Prisma cannot natively create geography columns) |
| Auth (planned) | Supabase Auth + VerifyMe KYC |
| Payments (planned) | Paystack + Flutterwave backup |
| E-sign (planned) | YouSign |
| Hosting | Vercel (frontend) + Supabase (DB + Auth) |

## Quick start (dev sandbox)

```bash
bun install
cp .env.example .env
# Edit .env — at minimum set DATABASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_SESSION_SECRET
bun run db:push      # creates SQLite db
bun run scripts/seed.ts  # seeds FeeConfig row
bun run dev          # http://localhost:3000
```
