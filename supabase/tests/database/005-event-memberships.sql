-- specs/access/event-memberships/spec.md (memberships and attendee types; linking is in
-- 006, sponsor memberships in 007)
begin;
select plan(49);
select tests.build_fixture();
-- A user with no memberships and a known id, for the unlinked-email and ownership tests.
insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          'fresh@example.test', now(), '{}', '{}', now(), now());

-- ----------------------------------------------------------- roles are per-event rows
select tests.as_postgres();
insert into public.event_memberships (organisation_id, event_id, user_id, roles)
  values (tests.org_id('b'), tests.event_id('b1'), tests.user_id('owner_a'), array['attendee']);
select tests.as_user('owner_a', 'aal2');
select lives_ok($$update public.events set name = 'A1 renamed' where id = tests.event_id('a1')$$,
  'a person who organises event A has organiser access there');
select is(tests.rows_affected($$update public.events set name = 'B1 hacked' where id = tests.event_id('b1')$$), 0,
  'the same person, only an attendee of event B, has no organiser access there');

select tests.as_postgres();
select throws_ok(format($$insert into public.event_memberships (organisation_id, event_id, user_id, roles) values (%L, %L, %L, array['speaker'])$$,
  tests.org_id('a'), tests.event_id('a1'), tests.user_id('attendee_a')), '23505', null, 'one membership per person per event');
select throws_ok(format($$insert into public.event_memberships (organisation_id, event_id, user_id, roles) values (%L, %L, %L, '{}')$$,
  tests.org_id('a'), tests.event_id('a1'), tests.user_id('outsider')), '23514', null, 'a membership with no roles is rejected');
select throws_ok(format($$insert into public.event_memberships (organisation_id, event_id, user_id, roles) values (%L, %L, %L, array['admin'])$$,
  tests.org_id('a'), tests.event_id('a1'), tests.user_id('outsider')), '23514', null, 'an unknown role is rejected');
select throws_ok(format($$insert into public.event_memberships (organisation_id, event_id, user_id, roles) values (%L, %L, %L, array['attendee'])$$,
  tests.org_id('b'), tests.event_id('a1'), tests.user_id('outsider')), '23503', null, 'a membership cannot cross organisations');

-- ------------------------------------------------------------------- attendee types
select is((select count(*)::int from public.attendee_types where organisation_id = tests.org_id('a')), 6, 'a new organisation gets the six default attendee types');
select throws_ok(format($$insert into public.event_memberships (organisation_id, event_id, user_id, roles, attendee_type_id)
  values (%L, %L, %L, array['attendee'], %L)$$, tests.org_id('a'), tests.event_id('a1'), tests.user_id('outsider'),
  (select id from public.attendee_types where organisation_id = tests.org_id('b') and name = 'VIP')), '23503', null,
  'an attendee type of another organisation is rejected');
select lives_ok(format($$insert into public.event_memberships (organisation_id, event_id, user_id, roles, attendee_type_id)
  values (%L, %L, %L, array['attendee'], %L)$$, tests.org_id('a'), tests.event_id('a1'), tests.user_id('outsider'),
  (select id from public.attendee_types where organisation_id = tests.org_id('a') and name = 'VIP')),
  'an attendee type of the same organisation is accepted');
delete from public.event_memberships where user_id = tests.user_id('outsider');

select tests.as_user('editor_a', 'aal2');
select lives_ok($$insert into public.attendee_types (organisation_id, name) values (tests.org_id('a'), 'Volunteer')$$, 'an organiser editor adds an attendee type');
select tests.as_user('editor_a', 'aal1');
select throws_ok($$insert into public.attendee_types (organisation_id, name) values (tests.org_id('a'), 'Blocked')$$, '42501', null, 'an organiser at AAL1 cannot add an attendee type');
select tests.as_user('owner_b', 'aal2');
select throws_ok($$insert into public.attendee_types (organisation_id, name) values (tests.org_id('a'), 'Blocked')$$, '42501', null, 'an organiser of another organisation cannot add an attendee type');
select tests.as_user('attendee_a');
select throws_ok($$insert into public.attendee_types (organisation_id, name) values (tests.org_id('a'), 'Blocked')$$, '42501', null, 'an attendee cannot add an attendee type');
select is((select count(*)::int from public.attendee_types where organisation_id = tests.org_id('b')), 0, 'an attendee cannot read another organisation''s attendee types');

