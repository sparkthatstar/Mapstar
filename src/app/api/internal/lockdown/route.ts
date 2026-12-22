import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getUserSession } from '@/lib/user-auth'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// Temporary one-shot migration route, removed immediately after the
// production lockdown SQL has been applied. Restricted to a single internal
// test account and only executes the fixed statements below.
const ALLOWED_USER_ID = 'cmxr3atkd0000js07mtbd21po'

const STATEMENTS: Array<{ name: string; sql: string }> = [
  {
    name: 'enable-rls',
    sql: `do $$
declare r record;
begin
  for r in select tablename from pg_tables where schemaname = 'public' and tablename not like '\\_prisma%'
  loop
    begin
      execute format('alter table public.%I enable row level security', r.tablename);
    exception when others then
      raise warning 'Could not enable RLS on public.%: %', r.tablename, sqlerrm;
    end;
  end loop;
end $$`,
  },
  {
    name: 'drop-policies',
    sql: `do $$
declare r record;
begin
  for r in select policyname, tablename from pg_policies where schemaname = 'public'
  loop
    execute format('drop policy if exists %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$`,
  },
  {
    name: 'revoke-tables',
    sql: `do $$
declare r record;
begin
  for r in select tablename from pg_tables where schemaname = 'public'
  loop
    begin
      execute format('revoke all privileges on table public.%I from anon, authenticated, public', r.tablename);
    exception when others then
      raise warning 'Could not revoke table public.%: %', r.tablename, sqlerrm;
    end;
  end loop;
end $$`,
  },
  {
    name: 'revoke-sequences',
    sql: `do $$
declare r record;
begin
  for r in select sequencename from pg_sequences where schemaname = 'public'
  loop
    begin
      execute format('revoke all privileges on sequence public.%I from anon, authenticated, public', r.sequencename);
    exception when others then
      raise warning 'Could not revoke sequence public.%: %', r.sequencename, sqlerrm;
    end;
  end loop;
end $$`,
  },
  {
    name: 'revoke-routines',
    sql: `do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure::text as routine_sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
  loop
    begin
      execute format('revoke all privileges on routine %s from anon, authenticated, public', r.routine_sig);
    exception when others then
      raise warning 'Could not revoke routine %: %', r.routine_sig, sqlerrm;
    end;
  end loop;
end $$`,
  },
  {
    name: 'revoke-schema',
    sql: `do $$
begin
  revoke all privileges on schema public from anon, authenticated;
  revoke all privileges on schema public from public;
exception when others then
  raise warning 'Could not revoke schema public privileges: %', sqlerrm;
end $$`,
  },
  {
    name: 'service-role-schema-usage',
    sql: `do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant usage on schema public to service_role;
  end if;
exception when others then
  raise warning 'Could not grant service_role schema usage: %', sqlerrm;
end $$`,
  },
  {
    name: 'default-privileges',
    sql: `do $$
begin
  alter default privileges in schema public revoke all on tables from anon, authenticated, public;
  alter default privileges in schema public revoke all on sequences from anon, authenticated, public;
  alter default privileges in schema public revoke all on functions from anon, authenticated, public;
exception when others then
  raise warning 'Could not adjust default privileges: %', sqlerrm;
end $$`,
  },
]

export async function POST() {
  const user = await getUserSession().catch(() => null)
  if (!user || user.id !== ALLOWED_USER_ID) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }

  const results: Array<{ name: string; ok: boolean; error?: string }> = []
  for (const stmt of STATEMENTS) {
    try {
      await db.$executeRawUnsafe(stmt.sql)
      results.push({ name: stmt.name, ok: true })
    } catch (err: any) {
      results.push({ name: stmt.name, ok: false, error: String(err?.message || err).slice(0, 500) })
    }
  }
  return NextResponse.json({ success: results.every((r) => r.ok), results })
}
