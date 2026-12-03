-- specs/identity/user-profiles/spec.md
begin;
select plan(38);
select tests.build_fixture();

-- ---------------------------------------------------------- one profile per account
-- Only the fixture users: other rows in a development database must not matter.
select ok((select count(*) = 11 from public.profiles where user_id::text like '00000000-0000-0000-0000-0000000000__'), 'a profile row is created for every new account');
select throws_ok(format($$insert into public.profiles (user_id) values (%L)$$, tests.user_id('attendee_a')), '23505', null,
  'a second profile for the same user is rejected');

select tests.as_user('attendee_a');
select is((select count(*)::int from public.profiles where user_id = tests.user_id('attendee_a')), 1, 'owner reads their own profile');
select is(tests.rows_affected(format($$update public.profiles set job_title = 'Engineer' where user_id = %L$$, tests.user_id('attendee_a'))), 1,
  'owner updates their own profile');
select is(tests.rows_affected(format($$update public.profiles set job_title = 'Hacked' where user_id = %L$$, tests.user_id('speaker_a'))), 0,
  'user cannot update another user''s profile, even one they can see');
select is(tests.rows_affected(format($$delete from public.profiles where user_id = %L$$, tests.user_id('speaker_a'))), 0,
  'user cannot delete another user''s profile');
select throws_ok(format($$insert into public.profiles (user_id) values (%L)$$, tests.user_id('speaker_a')), '42501', null,
  'user cannot insert a profile for someone else');
select throws_ok($$update public.profiles set avatar_path = 'data:image/png;base64,AAAA' where user_id = auth.uid()$$, '23514', null,
  'inline image data is rejected as an avatar');

-- ------------------------------------------------------------------- private fields
select is((select count(*)::int from public.profile_private where user_id = tests.user_id('attendee_a')), 1, 'owner reads their private fields');
select is(tests.rows_affected(format($$update public.profile_private set preferences = '{"x":1}' where user_id = %L$$, tests.user_id('attendee_a'))), 1,
  'owner updates their private fields');
select tests.as_user('speaker_a');
select is((select count(*)::int from public.profile_private where user_id = tests.user_id('attendee_a')), 0,
  'a co-attendee cannot read private fields');
select is(tests.rows_affected(format($$update public.profile_private set preferences = '{}' where user_id = %L$$, tests.user_id('attendee_a'))), 0,
  'a co-attendee cannot change private fields');
select tests.as_user('owner_a', 'aal2');
select is((select count(*)::int from public.profile_private where user_id = tests.user_id('attendee_a')), 0,
  'an organiser of the event cannot read private fields');
select tests.as_anon();
select is((select count(*)::int from public.profile_private), 0, 'anonymous cannot read private fields');

-- ------------------------------------------------ public profile visibility (common event)
select tests.as_user('attendee_a');
select is((select count(*)::int from public.profiles where user_id = tests.user_id('speaker_a')), 1,
  'co-attendees of a live event see each other''s public profile');
select is((select count(*)::int from public.profiles where user_id = tests.user_id('attendee_b')), 0,
  'a user in another organisation''s event cannot see the profile');
select tests.as_user('outsider');
select is((select count(*)::int from public.profiles where user_id <> tests.user_id('outsider')), 0,
  'a user with no shared event sees no other profiles');
select tests.as_anon();
select is((select count(*)::int from public.profiles), 0, 'anonymous sees no profiles');

select tests.as_postgres();
insert into public.event_memberships (organisation_id, event_id, user_id, roles)
  values (tests.org_id('a'), tests.event_id('a2'), tests.user_id('outsider'), array['attendee']);
select tests.as_user('outsider');
select is((select count(*)::int from public.profiles where user_id = tests.user_id('attendee_a')), 0,
  'attendees of different events of the same organisation cannot see each other');
select is((select count(*)::int from public.profiles where user_id = tests.user_id('owner_a2')), 1,
  'an attendee sees the profile of an organiser of their own event');

