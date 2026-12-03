-- specs/access/event-memberships/spec.md: sponsor memberships.
begin;
select plan(23);
select tests.build_fixture();

-- Two sponsors at A1, one at A2, one at B1; staff at the first A1 sponsor.
insert into public.sponsors (id, organisation_id, event_id, name) values
  ('00000000-0000-0000-0000-00000000e001', tests.org_id('a'), tests.event_id('a1'), 'Sponsor One'),
  ('00000000-0000-0000-0000-00000000e002', tests.org_id('a'), tests.event_id('a1'), 'Sponsor Two'),
  ('00000000-0000-0000-0000-00000000e003', tests.org_id('a'), tests.event_id('a2'), 'Sponsor Sibling'),
  ('00000000-0000-0000-0000-00000000e004', tests.org_id('b'), tests.event_id('b1'), 'Sponsor B');
insert into public.sponsor_memberships (organisation_id, event_id, sponsor_id, user_id, role) values
  (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-00000000e001', tests.user_id('sponsor_lead_a'), 'team_lead'),
  (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-00000000e001', tests.user_id('booth_staff_a'), 'booth_staff'),
  (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-00000000e002', tests.user_id('speaker_a'), 'marketing_lead');

-- --------------------------------------------------------------- integrity rules
select throws_ok(format($$insert into public.sponsor_memberships (organisation_id, event_id, sponsor_id, user_id, role)
  values (%L, %L, '00000000-0000-0000-0000-00000000e001', %L, 'booth_staff')$$, tests.org_id('a'), tests.event_id('a1'), tests.user_id('outsider')),
  '23503', null, 'a user who is not a member of the event cannot hold a sponsor role');
select throws_ok(format($$insert into public.sponsor_memberships (organisation_id, event_id, sponsor_id, user_id, role)
  values (%L, %L, '00000000-0000-0000-0000-00000000e003', %L, 'booth_staff')$$, tests.org_id('a'), tests.event_id('a1'), tests.user_id('attendee_a')),
  '23503', null, 'a sponsor of a different event cannot be used');
select throws_ok(format($$insert into public.sponsor_memberships (organisation_id, event_id, sponsor_id, user_id, role)
  values (%L, %L, '00000000-0000-0000-0000-00000000e001', %L, 'ceo')$$, tests.org_id('a'), tests.event_id('a1'), tests.user_id('attendee_a')),
  '23514', null, 'an unknown sponsor role is rejected');
select throws_ok(format($$insert into public.sponsor_memberships (organisation_id, event_id, sponsor_id, user_id, role)
  values (%L, %L, '00000000-0000-0000-0000-00000000e001', %L, 'team_lead')$$, tests.org_id('a'), tests.event_id('a1'), tests.user_id('booth_staff_a')),
  '23505', null, 'a person has one role per sponsor');
select throws_ok(format($$insert into public.sponsors (organisation_id, event_id, name) values (%L, %L, 'x')$$, tests.org_id('b'), tests.event_id('a1')),
  '23503', null, 'a sponsor cannot reference an event of a different organisation');

-- ------------------------------------------------------------------- reading
select tests.as_user('booth_staff_a');
select is((select count(*)::int from public.sponsor_memberships), 2, 'booth staff see their own row and their sponsor''s rows');
select is((select count(*)::int from public.sponsor_memberships where sponsor_id = '00000000-0000-0000-0000-00000000e002'), 0,
  'booth staff do not see another sponsor''s memberships');
select is((select count(*)::int from public.sponsors), 2, 'booth staff see the event''s sponsors as event attendees');
select tests.as_user('owner_a', 'aal2');
select is((select count(*)::int from public.sponsor_memberships), 3, 'an organiser sees all sponsor memberships of their event');
select tests.as_user('owner_b', 'aal2');
select is((select count(*)::int from public.sponsor_memberships) + (select count(*)::int from public.sponsors where organisation_id = tests.org_id('a')), 0,
  'an organiser of another organisation sees none of them');
select tests.as_user('owner_a2', 'aal2');
select is((select count(*)::int from public.sponsor_memberships where event_id = tests.event_id('a1')), 0,
  'an organiser of a sibling event sees none of them');
select tests.as_user('outsider');
select is((select count(*)::int from public.sponsor_memberships) + (select count(*)::int from public.sponsors), 0, 'a non-member sees none of them');
select tests.as_anon();
select is((select count(*)::int from public.sponsor_memberships) + (select count(*)::int from public.sponsors), 0, 'anonymous sees none of them');

-- ------------------------------------------------------------------- writing
select tests.as_user('sponsor_lead_a');
select throws_ok(format($$insert into public.sponsor_memberships (organisation_id, event_id, sponsor_id, user_id, role)
  values (%L, %L, '00000000-0000-0000-0000-00000000e001', %L, 'booth_staff')$$, tests.org_id('a'), tests.event_id('a1'), tests.user_id('attendee_a')),
  '42501', null, 'a team lead cannot add members to their own sponsor');
select is(tests.rows_affected(format($$update public.sponsor_memberships set role = 'team_lead' where user_id = %L$$, tests.user_id('speaker_a'))), 0,
  'a team lead cannot change another sponsor''s roles');
select throws_ok($$insert into public.event_memberships (organisation_id, event_id, user_id, roles)
  values (tests.org_id('a'), tests.event_id('a1'), '00000000-0000-0000-0000-0000000000f1', array['attendee'])$$, '42501', null,
  'a team lead cannot write event memberships');
select tests.as_user('booth_staff_a');
select is(tests.rows_affected(format($$update public.sponsor_memberships set role = 'team_lead' where user_id = %L$$, tests.user_id('booth_staff_a'))), 0,
  'booth staff cannot promote themselves');

select tests.as_user('editor_a', 'aal2');
select lives_ok(format($$insert into public.sponsor_memberships (organisation_id, event_id, sponsor_id, user_id, role)
  values (%L, %L, '00000000-0000-0000-0000-00000000e002', %L, 'booth_staff')$$, tests.org_id('a'), tests.event_id('a1'), tests.user_id('attendee_a')),
  'an organiser (AAL2) adds a sponsor membership');
select tests.as_user('editor_a', 'aal1');
select throws_ok(format($$insert into public.sponsor_memberships (organisation_id, event_id, sponsor_id, user_id, role)
  values (%L, %L, '00000000-0000-0000-0000-00000000e002', %L, 'booth_staff')$$, tests.org_id('a'), tests.event_id('a1'), tests.user_id('viewer_a')),
  '42501', null, 'an organiser at AAL1 cannot add one');
select tests.as_user('owner_a2', 'aal2');
select throws_ok(format($$insert into public.sponsor_memberships (organisation_id, event_id, sponsor_id, user_id, role)
  values (%L, %L, '00000000-0000-0000-0000-00000000e002', %L, 'booth_staff')$$, tests.org_id('a'), tests.event_id('a1'), tests.user_id('viewer_a')),
  '42501', null, 'an organiser of another event cannot add one');

-- ----------------------------------------------------- removal and account deletion
select tests.as_postgres();
delete from public.event_memberships where user_id = tests.user_id('booth_staff_a');
select is((select count(*)::int from public.sponsor_memberships where user_id = tests.user_id('booth_staff_a')), 0,
  'losing the event membership removes the sponsor membership');
delete from auth.users where id = tests.user_id('sponsor_lead_a');
select is((select count(*)::int from public.sponsor_memberships where user_id = tests.user_id('sponsor_lead_a')), 0,
  'deleting an account removes its sponsor memberships and is not blocked by them');
select is((select count(*)::int from public.event_memberships where user_id is null and anonymised_at is not null), 1,
  'the deleted account''s event membership is anonymised');

select * from finish();
rollback;