-- ------------------------------------------------------------------ reading memberships
select tests.as_user('attendee_a');
select is((select count(*)::int from public.event_memberships), 1, 'an attendee sees only their own membership');
select tests.as_user('owner_a', 'aal2');
select is((select count(*)::int from public.event_memberships where event_id = tests.event_id('a1')), 7, 'an organiser sees every membership of their event');
select tests.as_user('owner_a2', 'aal2');
select is((select count(*)::int from public.event_memberships where event_id = tests.event_id('a1')), 0, 'an organiser of a sibling event sees no memberships of event A1');
select tests.as_user('owner_b', 'aal2');
select is((select count(*)::int from public.event_memberships where event_id = tests.event_id('a1')), 0, 'an organiser of another organisation sees no memberships of event A1');
select tests.as_user('owner_a', 'aal1');
select is((select count(*)::int from public.event_memberships where event_id = tests.event_id('a1')), 1, 'an organiser at AAL1 sees only their own membership');

-- ---------------------------------------------------------------- managing memberships
select tests.as_user('editor_a', 'aal2');
select lives_ok(format($$insert into public.event_memberships (organisation_id, event_id, user_id, roles) values (%L, %L, %L, array['attendee'])$$,
  tests.org_id('a'), tests.event_id('a1'), tests.user_id('outsider')), 'an editor adds an attendee');
select lives_ok(format($$update public.event_memberships set roles = array['speaker'] where user_id = %L$$, tests.user_id('outsider')), 'an editor changes an attendee to a speaker');
select throws_ok(format($$insert into public.event_memberships (organisation_id, event_id, user_id, roles) values (%L, %L, %L, array['organiser_viewer'])$$,
  tests.org_id('a'), tests.event_id('a1'), tests.user_id('attendee_b')), '42501', null, 'an editor cannot grant an organiser role');
select throws_ok(format($$update public.event_memberships set roles = array['attendee','organiser_owner'] where user_id = %L$$, tests.user_id('outsider')), '42501', null,
  'an editor cannot promote an attendee to owner');
select is(tests.rows_affected(format($$update public.event_memberships set roles = array['attendee'] where user_id = %L$$, tests.user_id('viewer_a'))), 0,
  'an editor cannot change an organiser''s membership');
select is(tests.rows_affected(format($$delete from public.event_memberships where user_id = %L$$, tests.user_id('viewer_a'))), 0,
  'an editor cannot remove an organiser');
select is(tests.rows_affected(format($$update public.event_memberships set roles = array['organiser_owner'] where user_id = %L$$, tests.user_id('editor_a'))), 0,
  'an editor cannot promote themselves');

select tests.as_user('owner_a', 'aal2');
select lives_ok(format($$insert into public.event_memberships (organisation_id, event_id, user_id, roles) values (%L, %L, %L, array['organiser_viewer'])$$,
  tests.org_id('a'), tests.event_id('a1'), tests.user_id('attendee_b')), 'an owner grants an organiser role');
select is(tests.rows_affected(format($$update public.event_memberships set roles = array['attendee'] where user_id = %L$$, tests.user_id('owner_a'))), 0,
  'nobody can change their own roles, not even an owner');

select tests.as_user('owner_a', 'aal1');
select throws_ok(format($$insert into public.event_memberships (organisation_id, event_id, user_id, roles) values (%L, %L, %L, array['attendee'])$$,
  tests.org_id('a'), tests.event_id('a1'), tests.user_id('outsider')), '42501', null, 'an organiser at AAL1 cannot manage memberships');

select tests.as_user('viewer_a', 'aal2');
select throws_ok(format($$insert into public.event_memberships (organisation_id, event_id, user_id, roles) values (%L, %L, %L, array['attendee'])$$,
  tests.org_id('a'), tests.event_id('a1'), tests.user_id('outsider')), '42501', null, 'a viewer cannot manage memberships');
select tests.as_user('attendee_a');
select throws_ok(format($$insert into public.event_memberships (organisation_id, event_id, user_id, roles) values (%L, %L, %L, array['attendee'])$$,
  tests.org_id('a'), tests.event_id('a1'), tests.user_id('outsider')), '42501', null, 'an attendee cannot manage memberships');
select is(tests.rows_affected(format($$update public.event_memberships set roles = array['organiser_owner'] where user_id = %L$$, tests.user_id('attendee_a'))), 0,
  'an attendee cannot promote themselves');
select tests.as_user('speaker_a');
select throws_ok(format($$insert into public.event_memberships (organisation_id, event_id, user_id, roles) values (%L, %L, %L, array['attendee'])$$,
  tests.org_id('a'), tests.event_id('a1'), tests.user_id('outsider')), '42501', null, 'a speaker cannot manage memberships');
select tests.as_user('sponsor_lead_a');
select throws_ok(format($$insert into public.event_memberships (organisation_id, event_id, user_id, roles) values (%L, %L, %L, array['attendee'])$$,
  tests.org_id('a'), tests.event_id('a1'), tests.user_id('outsider')), '42501', null, 'sponsor staff cannot manage memberships');
