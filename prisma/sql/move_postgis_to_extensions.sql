-- =====================================================================
-- Mapstar — Move PostGIS from public to extensions (self-service)
-- =====================================================================
-- Run this ONCE in Supabase Dashboard -> SQL Editor on the production
-- project. Everything is inside one transaction: if any guard trips or any
-- statement fails, the transaction rolls back and nothing changes.
--
-- Why this works without Supabase Support:
--   * Mapstar's only PostGIS column is public."Property".geom, which is
--     derived from "latitude"/"longitude" by the trg_property_geom trigger.
--   * This script backs up the current geom values as text, drops and
--     recreates PostGIS in the `extensions` schema inside the same
--     transaction, restores the column and its values, and rebuilds the
--     trigger, GiST index, and listings_within_radius() helper.
--
-- This clears the Security Advisor findings:
--   * RLS Disabled in Public — public.spatial_ref_sys
--   * Extension in Public — postgis
--   * Public / Signed-In Users Can Execute SECURITY DEFINER — st_estimatedextent
--   * Function Search Path Mutable — public.mapstar_sync_geom
--
-- IMPORTANT: after this commits, restart the app / its connection pool so
-- old database connections are replaced. Then click "Rerun linter" in
-- Security Advisor.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- Guards: refuse to run if something unexpected depends on PostGIS.
-- ---------------------------------------------------------------------
do $$
declare
  postgis_schema text;
  has_property_geom boolean;
  dependent_extensions text;
  unexpected_columns text;
  dependent_views text;
  unexpected_functions text;
begin
  select e.extnamespace::regnamespace::text
    into postgis_schema
  from pg_extension e
  where e.extname = 'postgis';

  if postgis_schema is null then
    raise exception 'PostGIS is not installed in this database.';
  end if;

  if postgis_schema = 'extensions' then
    raise exception 'PostGIS is already installed in the extensions schema. Nothing to do.';
  end if;

  if postgis_schema <> 'public' then
    raise exception 'PostGIS is installed in schema %, not public. Aborting.', postgis_schema;
  end if;

  select exists (
    select 1
    from pg_attribute a
    join pg_class c on c.oid = a.attrelid
    join pg_namespace n on n.oid = c.relnamespace
    join pg_type t on t.oid = a.atttypid
    where n.nspname = 'public'
      and c.relname = 'Property'
      and a.attname = 'geom'
      and a.attnum > 0
      and not a.attisdropped
      and t.typname = 'geography'
  ) into has_property_geom;

  if not has_property_geom then
    raise exception 'Expected public."Property".geom geography column was not found. Aborting.';
  end if;

  select string_agg(e.extname, ', ')
    into dependent_extensions
  from pg_depend d
  join pg_extension e on e.oid = d.objid
  where d.classid = 'pg_extension'::regclass
    and d.refclassid = 'pg_extension'::regclass
    and d.refobjid = (select oid from pg_extension where extname = 'postgis')
    and e.extname <> 'postgis';

  if dependent_extensions is not null then
    raise exception 'PostGIS-dependent extensions found (%). Ask Supabase Support to move PostGIS instead of running this script.', dependent_extensions;
  end if;

  select string_agg(format('%I.%I.%I', n.nspname, c.relname, a.attname), ', ')
    into unexpected_columns
  from pg_attribute a
  join pg_class c on c.oid = a.attrelid
  join pg_namespace n on n.oid = c.relnamespace
  join pg_type t on t.oid = a.atttypid
  where c.relkind in ('r', 'p', 'm')
    and a.attnum > 0
    and not a.attisdropped
    and n.nspname not in ('pg_catalog', 'information_schema')
    and t.typname in ('geometry', 'geography')
    and not exists (
      select 1 from pg_depend d
      where d.objid = c.oid and d.deptype = 'e'
    )
    and not (n.nspname = 'public' and c.relname = 'Property' and a.attname = 'geom');

  if unexpected_columns is not null then
    raise exception 'Unexpected PostGIS columns found (%). Aborting rather than dropping them.', unexpected_columns;
  end if;

  select string_agg(distinct format('%I.%I', n.nspname, c.relname), ', ')
    into dependent_views
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('v', 'm')
    and n.nspname not in ('pg_catalog', 'information_schema')
    and not exists (
      select 1 from pg_depend d
      where d.objid = c.oid and d.deptype = 'e'
    )
    and pg_get_viewdef(c.oid) ~* '(st_[a-z0-9_]+[[:space:]]*\(|geography|geometry|\mgeom\M)';

  if dependent_views is not null then
    raise exception 'Views depending on PostGIS objects found (%). Aborting rather than dropping them.', dependent_views;
  end if;

  select string_agg(
           format('%I.%I(%s)', n.nspname, p.proname, pg_get_function_identity_arguments(p.oid)),
           ', '
         )
    into unexpected_functions
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.prosrc ~* '(st_[a-z0-9_]+[[:space:]]*\(|geography|geometry)'
    and not exists (
      select 1 from pg_depend d
      where d.objid = p.oid and d.deptype = 'e'
    )
    and p.proname not in ('mapstar_sync_geom', 'listings_within_radius');

  if unexpected_functions is not null then
    raise exception 'Unexpected functions referencing PostGIS found (%). Aborting.', unexpected_functions;
  end if;
