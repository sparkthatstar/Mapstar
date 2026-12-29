-- =====================================================================
-- Mapstar — Supabase / PostgreSQL Production Schema & Clean Wipe
-- Run this in the Supabase SQL Editor (Dashboard → SQL → New Query)
-- =====================================================================

-- 1. Enable PostGIS extension for geo-spatial indexing
-- Install in a dedicated schema (never public) so PostGIS reference tables and
-- SECURITY DEFINER helpers are not exposed through the Supabase Data API.
create schema if not exists extensions;
create extension if not exists postgis with schema extensions;
-- Works whether PostGIS is in `extensions` (fresh installs) or still in
-- `public` (existing projects awaiting the Supabase Support move).
set search_path = public, extensions, pg_temp;

-- 2. Add geometry column to "Property" (if not already present)
alter table "Property"
  add column if not exists geom geography(Point, 4326);

-- 3. Trigger to keep geom in sync with lat/lng
create or replace function public.mapstar_sync_geom()
returns trigger
language plpgsql
set search_path = public, extensions, pg_temp
as $$ begin
  if NEW."longitude" is not null and NEW."latitude" is not null then
    NEW.geom := st_setsrid(st_makepoint(NEW."longitude", NEW."latitude"), 4326)::geography;
  end if;
  return NEW;
end;
$$;

drop trigger if exists trg_property_geom on "Property";
create trigger trg_property_geom
  before insert or update on "Property"
  for each row execute function mapstar_sync_geom();

-- 4. Spatial index for fast map-viewport queries
create index if not exists idx_property_geom on "Property" using gist (geom);

-- 5. Verification Applications Table
create table if not exists "VerificationApplication" (
  id text primary key,
  "userId" text not null,
  "userEmail" text not null,
  "fullName" text not null,
  phone text,
  type text not null default 'IDENTITY',
  nin text,
  bvn text,
  "businessName" text,
  "propertyOrOfficeAddress" text,
  notes text,
  status text not null default 'PENDING',
  "reviewedAt" timestamp with time zone,
  "reviewedBy" text,
  "createdAt" timestamp with time zone default now(),
  "updatedAt" timestamp with time zone default now()
);

-- 6. Seed Regulated Fee Configuration
insert into "FeeConfig" (
  id, "successFeePercent", "memberServiceFeeNaira",
  "agreementFeeNaira", "featuredBoost7DayNaira", "featuredBoost14DayNaira",
  "verifiedAgentAnnualNaira", "referralBountyNaira", "fairPriceTolerancePercent",
  "stampDutyPercent", "firstAgreementFreePerLandlord", "firstTimeLandlordListingCap",
  "updatedAt"
) values (
  'fee_config_default',
  3.0, 3000,
  3000, 5000, 12000,
  10000, 1000, 10.0,
  0.78, true, 2,
  now()
)
on conflict (id) do nothing;

-- 7. CLEAN DATABASE WIPE: Purge all mock listings, properties, and non-admin users
delete from "Transaction" where id is not null;
delete from "Agreement" where id is not null;
delete from "Review" where id is not null;
delete from "Report" where id is not null;
delete from "SavedSearch" where id is not null;
delete from "Referral" where id is not null;
delete from "Listing" where id is not null;
delete from "Property" where id is not null;
delete from "Landlord" where id is not null;
delete from "Agent" where id is not null;
delete from "VerificationApplication" where id is not null;
delete from "User" where role != 'ADMIN';

-- 9. Row-Level Security (RLS) Policies & Schema Permissions for Mapstar
grant usage on schema public to anon, authenticated, service_role;

alter table "User" enable row level security;
drop policy if exists "Mapstar full user access" on "User";
drop policy if exists "User select own" on "User";
drop policy if exists "User insert own" on "User";
drop policy if exists "User update own" on "User";
create policy "User select own" on "User" for select using (auth.uid()::text = id);

