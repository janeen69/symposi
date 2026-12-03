-- specs/access/event-memberships/spec.md: memberships may exist before an account, and
-- link through a verified email.
begin;
select plan(15);
select tests.build_fixture();

-- Unlinked rows registered by email in two events of organisation A.
insert into public.event_memberships (organisation_id, event_id, email, roles) values
  (tests.org_id('a'), tests.event_id('a1'), 'multi@example.test', array['attendee']),
  (tests.org_id('a'), tests.event_id('a2'), 'multi@example.test', array['speaker']),
  (tests.org_id('a'), tests.event_id('a1'), 'pending@example.test', array['attendee']),
  (tests.org_id('a'), tests.event_id('a1'), 'attendee-a-alt@example.test', array['speaker']);

-- ------------------------------------------------ unverified addresses never link
select tests.as_user('attendee_b');
select lives_ok($$insert into public.user_emails (user_id, email) values (auth.uid(), 'pending@example.test')$$,
  'a user adds an address that matches an unlinked membership');
select tests.as_postgres();
select ok(exists (select 1 from public.event_memberships where email = 'pending@example.test' and user_id is null),
  'an unverified address does not link the membership');
select tests.as_user('attendee_b');
select is((select count(*)::int from public.events where id = tests.event_id('a1')), 0,
  'an unverified address grants no access to the event');

-- ------------------------------------------- clients cannot link themselves
select is(tests.rows_affected(format($$update public.event_memberships set user_id = %L where email = 'pending@example.test'$$, tests.user_id('attendee_b'))), 0,
  'a client cannot set user_id on an unlinked membership');
select throws_ok(format($$insert into public.event_memberships (organisation_id, event_id, user_id, roles) values (%L, %L, %L, array['attendee'])$$,
  tests.org_id('a'), tests.event_id('a1'), tests.user_id('attendee_b')), '42501', null,
  'a client cannot create a membership for themselves');
select throws_ok($$select private.link_memberships_for_verified_email(auth.uid())$$, '42501', null,
  'the linking function is not callable by clients');
select tests.as_anon();
select throws_ok($$select private.link_memberships_for_verified_email(null)$$, '42501', null,
  'the linking function is not callable by anonymous');

-- ------------------------------------------- linking on verification (secondary email)
select tests.as_user('outsider');
select lives_ok($$insert into public.user_emails (user_id, email) values (auth.uid(), 'multi@example.test')$$, 'a user adds a secondary email');
select tests.as_postgres();
select is((select count(*)::int from public.event_memberships where user_id = tests.user_id('outsider')), 0, 'it is not linked while unverified');
update public.user_emails set verified_at = now() where email = 'multi@example.test';
select is((select string_agg(event_id::text || ':' || array_to_string(roles, ','), ' ' order by event_id) from public.event_memberships where user_id = tests.user_id('outsider')),
  tests.event_id('a1')::text || ':attendee ' || tests.event_id('a2')::text || ':speaker',
  'verifying the address links memberships in every event that matches');
select ok(not exists (select 1 from public.event_memberships where lower(email) = 'multi@example.test'),
  'no unlinked row remains and the linked rows no longer carry the email');
select tests.as_user('outsider');
select is((select count(*)::int from public.events where id in (tests.event_id('a1'), tests.event_id('a2'))), 2, 'the user can now see both events');

-- ----------------------------------------------- merge when already a member
select tests.as_postgres();
insert into public.user_emails (user_id, email) values (tests.user_id('attendee_a'), 'attendee-a-alt@example.test');
update public.user_emails set verified_at = now() where email = 'attendee-a-alt@example.test';
select is((select array_to_string(roles, ',') from public.event_memberships where user_id = tests.user_id('attendee_a') and event_id = tests.event_id('a1')),
  'attendee,speaker', 'an existing membership gets the roles of the matching unlinked row');
select is((select count(*)::int from public.event_memberships where event_id = tests.event_id('a1') and (user_id = tests.user_id('attendee_a') or email = 'attendee-a-alt@example.test')), 1,
  'the unlinked row is merged away, leaving one membership');

-- ----------------------------------- primary email verified at first sign-in links too
insert into public.event_memberships (organisation_id, event_id, email, roles)
  values (tests.org_id('a'), tests.event_id('a2'), 'newbie@example.test', array['attendee']);
insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-0000000000d3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          'newbie@example.test', now(), '{}', '{}', now(), now());
select is((select count(*)::int from public.event_memberships where user_id = '00000000-0000-0000-0000-0000000000d3'), 1,
  'a confirmed primary email links matching memberships at first sign-in');

select * from finish();
rollback;
