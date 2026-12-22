-- =====================================================================
-- Mapstar API lockdown (idempotent, safe to run on every deploy)
-- =====================================================================
-- The browser only receives NEXT_PUBLIC_SUPABASE_URL / ANON_KEY (public by
-- design). Mapstar talks to Postgres through Prisma on the server using the
-- database owner / service credentials, never through PostgREST from the
-- browser. This migration removes direct Data API access for the public
-- `anon` and `authenticated` Supabase roles so nothing can be read or
-- written via https://<project>.supabase.co/rest/v1/* with the anon key.
--
-- - RLS is enabled on every public table.
-- - Existing policies on public tables are dropped (server/Prisma bypasses
--   RLS as table owner; service_role also bypasses RLS).
-- - Table / sequence / function privileges are revoked from anon and
--   authenticated, including defaults for objects created later.
-- - Supabase Storage buckets and Realtime broadcast are untouched.
--
-- If you later add Supabase Auth + client-side PostgREST queries, create
-- narrow, explicit RLS policies instead of re-granting broad access.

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
    execute format('alter table public.%I enable row level security', r.tablename);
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

do $$
declare
  role_name text;
begin
  foreach role_name in array array['anon', 'authenticated']
  loop
    if exists (select 1 from pg_roles where rolname = role_name) then
      execute format('revoke all privileges on all tables in schema public from %I', role_name);
      execute format('revoke all privileges on all sequences in schema public from %I', role_name);
      execute format('revoke all privileges on all functions in schema public from %I', role_name);
      execute format('revoke usage on schema public from %I', role_name);
      execute format('alter default privileges in schema public revoke all on tables from %I', role_name);
      execute format('alter default privileges in schema public revoke all on sequences from %I', role_name);
      execute format('alter default privileges in schema public revoke all on functions from %I', role_name);
    end if;
  end loop;
end
$$;