alter table "Property" enable row level security;
drop policy if exists "Mapstar full property access" on "Property";
drop policy if exists "Property select public" on "Property";
drop policy if exists "Property insert owner" on "Property";
drop policy if exists "Property update owner" on "Property";
drop policy if exists "Property delete owner or admin" on "Property";
create policy "Property select public" on "Property" for select using (true);
create policy "Property insert owner" on "Property" for insert with check (
  exists (select 1 from "Agent" a where a.id = "agentId" and a."userId" = auth.uid()::text and a."approvalStatus" = 'APPROVED')
);
create policy "Property update owner" on "Property" for update using (
  exists (select 1 from "Agent" a where a.id = "agentId" and a."userId" = auth.uid()::text)
  or exists (select 1 from "Landlord" l where l.id = "landlordId" and l."userId" = auth.uid()::text)
);
create policy "Property delete owner or admin" on "Property" for delete using (
  exists (select 1 from "Agent" a where a.id = "agentId" and a."userId" = auth.uid()::text)
  or exists (select 1 from "Landlord" l where l.id = "landlordId" and l."userId" = auth.uid()::text)
  or exists (select 1 from "User" u where u.id = auth.uid()::text and u.role = 'ADMIN')
);

alter table "Listing" enable row level security;
drop policy if exists "Mapstar full listing access" on "Listing";
drop policy if exists "Listing select public" on "Listing";
drop policy if exists "Listing insert owner" on "Listing";
drop policy if exists "Listing update owner" on "Listing";
drop policy if exists "Listing delete owner or admin" on "Listing";
create policy "Listing select public" on "Listing" for select using (
  status != 'DELISTED'
  or auth.uid()::text = "sellerId"
  or exists (select 1 from "User" u where u.id = auth.uid()::text and u.role = 'ADMIN')
);
create policy "Listing insert owner" on "Listing" for insert with check (auth.uid()::text = "sellerId");
create policy "Listing update owner" on "Listing" for update using (auth.uid()::text = "sellerId") with check (auth.uid()::text = "sellerId");
create policy "Listing delete owner or admin" on "Listing" for delete using (
  auth.uid()::text = "sellerId"
  or exists (select 1 from "User" u where u.id = auth.uid()::text and u.role = 'ADMIN')
);

alter table "VerificationApplication" enable row level security;
drop policy if exists "Mapstar full verification access" on "VerificationApplication";
drop policy if exists "Verification select own" on "VerificationApplication";
drop policy if exists "Verification insert own" on "VerificationApplication";
drop policy if exists "Verification update admin only" on "VerificationApplication";
create policy "Verification select own" on "VerificationApplication" for select using (auth.uid()::text = "userId");
create policy "Verification insert own" on "VerificationApplication" for insert with check (auth.uid()::text = "userId");
create policy "Verification update admin only" on "VerificationApplication" for update using (
  exists (select 1 from "User" u where u.id = auth.uid()::text and u.role = 'ADMIN')
);

alter table "FeeConfig" enable row level security;
drop policy if exists "Mapstar full feeconfig access" on "FeeConfig";
drop policy if exists "FeeConfig select public" on "FeeConfig";
drop policy if exists "FeeConfig insert admin only" on "FeeConfig";
drop policy if exists "FeeConfig update admin only" on "FeeConfig";
create policy "FeeConfig select public" on "FeeConfig" for select using (true);
create policy "FeeConfig insert admin only" on "FeeConfig" for insert with check (
  exists (select 1 from "User" u where u.id = auth.uid()::text and u.role = 'ADMIN')
);
create policy "FeeConfig update admin only" on "FeeConfig" for update using (
  exists (select 1 from "User" u where u.id = auth.uid()::text and u.role = 'ADMIN')
);

alter table "Agent" enable row level security;
drop policy if exists "Agent select public" on "Agent";
create policy "Agent select public" on "Agent" for select using (true);
drop policy if exists "Agent update admin only" on "Agent";
create policy "Agent update admin only" on "Agent" for update using (
  exists (select 1 from "User" u where u.id = auth.uid()::text and u.role = 'ADMIN')
);

