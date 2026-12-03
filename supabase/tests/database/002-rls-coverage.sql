-- Every table in `public` must have RLS enabled and at least one policy.
begin;
select plan(4);

select is_empty('select * from tests.unprotected_tables()',
  'every public table has RLS enabled and at least one policy');

-- Self-check: the detector must catch unprotected tables.
create table public.zz_scratch_no_rls (id int);
select is((select string_agg(t, ',') from tests.unprotected_tables() t), 'zz_scratch_no_rls',
  'detects a table with RLS disabled');

alter table public.zz_scratch_no_rls enable row level security;
select is((select string_agg(t, ',') from tests.unprotected_tables() t), 'zz_scratch_no_rls',
  'detects a table with RLS enabled but no policy');

create policy zz_scratch on public.zz_scratch_no_rls for select using (false);
select is_empty('select * from tests.unprotected_tables()',
  'a table with RLS and a policy passes');

select * from finish();
rollback;