end
$$;

-- ---------------------------------------------------------------------
-- Back up existing geom values (WKT text survives PostGIS being dropped).
-- ---------------------------------------------------------------------
create temp table _mapstar_property_geom_backup on commit drop as
select
  p.id,
  public.st_astext(p.geom) as geom_wkt
from public."Property" p
where p.geom is not null;

-- ---------------------------------------------------------------------
-- Drop Mapstar's PostGIS-dependent objects and the public PostGIS install.
-- ---------------------------------------------------------------------
drop trigger if exists trg_property_geom on public."Property";
drop function if exists public.mapstar_sync_geom();
drop function if exists public.listings_within_radius(double precision, double precision, integer);
drop extension postgis cascade;

-- ---------------------------------------------------------------------
-- Recreate PostGIS in the non-exposed `extensions` schema.
-- ---------------------------------------------------------------------
create schema if not exists extensions;
create extension postgis with schema extensions;

alter table public."Property"
  add column geom extensions.geography(Point, 4326);

-- Restore the exact backed-up values first.
update public."Property" p
set geom = extensions.st_setsrid(
      extensions.st_geomfromtext(b.geom_wkt), 4326
    )::extensions.geography
from _mapstar_property_geom_backup b
where p.id = b.id
  and b.geom_wkt is not null;

-- Fill any rows that had coordinates but no geom yet.
update public."Property"
set geom = extensions.st_setsrid(
      extensions.st_makepoint("longitude", "latitude"), 4326
    )::extensions.geography
where geom is null
  and "longitude" is not null
  and "latitude" is not null;

-- ---------------------------------------------------------------------
-- Rebuild the trigger, spatial index, and radius helper.
-- ---------------------------------------------------------------------
create or replace function public.mapstar_sync_geom()
returns trigger
language plpgsql
set search_path = public, extensions, pg_temp
as $$
begin
  if NEW."longitude" is not null and NEW."latitude" is not null then
    NEW.geom := extensions.st_setsrid(
      extensions.st_makepoint(NEW."longitude", NEW."latitude"), 4326
    )::extensions.geography;
  end if;
  return NEW;
end;
$$;

create trigger trg_property_geom
  before insert or update on public."Property"
  for each row execute function public.mapstar_sync_geom();

create index idx_property_geom on public."Property" using gist (geom);

