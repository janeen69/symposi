-- Shared pgTAP helpers. Deliberately NOT wrapped in a transaction: pg_prove runs
-- files in name order, so this file commits the `tests` schema before the real
-- tests run (each of those rolls back). The schema exists only in local/test
-- databases and is never part of a migration.
create schema if not exists tests;
grant usage on schema tests to anon, authenticated;

-- Deterministic ids for the users every isolation test relies on.
create or replace function tests.user_id(p_name text) returns uuid
language sql immutable as $$
  select (case p_name
    when 'owner_a'     then '00000000-0000-0000-0000-0000000000a1'
    when 'editor_a'    then '00000000-0000-0000-0000-0000000000a2'
    when 'viewer_a'    then '00000000-0000-0000-0000-0000000000a3'
    when 'attendee_a'  then '00000000-0000-0000-0000-0000000000a4'
    when 'speaker_a'   then '00000000-0000-0000-0000-0000000000a5'
    when 'sponsor_lead_a' then '00000000-0000-0000-0000-0000000000a6'
    when 'booth_staff_a'  then '00000000-0000-0000-0000-0000000000a7'
    when 'owner_a2'    then '00000000-0000-0000-0000-0000000000a8'  -- organiser of the second event in org A only
    when 'owner_b'     then '00000000-0000-0000-0000-0000000000b1'
    when 'attendee_b'  then '00000000-0000-0000-0000-0000000000b2'
    when 'outsider'    then '00000000-0000-0000-0000-0000000000c1'
  end)::uuid
$$;
grant execute on function tests.user_id(text) to anon, authenticated;

-- Creates one auth user per name above. Call as the postgres role, inside a test transaction.
create or replace function tests.build_users() returns void
language plpgsql as $$
declare
  n text;
begin
  foreach n in array array['owner_a','editor_a','viewer_a','attendee_a','speaker_a',
    'sponsor_lead_a','booth_staff_a','owner_a2','owner_b','attendee_b','outsider']
  loop
    insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values (tests.user_id(n), '00000000-0000-0000-0000-000000000000', 'authenticated',
      'authenticated', n || '@example.test', now(), '{}', '{}', now(), now());
  end loop;
end $$;

-- Fixture ids. Organisations: a, b. Events: a1, a2 (organisation a), b1 (organisation b).
create or replace function tests.org_id(p_name text) returns uuid
language sql immutable as $$
  select (case p_name
    when 'a' then '00000000-0000-0000-0000-00000000aa00'
    when 'b' then '00000000-0000-0000-0000-00000000bb00'
  end)::uuid
$$;

create or replace function tests.event_id(p_name text) returns uuid
language sql immutable as $$
  select (case p_name
    when 'a1' then '00000000-0000-0000-0000-00000000aa01'
    when 'a2' then '00000000-0000-0000-0000-00000000aa02'
    when 'b1' then '00000000-0000-0000-0000-00000000bb01'
  end)::uuid
$$;

-- Users plus two organisations, three live events and one membership per fixture user.
-- Call as the postgres role, inside a test transaction. Tests change event status or add
-- rows themselves; everything rolls back with the transaction.
create or replace function tests.build_fixture() returns void
language plpgsql as $$
begin
  perform tests.build_users();

  insert into public.organisations (id, slug, name) values
    (tests.org_id('a'), 'org-a', 'Organisation A'),
    (tests.org_id('b'), 'org-b', 'Organisation B');

  insert into public.events (id, organisation_id, slug, name, status, start_date, end_date, timezone) values
    (tests.event_id('a1'), tests.org_id('a'), 'a1', 'Event A1', 'live', '2027-05-01', '2027-05-02', 'Europe/London'),
    (tests.event_id('a2'), tests.org_id('a'), 'a2', 'Event A2', 'live', '2027-06-01', '2027-06-02', 'Europe/London'),
    (tests.event_id('b1'), tests.org_id('b'), 'b1', 'Event B1', 'live', '2027-05-01', '2027-05-02', 'America/New_York');

  insert into public.event_memberships (organisation_id, event_id, user_id, roles) values
    (tests.org_id('a'), tests.event_id('a1'), tests.user_id('owner_a'),        array['organiser_owner']),
    (tests.org_id('a'), tests.event_id('a1'), tests.user_id('editor_a'),       array['organiser_editor']),
    (tests.org_id('a'), tests.event_id('a1'), tests.user_id('viewer_a'),       array['organiser_viewer']),
    (tests.org_id('a'), tests.event_id('a1'), tests.user_id('attendee_a'),     array['attendee']),
    (tests.org_id('a'), tests.event_id('a1'), tests.user_id('speaker_a'),      array['speaker']),
    (tests.org_id('a'), tests.event_id('a1'), tests.user_id('sponsor_lead_a'), array['attendee']),
    (tests.org_id('a'), tests.event_id('a1'), tests.user_id('booth_staff_a'),  array['attendee']),
    (tests.org_id('a'), tests.event_id('a2'), tests.user_id('owner_a2'),       array['organiser_owner']),
    (tests.org_id('b'), tests.event_id('b1'), tests.user_id('owner_b'),        array['organiser_owner']),
    (tests.org_id('b'), tests.event_id('b1'), tests.user_id('attendee_b'),     array['attendee']);
