-- =====================================================================
-- Mapstar — PostGIS Security Advisor hardening (non-destructive)
-- =====================================================================
-- NOTE: This only fixes app-function search paths while PostGIS stays in
-- public. To clear ALL PostGIS Security Advisor findings, run
-- prisma/sql/move_postgis_to_extensions.sql instead.
-- Safe to run in the Supabase SQL Editor while PostGIS is still installed in
-- `public`. It prepares app-owned functions for the move to `extensions` and
-- sets their search_path so the Security Advisor's
-- "Function Search Path Mutable" warning is resolved.
--
-- What this script does:
--   * Adds `extensions` to the search_path of mapstar_sync_geom() and any
--     other non-extension public functions that call PostGIS and already pin
--     a search_path.
--   * Does NOT drop or move PostGIS. PostGIS cannot be relocated with
--     `ALTER EXTENSION postgis SET SCHEMA extensions` (it fails with
--     "extension postgis does not support SET SCHEMA").
--
-- Production has a PostGIS `geography` column on "Property" (geom), an index
-- and a trigger, so moving PostGIS must be done by Supabase Support without
-- dropping the extension. Open a support ticket asking them to move the
-- `postgis` extension from `public` to the `extensions` schema. Once moved,
-- these advisor findings disappear:
--   * RLS Disabled in Public: public.spatial_ref_sys
--   * Extension in Public: postgis
--   * Public / Signed-In Users Can Execute SECURITY DEFINER:
--     public.st_estimatedextent overloads
-- =====================================================================

-- 1. Prepare the geom trigger function (created by supabase/schema.sql).
do $$
begin
  if exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'mapstar_sync_geom'
      and p.pronargs = 0
  ) then
    execute 'alter function public.mapstar_sync_geom() set search_path = public, extensions, pg_temp';
  end if;
end
$$;

-- 2. Prepare any other app-owned public functions that pin search_path and
--    call PostGIS. Extension-owned functions (PostGIS itself) are skipped.
do $$
declare
  r record;
  new_path text;
begin
  for r in
    select
      p.oid::regprocedure::text as routine_sig,
      p.proconfig as settings
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prosrc ~* '\m(st_\w+|geometry|geography)\M'
      and not exists (
        select 1 from pg_depend d
        where d.objid = p.oid and d.deptype = 'e'
      )
      and exists (
        select 1
        from unnest(p.proconfig) as setting
        where setting like 'search_path=%'
          and setting not like '%extensions%'
      )
  loop
    select 'alter function ' || r.routine_sig || ' set search_path = ' ||
           string_agg(
             case
               when s ~ '^search_path=' then
                 regexp_replace(s, '^search_path=', '') || ', extensions'
               else s
             end,
             ', '
           )
    into new_path
    from unnest(r.settings) as s
    where s like 'search_path=%';

    if new_path is not null then
      begin
        execute new_path;
      exception when others then
        raise warning 'Could not update search_path for %: %', r.routine_sig, sqlerrm;
      end;
    end if;
  end loop;
end
$$;

-- 3. Verify which schema PostGIS is in and whether anon can write to the
--    reference table. Expected until Supabase Support moves PostGIS:
--    postgis_schema = public, anon_can_write = true/false depending on grants.
select
  extnamespace::regnamespace as postgis_schema,
  has_table_privilege(
    'anon',
    extnamespace::regnamespace || '.spatial_ref_sys',
    'insert, update, delete'
  ) as anon_can_write
from pg_extension
where extname = 'postgis';