create or replace function public.listings_within_radius(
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
stable
set search_path = public, extensions, pg_temp
as $$
  select
    l.id,
    l."propertyId" as property_id,
    l.status::text as status,
    l."annualRent" as annual_rent,
    extensions.st_distance(
      p.geom,
      extensions.st_setsrid(
        extensions.st_makepoint(p_lng, p_lat), 4326
      )::extensions.geography
    )::integer::double precision as distance_meters
  from public."Listing" l
  join public."Property" p on p.id = l."propertyId"
  where extensions.st_dwithin(
      p.geom,
      extensions.st_setsrid(
        extensions.st_makepoint(p_lng, p_lat), 4326
      )::extensions.geography,
      p_radius_meters
    )
    and l.status in ('AVAILABLE', 'COMING_SOON', 'VERIFIED')
  order by distance_meters asc;
$$;

-- ---------------------------------------------------------------------
-- Verify before committing; any failure rolls the whole move back.
-- ---------------------------------------------------------------------
do $$
declare
  postgis_schema text;
  missing_backed_up bigint;
  missing_coords bigint;
begin
  select e.extnamespace::regnamespace::text
    into postgis_schema
  from pg_extension e
  where e.extname = 'postgis';

  if postgis_schema is distinct from 'extensions' then
    raise exception 'PostGIS did not move to extensions (currently %).', coalesce(postgis_schema, 'missing');
  end if;

  if not exists (
    select 1
    from pg_attribute a
    join pg_class c on c.oid = a.attrelid
    join pg_namespace n on n.oid = c.relnamespace
    join pg_type t on t.oid = a.atttypid
    where n.nspname = 'public'
      and c.relname = 'Property'
      and a.attname = 'geom'
      and a.attnum > 0
      and not a.attisdropped
      and t.typname = 'geography'
  ) then
    raise exception 'public."Property".geom was not recreated as geography.';
  end if;

  if not exists (
    select 1 from pg_indexes
    where schemaname = 'public'
      and tablename = 'Property'
      and indexname = 'idx_property_geom'
  ) then
    raise exception 'idx_property_geom was not recreated.';
  end if;

  if not exists (
    select 1
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'Property'
      and t.tgname = 'trg_property_geom'
      and not t.tgisinternal
  ) then
    raise exception 'trg_property_geom was not recreated.';
  end if;

  if not exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'mapstar_sync_geom'
      and exists (
        select 1 from unnest(coalesce(p.proconfig, array[]::text[])) s
        where s like 'search_path=%extensions%'
      )
  ) then
    raise exception 'mapstar_sync_geom search_path is missing extensions.';
  end if;

  select count(*)
    into missing_backed_up
  from _mapstar_property_geom_backup b
  join public."Property" p on p.id = b.id
  where b.geom_wkt is not null
    and p.geom is null;

  if missing_backed_up > 0 then
    raise exception '% Property rows lost geom during the move.', missing_backed_up;
  end if;

  select count(*)
    into missing_coords
  from public."Property"
  where "longitude" is not null
    and "latitude" is not null
    and geom is null;

  if missing_coords > 0 then
    raise exception '% Property rows with coordinates have no geom.', missing_coords;
  end if;

  -- Smoke-test PostGIS through the extensions schema.
  perform extensions.st_distance(
    extensions.st_setsrid(extensions.st_makepoint(3.3792, 6.5244), 4326)::extensions.geography,
    extensions.st_setsrid(extensions.st_makepoint(3.3792, 6.5244), 4326)::extensions.geography
  );
end
$$;

commit;

-- Post-move diagnostic (expected: postgis_schema = extensions).
select
  extnamespace::regnamespace as postgis_schema,
  has_table_privilege(
    'anon',
    extnamespace::regnamespace || '.spatial_ref_sys',
    'insert, update, delete'
  ) as anon_can_write
from pg_extension
where extname = 'postgis';

-- Expected: 0 rows (no app-owned PostGIS functions missing extensions in search_path).
select
  p.oid::regprocedure as function_name,
  p.proconfig as settings
from pg_proc p
where p.prosrc ~* '\m(st_\w+|geometry|geography)\M'
  and not exists (
    select 1 from pg_depend d
    where d.objid = p.oid and d.deptype = 'e'
  )
  and exists (
    select 1
    from unnest(p.proconfig) as setting
    where setting like 'search_path=%'
      and setting not like '%extensions%'
  );