alter table "ReputationProfile" enable row level security;
drop policy if exists "ReputationProfile select public" on "ReputationProfile";
create policy "ReputationProfile select public" on "ReputationProfile" for select using (true);

alter table "Deal" enable row level security;
drop policy if exists "Deal select participants" on "Deal";
create policy "Deal select participants" on "Deal" for select using (
  auth.uid()::text = "buyerId" or auth.uid()::text = "sellerId"
);

alter table "Review" enable row level security;
drop policy if exists "Review select public" on "Review";
create policy "Review select public" on "Review" for select using (true);

-- Private / Backend-Managed Tables: Enable RLS with strict ownership or admin-only access
alter table "ChatMessage" enable row level security;
drop policy if exists "ChatMessage admin only" on "ChatMessage";
create policy "ChatMessage admin only" on "ChatMessage" for all using (
  exists (select 1 from "User" u where u.id = auth.uid()::text and u.role = 'ADMIN')
);

alter table "Transaction" enable row level security;
drop policy if exists "Transaction select own" on "Transaction";
create policy "Transaction select own" on "Transaction" for select using (
  auth.uid()::text = "memberUserId"
  or exists (select 1 from "User" u where u.id = auth.uid()::text and u.role = 'ADMIN')
);

alter table "Agreement" enable row level security;
drop policy if exists "Agreement select participants" on "Agreement";
create policy "Agreement select participants" on "Agreement" for select using (
  exists (select 1 from "User" u where u.id = auth.uid()::text and u.role = 'ADMIN')
);

alter table "StampDutyReceipt" enable row level security;
drop policy if exists "StampDutyReceipt admin only" on "StampDutyReceipt";
create policy "StampDutyReceipt admin only" on "StampDutyReceipt" for select using (
  exists (select 1 from "User" u where u.id = auth.uid()::text and u.role = 'ADMIN')
);

alter table "Report" enable row level security;
drop policy if exists "Report select own or admin" on "Report";
create policy "Report select own or admin" on "Report" for select using (
  auth.uid()::text = "reporterId"
  or exists (select 1 from "User" u where u.id = auth.uid()::text and u.role = 'ADMIN')
);

alter table "SavedSearch" enable row level security;
drop policy if exists "SavedSearch manage own" on "SavedSearch";
create policy "SavedSearch manage own" on "SavedSearch" for all using (
  auth.uid()::text = "userId"
) with check (auth.uid()::text = "userId");

alter table "SavedListing" enable row level security;
drop policy if exists "SavedListing manage own" on "SavedListing";
create policy "SavedListing manage own" on "SavedListing" for all using (
  auth.uid()::text = "userId"
) with check (auth.uid()::text = "userId");

alter table "Referral" enable row level security;
drop policy if exists "Referral select own" on "Referral";
create policy "Referral select own" on "Referral" for select using (
  auth.uid()::text = "referrerId"
  or exists (select 1 from "User" u where u.id = auth.uid()::text and u.role = 'ADMIN')
);

alter table "Landlord" enable row level security;
drop policy if exists "Landlord select own or admin" on "Landlord";
create policy "Landlord select own or admin" on "Landlord" for select using (
  auth.uid()::text = "userId"
  or exists (select 1 from "User" u where u.id = auth.uid()::text and u.role = 'ADMIN')
);

-- 10. Spatial Query Helper — listings within radius
create or replace function listings_within_radius(
  p_lat double precision,
  p_lng double precision,
  p_radius_meters integer
)
returns table (
  id text,
  property_id text,
  status text,
  annual_rent integer,
  distance_meters double precision
)
language sql
set search_path = public, extensions, pg_temp
as $$
  select l.id, l."propertyId", l.status::text, l."annualRent",
         st_distance(p.geom, st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography)::integer as distance_meters
  from "Listing" l
  join "Property" p on p.id = l."propertyId"
  where st_dwithin(p.geom, st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography, p_radius_meters)
    and l.status in ('AVAILABLE', 'COMING_SOON', 'VERIFIED')
  order by distance_meters asc;
$$;
