begin;
select plan(8);

select tests.build_users();
-- Only the fixture users: other rows in a development database must not matter.
select is((select count(*)::int from auth.users where id::text like '00000000-0000-0000-0000-0000000000__'), 11, 'one auth user per fixture name');

select tests.as_user('owner_a', 'aal2');
select is(auth.uid(), tests.user_id('owner_a'), 'as_user sets auth.uid()');
select is(auth.jwt() ->> 'aal', 'aal2', 'as_user sets the assurance level');
select is(current_user::text, 'authenticated', 'as_user switches to authenticated');

select tests.as_user('attendee_a');
select is(auth.jwt() ->> 'aal', 'aal1', 'aal defaults to aal1');

select tests.as_anon();
select is(auth.uid(), null::uuid, 'anon has no uid');
select is(current_user::text, 'anon', 'as_anon switches to anon');

select tests.as_postgres();
select is(current_user::text, 'postgres', 'as_postgres restores the test role');

select * from finish();
rollback;