end $$;

-- Runs a DML statement as the current role and returns how many rows it changed.
-- (A data-modifying CTE inside a SELECT is not allowed, and RLS denial of UPDATE/DELETE
-- shows up as 0 rows rather than an error.)
create or replace function tests.rows_affected(p_sql text) returns int
language plpgsql as $$
declare
  n int;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return n;
end $$;

-- ---- per-event content helpers (faq_groups, faq_entries, venues, info_pages) -------------------
-- SQL text that inserts one row of the given table into an event, with unique values. A FAQ entry
-- goes into the event's published group (seed one first). Executed by the caller under whatever
-- role is active, so RLS decides.
create or replace function tests.content_sql(p_table text, p_org text, p_event text, p_published boolean default false) returns text
language plpgsql immutable as $$
declare
  o text := quote_literal(tests.org_id(p_org));
  e text := quote_literal(tests.event_id(p_event));
  pub text := p_published::text;
  u text := $q$left(md5(random()::text), 8)$q$;
begin
  return case p_table
    when 'faq_groups' then format($f$insert into public.faq_groups (organisation_id, event_id, title, is_published) values (%s, %s, 'Group ' || %s, %s)$f$, o, e, u, pub)
    when 'faq_entries' then format($f$insert into public.faq_entries (organisation_id, event_id, group_id, question, answer_md, is_published)
      values (%s, %s, (select id from public.faq_groups where event_id = %s and is_published order by title limit 1), 'Question ' || %s, 'Answer', %s)$f$, o, e, e, u, pub)
    when 'venues' then format($f$insert into public.venues (organisation_id, event_id, name, is_published) values (%s, %s, 'Venue ' || %s, %s)$f$, o, e, u, pub)
    when 'info_pages' then format($f$insert into public.info_pages (organisation_id, event_id, slug, title, body_md, is_published) values (%s, %s, 'page-' || %s, 'Title', 'Body', %s)$f$, o, e, u, pub)
  end;
end $$;

create or replace function tests.content_seed(p_table text, p_org text, p_event text, p_published boolean default false) returns void
language plpgsql as $$ begin execute tests.content_sql(p_table, p_org, p_event, p_published); end $$;

-- Rows of an event the CURRENT role can see (RLS applies).
create or replace function tests.content_count(p_table text, p_event text) returns int
language plpgsql as $$
declare n int;
begin
  execute format('select count(*)::int from public.%I where event_id = %L', p_table, tests.event_id(p_event)) into n;
  return n;
end $$;

-- Ids of an event's rows in reading order.
create or replace function tests.content_order(p_table text, p_event text) returns uuid[]
language plpgsql as $$
declare ids uuid[];
begin
  execute format('select array_agg(id order by sort_order, created_at, id) from public.%I where event_id = %L', p_table, tests.event_id(p_event)) into ids;
  return ids;
end $$;

-- Act as a signed-in user with the given assurance level ('aal1' or 'aal2').
create or replace function tests.as_user(p_user uuid, p_aal text default 'aal1') returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object(
    'sub', p_user, 'role', 'authenticated', 'aal', p_aal)::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

create or replace function tests.as_user(p_name text, p_aal text default 'aal1') returns void
language sql as $$ select tests.as_user(tests.user_id(p_name), p_aal) $$;

create or replace function tests.as_anon() returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $$;

-- Back to the privileged test role, with no JWT.
create or replace function tests.as_postgres() returns void
language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

-- Lists public tables that have RLS disabled or no policy at all.
create or replace function tests.unprotected_tables() returns setof text
language sql stable as $$
  select c.relname::text
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relkind in ('r', 'p')
    and (not c.relrowsecurity
         or not exists (select 1 from pg_policy p where p.polrelid = c.oid))
  order by 1
$$;

grant execute on all functions in schema tests to anon, authenticated;

begin;
select plan(1);
select ok(true, 'test helpers installed');
select finish();
commit;
