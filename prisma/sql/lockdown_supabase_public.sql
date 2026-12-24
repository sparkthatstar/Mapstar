-- =====================================================================
-- Mapstar API lockdown (idempotent, safe to run on every deploy)
-- =====================================================================
-- The browser only receives NEXT_PUBLIC_SUPABASE_URL / ANON_KEY (public by
-- design). Mapstar talks to Postgres through Prisma on the server using the
-- database owner / service credentials, never through PostgREST from the
-- browser. This script removes direct Data API access for the public
-- `anon`, `authenticated` and `PUBLIC` roles so nothing can be read or
-- written via https://<project>.supabase.co/rest/v1/* with the anon key.
--
-- - RLS is enabled on every public table.
-- - Existing policies on public tables are dropped (server/Prisma bypasses
--   RLS as table owner; service_role also bypasses RLS).
-- - Table, sequence, function and schema privileges are revoked from anon,
--   authenticated and PUBLIC, including default privileges for objects
--   created later.
-- - Supabase Storage buckets and Realtime broadcast are untouched.
--
-- Every revocation step is individually guarded so a single extension-owned
-- object cannot abort the rest of the lockdown.

do $$
declare
  r record;
begin
  for r in
    select tablename
    from pg_tables
    where schemaname = 'public'
      and tablename not like '\_prisma%'
  loop
    begin
      execute format('alter table public.%I enable row level security', r.tablename);
    exception when others then
      -- Extension-owned tables (e.g. PostGIS spatial_ref_sys) belong to
      -- another role; they are still blocked because anon/authenticated no
      -- longer have schema usage or table privileges.
      raise warning 'Could not enable RLS on public.%: %', r.tablename, sqlerrm;
    end;
  end loop;
end
$$;

do $$
declare
  r record;
begin
  for r in
    select policyname, tablename
    from pg_policies
    where schemaname = 'public'
  loop
    execute format('drop policy if exists %I on public.%I', r.policyname, r.tablename);
  end loop;
end
$$;

-- Revoke per-table privileges (one failure must not roll back the rest).
do $$
declare
  r record;
begin
  for r in
    select tablename
    from pg_tables
    where schemaname = 'public'
  loop
    begin
      execute format(
        'revoke all privileges on table public.%I from anon, authenticated, public',
        r.tablename
      );
    exception when others then
      raise warning 'Could not revoke table public.%: %', r.tablename, sqlerrm;
    end;
  end loop;
end
$$;

-- Revoke sequence privileges.
do $$
declare
  r record;
begin
  for r in
    select sequencename
    from pg_sequences
    where schemaname = 'public'
  loop
    begin
      execute format(
        'revoke all privileges on sequence public.%I from anon, authenticated, public',
        r.sequencename
      );
    exception when others then
      raise warning 'Could not revoke sequence public.%: %', r.sequencename, sqlerrm;
    end;
  end loop;
end
$$;

-- Revoke execute on every routine in public (covers functions, procedures and
-- aggregates, including SECURITY DEFINER helpers such as group-chat lookups).
do $$
declare
  r record;
begin
  for r in
    select p.oid::regprocedure::text as routine_sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
  loop
    begin
      execute format(
        'revoke all privileges on routine %s from anon, authenticated, public',
        r.routine_sig
      );
    exception when others then
      raise warning 'Could not revoke routine %: %', r.routine_sig, sqlerrm;
    end;
  end loop;
end
$$;

-- Revoke schema access. This is the strongest guard: PostgREST cannot even
-- resolve public tables for anon/authenticated once schema usage is gone.
do $$
begin
  revoke all privileges on schema public from anon, authenticated;
  revoke all privileges on schema public from public;
exception when others then
  raise warning 'Could not revoke schema public privileges: %', sqlerrm;
end
$$;

-- Make sure server-side Supabase clients using service_role keep working even
-- if service_role relied on PUBLIC schema usage.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant usage on schema public to service_role;
  end if;
exception when others then
  raise warning 'Could not grant service_role schema usage: %', sqlerrm;
end
$$;

-- Ensure future objects created by the migrating role are not auto-granted to
-- the public Supabase API roles either.
do $$
begin
  alter default privileges in schema public revoke all on tables from anon, authenticated, public;
  alter default privileges in schema public revoke all on sequences from anon, authenticated, public;
  alter default privileges in schema public revoke all on functions from anon, authenticated, public;
exception when others then
  raise warning 'Could not adjust default privileges: %', sqlerrm;
end
$$;