select tests.as_user('owner_a', 'aal2');
select is((select count(*)::int from public.profiles where user_id = tests.user_id('attendee_a')), 1,
  'an organiser (AAL2) sees public profiles of their event''s members');
select tests.as_user('owner_a', 'aal1');
select is((select count(*)::int from public.profiles where user_id = tests.user_id('attendee_a')), 0,
  'an organiser at AAL1 sees no other profiles');

select tests.as_postgres();
update public.events set status = 'draft' where id = tests.event_id('a1');
select tests.as_user('attendee_a');
select is((select count(*)::int from public.profiles where user_id = tests.user_id('speaker_a')), 0,
  'attendees do not see each other through a draft event');

select tests.as_postgres();
update public.events set status = 'live' where id = tests.event_id('a1');
delete from public.event_memberships where user_id = tests.user_id('speaker_a');
select tests.as_user('attendee_a');
select is((select count(*)::int from public.profiles where user_id = tests.user_id('speaker_a')), 0,
  'removing the only shared membership removes visibility immediately');

-- --------------------------------------------------------------------- linked emails
select tests.as_user('attendee_a');
select lives_ok($$insert into public.user_emails (user_id, email) values (auth.uid(), 'Alt@Example.TEST')$$, 'user adds an email');
select tests.as_postgres();
select is((select email || '/' || (verified_at is null)::text from public.user_emails where user_id = tests.user_id('attendee_a') and email like 'alt%'),
  'alt@example.test/true', 'the address is stored lower case and unverified');

select tests.as_user('attendee_a');
select throws_ok($$insert into public.user_emails (user_id, email) values (auth.uid(), 'OWNER_A@example.test')$$, '23505', null,
  'an address used by another account is rejected in any letter case');
select is((select count(*)::int from public.user_emails where user_id = tests.user_id('speaker_a')), 0, 'user cannot read another user''s emails');
select ok((select count(*) = 2 from public.user_emails), 'user sees only their own email rows');
select is(tests.rows_affected(format($$delete from public.user_emails where user_id = %L$$, tests.user_id('owner_a'))), 0,
  'user cannot delete another user''s email rows');

select throws_ok($$update public.user_emails set verified_at = now() where email = 'alt@example.test'$$, '42501', null,
  'client cannot mark an address verified');
select throws_ok($$insert into public.user_emails (user_id, email, verified_at) values (auth.uid(), 'sneaky@example.test', now())$$, '42501', null,
  'client cannot insert an already-verified address');

select tests.as_postgres();
update public.user_emails set verified_at = now() where email = 'alt@example.test';
select tests.as_user('attendee_a');
update public.user_emails set email = 'alt2@example.test' where email = 'alt@example.test';
select tests.as_postgres();
select ok((select verified_at is null from public.user_emails where email = 'alt2@example.test'), 'editing an address resets verification');

select tests.as_user('attendee_a');
select throws_ok(format($$update public.user_emails set user_id = %L where email = 'alt2@example.test'$$, tests.user_id('speaker_a')), '42501', null,
  'an email row cannot be reassigned to another user');

-- ------------------------------------------------------------- primary email verified
select tests.as_postgres();
select ok((select verified_at is not null from public.user_emails where email = 'owner_a@example.test'),
  'a confirmed primary email is verified from first sign-in');
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          'otp@example.test', '{}', '{}', now(), now());
select ok((select verified_at is null from public.user_emails where email = 'otp@example.test'), 'an unconfirmed primary email starts unverified');
update auth.users set email_confirmed_at = now() where id = '00000000-0000-0000-0000-0000000000d1';
select ok((select verified_at is not null from public.user_emails where email = 'otp@example.test'), 'confirming the primary email verifies it');

-- ------------------------------------------------------------------- account deletion
delete from auth.users where id = tests.user_id('outsider');
select ok(not exists (select 1 from public.profiles where user_id = tests.user_id('outsider'))
  and not exists (select 1 from public.profile_private where user_id = tests.user_id('outsider'))
  and not exists (select 1 from public.user_emails where user_id = tests.user_id('outsider')),
  'deleting an account removes its profile and email rows');

select * from finish();
rollback;