select tests.as_anon();
select throws_ok(format($$insert into public.event_memberships (organisation_id, event_id, user_id, roles) values (%L, %L, %L, array['attendee'])$$,
  tests.org_id('a'), tests.event_id('a1'), tests.user_id('outsider')), '42501', null, 'anonymous cannot manage memberships');

select tests.as_user('owner_a', 'aal2');
select throws_ok(format($$insert into public.event_memberships (organisation_id, event_id, user_id, roles) values (%L, %L, %L, array['attendee'])$$,
  tests.org_id('b'), tests.event_id('b1'), tests.user_id('outsider')), '42501', null, 'an owner cannot add members to another organisation''s event');
select throws_ok(format($$insert into public.event_memberships (organisation_id, event_id, user_id, roles) values (%L, %L, %L, array['attendee'])$$,
  tests.org_id('a'), tests.event_id('a2'), tests.user_id('outsider')), '42501', null, 'an owner cannot add members to a sibling event they do not organise');

-- ------------------------------------------------------------ MFA is required for organisers
select tests.as_user('attendee_a', 'aal1');
select is((select count(*)::int from public.events where id = tests.event_id('a1')), 1, 'an attendee at AAL1 can read their event');

-- ------------------------------------------------------------ memberships before an account
select tests.as_user('editor_a', 'aal2');
select lives_ok(format($$insert into public.event_memberships (organisation_id, event_id, email, roles) values (%L, %L, 'new@example.test', array['attendee'])$$,
  tests.org_id('a'), tests.event_id('a1')), 'an editor registers an attendee by email before they have an account');
select throws_ok(format($$insert into public.event_memberships (organisation_id, event_id, email, roles) values (%L, %L, 'new@example.test', array['speaker'])$$,
  tests.org_id('a'), tests.event_id('a1')), '23505', null, 'a second unlinked row with the same email in the event is rejected');

select tests.as_postgres();
insert into public.event_memberships (organisation_id, event_id, email, roles)
  values (tests.org_id('a'), tests.event_id('a1'), 'fresh@example.test', array['attendee']);
select tests.as_user('00000000-0000-0000-0000-0000000000d2'::uuid);
select is((select count(*)::int from public.events) + (select count(*)::int from public.event_memberships), 0,
  'an unlinked membership grants no access even when its email matches the user');

-- ----------------------------------------------------------------- revocation is immediate
select tests.as_user('attendee_a');
select is((select count(*)::int from public.events where id = tests.event_id('a1')), 1, 'before removal the attendee sees the event');
select tests.as_postgres();
delete from public.event_memberships where user_id = tests.user_id('attendee_a');
select tests.as_user('attendee_a');
select is((select count(*)::int from public.events where id = tests.event_id('a1')) + (select count(*)::int from public.event_memberships), 0,
  'after removal the event and the membership are gone from the attendee''s queries');

select tests.as_postgres();
update public.event_memberships set roles = array['attendee'] where user_id = tests.user_id('editor_a');
select tests.as_user('editor_a', 'aal2');
select is(tests.rows_affected($$update public.events set name = 'Still editing' where id = tests.event_id('a1')$$), 0,
  'a removed organiser role loses privileges on the next request');

-- -------------------------------------------------------------------- last owner and deletion
select tests.as_postgres();
select throws_ok(format($$delete from public.event_memberships where user_id = %L$$, tests.user_id('owner_a')), '23514', null,
  'the last owner of a live event cannot be removed');
select throws_ok(format($$update public.event_memberships set roles = array['organiser_editor'] where user_id = %L$$, tests.user_id('owner_a')), '23514', null,
  'the last owner of a live event cannot be demoted');
insert into public.event_memberships (organisation_id, event_id, user_id, roles)
  values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-0000000000d2', array['organiser_owner']);
select lives_ok(format($$delete from public.event_memberships where user_id = %L$$, tests.user_id('owner_a')), 'an owner can be removed once another owner exists');
select lives_ok(format($$update public.events set status = 'draft' where id = %L; delete from public.event_memberships where user_id = %L$$,
  tests.event_id('a1'), '00000000-0000-0000-0000-0000000000d2'::uuid), 'the last owner of a draft event can be removed');

insert into public.event_memberships (organisation_id, event_id, user_id, email, roles)
  values (tests.org_id('a'), tests.event_id('a1'), tests.user_id('speaker_a'), 'keep@example.test', array['speaker'])
  on conflict (event_id, user_id) do update set email = excluded.email;
delete from auth.users where id = tests.user_id('speaker_a');
select ok((select user_id is null and anonymised_at is not null and email is null from public.event_memberships where email is null and anonymised_at is not null limit 1),
  'deleting an account anonymises its memberships instead of blocking or keeping its identity');

select * from finish();
rollback;
